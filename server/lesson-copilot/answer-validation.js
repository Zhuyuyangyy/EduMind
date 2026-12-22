import { checkEquation, parseNumber, solveLinearEquation } from './checks.js'
import { curriculumEvidence } from './curriculum/index.js'

const normalize = value => String(value ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/')
const questionOf = item => item.question ?? item.problem
const equationText = text => normalize(text).replace(/(\d|\))([a-z])/g, '$1*$2').replace(/([a-z\d)])\(/g, '$1*(')
const numericAnswer = value => {
  const text = normalize(value).replace(/(?:元|人|本|天|小时|千米|辆客车)[。.]?$/, '')
  return parseNumber(text)
}

function displayedSolution(solution, variable) {
  const number = '-?\\d+(?:\\.\\d+)?(?:/-?\\d+(?:\\.\\d+)?)?'
  const matches = [...normalize(solution).matchAll(new RegExp(`(?:^|[^a-z])${variable}=(${number})(?=$|[^\\d./a-z+*\\-])`, 'g'))]
  return matches.length ? parseNumber(matches.at(-1)[1]) : Number.NaN
}

/** Only a known, hand-checked question or a directly stated equation is verifiable. */
function checkDisplayedAnswer(item, trustedItems = []) {
  if (!item || typeof item !== 'object') return { status: 'rejected', reason: 'missing answer item' }
  const trusted = trustedItems.find(reference => normalize(questionOf(reference)) === normalize(questionOf(item)))
  if (trusted) {
    const field = trusted.answer !== undefined ? 'answer' : 'solution'
    if (normalize(item[field]) !== normalize(trusted[field])) return { status: 'rejected', reason: `displayed ${field} differs from the hand-checked answer` }
    if (field === 'solution' && item.answer !== undefined && numericAnswer(item.answer) !== parseNumber(trusted.check?.solution)) {
      return { status: 'rejected', reason: 'displayed answer differs from the hand-checked solution' }
    }
    // Explanations are exported too; do not accept an altered, unverified worked solution.
    if (item.solution !== undefined && trusted.solution !== undefined && normalize(item.solution) !== normalize(trusted.solution)) {
      return { status: 'rejected', reason: 'worked solution differs from the hand-checked solution' }
    }
    if (item.explanation !== undefined && normalize(item.explanation) !== normalize(trusted.explanation)) {
      return { status: 'rejected', reason: 'explanation differs from the hand-checked explanation' }
    }
    if (trusted.check) {
      const checked = checkEquation(trusted.check)
      if (!checked.ok) return { status: 'rejected', reason: checked.reason }
      if (item.check && (equationText(item.check.equation) !== equationText(trusted.check.equation) || parseNumber(item.check.solution) !== parseNumber(trusted.check.solution))) {
        return { status: 'rejected', reason: 'check metadata differs from the hand-checked equation' }
      }
    }
    return { status: 'passed', method: 'hand-checked-template' }
  }

  if (item.type && !['number', 'equation'].includes(item.type)) {
    return { status: 'unsupported', reason: `no deterministic rule for ${item.type} question` }
  }
  const question = String(questionOf(item) ?? '').trim()
  const stated = question.match(/^(?:解方程\s*[:：]?|解\s*[:：]?|solve(?:\s+the\s+equation)?\s*[:：]?)\s*(.+)$/i)?.[1]
  const equation = stated?.replace(/[,，；;。]?\s*[a-z]\s*=\s*[?？]\s*[。.]?$/, '').replace(/[。.]$/, '').trim()
  if (!equation || equation.split('=').length !== 2) return { status: 'unsupported', reason: 'question is not a directly stated equation or a hand-checked template' }
  const normalizedEquation = equationText(equation)
  const variables = [...new Set(normalizedEquation.match(/[a-z]/g) || [])]
  if (variables.length !== 1) return { status: 'unsupported', reason: 'only single-variable arithmetic equations are supported' }
  const variable = variables[0]
  const solved = solveLinearEquation(normalizedEquation, variable)
  if (!solved.ok) return { status: 'unsupported', reason: solved.reason }
  const answerVariable = normalize(item.answer).match(/^([a-z])=/)?.[1]
  if (answerVariable && answerVariable !== variable) return { status: 'rejected', reason: 'displayed answer uses the wrong variable' }
  if (item.solution !== undefined && !new RegExp(`^${variable}=-?\\d+(?:\\.\\d+)?(?:/-?\\d+(?:\\.\\d+)?)?[。.]?$`).test(normalize(item.solution))) {
    return { status: 'unsupported', reason: 'generated worked solutions require a single numeric assignment or a hand-checked template' }
  }
  const answer = item.answer !== undefined ? numericAnswer(item.answer) : displayedSolution(item.solution, variable)
  if (!Number.isFinite(answer)) return { status: 'rejected', reason: 'displayed answer is not a verifiable number' }
  if (Math.abs(answer - solved.solution) > 1e-9) return { status: 'rejected', reason: 'displayed answer does not equal the unique equation solution' }
  const checked = checkEquation({ equation: normalizedEquation, variable, solution: answer })
  if (!checked.ok) return { status: 'rejected', reason: checked.reason }
  if (item.check && (equationText(item.check.equation) !== normalizedEquation || parseNumber(item.check.solution) !== answer || (item.check.variable || 'x') !== variable)) {
    return { status: 'rejected', reason: 'displayed answer/question does not match check metadata' }
  }
  if (item.solution !== undefined && item.answer !== undefined) {
    const worked = displayedSolution(item.solution, variable)
    if (!Number.isFinite(worked) || Math.abs(worked - answer) > 1e-9) return { status: 'rejected', reason: 'worked solution does not confirm the displayed answer' }
  }
  return { status: 'passed', method: 'equation-substitution' }
}

export function checkAnswer(item, trustedItems = []) {
  const checked = checkDisplayedAnswer(item, trustedItems)
  const trusted = trustedItems.find(reference => normalize(questionOf(reference)) === normalize(questionOf(item)))
  const stated = String(questionOf(item) ?? '').match(/^(?:解方程\s*[:：]?|解\s*[:：]?|solve(?:\s+the\s+equation)?\s*[:：]?)\s*(.+)$/i)?.[1]
  const equation = trusted?.check?.equation || stated?.replace(/[,，；;。]?\s*[a-z]\s*=\s*[?？]\s*[。.]?$/, '').replace(/[。.]$/, '').trim()
  const variable = trusted?.check?.variable || [...new Set(equationText(equation || '').match(/[a-z]/g) || [])][0] || 'x'
  const solved = equation ? solveLinearEquation(equationText(equation), variable) : { ok: false, reason: 'No deterministic equation rule' }
  const solverResult = { status: solved.ok ? 'solved' : trusted ? 'hand-checked' : 'unverified', equation: equation || null, variable: equation ? variable : null, solution: solved.ok ? solved.solution : null, expectedAnswer: trusted ? (trusted.answer ?? trusted.solution) : solved.ok ? `${variable} = ${solved.solution}` : null, reason: solved.ok ? null : solved.reason }
  return { ...checked, solverResult }
}

export function answerReport(results) {
  const passedCount = results.filter(result => result.status === 'passed').length
  return { valid: passedCount === results.length, checkedCount: results.length, passedCount, blockedCount: results.length - passedCount, results }
}

export function validateAnswerItems(items, itemType, group, trustedItems, packId) {
  const results = items.map((item, index) => {
    const checked = checkAnswer(item, trustedItems)
    item.answerChecked = checked.status === 'passed'
    item.answerValidation = checked
    return { itemType, itemId: item.id || `#${index + 1}`, itemIndex: index, group, generatedAnswer: item.answer ?? item.solution ?? null, workedSolution: item.solution ?? item.explanation ?? null, curriculumEvidence: curriculumEvidence(item, packId), verificationStatus: checked.status === 'passed' ? 'passed' : checked.status === 'rejected' ? 'failed' : 'unverified', ...checked }
  })
  return answerReport(results)
}

/** Rechecks override cached results; previously dropped items remain visible in the report. */
export function mergeAnswerReports(...reports) {
  const results = new Map()
  for (const report of reports) for (const result of report?.results || []) {
    results.set(JSON.stringify([result.itemType, result.group, result.itemId, result.itemIndex, result.origin]), result)
  }
  return answerReport([...results.values()])
}
