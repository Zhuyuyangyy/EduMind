#!/usr/bin/env node
// 生成示例课件：人教版七年级上册「一元一次方程」（离线模式，确定性输出）。
// 用法：npm run lesson:pptx [-- 输出路径]   默认 output/lesson-copilot/yiyuan-yici-fangcheng.pptx（已 gitignore）
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { renderLessonResultHtml } from './result-view.js'
import { buildOfflineLessonDesign } from './lesson-design.js'
import { buildOfflineHomework } from './homework.js'
import { generateDiagnostics, scoreDiagnostic } from './diagnostics.js'
import { buildCurriculumMapping } from './mapping.js'
import { exportLessonPptx } from './pptx-export.js'

const outputPath = resolve(process.argv[2] || 'output/lesson-copilot/yiyuan-yici-fangcheng.pptx')
const input = {
  textbookVersion: '人教版',
  grade: '七年级上册',
  chapter: '一元一次方程',
  learnerProfile: { level: 'intermediate', commonMistakes: ['移项不变号', '去分母漏乘常数项'] },
}

const design = buildOfflineLessonDesign(input)
const diagnostics = generateDiagnostics(input)
// 示例前测作答：5 题对 3 题（60%）→ 推荐「提高」层
const pre = scoreDiagnostic(diagnostics, 'pre', { 'PRE-1': 'C', 'PRE-2': '是', 'PRE-3': 'B', 'PRE-4': 9, 'PRE-5': 5 })
const homework = buildOfflineHomework(input, { diagnosticResults: pre })
const mapping = buildCurriculumMapping({ design, homework, diagnostics })

const result = await exportLessonPptx({ design, homework, diagnostics, mapping }, { outputPath })
const { buffer, ...report } = result
await writeFile(`${outputPath}.report.json`, JSON.stringify(report, null, 2))
await writeFile(`${outputPath}.report.html`, renderLessonResultHtml(report))
const bySection = result.slides.reduce((acc, s) => ({ ...acc, [s.section]: (acc[s.section] || 0) + 1 }), {})
console.log(`已生成 ${outputPath}`)
console.log(`共 ${result.slides.length} 页：${Object.entries(bySection).map(([k, v]) => `${k}×${v}`).join(' ')}`)
console.log(`校验 / 模式报告：${outputPath}.report.html 和 .report.json`)
console.log(`作业推荐：${homework.recommendation.label}（${homework.recommendation.reason}）`)
