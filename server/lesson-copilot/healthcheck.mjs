import { modelReadiness } from './evidence-e2e.mjs'

try {
  const port = Number(process.env.VERILESSON_PORT || 4318)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local port')
  const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(5000) })
  const health = await response.json()
  if (!response.ok || health.ok !== true || health.service !== 'VeriLesson' || health.sampleMode !== true || health.externalModelEnabled !== false) throw new Error('Unexpected service health')
  console.log(JSON.stringify({ judgeService: health, localModelConfiguration: modelReadiness(), note: 'Judge health does not prove model reachability. Use lesson:e2e locally; judge service stays Sample Mode.' }, null, 2))
} catch {
  console.error('VeriLesson health check failed. Start npm run lesson:review and check VERILESSON_PORT. No live-model result asserted.')
  process.exitCode = 1
}
