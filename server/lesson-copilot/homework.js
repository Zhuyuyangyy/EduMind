// AI 备课搭档 · 模块3：三层作业（基础 / 提高 / 拓展）
// - 离线：手写题库 + 课标条目库，确定性输出；每题答案由测试代入 check.equation 自动核算。
// - 可选 LLM：通过模块内适配器生成；错误答案剔除，无法核算的答案标记并禁止导出。
// - 层级推荐：学情 level 给出初值；若提供诊断结果（前测/中测/后测得分），以诊断结果为准。

import { offlineMode, requestLessonJson } from './generation.js'
import { checkAnswer, mergeAnswerReports, validateAnswerItems } from './answer-validation.js'
import { verificationReport } from './review.js'
import { getClauses, mapTemplateCurriculum } from './curriculum/index.js'
import { bilingualReferences, localizeAnswerItem, tierEnglish, generationPrompt } from './localization.js'
import { normalizeInput } from './lesson-design.js'
import { bandForRatio } from './diagnostics.js'
import { checkEquation, clone, isMappedOrFlagged, isNonEmptyString, sanitizeCurriculumIds } from './checks.js'
import * as linearEquationTemplate from './templates/yiyuan-yici-fangcheng.js'

export const HOMEWORK_SCHEMA_VERSION = 'homework/v1'
export const TIERS = [
  { key: 'basic', label: '基础', goal: '巩固等式的基本性质与一元一次方程的基本解法' },
  { key: 'improve', label: '提高', goal: '含括号、分母的方程与简单实际问题' },
  { key: 'extend', label: '拓展', goal: '综合建模：复杂情境列方程并检验解的合理性' },
]
export const MIN_PROBLEMS_PER_TIER = 3
const LEVEL_TO_TIER = { basic: 'basic', intermediate: 'improve', advanced: 'extend' }

const BANK = {
  basic: [
    { id: 'HW-B1', problem: '解方程：2x + 3 = 11', answer: 'x = 4', solution: '移项：2x = 11 − 3 = 8；系数化为1：x = 4。', check: { equation: '2*x + 3 = 11', solution: 4 }, curriculumIds: ['M22-4-ALG-EQ-02'] },
    { id: 'HW-B2', problem: '解方程：3x − 7 = x + 5', answer: 'x = 6', solution: '移项：3x − x = 5 + 7；合并同类项：2x = 12；x = 6。', check: { equation: '3*x - 7 = x + 5', solution: 6 }, curriculumIds: ['M22-4-ALG-EQ-02'] },
    { id: 'HW-B3', problem: 'x = 3 是方程 4x − 5 = 7 的解吗？请代入检验。', answer: '是', solution: '左边 = 4×3 − 5 = 7 = 右边，所以 x = 3 是方程的解。', check: { equation: '4*x - 5 = 7', solution: 3 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'HW-B4', problem: '解方程：5(x − 2) = 15', answer: 'x = 5', solution: '两边同除以5：x − 2 = 3；移项：x = 5。', check: { equation: '5*(x - 2) = 15', solution: 5 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
  ],
  improve: [
    { id: 'HW-I1', problem: '解方程：3(x + 2) − 2(x − 1) = 12', answer: 'x = 4', solution: '去括号：3x + 6 − 2x + 2 = 12；合并：x + 8 = 12；x = 4。', check: { equation: '3*(x + 2) - 2*(x - 1) = 12', solution: 4 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'HW-I2', problem: '解方程：(2x − 1)/3 = (x + 2)/4', answer: 'x = 2', solution: '去分母（两边同乘12）：4(2x − 1) = 3(x + 2)；8x − 4 = 3x + 6；5x = 10；x = 2。', check: { equation: '(2*x - 1)/3 = (x + 2)/4', solution: 2 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'HW-I3', problem: '某班有学生48人，男生比女生多6人。男生有多少人？', answer: '27人', solution: '设男生x人，则女生(x − 6)人：x + (x − 6) = 48，2x = 54，x = 27。检验：27与21均为正整数，符合题意。', check: { equation: 'x + (x - 6) = 48', solution: 27 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-08'] },
    { id: 'HW-I4', problem: '一件商品按标价的八折出售，售价为120元。这件商品的标价是多少元？', answer: '150元', solution: '设标价x元：0.8x = 120，x = 150。', check: { equation: '0.8*x = 120', solution: 150 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-REQ-01'] },
  ],
  extend: [
    { id: 'HW-E1', problem: '甲、乙两地相距360千米。快车每小时行80千米，慢车每小时行40千米，两车分别从两地同时出发相向而行，几小时后相遇？', answer: '3小时', solution: '设x小时后相遇：80x + 40x = 360，120x = 360，x = 3。检验：时间为正数，符合实际。', check: { equation: '80*x + 40*x = 360', solution: 3 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02'] },
    { id: 'HW-E2', problem: '解方程：(x − 1)/2 − (x + 2)/3 = 1 − (x − 3)/6', answer: 'x = 8', solution: '两边同乘6：3(x − 1) − 2(x + 2) = 6 − (x − 3)；x − 7 = 9 − x；2x = 16；x = 8。注意右边的 1 也要乘6。', check: { equation: '(x - 1)/2 - (x + 2)/3 = 1 - (x - 3)/6', solution: 8 }, curriculumIds: ['M22-4-ALG-EQ-02', 'M22-4-ALG-EQ-REQ-01'] },
    { id: 'HW-E3', problem: '已知关于x的方程 2x + a = 5 的解是 x = 1，求 a 的值。', answer: 'a = 3', solution: '方程的解满足方程：把 x = 1 代入得 2 + a = 5，a = 3。', check: { equation: '2*1 + a = 5', variable: 'a', solution: 3 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-02'] },
    { id: 'HW-E4', problem: '用若干辆客车送学生去研学：每辆车坐45人，有15人没有座位；每辆车坐60人，则空出一辆车且其余车恰好坐满。有多少辆客车？多少名学生？', answer: '5辆客车，240名学生', solution: '设有x辆客车，学生人数不变：45x + 15 = 60(x − 1)，15x = 75，x = 5，学生 45×5 + 15 = 240 人。检验：车辆数、人数均为正整数，符合实际。', check: { equation: '45*x + 15 = 60*(x - 1)', solution: 5 }, curriculumIds: ['M22-4-ALG-EQ-01', 'M22-4-ALG-EQ-08', 'M22-4-ALG-EQ-REQ-02'] },
  ],
}

function findBank(chapter) {
  return linearEquationTemplate.CHAPTER_KEYWORDS.some(keyword => chapter.includes(keyword)) ? BANK : null
}

/** 选取“最新”的诊断结果：post > mid > pre。接受单个结果或数组。 */
function latestDiagnostic(diagnosticResults) {
  const list = (Array.isArray(diagnosticResults) ? diagnosticResults : [diagnosticResults]).filter(r => r && typeof r.ratio === 'number')
  const order = { pre: 0, mid: 1, post: 2 }
  return list.sort((a, b) => (order[b.phase] ?? -1) - (order[a.phase] ?? -1))[0] || null
}

/**
 * 推荐作业层级。
 * @param {object} learnerProfile 学情（level: basic | intermediate | advanced）
 * @param {object|object[]} [diagnosticResults] diagnostics.scoreDiagnostic() 的结果
 */
export function recommendTier(learnerProfile = {}, diagnosticResults = null, language = 'en') {
  const profileTier = LEVEL_TO_TIER[learnerProfile?.level] || 'improve'
  const diagnostic = latestDiagnostic(diagnosticResults)
  if (!diagnostic) {
    return { tier: profileTier, label: language === 'en' ? tierEnglish[profileTier][0] : labelOf(profileTier), basis: 'learnerProfile', reason: language === 'en' ? `Based on learner readiness: ${learnerProfile?.level || 'intermediate'}.` : `依据学情水平「${learnerProfile?.level || 'intermediate'}」推荐。` }
  }
  const band = bandForRatio(diagnostic.ratio)
  const phaseLabel = { pre: '前测', mid: '中测', post: '后测' }[diagnostic.phase] || '诊断'
  const pct = Math.round(diagnostic.ratio * 100)
  const changed = band.tier !== profileTier
  return {
    tier: band.tier,
    label: language === 'en' ? tierEnglish[band.tier][0] : labelOf(band.tier),
    basis: `diagnostic:${diagnostic.phase}`,
    profileTier,
    reason: language === 'en' ? `${diagnostic.phase} assessment: ${pct}% (${diagnostic.score}/${diagnostic.maxScore}). Recommend ${tierEnglish[band.tier][0]}; assessment evidence takes priority over the learner profile.` : `${phaseLabel}得分率 ${pct}%（${diagnostic.score}/${diagnostic.maxScore}），推荐「${labelOf(band.tier)}」层${changed ? `，与学情初判「${labelOf(profileTier)}」不同，以诊断结果为准` : ''}。`,
  }
}

const labelOf = key => TIERS.find(tier => tier.key === key)?.label || key

function skeletonTier(tier, chapter, language) {
  return Array.from({ length: MIN_PROBLEMS_PER_TIER }, (_, i) => ({
    id: `HW-${tier.key[0].toUpperCase()}${i + 1}`,
    problem: language === 'en' ? `${chapter}: ${tierEnglish[tier.key][0]} item ${i + 1} (teacher completion required)` : `「${chapter}」${tier.label}题${i + 1}（待教师补充）`,
    answer: language === 'en' ? 'Teacher completion required' : '（待补充）',
    curriculumIds: [],
    unverified: true,
  }))
}

function assemble(input, tiers, mode, warnings, options) {
  const homework = {
    schemaVersion: HOMEWORK_SCHEMA_VERSION,
    ...(mode === 'live' ? { mode, degradationReason: null } : offlineMode()),
    input,
    tiers,
    recommendation: recommendTier(input.learnerProfile, options.diagnosticResults, input.language),
    warnings,
  }
  homework.validationReport = validateHomeworkAnswers(homework)
  return homework
}

export function validateHomeworkAnswers(homework) {
  const report = mergeAnswerReports(...(homework.tiers || []).map(tier =>
    validateAnswerItems(tier.problems || [], 'homework', tier.tier, bilingualReferences(Object.values(BANK).flat(), 'homework'), homework.input?.curriculumPack),
  ))
  homework.verificationReport = verificationReport({ homework }, report)
  return report
}

/** 确定性离线作业。 */
export function buildOfflineHomework(rawInput = {}, options = {}, extraWarnings = []) {
  const input = normalizeInput(rawInput)
  const knownIds = new Set(getClauses(input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id))
  const bank = findBank(input.chapter)
  const warnings = [...extraWarnings]
  if (!bank) warnings.push(input.language === 'en' ? `No offline question bank for ${input.chapter}; teacher completion required. Alignment is Unverified.` : `离线模式暂无「${input.chapter || '未指定章节'}」的作业题库，已生成待补充骨架，全部标记 unverified。`)
  const tiers = TIERS.map(tier => {
    const problems = bank ? clone(bank[tier.key]) : skeletonTier(tier, input.chapter, input.language)
    for (const problem of problems) {
      if (bank) {
        localizeAnswerItem(problem, input.language, 'homework')
        mapTemplateCurriculum(problem, input.curriculumPack)
      }
      sanitizeCurriculumIds(problem, knownIds)
    }
    const [label, goal] = input.language === 'en' ? tierEnglish[tier.key] : [tier.label, tier.goal]
    return { tier: tier.key, label, goal, problems }
  })
  return assemble(input, tiers, 'offline', warnings, options)
}

export function validateHomework(homework) {
  const errors = []
  if (homework?.schemaVersion !== HOMEWORK_SCHEMA_VERSION) errors.push(`schemaVersion must be ${HOMEWORK_SCHEMA_VERSION}`)
  for (const tier of TIERS) {
    const block = homework?.tiers?.find(item => item.tier === tier.key)
    if (!block) { errors.push(`missing tier ${tier.key}`); continue }
    if (!Array.isArray(block.problems) || block.problems.length < MIN_PROBLEMS_PER_TIER) errors.push(`${tier.key} needs at least ${MIN_PROBLEMS_PER_TIER} problems`)
    for (const problem of block.problems || []) {
      if (!isNonEmptyString(problem.id) || !isNonEmptyString(problem.problem)) errors.push(`${tier.key} problem missing id/problem`)
      if (!isNonEmptyString(String(problem.answer ?? ''))) errors.push(`${tier.key} ${problem.id} missing answer`)
      if (!isMappedOrFlagged(problem)) errors.push(`${tier.key} ${problem.id} has no curriculumIds and is not flagged unverified`)
      if (problem.check && !checkEquation(problem.check).ok) errors.push(`${tier.key} ${problem.id} answer does not satisfy its equation`)
    }
  }
  return { valid: errors.length === 0, errors }
}

function buildPrompts(input) {
  return generationPrompt(input, 'three-tier homework', getClauses(input.curriculumPack), `Return {tiers:{basic:[],improve:[],extend:[]}}, at least ${MIN_PROBLEMS_PER_TIER} per tier; items: id, problem, answer, solution, curriculumIds, check.`)
}

/** 整理 LLM 输出：清洗课标 id、剔除答案代入不成立的题目；不合规返回 homework = null。 */
export function normalizeLlmHomework(raw, input, options = {}) {
  if (!raw || typeof raw !== 'object' || !raw.tiers) return { homework: null, errors: ['LLM output has no tiers'] }
  const knownIds = new Set(getClauses(input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id))
  const warnings = []
  const dropped = []
  const rejected = []
  const pick = key => {
    const tier = TIERS.find(item => item.key === key)
    if (Array.isArray(raw.tiers)) return raw.tiers.find(item => item?.tier === key || item?.tier === tier.label)?.problems
    return raw.tiers[key] ?? raw.tiers[tier.label]
  }
  const tiers = TIERS.map(tier => {
    const list = Array.isArray(pick(tier.key)) ? clone(pick(tier.key)) : []
    const problems = []
    list.forEach((problem, i) => {
      if (!problem || typeof problem !== 'object' || !isNonEmptyString(problem.problem)) return
      problem.id = isNonEmptyString(problem.id) ? problem.id : `HW-${tier.key[0].toUpperCase()}${i + 1}`
      if (typeof problem.answer === 'number') problem.answer = String(problem.answer)
      delete problem.review
      dropped.push(...sanitizeCurriculumIds(problem, knownIds))
      const result = checkAnswer(problem, bilingualReferences(Object.values(BANK).flat(), 'homework'))
      if (result.status === 'rejected') {
        rejected.push({ ...validateAnswerItems([problem], 'homework', tier.key, bilingualReferences(Object.values(BANK).flat(), 'homework'), input.curriculumPack).results[0], itemIndex: i, origin: 'discarded-model-item' })
        warnings.push(input.language === 'en' ? `Blocked item ${problem.id}: ${result.reason}` : `已剔除答案未通过核算的题目 ${problem.id}：${result.reason}`)
        return
      }
      problems.push(problem)
    })
    const [label, goal] = input.language === 'en' ? tierEnglish[tier.key] : [tier.label, tier.goal]
    return { tier: tier.key, label, goal, problems }
  })
  if (dropped.length) warnings.push(input.language === 'en' ? `Removed unavailable curriculum IDs: ${[...new Set(dropped)].join(', ')}` : `已移除课标库中不存在的 id：${[...new Set(dropped)].join('、')}`)
  const homework = assemble(input, tiers, 'live', warnings, options)
  homework.validationReport = mergeAnswerReports(homework.validationReport, { results: rejected })
  homework.verificationReport = verificationReport({ homework }, homework.validationReport)
  const { valid, errors } = validateHomework(homework)
  return { homework: valid ? homework : null, errors, validationReport: homework.validationReport }
}

/**
 * 生成三层作业。
 * @param {object} rawInput 同 generateLessonDesign 的输入
 * @param {{ diagnosticResults?: object|object[], forceOffline?: boolean, generate?: Function }} [options]
 */
export async function generateHomework(rawInput = {}, options = {}) {
  const input = normalizeInput(rawInput)
  const { systemPrompt, userPrompt } = buildPrompts(input)
  const result = await requestLessonJson({ systemPrompt, userPrompt, schema: null, fallback: null, taskType: 'lesson-homework' }, options)
  if (result.mode === 'offline') {
    return { ...buildOfflineHomework(input, options, [result.degradationReason.message]), ...offlineMode(result.degradationReason.code) }
  }
  const { homework, errors, validationReport } = normalizeLlmHomework(result.data, input, options)
  if (!homework) {
    const fallback = { ...buildOfflineHomework(input, options, [input.language === 'en' ? `Model homework failed validation; using offline templates: ${errors.slice(0, 5).join('; ')}` : `LLM 作业未通过校验，已回退离线题库：${errors.slice(0, 5).join('; ')}`]), ...offlineMode('invalid-output') }
    fallback.validationReport = mergeAnswerReports(fallback.validationReport, { results: (validationReport?.results || []).filter(item => item.status !== 'passed').map(item => ({ ...item, origin: 'discarded-model-item' })) })
    fallback.verificationReport = verificationReport({ homework: fallback }, fallback.validationReport)
    return fallback
  }
  homework.meta = result.meta
  return homework
}
