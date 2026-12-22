import { modeLabel } from './generation.js'

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])

/** Standalone UI report; can be opened offline or embedded without an EduMind frontend. */
export function renderLessonResultHtml(result) {
  const report = result.validationReport || { checkedCount: 0, passedCount: 0, blockedCount: 0, results: [] }
  const modes = result.generationModes || [result]
  const rows = report.results.map(item => `<tr><td>${escapeHtml(item.itemType)}</td><td>${escapeHtml(item.group)}</td><td>${escapeHtml(item.itemId)}</td><td>${escapeHtml(item.status)}</td><td>${escapeHtml([item.origin, item.reason || item.method].filter(Boolean).join(' · '))}</td></tr>`).join('')
  const warnings = (result.warnings || []).map(warning => `<li>${escapeHtml(typeof warning === 'string' ? warning : warning.message)}</li>`).join('')
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>备课校验报告</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f3f6fa;color:#203047}main{max-width:1100px;margin:auto;padding:24px}section{background:white;padding:20px;margin:16px 0;border-radius:12px}h1{font-size:24px}h2{font-size:18px}.mode{border-left:4px solid #c55a11;padding-left:12px;overflow-wrap:anywhere}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:10px;border-bottom:1px solid #dde4ed;overflow-wrap:anywhere}th{background:#eaf1fb}li{margin:8px 0}</style></head>
<body><main><h1>备课校验报告</h1><section aria-label="生成模式"><h2>生成模式</h2><p class="mode">${escapeHtml(modeLabel(result))}</p>${modes.map(mode => `<p>${escapeHtml(mode.source || '生成结果')}：${escapeHtml(modeLabel(mode))}</p>`).join('')}</section>
<section aria-label="答案校验"><h2>答案校验</h2><p>核算 ${escapeHtml(report.checkedCount)} 项，通过 ${escapeHtml(report.passedCount)} 项，拦截 ${escapeHtml(report.blockedCount)} 项。rejected / unsupported 项不会进入 PPTX；请教师复核。</p><div class="scroll"><table><thead><tr><th>类型</th><th>分组</th><th>编号</th><th>状态</th><th>依据 / 原因</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<section aria-label="导出警告"><h2>导出警告</h2>${warnings ? `<ul>${warnings}</ul>` : '<p>无分页警告。</p>'}</section></main></body></html>`
}
