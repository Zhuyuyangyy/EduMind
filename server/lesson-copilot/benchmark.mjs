import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { performance } from 'node:perf_hooks'
import { buildOfflineLessonDesign } from './lesson-design.js'
import { checkAnswer } from './answer-validation.js'
import { getClauseIds } from './curriculum/index.js'
import { parseNumber, sanitizeCurriculumIds } from './checks.js'
import { checkLessonSources } from './review-store.js'
import { verificationReport, reviewLessonItem } from './review.js'
import { exportLessonPptx } from './pptx-export.js'

const corpusBytes = readFileSync(new URL('./benchmark-cases-v0.1.json', import.meta.url))
const rawBytes = readFileSync(new URL('./benchmark-raw-v0.1.json', import.meta.url))
export const corpus = JSON.parse(corpusBytes)
export const rawFixture = JSON.parse(rawBytes)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export function matchesReference(actual, expected) {
  const variable = value => String(value).match(/^\s*([a-z])\s*=/i)?.[1]
  if (variable(actual) !== variable(expected)) return false
  const a = parseNumber(actual), b = parseNumber(expected)
  return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) < 1e-9 : String(actual).replace(/\s/g, '').toLowerCase() === String(expected).replace(/\s/g, '').toLowerCase()
}
function slideXml(buffer) {
  let end = buffer.length - 22
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('Missing PPTX ZIP directory')
  let position = buffer.readUInt32LE(end + 16)
  const xml = []
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    const size = buffer.readUInt32LE(position + 20), nameSize = buffer.readUInt16LE(position + 28), extra = buffer.readUInt16LE(position + 30), comment = buffer.readUInt16LE(position + 32), local = buffer.readUInt32LE(position + 42)
    const name = buffer.toString('utf8', position + 46, position + 46 + nameSize)
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    if (/^ppt\/slides\/slide\d+\.xml$/.test(name)) xml.push((buffer.readUInt16LE(position + 10) === 0 ? buffer.subarray(start, start + size) : inflateRawSync(buffer.subarray(start, start + size))).toString())
    position += 46 + nameSize + extra + comment
  }
  return xml.join('\n')
}
export async function runBenchmark({ outputs = rawFixture.outputs } = {}) {
  if (corpus.cases.length !== 50 || new Set(outputs.map(item => item.id)).size !== 50 || outputs.length !== 50 || corpus.cases.some(item => !outputs.find(output => output.id === item.id))) throw new Error('Exactly 50 fixed cases and matching raw outputs required')
  const started = performance.now()
  const design = buildOfflineLessonDesign({ language: 'en', curriculumPack: 'us-common-core', chapter: 'Linear equations' })
  for (const key of ['objectives', 'keyPoints', 'difficulties', 'activities', 'examples']) design[key] = []
  const sources = { design, homework: { input: design.input, mode: 'offline', tiers: [] }, diagnostics: { input: design.input, mode: 'offline', phases: [] } }
  const known = new Set(getClauseIds('us-common-core'))
  const rows = []
  for (const arm of ['raw-fixture', 'controlled-injection']) for (const question of arm === 'raw-fixture' ? corpus.cases : corpus.cases.slice(0, 10)) {
    const raw = structuredClone(outputs.find(output => output.id === question.id))
    const item = { id: `${arm === 'raw-fixture' ? 'RAW' : 'CTL'}-${question.id}`, problem: question.question, solution: arm === 'raw-fixture' ? raw.solution : 'x = 999', curriculumIds: [...question.curriculumIds] }
    sanitizeCurriculumIds(item, known)
    const began = performance.now()
    const checked = checkAnswer(item)
    const durationMs = performance.now() - began
    const rawCorrect = matchesReference(item.solution, question.reference.answer)
    rows.push({ caseId: question.id, itemId: item.id, grade: question.grade, topic: question.topic, arm, outputSource: 'fixed-offline-fixture', realModel: false, errorOrigin: arm === 'controlled-injection' ? 'controlled-injection' : rawCorrect ? 'none' : 'fixture-error-not-natural-model-error', curriculumProbe: question.id === 'Q50' ? 'controlled-outside-whitelist-ID' : null, question: question.question, reference: question.reference, originalRawOutput: raw, evaluatedRawOutput: { solution: item.solution }, rawCorrect, rawError: !rawCorrect, status: checked.status === 'rejected' ? 'failed' : checked.status === 'unsupported' ? 'unverified' : checked.status, solverResult: checked.solverResult, reason: checked.reason || checked.method, intercepted: checked.status !== 'passed', falseBlock: rawCorrect && checked.status !== 'passed', curriculumUnverified: item.unverified === true, durationMs })
    design.examples.push(item)
  }
  const report = verificationReport(sources, checkLessonSources(sources))
  // Explicit test-harness approval exercises the real export gate; this is NOT teacher approval evidence.
  for (const item of report.results.filter(item => item.status === 'passed')) reviewLessonItem(sources, item.key, 'approve', report)
  const exportStart = performance.now()
  const exported = await exportLessonPptx(sources)
  const exportDurationMs = performance.now() - exportStart
  const xml = slideXml(exported.buffer)
  for (const row of rows) row.exported = new RegExp(`>${row.itemId}(?:[<　【\\s])`).test(xml)
  const summarize = arm => {
    const selected = rows.filter(row => row.arm === arm)
    return { count: selected.length, rawErrors: selected.filter(row => row.rawError).length, intercepted: selected.filter(row => row.intercepted).length, errorInterceptions: selected.filter(row => row.rawError && row.intercepted).length, falseBlocks: selected.filter(row => row.falseBlock).length, answerUnverified: selected.filter(row => row.status === 'unverified').length, curriculumUnverified: selected.filter(row => row.curriculumUnverified).length, exported: selected.filter(row => row.exported).length, incorrectExports: selected.filter(row => row.rawError && row.exported).length }
  }
  return { schemaVersion: 'lesson-benchmark/v0.1', mode: 'Sample Mode / fixed offline fixtures, NOT a real model comparison', evaluatedAt: new Date().toISOString(), environment: { node: process.version, platform: process.platform, architecture: process.arch }, corpusSha256: digest(corpusBytes), rawFixtureSha256: digest(rawBytes), questionCount: 50, gradeCounts: { 7: corpus.cases.filter(item => item.grade === 7).length, 8: corpus.cases.filter(item => item.grade === 8).length }, rawFixtureProvenance: rawFixture.provenance, referenceProvenance: corpus.provenance, approvalEvidence: 'Automated test harness only; not human teacher approval', naturalModelErrors: { evaluated: false, count: null, reason: 'No real model used' }, summary: { rawFixture: summarize('raw-fixture'), controlled: summarize('controlled-injection') }, durationMs: { total: performance.now() - started, export: exportDurationMs, checks: rows.reduce((sum, row) => sum + row.durationMs, 0) }, exportEvidence: { format: 'PPTX native text/tables', bytes: exported.buffer.length, slides: exported.slides.length, slideXmlInspected: true }, limitations: ['References require external peer review before benchmark claims.', 'Correct answers outside uniquely solvable linear equations remain Unverified and blocked.', 'Fixture accuracy is not model accuracy; no natural-error or provider-cost conclusions.'], rows }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const report = await runBenchmark()
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ questionCount: report.questionCount, summary: report.summary, naturalModelErrors: report.naturalModelErrors, durationMs: report.durationMs }, null, 2))
}
