import type {
  CartonId, CartonRecord, ContainerDamageRecord, EirNotation, EvidenceRecord,
  IncidentLink, PalletId, PhotoId, V04EventLog,
} from '../contracts/v04EventLog'
import { acknowledged, belongsToTruck, eirMatch, type ManagedEirDocument } from '../core/eirManager'
import type { Incident } from '../core/incidentGenerator'
import { equipment, seals, type Anomaly, type Receipt } from '../core/incidentRules'

const maxima = {
  exterior_seal: 15, original_photos: 25, causal_link: 10, tally: 10,
  carton_handling: 15, pod: 10, eir: 10, reporting: 5,
} as const
export type V04ScoreCategory = keyof typeof maxima
export type V04ScoreBreakdown = Record<V04ScoreCategory, number>
type Card = { id: string; 'zh-TW': string; en: string }
export interface V04SettlementReport {
  scoringVersion: 'v0.4'
  score: number
  breakdown: V04ScoreBreakdown
  debriefCards: Card[]
}

interface Capture {
  distanceM?: number
  labelReadable?: boolean
  indicatorCloseUp?: boolean
}
interface Handling {
  /** Earliest irreversible movement, even if returned to the original slot. */
  firstMoveSequence?: number
  carriedSafely?: boolean
  handCarried?: boolean
  fullyInsideHold?: boolean
  aisleIntrusion?: boolean
  dropped?: boolean
  mixedIntoAccepted?: boolean
  markedAbnormal?: boolean
}

export interface V04ScoringInput {
  log: V04EventLog
  incident: Incident
  exteriorInspectedBeforeOpening: boolean
  sealChecked: boolean
  talliedPalletIds: readonly PalletId[]
  pod?: { type: 'clean' | 'qualified'; record: Receipt }
  /** Camera measurements and handling history are outside the base event contract. */
  captures?: Partial<Record<PhotoId, Capture>>
  handling?: Partial<Record<CartonId, Handling>>
  prematureCausationClaim?: boolean
  notificationsSent?: boolean
  supervisorNotified?: boolean
  followUpCompleted?: boolean
}

const abnormal = (c: CartonRecord) => c.appearance !== 'normal' || c.indicator.state === 'triggered'
const same = (a: readonly string[], b: readonly string[]) =>
  a.every(id => b.includes(id)) && b.every(id => a.includes(id))
const average = <T>(items: T[], points: (item: T) => number, maximum: number) =>
  items.length ? items.reduce((sum, item) => sum + points(item), 0) / items.length : maximum

function podCorrect({ incident, log, pod }: V04ScoringInput) {
  if (!pod) return false
  const { record } = pod
  const expected: Anomaly[] = seals.filter(k => incident.anomalies.includes(k))
  if (expected.includes('seal_mismatch') && record.seal !== incident.seal) return false
  if (incident.count !== incident.manifest.pallets) {
    expected.push('shortage')
    if (record.actual !== incident.count || record.expected !== incident.manifest.pallets) return false
  }
  const groups = new Map<Anomaly, Set<PalletId>>()
  for (const c of log.cartons.filter(abnormal)) {
    const kind = c.appearance === 'wet' ? (incident.anomalies.includes('water_wet') ? 'water_wet' : 'water_ingress')
      : c.appearance === 'crushed' || c.appearance === 'torn' ? 'carton_crushed' : 'pallet_shifted'
    const ids = groups.get(kind) ?? new Set<PalletId>()
    ids.add(c.origin.palletId)
    groups.set(kind, ids)
  }
  for (const [kind, ids] of groups) {
    expected.push(kind)
    if (!same([...ids], record.affected?.[kind] ?? [])) return false
  }
  // As in v0.3, true equipment observations may accompany delivery but are not required.
  const required = record.exceptions.filter(k => expected.includes(k) ||
    !(equipment.some(e => e === k) && incident.anomalies.includes(k)))
  return same(expected, required) && pod.type === (record.exceptions.length ? 'qualified' : 'clean')
}

function originalPhotos(c: CartonRecord, photos: EvidenceRecord[], input: V04ScoringInput) {
  const move = input.handling?.[c.cartonId]?.firstMoveSequence
  const occluded = 'labelOccludedAtOrigin' in c && c.labelOccludedAtOrigin === true
  const shots = photos.filter(p => p.cartonIds.includes(c.cartonId)).map(p => {
    const capture: Capture = input.captures?.[p.photoId] ?? {}
    const distance = capture.distanceM ?? Infinity
    return { p, capture, distance, close: distance >= 0.3 && distance <= 1.2,
      original: p.originalState && (move === undefined || p.sequence < move) }
  })
  const wide = shots.some(({ p, distance, original }) => original && distance >= 1.5 && distance <= 4 &&
    (p.kind === 'carton_original_wide' || p.kind === 'original_load_wide'))
  const detail = shots.some(({ p, close, capture }) =>
    p.kind === 'carton_damage_detail' && close && !capture.indicatorCloseUp)
  const label = shots.some(({ p, capture, original }) => p.kind === 'carton_label_close' && capture.labelReadable &&
    (occluded ? wide && move !== undefined && p.sequence > move && !p.originalState : original))
  const applicable = c.indicator.kind !== 'none' && c.indicator.state !== 'not_applicable'
  const indicator = shots.some(({ close, capture, p }) => close && capture.indicatorCloseUp && p.kind === 'carton_damage_detail')
  const earned = 10 * Number(wide) + 6 * Number(detail) + 6 * Number(label) + 3 * Number(applicable && indicator)
  return {
    points: 25 * earned / (applicable ? 25 : 22),
    movedBeforeWide: !wide && (move !== undefined || c.current.state !== 'on_pallet' || shots.some(s => !s.p.originalState)),
  }
}

function causalPoints(link: IncidentLink, input: V04ScoringInput, photos: EvidenceRecord[]) {
  const { log } = input
  // Exterior-only observations use a null FK under the contract's 'none' rule.
  const damageId = link.containerDamageId ?? log.containerDamages.find(d =>
    link.evidenceTargetIds.includes(d.containerDamageId))?.containerDamageId ?? null
  const assessment = log.playerAssessments.filter(a => a.incidentId === link.incidentId ||
    (!a.incidentId && a.containerDamageId === damageId && same(a.cartonIds, link.affectedCartonIds)))
    .sort((a, b) => b.sequence - a.sequence)[0]
  if (!assessment) return 0
  const location = assessment.containerDamageId === damageId && same(assessment.palletIds, link.affectedPalletIds) &&
    same(assessment.cartonIds, link.affectedCartonIds)
  const causal = link.relationshipType === 'impact' || link.relationshipType === 'water_ingress'
  const cautious = assessment.judgement === 'insufficient_evidence'
  const relation = causal ? assessment.judgement === 'possibly_related' || (cautious && link.confidence === 'insufficient')
    : assessment.judgement === 'no_clear_relation' || cautious
  const cited = photos.filter(p => assessment.citedPhotoIds.includes(p.photoId) && p.sequence <= assessment.sequence)
  const evidence = !!cited.length &&
    (!damageId || cited.some(p => p.containerDamageIds.includes(damageId))) &&
    link.affectedCartonIds.every(id => cited.some(p => p.cartonIds.includes(id)))
  const uncertainty = !input.prematureCausationClaim && (cautious || (relation && evidence))
  return 4 * Number(location) + 3 * Number(relation) + 2 * Number(evidence) + Number(uncertainty)
}

function eirPoints(doc: ManagedEirDocument, damages: ContainerDamageRecord[], photos: EvidenceRecord[]) {
  const valid = new Set(photos.map(p => p.photoId))
  const used = new Set<string>()
  // An undamaged container has nothing to note, so releasing it is not an omission.
  let missing = doc.releasedWithoutNotation && damages.length > 0
  function points(d: ContainerDamageRecord, n: EirNotation) {
    const match = eirMatch(n, d)
    const photo = d.inspection === 'not_inspected_safely' || photos.some(p =>
      n.photoIds.includes(p.photoId) && p.containerDamageIds.includes(d.containerDamageId) &&
      (p.kind === 'container_damage_detail' || p.kind === 'container_exterior_wide'))
    const confirmed = acknowledged(doc, n, valid)
    // Timely recording is scored separately from driver confirmation.
    const timely = n.recordedBeforeRelease && !doc.releasedWithoutNotation
    return Number(match.location) * 3 + Number(match.type) * 2 + Number(photo) * 2 +
      Number(confirmed) * 2 + Number(timely)
  }
  const score = average(damages, d => {
    const note = doc.notations.filter(n => !used.has(n.eirNotationId) && n.observation.trim() &&
      (n.containerDamageId === d.containerDamageId || (!n.containerDamageId && eirMatch(n, d).location)))
      .sort((a, b) => points(d, b) - points(d, a))[0]
    if (doc.releasedAt && !note?.recordedBeforeRelease) missing = true
    if (!note) return 0
    used.add(note.eirNotationId)
    return points(d, note)
  }, maxima.eir)
  return { score, missing }
}

export function scoreV04Truck(input: V04ScoringInput): V04SettlementReport {
  const { log, incident } = input
  const doc: ManagedEirDocument = log.eir
  const photos = log.evidence.filter(p => belongsToTruck(doc, p) && p.seed === log.seed && p.generatorVersion === log.generatorVersion)
  const damaged = log.cartons.filter(abnormal)
  const originals = damaged.map(c => originalPhotos(c, photos, input))
  const mixed = damaged.some(c => input.handling?.[c.cartonId]?.mixedIntoAccepted)
  // A missed carton and an accepted-zone mix are mutually exclusive settlement failures.
  const handling = average(damaged, c => {
    const h = input.handling?.[c.cartonId]
    if (!h || h.mixedIntoAccepted || !h.fullyInsideHold || h.aisleIntrusion) return 0
    const safe = h.carriedSafely && !(h.handCarried && !c.handCarryAllowed)
    return 10 + (safe && !h.dropped ? 5 : 0)
  }, maxima.carton_handling)
  const falseMarks = log.cartons.filter(c => !abnormal(c) && (c.playerMark || input.handling?.[c.cartonId]?.markedAbnormal)).length
  const expected = Array.from({ length: incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0'))
  const tally = new Set(input.talliedPalletIds)
  const correct = expected.filter(id => tally.has(id)).length
  const errors = input.talliedPalletIds.length - correct
  const eir = eirPoints(doc, log.containerDamages, photos)
  const refusal = doc.notations.some(n => n.driverConfirmation === 'refused' || n.driverConfirmation === 'unavailable')
  const alert = refusal || log.containerDamages.some(d => d.safetyPause)
  const reportable = alert || incident.anomalies.length > 0 || damaged.length > 0 || log.containerDamages.length > 0
  const checks = reportable ? [input.notificationsSent, input.followUpCompleted] : []
  if (alert) checks.push(input.supervisorNotified || doc.supervisorNotified)
  const breakdown: V04ScoreBreakdown = {
    exterior_seal: 10 * Number(input.exteriorInspectedBeforeOpening) + 5 * Number(input.sealChecked),
    original_photos: average(originals, o => o.points, maxima.original_photos),
    causal_link: average(log.incidentLinks, l => causalPoints(l, input, photos), maxima.causal_link),
    tally: 10 * Math.max(0, correct - errors) / expected.length,
    carton_handling: Math.max(0, handling - 3 * falseMarks),
    pod: podCorrect(input) ? maxima.pod : 0,
    eir: eir.score,
    reporting: average(checks, done => done ? 5 : 0, maxima.reporting),
  }
  const categories = Object.keys(maxima) as V04ScoreCategory[]
  for (const k of categories) breakdown[k] = Math.round(breakdown[k] * 100) / 100
  const score = Math.round(categories.reduce((sum, k) => sum + breakdown[k], 0) * 100) / 100

  const debriefCards: Card[] = []
  const add = (id: string, zh: string, en: string) => debriefCards.push({ id, 'zh-TW': zh, en })
  if (eir.missing) add('release_without_eir',
    '空櫃放行前未在交接單註記櫃損，可能增加日後求償或代位追償的舉證難度。肇因與責任尚待確認。',
    'Releasing the empty container without an EIR notation may make recovery or subrogation harder to support. Cause and liability remain unconfirmed.')
  const hasWaterDamage = log.containerDamages.some(d =>
    d.kind === 'roof_puncture' || d.kind === 'side_panel_rust_through' || d.kind === 'door_seal_damage')
  const hasUnrelatedWet = log.incidentLinks.some(l =>
    (l.relationshipType === 'none' || l.relationshipType === 'unrelated_coincident') &&
    l.affectedCartonIds.some(id => log.cartons.find(c => c.cartonId === id)?.appearance === 'wet'))
  if (hasWaterDamage && hasUnrelatedWet) {
    add('coincidental_water_unrelated',
      '本車同時存在櫃體滲漏異常與受潮外箱，但水漬分布位置與破洞或縫隙並不吻合，受潮貨物另有其他來源，因此判為無明確關聯。請以現場位置與水痕跡證為準，避免僅憑同時出現即推斷因果。',
      'This truck had both a container leak anomaly and wet cargo, but the water stain position does not match the hole or seam, indicating another moisture source and no clear causal relation. Rely on observed location and stain evidence rather than coincidence.')
  } else if (log.containerDamages.length > 0 && log.incidentLinks.some(l => l.affectedCartonIds.length > 0 &&
      (l.relationshipType === 'none' || l.relationshipType === 'unrelated_coincident'))) {
    add('independent_cargo_damage',
      '本車有部分貨損獨立於貨櫃異常發生，並非這次記錄的貨櫃異常所造成。即使貨損位置接近貨櫃異常，也不能只憑位置認定兩者有關；證據不足時，請保留不確定性。',
      'Some cargo damage on this truck occurred independently and was not caused by the recorded container damage. Proximity alone does not establish a relation; retain uncertainty when evidence is insufficient.')
  }
  add('spatial_disclaimer', '位置吻合不等於證明肇因或責任。', 'Spatial correspondence does not establish causation or liability.')
  if (!input.exteriorInspectedBeforeOpening) add('exterior_uninspected',
    '開門前未檢查櫃體外觀。請先確認安全並記錄可見櫃況。', 'The exterior was unchecked before opening. Check safety and record visible conditions first.')
  if (originals.some(o => o.movedBeforeWide)) add('moved_before_wide',
    '移動前未拍攝原位全景。放回原處無法補拍原始狀態。', 'The carton moved before the wide shot. Returning it cannot restore original evidence.')
  if (mixed) add('mixed_into_accepted',
    '異常貨箱混入驗收區。請隔離至待查區並保持通道暢通。', 'Abnormal cargo entered the accepted area. Isolate it fully in HOLD and keep aisles clear.')
  if (input.prematureCausationClaim) add('premature_causation',
    '肇因尚待確認。請記錄觀察結果及佐證，避免過早判定責任。', 'Cause remains unconfirmed. Document observations and evidence before drawing conclusions about liability.')
  return { scoringVersion: 'v0.4', score, breakdown, debriefCards }
}
