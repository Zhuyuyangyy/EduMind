import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runBenchmark, corpus, rawFixture, matchesReference } from './benchmark.mjs'

test('T10: fixed 50-question corpus keeps independently stored references, grades and fixture provenance', async () => {
  assert.equal(corpus.cases.length, 50)
  assert.equal(rawFixture.outputs.length, 50)
  assert.equal(new Set(corpus.cases.map(item => item.id)).size, 50)
  assert.ok(corpus.cases.every(item => [7, 8].includes(item.grade) && item.reference.answer && item.reference.derivation))
  assert.equal(rawFixture.realModel, false)
  assert.match(rawFixture.provenance, /NOT captured model responses/)
  assert.ok(matchesReference('x = 1.5', 'x = 3/2'))
  assert.equal(matchesReference('y = 4', 'x = 4'), false)
  await assert.rejects(runBenchmark({ outputs: rawFixture.outputs.slice(1) }), /Exactly 50/)
})

test('T10: real validator/export gate exposes 15 correct-but-unsupported blocks and 10 controlled errors without natural-model claims', async () => {
  const report = await runBenchmark()
  assert.equal(report.corpusSha256, '337c44928b2e7464fdda67c8935e088cd5a7945aa1793cf2d176652031f0584e')
  assert.equal(report.rawFixtureSha256, 'fd3f5211083d34aa77af8b6cc1071ecd7c7dd3c7b0e6cd2ac54187124df492af')
  assert.deepEqual(report.gradeCounts, { 7: 25, 8: 25 })
  assert.deepEqual(report.summary.rawFixture, { count: 50, rawErrors: 0, intercepted: 15, errorInterceptions: 0, falseBlocks: 15, answerUnverified: 15, curriculumUnverified: 1, exported: 35, incorrectExports: 0 })
  assert.deepEqual(report.summary.controlled, { count: 10, rawErrors: 10, intercepted: 10, errorInterceptions: 10, falseBlocks: 0, answerUnverified: 0, curriculumUnverified: 0, exported: 0, incorrectExports: 0 })
  assert.equal(report.naturalModelErrors.evaluated, false)
  assert.equal(report.naturalModelErrors.count, null)
  assert.ok(report.rows.every(row => row.realModel === false && Number.isFinite(row.durationMs) && row.durationMs >= 0))
  assert.ok(report.rows.filter(row => row.arm === 'controlled-injection').every(row => row.errorOrigin === 'controlled-injection' && row.intercepted && !row.exported))
  assert.equal(report.rows.find(row => row.caseId === 'Q50').curriculumUnverified, true)
  assert.ok(report.exportEvidence.bytes > 0 && report.exportEvidence.slideXmlInspected)
})

test('T10: changed fixture answer is caught against independent reference and excluded from actual PPTX', async () => {
  const outputs = structuredClone(rawFixture.outputs)
  outputs[0].solution = 'x = 123'
  const report = await runBenchmark({ outputs })
  const wrong = report.rows.find(row => row.itemId === 'RAW-Q01')
  assert.equal(wrong.reference.answer, 'x = 4')
  assert.equal(wrong.originalRawOutput.solution, 'x = 123')
  assert.equal(wrong.rawError, true)
  assert.equal(wrong.status, 'failed')
  assert.equal(wrong.solverResult.solution, 4)
  assert.equal(wrong.exported, false)
  assert.equal(wrong.errorOrigin, 'fixture-error-not-natural-model-error')
  assert.equal(report.summary.rawFixture.rawErrors, 1)
  assert.equal(report.summary.rawFixture.exported, 34)
})
