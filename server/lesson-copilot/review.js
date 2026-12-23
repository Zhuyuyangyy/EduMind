import { createHash } from 'node:crypto'
import { curriculumEvidence } from './curriculum/index.js'

export function lessonItems(sources) {
  const refs = []
  const add = (items, source, collection, itemType, group, prefix) => (items || []).forEach((item, index) => refs.push({ key: `${source}/${collection}/${index}`, item, input: sources[source]?.input || sources.input || {}, itemType, group, itemIndex: index, itemId: item.id || `${prefix}${index + 1}` }))
  for (const [collection, type, prefix] of [['objectives', 'objective', 'O'], ['keyPoints', 'keyPoint', 'K'], ['difficulties', 'difficulty', 'D'], ['activities', 'activity', 'A'], ['examples', 'example', 'E']]) add(sources.design?.[collection], 'design', collection, type, collection, prefix)
  sources.homework?.tiers?.forEach((tier, i) => add(tier.problems, 'homework', `tiers/${i}/problems`, 'homework', tier.tier, 'HW-'))
  sources.diagnostics?.phases?.forEach((phase, i) => add(phase.items, 'diagnostics', `phases/${i}/items`, 'diagnostic', phase.phase, 'DX-'))
  return refs
}
const content = value => {
  if (Array.isArray(value)) return value.map(content)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().filter(key => !['review', 'answerChecked', 'answerValidation'].includes(key)).map(key => [key, content(value[key])]))
}
export const itemFingerprint = (item, input = {}) => createHash('sha256').update(JSON.stringify({ item: content(item), input: content(input) })).digest('hex')
export const isApproved = (item, input) => item.review?.status === 'approved' && item.review.fingerprint === itemFingerprint(item, input)

export function verificationReport(sources, answerReport) {
  const results = lessonItems(sources).map(ref => {
    const checked = answerReport.results.find(result => !result.origin && result.itemType === ref.itemType && result.group === ref.group && result.itemIndex === ref.itemIndex)
    const answerBearing = ['example', 'homework', 'diagnostic'].includes(ref.itemType)
    const status = checked ? checked.verificationStatus || (checked.status === 'passed' ? 'passed' : checked.status === 'rejected' ? 'failed' : 'unverified') : answerBearing ? 'unverified' : 'passed'
    const reviewStatus = isApproved(ref.item, ref.input) ? 'approved' : ref.item.review?.status === 'rejected' ? 'rejected' : 'pending'
    const controlledTestCase = !!sources.design?.controlledTestCase
    const eligible = !controlledTestCase && reviewStatus === 'approved' && status === 'passed'
    return {
      controlledTestCase,
      key: ref.key, itemType: ref.itemType, itemId: ref.itemId, itemIndex: ref.itemIndex, group: ref.group,
      text: ref.item.problem ?? ref.item.question ?? ref.item.text ?? `${ref.item.title}: ${ref.item.description}`,
      generatedAnswer: checked?.generatedAnswer ?? ref.item.answer ?? ref.item.solution ?? null,
      workedSolution: ref.item.solution ?? ref.item.explanation ?? null,
      solverResult: checked?.solverResult || { status: 'not-applicable', solution: null, expectedAnswer: null },
      status, reason: checked?.reason || (answerBearing ? checked?.method : 'Content-only item; mathematical solver not applicable. Teacher review required.'),
      curriculumEvidence: curriculumEvidence(ref.item, ref.input.curriculumPack),
      reviewStatus, fingerprint: itemFingerprint(ref.item, ref.input), eligible,
      exportBlockReason: controlledTestCase ? 'Controlled Test Case — not exportable' : eligible ? null : status !== 'passed' ? `Verification ${status}` : `Teacher review ${reviewStatus}`,
    }
  })
  for (const checked of answerReport.results.filter(result => result.origin)) results.push({ ...checked, key: null, status: checked.verificationStatus || (checked.status === 'rejected' ? 'failed' : 'unverified'), reviewStatus: 'discarded', eligible: false, exportBlockReason: 'Discarded model item' })
  return { schemaVersion: 'verification-report/v1', checkedCount: results.length, passedCount: results.filter(r => r.status === 'passed').length, blockedCount: results.filter(r => !r.eligible).length, eligibleCount: results.filter(r => r.eligible).length, results }
}

// Only a teacher action, never generation, sets approval. Store/API must supply fresh verification.
export function reviewLessonItem(sources, key, action, report) {
  const ref = lessonItems(sources).find(item => item.key === key)
  if (!ref) throw new Error('Unknown item')
  if (!['approve', 'reject'].includes(action)) throw new Error('Unknown review action')
  const result = report.results.find(item => item.key === key)
  if (action === 'approve' && sources.design?.controlledTestCase) throw new Error('Controlled Test Case cannot be approved or exported')
  if (action === 'approve' && (!result || result.status !== 'passed' || result.fingerprint !== itemFingerprint(ref.item, ref.input))) throw new Error('Verification must pass before approval')
  ref.item.review = { status: action === 'approve' ? 'approved' : 'rejected', fingerprint: itemFingerprint(ref.item, ref.input) }
  return ref.item
}
