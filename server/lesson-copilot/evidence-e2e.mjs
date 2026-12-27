import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isIP } from 'node:net'
import { performance } from 'node:perf_hooks'
import { generateLessonDesign, normalizeInput } from './lesson-design.js'
import { generateHomework } from './homework.js'
import { generateDiagnostics } from './diagnostics.js'
import { TeacherReviewStore } from './review-store.js'
import { exportLessonPptx } from './pptx-export.js'
import { renderLessonResultHtml } from './result-view.js'

export function modelReadiness(env = process.env) {
  const configured = name => !!env[name]?.trim() && !/[<>]|replace|placeholder|your[_-]/i.test(env[name])
  let endpointValid = false
  try {
    const url = new URL(env.LLM_API_URL)
    const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
    const fixtureHost = !host.includes('.') || isIP(host) !== 0 || /(?:^|\.)(?:localhost|local|invalid|test|example)$|(?:^|\.)example\.(?:com|org|net)$/i.test(host)
    endpointValid = url.protocol === 'https:' && !fixtureHost && !url.username && !url.password && !url.search && !url.hash
  } catch {}
  const fields = { keyPresent: configured('LLM_API_KEY'), endpointPresent: configured('LLM_API_URL') && endpointValid, modelPresent: configured('LLM_MODEL') }
  return { ...fields, ready: Object.values(fields).every(Boolean), endpointReachability: 'Not checked; configuration is not live-model evidence. Operator must confirm an authorized real provider, not a transport fixture.' }
}

export async function runEvidenceE2E({ directory = 'output/verilesson/e2e', sample = false, screenshots = process.env.VERILESSON_BROWSER } = {}) {
  await mkdir(directory, { recursive: true })
  const readiness = modelReadiness()
  const input = normalizeInput({ language: 'en', curriculumPack: 'us-common-core', chapter: 'Linear equations' })
  const began = performance.now()
  // One attempt per existing model-capable generator. Never enable live calls in the judge service.
  const options = { forceOffline: sample || !readiness.ready, timeoutMs: 30000 }
  const design = await generateLessonDesign(input, options)
  const homework = await generateHomework(input, options)
  const diagnostics = generateDiagnostics(input)
  const generationModes = Object.entries({ design, homework, diagnostics }).map(([source, result]) => ({ source, mode: result.mode, degradationReason: result.degradationReason }))
  const store = new TeacherReviewStore(resolve(directory, 'reviews'), { createSources: () => ({ design, homework, diagnostics }) })
  let lesson = await store.create(input)
  assert.equal(lesson.verificationReport.eligibleCount, 0)
  const attachModes = lesson => ({ ...lesson, mode: 'offline', degradationReason: { code: 'component-modes', message: 'Inspect component modes below. Diagnostics remain Sample Mode; this is not an all-live lesson.' }, generationModes })
  const fixtureBanner = '<p><strong>RC1 automated evidence harness — synthetic input; NOT human teacher approval or a competition submission.</strong></p>'
  const html = lesson => renderLessonResultHtml(attachModes(lesson)).replace('<h1>VeriLesson</h1>', '<h1>VeriLesson</h1>' + fixtureBanner)
  await writeFile(resolve(directory, '01-generated.html'), html(lesson))
  await writeFile(resolve(directory, '01-generated.json'), JSON.stringify(attachModes(lesson), null, 2) + '\n')
  const passed = lesson.verificationReport.results.filter(item => item.key && item.status === 'passed')
  for (const item of passed) {
    const current = lesson.verificationReport.results.find(result => result.key === item.key)
    lesson = store.review(lesson.id, { key: item.key, action: 'approve', expectedVersion: lesson.version, fingerprint: current.fingerprint })
  }
  let exportEvidence = { status: 'Blocked', reason: 'No passed items; no export created' }
  if (lesson.verificationReport.eligibleCount) {
    const { buffer, ...report } = await exportLessonPptx(lesson.sources, { outputPath: resolve(directory, 'harness-approved.pptx') })
    exportEvidence = { status: 'Created by automated harness, not human-approved', bytes: buffer.length, slides: report.slides.length, eligibleCount: report.verificationReport.eligibleCount }
    await writeFile(resolve(directory, 'export-report.json'), JSON.stringify(report, null, 2) + '\n')
  }
  await writeFile(resolve(directory, '03-harness-approved.html'), html(lesson))
  const summary = {
    schemaVersion: 'rc1-evidence-e2e/v2', executedAt: new Date().toISOString(), environment: { node: process.version, platform: process.platform },
    evidenceDirectory: resolve(directory),
    inputProvenance: 'Synthetic fixed lesson input, no students', readiness,
    realModel: { status: sample || !readiness.ready ? 'Not run' : 'Attempted; inspect accepted component modes', reason: sample ? 'Explicit --sample' : !readiness.ready ? 'Missing, placeholder or fixture model configuration; Sample Mode explicitly forced' : 'Two existing generation paths invoked; no retries; operator must attest provider provenance', acceptedLiveComponents: generationModes.filter(result => result.mode === 'live').map(result => result.source) },
    generationModes, exportEvidence, humanTeacherApproval: 'Pending — all approvals here are automated harness actions', durationMs: performance.now() - began,
    liveAcceptance: {
      passed: !sample && readiness.ready && design.mode === 'live' && homework.mode === 'live' && exportEvidence.bytes > 0 && ['design/examples/', 'homework/tiers/'].every(prefix => lesson.verificationReport.results.some(item => item.key?.startsWith(prefix) && item.eligible)),
      scope: 'Both generators live, persisted independent checks and at least one eligible answer item from each in harness export; NOT model accuracy, human approval or verified provider identity',
    },
    screenshots: { status: screenshots ? 'Requested' : 'Not run — set VERILESSON_BROWSER to an installed Chromium executable' },
    natural50QuestionBenchmark: 'Planned; this single lesson is not a natural 50-question benchmark',
  }
  // Persist the result before optional browser work, including on screenshot failure.
  await writeFile(resolve(directory, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  if (screenshots) {
    let browser
    try {
      const { chromium } = await import('@playwright/test')
      browser = await chromium.launch({ executablePath: screenshots, headless: true, args: ['--no-sandbox'] })
      const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } })
      for (const [name, content] of [['01-generated', await readFile(resolve(directory, '01-generated.html'), 'utf8')], ['03-harness-approved', html(lesson)]]) {
        await page.setContent(content)
        await page.screenshot({ path: resolve(directory, name + '.png') })
      }
      summary.screenshots.status = 'Two report screenshots captured; controlled UI screenshot comes from release.test.mjs'
    } catch {
      summary.screenshots.status = 'Failed — inspect installed Chromium; generation summary retained, no manual screenshot acceptance asserted'
    } finally { await browser?.close() }
  }
  await writeFile(resolve(directory, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  return summary
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--check')) {
    const readiness = modelReadiness()
    console.log(JSON.stringify(readiness, null, 2))
    process.exitCode = readiness.ready ? 0 : 2
  } else {
    const root = resolve(process.env.VERILESSON_E2E_DIR || 'output/verilesson/e2e')
    await mkdir(root, { recursive: true })
    const directory = await mkdtemp(resolve(root, 'run-'))
    const summary = await runEvidenceE2E({ directory, sample: process.argv.includes('--sample') })
    console.log(JSON.stringify(summary, null, 2))
    // A successful Sample Mode run must never give a green live-model acceptance signal.
    process.exitCode = summary.screenshots.status.startsWith('Failed') ? 1 : summary.liveAcceptance.passed ? 0 : 2
  }
}
