import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { TeacherReviewStore, ReviewError } from './review-store.js'
import { exportLessonPptx } from './pptx-export.js'
import { renderLessonResultHtml } from './result-view.js'
import { listCurriculumPacks } from './curriculum/index.js'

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
export function createReviewServer({ store, directory = 'output/verilesson/reviews' } = {}) {
  store ||= new TeacherReviewStore(directory)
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
      if (request.method === 'POST' && request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) throw new ReviewError('Cross-origin writes are not allowed', 403)
      if (request.method === 'GET' && pathname === '/') return send(200, app, 'text/html; charset=utf-8')
      if (request.method === 'GET' && pathname === '/api/curriculum-packs') return send(200, listCurriculumPacks())
      if (request.method === 'POST' && pathname === '/api/lessons') {
        const body = await jsonBody(request)
        if (Object.keys(body).some(key => !['input', 'controlledTestCase'].includes(key))) throw new ReviewError('Only lesson input and controlledTestCase are accepted; client sources or approval flags are forbidden')
        if (body.controlledTestCase !== undefined && typeof body.controlledTestCase !== 'boolean') throw new ReviewError('controlledTestCase must be boolean')
        return send(201, await store.create(body.input, { controlledTestCase: body.controlledTestCase }))
      }
      const match = pathname.match(/^\/api\/lessons\/([0-9a-f-]{36})(?:\/(review|export|report\.html))?$/)
      if (!match) throw new ReviewError('Not found', 404)
      const [, id, action] = match
      if (request.method === 'GET' && !action) return send(200, store.get(id))
      if (request.method === 'GET' && action === 'report.html') return send(200, renderLessonResultHtml(store.get(id)), 'text/html; charset=utf-8')
      if (request.method === 'POST' && action === 'review') return send(200, store.review(id, await jsonBody(request)))
      if (request.method === 'POST' && action === 'export') {
        const body = await jsonBody(request)
        if (Object.keys(body).length) throw new ReviewError('Export accepts no client items, sources, approval flags or overrides')
        const lesson = store.get(id)
        if (lesson.sources.design.controlledTestCase) throw new ReviewError('Controlled Test Case cannot be exported', 409)
        if (!lesson.verificationReport.eligibleCount) throw new ReviewError('No approved items with passed verification to export', 409)
        // The persisted source is the only authority. The exporter independently rechecks every answer.
        const result = await exportLessonPptx(lesson.sources)
        response.setHeader('Content-Disposition', 'attachment; filename="VeriLesson.pptx"')
        response.setHeader('X-VeriLesson-Approved-Count', String(result.verificationReport.eligibleCount))
        return send(200, result.buffer, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      }
      throw new ReviewError('Method not allowed', 405)
    } catch (error) {
      send(error.status || 500, { error: error.status ? error.message : 'Internal review service error' })
    }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.VERILESSON_PORT || 4318)
  const server = createReviewServer({ directory: process.env.VERILESSON_REVIEW_DIR || 'output/verilesson/reviews' })
  server.listen(port, '0.0.0.0', () => console.log(`VeriLesson offline teacher review listening on port ${port}`))
}
