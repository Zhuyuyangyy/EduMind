// AI 备课搭档 · 模块6：可编辑 PPTX 导出（pptxgenjs）
// 从教学设计 + 三层作业 + 前/中/后测 + 课标对应表生成一份可编辑课件：全部为真实文本框 / 表格，不插图片。
// 版式：16:9（13.333in × 7.5in）。长内容按「估算行高」分页，保证文本框不超出幻灯片边界。

import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import PptxGenJS from 'pptxgenjs'

import { buildOfflineLessonDesign, validateDesignAnswers } from './lesson-design.js'
import { buildOfflineHomework, validateHomeworkAnswers } from './homework.js'
import { generateDiagnostics, validateDiagnosticAnswers } from './diagnostics.js'
import { buildCurriculumMapping, ITEM_TYPE_LABELS, EN_ITEM_TYPE_LABELS } from './mapping.js'
import { isApproved, verificationReport } from './review.js'
import { curriculumEvidence } from './curriculum/index.js'
import { mergeAnswerReports } from './answer-validation.js'
import { clone } from './checks.js'
import { modeLabel, offlineMode } from './generation.js'

export const PPTX_EXPORT_VERSION = 'lesson-pptx/v1'

/** 课件章节（顺序即幻灯片顺序）。每个章节至少 1 页，内容多时自动续页。 */
export const SECTIONS = [
  { key: 'cover', title: '封面' },
  { key: 'objectives', title: '教学目标' },
  { key: 'keyDifficulties', title: '教学重难点' },
  { key: 'process', title: '教学过程' },
  { key: 'examples', title: '例题精讲' },
  { key: 'preTest', title: '课前前测' },
  { key: 'homework', title: '三层作业' },
  { key: 'midPostTest', title: '中测 / 后测' },
  { key: 'mapping', title: '课标对应表' },
  { key: 'summary', title: '课堂小结' },
]

const SECTION_EN = { cover: 'Cover', objectives: 'Learning objectives', keyDifficulties: 'Key concepts and challenges', process: 'Learning sequence', examples: 'Worked examples', preTest: 'Before-lesson assessment', homework: 'Differentiated homework', midPostTest: 'During- and after-lesson assessments', mapping: 'Curriculum alignment', summary: 'Lesson summary' }

// ---- 版式常量（英寸） ----
export const SLIDE = { width: 13.333, height: 7.5 }
const MARGIN_X = 0.6
const TITLE_BOX = { x: MARGIN_X, y: 0.35, w: SLIDE.width - 2 * MARGIN_X, h: 0.8 }
export const BODY_BOX = { x: MARGIN_X, y: 1.3, w: SLIDE.width - 2 * MARGIN_X, h: 5.55 }
const FOOTER_BOX = { x: MARGIN_X, y: 6.92, w: SLIDE.width - 2 * MARGIN_X - 1.2, h: 0.48 }
const FONT = 'Microsoft YaHei' // 中文字体；PowerPoint / WPS 缺失时按系统东亚字体回退
const COLORS = { primary: '1F4E79', accent: 'C55A11', text: '262626', muted: '7F7F7F', light: 'EAF1FB', border: 'BFBFBF' }

const BODY_INSET = 0.1 // pptxgenjs 默认文本框内边距 ≈ 0.1in
const LINE_SPACING = 1.1 // 段内行距（倍数）
const FONT_LINE_FACTOR = 1.32 // 微软雅黑单倍行高 ≈ 字号 × 1.32（含行间距），估算时偏保守
const PARA_GAP_PT = 4

// ---- 文本尺寸估算 ----
const isWide = ch => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u3000-\u303f\u2014\u2026\u2212\u00d7\u00f7\u201c\u201d\u2018\u2019]/.test(ch)

/** 估算一段文字在给定宽度（英寸）与字号（pt）下的行数。中文 / 全角按 1em，其余按 0.55em。 */
export function estimateLines(text, fontSize, widthIn) {
  const usable = (widthIn - 2 * BODY_INSET) * 72 * 0.97 // 留 3% 余量
  let lines = 0
  for (const para of String(text ?? '').split('\n')) {
    let width = 0
    for (const ch of para) width += (isWide(ch) ? 1 : 0.55) * fontSize
    lines += Math.max(1, Math.ceil(width / usable))
  }
  return lines
}

/** 段落高度（英寸）。 */
export function estimateParagraphHeight(block, widthIn = BODY_BOX.w) {
  const size = block.fontSize
  const lines = estimateLines(block.text, size, widthIn)
  return (lines * size * FONT_LINE_FACTOR * LINE_SPACING + PARA_GAP_PT) / 72
}

// ---- 内容块 ----
const H = (text) => ({ text, fontSize: 17, bold: true, color: COLORS.primary })
const P = (text, extra = {}) => ({ text, fontSize: 15, color: COLORS.text, ...extra })
const S = (text, extra = {}) => ({ text, fontSize: 12.5, color: COLORS.muted, ...extra })

/** 把块列表按正文区高度切分成若干页；一个「组」（keepTogether）尽量不拆页。 */
export function paginateBlocks(groups, bodyHeight = BODY_BOX.h - 2 * BODY_INSET) {
  const pages = []
  let current = []
  let used = 0
  for (const group of groups) {
    const heights = group.map(b => estimateParagraphHeight(b))
    const total = heights.reduce((a, b) => a + b, 0)
    if (total <= bodyHeight) {
      if (used + total > bodyHeight && current.length) { pages.push(current); current = []; used = 0 }
      current.push(...group); used += total
      continue
    }
    // 组本身超过一页：逐块放置
    group.forEach((block, i) => {
      let h = heights[i]
      if (h > bodyHeight) { // 单段超过一页：按字数硬切
        const chunks = splitLongBlock(block, bodyHeight)
        for (const chunk of chunks) {
          const ch = estimateParagraphHeight(chunk)
          if (used + ch > bodyHeight && current.length) { pages.push(current); current = []; used = 0 }
          current.push(chunk); used += ch
        }
        return
      }
      if (used + h > bodyHeight && current.length) { pages.push(current); current = []; used = 0 }
      current.push(block); used += h
    })
  }
  if (current.length) pages.push(current)
  return pages.length ? pages : [[]]
}

function splitLongBlock(block, bodyHeight) {
  const chars = [...block.text]
  const out = []
  let start = 0
  while (start < chars.length) {
    let lo = 1, hi = chars.length - start, best = 1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (estimateParagraphHeight({ ...block, text: chars.slice(start, start + mid).join('') }) <= bodyHeight) { best = mid; lo = mid + 1 } else hi = mid - 1
    }
    out.push({ ...block, text: chars.slice(start, start + best).join('') })
    start += best
  }
  return out
}

// ---- 各章节内容 ----
const choose = (source, en, zh) => source?.input?.language === 'zh' ? zh : en
const curriculumLine = (source, item) => `${choose(source, 'Curriculum: ', '课标：')}${curriculumEvidence(item, source.input?.curriculumPack).status !== 'verified' ? 'Unverified' : item.curriculumIds.join(', ')}`

function objectiveGroups(design) {
  return (design.objectives || []).map(o => [P(`${o.id}【${o.dimension || choose(design, 'Objective', '目标')}】${o.text}`), S(curriculumLine(design, o))])
}
function keyDifficultyGroups(design) {
  const groups = [[H(choose(design, 'Key concepts', '教学重点'))]]
  ;(design.keyPoints || []).forEach((k, i) => groups.push([P(`${choose(design, 'Concept ', '重点')}${i + 1}: ${k.text}`), S(curriculumLine(design, k))]))
  groups.push([H(choose(design, 'Learning challenges', '教学难点'))])
  ;(design.difficulties || []).forEach((d, i) => groups.push([P(`${choose(design, 'Challenge ', '难点')}${i + 1}: ${d.text}`), S(`${choose(design, 'Strategy: ', '突破策略：')}${d.strategy || '—'}`), S(curriculumLine(design, d))]))
  return groups
}
function processGroups(design) {
  const groups = []
  const objectiveIds = new Set(design.objectives.map(item => item.id))
  for (const a of design.activities || []) groups.push([P(`${a.id} ${a.phase} · ${a.title} (${a.durationMin} ${choose(design, 'min', '分钟')})`, { bold: true }), S(a.description, { color: COLORS.text }), S(`${choose(design, 'Objectives: ', '对应目标：')}${(a.objectiveIds || []).filter(id => objectiveIds.has(id)).join(', ') || '—'}`)])
  return groups
}
function exampleGroups(design) {
  return (design.examples || []).map(e => [P(`${e.id}　${e.problem}`, { bold: true }), S(`${choose(design, 'Solution: ', '解：')}${e.solution}`, { color: COLORS.text }), S(curriculumLine(design, e))])
}
function diagnosticGroups(diagnostics, phaseKeys) {
  const groups = []
  for (const phase of (diagnostics?.phases || []).filter(p => phaseKeys.includes(p.phase) && p.items.length)) {
    groups.push([H(`${phase.label} (${phase.items.length} ${choose(diagnostics, 'items', '题')})`), S(phase.purpose || '')])
    for (const item of phase.items) groups.push([P(`${item.id}　${item.question}`), S(`${choose(diagnostics, 'Answer: ', '答案：')}${item.answer}　｜　${curriculumLine(diagnostics, item)}`)])
  }
  return groups
}
function homeworkGroups(homework) {
  const groups = []
  for (const tier of homework?.tiers || []) {
    if (!tier.problems.length) continue
    groups.push([H(choose(homework, `${tier.label} (${tier.problems.length} items): ${tier.goal || ''}`, `${tier.label}层（${tier.problems.length} 题）：${tier.goal || ''}`))])
    for (const p of tier.problems) groups.push([P(`${p.id}　${p.problem}`), S(`${choose(homework, 'Answer: ', '答案：')}${p.answer}　｜　${curriculumLine(homework, p)}`)])
  }
  return groups
}
function summaryGroups(design, homework, mapping) {
  const groups = [[H(choose(design, 'Teacher-approved key concepts', '教师已审批要点'))]]
  ;(design.keyPoints || []).forEach((k, i) => groups.push([P(`${i + 1}. ${k.text}`)]))
  if (mapping?.summary) {
    const s = mapping.summary
    groups.push([S(choose(design, `Curriculum coverage: ${s.coveredClauseCount}/${s.totalClauseCount}; ${s.unverifiedItems} items Unverified.`, `课标覆盖：${s.coveredClauseCount}/${s.totalClauseCount}；${s.unverifiedItems} 项 Unverified。`))])
  }
  return groups
}

// ---- 课标对应表分页 ----
const TABLE_COLS = [
  { key: 'type', label: '类型', w: 1.25 },
  { key: 'id', label: '编号', w: 1.0 },
  { key: 'text', label: '内容', w: 6.13 },
  { key: 'ids', label: '课标条目', w: 3.75 },
]
const TABLE_FONT = 10.5
const TABLE_CELL_PAD = 0.06
// LibreOffice CJK fallback uses taller line boxes than the text-block estimate.
const TABLE_LINE_FACTOR = 1.65

function mappingRowsForTable(mapping) {
  return (mapping?.rows || []).map(r => ({
    type: ((mapping.language === 'zh' ? ITEM_TYPE_LABELS : EN_ITEM_TYPE_LABELS)[r.itemType] || r.itemType) + (r.group ? `·${r.group}` : ''),
    id: r.itemId,
    text: r.text,
    ids: r.unverified ? 'Unverified' : r.curriculumIds.length ? r.curriculumIds.join('\n') : 'Unverified',
  }))
}

function estimateRowHeight(row, fontSize = TABLE_FONT) {
  const lines = Math.max(...TABLE_COLS.map(c => estimateLines(row[c.key], fontSize, c.w - 2 * TABLE_CELL_PAD + 2 * BODY_INSET)))
  return (lines * fontSize * TABLE_LINE_FACTOR) / 72 + 2 * TABLE_CELL_PAD + 0.04
}

export function paginateTableRows(rows, bodyHeight = BODY_BOX.h - 0.1, warnings = []) {
  const header = estimateRowHeight(Object.fromEntries(TABLE_COLS.map(c => [c.key, c.label])))
  const maxLines = Math.floor((bodyHeight - header - 2 * TABLE_CELL_PAD - 0.04) * 72 / (TABLE_FONT * TABLE_LINE_FACTOR))
  if (maxLines < 1) throw new RangeError('Table body cannot fit a header and one text line')
  const pages = []
  let current = []
  let used = header
  rows.forEach((row, rowIndex) => {
    const chunks = TABLE_COLS.map(c => {
      const chars = [...String(row[c.key] ?? '')]
      const parts = []
      let start = 0
      while (start < chars.length) {
        let lo = 1, hi = chars.length - start, best = 1
        while (lo <= hi) {
          const mid = (lo + hi) >> 1
          if (estimateLines(chars.slice(start, start + mid).join(''), TABLE_FONT, c.w - 2 * TABLE_CELL_PAD + 2 * BODY_INSET) <= maxLines) {
            best = mid; lo = mid + 1
          } else hi = mid - 1
        }
        parts.push(chars.slice(start, start + best).join(''))
        start += best
      }
      return parts
    })
    const count = Math.max(1, ...chunks.map(parts => parts.length))
    if (count > 1) warnings.push({ code: 'table-row-split', rowIndex, parts: count, message: `Table row ${rowIndex + 1} split into ${count} continuation rows; all cell text preserved` })
    for (let part = 0; part < count; part++) {
      const fragment = Object.fromEntries(TABLE_COLS.map((c, i) => [c.key, chunks[i][part] || '']))
      const h = estimateRowHeight(fragment)
      if (used + h > bodyHeight && current.length) { pages.push({ rows: current, height: used }); current = []; used = header }
      current.push(fragment); used += h
    }
  })
  if (current.length || !pages.length) pages.push({ rows: current, height: used })
  return pages
}

// ---- 组装 ----
function resolveSources(sources = {}) {
  const input = sources.input || sources.design?.input || {}
  const design = clone(sources.design || buildOfflineLessonDesign(input))
  const homework = clone(sources.homework || buildOfflineHomework(input))
  const diagnostics = clone(sources.diagnostics || generateDiagnostics(input))
  const currentReport = mergeAnswerReports(validateDesignAnswers(design), validateHomeworkAnswers(homework), validateDiagnosticAnswers(diagnostics))
  const discarded = [design, homework, diagnostics].flatMap(source => (source.validationReport?.results || []).filter(result => result.origin === 'discarded-model-item'))
  const validationReport = mergeAnswerReports({ results: discarded }, currentReport)
  const structuredReport = verificationReport({ design, homework, diagnostics }, validationReport)
  const approved = (item, input) => isApproved(item, input)
  for (const [collection, prefix] of [['objectives', 'O'], ['keyPoints', 'K'], ['difficulties', 'D'], ['activities', 'A']]) {
    design[collection] = (design[collection] || []).map((item, index) => ({ item, id: item.id || `${prefix}${index + 1}` })).filter(({ item }) => approved(item, design.input)).map(({ item, id }) => ({ ...item, id }))
  }
  design.examples = (design.examples || []).filter(item => item.answerChecked && approved(item, design.input))
  for (const tier of homework.tiers || []) tier.problems = tier.problems.filter(item => item.answerChecked && approved(item, homework.input))
  for (const phase of diagnostics.phases || []) phase.items = phase.items.filter(item => item.answerChecked && approved(item, diagnostics.input))
  const safeMapping = buildCurriculumMapping({ design, homework, diagnostics })
  const keyOf = item => JSON.stringify([item.itemType, item.itemId])
  const currentIds = new Set(currentReport.results.map(keyOf))
  const blocked = new Set(validationReport.results.filter(result => result.status !== 'passed' && (result.origin !== 'discarded-model-item' || !currentIds.has(keyOf(result)))).map(keyOf))
  let mapping = sources.mapping ? clone(sources.mapping) : safeMapping
  mapping.rows = mapping.rows.filter(row => !blocked.has(keyOf(row))).flatMap(row => {
    // All mapping content must come from the approved current source, never caller-supplied rows.
    const checkedRow = safeMapping.rows.find(item => keyOf(item) === keyOf(row) && item.group === row.group)
    return checkedRow ? [checkedRow] : []
  })
  if (sources.mapping) mapping = buildCurriculumMapping({ design, rows: mapping.rows })
  const generationModes = [design, homework, diagnostics].map((result, index) => ({
    source: ['design', 'homework', 'diagnostics'][index],
    mode: result.mode === 'live' ? 'live' : 'offline',
    degradationReason: result.mode === 'live' ? null : (result.degradationReason || offlineMode().degradationReason),
  }))
  const offline = generationModes.filter(result => result.mode === 'offline')
  const degradationReason = offline.length ? {
    code: offline[0].degradationReason.code,
    message: [...new Set(offline.map(result => result.degradationReason.message))].join('; '),
  } : null
  return { design, homework, diagnostics, mapping, validationReport, verificationReport: structuredReport, generationModes, mode: offline.length ? 'offline' : 'live', degradationReason }
}

/** 生成幻灯片计划（不依赖 pptxgenjs，便于测试分页与边界）。 */
export function planLessonSlides(sources = {}) {
  const resolved = resolveSources(sources)
  const { design, homework, diagnostics, mapping } = resolved
  const warnings = []
  const slides = []
  const addPaged = (section, groups) => {
    const pages = paginateBlocks(groups)
    pages.forEach((blocks, i) => slides.push({
      section: section.key,
      title: section.title + (pages.length > 1 ? `（${i + 1}/${pages.length}）` : ''),
      kind: 'text',
      blocks,
      estimatedHeight: blocks.reduce((s, b) => s + estimateParagraphHeight(b), 0),
    }))
  }
  for (const section of SECTIONS.map(s => ({ ...s, title: choose(design, SECTION_EN[s.key], s.title) }))) {
    switch (section.key) {
      case 'cover': slides.push({ section: 'cover', title: design.input?.chapter || '未命名章节', kind: 'cover' }); break
      case 'objectives': addPaged(section, objectiveGroups(design)); break
      case 'keyDifficulties': addPaged(section, keyDifficultyGroups(design)); break
      case 'process': addPaged(section, processGroups(design)); break
      case 'examples': addPaged(section, exampleGroups(design)); break
      case 'preTest': addPaged(section, diagnosticGroups(diagnostics, ['pre'])); break
      case 'homework': addPaged(section, homeworkGroups(homework)); break
      case 'midPostTest': addPaged(section, diagnosticGroups(diagnostics, ['mid', 'post'])); break
      case 'mapping': {
        const pages = paginateTableRows(mappingRowsForTable(mapping), BODY_BOX.h - 0.1, warnings)
        pages.forEach((page, i) => slides.push({
          section: 'mapping',
          title: section.title + (pages.length > 1 ? `（${i + 1}/${pages.length}）` : ''),
          kind: 'table',
          rows: page.rows,
          rowHeights: [estimateRowHeight(Object.fromEntries(TABLE_COLS.map(c => [c.key, c.label]))), ...page.rows.map(row => estimateRowHeight(row))],
          estimatedHeight: page.height,
        }))
        break
      }
      case 'summary': addPaged(section, summaryGroups(design, homework, mapping)); break
    }
  }
  return { ...resolved, slides, warnings }
}

function textRuns(blocks, language) {
  return blocks.map(b => ({
    text: b.text,
    options: {
      fontFace: FONT, fontSize: b.fontSize, bold: !!b.bold, color: b.color,
      breakLine: true, paraSpaceAfter: PARA_GAP_PT, lineSpacingMultiple: LINE_SPACING,
      lang: language,
    },
  }))
}

function addChrome(pptx, slide, title, footer, language) {
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: SLIDE.width, h: 0.12, fill: { color: COLORS.primary }, line: { color: COLORS.primary } })
  slide.addText(title, { ...TITLE_BOX, fontFace: FONT, lang: language, fontSize: 26, bold: true, color: COLORS.primary, valign: 'middle', fit: 'shrink' })
  slide.addShape(pptx.ShapeType.line, { x: MARGIN_X, y: 1.17, w: SLIDE.width - 2 * MARGIN_X, h: 0, line: { color: COLORS.border, width: 1 } })
  slide.addText(footer, { ...FOOTER_BOX, fontFace: FONT, lang: language, fontSize: 8, color: COLORS.muted, valign: 'middle', margin: 0, fit: 'shrink' })
}

/**
 * 生成可编辑 PPTX。
 * @param {{design?:object, homework?:object, diagnostics?:object, mapping?:object, input?:object}} sources 缺省部分按离线模式补全
 * @param {{outputPath?: string}} options 传 outputPath 时同时写文件
 * @returns {Promise<{buffer: Buffer, slides: Array<{section:string,title:string,kind:string}>, outputPath?: string}>}
 */
export async function exportLessonPptx(sources = {}, options = {}) {
  if (sources.design?.controlledTestCase) throw new Error('Controlled Test Case cannot be exported')
  const plan = planLessonSlides(sources)
  const { design, homework } = plan
  const input = design.input || {}
  const meta = [input.textbookVersion, input.grade, input.chapter].filter(Boolean).join(' · ')

  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'VeriLesson'
  pptx.company = 'VeriLesson'
  pptx.title = `${input.chapter || 'Lesson'} · VeriLesson`
  const language = input.language === 'zh' ? 'zh-CN' : 'en-US'
  pptx.subject = PPTX_EXPORT_VERSION
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT }

  plan.slides.forEach((s, index) => {
    const slide = pptx.addSlide()
    slide.slideNumber = { x: SLIDE.width - MARGIN_X - 1.0, y: 6.95, w: 1.0, h: 0.35, fontFace: FONT, fontSize: 10, color: COLORS.muted, align: 'right' }
    if (s.kind === 'cover') {
      slide.background = { color: COLORS.light }
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: SLIDE.height, fill: { color: COLORS.primary }, line: { color: COLORS.primary } })
      slide.addText(input.chapter || '未命名章节', { x: 1.0, y: 2.0, w: 11.3, h: 1.4, fontFace: FONT, fontSize: 48, bold: true, color: COLORS.primary, fit: 'shrink' })
      slide.addText([input.textbookVersion, input.grade].filter(Boolean).join(' · ') || ' ', { x: 1.0, y: 3.5, w: 11.3, h: 0.6, fontFace: FONT, fontSize: 22, color: COLORS.text })
      slide.addText([
        { text: 'VeriLesson — From AI-generated to teacher-approved', options: { breakLine: true } },
        { text: `${choose(design, 'Curriculum pack: ', '课标包：')}${design.curriculumSource?.title || 'Unverified'}${design.curriculumSource?.simulated ? ' — simulated; Planned / pending source verification' : ''}`, options: { breakLine: true } },
        { text: `${modeLabel(plan)} · ${plan.verificationReport.eligibleCount} ${choose(design, 'teacher-approved items', '项已审批')}`, options: {} },
      ], { x: 1.0, y: 4.5, w: 11.3, h: 1.5, fontFace: FONT, lang: language, fontSize: 14, color: COLORS.muted, valign: 'top', lineSpacingMultiple: 1.3, fit: 'shrink' })
      slide.addText(modeLabel(plan), { ...FOOTER_BOX, fontFace: FONT, fontSize: 8, color: COLORS.muted, margin: 0, fit: 'shrink' })
      return
    }
    addChrome(pptx, slide, s.title, `${meta}\n${modeLabel(plan)}`, language)
    if (s.kind === 'table') {
      const labels = language === 'en-US' ? ['Type', 'ID', 'Content', 'Curriculum IDs'] : TABLE_COLS.map(c => c.label)
      const head = labels.map(label => ({ text: label, options: { bold: true, color: 'FFFFFF', fill: { color: COLORS.primary } } }))
      const rows = s.rows.map((r, i) => TABLE_COLS.map(c => ({
        text: r[c.key],
        options: { fill: { color: i % 2 ? 'FFFFFF' : 'F7F9FC' }, color: c.key === 'ids' && r.ids === 'unverified' ? COLORS.accent : COLORS.text },
      })))
      slide.addTable([head, ...rows], {
        x: BODY_BOX.x, y: BODY_BOX.y, w: BODY_BOX.w, h: s.estimatedHeight, colW: TABLE_COLS.map(c => c.w), rowH: s.rowHeights,
        fontFace: FONT, fontSize: TABLE_FONT, lang: language, valign: 'middle', margin: TABLE_CELL_PAD * 72,
        border: { type: 'solid', pt: 0.75, color: COLORS.border }, autoPage: false,
      })
    } else {
      slide.addText(textRuns(s.blocks, language), { ...BODY_BOX, valign: 'top', fontFace: FONT, lang: language, margin: BODY_INSET * 72 })
    }
    if (index === plan.slides.length - 1) slide.addNotes('VeriLesson — From AI-generated to teacher-approved. Editable text; only approved, verified items included.')
  })

  // write({outputType:'nodebuffer'}) 会忽略 compression；stream() 返回 DEFLATE 压缩的 Node Buffer
  const buffer = Buffer.from(await pptx.stream({ compression: true }))
  const result = {
    buffer,
    mode: plan.mode,
    degradationReason: plan.degradationReason,
    generationModes: plan.generationModes,
    validationReport: plan.validationReport,
    verificationReport: plan.verificationReport,
    input,
    warnings: plan.warnings,
    slides: plan.slides.map(({ section, title, kind, estimatedHeight }) => ({ section, title, kind, estimatedHeight })),
  }
  if (options.outputPath) {
    await mkdir(dirname(options.outputPath), { recursive: true })
    await writeFile(options.outputPath, buffer)
    result.outputPath = options.outputPath
  }
  return result
}
