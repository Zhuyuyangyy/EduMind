// AI 备课搭档 · 模块5：课标对应表
// 把教学设计（+ 作业 + 诊断）中的每一项展开成一行：{itemType, itemId, text, curriculumIds, clauseExcerpts, unverified}，
// 并按课标条目汇总覆盖情况。导出 JSON / CSV / Markdown。

import { getClauses, curriculumEvidence } from './curriculum/index.js'
import { clauseExcerpt } from './checks.js'

export const MAPPING_SCHEMA_VERSION = 'curriculum-mapping/v1'
export const ITEM_TYPE_LABELS = {
  objective: '教学目标',
  keyPoint: '教学重点',
  difficulty: '教学难点',
  example: '例题',
  homework: '作业',
  diagnostic: '诊断题',
}

export const EN_ITEM_TYPE_LABELS = { objective: 'Learning objective', keyPoint: 'Key concept', difficulty: 'Learning challenge', activity: 'Learning activity', example: 'Worked example', homework: 'Homework', diagnostic: 'Assessment' }

function row(itemType, itemId, text, item, extra = {}) {
  const curriculumIds = Array.isArray(item.curriculumIds) ? [...item.curriculumIds] : []
  return {
    itemType,
    itemId,
    text,
    curriculumIds,
    clauseExcerpts: curriculumIds.map(id => clauseExcerpt(id) ?? '（课标库中不存在）'),
    unverified: item.unverified === true,
    ...extra,
  }
}

/**
 * @param {{ design: object, homework?: object, diagnostics?: object }} sources
 */
export function buildCurriculumMapping({ design, homework, diagnostics, rows: suppliedRows } = {}) {
  if (!design) throw new Error('design is required')
  const rows = suppliedRows || []
  if (!suppliedRows) {
    for (const item of design.objectives || []) rows.push(row('objective', item.id, item.text, item))
    ;(design.keyPoints || []).forEach((item, i) => rows.push(row('keyPoint', item.id || `K${i + 1}`, item.text, item)))
    ;(design.difficulties || []).forEach((item, i) => rows.push(row('difficulty', item.id || `D${i + 1}`, item.text, item)))
    for (const item of design.examples || []) rows.push(row('example', item.id, item.problem, item))
    for (const tier of homework?.tiers || []) {
      for (const item of tier.problems) rows.push(row('homework', item.id, item.problem, item, { group: tier.label }))
    }
    for (const phase of diagnostics?.phases || []) {
      for (const item of phase.items) rows.push(row('diagnostic', item.id, item.question, item, { group: phase.label }))
    }
  }

  const packId = design.input?.curriculumPack
  for (const item of rows) {
    const evidence = curriculumEvidence(item, packId)
    item.unverified = evidence.status !== 'verified'
    item.curriculumEvidence = evidence
    item.clauseExcerpts = item.curriculumIds.map(id => {
      const clause = evidence.clauses.find(c => c.id === id)
      return clause?.verified ? clause.text.slice(0, 40) + (clause.text.length > 40 ? '…' : '') : 'Unverified — pending source verification'
    })
  }
  const coverage = getClauses(packId).map(clause => {
    const hits = rows.filter(r => r.curriculumIds.includes(clause.id))
    const byType = {}
    for (const hit of hits) byType[hit.itemType] = (byType[hit.itemType] || 0) + 1
    return {
      clauseId: clause.id,
      kind: clause.kind,
      section: clause.source?.section,
      excerpt: clause.verified ? clause.text.slice(0, 40) : 'Planned / pending source verification',
      verified: clause.verified,
      itemCount: hits.length,
      byType,
      itemIds: hits.map(hit => hit.itemId),
    }
  })

  const missingBoth = rows.filter(r => r.curriculumIds.length === 0 && !r.unverified)
  return {
    schemaVersion: MAPPING_SCHEMA_VERSION,
    language: design.input?.language || 'en',
    curriculumPack: packId || 'cn-math-2022',
    chapter: design.input?.chapter,
    rows,
    coverage,
    summary: {
      totalItems: rows.length,
      mappedItems: rows.filter(r => r.curriculumIds.length > 0).length,
      unverifiedItems: rows.filter(r => r.unverified).length,
      missingBothCount: missingBoth.length,
      missingBothItemIds: missingBoth.map(r => r.itemId),
      coveredClauseCount: coverage.filter(c => c.itemCount > 0).length,
      totalClauseCount: coverage.length,
      uncoveredClauseIds: coverage.filter(c => c.itemCount === 0).map(c => c.clauseId),
    },
  }
}

export const toJson = mapping => JSON.stringify(mapping, null, 2)

const csvCell = value => {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** CSV（逗号分隔，多个 id / 摘录用 " | " 连接）。bom: true 时加 UTF-8 BOM 方便 Excel 打开中文。 */
export function toCsv(mapping, { bom = false } = {}) {
  const header = ['itemType', 'itemTypeLabel', 'group', 'itemId', 'text', 'curriculumIds', 'clauseExcerpts', 'unverified']
  const lines = [header.join(',')]
  for (const r of mapping.rows) {
    lines.push([r.itemType, (mapping.language === 'zh' ? ITEM_TYPE_LABELS : EN_ITEM_TYPE_LABELS)[r.itemType], r.group || '', r.itemId, r.text, r.curriculumIds.join(' | '), r.clauseExcerpts.join(' | '), r.unverified].map(csvCell).join(','))
  }
  return `${bom ? '\uFEFF' : ''}${lines.join('\n')}\n`
}

const mdCell = value => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function toMarkdown(mapping) {
  if (mapping.language !== 'zh') {
    const s = mapping.summary
    return [`# Curriculum alignment: ${mdCell(mapping.chapter || '')}`, '', `${s.totalItems} items; ${s.mappedItems} mapped; ${s.unverifiedItems} Unverified. Coverage ${s.coveredClauseCount}/${s.totalClauseCount}.`, '', '## Item alignment', '', '| Type | Group | ID | Content | Curriculum IDs | Original quotation | Evidence |', '| --- | --- | --- | --- | --- | --- | --- |', ...mapping.rows.map(r => `| ${EN_ITEM_TYPE_LABELS[r.itemType]} | ${mdCell(r.group || '')} | ${mdCell(r.itemId)} | ${mdCell(r.text)} | ${r.curriculumIds.map(mdCell).join('<br>')} | ${r.clauseExcerpts.map(mdCell).join('<br>')} | ${r.unverified ? 'Unverified' : 'Verified'} |`), '', '## Curriculum coverage', '', ...mapping.coverage.map(c => `${c.clauseId}: ${c.itemCount} items — ${mdCell(c.excerpt)}`), ''].join('\n')
  }
  const out = [`# 课标对应表：${mapping.chapter || ''}`, '']
  const s = mapping.summary
  out.push(`共 ${s.totalItems} 项，已映射 ${s.mappedItems} 项，未核实（unverified）${s.unverifiedItems} 项，缺少映射且未标记 ${s.missingBothCount} 项；课标条目覆盖 ${s.coveredClauseCount}/${s.totalClauseCount}。`, '')
  out.push('## 逐项对应', '', '| 类型 | 分组 | 编号 | 内容 | 课标条目 | 课标原文摘录 | 未核实 |', '| --- | --- | --- | --- | --- | --- | --- |')
  for (const r of mapping.rows) {
    out.push(`| ${ITEM_TYPE_LABELS[r.itemType]} | ${mdCell(r.group || '')} | ${r.itemId} | ${mdCell(r.text)} | ${r.curriculumIds.join('<br>') || '—'} | ${r.clauseExcerpts.map(mdCell).join('<br>') || '—'} | ${r.unverified ? '是' : ''} |`)
  }
  out.push('', '## 课标条目覆盖', '', '| 课标条目 | 类别 | 原文摘录 | 覆盖项数 | 分布 |', '| --- | --- | --- | --- | --- |')
  for (const c of mapping.coverage) {
    const dist = Object.entries(c.byType).map(([type, n]) => `${ITEM_TYPE_LABELS[type]}×${n}`).join('、') || '未覆盖'
    out.push(`| ${c.clauseId} | ${c.kind} | ${mdCell(c.excerpt)} | ${c.itemCount} | ${dist} |`)
  }
  return `${out.join('\n')}\n`
}
