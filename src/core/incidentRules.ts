import { stages, type EvidenceTarget, type GameState, type PodDecision } from '../contracts/types'
import type { Incident } from './incidentGenerator'

export const equipment = ['roof_perforation', 'side_perforation', 'gasket_aging'] as const
export const seals = ['seal_damaged', 'seal_mismatch'] as const
export const cargo = ['pallet_shifted', 'water_ingress', 'carton_crushed'] as const
export const anomalies = [...equipment, ...seals, ...cargo, 'shortage'] as const
export type Anomaly = (typeof anomalies)[number] | 'water_wet'
export interface Receipt {
  exceptions: Anomaly[]
  affected?: Partial<Record<Anomaly, string[]>>
  actual?: number
  expected?: number
  seal?: string
}
export function receiptRules(c: Incident) {
  const relevant = (keys: readonly Anomaly[]) => keys.filter((k) => c.anomalies.includes(k))
  return {
    pod: relevant([...seals, ...cargo, 'water_wet', 'shortage']),
    eir: c.eirApplicable ? relevant([...equipment, ...seals]) : undefined,
  }
}
export function evaluateReceipt(s: GameState, d: PodDecision) {
  const c = s.incident!,
    rules = receiptRules(c)
  const matches = (list: Anomaly[], r?: Receipt) =>
    !!r &&
    list.every((k) => r.exceptions.includes(k)) &&
    r.exceptions.every((k) => list.includes(k)) &&
    (!list.includes('seal_mismatch') || r.seal === c.seal)
  const pod = d.record
  // Equipment observations may accompany delivery, but do not imply cargo damage.
  const optional = equipment.filter((k) => c.anomalies.includes(k) && pod?.exceptions.includes(k))
  const podOK =
    matches([...rules.pod, ...optional], pod) &&
    d.type === (pod!.exceptions.length ? 'qualified' : 'clean') &&
    rules.pod.every((k) => {
      if (k === 'shortage')
        return (
          pod!.expected === 12 &&
          pod!.actual === s.pallets.length &&
          s.pallets.every((p) => s.tally.includes(p.id))
        )
      const ids = c.affected[k],
        actual = pod!.affected?.[k] ?? []
      return !ids || (ids.every((id) => actual.includes(id)) && actual.every((id) => ids.includes(id)))
    })
  return { podOK, eirOK: rules.eir === undefined || matches(rules.eir, d.eir) }
}

export function targets(c: Incident): EvidenceTarget[] {
  const result: EvidenceTarget[] = []
  function add(id: string, stage: number, min: number, max: number, weight = 0) {
    result.push({
      id,
      stages: stage === 0 ? [stages[0], stages[1]] : [stages[stage]],
      min,
      max,
      weight,
      angle: 38,
      category: stage === 0 ? 'exterior' : 'interior',
    })
  }
  add('exterior', 0, 2, 15, 10)
  add('seal', 0, 0.1, 1.35, 15)
  if (c.anomalies.includes('gasket_aging')) {
    result[0].weight = 5
    add('gasket', 0, 0.1, 1.6, 5)
  }
  add('stowage', 2, 2, 6)
  for (const [k, id] of [
    ['roof_perforation', 'hole'],
    ['side_perforation', 'side'],
    ['water_ingress', 'water'],
    ['water_wet', 'water'],
  ] as const) {
    if (c.anomalies.includes(k)) {
      add(id, 2, 0.1, 2.05)
      add(id + 'Overview', 2, 2.06, 4.8)
    }
  }
  const ids = new Set(Object.values(c.affected).flat())
  for (const id of ids) add(id, 2, 0.1, 1.85)
  if (c.anomalies.includes('shortage')) add('emptyContainer', 4, 2, 14)
  ids.add('P01')
  for (const id of ids) add('tag' + id, 4, 0.1, 3)
  const interior = result.filter((t) => t.category === 'interior')
  interior.forEach((t, i) => (t.weight = Math.floor(30 / interior.length) + Number(i < 30 % interior.length)))
  return result
}
