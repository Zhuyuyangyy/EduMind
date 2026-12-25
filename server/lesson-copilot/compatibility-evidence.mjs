import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { buildOfflineLessonDesign } from './lesson-design.js'
import { buildOfflineHomework } from './homework.js'
import { generateDiagnostics } from './diagnostics.js'
import { checkLessonSources } from './review-store.js'
import { reviewLessonItem, verificationReport } from './review.js'
import { BODY_BOX, planLessonSlides, exportLessonPptx } from './pptx-export.js'

const directory = resolve(process.argv[2] || 'output/verilesson/compatibility')
await mkdir(directory, { recursive: true })
for (const language of ['en', 'zh']) {
  const input = { language, curriculumPack: 'us-common-core', chapter: language === 'en' ? 'Linear equations' : '一元一次方程' }
  const sources = { design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) }
  const longText = language === 'en' ? 'Long table content & native editable text. ' : '长表格内容与原生可编辑文字&。'
  sources.design.input.chapter += ' — Compatibility fixture / automated harness, NOT human-reviewed'
  sources.design.objectives = Array.from({ length: 40 }, (_, i) => ({ id: `ROW-${String(i).padStart(3, '0')}`, text: i === 0 ? `LONG-START ${longText.repeat(350)} LONG-END` : `ROW-CONTENT-${i} ${longText.repeat(3)} END-${i}`, curriculumIds: ['8.EE.C.7'] }))
  const report = verificationReport(sources, checkLessonSources(sources))
  for (const item of report.results.filter(item => item.key && item.status === 'passed')) reviewLessonItem(sources, item.key, 'approve', report)
  const plan = planLessonSlides(sources)
  const tables = plan.slides.filter(slide => slide.kind === 'table')
  assert.ok(tables.length > 1)
  assert.ok(plan.warnings.some(warning => warning.code === 'table-row-split'))
  assert.ok(plan.slides.filter(slide => slide.kind !== 'cover').every(slide => slide.estimatedHeight <= BODY_BOX.h))
  const { buffer, ...exportReport } = await exportLessonPptx(sources, { outputPath: resolve(directory, `compatibility-${language}.pptx`) })
  const expectedRows = plan.mapping.rows.map(row => ({ id: row.itemId, text: row.text, ids: row.unverified ? 'Unverified' : row.curriculumIds.join('') || 'Unverified' }))
  await writeFile(resolve(directory, `compatibility-${language}.json`), JSON.stringify({ ...exportReport, expectedRows, fixtureProvenance: 'Deterministic synthetic stress fixture; automated harness approval only', executedAt: new Date().toISOString(), bytes: buffer.length, targetEditor: 'Pending PowerPoint/WPS actual device check' }, null, 2) + '\n')
  console.log(JSON.stringify({ language, slides: exportReport.slides.length, mappingSlides: tables.length, splitWarnings: plan.warnings, bytes: buffer.length }))
}
