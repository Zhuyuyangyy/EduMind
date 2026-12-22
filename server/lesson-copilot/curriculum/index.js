import { readFileSync } from 'node:fs'

const store = JSON.parse(readFileSync(new URL('./math-2022.json', import.meta.url), 'utf8'))
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
freeze(store)

// Curriculum Pack contract: metadata, clauses, source_url, verified; no inferred quotations.
const packs = new Map()
export function registerCurriculumPack(pack) {
  if (!pack || !pack.metadata?.id || !pack.metadata?.title || !Array.isArray(pack.clauses) || typeof pack.verified !== 'boolean') throw new Error('Invalid Curriculum Pack')
  if (packs.has(pack.metadata.id)) throw new Error('Curriculum Pack already registered')
  if (pack.source_url !== null && !/^https?:\/\//.test(pack.source_url || '')) throw new Error('Invalid curriculum source_url')
  if (pack.verified && (!pack.source_url || pack.simulated)) throw new Error('Verified pack requires a non-simulated source')
  const ids = new Set()
  for (const clause of pack.clauses) {
    if (!clause.id || ids.has(clause.id) || typeof clause.text !== 'string' || typeof clause.verified !== 'boolean') throw new Error('Invalid curriculum clause')
    if (clause.verified && (!pack.verified || pack.simulated || clause.simulated || !clause.text.trim() || !/^https?:\/\//.test(clause.source_url || ''))) throw new Error('Verified clause requires a verified, non-simulated source')
    ids.add(clause.id)
  }
  packs.set(pack.metadata.id, freeze(structuredClone(pack)))
}
registerCurriculumPack({
  metadata: { id: 'cn-math-2022', title: store.standard.title, displayTitle: 'China Mathematics Curriculum (2022)', grades: '7–9', version: '2022' },
  source_url: store.standard.url, verified: true, simulated: false,
  clauses: store.clauses.map(clause => ({ ...clause, source_url: clause.source.url })),
})
registerCurriculumPack({
  metadata: { id: 'us-common-core', title: 'US Common Core Mathematics', displayTitle: 'US Common Core Mathematics', grades: '7–8', version: 'Planned', status: 'Planned / pending source verification' },
  source_url: null, verified: false, simulated: true,
  clauses: [{ id: 'CCSS-PLANNED', text: '', verified: false, source_url: null, simulated: true, status: 'Planned / pending source verification', kind: 'placeholder', source: { section: 'Planned / pending source verification' }, tags: [] }],
})

export const loadCurriculumStore = () => store
export function getCurriculumPack(id = 'cn-math-2022') {
  const pack = packs.get(id)
  if (!pack) throw new Error(`Unknown Curriculum Pack: ${id}`)
  return pack
}
export const listCurriculumPacks = () => [...packs.values()]
export const getClauses = (packId) => getCurriculumPack(packId).clauses
export const getClauseIds = (packId) => getClauses(packId).map(clause => clause.id)
export const getClauseById = (id, packId) => getClauses(packId).find(clause => clause.id === id) || null
export function findClauses(keyword, packId) {
  if (!keyword) return []
  return getClauses(packId).filter(clause => clause.text.includes(keyword) || (clause.tags || []).some(tag => tag.includes(keyword) || keyword.includes(tag)))
}

export function curriculumEvidence(item, packId) {
  const pack = getCurriculumPack(packId)
  const ids = Array.isArray(item.curriculumIds) ? item.curriculumIds : []
  const clauses = ids.map(id => getClauseById(id, packId))
  const verified = !item.unverified && ids.length > 0 && clauses.every(clause => clause?.verified && clause.source_url) && pack.verified && !pack.simulated
  return { status: verified ? 'verified' : 'unverified', label: verified ? 'Verified' : 'Unverified', packId: pack.metadata.id, source_url: pack.source_url, simulated: !!pack.simulated, clauses: clauses.filter(Boolean).map(clause => ({ id: clause.id, text: clause.verified && !pack.simulated ? clause.text : '', source_url: clause.source_url, verified: clause.verified && !pack.simulated, status: clause.status || null })) }
}
