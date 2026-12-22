// AI 备课搭档 · 模块2：教学设计生成器
// 输入 {textbookVersion, grade, chapter, learnerProfile}，输出符合 schema.js（lesson-design/v1）的 JSON。
// - 模型调用由模块内适配器处理；生成结果始终包含 live/offline 模式及降级原因。
// - 例题答案经过确定性校验，无法验证的项目保留报告并禁止导出。
// 任何无法映射到已收录课标条目的项目：curriculumIds = []，unverified = true。

import { offlineMode, requestLessonJson } from './generation.js'
import { validateAnswerItems } from './answer-validation.js'
import { verificationReport, lessonItems } from './review.js'
import { getClauses, getCurriculumPack } from './curriculum/index.js'
import { bilingualReferences, localizeLessonBody, generationPrompt } from './localization.js'
import { LESSON_DESIGN_SCHEMA, LESSON_DESIGN_SCHEMA_VERSION, MIN_ACTIVITIES, validateLessonDesign } from './schema.js'
import * as linearEquationTemplate from './templates/yiyuan-yici-fangcheng.js'

const clone = value => JSON.parse(JSON.stringify(value))

export function normalizeInput(input = {}) {
  const text = value => (typeof value === 'string' ? value.trim() : '')
  const profile = input.learnerProfile && typeof input.learnerProfile === 'object' ? input.learnerProfile : {}
  return {
    language: input.language === 'zh' ? 'zh' : 'en',
    curriculumPack: getCurriculumPack(input.curriculumPack).metadata.id,
    textbookVersion: text(input.textbookVersion) || (input.language === 'zh' ? '人教版' : 'Teacher-selected textbook'),
    grade: text(input.grade) || (input.language === 'zh' ? '七年级上册' : 'Grade 7–8'),
    chapter: text(input.chapter) || (input.language === 'zh' ? '一元一次方程' : 'Linear equations'),
    learnerProfile: {
      level: ['basic', 'intermediate', 'advanced'].includes(profile.level) ? profile.level : 'intermediate',
      ...(Array.isArray(profile.commonMistakes) ? { commonMistakes: profile.commonMistakes.filter(item => typeof item === 'string') } : {}),
      ...(typeof profile.notes === 'string' ? { notes: profile.notes } : {}),
    },
  }
}

function curriculumSource(input) {
  const pack = getCurriculumPack(input.curriculumPack)
  return { ...pack.metadata, title: input.language === 'en' ? pack.metadata.displayTitle : pack.metadata.title, url: pack.source_url, source_url: pack.source_url, verified: pack.verified, simulated: pack.simulated }
}

/** 课标 id 清洗：去掉未收录的 id；为空则标记 unverified。返回被丢弃的 id。 */
function sanitizeMapped(item, knownIds) {
  const raw = Array.isArray(item.curriculumIds) ? item.curriculumIds : []
  const kept = [...new Set(raw.filter(id => typeof id === 'string' && knownIds.has(id)))]
  const dropped = raw.filter(id => !kept.includes(id))
  item.curriculumIds = kept
  if (kept.length === 0) item.unverified = true
  else delete item.unverified
  return dropped
}

function findTemplate(chapter) {
  if (linearEquationTemplate.CHAPTER_KEYWORDS.some(keyword => chapter.includes(keyword))) return linearEquationTemplate
  return null
}

function genericSkeleton(input) {
  const chapter = input.chapter
  if (input.language === 'en') return {
    objectives: [{ id: 'O1', text: `Understand the key ideas of ${chapter} (teacher completion required).`, curriculumIds: [] }],
    keyPoints: [{ text: `Key concepts of ${chapter} (teacher completion required).`, curriculumIds: [] }],
    difficulties: [{ text: 'Identify misconceptions (teacher completion required).', curriculumIds: [] }],
    activities: ['Launch', 'Explore', 'Practice', 'Reflect'].map((title, i) => ({ id: `A${i + 1}`, phase: title, title, description: 'Teacher completion required.', durationMin: 10, objectiveIds: ['O1'] })),
    examples: [{ id: 'E1', problem: `${chapter}: teacher completion required.`, solution: 'Teacher completion required.', curriculumIds: [] }],
  }
  return {
    objectives: [
      { id: 'O1', text: `理解「${chapter}」的核心概念（待教师依据课标补充）`, curriculumIds: [] },
      { id: 'O2', text: `能运用「${chapter}」的方法解决基本问题（待教师依据课标补充）`, curriculumIds: [] },
    ],
    keyPoints: [{ text: `「${chapter}」的核心概念与方法（待补充）`, curriculumIds: [] }],
    difficulties: [{ text: `「${chapter}」中的易错点（待补充）`, curriculumIds: [] }],
    activities: [
      { id: 'A1', phase: '情境导入', title: '情境导入', durationMin: 5, description: '以生活情境引出本节问题。', objectiveIds: ['O1'] },
      { id: 'A2', phase: '探究新知', title: '探究新知', durationMin: 15, description: '学生小组探究并归纳核心概念。', objectiveIds: ['O1'] },
      { id: 'A3', phase: '巩固练习', title: '巩固练习', durationMin: 15, description: '分层练习并互评。', objectiveIds: ['O2'] },
      { id: 'A4', phase: '小结与反思', title: '小结与反思', durationMin: 5, description: '学生总结本节要点与易错点。', objectiveIds: ['O1', 'O2'] },
    ],
    examples: [{ id: 'E1', level: 'core', problem: `「${chapter}」例题（待教师补充）`, solution: '（待补充）', curriculumIds: [] }],
  }
}

/** 确定性离线生成：模板 + 课标条目库 + 学情微调。 */
export function buildOfflineLessonDesign(rawInput = {}, extraWarnings = []) {
  const input = normalizeInput(rawInput)
  const knownIds = new Set(getClauses(input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id))
  const warnings = [...extraWarnings]
  const template = findTemplate(input.chapter)
  let body

  if (template) {
    const examples = clone(template.examples)
    if (input.learnerProfile.level === 'basic') examples.unshift(clone(template.scaffoldExample))
    if (input.learnerProfile.level === 'advanced') examples.push(clone(template.challengeExample))
    body = {
      objectives: clone(template.objectives),
      keyPoints: clone(template.keyPoints),
      difficulties: clone(template.difficulties),
      activities: clone(template.activities),
      examples,
    }
    localizeLessonBody(body, input)
    for (const mistake of input.learnerProfile.commonMistakes || []) {
      // 学情中的易错点来自用户输入，无法确认与哪条课标对应，按规则标记 unverified。
      body.difficulties.push({ text: input.language === 'en' ? `Learner misconception: ${mistake}` : `学情易错点：${mistake}`, strategy: input.language === 'en' ? 'Use targeted comparison and error analysis.' : '课堂上安排针对性辨析与纠错练习。', curriculumIds: [], unverified: true })
    }
    if (input.textbookVersion !== '人教版') warnings.push(input.language === 'en' ? 'Offline teaching templates are adapted from a China Grade 7 chapter; review sequencing for your textbook.' : `离线模板按人教版编写，当前教材版本为「${input.textbookVersion}」，请教师核对章节顺序与例题。`)
  } else {
    body = genericSkeleton(input)
    warnings.push(input.language === 'en' ? `No hand-checked template for ${input.chapter}. Teacher completion required; all alignment is Unverified.` : `离线模式暂无「${input.chapter || '未指定章节'}」的手写模板，已生成待补充的骨架，所有条目均未映射课标（unverified）。`)
  }

  for (const key of ['objectives', 'keyPoints', 'difficulties', 'examples']) {
    for (const item of body[key]) sanitizeMapped(item, knownIds)
  }

  const design = {
    schemaVersion: LESSON_DESIGN_SCHEMA_VERSION,
    ...offlineMode(),
    input,
    curriculumSource: curriculumSource(input),
    ...body,
    warnings,
    meta: { template: template ? 'yiyuan-yici-fangcheng' : 'generic-skeleton' },
  }
  design.validationReport = validateDesignAnswers(design)
  return design
}

export function validateDesignAnswers(design) {
  const report = validateAnswerItems(design.examples || [], 'example', 'examples', bilingualReferences([
    ...linearEquationTemplate.examples, linearEquationTemplate.scaffoldExample, linearEquationTemplate.challengeExample,
  ], 'example'), design.input?.curriculumPack)
  design.verificationReport = verificationReport({ design }, report)
  return report
}

function buildPrompts(input) {
  return generationPrompt(input, 'a lesson design', getClauses(input.curriculumPack), `Fields: objectives, keyPoints, difficulties, activities (at least ${MIN_ACTIVITIES}, with objectiveIds), examples (id, problem, solution, curriculumIds).`)
}

/** 把 LLM 原始输出整理成 lesson-design/v1；不合规时返回 null 与原因。 */
export function normalizeLlmOutput(raw, input) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { design: null, errors: ['LLM output is not an object'], droppedIds: [] }
  const knownIds = new Set(getClauses(input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id))
  const droppedIds = []
  const design = {
    schemaVersion: LESSON_DESIGN_SCHEMA_VERSION,
    mode: 'live',
    degradationReason: null,
    input,
    curriculumSource: curriculumSource(input),
    objectives: Array.isArray(raw.objectives) ? clone(raw.objectives) : [],
    keyPoints: Array.isArray(raw.keyPoints) ? clone(raw.keyPoints) : [],
    difficulties: Array.isArray(raw.difficulties) ? clone(raw.difficulties) : [],
    activities: Array.isArray(raw.activities) ? clone(raw.activities) : [],
    examples: Array.isArray(raw.examples) ? clone(raw.examples) : [],
    warnings: [],
  }
  for (const ref of lessonItems({ design })) delete ref.item.review
  for (const key of ['keyPoints', 'difficulties']) {
    design[key] = design[key].map(item => (typeof item === 'string' ? { text: item, curriculumIds: [] } : item))
  }
  for (const key of ['objectives', 'keyPoints', 'difficulties', 'examples']) {
    for (const item of design[key]) if (item && typeof item === 'object') droppedIds.push(...sanitizeMapped(item, knownIds))
  }
  for (const activity of design.activities) {
    if (activity && typeof activity === 'object' && typeof activity.durationMin === 'string') activity.durationMin = Number(activity.durationMin)
  }
  if (droppedIds.length) design.warnings.push(input.language === 'en' ? `Removed unavailable curriculum IDs: ${[...new Set(droppedIds)].join(', ')}` : `已移除课标库中不存在的 id：${[...new Set(droppedIds)].join('、')}`)
  const { valid, errors } = validateLessonDesign(design, { knownCurriculumIds: knownIds })
  if (valid) design.validationReport = validateDesignAnswers(design)
  return { design: valid ? design : null, errors, droppedIds }
}

/** 生成教学设计；generate / timeoutMs 可注入，供离线回归测试使用。 */
export async function generateLessonDesign(rawInput = {}, options = {}) {
  const input = normalizeInput(rawInput)
  const { systemPrompt, userPrompt } = buildPrompts(input)
  const result = await requestLessonJson({ systemPrompt, userPrompt, schema: LESSON_DESIGN_SCHEMA, fallback: null, taskType: 'lesson-design' }, options)
  if (result.mode === 'offline') {
    return { ...buildOfflineLessonDesign(input, [result.degradationReason.message]), ...offlineMode(result.degradationReason.code) }
  }
  const { design, errors } = normalizeLlmOutput(result.data, input)
  if (!design) {
    return { ...buildOfflineLessonDesign(input, [input.language === 'en' ? `Model output failed schema validation; using offline templates: ${errors.slice(0, 5).join('; ')}` : `LLM 输出未通过 schema 校验，已回退离线模板：${errors.slice(0, 5).join('; ')}`]), ...offlineMode('invalid-output') }
  }
  design.meta = result.meta
  return design
}
