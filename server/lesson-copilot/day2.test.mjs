import assert from 'node:assert/strict'
import { test } from 'node:test'

// 确保离线：清掉 LLM 环境变量后再加载 provider。
delete process.env.LLM_API_URL
delete process.env.LLM_API_KEY

const { buildOfflineLessonDesign } = await import('./lesson-design.js')
const { generateHomework, buildOfflineHomework, recommendTier, validateHomework, TIERS, MIN_PROBLEMS_PER_TIER } = await import('./homework.js')
const { generateDiagnostics, scoreDiagnostic, validateDiagnostics, PHASES, MIN_ITEMS_PER_PHASE } = await import('./diagnostics.js')
const { buildCurriculumMapping, toCsv, toMarkdown, toJson } = await import('./mapping.js')
const { checkEquation } = await import('./checks.js')
const { getClauseIds } = await import('./curriculum/index.js')

const knownIds = new Set(getClauseIds())
const input = {
  language: 'zh',
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'intermediate', commonMistakes: ['移项不变号'] },
}

function assertMappedOrFlagged(item, label) {
  assert.ok(Array.isArray(item.curriculumIds), `${label} curriculumIds not array`)
  if (item.curriculumIds.length === 0) assert.equal(item.unverified, true, `${label} unmapped but not flagged`)
  for (const id of item.curriculumIds) assert.ok(knownIds.has(id), `${label} unknown id ${id}`)
}

const allHomeworkProblems = hw => hw.tiers.flatMap(tier => tier.problems)
const allDiagnosticItems = dx => dx.phases.flatMap(phase => phase.items)
const answersFor = (dx, phase, correctCount) => {
  const items = dx.phases.find(p => p.phase === phase).items
  return Object.fromEntries(items.map((item, i) => [item.id, i < correctCount ? item.answer : (item.type === 'number' ? 999 : 'X')]))
}

test('homework: three tiers, each ≥3 problems with answers, ids or unverified', async () => {
  const hw = await generateHomework(input)
  assert.equal(hw.mode, 'offline')
  assert.deepEqual(validateHomework(hw).errors, [])
  assert.deepEqual(hw.tiers.map(t => t.label), TIERS.map(t => t.label))
  for (const tier of hw.tiers) {
    assert.ok(tier.problems.length >= MIN_PROBLEMS_PER_TIER, `${tier.label} too few problems`)
    for (const p of tier.problems) {
      assert.ok(String(p.answer).trim(), `${p.id} no answer`)
      assertMappedOrFlagged(p, p.id)
    }
  }
})

test('diagnostics: pre/mid/post each ≥3 items with answers, ids or unverified', () => {
  const dx = generateDiagnostics(input)
  assert.deepEqual(validateDiagnostics(dx).errors, [])
  assert.deepEqual(dx.phases.map(p => p.label), PHASES.map(p => p.label))
  for (const phase of dx.phases) {
    assert.ok(phase.items.length >= MIN_ITEMS_PER_PHASE)
    for (const item of phase.items) {
      assert.ok(item.answer !== undefined && item.answer !== '', `${item.id} no answer`)
      assertMappedOrFlagged(item, item.id)
    }
  }
})

test('every equation answer actually solves its equation (homework + diagnostics + examples)', () => {
  const hw = buildOfflineHomework(input)
  const dx = generateDiagnostics(input)
  const examples = ['basic', 'advanced'].flatMap(level => buildOfflineLessonDesign({ ...input, learnerProfile: { level } }).examples)
  const withCheck = [...allHomeworkProblems(hw), ...allDiagnosticItems(dx), ...examples].filter(item => item.check)
  assert.ok(withCheck.length >= 20, `only ${withCheck.length} checked items`)
  for (const item of withCheck) {
    const result = checkEquation(item.check)
    assert.ok(result.ok, `${item.id}: ${result.reason}`)
  }
  // 数值型诊断题：标准答案与 check.solution 一致
  for (const item of allDiagnosticItems(dx).filter(i => i.type === 'number')) {
    assert.ok(item.check, `${item.id} numeric item without check`)
    assert.equal(Number(item.answer), item.check.solution, `${item.id} answer ≠ check.solution`)
  }
  // 核算器本身能识别错误答案、拒绝不安全表达式
  assert.equal(checkEquation({ equation: '2*x + 3 = 11', solution: 5 }).ok, false)
  assert.equal(checkEquation({ equation: 'process.exit(1) = 1', solution: 1 }).ok, false)
})

test('scoring: correct counts, bands and weak curriculum ids', () => {
  const dx = generateDiagnostics(input)
  const pre = dx.phases.find(p => p.phase === 'pre').items
  const full = scoreDiagnostic(dx, 'pre', answersFor(dx, 'pre', pre.length))
  assert.equal(full.score, full.maxScore)
  assert.equal(full.band, 'mastered')
  const none = scoreDiagnostic(dx, 'pre', {})
  assert.equal(none.score, 0)
  assert.equal(none.band, 'needs-support')
  assert.ok(none.weakCurriculumIds.length > 0)
  // 数值作答允许 "x = 10" 写法；选择题大小写不敏感
  const loose = scoreDiagnostic(dx, 'pre', { 'PRE-4': 'x = 10', 'PRE-1': 'c' })
  assert.equal(loose.score, 2)
  assert.equal(scoreDiagnostic(dx, 'post', { 'POST-4': '否' }).score, 1)
})

test('homework tier changes with pre-test score (same learner profile)', async () => {
  const dx = generateDiagnostics(input)
  const n = dx.phases.find(p => p.phase === 'pre').items.length
  assert.equal(recommendTier(input.learnerProfile).tier, 'improve')
  const low = scoreDiagnostic(dx, 'pre', answersFor(dx, 'pre', 1))
  const mid = scoreDiagnostic(dx, 'pre', answersFor(dx, 'pre', 3))
  const high = scoreDiagnostic(dx, 'pre', answersFor(dx, 'pre', n))
  assert.equal(recommendTier(input.learnerProfile, low).tier, 'basic')
  assert.equal(recommendTier(input.learnerProfile, mid).tier, 'improve')
  assert.equal(recommendTier(input.learnerProfile, high).tier, 'extend')
  const hwLow = await generateHomework(input, { diagnosticResults: low })
  const hwHigh = await generateHomework(input, { diagnosticResults: high })
  assert.equal(hwLow.recommendation.tier, 'basic')
  assert.equal(hwHigh.recommendation.tier, 'extend')
  assert.match(hwLow.recommendation.basis, /^diagnostic:pre/)
  // 学情 level 本身也能改变推荐
  assert.equal(recommendTier({ level: 'basic' }).tier, 'basic')
  assert.equal(recommendTier({ level: 'advanced' }).tier, 'extend')
  // 有多次诊断时以最新（后测）为准
  const post = scoreDiagnostic(dx, 'post', {})
  assert.equal(recommendTier(input.learnerProfile, [high, post]).tier, 'basic')
})

test('mapping: rows cover design + homework + diagnostics with zero items missing both ids and flag', () => {
  const design = buildOfflineLessonDesign(input)
  const homework = buildOfflineHomework(input)
  const diagnostics = generateDiagnostics(input)
  const mapping = buildCurriculumMapping({ design, homework, diagnostics })
  const expected = design.objectives.length + design.keyPoints.length + design.difficulties.length + design.examples.length
    + allHomeworkProblems(homework).length + allDiagnosticItems(diagnostics).length
  assert.equal(mapping.rows.length, expected)
  assert.equal(mapping.summary.missingBothCount, 0)
  for (const r of mapping.rows) {
    assert.ok(r.curriculumIds.length > 0 || r.unverified === true, `${r.itemId} missing both`)
    assert.equal(r.clauseExcerpts.length, r.curriculumIds.length)
    assert.ok(r.clauseExcerpts.every(text => !text.includes('不存在')))
  }
  // 学情易错点无法对应课标 → unverified 行
  assert.ok(mapping.rows.some(r => r.itemType === 'difficulty' && r.unverified && r.text.includes('移项不变号')))
  assert.equal(mapping.coverage.length, knownIds.size)
  assert.equal(mapping.summary.coveredClauseCount + mapping.summary.uncoveredClauseIds.length, knownIds.size)
  assert.ok(mapping.coverage.find(c => c.clauseId === 'M22-4-ALG-EQ-02').byType.homework > 0)

  const csv = toCsv(mapping)
  assert.equal(csv.trim().split('\n').length, mapping.rows.length + 1)
  assert.ok(csv.startsWith('itemType,'))
  assert.ok(toCsv(mapping, { bom: true }).startsWith('\uFEFF'))
  const md = toMarkdown(mapping)
  assert.ok(md.includes('## 课标条目覆盖'))
  assert.deepEqual(JSON.parse(toJson(mapping)), mapping)
})

test('unknown chapter: homework/diagnostics skeletons are valid and all unverified; mapping flags them', () => {
  const other = { chapter: '整式的加减' }
  const hw = buildOfflineHomework(other)
  const dx = generateDiagnostics(other)
  assert.deepEqual(validateHomework(hw).errors, [])
  assert.deepEqual(validateDiagnostics(dx).errors, [])
  assert.ok([...allHomeworkProblems(hw), ...allDiagnosticItems(dx)].every(i => i.unverified === true))
  const mapping = buildCurriculumMapping({ design: buildOfflineLessonDesign(other), homework: hw, diagnostics: dx })
  assert.equal(mapping.summary.missingBothCount, 0)
  assert.equal(mapping.summary.mappedItems, 0)
})

test('offline output is deterministic', async () => {
  assert.deepEqual(await generateHomework(input), await generateHomework(input))
  assert.deepEqual(generateDiagnostics(input), generateDiagnostics(input))
  const build = () => buildCurriculumMapping({ design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) })
  assert.equal(toCsv(build()), toCsv(build()))
  assert.equal(toMarkdown(build()), toMarkdown(build()))
})

test('homework LLM path: unknown ids stripped, wrong answers dropped, too-few falls back', async () => {
  const p = (id, eq, sol, ids) => ({ id, problem: `解方程：${eq}`, answer: `x = ${sol}`, check: { equation: eq, solution: sol }, curriculumIds: ids })
  const llmData = {
    tiers: {
      basic: [p('B1', 'x + 1 = 3', 2, ['M22-4-ALG-EQ-02']), p('B2', '2*x = 8', 4, ['FAKE-9']), p('B3', 'x - 5 = 1', 6, ['M22-4-ALG-EQ-02'])],
      improve: [p('I1', '3*x + 1 = 10', 3, ['M22-4-ALG-EQ-02']), p('I2', '2*(x + 1) = 10', 4, ['M22-4-ALG-EQ-02']), p('I3', 'x/2 = 3', 6, ['M22-4-ALG-EQ-02']), p('I4', '5*x = 10', 3, ['M22-4-ALG-EQ-02'])],
      extend: [p('E1', '4*x - 2 = 10', 3, ['M22-4-ALG-EQ-01']), p('E2', '(x + 1)/3 = 2', 5, []), { id: 'E3', problem: '开放题', answer: '略', curriculumIds: ['M22-4-ALG-EQ-08'] }],
    },
  }
  const fake = async () => ({ data: llmData, fallbackUsed: false, provider: 'mock', model: 'mock', durationMs: 1 })
  const hw = await generateHomework(input, { generate: fake })
  assert.equal(hw.mode, 'live')
  assert.deepEqual(validateHomework(hw).errors, [])
  const b2 = allHomeworkProblems(hw).find(item => item.id === 'B2')
  assert.deepEqual(b2.curriculumIds, [])
  assert.equal(b2.unverified, true)
  assert.ok(!allHomeworkProblems(hw).some(item => item.id === 'I4'), 'wrong answer should be dropped')
  assert.ok(hw.warnings.some(w => w.includes('FAKE-9')))
  assert.ok(hw.warnings.some(w => w.includes('I4')))
  assert.equal(allHomeworkProblems(hw).find(item => item.id === 'E3').answerChecked, false)

  const thin = { tiers: { basic: [llmData.tiers.basic[0]], improve: [], extend: [] } }
  const fallback = await generateHomework(input, { generate: async () => ({ data: thin, fallbackUsed: false }) })
  assert.equal(fallback.mode, 'offline')
  assert.ok(fallback.warnings.some(w => w.includes('回退')))
})
