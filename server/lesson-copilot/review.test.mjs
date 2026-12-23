import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { once } from 'node:events'
import { buildOfflineLessonDesign, generateLessonDesign } from './lesson-design.js'
import { buildOfflineHomework, generateHomework } from './homework.js'
import { generateDiagnostics, scoreDiagnostic } from './diagnostics.js'
import { getCurriculumPack, curriculumEvidence, registerCurriculumPack } from './curriculum/index.js'
import { buildCurriculumMapping, toCsv, toMarkdown } from './mapping.js'
import { TeacherReviewStore, checkLessonSources } from './review-store.js'
import { createReviewServer } from './review-server.mjs'
import { lessonItems, verificationReport, reviewLessonItem } from './review.js'
import { exportLessonPptx, planLessonSlides } from './pptx-export.js'
import { renderLessonResultHtml } from './result-view.js'

delete process.env.LLM_API_URL
delete process.env.LLM_API_KEY
const makeSources = input => ({ design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) })
const entry = (lesson, key) => lesson.verificationReport.results.find(item => item.key === key)
const action = (store, lesson, key, action, changes) => store.review(lesson.id, { key, action, changes, expectedVersion: lesson.version, fingerprint: entry(lesson, key).fingerprint })
const xmlOf = buffer => {
  let end = buffer.length - 22
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--
  assert.ok(end >= 0)
  let position = buffer.readUInt32LE(end + 16)
  const xml = []
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    const size = buffer.readUInt32LE(position + 20), nameSize = buffer.readUInt16LE(position + 28), extra = buffer.readUInt16LE(position + 30), comment = buffer.readUInt16LE(position + 32), local = buffer.readUInt32LE(position + 42)
    const name = buffer.toString('utf8', position + 46, position + 46 + nameSize)
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) xml.push((buffer.readUInt16LE(position + 10) === 0 ? buffer.subarray(start, start + size) : inflateRawSync(buffer.subarray(start, start + size))).toString())
    position += 46 + nameSize + extra + comment
  }
  return xml.join('\n')
}
async function withStore(run, options) {
  const dir = await mkdtemp(join(tmpdir(), 'verilesson-review-'))
  try { await run(new TeacherReviewStore(dir, options), dir) } finally { await rm(dir, { recursive: true, force: true }) }
}
async function withServer(run, options) {
  await withStore(async store => {
    const server = createReviewServer({ store })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`
    let cookie = ''
    const request = async (path, body) => {
      const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      return response
    }
    try { await run(request, store, base) } finally { await new Promise(resolve => { server.close(resolve); server.closeAllConnections() }) }
  }, options)
}

for (const language of ['en', 'zh']) for (const curriculumPack of ['cn-math-2022', 'us-common-core']) {
  const input = { language, curriculumPack, chapter: language === 'en' ? 'Linear equations' : '一元一次方程', learnerProfile: { level: 'advanced' } }
  test(`T4: ${curriculumPack} / ${language} generation, scoring, mapping, reports and reviewed PPTX`, async () => {
    const sources = makeSources(input)
    for (const generated of Object.values(sources)) {
      assert.equal(generated.input.language, language)
      assert.equal(generated.verificationReport.results.filter(r => r.generatedAnswer !== null).every(r => r.status === 'passed'), true)
      assert.equal(generated.verificationReport.eligibleCount, 0)
    }
    const responses = Object.fromEntries(sources.diagnostics.phases[0].items.map(item => [item.id, item.answer]))
    assert.equal(scoreDiagnostic(sources.diagnostics, 'pre', responses).ratio, 1)
    const mapping = buildCurriculumMapping(sources)
    assert.equal(mapping.summary.missingBothCount, 0)
    assert.match(toCsv(mapping), /itemType/)
    assert.match(toMarkdown(mapping), language === 'en' ? /Curriculum alignment/ : /课标对应表/)
    const report = verificationReport(sources, checkLessonSources(sources))
    if (curriculumPack === 'us-common-core') {
      assert.ok(report.results.every(r => !r.curriculumEvidence.simulated))
      assert.ok(mapping.summary.mappedItems > 0)
      assert.ok(mapping.coverage.every(clause => clause.verified))
      assert.equal(mapping.coverage.length, 17)
    }
    for (const item of report.results) reviewLessonItem(sources, item.key, 'approve', report)
    const result = await exportLessonPptx(sources)
    assert.equal(result.verificationReport.eligibleCount, report.checkedCount)
    const xml = xmlOf(result.buffer)
    assert.match(xml, /VeriLesson/)
    assert.match(xml, /From AI-generated to teacher-approved/)
    assert.match(xml, language === 'en' ? /Worked examples/ : /例题精讲/)
    if (language === 'en') {
      assert.ok(!/[\u4e00-\u9fff]/.test(xml), 'English slides contain untranslated teaching/UI text')
      const teaching = [sources.design.objectives, sources.design.activities, sources.design.examples, sources.homework.tiers, sources.diagnostics.phases, sources.design.warnings]
      assert.ok(!/[\u4e00-\u9fff]/.test(JSON.stringify(teaching)))
    }
    if (curriculumPack === 'us-common-core') {
      assert.match(xml, /Common Core/)
      assert.ok(!xml.includes('M22-'))
      assert.ok(!xml.includes('simulated; Planned'))
      assert.match(renderLessonResultHtml(result), /Verified/)
    }
  })

  test(`T5 HTTP: ${curriculumPack} / ${language} fail-closed export and teacher Edit/Approve/Reject/Regenerate`, async () => {
    await withServer(async (request, store) => {
      let response = await request('/api/lessons', { input })
      assert.equal(response.status, 201)
      let lesson = await response.json()
      const route = `/api/lessons/${lesson.id}`
      assert.equal((await request(route + '/export', {})).status, 409, 'direct export bypassed unapproved gate')
      for (const payload of [{ approved: true }, { sources: { design: { examples: [{ solution: 'x = 999', review: { status: 'approved' } }] } } }, { items: [{ id: 'FORGED', review: { status: 'approved' } }] }, { skipValidation: true }]) assert.equal((await request(route + '/export', payload)).status, 400)
      const postReview = async (key, action, changes, extra) => {
        const response = await request(route + '/review', { key, action, changes, expectedVersion: lesson.version, fingerprint: entry(lesson, key).fingerprint, ...extra })
        if (response.ok) lesson = await response.json()
        return response
      }
      assert.equal((await postReview('design/examples/0', 'approve')).status, 200)
      assert.equal((await postReview('homework/tiers/0/problems/0', 'approve')).status, 200)
      assert.equal((await postReview('design/objectives/0', 'approve')).status, 200)
      assert.equal((await postReview('diagnostics/phases/0/items/0', 'reject')).status, 200)
      assert.equal((await postReview('design/examples/1', 'edit', { solution: 'x = 999' })).status, 200)
      const bad = entry(lesson, 'design/examples/1')
      assert.equal(bad.status, 'failed')
      assert.equal(bad.generatedAnswer, 'x = 999')
      assert.ok(Math.abs(bad.solverResult.solution - 4) < 1e-8)
      assert.equal((await postReview(bad.key, 'approve', undefined, { answerChecked: true, status: 'passed', approved: true })).status, 422)
      assert.equal((await postReview('design/examples/2', 'edit', { problem: 'Explain a new mathematical idea.', solution: 'x = 1' })).status, 200)
      assert.equal(entry(lesson, 'design/examples/2').status, 'unverified')
      assert.equal((await postReview('design/examples/2', 'approve')).status, 422)
      response = await request(route + '/export', {})
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('X-VeriLesson-Approved-Count'), '3')
      const xml = xmlOf(Buffer.from(await response.arrayBuffer()))
      for (const id of ['E1', 'HW-B1', 'O1']) assert.ok(xml.includes(id))
      for (const id of ['E2', 'E3', 'E4', 'HW-B2', 'PRE-1', 'O2']) assert.ok(!new RegExp(`>${id}(?:[<　【\\s])`).test(xml), `${id} leaked through direct HTTP export`)
      assert.ok(!xml.includes('x = 999'))
      const html = await (await request(route + '/report.html')).text()
      assert.match(html, /class="failed"/)
      assert.match(html, /x = 999/)
      assert.match(html, /Verification failed/)
      assert.match(html, /Teacher review pending/)
      assert.equal(new TeacherReviewStore(store.directory).get(lesson.id).sources.design.examples[0].review.status, 'approved')
      const prior = structuredClone(lesson.sources)
      assert.equal((await postReview('design/examples/1', 'reject')).status, 200)
      assert.equal((await postReview('design/examples/1', 'regenerate')).status, 200)
      assert.equal(entry(lesson, 'design/examples/1').status, 'passed')
      assert.equal(entry(lesson, 'design/examples/1').reviewStatus, 'pending')
      for (const ref of lessonItems(prior).filter(r => r.key !== 'design/examples/1')) assert.deepEqual(lessonItems(lesson.sources).find(r => r.key === ref.key).item, ref.item, 'regeneration changed a neighbor')
      assert.equal((await postReview('design/examples/1', 'approve')).status, 200)
      assert.equal((await postReview('design/examples/0', 'edit', { solution: 'x = 999' })).status, 200)
      assert.equal(entry(lesson, 'design/examples/0').reviewStatus, 'pending')
      assert.equal((await postReview('design/examples/0', 'approve')).status, 422)
      assert.equal((await postReview('design/examples/0', 'edit', { problem: language === 'en' ? 'Solve: 2*x + 3 = 11' : '解方程：2*x + 3 = 11', solution: 'x = 4' })).status, 200)
      assert.equal((await postReview('design/examples/0', 'approve')).status, 200)
      assert.equal(lesson.history.some(event => event.before.status === 'failed'), true)
      assert.equal(store.get(lesson.id).version, lesson.version)
    })
  })
}

test('T6: Common Core retains the supplied 17 source-verified clauses and excludes outside IDs', () => {
  const pack = getCurriculumPack('us-common-core')
  assert.equal(pack.verified, true)
  assert.equal(pack.simulated, false)
  assert.equal(pack.clauses.length, 17)
  assert.ok(pack.clauses.every(clause => clause.verified && clause.source_url && clause.verified_by))
  assert.equal(pack.not_verified.length, 2)
  for (const ids of [[], ['CCSS-PLANNED'], ['8.EE.C.7', '8.EE.C.99']]) {
    assert.equal(curriculumEvidence({ curriculumIds: ids, verified: true }, 'us-common-core').label, 'Unverified')
  }
  assert.equal(curriculumEvidence({ curriculumIds: ['8.EE.C.7'] }, 'us-common-core').label, 'Verified')
})
test('T4: registered third-party pack is scoped, immutable and cannot claim simulated verification', () => {
  const cn = getCurriculumPack()
  registerCurriculumPack({ ...cn, metadata: { ...cn.metadata, id: 'test-plugin' } })
  assert.equal(getCurriculumPack('test-plugin').clauses[0].text, cn.clauses[0].text)
  assert.throws(() => { getCurriculumPack('test-plugin').verified = false }, TypeError)
  assert.throws(() => registerCurriculumPack({ ...cn, simulated: true, metadata: { ...cn.metadata, id: 'bad-plugin' } }), /non-simulated/)
  assert.throws(() => registerCurriculumPack({ ...cn, clauses: [{ ...cn.clauses[0], simulated: true }], metadata: { ...cn.metadata, id: 'bad-clause' } }), /non-simulated/)
  assert.throws(() => getCurriculumPack('not-a-pack'), /Unknown/)
})
for (const language of ['en', 'zh']) test(`T4: fake model prompts specify ${language} and contain only the selected verified sources`, async () => {
  const input = { language, curriculumPack: 'us-common-core' }
  const fakeSources = makeSources(input)
  for (const [generate, data] of [[generateLessonDesign, fakeSources.design], [generateHomework, fakeSources.homework]]) {
    let prompt
    const result = await generate(input, { generate: async p => { prompt = p; return { data, fallbackUsed: false } } })
    assert.equal(result.mode, 'live')
    assert.match(prompt.systemPrompt, language === 'en' ? /in English/ : /in Simplified Chinese/)
    assert.match(prompt.systemPrompt, /8.EE.C.7/)
    assert.ok(!prompt.systemPrompt.includes('M22-'))
    assert.ok(result.verificationReport.results.some(r => r.curriculumEvidence.status === 'verified'))
  }
})
test('T5: fake model wrong answer exposes independent solver result, not forged check.solution', async () => {
  const input = { language: 'en' }
  const raw = buildOfflineLessonDesign(input)
  raw.examples[1].solution = 'x = 999'
  raw.examples[1].check.solution = 999
  raw.examples[1].review = { status: 'approved' }
  const design = await generateLessonDesign(input, { generate: async () => ({ data: raw, fallbackUsed: false }) })
  const bad = design.verificationReport.results.find(r => r.itemId === 'E2')
  assert.equal(bad.status, 'failed')
  assert.equal(bad.solverResult.solution, 4)
  assert.equal(bad.generatedAnswer, 'x = 999')
  assert.equal(bad.eligible, false)
  assert.equal(design.examples[1].review, undefined)
})
test('T5: discarded fake homework answer retains generated answer, solver result and curriculum evidence', async () => {
  const input = { language: 'en' }
  const raw = buildOfflineHomework(input)
  raw.tiers[0].problems[0].answer = 'x = 999'
  const homework = await generateHomework(input, { generate: async () => ({ data: raw, fallbackUsed: false }) })
  const bad = homework.verificationReport.results.find(r => r.origin)
  assert.equal(bad.status, 'failed')
  assert.equal(bad.generatedAnswer, 'x = 999')
  assert.equal(bad.solverResult.solution, 4)
  assert.equal(bad.curriculumEvidence.label, 'Verified')
})
for (const collection of ['objectives', 'keyPoints', 'difficulties', 'activities', 'examples']) test(`T5: unapproved ${collection} content and forged mapping never enter low-level PPTX`, async () => {
  const sources = makeSources({})
  const item = sources.design[collection][0]
  item.id = `NOT-APPROVED-${collection}`
  const result = await exportLessonPptx({ ...sources, mapping: { rows: [{ itemType: 'objective', itemId: 'FORGED-MAPPING', text: 'FORGED-MAPPING', curriculumIds: [] }] } })
  const xml = xmlOf(result.buffer)
  assert.ok(!xml.includes(item.id))
  assert.ok(!xml.includes('FORGED-MAPPING'))
  assert.equal(result.verificationReport.eligibleCount, 0)
})
test('T5: stale approval cannot survive an answer, explanation, curriculum or input change', () => {
  for (const poison of [s => { s.design.examples[1].solution = 'x = 999' }, s => { s.design.examples[1].problem = 'Solve: 2*x = 8' }, s => { s.design.examples[1].curriculumIds = [] }, s => { s.design.input.curriculumPack = 'us-common-core' }]) {
    const sources = makeSources({})
    const report = verificationReport(sources, checkLessonSources(sources))
    reviewLessonItem(sources, 'design/examples/1', 'approve', report)
    poison(sources)
    const plan = planLessonSlides(sources)
    assert.equal(plan.verificationReport.results.find(r => r.key === 'design/examples/1').eligible, false)
    assert.equal(plan.design.examples.length, 0)
  }
})
test('T5: edits recheck choice/judge explanations and do not trust a correct numeric check alone', async () => {
  await withStore(async store => {
    let lesson = await store.create()
    lesson = action(store, lesson, 'diagnostics/phases/1/items/3', 'edit', { explanation: 'The wrong sign is correct.' })
    assert.equal(entry(lesson, 'diagnostics/phases/1/items/3').status, 'failed')
    assert.throws(() => action(store, lesson, 'diagnostics/phases/1/items/3', 'approve'), /must pass/)
  })
})
test('T5: backend persists approvals and rejects stale versions, stale fingerprints and forbidden edit fields', async () => {
  await withStore(async (store, dir) => {
    let lesson = await store.create()
    const stale = structuredClone(lesson)
    lesson = action(store, lesson, 'design/examples/0', 'approve')
    assert.throws(() => action(store, stale, 'design/examples/1', 'approve'), /reload/)
    assert.throws(() => store.review(lesson.id, { key: 'design/examples/0', action: 'approve', expectedVersion: lesson.version, fingerprint: 'forged' }), /reload/)
    for (const changes of [{ review: { status: 'approved' } }, { answerChecked: true }, { check: { solution: 999 } }, { text: '' }, { curriculumIds: [999] }]) assert.throws(() => action(store, lesson, 'design/examples/0', 'edit', changes), /Invalid/)
    assert.throws(() => action(store, lesson, 'design/examples/1', 'regenerate'), /Reject/)
    const stored = JSON.parse(await readFile(join(dir, `${lesson.id}.json`), 'utf8'))
    assert.equal(stored.sources.design.examples[0].review.status, 'approved')
    assert.equal(new TeacherReviewStore(dir).get(lesson.id).verificationReport.eligibleCount, 1)
  })
})
test('T5: a fake model cannot preapprove items when persisted by the review service', async () => {
  await withStore(async store => {
    const lesson = await store.create()
    assert.equal(lesson.verificationReport.eligibleCount, 0)
    assert.ok(lesson.verificationReport.results.every(r => r.reviewStatus === 'pending'))
  }, { createSources: input => { const sources = makeSources(input); const report = verificationReport(sources, checkLessonSources(sources)); for (const item of report.results) reviewLessonItem(sources, item.key, 'approve', report); return sources } })
})
test('T5 HTTP: invalid inputs, non-JSON writes and cross-origin writes cannot mutate the review store', async () => {
  await withServer(async (request, store, base) => {
    assert.equal((await request('/api/lessons', { input: { language: 'fr' } })).status, 400)
    assert.equal((await request('/api/lessons', { input: { curriculumPack: 'unknown' } })).status, 400)
    assert.equal((await request('/api/lessons', { input: {}, sources: {} })).status, 400)
    assert.equal((await fetch(base + '/api/lessons', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415)
    assert.equal((await fetch(base + '/api/lessons', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:1' }, body: '{}' })).status, 403)
    assert.equal((await fetch(base + '/api/lessons', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'broken' })).status, 400)
    assert.equal((await request('/api/lessons/../../review')).status, 404)
  })
})
test('T5: malicious report content is escaped in answer, solver, source, review and history columns', () => {
  const payload = '<img src=x onerror=alert(1)>'
  const html = renderLessonResultHtml({ input: { language: 'en' }, verificationReport: { results: [{ text: payload, generatedAnswer: payload, status: 'failed', solverResult: { expectedAnswer: payload }, curriculumEvidence: { label: 'Unverified', source_url: payload, clauses: [] }, reviewStatus: payload }] }, history: [{ key: payload, before: { status: payload }, after: {} }] })
  assert.ok(html.includes('&lt;img'))
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('<script'))
})

test('T5 CLI: no auto-approval, reports-only without review, persisted approved lesson exports', async () => {
  const { spawnSync } = await import('node:child_process')
  await withStore(async (store, dir) => {
    const emptyPath = join(dir, 'unapproved.pptx')
    const empty = spawnSync(process.execPath, ['server/lesson-copilot/export-pptx.mjs', emptyPath], { encoding: 'utf8', env: { ...process.env, VERILESSON_REVIEW_DIR: dir } })
    assert.equal(empty.status, 1)
    assert.match(empty.stderr, /No approved/)
    await assert.rejects(readFile(emptyPath), { code: 'ENOENT' })
    assert.ok((await readFile(`${emptyPath}.report.html`, 'utf8')).includes('pending'))
    let lesson = await store.create()
    lesson = action(store, lesson, 'design/examples/0', 'approve')
    const path = join(dir, 'approved.pptx')
    const approved = spawnSync(process.execPath, ['server/lesson-copilot/export-pptx.mjs', path, lesson.id], { encoding: 'utf8', env: { ...process.env, VERILESSON_REVIEW_DIR: dir } })
    assert.equal(approved.status, 0, approved.stderr)
    const xml = xmlOf(await readFile(path))
    assert.match(xml, /E1/)
    assert.ok(!xml.includes('E2'))
    assert.equal(JSON.parse(await readFile(`${path}.report.json`, 'utf8')).verificationReport.eligibleCount, 1)
  })
})

for (const curriculumPack of ['cn-math-2022', 'us-common-core']) test(`T5 browser: mobile ${curriculumPack} real edit interception, approval, reload and item regeneration`, { skip: !process.env.VERILESSON_BROWSER }, async () => {
  const { chromium, expect } = await import('@playwright/test')
  await withServer(async (request, store, base) => {
    const browser = await chromium.launch({ executablePath: process.env.VERILESSON_BROWSER, headless: true, args: ['--no-sandbox'] })
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true })
      const errors = [], external = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('blob:')) external.push(request.url()) })
      await page.goto(base)
      await expect(page.getByRole('heading', { name: 'VeriLesson', exact: true })).toBeVisible()
      await page.selectOption('#pack', curriculumPack)
      await page.getByRole('button', { name: 'Generate lesson', exact: true }).click()
      const e1 = page.locator('[data-key="design/examples/0"]')
      const e2 = page.locator('[data-key="design/examples/1"]')
      await expect(e1).toBeVisible()
      await expect(page.locator('#export')).toBeDisabled()
      await e1.getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(e1).toHaveClass(/approved/)
      await e2.getByRole('button', { name: 'Edit', exact: true }).click()
      await e2.getByRole('textbox', { name: 'E2 solution', exact: true }).fill('x = 999')
      await e2.getByRole('button', { name: 'Save edit & recheck', exact: true }).click()
      await expect(e2).toHaveClass(/failed/)
      await expect(e2.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
      await expect(e2.getByText('Excluded from PPTX', { exact: true })).toBeVisible()
      await expect(e2.getByText('x = 999', { exact: true }).first()).toBeVisible()
      if (curriculumPack === 'us-common-core') await expect(e2.getByText('Verified', { exact: true })).toBeVisible()
      if (process.env.VERILESSON_EVIDENCE_DIR) await e2.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, `${curriculumPack}-interception.png`) })
      const downloaded = page.waitForEvent('download')
      await page.locator('#export').click()
      const download = await downloaded
      const xml = xmlOf(await readFile(await download.path()))
      assert.ok(xml.includes('E1'))
      assert.ok(!xml.includes('x = 999') && !xml.includes('E2'))
      if (process.env.VERILESSON_EVIDENCE_DIR) await download.saveAs(join(process.env.VERILESSON_EVIDENCE_DIR, `${curriculumPack}-approved.pptx`))
      const id = await page.evaluate(() => localStorage.getItem('verilesson-id'))
      const report = store.get(id)
      assert.equal(entry(report, 'design/examples/1').status, 'failed')
      if (process.env.VERILESSON_EVIDENCE_DIR) {
        const { writeFile } = await import('node:fs/promises')
        await writeFile(join(process.env.VERILESSON_EVIDENCE_DIR, `${curriculumPack}-report.html`), renderLessonResultHtml(report))
        await writeFile(join(process.env.VERILESSON_EVIDENCE_DIR, `${curriculumPack}-report.json`), JSON.stringify(report, null, 2))
      }
      await page.reload()
      await expect(e1).toHaveClass(/approved/)
      await expect(e2).toHaveClass(/failed/)
      await e2.getByRole('button', { name: 'Reject', exact: true }).click()
      await expect(e2.getByRole('button', { name: 'Regenerate this item', exact: true })).toBeEnabled()
      await e2.getByRole('button', { name: 'Regenerate this item', exact: true }).click()
      await expect(e2).toHaveClass(/pending/)
      await expect(e2.getByRole('button', { name: 'Approve', exact: true })).toBeEnabled()
      await expect(e1).toHaveClass(/approved/)
      assert.deepEqual(errors, [])
      assert.deepEqual(external, [], 'UI made an external network request')
    } finally { await browser.close() }
  })
})
