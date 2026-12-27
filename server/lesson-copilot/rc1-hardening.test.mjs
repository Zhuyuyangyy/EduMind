import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { inflateRawSync } from 'node:zlib'
import { modelReadiness, runEvidenceE2E } from './evidence-e2e.mjs'
import { TeacherReviewStore } from './review-store.js'
import { exportLessonPptx, paginateTableRows, estimateLines } from './pptx-export.js'
import { generateLessonDesign, buildOfflineLessonDesign } from './lesson-design.js'
import { generateHomework } from './homework.js'
import { renderLessonResultHtml } from './result-view.js'

const row = (lesson, key) => lesson.verificationReport.results.find(item => item.key === key)
const act = (store, lesson, key, action, changes) => store.review(lesson.id, { key, action, changes, expectedVersion: lesson.version, fingerprint: row(lesson, key).fingerprint })
async function withStore(t) {
  const directory = await mkdtemp(join(tmpdir(), 'rc1-hardening-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return new TeacherReviewStore(directory)
}
function slideText(buffer) {
  let end = buffer.length - 22
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--
  assert.ok(end >= 0)
  let position = buffer.readUInt32LE(end + 16)
  const parts = []
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    const size = buffer.readUInt32LE(position + 20), nameSize = buffer.readUInt16LE(position + 28), extra = buffer.readUInt16LE(position + 30), comment = buffer.readUInt16LE(position + 32), local = buffer.readUInt32LE(position + 42)
    const name = buffer.toString('utf8', position + 46, position + 46 + nameSize)
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) parts.push((buffer.readUInt16LE(position + 10) === 0 ? buffer.subarray(start, start + size) : inflateRawSync(buffer.subarray(start, start + size))).toString())
    position += 46 + nameSize + extra + comment
  }
  return parts.join('\n')
}

test('RC1 evidence: empty/placeholder/unsafe endpoint configuration is not model readiness', () => {
  assert.equal(modelReadiness({}).ready, false)
  assert.equal(modelReadiness({ LLM_API_KEY: '<your-key>', LLM_API_URL: '<endpoint>', LLM_MODEL: '<model>' }).ready, false)
  for (const endpoint of ['not a URL', 'http://external.invalid/chat', 'https://user:pass@external.invalid/chat', 'https://external.invalid/chat?key=secret', 'http://127.0.0.1:1/chat']) assert.equal(modelReadiness({ LLM_API_KEY: 'fixture-key', LLM_API_URL: endpoint, LLM_MODEL: 'fixture-model' }).ready, false)
})

test('RC1 evidence: no-key one-command run is explicitly Sample, never a live result or teacher evidence', async t => {
  const store = await withStore(t)
  const previous = process.env.LLM_API_KEY
  delete process.env.LLM_API_KEY
  try {
    const report = await runEvidenceE2E({ directory: store.directory, screenshots: false })
    assert.equal(report.realModel.status, 'Not run')
    assert.deepEqual(report.realModel.acceptedLiveComponents, [])
    assert.ok(report.generationModes.every(item => item.mode === 'offline'))
    assert.match(report.humanTeacherApproval, /Pending/)
    assert.match(await readFile(join(store.directory, '01-generated.html'), 'utf8'), /Sample Mode/)
    assert.equal(JSON.parse(await readFile(join(store.directory, '01-generated.json'), 'utf8')).verificationReport.eligibleCount, 0)
    assert.ok(report.exportEvidence.bytes > 0)
  } finally { if (previous !== undefined) process.env.LLM_API_KEY = previous }
})

test('RC1 evidence: live acceptance CLI returns nonzero when only Sample Mode ran', () => {
  const result = spawnSync(process.execPath, ['server/lesson-copilot/evidence-e2e.mjs', '--check'], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  assert.equal(result.status, 2)
  assert.equal(JSON.parse(result.stdout).ready, false)
})

for (const [name, status, content, expected] of [
  ['unauthorized', 401, '{}', 'request-failed'],
  ['non-JSON envelope', 200, 'not JSON', 'non-json'],
  ['empty response', 200, '', 'empty-response'],
  ['invalid schema', 200, JSON.stringify({ choices: [{ message: { content: '{"objectives":[]}' } }] }), 'invalid-output'],
  ['null model item', 200, JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ...buildOfflineLessonDesign({ language: 'en' }), examples: [null] }) } }] }), 'invalid-output'],
]) test(`RC1 local HTTP transport fixture (NOT real model): ${name} explicitly downgrades`, async () => {
  let calls = 0
  const server = createServer((request, response) => { calls++; request.resume(); response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(content) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const before = { LLM_API_KEY: process.env.LLM_API_KEY, LLM_API_URL: process.env.LLM_API_URL }
  process.env.LLM_API_KEY = 'local-transport-fixture-not-real'
  process.env.LLM_API_URL = `http://127.0.0.1:${server.address().port}`
  try {
    const result = await generateLessonDesign({ language: 'en', curriculumPack: 'us-common-core' })
    assert.equal(calls, 1)
    assert.equal(result.mode, 'offline')
    assert.equal(result.degradationReason.code, expected)
    assert.match(renderLessonResultHtml(result), /Sample Mode/)
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
  }
})

test('RC1 model boundary fixture: timeout is explicit and does not use a fabricated live result', async () => {
  const result = await generateHomework({ language: 'en' }, { generate: () => new Promise(() => {}), timeoutMs: 5 })
  assert.equal(result.mode, 'offline')
  assert.equal(result.degradationReason.code, 'timeout')
})

test('RC1 gate: wrong displayed answer remains failed even with cached passed flags', async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en', curriculumPack: 'us-common-core' })
  lesson = act(store, lesson, 'design/examples/1', 'edit', { solution: 'x = 999' })
  const persisted = store.load(lesson.id)
  Object.assign(persisted.sources.design.examples[1], { answerChecked: true, answerValidation: { status: 'passed' } })
  store.save(persisted)
  lesson = store.get(lesson.id)
  assert.equal(row(lesson, 'design/examples/1').status, 'failed')
  assert.equal(row(lesson, 'design/examples/1').solverResult.solution, 4)
  assert.throws(() => act(store, lesson, 'design/examples/1', 'approve'), /must pass/)
})

test('RC1 gate: even a correct edit clears approval, forces fresh verification and reapproval', async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en', curriculumPack: 'us-common-core' })
  const key = 'design/examples/0'
  lesson = act(store, lesson, key, 'approve')
  const approved = structuredClone(lesson)
  lesson = act(store, lesson, key, 'edit', { problem: 'Solve: 3*x = 12', solution: 'x = 4' })
  assert.equal(row(lesson, key).status, 'passed')
  assert.equal(row(lesson, key).reviewStatus, 'pending')
  assert.equal(lesson.verificationReport.eligibleCount, 0)
  assert.throws(() => act(store, approved, key, 'approve'), /reload/)
  assert.ok(!slideText((await exportLessonPptx(lesson.sources)).buffer).includes('3*x = 12'))
  lesson = act(store, lesson, key, 'approve')
  assert.ok(slideText((await exportLessonPptx(lesson.sources)).buffer).includes('3*x = 12'))
})

test('RC1 gate: rejecting an already approved item removes it from native PPTX and mapping', async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en', curriculumPack: 'us-common-core' })
  lesson = act(store, lesson, 'design/examples/0', 'approve')
  lesson = act(store, lesson, 'design/examples/1', 'approve')
  lesson = act(store, lesson, 'design/examples/1', 'reject')
  assert.equal(row(lesson, 'design/examples/1').reviewStatus, 'rejected')
  const xml = slideText((await exportLessonPptx(lesson.sources)).buffer)
  assert.match(xml, />E1(?:[<　【\s])/)
  assert.ok(!/>E2(?:[<　【\s])/.test(xml))
})

test('RC1 gate: unsupported answer stays Unverified and cannot be approved/exported', async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en' })
  lesson = act(store, lesson, 'design/examples/0', 'edit', { problem: 'Solve: x*x = 4', solution: 'x = 2' })
  assert.equal(row(lesson, 'design/examples/0').status, 'unverified')
  assert.throws(() => act(store, lesson, 'design/examples/0', 'approve'), /must pass/)
  assert.equal(lesson.verificationReport.eligibleCount, 0)
  assert.match(renderLessonResultHtml(lesson), /Verification unverified/)
  assert.ok(!slideText((await exportLessonPptx(lesson.sources)).buffer).includes('x*x = 4'))
})

test('RC1 gate: mixed/outside curriculum IDs remain Unverified after correct answer approval', async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en', curriculumPack: 'us-common-core' })
  lesson = act(store, lesson, 'design/examples/0', 'edit', { curriculumIds: ['8.EE.C.7', 'OUTSIDE-WHITELIST'] })
  assert.equal(row(lesson, 'design/examples/0').curriculumEvidence.label, 'Unverified')
  lesson = act(store, lesson, 'design/examples/0', 'approve')
  assert.equal(row(store.get(lesson.id), 'design/examples/0').curriculumEvidence.label, 'Unverified')
  const xml = slideText((await exportLessonPptx(lesson.sources)).buffer)
  assert.match(xml, /Curriculum: Unverified/)
  assert.ok(!xml.includes('OUTSIDE-WHITELIST'))
})

test('RC1 deployment contract: isolated non-root target, health, persistence and loopback judge port', async () => {
  const dockerfile = await readFile(new URL('../../Dockerfile', import.meta.url), 'utf8')
  const compose = await readFile(new URL('../../deploy/lesson-review.compose.yml', import.meta.url), 'utf8')
  assert.match(dockerfile, /FROM api AS lesson-review[\s\S]*USER edumind[\s\S]*\/health[\s\S]*review-server\.mjs/)
  assert.match(compose, /target: lesson-review/)
  assert.match(compose, /127\.0\.0\.1:4318:4318/)
  assert.match(compose, /lesson_review_data:\/app\/output/)
  assert.match(compose, /read_only: true/)
  assert.ok(!/LLM_API_KEY|mysql|depends_on/.test(compose))
})

test('RC1 PPTX: CJK long-cell pagination reserves taller fallback-font line boxes', () => {
  const pages = paginateTableRows([{ type: 'objective', id: 'LONG-CJK', text: '长表格内容与原生可编辑文字&。'.repeat(350), ids: '8.EE.C.7' }])
  assert.ok(pages.length > 1)
  assert.equal(pages.flatMap(page => page.rows).map(row => row.text).join(''), '长表格内容与原生可编辑文字&。'.repeat(350))
  for (const page of pages) {
    const lines = Math.max(...page.rows.map(row => estimateLines(row.text, 10.5, 6.13 - 0.12 + 0.2)))
    assert.ok(page.height >= lines * 10.5 * 1.6 / 72, 'CJK line-height safety margin was lost')
    assert.ok(page.height <= 5.45)
  }
})

for (const endpoint of ['https://localhost/chat', 'https://localhost./chat', 'https://127.0.0.1/chat', 'https://[::1]/chat', 'https://10.1.2.3/chat', 'https://fixture.invalid/chat', 'https://fixture.test/chat', 'https://example.com/chat']) test(`Submission evidence: fixture endpoint ${endpoint} cannot qualify as a real-provider configuration`, () => {
  const readiness = modelReadiness({ LLM_API_KEY: 'fixture-not-real', LLM_API_URL: endpoint, LLM_MODEL: 'fixture-model' })
  assert.equal(readiness.ready, false)
  assert.equal(readiness.endpointPresent, false)
  assert.ok(!JSON.stringify(readiness).includes('fixture-not-real'))
})

test('Submission evidence: two CLI reruns isolate artifacts and cannot return a green live result for Sample Mode', async t => {
  const store = await withStore(t)
  const env = { PATH: process.env.PATH, VERILESSON_E2E_DIR: store.directory }
  const runs = Array.from({ length: 2 }, () => spawnSync(process.execPath, ['server/lesson-copilot/evidence-e2e.mjs', '--sample'], { encoding: 'utf8', env }))
  const summaries = runs.map(result => { assert.equal(result.status, 2, result.stderr); return JSON.parse(result.stdout) })
  assert.notEqual(summaries[0].evidenceDirectory, summaries[1].evidenceDirectory)
  for (const summary of summaries) {
    assert.equal(summary.liveAcceptance.passed, false)
    assert.equal(summary.realModel.status, 'Not run')
    assert.deepEqual(JSON.parse(await readFile(join(summary.evidenceDirectory, 'summary.json'), 'utf8')), summary)
    assert.equal(JSON.parse(await readFile(join(summary.evidenceDirectory, '01-generated.json'), 'utf8')).verificationReport.eligibleCount, 0)
  }
})

test('Submission evidence: optional screenshot failure preserves generation summary without manual or live acceptance', async t => {
  const store = await withStore(t)
  const summary = await runEvidenceE2E({ directory: store.directory, sample: true, screenshots: join(store.directory, 'nonexistent-chromium') })
  assert.match(summary.screenshots.status, /^Failed/)
  assert.equal(summary.liveAcceptance.passed, false)
  assert.match(summary.humanTeacherApproval, /Pending/)
  assert.deepEqual(JSON.parse(await readFile(join(store.directory, 'summary.json'), 'utf8')), summary)
})

for (const [problem, solution] of [
  ['Solve: x*x = 4', 'x = 2'],
  ['Solve: x - x = 0', 'x = 0'],
  ['Solve: 0*x = 1', 'x = 1'],
  ['Solve: x/0 = 1', 'x = 0'],
  ['Solve: x + y = 4', 'x = 2'],
  ['Solve: 2*x = 4', 'x = 2; x = 999'],
]) test(`Submission gate: ambiguous or unsupported displayed content stays blocked (${problem}; ${solution})`, async t => {
  const store = await withStore(t)
  let lesson = await store.create({ language: 'en' })
  const key = 'design/examples/0'
  lesson = act(store, lesson, key, 'edit', { problem, solution })
  assert.equal(row(lesson, key).status, 'unverified')
  assert.equal(row(lesson, key).eligible, false)
  assert.throws(() => act(store, lesson, key, 'approve'), /must pass/)
  assert.ok(!slideText((await exportLessonPptx(lesson.sources)).buffer).includes(problem))
})

test('Submission gate: invalid edits, cross-item fingerprints and stale actions leave persisted history/version unchanged', async t => {
  const store = await withStore(t)
  const lesson = await store.create({ language: 'en' })
  const key = 'design/examples/0'
  const before = await readFile(store.path(lesson.id), 'utf8')
  for (const changes of [null, [], {}, { review: { status: 'approved' } }, { check: { solution: 999 } }, { curriculumIds: [17] }, { durationMin: Infinity }, { solution: ' ' }, { solution: 'x'.repeat(20001) }]) {
    assert.throws(() => act(store, lesson, key, 'edit', changes), /Invalid/)
    assert.equal(await readFile(store.path(lesson.id), 'utf8'), before)
  }
  for (const payload of [
    { expectedVersion: String(lesson.version), fingerprint: row(lesson, key).fingerprint },
    { expectedVersion: lesson.version, fingerprint: row(lesson, 'design/examples/1').fingerprint },
    { expectedVersion: lesson.version, fingerprint: row(lesson, key).fingerprint, action: 'auto-approve' },
  ]) {
    assert.throws(() => store.review(lesson.id, { key, action: 'approve', ...payload }))
    assert.equal(await readFile(store.path(lesson.id), 'utf8'), before)
  }
})
