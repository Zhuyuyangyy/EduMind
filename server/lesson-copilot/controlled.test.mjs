import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { TeacherReviewStore } from './review-store.js'
import { createReviewServer } from './review-server.mjs'
import { exportLessonPptx } from './pptx-export.js'
import { renderLessonResultHtml } from './result-view.js'

for (const language of ['en', 'zh']) test(`T7: ${language} controlled injection is persisted, independently blocked and never exportable`, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'controlled-'))
  const store = new TeacherReviewStore(directory)
  const server = createReviewServer({ store })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  let cookie = ''
  const post = async (path, body) => {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    return response
  }
  try {
    const response = await post('/api/lessons', { input: { language, curriculumPack: 'us-common-core' }, controlledTestCase: true })
    assert.equal(response.status, 201)
    let lesson = await response.json()
    const injected = lesson.verificationReport.results.find(item => item.generatedAnswer === 'x = 999')
    assert.equal(injected.status, 'failed')
    assert.equal(injected.solverResult.solution, 4)
    assert.equal(injected.eligible, false)
    assert.equal(lesson.sources.design.controlledTestCase.notNatural, true)
    assert.ok(lesson.verificationReport.results.every(item => item.controlledTestCase && !item.eligible))
    const route = `/api/lessons/${lesson.id}`
    const approve = await post(route + '/review', { key: injected.key, action: 'approve', expectedVersion: lesson.version, fingerprint: injected.fingerprint })
    assert.equal(approve.status, 422)
    assert.equal((await post(route + '/export', {})).status, 409)
    assert.match(renderLessonResultHtml(lesson), /Controlled Test Case — injected, not natural/)
    assert.equal(new TeacherReviewStore(directory).get(lesson.id).sources.design.controlledTestCase.injectedAnswer, 'x = 999')
    lesson = store.review(lesson.id, { key: injected.key, action: 'edit', expectedVersion: lesson.version, fingerprint: injected.fingerprint, changes: { solution: 'x = 4' } })
    assert.equal(lesson.verificationReport.results.find(item => item.key === injected.key).status, 'passed')
    assert.equal(lesson.verificationReport.eligibleCount, 0)
    await assert.rejects(exportLessonPptx(lesson.sources), /Controlled Test Case cannot be exported/)
    assert.equal((await post(route + '/export', {})).status, 409)
    assert.equal((await post('/api/lessons', { input: {}, controlledTestCase: 'true' })).status, 400)
  } finally {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    await rm(directory, { recursive: true, force: true })
  }
})
