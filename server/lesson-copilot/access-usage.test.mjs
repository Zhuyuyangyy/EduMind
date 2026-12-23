import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { AccessUsagePolicy, usageConfig } from './access-usage.js'
import { TeacherReviewStore } from './review-store.js'
import { createReviewServer } from './review-server.mjs'

async function fixture(run, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'usage-'))
  const policy = new AccessUsagePolicy(directory, options)
  const server = createReviewServer({ store: new TeacherReviewStore(directory), policy })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const client = token => {
    let cookie = ''
    return async (path, body, extra = {}) => {
      const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
      return response
    }
  }
  try { await run({ policy, directory, client, base }) }
  finally { await new Promise(resolve => { server.close(resolve); server.closeAllConnections() }); await rm(directory, { recursive: true, force: true }) }
}

test('T8: public pool exhausts into honest Sample Mode without consuming reviewer reserve', async () => {
  await fixture(async ({ policy, client }) => {
    const publicClient = client()
    const first = await (await publicClient('/api/lessons', { input: {} })).json()
    const next = await (await publicClient('/api/lessons', { input: {} })).json()
    assert.equal(first.admission.admitted, true)
    assert.equal(next.admission.reasonCode, 'public-budget')
    assert.equal(next.sampleMode, true)
    assert.equal(next.mode, 'offline')
    assert.equal(next.degradationReason.code, 'public-budget')
    assert.ok(Object.values(next.sources).every(source => source.mode === 'offline' && source.sampleMode))
    assert.equal(policy.state.global, 1)
    const grant = policy.issue({ ttlSeconds: 60, budget: 1 })
    const reviewer = client(grant.token)
    const reviewed = await (await reviewer('/api/lessons', { input: {} })).json()
    assert.equal(reviewed.admission.admitted, true)
    assert.equal(reviewed.admission.usage.pool, 'reviewer')
    assert.equal((await reviewer(`/api/lessons/${first.id}`)).status, 404)
    assert.equal((await publicClient(`/api/lessons/${reviewed.id}/report.html`)).status, 404)
  }, { config: { publicBudget: 1, reviewerBudget: 2, globalBudget: 3 } })
})

test('T8: reviewer per-access and pool budgets are server selected, including forged client claims', async () => {
  await fixture(async ({ policy, client }) => {
    const grant = policy.issue({ ttlSeconds: 60, budget: 1 })
    const reviewer = client(grant.token)
    assert.equal((await reviewer('/api/lessons', { input: {}, pool: 'public' })).status, 400)
    await reviewer('/api/lessons', { input: {} })
    const exceeded = await (await reviewer('/api/lessons', { input: {} })).json()
    assert.equal(exceeded.admission.reasonCode, 'reviewer-access-budget')
    const other = client(policy.issue({ ttlSeconds: 60, budget: 10 }).token)
    await other('/api/lessons', { input: {} })
    assert.equal((await (await other('/api/lessons', { input: {} })).json()).admission.reasonCode, 'reviewer-budget')
    assert.equal(policy.state.global, 2)
  }, { config: { reviewerBudget: 2, globalBudget: 10 } })
})

test('T8: global hard budget survives parallel requests and process restart; explicit sample is uncharged', async () => {
  await fixture(async ({ policy, client, directory }) => {
    const request = client()
    await request('/api/access')
    const replies = await Promise.all(Array.from({ length: 8 }, async () => (await request('/api/lessons', { input: {} })).json()))
    assert.equal(replies.filter(reply => reply.admission.admitted).length, 2)
    assert.ok(replies.filter(reply => !reply.admission.admitted).every(reply => reply.admission.reasonCode === 'global-budget'))
    const restarted = new AccessUsagePolicy(directory, { config: { globalBudget: 2 } })
    assert.equal(restarted.state.global, 2)
    assert.equal(restarted.admit({ pool: 'public', owner: 'test' }).reasonCode, 'global-budget')
    assert.equal((await (await request('/api/lessons', { input: {}, sampleMode: true })).json()).admission.reasonCode, 'explicit-sample')
    assert.equal(policy.state.global, 2)
  }, { config: { globalBudget: 2 } })
})

test('T8: reviewer credentials are hashed, time-limited, revocable and checked on every read/write/export', async () => {
  let now = 1000
  await fixture(async ({ policy, directory, client, base }) => {
    const grant = policy.issue({ ttlSeconds: 2, budget: 10 })
    assert.ok(!(await readFile(join(directory, 'reviewer-grants.json'), 'utf8')).includes(grant.token))
    const request = client(grant.token)
    const lesson = await (await request('/api/lessons', { input: {} })).json()
    const route = `/api/lessons/${lesson.id}`
    now = 3000
    for (const [path, body] of [[route], [route + '/report.html'], [route + '/review', {}], [route + '/export', {}], ['/api/lessons', { input: {} }]]) assert.equal((await request(path, body)).status, 403)
    now = 1000
    const live = policy.issue({ ttlSeconds: 10, budget: 10 })
    const response = await fetch(base + '/api/reviewer-session', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${live.token}` }, body: '{}' })
    assert.equal(response.status, 200)
    const cookie = response.headers.get('set-cookie').split(';')[0]
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Max-Age=10/)
    policy.revoke(live.id)
    assert.equal((await fetch(base + '/api/access', { headers: { Cookie: cookie } })).status, 403)
    assert.equal((await client('forged')('/api/access')).status, 403)
    assert.throws(() => policy.issue({ ttlSeconds: 86401 }), /24 hours/)
  }, { now: () => now })
})

test('T8: rate limit cannot be bypassed by new cookies or forwarded IP; returns explicit Sample Mode and Retry-After', async () => {
  let now = 1000
  await fixture(async ({ client, policy }) => {
    assert.equal((await client()('/api/access')).status, 200)
    assert.equal((await client()('/api/access', undefined, { 'X-Forwarded-For': '192.0.2.1' })).status, 200)
    const response = await client()('/api/lessons', { input: {} }, { 'X-Forwarded-For': '192.0.2.2' })
    assert.equal(response.status, 429)
    assert.equal(response.headers.get('retry-after'), '1')
    assert.equal((await response.json()).sampleMode, true)
    assert.equal(policy.state.global, 0)
    now = 2000
    assert.equal((await client()('/api/access')).status, 200)
  }, { config: { rateLimit: 2, windowMs: 1000 }, now: () => now })
})

test('T8: configuration rejects negative, fractional and non-finite budgets', () => {
  for (const value of ['-1', '1.5', 'Infinity', 'invalid']) assert.throws(() => usageConfig({ VERILESSON_GLOBAL_BUDGET: value }), /safe integers/)
  assert.equal(usageConfig({ VERILESSON_GLOBAL_BUDGET: '0' }).globalBudget, 0)
})
