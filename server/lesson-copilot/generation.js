// Module-local model boundary: no imports from the EduMind server or third-party dependencies.
export const OFFLINE_REASONS = {
  'missing-key': 'No API key configured',
  'missing-url': 'No model endpoint configured',
  timeout: 'Model request timed out',
  'non-json': 'Model response is not valid JSON',
  'empty-response': 'Model returned an empty response',
  'request-failed': 'Model request failed',
  'invalid-output': 'Model output failed schema validation',
  'forced-offline': 'Offline mode explicitly requested',
  'offline-template': 'Using the deterministic offline template',
  'template-only': 'Diagnostics use the deterministic offline question bank',
  'sample-only': 'Sample Mode: this service uses offline templates only; no live model',
  'explicit-sample': 'Sample Mode explicitly requested; no live model',
  'global-budget': 'Sample Mode: global hard request budget exhausted; no live model',
  'public-budget': 'Sample Mode: public request pool exhausted; no live model',
  'reviewer-budget': 'Sample Mode: reviewer request pool exhausted; no live model',
  'reviewer-access-budget': 'Sample Mode: reviewer access request budget exhausted; no live model',
}

export function offlineMode(code = 'offline-template') {
  return { mode: 'offline', degradationReason: { code, message: OFFLINE_REASONS[code] } }
}

export function modeLabel(result) {
  return result.mode === 'live' ? 'Live model mode' : `Sample Mode — Offline template mode — ${result.degradationReason?.message || OFFLINE_REASONS['offline-template']}`
}

async function generateJson(prompt, signal) {
  const response = await fetch(process.env.LLM_API_URL, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || 'generalv3.5',
      messages: [{ role: 'system', content: prompt.systemPrompt }, { role: 'user', content: prompt.userPrompt }],
      response_format: { type: 'json_object' },
    }),
  })
  if (!response.ok) return { fallbackUsed: true, reasonCode: 'request-failed' }
  const text = await response.text()
  if (!text.trim()) return { fallbackUsed: true, reasonCode: 'empty-response' }
  let envelope
  try { envelope = JSON.parse(text) } catch { return { fallbackUsed: true, reasonCode: 'non-json' } }
  const content = envelope?.choices?.[0]?.message?.content ?? envelope?.data?.text ?? envelope?.text ?? envelope?.answer
  if (content === undefined || content === null || (typeof content === 'string' && !content.trim())) {
    return { fallbackUsed: true, reasonCode: 'empty-response' }
  }
  try {
    return { data: typeof content === 'string' ? JSON.parse(content) : content, fallbackUsed: false }
  } catch { return { fallbackUsed: true, reasonCode: 'non-json' } }
}

/** Inject generate for offline tests; never expose raw responses or transport secrets as UI reasons. */
export async function requestLessonJson(prompt, options = {}) {
  if (options.forceOffline) return { ...offlineMode('forced-offline') }
  if (!options.generate && !process.env.LLM_API_KEY) return { ...offlineMode('missing-key') }
  if (!options.generate && !process.env.LLM_API_URL) return { ...offlineMode('missing-url') }
  const controller = new AbortController()
  const timeoutMs = Math.max(1, Number(options.timeoutMs ?? process.env.LLM_TIMEOUT_MS) || 30000)
  let timer
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => (options.generate || generateJson)(prompt, controller.signal)),
      new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new DOMException('Request timed out', 'TimeoutError')) }, timeoutMs)
      }),
    ])
    if (!result || result.data === undefined || result.data === null || (typeof result.data === 'string' && !result.data.trim()) || result.fallbackUsed) {
      const preview = String(result?.rawTextPreview || result?.error || '')
      const code = Object.hasOwn(OFFLINE_REASONS, result?.reasonCode) ? result.reasonCode
        : /timeout|timed out/i.test(preview) ? 'timeout'
          : /error|request failed/i.test(preview) ? 'request-failed'
            : preview.trim() ? 'non-json' : 'empty-response'
      return { ...offlineMode(code) }
    }
    let data = result.data
    if (typeof data === 'string') {
      try { data = JSON.parse(data) } catch { return { ...offlineMode('non-json') } }
    }
    if (data === null || (typeof data === 'object' && Object.keys(data).length === 0)) return { ...offlineMode('empty-response') }
    return { mode: 'live', degradationReason: null, data, meta: { durationMs: result.durationMs } }
  } catch (error) {
    return { ...offlineMode(error?.name === 'TimeoutError' || error?.name === 'AbortError' || /timeout|timed out/i.test(error?.message || '') ? 'timeout' : 'request-failed') }
  } finally { clearTimeout(timer) }
}
