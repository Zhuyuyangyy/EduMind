import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getClauses, loadCurriculumStore } from './curriculum/index.js'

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
