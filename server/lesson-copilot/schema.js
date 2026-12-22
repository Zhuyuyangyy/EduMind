// AI 备课搭档 · 教学设计输出 schema（lesson-design/v1）
// 不引入第三方依赖：这里给出一份 JSON-Schema 风格的说明（供 LLM prompt 与文档使用），
// 以及一个手写校验器 validateLessonDesign()，供生成器与测试共用。

export const LESSON_DESIGN_SCHEMA_VERSION = 'lesson-design/v1'
export const LESSON_DESIGN_MODES = ['live', 'offline']
export const MIN_ACTIVITIES = 3

const curriculumMapped = {
  curriculumIds: { type: 'array', items: { type: 'string' }, description: '课标条目 id，必须来自 curriculum/math-2022.json' },
  unverified: { type: 'boolean', description: '无法映射到课标条目时为 true，此时 curriculumIds 为 []' },
}

export const LESSON_DESIGN_SCHEMA = {
  $id: LESSON_DESIGN_SCHEMA_VERSION,
  type: 'object',
  required: ['schemaVersion', 'mode', 'degradationReason', 'input', 'objectives', 'keyPoints', 'difficulties', 'activities', 'examples'],
  properties: {
    schemaVersion: { const: LESSON_DESIGN_SCHEMA_VERSION },
    mode: { enum: LESSON_DESIGN_MODES },
    degradationReason: { type: ['object', 'null'], description: 'offline 时包含 code 与 message；live 时为 null' },
    validationReport: { type: 'object', description: '逐项确定性答案校验结果；未通过项禁止导出' },
    input: {
      type: 'object',
      required: ['textbookVersion', 'grade', 'chapter'],
      properties: {
        textbookVersion: { type: 'string' },
        grade: { type: 'string' },
        chapter: { type: 'string' },
        learnerProfile: { type: 'object' },
      },
    },
    objectives: {
      type: 'array', minItems: 1,
      items: { type: 'object', required: ['id', 'text', 'curriculumIds'], properties: { id: { type: 'string' }, text: { type: 'string' }, dimension: { type: 'string' }, ...curriculumMapped } },
    },
    keyPoints: {
      type: 'array', minItems: 1,
      items: { type: 'object', required: ['text', 'curriculumIds'], properties: { text: { type: 'string' }, ...curriculumMapped } },
    },
    difficulties: {
      type: 'array', minItems: 1,
      items: { type: 'object', required: ['text', 'curriculumIds'], properties: { text: { type: 'string' }, strategy: { type: 'string' }, ...curriculumMapped } },
    },
    activities: {
      type: 'array', minItems: MIN_ACTIVITIES,
      items: {
        type: 'object', required: ['id', 'title', 'description', 'durationMin', 'objectiveIds'],
        properties: { id: { type: 'string' }, phase: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, durationMin: { type: 'number' }, objectiveIds: { type: 'array', items: { type: 'string' } } },
      },
    },
    examples: {
      type: 'array', minItems: 1,
      items: {
        type: 'object', required: ['id', 'problem', 'solution', 'curriculumIds'],
        properties: { id: { type: 'string' }, problem: { type: 'string' }, solution: { type: 'string' }, level: { type: 'string' }, check: { type: 'object' }, ...curriculumMapped },
      },
    },
    curriculumSource: { type: 'object' },
    warnings: { type: 'array', items: { type: 'string' } },
    meta: { type: 'object' },
  },
}

const isNonEmptyString = value => typeof value === 'string' && value.trim().length > 0

function checkMapped(item, path, errors, knownIds) {
  if (!Array.isArray(item.curriculumIds)) {
    errors.push(`${path}.curriculumIds must be an array`)
    return
  }
  for (const id of item.curriculumIds) {
    if (!isNonEmptyString(id)) errors.push(`${path}.curriculumIds contains a non-string id`)
    else if (knownIds && !knownIds.has(id)) errors.push(`${path}.curriculumIds references unknown id ${id}`)
  }
  if (item.curriculumIds.length === 0 && item.unverified !== true) {
    errors.push(`${path} has no curriculumIds and is not flagged unverified`)
  }
  if (item.unverified !== undefined && typeof item.unverified !== 'boolean') {
    errors.push(`${path}.unverified must be boolean`)
  }
}

/**
 * 校验教学设计对象。
 * @param {object} design
 * @param {{ knownCurriculumIds?: Iterable<string> }} [options]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLessonDesign(design, options = {}) {
  const errors = []
  const knownIds = options.knownCurriculumIds ? new Set(options.knownCurriculumIds) : null
  if (!design || typeof design !== 'object' || Array.isArray(design)) {
    return { valid: false, errors: ['design must be an object'] }
  }
  if (design.schemaVersion !== LESSON_DESIGN_SCHEMA_VERSION) errors.push(`schemaVersion must be ${LESSON_DESIGN_SCHEMA_VERSION}`)
  if (!LESSON_DESIGN_MODES.includes(design.mode)) errors.push(`mode must be one of ${LESSON_DESIGN_MODES.join(', ')}`)
  if (design.mode === 'offline' && (!isNonEmptyString(design.degradationReason?.code) || !isNonEmptyString(design.degradationReason?.message))) errors.push('offline mode requires a degradationReason with code and message')
  if (design.mode === 'live' && design.degradationReason !== null) errors.push('live mode requires degradationReason = null')

  const input = design.input
  if (!input || typeof input !== 'object') errors.push('input must be an object')
  else for (const key of ['textbookVersion', 'grade', 'chapter']) if (!isNonEmptyString(input[key])) errors.push(`input.${key} is required`)

  const arrays = { objectives: 1, keyPoints: 1, difficulties: 1, activities: MIN_ACTIVITIES, examples: 1 }
  for (const [key, min] of Object.entries(arrays)) {
    if (!Array.isArray(design[key])) errors.push(`${key} must be an array`)
    else if (design[key].length < min) errors.push(`${key} needs at least ${min} item(s)`)
  }

  const objectiveIds = new Set()
  ;(Array.isArray(design.objectives) ? design.objectives : []).forEach((item, i) => {
    const path = `objectives[${i}]`
    if (!item || typeof item !== 'object') return errors.push(`${path} must be an object`)
    if (!isNonEmptyString(item.id)) errors.push(`${path}.id is required`)
    else objectiveIds.add(item.id)
    if (!isNonEmptyString(item.text)) errors.push(`${path}.text is required`)
    checkMapped(item, path, errors, knownIds)
  })

  for (const key of ['keyPoints', 'difficulties']) {
    ;(Array.isArray(design[key]) ? design[key] : []).forEach((item, i) => {
      const path = `${key}[${i}]`
      if (!item || typeof item !== 'object') return errors.push(`${path} must be an object`)
      if (!isNonEmptyString(item.text)) errors.push(`${path}.text is required`)
      checkMapped(item, path, errors, knownIds)
    })
  }

  ;(Array.isArray(design.activities) ? design.activities : []).forEach((item, i) => {
    const path = `activities[${i}]`
    if (!item || typeof item !== 'object') return errors.push(`${path} must be an object`)
    for (const key of ['id', 'title', 'description']) if (!isNonEmptyString(item[key])) errors.push(`${path}.${key} is required`)
    if (typeof item.durationMin !== 'number' || !(item.durationMin > 0)) errors.push(`${path}.durationMin must be a positive number`)
    if (!Array.isArray(item.objectiveIds)) errors.push(`${path}.objectiveIds must be an array`)
    else for (const id of item.objectiveIds) if (!objectiveIds.has(id)) errors.push(`${path}.objectiveIds references unknown objective ${id}`)
  })

  ;(Array.isArray(design.examples) ? design.examples : []).forEach((item, i) => {
    const path = `examples[${i}]`
    if (!item || typeof item !== 'object') return errors.push(`${path} must be an object`)
    for (const key of ['id', 'problem', 'solution']) if (!isNonEmptyString(item[key])) errors.push(`${path}.${key} is required`)
    checkMapped(item, path, errors, knownIds)
  })

  if (design.warnings !== undefined && !Array.isArray(design.warnings)) errors.push('warnings must be an array')
  return { valid: errors.length === 0, errors }
}
