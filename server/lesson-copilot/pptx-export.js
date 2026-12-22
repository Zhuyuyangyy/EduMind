// AI 备课搭档 · 模块6：可编辑 PPTX 导出（pptxgenjs）
// 从教学设计 + 三层作业 + 前/中/后测 + 课标对应表生成一份可编辑课件：全部为真实文本框 / 表格，不插图片。
// 版式：16:9（13.333in × 7.5in）。长内容按「估算行高」分页，保证文本框不超出幻灯片边界。

import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import PptxGenJS from 'pptxgenjs'

import { buildOfflineLessonDesign, validateDesignAnswers } from './lesson-design.js'
import { buildOfflineHomework, validateHomeworkAnswers } from './homework.js'
import { generateDiagnostics, validateDiagnosticAnswers } from './diagnostics.js'
import { buildCurriculumMapping, ITEM_TYPE_LABELS } from './mapping.js'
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
const ids = list => (list && list.length ? list.join('、') : '（未映射，unverified）')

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
function objectiveGroups(design) {
  return (design.objectives || []).map(o => [
    P(`${o.id}【${o.dimension || '目标'}】${o.text}`),
    S(`课标：${ids(o.curriculumIds)}`),
  ])
}

function keyDifficultyGroups(design) {
  const groups = [[H('教学重点')]]
  ;(design.keyPoints || []).forEach((k, i) => groups.push([P(`重点${i + 1}：${k.text}`), S(`课标：${ids(k.curriculumIds)}`)]))
  groups.push([H('教学难点')])
  ;(design.difficulties || []).forEach((d, i) => groups.push([
    P(`难点${i + 1}：${d.text}${d.unverified ? '（unverified）' : ''}`),
    S(`突破策略：${d.strategy || '—'}`, { color: COLORS.text }),
    S(`课标：${ids(d.curriculumIds)}`),
  ]))
  return groups
}

function processGroups(design) {
  const total = (design.activities || []).reduce((s, a) => s + (Number(a.durationMin) || 0), 0)
  const groups = [[S(`共 ${design.activities?.length || 0} 个环节，合计约 ${total} 分钟`)]]
  for (const a of design.activities || []) {
    groups.push([
      P(`${a.id} ${a.phase} · ${a.title}（${a.durationMin} 分钟）`, { bold: true }),
      S(a.description, { color: COLORS.text }),
      S(`对应目标：${(a.objectiveIds || []).join('、') || '—'}`),
    ])
  }
  return groups
}

function exampleGroups(design) {
  return (design.examples || []).map(e => [
    P(`${e.id}　${e.problem}`, { bold: true }),
    S(`解：${e.solution}`, { color: COLORS.text }),
    S(`课标：${ids(e.curriculumIds)}`),
  ])
}

function diagnosticGroups(diagnostics, phaseKeys) {
  const groups = []
  for (const phase of (diagnostics?.phases || []).filter(p => phaseKeys.includes(p.phase))) {
    groups.push([H(`${phase.label}（${phase.items.length} 题）`), S(phase.purpose || '')])
    for (const item of phase.items) {
      groups.push([P(`${item.id}　${item.question}`), S(`答案：${item.answer}　｜　课标：${ids(item.curriculumIds)}`)])
    }
  }
  return groups
}

function homeworkGroups(homework) {
  const groups = []
  if (homework?.recommendation) groups.push([S(`推荐层级：${homework.recommendation.label || homework.recommendation.tier}。${homework.recommendation.reason || ''}`, { color: COLORS.accent })])
  for (const tier of homework?.tiers || []) {
    groups.push([H(`${tier.label}层（${tier.problems.length} 题）${tier.goal ? '：' + tier.goal : ''}`)])
    for (const p of tier.problems) {
      groups.push([P(`${p.id}　${p.problem}`), S(`答案：${p.answer}　｜　课标：${ids(p.curriculumIds)}`)])
    }
  }
  return groups
}

function summaryGroups(design, homework, mapping) {
  const groups = [[H('本课要点')]]
  ;(design.keyPoints || []).forEach((k, i) => groups.push([P(`${i + 1}. ${k.text}`)]))
  groups.push([H('解题流程')], [P('审题 → 设未知数 → 找等量关系列方程 → 解方程 → 检验（代入 + 实际意义）→ 作答')])
  const mistakes = design.input?.learnerProfile?.commonMistakes || []
  if (mistakes.length) groups.push([H('本班易错点提醒')], [P(mistakes.join('；'))])
  if (homework?.recommendation) groups.push([H('课后作业')], [P(`建议完成「${homework.recommendation.label || homework.recommendation.tier}」层作业，学有余力者挑战上一层。`)])
  if (mapping?.summary) {
    const s = mapping.summary
    groups.push([S(`课标覆盖：${s.coveredClauseCount}/${s.totalClauseCount} 条课标被覆盖；${s.mappedItems}/${s.totalItems} 项已映射，${s.unverifiedItems} 项标记 unverified。`)])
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

function mappingRowsForTable(mapping) {
  return (mapping?.rows || []).map(r => ({
    type: (ITEM_TYPE_LABELS[r.itemType] || r.itemType) + (r.group ? `·${r.group}` : ''),
    id: r.itemId,
    text: r.text,
    ids: r.curriculumIds.length ? r.curriculumIds.join('\n') : 'unverified',
  }))
}

function estimateRowHeight(row, fontSize = TABLE_FONT) {
  const lines = Math.max(...TABLE_COLS.map(c => estimateLines(row[c.key], fontSize, c.w - 2 * TABLE_CELL_PAD + 2 * BODY_INSET)))
  return (lines * fontSize * FONT_LINE_FACTOR) / 72 + 2 * TABLE_CELL_PAD + 0.04
}

export function paginateTableRows(rows, bodyHeight = BODY_BOX.h - 0.1, warnings = []) {
  const header = estimateRowHeight(Object.fromEntries(TABLE_COLS.map(c => [c.key, c.label])))
  const maxLines = Math.floor((bodyHeight - header - 2 * TABLE_CELL_PAD - 0.04) * 72 / (TABLE_FONT * FONT_LINE_FACTOR))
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
  const input = sources.input || sources.design?.input || { chapter: '一元一次方程' }
  const design = clone(sources.design || buildOfflineLessonDesign(input))
  const homework = clone(sources.homework || buildOfflineHomework(input))
  const diagnostics = clone(sources.diagnostics || generateDiagnostics(input))
  const currentReport = mergeAnswerReports(validateDesignAnswers(design), validateHomeworkAnswers(homework), validateDiagnosticAnswers(diagnostics))
  const discarded = [design, homework, diagnostics].flatMap(source => (source.validationReport?.results || []).filter(result => result.origin === 'discarded-model-item'))
  const validationReport = mergeAnswerReports({ results: discarded }, currentReport)
  design.examples = (design.examples || []).filter(item => item.answerChecked)
  for (const tier of homework.tiers || []) tier.problems = tier.problems.filter(item => item.answerChecked)
  for (const phase of diagnostics.phases || []) phase.items = phase.items.filter(item => item.answerChecked)
  const safeMapping = buildCurriculumMapping({ design, homework, diagnostics })
  const keyOf = item => JSON.stringify([item.itemType, item.itemId])
  const currentIds = new Set(currentReport.results.map(keyOf))
  const blocked = new Set(validationReport.results.filter(result => result.status !== 'passed' && (result.origin !== 'discarded-model-item' || !currentIds.has(keyOf(result)))).map(keyOf))
  let mapping = sources.mapping ? clone(sources.mapping) : safeMapping
  mapping.rows = mapping.rows.filter(row => !blocked.has(keyOf(row))).flatMap(row => {
    if (!['example', 'homework', 'diagnostic'].includes(row.itemType)) return [row]
    // Never export a stale answer-bearing mapping row over the checked current source.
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
  return { design, homework, diagnostics, mapping, validationReport, generationModes, mode: offline.length ? 'offline' : 'live', degradationReason }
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
  for (const section of SECTIONS) {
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

function textRuns(blocks) {
  return blocks.map(b => ({
    text: b.text,
    options: {
      fontFace: FONT, fontSize: b.fontSize, bold: !!b.bold, color: b.color,
      breakLine: true, paraSpaceAfter: PARA_GAP_PT, lineSpacingMultiple: LINE_SPACING,
      lang: 'zh-CN',
    },
  }))
}

function addChrome(pptx, slide, title, footer) {
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: SLIDE.width, h: 0.12, fill: { color: COLORS.primary }, line: { color: COLORS.primary } })
  slide.addText(title, { ...TITLE_BOX, fontFace: FONT, lang: 'zh-CN', fontSize: 26, bold: true, color: COLORS.primary, valign: 'middle', fit: 'shrink' })
  slide.addShape(pptx.ShapeType.line, { x: MARGIN_X, y: 1.17, w: SLIDE.width - 2 * MARGIN_X, h: 0, line: { color: COLORS.border, width: 1 } })
  slide.addText(footer, { ...FOOTER_BOX, fontFace: FONT, lang: 'zh-CN', fontSize: 8, color: COLORS.muted, valign: 'middle', margin: 0, fit: 'shrink' })
}

/**
 * 生成可编辑 PPTX。
 * @param {{design?:object, homework?:object, diagnostics?:object, mapping?:object, input?:object}} sources 缺省部分按离线模式补全
 * @param {{outputPath?: string}} options 传 outputPath 时同时写文件
 * @returns {Promise<{buffer: Buffer, slides: Array<{section:string,title:string,kind:string}>, outputPath?: string}>}
 */
export async function exportLessonPptx(sources = {}, options = {}) {
  const plan = planLessonSlides(sources)
  const { design, homework } = plan
  const input = design.input || {}
  const meta = [input.textbookVersion, input.grade, input.chapter].filter(Boolean).join(' · ')

  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'EduMind AI 备课搭档'
  pptx.company = 'EduMind'
  pptx.title = `${input.chapter || '课件'} · 教学课件`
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
      const level = { basic: '基础', intermediate: '中等', advanced: '较好' }[input.learnerProfile?.level] || '中等'
      slide.addText([
        { text: `学情水平：${level}　｜　推荐作业层级：${homework?.recommendation?.label || '—'}`, options: { breakLine: true } },
        { text: `课标依据：${design.curriculumSource?.title || '义务教育数学课程标准（2022年版）'}`, options: { breakLine: true } },
        { text: `${modeLabel(plan)}　｜　EduMind · AI 备课搭档`, options: {} },
      ], { x: 1.0, y: 4.5, w: 11.3, h: 1.5, fontFace: FONT, fontSize: 14, color: COLORS.muted, valign: 'top', lineSpacingMultiple: 1.3, fit: 'shrink' })
      slide.addText(modeLabel(plan), { ...FOOTER_BOX, fontFace: FONT, fontSize: 8, color: COLORS.muted, margin: 0, fit: 'shrink' })
      return
    }
    addChrome(pptx, slide, s.title, `${meta}\n${modeLabel(plan)}`)
    if (s.kind === 'table') {
      const head = TABLE_COLS.map(c => ({ text: c.label, options: { bold: true, color: 'FFFFFF', fill: { color: COLORS.primary } } }))
      const rows = s.rows.map((r, i) => TABLE_COLS.map(c => ({
        text: r[c.key],
        options: { fill: { color: i % 2 ? 'FFFFFF' : 'F7F9FC' }, color: c.key === 'ids' && r.ids === 'unverified' ? COLORS.accent : COLORS.text },
      })))
      slide.addTable([head, ...rows], {
        x: BODY_BOX.x, y: BODY_BOX.y, w: BODY_BOX.w, h: s.estimatedHeight, colW: TABLE_COLS.map(c => c.w), rowH: s.rowHeights,
        fontFace: FONT, fontSize: TABLE_FONT, lang: 'zh-CN', valign: 'middle', margin: TABLE_CELL_PAD * 72,
        border: { type: 'solid', pt: 0.75, color: COLORS.border }, autoPage: false,
      })
    } else {
      slide.addText(textRuns(s.blocks), { ...BODY_BOX, valign: 'top', fontFace: FONT, margin: BODY_INSET * 72 })
    }
    if (index === plan.slides.length - 1) slide.addNotes('本课件由 EduMind AI 备课搭档生成，全部内容为可编辑文本，可直接在 PowerPoint / WPS 中修改。')
  })

  // write({outputType:'nodebuffer'}) 会忽略 compression；stream() 返回 DEFLATE 压缩的 Node Buffer
  const buffer = Buffer.from(await pptx.stream({ compression: true }))
  const result = {
    buffer,
    mode: plan.mode,
    degradationReason: plan.degradationReason,
    generationModes: plan.generationModes,
    validationReport: plan.validationReport,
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
