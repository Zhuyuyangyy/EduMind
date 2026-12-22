#!/usr/bin/env node
import { resolve, dirname } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { renderLessonResultHtml } from './result-view.js'
import { TeacherReviewStore, checkLessonSources } from './review-store.js'
import { verificationReport } from './review.js'
import { buildOfflineLessonDesign } from './lesson-design.js'
import { buildOfflineHomework } from './homework.js'
import { generateDiagnostics } from './diagnostics.js'
import { exportLessonPptx } from './pptx-export.js'

// Usage: npm run lesson:pptx -- <output.pptx> <saved-lesson-id>. Never auto-approve a template.
const outputPath = resolve(process.argv[2] || 'output/verilesson/lesson.pptx')
const lessonId = process.argv[3]
await mkdir(dirname(outputPath), { recursive: true })
let lesson
if (lessonId) lesson = new TeacherReviewStore(process.env.VERILESSON_REVIEW_DIR || 'output/verilesson/reviews').get(lessonId)
else {
  const input = { language: 'en', chapter: 'Linear equations' }
  const sources = { design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) }
  const validationReport = checkLessonSources(sources)
  lesson = { input, sources, mode: sources.design.mode, degradationReason: sources.design.degradationReason, validationReport, verificationReport: verificationReport(sources, validationReport) }
}
if (!lesson.verificationReport.eligibleCount) {
  await writeFile(`${outputPath}.report.json`, JSON.stringify(lesson, null, 2))
  await writeFile(`${outputPath}.report.html`, renderLessonResultHtml(lesson))
  console.error('No approved, passed items. PPTX not written. Review with npm run lesson:review, then provide the saved lesson ID. Reports written.')
  process.exitCode = 1
} else {
  const { buffer, ...report } = await exportLessonPptx(lesson.sources, { outputPath })
  report.history = lesson.history
  await writeFile(`${outputPath}.report.json`, JSON.stringify(report, null, 2))
  await writeFile(`${outputPath}.report.html`, renderLessonResultHtml(report))
  console.log(`VeriLesson: ${report.verificationReport.eligibleCount} approved, passed items; ${report.slides.length} editable slides. Reports written.`)
}
