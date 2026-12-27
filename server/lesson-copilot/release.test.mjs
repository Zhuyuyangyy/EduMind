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

for (const language of ['en', 'zh']) test(`RC1 finishing browser: ${language} one-click synthetic sample resets inputs without approval or budget bypass`, { skip: !process.env.VERILESSON_BROWSER }, async () => {
  const { chromium, expect } = await import('@playwright/test')
  const directory = await mkdtemp(join(tmpdir(), 'sample-button-'))
  const policy = new AccessUsagePolicy(directory, { config: { publicBudget: 0, globalBudget: 0 } })
  const store = new TeacherReviewStore(directory)
  const server = createReviewServer({ store, policy })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({ executablePath: process.env.VERILESSON_BROWSER, headless: true, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true })
    const errors = [], external = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('blob:')) external.push(request.url()) })
    await page.goto(base)
    await page.selectOption('#language', language)
    await page.locator('#chapter').fill('Unsupported chapter')
    const generated = page.waitForResponse(response => response.url() === base + '/api/lessons' && response.request().method() === 'POST')
    await page.locator('#sample-button').click()
    const response = await generated
    assert.equal(response.status(), 201)
    assert.deepEqual(response.request().postDataJSON(), { input: { language, curriculumPack: 'us-common-core', chapter: language === 'en' ? 'Linear equations' : '一元一次方程' }, controlledTestCase: false, sampleMode: true })
    const sample = await response.json()
    assert.equal(sample.admission.reasonCode, 'explicit-sample')
    assert.equal(sample.admission.admitted, false)
    assert.equal(sample.sampleMode, true)
    assert.equal(sample.verificationReport.eligibleCount, 0)
    assert.ok(sample.verificationReport.results.every(item => item.status === 'passed' && item.reviewStatus === 'pending'))
    await expect(page.locator('#counts')).toContainText('explicit-sample')
    await expect(page.locator('#sample-note')).toContainText(language === 'en' ? 'Synthetic demo data, not student data' : '合成演示数据，非学生数据')
    await expect(page.locator('#message')).toContainText(language === 'en' ? 'not live AI' : '非实时 AI')
    await expect(page.locator('#usage-status')).toContainText('public 0/0')
    await expect(page.locator('#export')).toBeDisabled()
    const example = page.locator('[data-key="design/examples/0"]')
    await example.getByRole('button', { name: language === 'en' ? 'Approve' : 'Approve / 批准', exact: true }).click()
    await expect(example).toHaveClass(/approved/)
    const downloaded = page.waitForEvent('download')
    await page.locator('#export').click()
    const download = await downloaded
    assert.equal(download.suggestedFilename(), 'VeriLesson.pptx')
    assert.equal(await download.failure(), null)
    await page.reload()
    await expect(example).toHaveClass(/approved/)
    await expect(page.locator('#pack')).toHaveValue('us-common-core')
    assert.equal(await page.evaluate(() => localStorage.getItem('verilesson-id')), sample.id)
    await page.locator('#controlled-button').click()
    await expect(page.locator('#counts')).toContainText('Controlled Test Case')
    await page.locator('#sample-button').click()
    await expect(page.locator('#counts')).not.toContainText('Controlled Test Case')
    await expect(example).toHaveClass(/pending/)
    await expect(page.locator('#export')).toBeDisabled()
    assert.equal(policy.state.global, 0)
    assert.equal(policy.state.public, 0)
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
  } finally {
    await browser.close()
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    await rm(directory, { recursive: true, force: true })
  }
})

test('RC1 finishing browser: direct Sample Mode auto-loads, preserves saved approval and recovers a missing lesson', { skip: !process.env.VERILESSON_BROWSER }, async () => {
  const { chromium, expect } = await import('@playwright/test')
  const directory = await mkdtemp(join(tmpdir(), 'sample-entry-'))
  const policy = new AccessUsagePolicy(directory)
  const store = new TeacherReviewStore(directory)
  const server = createReviewServer({ store, policy })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({ executablePath: process.env.VERILESSON_BROWSER, headless: true, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    let generations = 0
    page.on('request', request => { if (request.url() === base + '/api/lessons' && request.method() === 'POST') generations++ })
    await page.goto(base + '/sample')
    await expect(page.locator('#counts')).toContainText('explicit-sample')
    await expect(page.locator('#export')).toBeDisabled()
    const id = await page.evaluate(() => localStorage.getItem('verilesson-id'))
    const example = page.locator('[data-key="design/examples/0"]')
    await example.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(example).toHaveClass(/approved/)
    await page.reload()
    await expect(example).toHaveClass(/approved/)
    assert.equal(await page.evaluate(() => localStorage.getItem('verilesson-id')), id)
    assert.equal(generations, 1, 'Reload discarded a saved review')
    await page.evaluate(() => localStorage.setItem('verilesson-id', '00000000-0000-0000-0000-000000000000'))
    await page.reload()
    await expect(page.locator('#counts')).toContainText('explicit-sample')
    await expect(example).toHaveClass(/pending/)
    assert.notEqual(await page.evaluate(() => localStorage.getItem('verilesson-id')), id)
    assert.equal(generations, 2)
    assert.equal(policy.state.global, 0)
  } finally {
    await browser.close()
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    await rm(directory, { recursive: true, force: true })
  }
})

for (const failure of [false, true]) test(`Submission browser: cold sample ${failure ? 'API failure keeps a visible recoverable shell' : 'waits visibly, auto-loads and exports in two clicks'}`, { skip: !process.env.VERILESSON_BROWSER }, async () => {
  const { chromium, expect } = await import('@playwright/test')
  const { writeFile, stat } = await import('node:fs/promises')
  const directory = await mkdtemp(join(tmpdir(), 'judge-cold-'))
  const server = createReviewServer({ directory })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({ executablePath: process.env.VERILESSON_BROWSER, headless: true, args: ['--no-sandbox'] })
  let releaseSample
  const gate = new Promise(resolve => { releaseSample = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, acceptDownloads: true })
    const errors = [], external = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('blob:')) external.push(request.url()) })
    await page.route(base + '/api/lessons', async route => { await gate; if (failure) await route.abort(); else await route.continue() })
    const began = performance.now()
    await page.goto(base + '/sample', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'VeriLesson', exact: true })).toBeVisible()
    await expect(page.locator('#sample-button')).toBeVisible()
    const shellVisibleMs = performance.now() - began
    releaseSample()
    if (failure) {
      await expect(page.locator('#message')).toContainText('Failed to fetch')
      await expect(page.locator('#sample-button')).toBeEnabled()
      await page.unroute(base + '/api/lessons')
      await page.locator('#sample-button').click()
      await expect(page.locator('#counts')).toContainText('explicit-sample')
    } else {
      await expect(page.locator('#counts')).toContainText('explicit-sample')
      const loadedMs = performance.now() - began
      await expect(page.locator('#export')).toBeDisabled()
      if (process.env.VERILESSON_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-01-sample.png') })
      const example = page.locator('[data-key="design/examples/0"]')
      await example.getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(example).toHaveClass(/approved/)
      const downloaded = page.waitForEvent('download')
      await page.locator('#export').click()
      const download = await downloaded
      assert.equal(await download.failure(), null)
      const lessonId = await page.evaluate(() => localStorage.getItem('verilesson-id'))
      const lesson = await (await page.request.get(base + '/api/lessons/' + lessonId)).json()
      assert.equal(lesson.verificationReport.eligibleCount, 1)
      const approvedCount = lesson.verificationReport.eligibleCount
      if (process.env.VERILESSON_EVIDENCE_DIR) {
        const path = join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-approved-one.pptx')
        await download.saveAs(path)
        assert.ok((await stat(path)).size > 0)
        await writeFile(join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-approved-one.json'), JSON.stringify(lesson, null, 2) + '\n')
        await page.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-03-approved-one.png') })
      }
      await page.locator('#controlled-button').click()
      await expect(page.locator('#counts')).toContainText('Controlled Test Case')
      await expect(page.locator('#export')).toBeDisabled()
      const wrong = page.locator('[data-key="design/examples/1"]')
      await expect(wrong).toHaveClass(/failed/)
      await expect(wrong.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
      await expect(wrong.getByText('x = 4', { exact: true })).toBeVisible()
      if (process.env.VERILESSON_EVIDENCE_DIR) {
        await wrong.screenshot({ path: join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-02-controlled.png') })
        await writeFile(join(process.env.VERILESSON_EVIDENCE_DIR, 'judge-browser.json'), JSON.stringify({ executedAt: new Date().toISOString(), environment: 'Sandbox Chromium / local createReviewServer, NOT a public host or judge phone', delayedApiShellVisible: true, shellVisibleMs, sampleAutoLoaded: true, observedLoadedMs: loadedMs, reviewExportClickCount: 2, eligibleAfterApproval: approvedCount, controlledWholeExportDisabled: true, approvalProvenance: 'Automated browser, NOT human teacher approval', pageErrors: errors, externalRequests: external }, null, 2) + '\n')
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
  } finally {
    releaseSample()
    await browser.close()
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    await rm(directory, { recursive: true, force: true })
  }
})
