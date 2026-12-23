import { AccessUsagePolicy } from './access-usage.js'

const [command, value, budget] = process.argv.slice(2)
if (!['issue', 'revoke'].includes(command)) {
  console.error('Usage: npm run lesson:access -- issue <ttl-seconds:1..86400> <request-budget> | revoke <grant-id>')
  process.exitCode = 1
} else {
  try {
    const policy = new AccessUsagePolicy(process.env.VERILESSON_REVIEW_DIR || 'output/verilesson/reviews')
    if (command === 'issue') {
      if (value === undefined || budget === undefined) throw new Error('Explicit TTL and budget required')
      // The local administrator receives the one-time token; only its digest is persisted.
      process.stdout.write(JSON.stringify(policy.issue({ ttlSeconds: Number(value), budget: Number(budget) })) + '\n')
    } else {
      policy.revoke(value)
      console.log('Reviewer grant revoked')
    }
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
