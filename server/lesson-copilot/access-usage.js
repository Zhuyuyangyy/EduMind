import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const hash = value => createHash('sha256').update(value).digest('hex')
const load = (path, initial) => {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return initial; throw error }
}
const save = (path, value) => {
  writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
}
const integer = (value, fallback, minimum = 0) => {
  const number = value === undefined ? fallback : Number(value)
  if (!Number.isSafeInteger(number) || number < minimum) throw new Error('Usage limits must be nonnegative safe integers')
  return number
}
export class AccessError extends Error {
  constructor(message, status = 403, code = 'access-denied') { super(message); this.status = status; this.code = code }
}
export function usageConfig(env = process.env) {
  return {
    publicBudget: integer(env.VERILESSON_PUBLIC_BUDGET, 20),
    reviewerBudget: integer(env.VERILESSON_REVIEWER_BUDGET, 80),
    globalBudget: integer(env.VERILESSON_GLOBAL_BUDGET, 100),
    rateLimit: integer(env.VERILESSON_RATE_LIMIT, 120, 1),
    globalRateLimit: integer(env.VERILESSON_GLOBAL_RATE_LIMIT, 600, 1),
    windowMs: integer(env.VERILESSON_RATE_WINDOW_MS, 60000, 1),
  }
}

// Single-process, durable request-admission counters. These are NOT money, tokens or provider quotas.
export class AccessUsagePolicy {
  constructor(directory, { config = usageConfig(), now = Date.now } = {}) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    this.directory = directory
    this.config = Object.fromEntries(Object.entries({ ...usageConfig({}), ...config }).map(([key, value]) => [key, integer(value, undefined, key.includes('Rate') || ['rateLimit', 'windowMs'].includes(key) ? 1 : 0)]))
    this.now = now
    this.path = join(directory, 'usage.json')
    this.grantsPath = join(directory, 'reviewer-grants.json')
    this.state = load(this.path, { secret: randomBytes(32).toString('hex'), global: 0, public: 0, reviewer: 0, grants: {}, rate: { start: now(), total: 0, clients: {} } })
    if (!existsSync(this.path)) save(this.path, this.state)
  }
  issue({ ttlSeconds = 3600, budget = 10 } = {}) {
    integer(ttlSeconds, undefined, 1)
    if (ttlSeconds > 86400) throw new AccessError('Reviewer access is limited to at most 24 hours', 400)
    integer(budget, undefined)
    const token = randomBytes(32).toString('base64url')
    const id = hash(token)
    const grant = { id, expiresAt: this.now() + ttlSeconds * 1000, budget, revoked: false }
    const grants = load(this.grantsPath, {})
    grants[id] = grant
    save(this.grantsPath, grants)
    return { token, ...grant }
  }
  revoke(id) {
    const grants = load(this.grantsPath, {})
    if (!grants[id]) throw new AccessError('Unknown reviewer grant', 404)
    grants[id].revoked = true
    save(this.grantsPath, grants)
  }
  reviewer(token) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new AccessError('Invalid reviewer access')
    const grant = load(this.grantsPath, {})[hash(token)]
    if (!grant || grant.revoked || grant.expiresAt <= this.now()) throw new AccessError('Reviewer access expired, revoked or invalid')
    return { pool: 'reviewer', owner: grant.id, grant }
  }
  signature(value) { return createHmac('sha256', this.state.secret).update(value).digest('hex') }
  principal(request, response) {
    const cookies = Object.fromEntries((request.headers.cookie || '').split(';').map(part => part.trim().split('=')))
    if (request.headers.authorization || cookies['verilesson-reviewer']) {
      const header = request.headers.authorization
      if (header && !header.startsWith('Bearer ')) throw new AccessError('Invalid reviewer authorization')
      return this.reviewer(header ? header.slice(7) : cookies['verilesson-reviewer'])
    }
    let value = cookies['verilesson-public'] || ''
    const [id, signature] = value.split('.')
    if (!/^[a-f0-9]{64}$/.test(id || '') || !/^[a-f0-9]{64}$/.test(signature || '') || !timingSafeEqual(Buffer.from(this.signature(id)), Buffer.from(signature))) {
      const id = randomBytes(32).toString('hex')
      value = `${id}.${this.signature(id)}`
      response.setHeader('Set-Cookie', `verilesson-public=${value}; Path=/; HttpOnly; SameSite=Strict${request.socket.encrypted ? '; Secure' : ''}`)
    }
    return { pool: 'public', owner: hash(value) }
  }
  rate(principal, address) {
    const now = this.now()
    if (now - this.state.rate.start >= this.config.windowMs) this.state.rate = { start: now, total: 0, clients: {} }
    const rate = this.state.rate
    // Socket peer only: caller-supplied forwarded addresses cannot evade limits.
    const id = hash(principal.pool === 'reviewer' ? principal.owner : address || 'unknown')
    if (rate.total >= this.config.globalRateLimit || (rate.clients[id] || 0) >= this.config.rateLimit) {
      throw new AccessError('Sample Mode — request rate exceeded; retry after the current window', 429, 'rate-limit')
    }
    rate.total++
    rate.clients[id] = (rate.clients[id] || 0) + 1
    save(this.path, this.state)
  }
  admit(principal, { sample = false } = {}) {
    // Validate reviewer expiry/revocation again immediately before reservation.
    if (principal.pool === 'reviewer') {
      const grant = load(this.grantsPath, {})[principal.owner]
      if (!grant || grant.revoked || grant.expiresAt <= this.now()) throw new AccessError('Reviewer access expired or revoked')
      principal.grant = grant
    }
    let code = sample ? 'explicit-sample' : null
    if (!code && this.state.global >= this.config.globalBudget) code = 'global-budget'
    if (!code && this.state[principal.pool] >= this.config[`${principal.pool}Budget`]) code = `${principal.pool}-budget`
    if (!code && principal.pool === 'reviewer' && (this.state.grants[principal.owner] || 0) >= principal.grant.budget) code = 'reviewer-access-budget'
    if (!code) {
      // Reservation happens synchronously BEFORE any asynchronous generation.
      this.state.global++
      this.state[principal.pool]++
      if (principal.pool === 'reviewer') this.state.grants[principal.owner] = (this.state.grants[principal.owner] || 0) + 1
      save(this.path, this.state)
    }
    return { sampleMode: true, admitted: !code, reasonCode: code || 'sample-only', unit: 'lesson-generation request admission; not tokens or currency', usage: this.status(principal) }
  }
  status(principal) {
    return { pool: principal.pool, used: this.state[principal.pool], limit: this.config[`${principal.pool}Budget`], globalUsed: this.state.global, globalLimit: this.config.globalBudget, expiresAt: principal.grant?.expiresAt || null, grantUsed: principal.grant ? this.state.grants[principal.owner] || 0 : null, grantLimit: principal.grant?.budget ?? null, sampleMode: true }
  }
  authorize(principal, lesson) {
    if (!lesson.owner || lesson.owner !== principal.owner) throw new AccessError('Unknown lesson for this session', 404)
  }
}
