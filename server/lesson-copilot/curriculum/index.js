// 课标条目库读取工具（只读）。条目原文见 math-2022.json，来源与核对方式记录在每条的 source / verificationMethod 字段。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const STORE_PATH = path.join(here, 'math-2022.json')

let cache = null

export function loadCurriculumStore() {
  if (!cache) cache = JSON.parse(readFileSync(STORE_PATH, 'utf8'))
  return cache
}

export function getClauses() {
  return loadCurriculumStore().clauses
}

export function getClauseIds() {
  return getClauses().map(clause => clause.id)
}

export function getClauseById(id) {
  return getClauses().find(clause => clause.id === id) || null
}

/** 按 tag 或原文关键词查找条目，用于把未映射的条目粗配到课标（只返回已收录条目）。 */
export function findClauses(keyword) {
  if (!keyword) return []
  return getClauses().filter(clause => clause.text.includes(keyword) || (clause.tags || []).some(tag => tag.includes(keyword) || keyword.includes(tag)))
}
