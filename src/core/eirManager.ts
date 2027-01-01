import {
  eirNotationIdFor, reviseEirNotation,
  type ContainerDamageRecord, type DriverConfirmation, type EirDamageLocation, type EirDamageType,
  type EirDocument, type EirNotation, type EvidenceRecord, type PhotoId, type RecordLink, type V04EventLog,
} from '../contracts/v04EventLog'

export const EIR_PRESET_PHRASES = {
  dent_or_impact: { 'zh-TW': '可見凹陷或撞擊痕跡。', en: 'Dent or impact marks visible.' },
  structural_deformation: { 'zh-TW': '可見結構變形，請評估作業安全。', en: 'Structural deformation visible. Assess safety before proceeding.' },
  puncture_or_rust_through: { 'zh-TW': '可見穿孔或鏽蝕穿透。', en: 'Puncture or rust perforation visible.' },
  seal_damage: { 'zh-TW': '櫃門密封膠條可見破損。', en: 'Door seal or gasket visibly damaged.' },
  not_inspected_safely: { 'zh-TW': '因安全疑慮未能檢查，待安全確認後複查。', en: 'Inspection deferred until safe access is confirmed.' },
} as const

type Details = {
  reason?: string
  /** Recorded timestamp for driver unavailable (ISO or shift time). Required when outcome is 'unavailable'. */
  unavailableTime?: string
  supervisorNotified?: boolean
  substituteEvidenceIds?: PhotoId[]
  /** Photos that exist for this truck. Substitute evidence outside this list is dropped. */
  validPhotoIds?: Iterable<PhotoId>
}
export interface ManagedEirDocument extends EirDocument {
  driverConfirmation?: DriverConfirmation
  refusalReason?: string
  unavailableTime?: string
  supervisorNotified?: boolean
  substituteEvidenceIds?: PhotoId[]
  lastNotationNumber?: number
  confirmationBeforeRelease?: boolean
}

type Edit = Parameters<typeof reviseEirNotation>[2]
type NewNotation = Pick<EirNotation, 'location' | 'zone' | 'heightBand' | 'damageType' | 'observation'> &
  Partial<Pick<EirNotation, 'containerDamageId' | 'photoIds'>>
type Context = Pick<V04EventLog, 'seed' | 'generatorVersion' | 'evidence'> & Partial<RecordLink> &
  Partial<Pick<V04EventLog, 'cartons' | 'containerDamages' | 'incidentLinks' | 'playerAssessments' | 'events'>>

export function belongsToTruck(doc: EirDocument, photo: EvidenceRecord) {
  return photo.shiftId === doc.shiftId && photo.truckIndex === doc.truckIndex && photo.truckId === doc.truckId &&
    photo.photoId.startsWith(doc.shiftId + '-' + doc.truckIndex + '-p')
}

function filterIds(doc: EirDocument, ids: PhotoId[], valid: Iterable<PhotoId>) {
  const allowed = new Set(valid)
  return [...new Set(ids)].filter(id => allowed.has(id) && id.startsWith(doc.shiftId + '-' + doc.truckIndex + '-p'))
}

function pending(doc: ManagedEirDocument): ManagedEirDocument {
  return {
    ...doc, driverConfirmation: 'pending', refusalReason: undefined, unavailableTime: undefined, supervisorNotified: false,
    substituteEvidenceIds: [], confirmationBeforeRelease: false,
    notations: doc.notations.map(n => ({
      ...n, driverConfirmation: 'pending', driverNote: undefined,
      signatureInvalidated: n.signatureInvalidated || n.driverConfirmation === 'confirmed',
    })),
  }
}

export function addEirNotation(doc: ManagedEirDocument, input: NewNotation, link: Context): ManagedEirDocument {
  if ((link.shiftId !== undefined && link.shiftId !== doc.shiftId) ||
      (link.truckIndex !== undefined && link.truckIndex !== doc.truckIndex) ||
      (link.truckId !== undefined && link.truckId !== doc.truckId)) throw new Error('EIR truck mismatch')
  const { shiftId, truckIndex, truckId, containerNumber } = doc
  const valid = link.evidence.filter(p => belongsToTruck(doc, p) && p.seed === link.seed &&
    p.generatorVersion === link.generatorVersion).map(p => p.photoId)
  const documentVersion = doc.documentVersion + 1
  const lastNotationNumber = 1 + Math.max(doc.lastNotationNumber ?? 0,
    ...doc.notations.map(n => Number(n.eirNotationId.split('-eir').pop()) || 0))
  const history = [...link.evidence, ...doc.notations, ...(link.cartons ?? []), ...(link.containerDamages ?? []),
    ...(link.incidentLinks ?? []), ...(link.playerAssessments ?? [])]
  const latest = [...history, ...(link.events ?? [])].sort((a, b) => b.sequence - a.sequence)[0]
  const notation: EirNotation = {
    ...input, shiftId, truckIndex, truckId, containerNumber, documentVersion,
    containerDamageId: input.containerDamageId ?? null, eirNotationId: eirNotationIdFor(shiftId, truckIndex, lastNotationNumber),
    seed: link.seed, generatorVersion: link.generatorVersion,
    recordedAt: link.recordedAt ?? latest?.recordedAt ?? '1970-01-01T00:00:00.000Z',
    simTime: link.simTime ?? Math.max(0, ...history.map(r => r.simTime)),
    sequence: Math.max(link.sequence ?? 1, (latest?.sequence ?? 0) + 1),
    photoIds: filterIds(doc, input.photoIds ?? [], valid), driverConfirmation: 'pending',
    signatureInvalidated: false, recordedBeforeRelease: !doc.releasedAt,
  }
  const next = pending(doc)
  return { ...next, documentVersion, lastNotationNumber, notations: [...next.notations, notation] }
}

export function updateEirNotation(doc: ManagedEirDocument, eirNotationId: string, patch: Edit,
  validPhotoIds: Iterable<PhotoId>): ManagedEirDocument {
  if (!doc.notations.some(n => n.eirNotationId === eirNotationId)) return doc
  const edit = { ...patch }
  if (edit.photoIds) edit.photoIds = filterIds(doc, edit.photoIds, validPhotoIds)
  const next = pending(reviseEirNotation(doc, eirNotationId, edit))
  if (doc.releasedAt) next.notations = next.notations.map(n =>
    n.eirNotationId === eirNotationId ? { ...n, recordedBeforeRelease: false } : n)
  return next
}

export function removeEirNotation(doc: ManagedEirDocument, eirNotationId: string): ManagedEirDocument {
  const notations = doc.notations.filter(n => n.eirNotationId !== eirNotationId)
  if (notations.length === doc.notations.length) return doc
  return pending({ ...doc, notations, documentVersion: doc.documentVersion + 1 })
}

/** Acknowledges the handoff record only. No finding of causation or liability. */
export function requestDriverConfirmation(doc: ManagedEirDocument, outcome: Exclude<DriverConfirmation, 'pending'>,
  details: Details = {}): ManagedEirDocument {
  const confirmed = outcome === 'confirmed'
  const refusalReason = confirmed ? undefined : details.reason?.trim()
  const unavailableTime = outcome === 'unavailable' ? details.unavailableTime?.trim() : undefined
  const substitutes = filterIds(doc, details.substituteEvidenceIds ?? [], details.validPhotoIds ?? [])
  const note = outcome === 'unavailable' && refusalReason && unavailableTime
    ? `${refusalReason} (${unavailableTime})`
    : refusalReason
  return {
    ...doc, driverConfirmation: outcome, refusalReason, unavailableTime, confirmationBeforeRelease: !doc.releasedAt,
    supervisorNotified: !confirmed && !!details.supervisorNotified,
    substituteEvidenceIds: confirmed ? [] : substitutes,
    notations: doc.notations.map(n => ({
      ...n, driverConfirmation: outcome, driverNote: note, signatureInvalidated: false,
    })),
  }
}

export function acknowledged(doc: ManagedEirDocument, n: EirNotation, valid?: ReadonlySet<PhotoId>) {
  if (n.driverConfirmation === 'confirmed') return !n.signatureInvalidated
  if (n.driverConfirmation === 'unavailable') {
    return !!doc.refusalReason?.trim() && !!doc.unavailableTime?.trim() && !!doc.supervisorNotified &&
      !!doc.substituteEvidenceIds?.some(id => !valid || valid.has(id))
  }
  return n.driverConfirmation === 'refused' && !!doc.refusalReason?.trim() && !!doc.supervisorNotified &&
    !!doc.substituteEvidenceIds?.some(id => !valid || valid.has(id))
}

export function eirMatch(n: EirNotation, damage: ContainerDamageRecord) {
  const face = damage.face
  const location: EirDamageLocation | undefined =
    face === 'door_left' || face === 'door_right' || face === 'door_frame' || face === 'door_seal'
      ? 'door_frame_or_seal' : face === 'floor' || face === 'front_wall' ? undefined : face
  const type: EirDamageType = damage.kind === 'side_panel_impact' ? 'dent_or_impact'
    : damage.kind === 'door_seal_damage' ? 'seal_damage'
    : damage.kind === 'roof_puncture' || damage.kind === 'side_panel_rust_through' ? 'puncture_or_rust_through'
    : damage.kind === 'other_unconfirmed' ? 'other_unconfirmed' : 'structural_deformation'
  return {
    location: n.location === location && n.zone === damage.zone && n.heightBand === damage.heightBand,
    type: n.damageType === type,
  }
}

export function canReleaseEmptyContainer(params: {
  doc: ManagedEirDocument; expectedContainerDamages: ContainerDamageRecord[]
  safetyStopActive: boolean; safetyStopCleared: boolean; unsafeCartonBlockingAisle: boolean
}) {
  const { doc, expectedContainerDamages } = params
  const blockReasons: string[] = []
  const warnings: string[] = []
  if (params.safetyStopActive && !params.safetyStopCleared) blockReasons.push('safety_stop_active')
  if (params.unsafeCartonBlockingAisle) blockReasons.push('aisle_blocked')
  const used = new Set<string>()
  for (const damage of expectedContainerDamages) {
    const note = doc.notations.find(n => {
      const match = eirMatch(n, damage)
      return !used.has(n.eirNotationId) && (!n.containerDamageId || n.containerDamageId === damage.containerDamageId) &&
        match.location && match.type && !!n.observation.trim() && (damage.inspection === 'not_inspected_safely' || n.photoIds.length)
    })
    if (note) used.add(note.eirNotationId)
    else warnings.push('missing_or_incomplete_notation:' + damage.containerDamageId)
  }
  if (doc.notations.some(n => !acknowledged(doc, n))) warnings.push('handoff_incomplete')
  const hardBlocked = blockReasons.length > 0
  return { allowed: !hardBlocked, hardBlocked, blockReasons, warnings, eirComplete: warnings.length === 0 }
}
