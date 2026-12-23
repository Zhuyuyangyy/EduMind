import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { AccessUsagePolicy } from './access-usage.js'
import { TeacherReviewStore } from './review-store.js'
import { createReviewServer } from './review-server.mjs'

for (const language of ['en', 'zh']) test(`T11 browser: ${language} Controlled Test Case, Sample Mode, reviewer isolation and immediate revocation`, { skip: !process.env.VERILESSON_BROWSER }, async () => {
  const { chromium, expect } = await import('@playwright/test')
  const directory = await mkdtemp(join(tmpdir(), 'release-browser-'))
  const policy = new AccessUsagePolicy(directory, { config: { publicBudget: 1, reviewerBudget: 3, globalBudget: 4 } })
  const store = new TeacherReviewStore(directory)
  const server = createReviewServer({ store, policy })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({ executablePath: process.env.VERILESSON_BROWSER, headless: true, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const errors = [], external = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('blob:')) external.push(request.url()) })
    await page.goto(base)
    await page.selectOption('#language', language)
    await page.selectOption('#pack', 'us-common-core')
    await page.locator('#generate-button').click()
    await expect(page.locator('#items article').first()).toBeVisible()
    await expect(page.locator('#usage-status')).toContainText('public 1/1')
    await page.locator('#controlled-button').click()
    await expect(page.locator('#counts')).toContainText('Controlled Test Case')
    const wrong = page.locator('[data-key="design/examples/1"]')
    await expect(wrong).toHaveClass(/failed/)
    await expect(wrong.getByText(language === 'en' ? 'Controlled Test Case — injected, not natural' : 'Controlled Test Case — 受控注入，非自然错误', { exact: true })).toBeVisible()
    await expect(wrong.getByText('x = 999', { exact: true }).first()).toBeVisible()
    await expect(wrong.getByText('x = 4', { exact: true })).toBeVisible()
    await expect(wrong.getByRole('button', { name: language === 'en' ? 'Approve' : 'Approve / 批准', exact: true })).toBeDisabled()
    await expect(page.locator('#export')).toBeDisabled()
    if (process.env.VERILESSON_EVIDENCE_DIR) await wrong.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, `controlled-${language}.png`) })
    await page.reload()
    await expect(page.locator('#counts')).toContainText('Controlled Test Case')
    await expect(page.locator('#export')).toBeDisabled()
    await page.locator('#generate-button').click()
    await expect(page.locator('#counts')).toContainText('public-budget')
    await expect(page.locator('#counts')).toContainText('Sample Mode')
    const publicId = await page.evaluate(() => localStorage.getItem('verilesson-id'))
    const grant = policy.issue({ ttlSeconds: 60, budget: 1 })
    await page.locator('#reviewer-token').fill(grant.token)
    await page.locator('#reviewer-login').click()
    await expect(page.locator('#usage-status')).toContainText('reviewer 0/3')
    await expect(page.locator('#reviewer-token')).toHaveValue('')
    assert.equal(await page.evaluate(id => fetch('/api/lessons/' + id).then(response => response.status), publicId), 404)
    await page.locator('#generate-button').click()
    await expect(page.locator('#usage-status')).toContainText('reviewer 1/3')
    await page.locator('#generate-button').click()
    await expect(page.locator('#counts')).toContainText('reviewer-access-budget')
    if (process.env.VERILESSON_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, `sample-budget-${language}.png`), fullPage: true })
    policy.revoke(grant.id)
    await page.locator('#reload').click()
    await expect(page.locator('#message')).toContainText('revoked')
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [], 'Review UI made an external request')
  } finally {
    await browser.close()
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    await rm(directory, { recursive: true, force: true })
  }
})
