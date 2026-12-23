import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getClauses, loadCurriculumStore, curriculumEvidence } from './curriculum/index.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { sanitizeCurriculumIds } from './checks.js'

test('curriculum store: every clause has stable id, text, source and verified flag', () => {
  const store = loadCurriculumStore()
  assert.match(store.standard.url, /^https?:\/\//)
  const clauses = getClauses()
  assert.ok(clauses.length >= 3)
  const ids = new Set()
  for (const clause of clauses) {
    assert.match(clause.id, /^M22-\d-[A-Z0-9-]+$/, `bad id ${clause.id}`)
    assert.ok(!ids.has(clause.id), `duplicate id ${clause.id}`)
    ids.add(clause.id)
    assert.ok(typeof clause.text === 'string' && clause.text.length > 0)
    assert.ok(clause.source && clause.source.document && clause.source.section && clause.source.url, `${clause.id} missing source`)
    assert.equal(typeof clause.verified, 'boolean')
    if (clause.verified) assert.ok(clause.verificationMethod, `${clause.id} verified without method`)
  }
})

test('curriculum store covers the 一元一次方程 content requirements', () => {
  const texts = getClauses().map(clause => clause.text).join('\n')
  assert.ok(texts.includes('能解一元一次方程'))
  assert.ok(texts.includes('掌握等式的基本性质'))
  assert.ok(texts.includes('检验方程解的合理性'))
})

test('T6: embedded CCSS file is byte-exact and every supplied field survives pack loading', () => {
  const raw = readFileSync(new URL('./curriculum/ccss-g7-g8-algebra.json', import.meta.url))
  assert.equal(createHash('sha256').update(raw).digest('hex'), 'cfafa962088a3774207a5be6bfa7c869286a126d2dcab87233d146f685c30f5a')
  const supplied = JSON.parse(raw)
  assert.equal(supplied.standards.length, 17)
  for (const standard of supplied.standards) {
    const clause = getClauses('us-common-core').find(clause => clause.id === standard.id)
    for (const [key, value] of Object.entries(standard)) assert.deepEqual(clause[key], value)
  }
})

test('T6: mixed whitelist/outside IDs remain Unverified after repeated sanitization', () => {
  const item = { curriculumIds: ['8.EE.C.7', '8.EE.C.99'] }
  const known = new Set(getClauses('us-common-core').map(clause => clause.id))
  sanitizeCurriculumIds(item, known)
  sanitizeCurriculumIds(item, known)
  assert.deepEqual(item.curriculumIds, ['8.EE.C.7'])
  assert.deepEqual(item.unverifiedCurriculumIds, ['8.EE.C.99'])
  assert.equal(curriculumEvidence(item, 'us-common-core').label, 'Unverified')
})
