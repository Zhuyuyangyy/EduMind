import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { buildOfflineLessonDesign, validateDesignAnswers, normalizeInput } from './lesson-design.js'
import { buildOfflineHomework, validateHomeworkAnswers } from './homework.js'
import { generateDiagnostics, validateDiagnosticAnswers } from './diagnostics.js'
import { mergeAnswerReports } from './answer-validation.js'
import { lessonItems, reviewLessonItem, verificationReport } from './review.js'
import { getClauses } from './curriculum/index.js'
import { sanitizeCurriculumIds } from './checks.js'
import { offlineMode } from './generation.js'

export function checkLessonSources(sources) {
  const reports = [sources.design ? validateDesignAnswers(sources.design) : null, sources.homework ? validateHomeworkAnswers(sources.homework) : null, sources.diagnostics ? validateDiagnosticAnswers(sources.diagnostics) : null]
  const discarded = ['design', 'homework', 'diagnostics'].flatMap(key => sources[key]?.validationReport?.results?.filter(r => r.origin) || [])
  return mergeAnswerReports({ results: discarded }, ...reports)
}
export class ReviewError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
export class TeacherReviewStore {
  constructor(directory, { createSources } = {}) {
    this.directory = directory
    this.createSources = createSources || (input => ({ design: buildOfflineLessonDesign(input), homework: buildOfflineHomework(input), diagnostics: generateDiagnostics(input) }))
    mkdirSync(directory, { recursive: true })
  }
  path(id) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new ReviewError('Unknown lesson', 404)
    return join(this.directory, `${id}.json`)
  }
  save(lesson) {
    const path = this.path(lesson.id)
    writeFileSync(`${path}.tmp`, JSON.stringify(lesson), { mode: 0o600 })
    renameSync(`${path}.tmp`, path)
  }
  load(id) {
    try { return JSON.parse(readFileSync(this.path(id), 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') throw new ReviewError('Unknown lesson', 404); throw error }
  }
  snapshot(lesson) {
    const validationReport = checkLessonSources(lesson.sources)
    const report = verificationReport(lesson.sources, validationReport)
    return { ...lesson, validationReport, verificationReport: report, input: lesson.sources.design.input, mode: lesson.sources.design.mode, degradationReason: lesson.sources.design.degradationReason }
  }
  get(id) { return this.snapshot(this.load(id)) }
  async create(rawInput = {}, { controlledTestCase = false, owner, admission } = {}) {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) throw new ReviewError('Input must be an object')
    if (rawInput.language !== undefined && !['en', 'zh'].includes(rawInput.language)) throw new ReviewError('Language must be en or zh')
    let input
    try { input = normalizeInput(rawInput) } catch (error) { throw new ReviewError(error.message) }
    const sources = structuredClone(await this.createSources(input))
    for (const ref of lessonItems(sources)) delete ref.item.review
    if (controlledTestCase) {
      const target = sources.design.examples[1] || sources.design.examples[0]
      const original = structuredClone(target)
      Object.assign(target, { problem: input.language === 'zh' ? '解方程：5*x - 3 = 2*x + 9' : 'Solve: 5*x - 3 = 2*x + 9', solution: 'x = 999' })
      delete target.answer
      delete target.check
      sources.design.controlledTestCase = { label: 'Controlled Test Case', errorOrigin: 'controlled-injection', notNatural: true, targetId: target.id, original, injectedAnswer: 'x = 999' }
    }
    if (admission) for (const source of Object.values(sources)) Object.assign(source, offlineMode(admission.reasonCode), { sampleMode: true })
    const lesson = { id: randomUUID(), version: 1, sources, history: [], ...(owner ? { owner } : {}), ...(admission ? { admission, sampleMode: true } : {}) }
    this.save(lesson)
    return this.snapshot(lesson)
  }
  review(id, { key, action, expectedVersion, fingerprint, changes } = {}) {
    const lesson = this.load(id)
    if (expectedVersion !== lesson.version) throw new ReviewError('Lesson changed; reload before reviewing', 409)
    const before = this.snapshot(lesson).verificationReport
    const result = before.results.find(r => r.key === key)
    const ref = lessonItems(lesson.sources).find(r => r.key === key)
    if (!ref || !result) throw new ReviewError('Unknown item', 404)
    if (fingerprint !== result.fingerprint) throw new ReviewError('Item changed; reload before reviewing', 409)
    if (action === 'edit') {
      const allowed = ['text', 'problem', 'question', 'answer', 'solution', 'explanation', 'title', 'description', 'strategy', 'durationMin', 'curriculumIds']
      if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length || Object.keys(changes).some(k => !allowed.includes(k))) throw new ReviewError('Invalid editable fields')
      for (const [field, value] of Object.entries(changes)) {
        if (field === 'curriculumIds' ? !Array.isArray(value) || !value.every(v => typeof v === 'string') : field === 'durationMin' ? typeof value !== 'number' || !Number.isFinite(value) || value <= 0 : !['string', 'number'].includes(typeof value) || !String(value).trim() || String(value).length > 20000) throw new ReviewError(`Invalid field: ${field}`)
      }
      Object.assign(ref.item, changes)
      delete ref.item.review
      delete ref.item.check // New displayed content, not old solver metadata, is the authority.
      sanitizeCurriculumIds(ref.item, new Set(getClauses(ref.input.curriculumPack).filter(clause => clause.verified).map(clause => clause.id)))
    } else if (action === 'regenerate') {
      if (ref.item.review?.status !== 'rejected') throw new ReviewError('Reject the item before regenerating', 409)
      let replacement
      if (['example', 'homework', 'diagnostic'].includes(ref.itemType)) {
        const n = lesson.version + 1
        const equation = `${n}*x + ${n} = ${n * (n + 1)}`
        replacement = { id: ref.item.id, [ref.itemType === 'diagnostic' ? 'question' : 'problem']: `${ref.input.language === 'zh' ? '解方程：' : 'Solve: '}${equation}`, curriculumIds: [...(ref.item.curriculumIds || [])], unverified: ref.item.unverified === true }
        if (ref.itemType === 'example') replacement.solution = `x = ${n}`
        else replacement.answer = ref.itemType === 'diagnostic' ? n : `x = ${n}`
        if (ref.itemType === 'diagnostic') Object.assign(replacement, { type: 'number', phase: ref.item.phase, points: ref.item.points })
      } else {
        const fresh = { design: buildOfflineLessonDesign(ref.input), homework: buildOfflineHomework(ref.input), diagnostics: generateDiagnostics(ref.input) }
        replacement = structuredClone(lessonItems(fresh).find(r => r.key === key)?.item || ref.item)
        delete replacement.review
        replacement.id = ref.item.id
      }
      for (const field of Object.keys(ref.item)) delete ref.item[field]
      Object.assign(ref.item, replacement)
    } else {
      try { reviewLessonItem(lesson.sources, key, action, before) } catch (error) { throw new ReviewError(error.message, 422) }
    }
    const after = this.snapshot(lesson).verificationReport.results.find(r => r.key === key)
    lesson.history.push({ key, action, version: lesson.version, before: result, after })
    lesson.version++
    this.save(lesson)
    return this.snapshot(lesson)
  }
}
