// AI 备课搭档 · 模块4：前测 / 中测 / 后测
// 离线、确定性：题目手写，答案由测试代入 check.equation 自动核算；只引用课标库已收录的 id。
// scoreDiagnostic() 给出得分与等级，前测结果可传给 homework.recommendTier() 改变作业层级推荐。

import { getClauses, mapTemplateCurriculum } from './curriculum/index.js'
import { bilingualReferences, localizeAnswerItem, phaseEnglish } from './localization.js'
import { normalizeInput } from './lesson-design.js'
import { clone, isMappedOrFlagged, isNonEmptyString, parseNumber, sanitizeCurriculumIds } from './checks.js'
import { mergeAnswerReports, validateAnswerItems } from './answer-validation.js'
import { verificationReport } from './review.js'
import { offlineMode } from './generation.js'
import * as linearEquationTemplate from './templates/yiyuan-yici-fangcheng.js'

export const DIAGNOSTICS_SCHEMA_VERSION = 'diagnostics/v1'
export const PHASES = [
  { key: 'pre', label: '前测', purpose: '课前了解已有基础（方程的意义、方程的解、等式的基本性质）' },
  { key: 'mid', label: '中测', purpose: '课中检查解法步骤（移项、去括号、去分母）是否掌握' },
  { key: 'post', label: '后测', purpose: '课后检验综合应用：列方程解决实际问题并检验合理性' },
]
export const MIN_ITEMS_PER_PHASE = 3
// 得分率等级，与 homework.js 的层级一一对应
export const SCORE_BANDS = [
  { band: 'needs-support', minRatio: 0, tier: 'basic' },
  { band: 'on-track', minRatio: 0.6, tier: 'improve' },
  { band: 'mastered', minRatio: 0.85, tier: 'extend' },
]

// type: number（填数值）| choice（单选，答案为选项字母）| judge（判断，答案“是”/“否”）
const BANK = {
  pre: [
    { id: 'PRE-1', type: 'choice', question: '下列式子中，是方程的是（  ）A. 3x − 1  B. 2 + 3 = 5  C. x + 2 = 7  D. x > 3', answer: 'C', curriculumIds: ['M22-4-ALG-EQ-01'] },
    { id: 'PRE-2', type: 'judge', question: 'x = 2 是方程 3x − 1 = 5 的解吗？（填“是”或“否”）', answer: '是', check: { equation: '3*x - 1 = 5', solution: 2 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'PRE-3', type: 'choice', question: '若 a = b，下列变形一定正确的是（  ）A. a + 2 = b − 2  B. 3a = 3b  C. a/c = b/c  D. a − 1 = b + 1', answer: 'B', curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'PRE-4', type: 'number', question: '解方程：x − 4 = 6，x = ?', answer: 10, check: { equation: 'x - 4 = 6', solution: 10 }, curriculumIds: ['M22-4-ALG-EQ-02'] },
    { id: 'PRE-5', type: 'number', question: '解方程：2x + 1 = 9，x = ?', answer: 4, check: { equation: '2*x + 1 = 9', solution: 4 }, curriculumIds: ['M22-4-ALG-EQ-02'] },
  ],
  mid: [
    { id: 'MID-1', type: 'number', question: '解方程：4x − 3 = 2x + 7，x = ?', answer: 5, check: { equation: '4*x - 3 = 2*x + 7', solution: 5 }, curriculumIds: ['M22-4-ALG-EQ-02'] },
    { id: 'MID-2', type: 'number', question: '解方程：2(x − 3) = x + 1，x = ?', answer: 7, check: { equation: '2*(x - 3) = x + 1', solution: 7 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'MID-3', type: 'number', question: '解方程：x/2 − 1 = (x − 2)/3，x = ?', answer: 2, check: { equation: 'x/2 - 1 = (x - 2)/3', solution: 2 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'MID-4', type: 'judge', question: '小明解方程 3x + 5 = 2x 时，第一步写成 3x + 2x = −5。这一步移项正确吗？（填“是”或“否”）', answer: '否', explanation: '2x 从右边移到左边应变号为 −2x，正确为 3x − 2x = −5，x = −5。', check: { equation: '3*x + 5 = 2*x', solution: -5 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
  ],
  post: [
    { id: 'POST-1', type: 'number', question: '解方程：(x + 3)/2 − 1 = (2x + 1)/5，x = ?', answer: -3, check: { equation: '(x + 3)/2 - 1 = (2*x + 1)/5', solution: -3 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'POST-2', type: 'number', question: '一项工作，甲单独做10天完成，乙单独做15天完成。两人合作几天完成？', answer: 6, check: { equation: 'x/10 + x/15 = 1', solution: 6 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'POST-3', type: 'number', question: '某商品按进价提高50%后标价，再打八折出售，每件获利40元。进价是多少元？', answer: 200, check: { equation: '1.5*0.8*x - x = 40', solution: 200 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-08'] },
    { id: 'POST-4', type: 'judge', question: '设某班有 x 名学生，小华列出方程 3x + 2 = 30。这个方程的解符合“人数”的实际意义吗？（填“是”或“否”）', answer: '否', explanation: '3x = 28，x = 28/3 不是正整数，不符合人数的实际意义，应检查等量关系。', check: { equation: '3*x + 2 = 30', solution: '28/3' }, curriculumIds: ['M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02'] },
  ],
}

function findBank(chapter) {
  return linearEquationTemplate.CHAPTER_KEYWORDS.some(keyword => chapter.includes(keyword)) ? BANK : null
}

function skeletonPhase(phase, chapter, language) {
  return Array.from({ length: MIN_ITEMS_PER_PHASE }, (_, i) => ({
    id: `${phase.key.toUpperCase()}-${i + 1}`,
    type: 'open',
    question: language === 'en' ? `${chapter}: ${phaseEnglish[phase.key][0]} item ${i + 1} (teacher completion required)` : `「${chapter}」${phase.label}第${i + 1}题（待教师补充）`,
    answer: language === 'en' ? 'Teacher completion required' : '（待补充）',
    curriculumIds: [],
    unverified: true,
  }))
}

/** 生成三段诊断（离线、确定性）。 */
export function generateDiagnostics(rawInput = {}) {
  const input = normalizeInput(rawInput)
  const knownIds = new Set(getClauses(input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id))
  const bank = findBank(input.chapter)
  const warnings = []
  if (!bank) warnings.push(input.language === 'en' ? `No offline question bank for ${input.chapter}; teacher completion required. Alignment is Unverified.` : `暂无「${input.chapter || '未指定章节'}」的诊断题库，已生成待补充骨架，全部标记 unverified。`)
  const phases = PHASES.map(phase => {
    const items = bank ? clone(bank[phase.key]) : skeletonPhase(phase, input.chapter, input.language)
    for (const item of items) {
      if (bank) {
        localizeAnswerItem(item, input.language, 'diagnostic')
        mapTemplateCurriculum(item, input.curriculumPack)
      }
      item.phase = phase.key
      item.points = 1
      sanitizeCurriculumIds(item, knownIds)
    }
    const [label, purpose] = input.language === 'en' ? phaseEnglish[phase.key] : [phase.label, phase.purpose]
    return { phase: phase.key, label, purpose, items }
  })
  const diagnostics = { schemaVersion: DIAGNOSTICS_SCHEMA_VERSION, ...offlineMode('template-only'), input, phases, warnings }
  diagnostics.validationReport = validateDiagnosticAnswers(diagnostics)
  return diagnostics
}

export function validateDiagnosticAnswers(diagnostics) {
  const report = mergeAnswerReports(...(diagnostics.phases || []).map(phase =>
    validateAnswerItems(phase.items || [], 'diagnostic', phase.phase, bilingualReferences(Object.values(BANK).flat(), 'diagnostic'), diagnostics.input?.curriculumPack),
  ))
  diagnostics.verificationReport = verificationReport({ diagnostics }, report)
  return report
}

export function validateDiagnostics(diagnostics) {
  const errors = []
  if (diagnostics?.schemaVersion !== DIAGNOSTICS_SCHEMA_VERSION) errors.push(`schemaVersion must be ${DIAGNOSTICS_SCHEMA_VERSION}`)
  for (const phase of PHASES) {
    const block = diagnostics?.phases?.find(item => item.phase === phase.key)
    if (!block) { errors.push(`missing phase ${phase.key}`); continue }
    if (!Array.isArray(block.items) || block.items.length < MIN_ITEMS_PER_PHASE) errors.push(`${phase.key} needs at least ${MIN_ITEMS_PER_PHASE} items`)
    for (const item of block.items || []) {
      if (!isNonEmptyString(item.id) || !isNonEmptyString(item.question)) errors.push(`${phase.key} item missing id/question`)
      if (item.answer === undefined || item.answer === '') errors.push(`${phase.key} ${item.id} missing answer`)
      if (!isMappedOrFlagged(item)) errors.push(`${phase.key} ${item.id} has no curriculumIds and is not flagged unverified`)
    }
  }
  return { valid: errors.length === 0, errors }
}

function isCorrect(item, response) {
  if (response === undefined || response === null || response === '') return false
  if (item.type === 'number') {
    const value = parseNumber(String(response))
    return Number.isFinite(value) && Math.abs(value - Number(item.answer)) < 1e-6
  }
  const normalize = value => String(value).trim().toUpperCase().replace(/[（）()\s.。]/g, '')
  return normalize(response) === normalize(item.answer)
}

export function bandForRatio(ratio) {
  return [...SCORE_BANDS].reverse().find(band => ratio >= band.minRatio) || SCORE_BANDS[0]
}

/**
 * 评分。
 * @param {object} diagnostics generateDiagnostics() 的输出
 * @param {'pre'|'mid'|'post'} phaseKey
 * @param {Record<string, string|number>} responses 题目 id → 作答
 */
export function scoreDiagnostic(diagnostics, phaseKey, responses = {}) {
  const block = diagnostics?.phases?.find(item => item.phase === phaseKey)
  if (!block) throw new Error(`unknown phase ${phaseKey}`)
  const scorable = block.items.filter(item => item.type !== 'open')
  const items = scorable.map(item => {
    const correct = isCorrect(item, responses[item.id])
    return { id: item.id, correct, points: correct ? item.points : 0, maxPoints: item.points, curriculumIds: item.curriculumIds }
  })
  const score = items.reduce((sum, item) => sum + item.points, 0)
  const maxScore = items.reduce((sum, item) => sum + item.maxPoints, 0)
  const ratio = maxScore ? score / maxScore : 0
  const band = bandForRatio(ratio)
  // 按课标条目汇总错题，便于教师定位薄弱点
  const weakCurriculumIds = [...new Set(items.filter(item => !item.correct).flatMap(item => item.curriculumIds))].sort()
  return { phase: phaseKey, score, maxScore, ratio, band: band.band, suggestedTier: band.tier, items, weakCurriculumIds }
}
