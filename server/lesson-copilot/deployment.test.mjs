import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'

test('T9: cold start in an empty data directory exposes health and Sample Mode with no model credentials', { timeout: 10000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cold-start-'))
  const child = spawn(process.execPath, [fileURLToPath(new URL('./review-server.mjs', import.meta.url))], { cwd: directory, env: { PATH: process.env.PATH, VERILESSON_PORT: '0', VERILESSON_REVIEW_DIR: join(directory, 'new', 'reviews') }, stdio: ['ignore', 'pipe', 'pipe'] })
  let stderr = ''
  child.stderr.on('data', data => { stderr += data })
  try {
    const port = await new Promise((resolve, reject) => {
      let text = ''
      child.stdout.on('data', data => { text += data; const match = text.match(/listening on port (\d+)/); if (match) resolve(Number(match[1])) })
      child.once('error', reject)
      child.once('exit', code => reject(new Error(`Cold start exited ${code}: ${stderr}`)))
    })
    const base = `http://127.0.0.1:${port}`
    const response = await fetch(base + '/health')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true, service: 'VeriLesson', release: 'RC1-candidate', sampleMode: true, externalModelEnabled: false, persistence: 'single-process-local-files' })
    assert.equal(response.headers.get('set-cookie'), null)
    const sample = await fetch(base + '/sample')
    assert.equal(sample.status, 200)
    assert.match(await sample.text(), /Sample Mode — offline templates only, not live AI/)
    const generated = await fetch(base + '/api/lessons', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: sample.headers.get('set-cookie').split(';')[0] }, body: JSON.stringify({ input: { curriculumPack: 'us-common-core' }, sampleMode: true }) })
    assert.equal(generated.status, 201)
    const lesson = await generated.json()
    assert.equal(lesson.sampleMode, true)
    assert.equal(lesson.admission.reasonCode, 'explicit-sample')
    assert.equal(lesson.verificationReport.eligibleCount, 0)
    assert.ok(JSON.parse(await readFile(join(directory, 'new', 'reviews', 'usage.json'), 'utf8')).secret)
    assert.equal(stderr, '')
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await exited
    }
    await rm(directory, { recursive: true, force: true })
  }
})
