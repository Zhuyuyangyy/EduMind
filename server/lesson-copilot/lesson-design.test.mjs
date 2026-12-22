import assert from 'node:assert/strict'
import { test } from 'node:test'

// 确保离线：本测试文件在独立进程中运行，先清掉 LLM 环境变量再加载 provider。
delete process.env.LLM_API_URL
delete process.env.LLM_API_KEY

const { generateLessonDesign, buildOfflineLessonDesign } = await import('./lesson-design.js')
const { validateLessonDesign, MIN_ACTIVITIES } = await import('./schema.js')
const { getClauseIds } = await import('./curriculum/index.js')
const { requestLessonJson } = await import('./generation.js')

const knownCurriculumIds = getClauseIds()
const sampleInput = {
  language: 'zh',
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'intermediate', commonMistakes: ['移项不变号'] },
}

function assertMappedOrFlagged(items, label) {
  for (const item of items) {
    assert.ok(Array.isArray(item.curriculumIds), `${label} ${item.id || item.text} curriculumIds not array`)
    if (item.curriculumIds.length === 0) assert.equal(item.unverified, true, `${label} ${item.id || item.text} unmapped but not flagged`)
    for (const id of item.curriculumIds) assert.ok(knownCurriculumIds.includes(id), `${label} unknown id ${id}`)
  }
}

test('fallback mode works without env keys and is schema-valid', async () => {
  assert.equal((await requestLessonJson({})).degradationReason.code, 'missing-key')
  const design = await generateLessonDesign(sampleInput)
  assert.equal(design.mode, 'offline')
  const result = validateLessonDesign(design, { knownCurriculumIds })
  assert.deepEqual(result.errors, [])
  assert.ok(design.activities.length >= MIN_ACTIVITIES)
})

test('every objective and example has curriculumIds or the unverified flag', async () => {
  for (const level of ['basic', 'intermediate', 'advanced']) {
    const design = await generateLessonDesign({ ...sampleInput, learnerProfile: { ...sampleInput.learnerProfile, level } })
    assertMappedOrFlagged(design.objectives, 'objective')
    assertMappedOrFlagged(design.examples, 'example')
    assertMappedOrFlagged(design.keyPoints, 'keyPoint')
    assertMappedOrFlagged(design.difficulties, 'difficulty')
  }
  const design = await generateLessonDesign(sampleInput)
  assert.ok(design.objectives.every(item => item.curriculumIds.length > 0), 'template objectives should all be mapped')
  const learnerDifficulty = design.difficulties.find(item => item.text.includes('移项不变号'))
  assert.equal(learnerDifficulty.unverified, true)
})

test('offline output is deterministic and adapts to learner level', async () => {
  const a = buildOfflineLessonDesign(sampleInput)
  const b = buildOfflineLessonDesign(sampleInput)
  assert.deepEqual(a, b)
  const basic = buildOfflineLessonDesign({ ...sampleInput, learnerProfile: { level: 'basic' } })
  const advanced = buildOfflineLessonDesign({ ...sampleInput, learnerProfile: { level: 'advanced' } })
  assert.ok(basic.examples.some(item => item.level === 'scaffold'))
  assert.ok(advanced.examples.some(item => item.level === 'challenge'))
})

test('hand-written example answers satisfy their equations', () => {
  const design = buildOfflineLessonDesign({ ...sampleInput, learnerProfile: { level: 'basic' } })
  const advanced = buildOfflineLessonDesign({ ...sampleInput, learnerProfile: { level: 'advanced' } })
  const examples = [...design.examples, ...advanced.examples].filter(item => item.check)
  assert.ok(examples.length >= 5)
  for (const { check, id } of examples) {
    const [left, right] = check.equation.split('=')
    const evaluate = expr => Function('x', `return (${expr})`)(check.solution)
    assert.ok(Math.abs(evaluate(left) - evaluate(right)) < 1e-9, `${id}: ${check.equation} fails for x=${check.solution}`)
  }
})

test('unknown chapter yields a valid skeleton with everything unverified', async () => {
  const design = await generateLessonDesign({ chapter: '整式的加减' })
  assert.equal(design.mode, 'offline')
  assert.deepEqual(validateLessonDesign(design, { knownCurriculumIds }).errors, [])
  assert.ok([...design.objectives, ...design.examples].every(item => item.unverified === true && item.curriculumIds.length === 0))
  assert.ok(design.warnings.length > 0)
})

test('LLM path: unknown curriculum ids are stripped and flagged; invalid output falls back', async () => {
  const llmData = {
    objectives: [
      { id: 'O1', text: '理解方程的意义', curriculumIds: ['M22-4-ALG-EQ-01'] },
      { id: 'O2', text: '编造的目标', curriculumIds: ['FAKE-01'] },
    ],
    keyPoints: ['等式的基本性质'],
    difficulties: [{ text: '找等量关系', curriculumIds: ['M22-4-ALG-EQ-01'] }],
    activities: [
      { id: 'A1', title: '导入', description: 'd', durationMin: 5, objectiveIds: ['O1'] },
      { id: 'A2', title: '探究', description: 'd', durationMin: '10', objectiveIds: ['O1'] },
      { id: 'A3', title: '练习', description: 'd', durationMin: 10, objectiveIds: ['O2'] },
    ],
    examples: [{ id: 'E1', problem: '解 2x=4', solution: 'x=2', curriculumIds: ['M22-4-ALG-EQ-02'] }],
  }
  const fakeGenerate = async () => ({ data: llmData, fallbackUsed: false, provider: 'mock', model: 'mock', durationMs: 1 })
  const design = await generateLessonDesign(sampleInput, { generate: fakeGenerate })
  assert.equal(design.mode, 'live')
  assert.deepEqual(validateLessonDesign(design, { knownCurriculumIds }).errors, [])
  const o2 = design.objectives.find(item => item.id === 'O2')
  assert.deepEqual(o2.curriculumIds, [])
  assert.equal(o2.unverified, true)
  assert.ok(design.warnings.some(item => item.includes('FAKE-01')))

  const badGenerate = async () => ({ data: { objectives: [] }, fallbackUsed: false, provider: 'mock', model: 'mock' })
  const fallback = await generateLessonDesign(sampleInput, { generate: badGenerate })
  assert.equal(fallback.mode, 'offline')
  assert.ok(fallback.warnings.some(item => item.includes('schema')))
})

test('validator rejects unflagged unmapped items and too few activities', () => {
  const design = buildOfflineLessonDesign(sampleInput)
  const broken = JSON.parse(JSON.stringify(design))
  broken.objectives[0].curriculumIds = []
  delete broken.objectives[0].unverified
  broken.activities = broken.activities.slice(0, 2)
  const { valid, errors } = validateLessonDesign(broken, { knownCurriculumIds })
  assert.equal(valid, false)
  assert.ok(errors.some(e => e.includes('not flagged unverified')))
  assert.ok(errors.some(e => e.includes('activities needs at least')))
})
