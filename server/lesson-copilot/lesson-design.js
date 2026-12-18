// AI 备课搭档 · 模块2：教学设计生成器
// 输入 {textbookVersion, grade, chapter, learnerProfile}，输出符合 schema.js（lesson-design/v1）的 JSON。
// - 配置了 LLM（LLM_API_URL + LLM_API_KEY）时，经 server/llm/provider.js 生成，再做课标 id 清洗与 schema 校验；
// - 未配置 LLM、LLM 出错或输出不合规时，使用离线模板 + 课标条目库生成确定性结果，mode = "offline-fallback"。
// 任何无法映射到已收录课标条目的项目：curriculumIds = []，unverified = true。

import { generateStructuredJson, isLlmAvailable } from '../llm/provider.js'
import { getClauses, getClauseIds, loadCurriculumStore } from './curriculum/index.js'
import { LESSON_DESIGN_SCHEMA, LESSON_DESIGN_SCHEMA_VERSION, MIN_ACTIVITIES, validateLessonDesign } from './schema.js'
import * as linearEquationTemplate from './templates/yiyuan-yici-fangcheng.js'

const clone = value => JSON.parse(JSON.stringify(value))

export function normalizeInput(input = {}) {
  const text = value => (typeof value === 'string' ? value.trim() : '')
  const profile = input.learnerProfile && typeof input.learnerProfile === 'object' ? input.learnerProfile : {}
  return {
    textbookVersion: text(input.textbookVersion) || '人教版',
    grade: text(input.grade) || '七年级上册',
    chapter: text(input.chapter),
    learnerProfile: {
      level: ['basic', 'intermediate', 'advanced'].includes(profile.level) ? profile.level : 'intermediate',
      ...(Array.isArray(profile.commonMistakes) ? { commonMistakes: profile.commonMistakes.filter(item => typeof item === 'string') } : {}),
      ...(typeof profile.notes === 'string' ? { notes: profile.notes } : {}),
    },
  }
}

function curriculumSource() {
  const { standard } = loadCurriculumStore()
  return { title: standard.title, issuer: standard.issuer, url: standard.url, retrievedAt: standard.retrievedAt }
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
  // 没有手写模板的章节：只给出可编辑的教学流程骨架，全部标记 unverified，不编造课标对应关系。
  const chapter = input.chapter || '（未指定章节）'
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
  const knownIds = new Set(getClauseIds())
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
    for (const mistake of input.learnerProfile.commonMistakes || []) {
      // 学情中的易错点来自用户输入，无法确认与哪条课标对应，按规则标记 unverified。
      body.difficulties.push({ text: `学情易错点：${mistake}`, strategy: '课堂上安排针对性辨析与纠错练习。', curriculumIds: [], unverified: true })
    }
    if (input.textbookVersion !== '人教版') warnings.push(`离线模板按人教版编写，当前教材版本为「${input.textbookVersion}」，请教师核对章节顺序与例题。`)
  } else {
    body = genericSkeleton(input)
    warnings.push(`离线模式暂无「${input.chapter || '未指定章节'}」的手写模板，已生成待补充的骨架，所有条目均未映射课标（unverified）。`)
  }

  for (const key of ['objectives', 'keyPoints', 'difficulties', 'examples']) {
    for (const item of body[key]) sanitizeMapped(item, knownIds)
  }

  return {
    schemaVersion: LESSON_DESIGN_SCHEMA_VERSION,
    mode: 'offline-fallback',
    input,
    curriculumSource: curriculumSource(),
    ...body,
    warnings,
    meta: { template: template ? 'yiyuan-yici-fangcheng' : 'generic-skeleton' },
  }
}

function buildPrompts(input) {
  const clauses = getClauses().map(clause => `- ${clause.id}（${clause.source.section}）：${clause.text}`).join('\n')
  const systemPrompt = [
    '你是一名初中数学教研员，为教师生成教学设计。只输出 JSON 对象，不要输出其他文字。',
    '每个 objectives / keyPoints / difficulties / examples 条目都必须给出 curriculumIds，且只能使用下面列出的课标条目 id；',
    '确实无法对应任何条目时，curriculumIds 设为 []，并设置 "unverified": true。不要编造课标原文或 id。',
    `activities 至少 ${MIN_ACTIVITIES} 个，每个活动的 objectiveIds 只能引用 objectives 中的 id。`,
    '可用课标条目（《义务教育数学课程标准（2022年版）》）：',
    clauses,
  ].join('\n')
  const userPrompt = [
    `教材版本：${input.textbookVersion}；年级：${input.grade}；章节：${input.chapter}`,
    `学情：${JSON.stringify(input.learnerProfile)}`,
    '输出字段：objectives[{id,dimension,text,curriculumIds,unverified?}], keyPoints[{text,curriculumIds,unverified?}],',
    'difficulties[{text,strategy,curriculumIds,unverified?}], activities[{id,phase,title,description,durationMin,objectiveIds}],',
    'examples[{id,level,problem,solution,curriculumIds,unverified?}]。',
    `JSON Schema 参考：${JSON.stringify(LESSON_DESIGN_SCHEMA.properties.examples.items)}`,
  ].join('\n')
  return { systemPrompt, userPrompt }
}

/** 把 LLM 原始输出整理成 lesson-design/v1；不合规时返回 null 与原因。 */
export function normalizeLlmOutput(raw, input) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { design: null, errors: ['LLM output is not an object'], droppedIds: [] }
  const knownIds = new Set(getClauseIds())
  const droppedIds = []
  const design = {
    schemaVersion: LESSON_DESIGN_SCHEMA_VERSION,
    mode: 'llm',
    input,
    curriculumSource: curriculumSource(),
    objectives: Array.isArray(raw.objectives) ? clone(raw.objectives) : [],
    keyPoints: Array.isArray(raw.keyPoints) ? clone(raw.keyPoints) : [],
    difficulties: Array.isArray(raw.difficulties) ? clone(raw.difficulties) : [],
    activities: Array.isArray(raw.activities) ? clone(raw.activities) : [],
    examples: Array.isArray(raw.examples) ? clone(raw.examples) : [],
    warnings: [],
  }
  for (const key of ['keyPoints', 'difficulties']) {
    design[key] = design[key].map(item => (typeof item === 'string' ? { text: item, curriculumIds: [] } : item))
  }
  for (const key of ['objectives', 'keyPoints', 'difficulties', 'examples']) {
    for (const item of design[key]) if (item && typeof item === 'object') droppedIds.push(...sanitizeMapped(item, knownIds))
  }
  for (const activity of design.activities) {
    if (activity && typeof activity === 'object' && typeof activity.durationMin === 'string') activity.durationMin = Number(activity.durationMin)
  }
  if (droppedIds.length) design.warnings.push(`已移除课标库中不存在的 id：${[...new Set(droppedIds)].join('、')}`)
  const { valid, errors } = validateLessonDesign(design, { knownCurriculumIds: knownIds })
  return { design: valid ? design : null, errors, droppedIds }
}

/**
 * 生成教学设计。
 * @param {{textbookVersion?:string, grade?:string, chapter:string, learnerProfile?:object}} rawInput
 * @param {{ forceOffline?: boolean, generate?: Function }} [options] generate 可注入（测试用），签名同 provider.generateStructuredJson
 */
export async function generateLessonDesign(rawInput = {}, options = {}) {
  const input = normalizeInput(rawInput)
  const useLlm = !options.forceOffline && (options.generate ? true : isLlmAvailable())
  if (!useLlm) return buildOfflineLessonDesign(input)

  const generate = options.generate || generateStructuredJson
  const { systemPrompt, userPrompt } = buildPrompts(input)
  const result = await generate({ systemPrompt, userPrompt, schema: LESSON_DESIGN_SCHEMA, fallback: null, taskType: 'lesson-design' })

  if (!result || result.fallbackUsed || !result.data) {
    return buildOfflineLessonDesign(input, [`LLM 不可用或调用失败，已回退离线模板：${result?.rawTextPreview || 'no result'}`])
  }
  const { design, errors } = normalizeLlmOutput(result.data, input)
  if (!design) {
    return buildOfflineLessonDesign(input, [`LLM 输出未通过 schema 校验，已回退离线模板：${errors.slice(0, 5).join('; ')}`])
  }
  design.meta = { provider: result.provider, model: result.model, durationMs: result.durationMs }
  return design
}
