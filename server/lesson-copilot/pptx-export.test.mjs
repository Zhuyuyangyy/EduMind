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
const { buildOfflineLessonDesign } = await import('./lesson-design.js')
const { buildOfflineHomework } = await import('./homework.js')
const { generateDiagnostics } = await import('./diagnostics.js')
const { buildCurriculumMapping } = await import('./mapping.js')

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
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'intermediate', commonMistakes: ['移项不变号'] },
}
const design = buildOfflineLessonDesign(input)
const homework = buildOfflineHomework(input)
const diagnostics = generateDiagnostics(input)
const mapping = buildCurriculumMapping({ design, homework, diagnostics })
const sources = { design, homework, diagnostics, mapping }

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
  const plan = planLessonSlides({ ...sources, design: { ...design, objectives: long } })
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
  const b = await exportLessonPptx({ input })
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
