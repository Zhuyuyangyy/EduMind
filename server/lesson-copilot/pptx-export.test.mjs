import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateRawSync } from 'node:zlib'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 确保离线
delete process.env.LLM_API_URL
delete process.env.LLM_API_KEY

const { exportLessonPptx, planLessonSlides, paginateBlocks, estimateLines, SECTIONS, SLIDE, BODY_BOX } = await import('./pptx-export.js')
const { buildOfflineLessonDesign, generateLessonDesign } = await import('./lesson-design.js')
const { buildOfflineHomework, generateHomework } = await import('./homework.js')
const { generateDiagnostics } = await import('./diagnostics.js')
const { buildCurriculumMapping } = await import('./mapping.js')
const { renderLessonResultHtml } = await import('./result-view.js')
const { OFFLINE_REASONS, requestLessonJson } = await import('./generation.js')
const { checkLessonSources } = await import('./review-store.js')
const { verificationReport, reviewLessonItem } = await import('./review.js')

// Existing content/pagination tests now explicitly perform teacher approval before export.
function approvePassed(sources) {
  const report = verificationReport(sources, checkLessonSources(sources))
  for (const item of report.results.filter(r => r.key && r.status === 'passed')) reviewLessonItem(sources, item.key, 'approve', report)
  return sources
}

/** 极简 zip 读取（中央目录 + stored/deflate），不依赖第三方包。 */
function readZip(buffer) {
  let eocd = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  assert.ok(eocd >= 0, 'not a zip: no end-of-central-directory record')
  const count = buffer.readUInt16LE(eocd + 10)
  let p = buffer.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let n = 0; n < count; n++) {
    assert.equal(buffer.readUInt32LE(p), 0x02014b50, 'bad central directory entry')
    const method = buffer.readUInt16LE(p + 10)
    const compSize = buffer.readUInt32LE(p + 20)
    const nameLen = buffer.readUInt16LE(p + 28)
    const extraLen = buffer.readUInt16LE(p + 30)
    const commentLen = buffer.readUInt16LE(p + 32)
    const localOffset = buffer.readUInt32LE(p + 42)
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen)
    const lNameLen = buffer.readUInt16LE(localOffset + 26)
    const lExtraLen = buffer.readUInt16LE(localOffset + 28)
    const start = localOffset + 30 + lNameLen + lExtraLen
    const raw = buffer.subarray(start, start + compSize)
    files.set(name, method === 0 ? raw : inflateRawSync(raw))
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

const slideXmls = files => [...files.keys()]
  .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]))
  .map(name => files.get(name).toString('utf8'))
const plainText = xml => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join('\n')

const input = {
  language: 'zh',
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'intermediate', commonMistakes: ['移项不变号'] },
}
const design = buildOfflineLessonDesign(input)
const homework = buildOfflineHomework(input)
const diagnostics = generateDiagnostics(input)
const mapping = buildCurriculumMapping({ design, homework, diagnostics })
const sources = approvePassed({ design, homework, diagnostics, mapping })

test('pptx: valid zip with ppt/slides/*.xml, slide count matches the section plan', async () => {
  const { buffer, slides } = await exportLessonPptx(sources)
  assert.ok(Buffer.isBuffer(buffer))
  assert.equal(buffer.subarray(0, 2).toString('latin1'), 'PK')
  const files = readZip(buffer)
  for (const part of ['[Content_Types].xml', 'ppt/presentation.xml']) assert.ok(files.has(part), `missing ${part}`)
  const xmls = slideXmls(files)
  assert.equal(xmls.length, slides.length, 'slide XML count ≠ planned slides')
  assert.equal((files.get('ppt/presentation.xml').toString().match(/<p:sldId /g) || []).length, slides.length)

  // 每个章节至少 1 页，且按 SECTIONS 顺序出现
  const order = [...new Set(slides.map(s => s.section))]
  assert.deepEqual(order, SECTIONS.map(s => s.key))
  assert.equal(slides.filter(s => s.section === 'cover').length, 1)
  // 每页标题文字确实写在对应幻灯片里
  slides.forEach((s, i) => assert.ok(plainText(xmls[i]).includes(s.title), `slide ${i + 1} missing title ${s.title}`))
})

test('pptx: key text present as editable text (chapter, curriculum id, homework answer), no images', async () => {
  const { buffer } = await exportLessonPptx(sources)
  const files = readZip(buffer)
  const xmls = slideXmls(files)
  const all = xmls.map(plainText).join('\n')
  assert.ok(plainText(xmls[0]).includes('一元一次方程'), 'cover lacks chapter title')
  assert.ok(all.includes('M22-4-ALG-EQ-02'), 'curriculum id missing')
  const hwAnswer = homework.tiers[1].problems[0].answer
  assert.ok(all.includes(`答案：${hwAnswer}`), `homework answer ${hwAnswer} missing`)
  for (const tier of homework.tiers) assert.ok(all.includes(`${tier.label}层`), `tier ${tier.label} missing`)
  for (const phase of diagnostics.phases) assert.ok(all.includes(phase.label), `${phase.label} missing`)
  for (const o of design.objectives) assert.ok(all.includes(o.text), `objective ${o.id} missing`)
  // 课标对应表：每一行的编号都出现在表格中
  const tableXml = xmls.filter(x => x.includes('<a:tbl>')).join('\n')
  assert.ok(tableXml, 'mapping table missing')
  for (const row of mapping.rows) assert.ok(plainText(tableXml).includes(row.itemId), `mapping row ${row.itemId} missing`)
  assert.ok(![...files.keys()].some(name => name.startsWith('ppt/media/') && !name.endsWith('/')), 'pptx should not embed images')
  assert.ok(xmls[1].includes('typeface="Microsoft YaHei"'), 'Chinese font not set')
})

test('pptx: every shape within slide bounds; estimated content fits its box', async () => {
  const { buffer, slides } = await exportLessonPptx(sources)
  const EMU = 914400
  const maxX = Math.round(SLIDE.width * EMU) + 1
  const maxY = Math.round(SLIDE.height * EMU) + 1
  slideXmls(readZip(buffer)).forEach((xml, i) => {
    for (const m of xml.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)) {
      const [x, y, cx, cy] = m.slice(1).map(Number)
      assert.ok(x + cx <= maxX && y + cy <= maxY, `slide ${i + 1}: shape out of bounds (${x},${y},${cx},${cy})`)
    }
  })
  for (const s of slides.filter(s => s.kind !== 'cover')) {
    assert.ok(s.estimatedHeight <= BODY_BOX.h, `${s.title}: estimated ${s.estimatedHeight.toFixed(2)}in > ${BODY_BOX.h}in`)
  }
})

test('pptx: long content splits across continuation slides', () => {
  const long = Array.from({ length: 30 }, (_, i) => ({
    id: `O${i + 1}`, dimension: '测试', text: '能根据现实情境理解方程的意义，从实际问题中找出等量关系，设未知数列出一元一次方程。'.repeat(2), curriculumIds: ['M22-4-ALG-EQ-01'],
  }))
  const plan = planLessonSlides(approvePassed({ ...sources, design: { ...design, objectives: long } }))
  const objSlides = plan.slides.filter(s => s.section === 'objectives')
  assert.ok(objSlides.length >= 3, `expected ≥3 objective slides, got ${objSlides.length}`)
  assert.match(objSlides[0].title, /（1\/\d+）$/)
  for (const s of objSlides) assert.ok(s.estimatedHeight <= BODY_BOX.h)
  // 所有目标都被放进了某一页
  const placed = objSlides.flatMap(s => s.blocks.map(b => b.text)).filter(t => /^O\d+【/.test(t))
  assert.equal(placed.length, long.length)
  // 单段超长文本被硬切，且字数不丢
  const huge = { text: '方'.repeat(3000), fontSize: 15 }
  const pages = paginateBlocks([[huge]])
  assert.ok(pages.length > 1)
  assert.equal(pages.flat().map(b => b.text).join('').length, 3000)
  // 估算：中文 1em，ASCII 约 0.55em
  assert.ok(estimateLines('中'.repeat(100), 15, 6) > estimateLines('a'.repeat(100), 15, 6))
})

test('pptx: deterministic offline output and optional file write', async () => {
  const a = await exportLessonPptx(sources)
  const b = await exportLessonPptx(approvePassed({ design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) }))
  const xa = slideXmls(readZip(a.buffer))
  const xb = slideXmls(readZip(b.buffer))
  assert.deepEqual(a.slides, b.slides)
  assert.deepEqual(xa, xb, 'slide XML differs between runs')

  const dir = await mkdtemp(join(tmpdir(), 'lesson-pptx-'))
  try {
    const outputPath = join(dir, 'nested', 'lesson.pptx')
    const res = await exportLessonPptx(sources, { outputPath })
    assert.equal(res.outputPath, outputPath)
    const written = await readFile(outputPath)
    assert.equal(written.length, res.buffer.length)
    assert.equal(slideXmls(readZip(written)).length, res.slides.length)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

const freshSources = () => approvePassed({ design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) })
const allXml = result => slideXmls(readZip(result.buffer)).join('\n')

const badCases = [
  ['example', s => { const item = s.design.examples[0]; item.solution = 'x = 999'; return item }],
  ['homework-number', s => { const item = s.homework.tiers[0].problems[0]; item.answer = 'x = 999'; return item }],
  ['homework-unit', s => { const item = s.homework.tiers[1].problems[2]; item.answer = '999人'; return item }],
  ['homework-judge', s => { const item = s.homework.tiers[0].problems[2]; item.answer = '否'; return item }],
  ['homework-multiple-values', s => { const item = s.homework.tiers[2].problems[3]; item.answer = '5辆客车，999名学生'; return item }],
  ['homework-check-only', s => { const item = s.homework.tiers[0].problems[0]; item.check.solution = 999; return item }],
]
for (const phase of ['pre', 'mid', 'post']) for (const type of ['number', 'choice', 'judge']) {
  badCases.push([`${phase}-${type}`, s => {
    const block = s.diagnostics.phases.find(p => p.phase === phase)
    let item = block.items.find(p => p.type === type)
    if (!item) {
      item = structuredClone(s.diagnostics.phases[0].items.find(p => p.type === type))
      block.items.push(item)
    }
    item.answer = type === 'number' ? 999 : type === 'choice' ? 'A' : item.answer === '是' ? '否' : '是'
    return item
  }])
}
for (const [name, poison] of badCases) {
  test(`T1: ${name} wrong answer is blocked, including mapping XML and forged validation flags`, async () => {
    const s = freshSources()
    const item = poison(s)
    const marker = `BLOCKED-${name}`
    item.id = marker
    item.answerChecked = true
    item.answerValidation = { status: 'passed' }
    s.mapping = buildCurriculumMapping(s)
    const before = structuredClone(s)
    const result = await exportLessonPptx(s)
    const entry = result.validationReport.results.find(r => r.itemId === marker)
    assert.equal(entry.status, 'rejected')
    assert.ok(entry.reason)
    assert.ok(result.validationReport.blockedCount >= 1)
    assert.ok(!allXml(result).includes(marker), 'bad item leaked into slide XML / mapping table')
    assert.deepEqual(s, before, 'export must not mutate caller sources')
    assert.ok(renderLessonResultHtml(result).includes(marker), 'UI report must identify the blocked item')
  })
}

test('T1: no-check wrong equation answers and unsupported questions never enter PPTX', async () => {
  const s = freshSources()
  s.design.examples.push({ id: 'BLOCKED-no-check', problem: '解方程：2x = 8', solution: 'x = 999', curriculumIds: [] })
  s.homework.tiers[0].problems.push({ id: 'BLOCKED-unsupported', problem: '开放应用题', answer: '42', check: { equation: 'x = 42', solution: 42 }, curriculumIds: [] })
  s.mapping = buildCurriculumMapping(s)
  const result = await exportLessonPptx(s)
  assert.equal(result.validationReport.results.find(r => r.itemId === 'BLOCKED-no-check').status, 'rejected')
  assert.equal(result.validationReport.results.find(r => r.itemId === 'BLOCKED-unsupported').status, 'unsupported')
  assert.ok(!allXml(result).includes('BLOCKED-'))
})

test('T1: actual displayed equation answer wins over a correct but forged check.solution', async () => {
  const s = freshSources()
  s.design.examples.push({ id: 'BLOCKED-forged-check', problem: '解方程：2x = 8', solution: 'x = 999', check: { equation: '2*x = 8', solution: 4 }, curriculumIds: [] })
  s.design.examples.push({ id: 'VERIFIED-no-check', problem: '解方程：2x = 8', solution: 'x = 4', curriculumIds: [] })
  approvePassed(s)
  const result = await exportLessonPptx(s)
  assert.ok(!allXml(result).includes('BLOCKED-forged-check'))
  assert.ok(allXml(result).includes('VERIFIED-no-check'))
  assert.equal(result.validationReport.results.find(r => r.itemId === 'VERIFIED-no-check').status, 'passed')
})

test('T1: generated wrong answers are reported; homework fallback retains rejected item evidence', async () => {
  const rawDesign = buildOfflineLessonDesign(input)
  rawDesign.examples[0].solution = 'x = 999'
  const generated = await generateLessonDesign(input, { generate: async () => ({ data: rawDesign, fallbackUsed: false }) })
  assert.equal(generated.examples[0].answerChecked, false)
  assert.equal(generated.validationReport.results[0].status, 'rejected')
  const rawHw = buildOfflineHomework(input)
  rawHw.tiers[0].problems[0].id = 'BLOCKED-generated'
  rawHw.tiers[0].problems[0].answer = 'x = 999'
  const hw = await generateHomework(input, { generate: async () => ({ data: rawHw, fallbackUsed: false }) })
  assert.ok(!hw.tiers[0].problems.some(p => p.id === 'BLOCKED-generated'))
  assert.equal(hw.validationReport.results.find(r => r.itemId === 'BLOCKED-generated').status, 'rejected')
  const exported = await exportLessonPptx({ design: generated, homework: hw })
  assert.ok(!allXml(exported).includes('BLOCKED-generated'))
  assert.equal(exported.validationReport.results.find(r => r.itemId === 'BLOCKED-generated').status, 'rejected')
  for (const tier of rawHw.tiers) for (const item of tier.problems) item.answer = '999'
  const fallback = await generateHomework(input, { generate: async () => ({ data: rawHw, fallbackUsed: false }) })
  assert.equal(fallback.mode, 'offline')
  assert.equal(fallback.degradationReason.code, 'invalid-output')
  assert.equal(fallback.validationReport.results.find(r => r.itemId === 'BLOCKED-generated').status, 'rejected')
})

test('T1: fallback reusing an item id preserves discarded evidence and replaces stale mapping text', async () => {
  const raw = buildOfflineHomework(input)
  for (const tier of raw.tiers) for (const item of tier.problems) item.answer = '999'
  const fallback = await generateHomework(input, { generate: async () => ({ data: raw, fallbackUsed: false }) })
  const mapping = buildCurriculumMapping({ design, homework: raw, diagnostics })
  mapping.rows.find(row => row.itemType === 'homework' && row.itemId === 'HW-B1').text = 'BLOCKED-stale-mapping'
  const result = await exportLessonPptx(approvePassed({ design, homework: fallback, diagnostics, mapping }))
  const entries = result.validationReport.results.filter(item => item.itemType === 'homework' && item.itemId === 'HW-B1')
  assert.ok(entries.some(item => item.origin === 'discarded-model-item' && item.status === 'rejected'))
  assert.ok(entries.some(item => !item.origin && item.status === 'passed'))
  assert.ok(!allXml(result).includes('BLOCKED-stale-mapping'))
  assert.ok(slideXmls(readZip(result.buffer)).map(plainText).join('\n').includes('答案：x = 4'))
})

test('T1: unknown choice/judge rules, nonlinear equations and unverified worked solutions fail closed', async () => {
  const s = freshSources()
  s.design.examples.push(
    { id: 'BLOCKED-nonlinear', problem: '解方程：x*x = 4', solution: 'x = 2', curriculumIds: [] },
    { id: 'BLOCKED-ambiguous', problem: '解方程：0*x = 0', solution: 'x = 999', curriculumIds: [] },
    { id: 'BLOCKED-worked', problem: '解方程：2x = 8', solution: 'x = 4。答：x = 999foo', curriculumIds: [] },
  )
  s.diagnostics.phases[0].items.push(
    { id: 'BLOCKED-new-choice', type: 'choice', question: '新选择题 A.1 B.2', answer: 'A', check: { equation: 'x = 1', solution: 1 }, curriculumIds: [] },
    { id: 'BLOCKED-new-judge', type: 'judge', question: '新判断题', answer: '是', check: { equation: 'x = 1', solution: 1 }, curriculumIds: [] },
  )
  const result = await exportLessonPptx(s)
  for (const item of result.validationReport.results.filter(r => r.itemId.startsWith('BLOCKED-'))) assert.equal(item.status, 'unsupported')
  assert.ok(!allXml(result).includes('BLOCKED-'))
})

test('T1: directly stated linear equations support parentheses, fractions and alternate variables', async () => {
  const s = freshSources()
  s.design.examples.push(
    { id: 'VERIFIED-fraction', problem: '解方程：(x + 2)/2 − (2x − 1)/3 = 1', solution: 'x = 2', curriculumIds: [] },
    { id: 'VERIFIED-variable', problem: '解方程：2*(a + 1) = 10', solution: 'a = 4', curriculumIds: [] },
  )
  s.homework.tiers[0].problems.push({ id: 'BLOCKED-variable', problem: '解方程：3*x = 12', answer: 'a = 4', curriculumIds: [] })
  const result = await exportLessonPptx(approvePassed(s))
  assert.ok(allXml(result).includes('VERIFIED-fraction'))
  assert.ok(allXml(result).includes('VERIFIED-variable'))
  assert.ok(!allXml(result).includes('BLOCKED-variable'))
})

test('T1: duplicate ids do not hide a rejected result in the validation report', async () => {
  const s = freshSources()
  const item = structuredClone(s.homework.tiers[0].problems[0])
  item.answer = 'x = 999'
  s.homework.tiers[0].problems.unshift(item)
  const result = await exportLessonPptx(s)
  assert.ok(result.validationReport.results.some(r => r.itemId === item.id && r.status === 'rejected'))
  const text = slideXmls(readZip(result.buffer)).map(plainText).join('\n')
  assert.ok(!text.includes('答案：x = 999'))
})

const xmlText = xml => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")).join('')

test('T2: 200 rows plus huge cells preserve every row and character in actual PPTX XML', async () => {
  const s = freshSources()
  const rows = Array.from({ length: 200 }, (_, i) => ({ itemType: 'objective', itemId: `ROW-${String(i).padStart(3, '0')}`, text: `内容-${i}-END`, curriculumIds: ['M22-4-ALG-EQ-01'] }))
  rows[73].text = `LONG-START-${'超长表格内容&<>'.repeat(700)}-LONG-END`
  rows[74].itemId = 'LONG-ID-'.repeat(200)
  rows[75].curriculumIds = Array.from({ length: 150 }, () => 'M22-4-ALG-EQ-02')
  s.design.objectives = rows.map(row => ({ id: row.itemId, text: row.text, curriculumIds: row.curriculumIds }))
  approvePassed(s)
  s.mapping = { ...buildCurriculumMapping(s), rows }
  const plan = planLessonSlides(s)
  const result = await exportLessonPptx(s)
  const tables = slideXmls(readZip(result.buffer)).filter(xml => xml.includes('<a:tbl>'))
  const tableSlides = plan.slides.filter(slide => slide.kind === 'table')
  assert.ok(tables.length > 5)
  assert.equal(tables.length, tableSlides.length)
  const exportedRows = tables.flatMap(xml => [...xml.matchAll(/<a:tr h="\d+">([\s\S]*?)<\/a:tr>/g)].slice(1).map(match => [...match[1].matchAll(/<a:tc(?: [^>]*)?>([\s\S]*?)<\/a:tc>/g)].map(cell => xmlText(cell[1]))))
  assert.equal(exportedRows.length, tableSlides.reduce((count, slide) => count + slide.rows.length, 0))
  assert.equal(exportedRows.map(row => row[1]).join(''), rows.map(row => row.itemId).join(''))
  assert.equal(exportedRows.map(row => row[2]).join(''), rows.map(row => row.text).join(''))
  assert.equal(exportedRows.map(row => row[3]).join(''), rows.map(row => row.curriculumIds.join('')).join(''))
  for (const slide of tableSlides) assert.ok(slide.estimatedHeight <= BODY_BOX.h)
  for (const xml of tables) {
    const height = [...xml.matchAll(/<a:tr h="(\d+)">/g)].reduce((sum, match) => sum + Number(match[1]), 0)
    assert.ok(height <= Math.ceil(BODY_BOX.h * 914400))
  }
  assert.ok(result.warnings.some(w => w.code === 'table-row-split' && w.rowIndex === 73 && w.parts > 1))
  assert.ok(renderLessonResultHtml(result).includes('Table row 74 split'))
})

for (const [name, options, reason] of [
  ['no-key', {}, 'missing-key'],
  ['timeout', { generate: () => new Promise(() => {}), timeoutMs: 5 }, 'timeout'],
  ['non-JSON', { generate: async () => ({ data: 'This is not JSON', fallbackUsed: false }) }, 'non-json'],
]) {
  test(`T3: ${name} downgrade reason appears in result, UI and every PPTX footer`, async () => {
    const design = await generateLessonDesign(input, options)
    const homework = await generateHomework(input, options)
    for (const generated of [design, homework]) {
      assert.equal(generated.mode, 'offline')
      assert.deepEqual(generated.degradationReason, { code: reason, message: OFFLINE_REASONS[reason] })
      assert.ok(renderLessonResultHtml(generated).includes(OFFLINE_REASONS[reason]))
    }
    const result = await exportLessonPptx({ design, homework })
    assert.equal(result.mode, 'offline')
    for (const xml of slideXmls(readZip(result.buffer))) {
      assert.ok(xml.includes('Offline template mode'))
      assert.ok(xml.includes(OFFLINE_REASONS[reason]))
    }
    assert.ok(renderLessonResultHtml(result).includes('Offline template mode'))
    assert.ok(renderLessonResultHtml(result).includes(OFFLINE_REASONS[reason]))
  })
}

for (const empty of [undefined, null, '', '  ', {}, []]) {
  test(`T3: empty model data ${JSON.stringify(empty)} is never marked live`, async () => {
    const options = { generate: async () => ({ data: empty, fallbackUsed: false }) }
    for (const generate of [generateLessonDesign, generateHomework]) {
      const generated = await generate(input, options)
      assert.equal(generated.mode, 'offline')
      assert.equal(generated.degradationReason.code, 'empty-response')
    }
  })
}

test('T3: thrown timeout / provider fallback / schema error retain distinct reasons; live fake output is live', async () => {
  const timedOut = await generateLessonDesign(input, { generate: async () => { throw new DOMException('timeout', 'TimeoutError') } })
  assert.equal(timedOut.degradationReason.code, 'timeout')
  const invalidJson = await generateHomework(input, { generate: async () => ({ data: null, fallbackUsed: true, rawTextPreview: 'not JSON' }) })
  assert.equal(invalidJson.degradationReason.code, 'non-json')
  const invalidSchema = await generateLessonDesign(input, { generate: async () => ({ data: { objectives: [] }, fallbackUsed: false }) })
  assert.equal(invalidSchema.degradationReason.code, 'invalid-output')
  const live = await generateLessonDesign(input, { generate: async () => ({ data: design, fallbackUsed: false }) })
  assert.equal(live.mode, 'live')
  assert.equal(live.degradationReason, null)
  assert.ok(renderLessonResultHtml(live).includes('Live model mode'))
})

test('T3: local transport handles fake HTTP envelopes without contacting an external model', async () => {
  const fetchBefore = globalThis.fetch
  const urlBefore = process.env.LLM_API_URL
  const keyBefore = process.env.LLM_API_KEY
  process.env.LLM_API_URL = 'http://127.0.0.1:1'
  process.env.LLM_API_KEY = 'offline-test-placeholder'
  try {
    for (const [body, code] of [
      ['', 'empty-response'], ['not JSON', 'non-json'],
      [JSON.stringify({ choices: [{ message: { content: '' } }] }), 'empty-response'],
      [JSON.stringify({ choices: [{ message: { content: 'not JSON' } }] }), 'non-json'],
    ]) {
      globalThis.fetch = async () => new Response(body)
      const result = await requestLessonJson({ systemPrompt: '', userPrompt: '' })
      assert.equal(result.mode, 'offline')
      assert.equal(result.degradationReason.code, code)
    }
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(design) } }] }))
    assert.equal((await generateLessonDesign(input)).mode, 'live')
    globalThis.fetch = async () => { throw new DOMException('Timed out', 'TimeoutError') }
    assert.equal((await generateHomework(input)).degradationReason.code, 'timeout')
  } finally {
    globalThis.fetch = fetchBefore
    if (urlBefore === undefined) delete process.env.LLM_API_URL; else process.env.LLM_API_URL = urlBefore
    if (keyBefore === undefined) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = keyBefore
  }
})

test('UI: mode reasons, blocked ids and table warnings are escaped, with no network or scripts', () => {
  const payload = '<script>alert("x")</script>'
  const html = renderLessonResultHtml({ mode: 'offline', degradationReason: { message: payload }, warnings: [{ message: payload }], validationReport: { checkedCount: payload, passedCount: 0, blockedCount: 1, results: [{ itemId: payload, status: 'rejected', reason: payload }] } })
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(!html.includes('<script'))
  assert.ok(!html.includes('src='))
})
