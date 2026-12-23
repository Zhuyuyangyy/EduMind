import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { TeacherReviewStore, ReviewError } from './review-store.js'
import { exportLessonPptx } from './pptx-export.js'
import { renderLessonResultHtml } from './result-view.js'
import { listCurriculumPacks } from './curriculum/index.js'
import { AccessUsagePolicy } from './access-usage.js'

const app = readFileSync(new URL('./review-app.html', import.meta.url), 'utf8')
async function jsonBody(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new ReviewError('Content-Type must be application/json', 415)
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > 128 * 1024) throw new ReviewError('Request too large', 413)
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('object required')
    return body
  } catch { throw new ReviewError('Invalid JSON object') }
}
export function createReviewServer({ store, directory = 'output/verilesson/reviews', policy } = {}) {
  store ||= new TeacherReviewStore(directory)
  policy ||= new AccessUsagePolicy(store.directory)
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const send = (status, data, type = 'application/json; charset=utf-8') => {
      response.writeHead(status, { 'Content-Type': type })
      response.end(type.startsWith('application/json') ? JSON.stringify(data) : data)
    }
    try {
      const pathname = request.url.split('?')[0]
      if (request.method === 'GET' && pathname === '/health') return send(200, { ok: true, service: 'VeriLesson', release: 'RC1-candidate', sampleMode: true, externalModelEnabled: false, persistence: 'single-process-local-files' })
      if (['POST', 'DELETE'].includes(request.method) && request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) throw new ReviewError('Cross-origin writes are not allowed', 403)
      if (request.method === 'GET' && ['/', '/sample'].includes(pathname)) {
        const cookie = (request.headers.cookie || '').split(';').filter(part => part.trim().startsWith('verilesson-public=')).join(';')
        policy.principal({ headers: { cookie }, socket: request.socket }, response)
        return send(200, app, 'text/html; charset=utf-8')
      }
      if (request.method === 'DELETE' && pathname === '/api/reviewer-session') {
        response.setHeader('Set-Cookie', 'verilesson-reviewer=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
        return send(200, { sampleMode: true, pool: 'public' })
      }
      const principal = policy.principal(request, response)
      policy.rate(principal, request.socket.remoteAddress)
      if (request.method === 'POST' && pathname === '/api/reviewer-session') {
        if (Object.keys(await jsonBody(request)).length || !request.headers.authorization) throw new ReviewError('Reviewer session requires a server-issued Bearer credential and empty JSON')
        const maxAge = Math.max(1, Math.floor((principal.grant.expiresAt - policy.now()) / 1000))
        response.setHeader('Set-Cookie', `verilesson-reviewer=${request.headers.authorization.slice(7)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${request.socket.encrypted ? '; Secure' : ''}`)
        return send(200, policy.status(principal))
      }
      if (request.method === 'GET' && pathname === '/api/access') return send(200, policy.status(principal))
      if (request.method === 'GET' && pathname === '/api/curriculum-packs') return send(200, listCurriculumPacks())
      if (request.method === 'POST' && pathname === '/api/lessons') {
        const body = await jsonBody(request)
        if (Object.keys(body).some(key => !['input', 'controlledTestCase', 'sampleMode'].includes(key))) throw new ReviewError('Only lesson input, controlledTestCase and sampleMode are accepted; client sources or approval flags are forbidden')
        for (const key of ['controlledTestCase', 'sampleMode']) if (body[key] !== undefined && typeof body[key] !== 'boolean') throw new ReviewError(`${key} must be boolean`)
        const admission = policy.admit(principal, { sample: body.sampleMode })
        return send(201, await store.create(body.input, { controlledTestCase: body.controlledTestCase, owner: principal.owner, admission }))
      }
      const match = pathname.match(/^\/api\/lessons\/([0-9a-f-]{36})(?:\/(review|export|report\.html))?$/)
      if (!match) throw new ReviewError('Not found', 404)
      const [, id, action] = match
      policy.authorize(principal, store.load(id))
      if (request.method === 'GET' && !action) return send(200, store.get(id))
      if (request.method === 'GET' && action === 'report.html') return send(200, renderLessonResultHtml(store.get(id)), 'text/html; charset=utf-8')
      if (request.method === 'POST' && action === 'review') return send(200, store.review(id, await jsonBody(request)))
      if (request.method === 'POST' && action === 'export') {
        const body = await jsonBody(request)
        if (Object.keys(body).length) throw new ReviewError('Export accepts no client items, sources, approval flags or overrides')
        const lesson = store.get(id)
        if (lesson.sources.design.controlledTestCase) throw new ReviewError('Controlled Test Case cannot be exported', 409)
        if (!lesson.verificationReport.eligibleCount) throw new ReviewError('No approved items with passed verification to export', 409)
        // Persisted sources are the authority; the exporter independently rechecks every answer.
        const result = await exportLessonPptx(lesson.sources)
        response.setHeader('Content-Disposition', 'attachment; filename="VeriLesson.pptx"')
        response.setHeader('X-VeriLesson-Approved-Count', String(result.verificationReport.eligibleCount))
        return send(200, result.buffer, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      }
      throw new ReviewError('Method not allowed', 405)
    } catch (error) {
      if (error.status === 429) response.setHeader('Retry-After', String(Math.ceil(policy.config.windowMs / 1000)))
      send(error.status || 500, { error: error.status ? error.message : 'Internal review service error', ...(error.code === 'rate-limit' ? { sampleMode: true, reasonCode: error.code, samplePath: '/sample' } : {}) })
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.VERILESSON_PORT || 4318)
  const server = createReviewServer({ directory: process.env.VERILESSON_REVIEW_DIR || 'output/verilesson/reviews' })
  server.listen(port, '0.0.0.0', () => console.log(`VeriLesson Sample Mode teacher review listening on port ${server.address().port}`))
}
