// AI 备课搭档 · 公共校验工具：课标 id 清洗、方程答案核算、作答解析。
import { getClauseById, getClauseIds } from './curriculum/index.js'

export const clone = value => JSON.parse(JSON.stringify(value))
export const isNonEmptyString = value => typeof value === 'string' && value.trim().length > 0

/** 课标 id 清洗：只保留课标库已收录的 id；为空则 unverified = true。返回被丢弃的 id。 */
export function sanitizeCurriculumIds(item, knownIds = new Set(getClauseIds())) {
  const raw = Array.isArray(item.curriculumIds) ? item.curriculumIds : []
  const kept = [...new Set(raw.filter(id => typeof id === 'string' && knownIds.has(id)))]
  const dropped = raw.filter(id => !kept.includes(id))
  item.curriculumIds = kept
  if (dropped.length) item.unverifiedCurriculumIds = [...new Set([...(item.unverifiedCurriculumIds || []), ...dropped])]
  if (kept.length === 0 || item.unverifiedCurriculumIds?.length) item.unverified = true
  else delete item.unverified
  return dropped
}

/** 条目“有课标 id 或 unverified 标记”。 */
export function isMappedOrFlagged(item) {
  return Array.isArray(item?.curriculumIds) && (item.curriculumIds.length > 0 || item.unverified === true)
}

// 方程只允许数字、一个未知数字母、四则运算与括号，避免对 LLM 输出执行任意代码。
const SAFE_EXPR = /^[0-9a-z+\-*/().\s]+$/

/**
 * 核算 check = { equation: '3*x + 2 = 20', solution: 6, variable?: 'x' }。
 * @returns {{ ok: boolean, reason?: string, left?: number, right?: number }}
 */
export function checkEquation(check) {
  if (!check || typeof check !== 'object') return { ok: false, reason: 'missing check' }
  const variable = check.variable || 'x'
  if (!/^[a-z]$/.test(variable)) return { ok: false, reason: `bad variable ${variable}` }
  const equation = typeof check.equation === 'string' ? check.equation : ''
  const sides = equation.split('=')
  if (sides.length !== 2) return { ok: false, reason: 'equation must contain exactly one "="' }
  const letters = new Set(equation.match(/[a-z]/g) || [])
  if ([...letters].some(letter => letter !== variable)) return { ok: false, reason: 'equation contains other letters' }
  if (!sides.every(side => SAFE_EXPR.test(side) && side.trim())) return { ok: false, reason: 'unsafe or empty expression' }
  const solution = typeof check.solution === 'string' ? parseNumber(check.solution) : check.solution
  if (typeof solution !== 'number' || !Number.isFinite(solution)) return { ok: false, reason: 'solution is not a number' }
  try {
    const evaluate = expr => Function(variable, `"use strict"; return (${expr})`)(solution)
    const left = evaluate(sides[0])
    const right = evaluate(sides[1])
    const ok = Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-9
    return ok ? { ok, left, right } : { ok, left, right, reason: `${equation} fails for ${variable}=${solution}` }
  } catch (error) {
    return { ok: false, reason: `evaluation error: ${error.message}` }
  }
}

/** Solve only linear arithmetic expressions; nonlinear or ambiguous equations fail closed. */
export function solveLinearEquation(equation, variable = 'x') {
  const parse = text => {
    const tokens = text.match(/\d+(?:\.\d+)?|[a-z]|[()+\-*/]/g) || []
    if (tokens.join('') !== text.replace(/\s/g, '')) throw new Error('unsupported expression')
    let position = 0
    const factor = () => {
      const token = tokens[position++]
      if (token === '+' || token === '-') {
        const value = factor()
        return token === '-' ? value.map(number => -number) : value
      }
      if (token === '(') {
        const value = expression()
        if (tokens[position++] !== ')') throw new Error('unclosed parentheses')
        return value
      }
      if (token === variable) return [1, 0]
      if (!/^\d+(?:\.\d+)?$/.test(token || '')) throw new Error('invalid token')
      return [0, Number(token)]
    }
    const term = () => {
      let left = factor()
      while (tokens[position] === '*' || tokens[position] === '/') {
        const operator = tokens[position++]
        const right = factor()
        if (operator === '*') {
          if (left[0] !== 0 && right[0] !== 0) throw new Error('nonlinear multiplication')
          left = [left[0] * right[1] + right[0] * left[1], left[1] * right[1]]
        } else {
          if (right[0] !== 0 || right[1] === 0) throw new Error('variable or zero denominator')
          left = left.map(number => number / right[1])
        }
      }
      return left
    }
    const expression = () => {
      let left = term()
      while (tokens[position] === '+' || tokens[position] === '-') {
        const sign = tokens[position++] === '+' ? 1 : -1
        const right = term()
        left = left.map((number, index) => number + sign * right[index])
      }
      return left
    }
    const result = expression()
    if (position !== tokens.length || !result.every(Number.isFinite)) throw new Error('invalid arithmetic expression')
    return result
  }
  try {
    const sides = equation.split('=')
    if (sides.length !== 2) throw new Error('equation requires exactly one equals sign')
    const left = parse(sides[0]), right = parse(sides[1])
    const coefficient = left[0] - right[0]
    if (coefficient === 0) throw new Error('equation has no unique solution')
    const solution = (right[1] - left[1]) / coefficient
    if (!Number.isFinite(solution)) throw new Error('solution is not finite')
    return { ok: true, solution }
  } catch (error) { return { ok: false, reason: error.message } }
}

/** 解析数值作答：支持 "4"、"x=4"、"x = -1"、"28/3"、"1.5"。无法解析返回 NaN。 */
export function parseNumber(value) {
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return Number.NaN
  const text = value.replace(/\s+/g, '').replace(/^[a-z]=/i, '').replace(/−/g, '-')
  const fraction = text.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/)
  if (fraction) return Number(fraction[1]) / Number(fraction[2])
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : Number.NaN
}

/** 课标原文摘录（截断），找不到条目返回 null。 */
export function clauseExcerpt(id, maxLength = 40) {
  const clause = getClauseById(id)
  if (!clause) return null
  return clause.text.length > maxLength ? `${clause.text.slice(0, maxLength)}…` : clause.text
}
