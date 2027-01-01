// BEYOND THE DOCK v0.4 Phase 1 data contract.
// Event-log types linking container condition, in-container damage, cartons, evidence and EIR notations.
// Pure types and validators only. Not imported by the production entry, so the production bundle is unchanged.
// Stable IDs follow v0.3: photoId = shiftId-truckIndex-pN, eventId = shiftId-truckIndex-eN,
// truck linkage via shiftId + truckIndex (1-based), pallet IDs P01..P12.

export const V04_CONTRACT_VERSION = 1 as const

export type ShiftId = string
export type TruckId = string // TRUCK-001
export type PalletId = string // P01..P12
export type CartonId = string // CTN-001
export type ContainerDamageId = string // <shiftId>-<truckIndex>-cd<N>
export type IncidentId = string // <shiftId>-<truckIndex>-i<N>
export type PhotoId = string // <shiftId>-<truckIndex>-p<N> (v0.3)
export type EventId = string // <shiftId>-<truckIndex>-e<N> (v0.3)
export type EvidenceTargetId = string
export type EirNotationId = string // <shiftId>-<truckIndex>-eir<N>

/** Fields shared by every v0.4 record: stable id, seed, time and truck linkage. */
export interface RecordLink {
  shiftId: ShiftId
  truckIndex: number
  truckId: TruckId
  seed: number
  generatorVersion: number
  /** ISO 8601 wall-clock time when the record was created. */
  recordedAt: string
  /** Simulated dock time in seconds since truck arrival, for ordering independent of wall clock. */
  simTime: number
  /** Sequence number within the truck, shared with v0.3 irreversible events. */
  sequence: number
}

export function truckIdFor(truckIndex: number): TruckId {
  return 'TRUCK-' + String(truckIndex).padStart(3, '0')
}
export const containerDamageIdFor = (shiftId: string, truckIndex: number, n: number) => shiftId + '-' + truckIndex + '-cd' + n
export const incidentIdFor = (shiftId: string, truckIndex: number, n: number) => shiftId + '-' + truckIndex + '-i' + n
export const eirNotationIdFor = (shiftId: string, truckIndex: number, n: number) => shiftId + '-' + truckIndex + '-eir' + n
export const photoIdFor = (shiftId: string, truckIndex: number, n: number) => shiftId + '-' + truckIndex + '-p' + n
export const eventIdFor = (shiftId: string, truckIndex: number, n: number) => shiftId + '-' + truckIndex + '-e' + n
/** Carton ids are unique within a truck; the key below is globally stable. */
export const cartonKeyFor = (shiftId: string, truckIndex: number, cartonId: string) => shiftId + '-' + truckIndex + '-' + cartonId

/** Container local coordinates in metres: origin at container floor centre.
 *  +x toward the right side panel (looking in from the doors), +y up, +z toward the doors (rear). */
export interface ContainerLocalPosition { x: number; y: number; z: number }
export type Vec3Tuple = [number, number, number]

export type ContainerFace =
  | 'left_side' | 'right_side' | 'roof' | 'floor'
  | 'door_left' | 'door_right' | 'door_frame' | 'door_seal'
  | 'bottom_rail' | 'corner_post' | 'front_wall'
export type ContainerZone = 'front' | 'middle' | 'rear'
export type ContainerHeightBand = 'low' | 'middle' | 'high'
/** Six rows from front wall to doors, left and right side: 12 pallet slots. */
export type PalletRow = 1 | 2 | 3 | 4 | 5 | 6
export type PalletSide = 'left' | 'right'

export type ContainerDamageKind =
  | 'side_panel_impact'
  | 'corner_post_deformation'
  | 'door_frame_deformation'
  | 'bottom_rail_deformation'
  | 'roof_puncture'
  | 'side_panel_rust_through'
  | 'door_seal_damage'
  | 'other_unconfirmed'

export type InspectionState = 'observed' | 'not_inspected_safely'

export interface ContainerDamageRecord extends RecordLink {
  containerDamageId: ContainerDamageId
  containerNumber: string
  kind: ContainerDamageKind
  face: ContainerFace
  zone: ContainerZone
  heightBand: ContainerHeightBand
  localPosition: ContainerLocalPosition
  severity: 'minor' | 'moderate' | 'severe'
  inspection: InspectionState
  /** True when the deformation triggers the safety pause before opening. */
  safetyPause: boolean
  photoIds: PhotoId[]
  eventId?: EventId
}

export type CartonAppearance = 'normal' | 'wet' | 'crushed' | 'torn' | 'shifted' | 'tilted'
export type IndicatorKind = 'tilt' | 'shock' | 'none'
export type IndicatorState = 'normal' | 'triggered' | 'not_applicable'
export type CartonHandlingState = 'on_pallet' | 'carried' | 'staged' | 'isolated'
export type SuspectedMark = 'suspected_wet' | 'suspected_crushed' | 'needs_check'

export interface CartonRecord extends RecordLink {
  cartonId: CartonId
  cartonKey: string
  palletId: PalletId
  productName: string
  serial: string
  marks: string
  weightKg: number
  /** Heavy cargo is not hand-carried. */
  handCarryAllowed: boolean
  appearance: CartonAppearance
  indicator: { kind: IndicatorKind; state: IndicatorState }
  origin: { palletId: PalletId; row: PalletRow; side: PalletSide; localPosition: ContainerLocalPosition; stackLevel: number }
  current: { state: CartonHandlingState; palletId?: PalletId; localPosition: ContainerLocalPosition }
  playerMark?: SuspectedMark
  incidentIds: IncidentId[]
}

export type EvidenceKind =
  | 'container_id'
  | 'container_exterior_wide'
  | 'container_damage_detail'
  | 'seal'
  | 'original_load_wide'
  | 'carton_original_wide'
  | 'carton_damage_detail'
  | 'carton_label_close'
  | 'hold_area'
  | 'eir_document'

export interface EvidenceRecord extends RecordLink {
  photoId: PhotoId
  kind: EvidenceKind
  stage: string
  /** Captured before the referenced object was moved. */
  originalState: boolean
  cartonIds: CartonId[]
  palletIds: PalletId[]
  containerDamageIds: ContainerDamageId[]
  incidentIds: IncidentId[]
  evidenceTargetIds: EvidenceTargetId[]
  /** v0.3 storage key: shiftId/truckIndex/photo/photoId */
  storageKey: string
}

export type RelationshipType = 'impact' | 'water_ingress' | 'none' | 'unrelated_coincident'
export type LinkConfidence = 'probable' | 'possible' | 'insufficient'

/** Hidden simulation truth for one causal (or non-causal) relation. Never shown to the player directly. */
export interface IncidentLink extends RecordLink {
  incidentId: IncidentId
  /** Null when the in-container damage has no container-condition cause. */
  containerDamageId: ContainerDamageId | null
  localPosition: ContainerLocalPosition
  /** Unit vector of simulated force or water flow in container local axes. */
  damageDirection: Vec3Tuple
  affectedPalletIds: PalletId[]
  affectedCartonIds: CartonId[]
  evidenceTargetIds: EvidenceTargetId[]
  relationshipType: RelationshipType
  confidence: LinkConfidence
}

export type PlayerLinkJudgement = 'possibly_related' | 'insufficient_evidence' | 'no_clear_relation'

/** What the player concluded, kept separate from the hidden truth. */
export interface PlayerLinkAssessment extends RecordLink {
  assessmentId: string
  incidentId?: IncidentId
  containerDamageId: ContainerDamageId | null
  cartonIds: CartonId[]
  palletIds: PalletId[]
  judgement: PlayerLinkJudgement
  citedPhotoIds: PhotoId[]
}

export type EirDamageLocation = 'left_side' | 'right_side' | 'roof' | 'door_frame_or_seal' | 'bottom_rail' | 'corner_post'
export type EirDamageType = 'dent_or_impact' | 'structural_deformation' | 'puncture_or_rust_through' | 'seal_damage' | 'other_unconfirmed'
export type DriverConfirmation = 'pending' | 'confirmed' | 'refused' | 'unavailable'

export interface EirNotation extends RecordLink {
  eirNotationId: EirNotationId
  containerNumber: string
  containerDamageId: ContainerDamageId | null
  location: EirDamageLocation
  zone: ContainerZone
  heightBand: ContainerHeightBand
  damageType: EirDamageType
  observation: string
  photoIds: PhotoId[]
  driverConfirmation: DriverConfirmation
  driverNote?: string
  documentVersion: number
  /** Set when the notation changed after a signature; the old confirmation no longer applies. */
  signatureInvalidated: boolean
  recordedBeforeRelease: boolean
}

export interface EirDocument {
  shiftId: ShiftId
  truckIndex: number
  truckId: TruckId
  containerNumber: string
  documentVersion: number
  notations: EirNotation[]
  releasedAt?: string
  releasedWithoutNotation: boolean
}

export interface V04EventLog {
  contractVersion: typeof V04_CONTRACT_VERSION
  shiftId: ShiftId
  truckIndex: number
  truckId: TruckId
  seed: number
  generatorVersion: number
  containerNumber: string
  containerDamages: ContainerDamageRecord[]
  cartons: CartonRecord[]
  evidence: EvidenceRecord[]
  incidentLinks: IncidentLink[]
  playerAssessments: PlayerLinkAssessment[]
  eir: EirDocument
  events: Array<{ eventId: EventId; id: string; sequence: number; recordedAt: string }>
}

export interface ValidationResult { ok: boolean; errors: string[] }

const PALLET = /^P(0[1-9]|1[0-2])$/
const CARTON = /^CTN-\d{3}$/
const isIso = (s: unknown) => typeof s === 'string' && !Number.isNaN(Date.parse(s))
const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n)

function checkLink(r: RecordLink, log: Pick<V04EventLog, 'shiftId' | 'truckIndex' | 'seed' | 'generatorVersion'>, where: string, errors: string[]) {
  if (r.shiftId !== log.shiftId) errors.push(where + ': shiftId mismatch')
  if (r.truckIndex !== log.truckIndex) errors.push(where + ': truckIndex mismatch')
  if (r.truckId !== truckIdFor(log.truckIndex)) errors.push(where + ': truckId mismatch')
  if (r.seed !== log.seed) errors.push(where + ': seed mismatch')
  if (r.generatorVersion !== log.generatorVersion) errors.push(where + ': generatorVersion mismatch')
  if (!isIso(r.recordedAt)) errors.push(where + ': recordedAt is not ISO 8601')
  if (!finite(r.simTime) || r.simTime < 0) errors.push(where + ': simTime invalid')
  if (!Number.isInteger(r.sequence) || r.sequence < 1) errors.push(where + ': sequence invalid')
}

function unique(ids: string[], label: string, errors: string[]) {
  const seen = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) errors.push(label + ': duplicate id ' + id)
    seen.add(id)
  }
}

export function validateEventLog(log: V04EventLog): ValidationResult {
  const errors: string[] = []
  if (log.contractVersion !== V04_CONTRACT_VERSION) errors.push('contractVersion unsupported')
  if (!log.shiftId) errors.push('shiftId missing')
  if (!Number.isInteger(log.truckIndex) || log.truckIndex < 1) errors.push('truckIndex invalid')
  if (log.truckId !== truckIdFor(log.truckIndex)) errors.push('truckId mismatch')
  if (!Number.isInteger(log.seed)) errors.push('seed invalid')
  const prefix = log.shiftId + '-' + log.truckIndex + '-'

  const damageIds = new Set(log.containerDamages.map((d) => d.containerDamageId))
  const cartonIds = new Set(log.cartons.map((c) => c.cartonId))
  const photoIds = new Set(log.evidence.map((p) => p.photoId))
  const incidentIds = new Set(log.incidentLinks.map((l) => l.incidentId))

  unique(log.containerDamages.map((d) => d.containerDamageId), 'containerDamages', errors)
  unique(log.cartons.map((c) => c.cartonId), 'cartons', errors)
  unique(log.evidence.map((p) => p.photoId), 'evidence', errors)
  unique(log.incidentLinks.map((l) => l.incidentId), 'incidentLinks', errors)
  unique(log.eir.notations.map((n) => n.eirNotationId), 'eir', errors)

  log.containerDamages.forEach((d, i) => {
    const w = 'containerDamages[' + i + ']'
    checkLink(d, log, w, errors)
    if (!d.containerDamageId.startsWith(prefix + 'cd')) errors.push(w + ': containerDamageId format')
    if (d.inspection === 'not_inspected_safely' && d.photoIds.length) errors.push(w + ': uninspected area cannot cite photos')
    for (const p of d.photoIds) if (!photoIds.has(p)) errors.push(w + ': unknown photoId ' + p)
  })
  log.cartons.forEach((c, i) => {
    const w = 'cartons[' + i + ']'
    checkLink(c, log, w, errors)
    if (!CARTON.test(c.cartonId)) errors.push(w + ': cartonId format')
    if (c.cartonKey !== cartonKeyFor(log.shiftId, log.truckIndex, c.cartonId)) errors.push(w + ': cartonKey mismatch')
    if (!PALLET.test(c.palletId) || !PALLET.test(c.origin.palletId)) errors.push(w + ': palletId format')
    if (!finite(c.weightKg) || c.weightKg <= 0) errors.push(w + ': weightKg invalid')
    for (const id of c.incidentIds) if (!incidentIds.has(id)) errors.push(w + ': unknown incidentId ' + id)
  })
  log.evidence.forEach((p, i) => {
    const w = 'evidence[' + i + ']'
    checkLink(p, log, w, errors)
    if (!p.photoId.startsWith(prefix + 'p')) errors.push(w + ': photoId format (v0.3 shiftId-truckIndex-pN)')
    if (p.storageKey !== log.shiftId + '/' + log.truckIndex + '/photo/' + p.photoId) errors.push(w + ': storageKey mismatch')
    for (const id of p.cartonIds) if (!cartonIds.has(id)) errors.push(w + ': unknown cartonId ' + id)
    for (const id of p.containerDamageIds) if (!damageIds.has(id)) errors.push(w + ': unknown containerDamageId ' + id)
  })
  log.incidentLinks.forEach((l, i) => {
    const w = 'incidentLinks[' + i + ']'
    checkLink(l, log, w, errors)
    if (!l.incidentId.startsWith(prefix + 'i')) errors.push(w + ': incidentId format')
    if (l.containerDamageId !== null && !damageIds.has(l.containerDamageId)) errors.push(w + ': unknown containerDamageId')
    if (l.containerDamageId === null && (l.relationshipType === 'impact' || l.relationshipType === 'water_ingress'))
      errors.push(w + ': causal relationship requires a containerDamageId')
    if (l.containerDamageId !== null && l.relationshipType === 'none') errors.push(w + ': relationship none cannot reference container damage')
    const len = Math.hypot(...l.damageDirection)
    if (l.relationshipType !== 'none' && Math.abs(len - 1) > 1e-3) errors.push(w + ': damageDirection must be a unit vector')
    for (const id of l.affectedPalletIds) if (!PALLET.test(id)) errors.push(w + ': palletId format ' + id)
    for (const id of l.affectedCartonIds) if (!cartonIds.has(id)) errors.push(w + ': unknown cartonId ' + id)
  })
  log.playerAssessments.forEach((a, i) => {
    const w = 'playerAssessments[' + i + ']'
    checkLink(a, log, w, errors)
    if (a.containerDamageId !== null && !damageIds.has(a.containerDamageId)) errors.push(w + ': unknown containerDamageId')
    for (const p of a.citedPhotoIds) if (!photoIds.has(p)) errors.push(w + ': unknown photoId ' + p)
  })
  if (log.eir.shiftId !== log.shiftId || log.eir.truckIndex !== log.truckIndex) errors.push('eir: truck linkage mismatch')
  log.eir.notations.forEach((n, i) => {
    const w = 'eir.notations[' + i + ']'
    checkLink(n, log, w, errors)
    if (!n.eirNotationId.startsWith(prefix + 'eir')) errors.push(w + ': eirNotationId format')
    if (n.containerDamageId !== null && !damageIds.has(n.containerDamageId)) errors.push(w + ': unknown containerDamageId')
    if (!Number.isInteger(n.documentVersion) || n.documentVersion < 1 || n.documentVersion > log.eir.documentVersion)
      errors.push(w + ': documentVersion invalid')
    if (n.driverConfirmation === 'confirmed' && n.signatureInvalidated) errors.push(w + ': confirmed signature cannot be invalidated')
    for (const p of n.photoIds) if (!photoIds.has(p)) errors.push(w + ': unknown photoId ' + p)
  })
  for (const e of log.events) if (!e.eventId.startsWith(prefix + 'e')) errors.push('events: eventId format (v0.3 shiftId-truckIndex-eN)')
  return { ok: errors.length === 0, errors }
}

/** Editing a notation bumps the document version and invalidates earlier confirmations. */
export function reviseEirNotation(doc: EirDocument, eirNotationId: string, patch: Partial<Pick<EirNotation, 'location' | 'zone' | 'heightBand' | 'damageType' | 'observation' | 'photoIds'>>): EirDocument {
  const documentVersion = doc.documentVersion + 1
  return {
    ...doc,
    documentVersion,
    notations: doc.notations.map((n) => n.eirNotationId === eirNotationId
      ? { ...n, ...patch, documentVersion, driverConfirmation: 'pending', signatureInvalidated: n.driverConfirmation === 'confirmed' || n.signatureInvalidated }
      : { ...n, signatureInvalidated: n.driverConfirmation === 'confirmed' || n.signatureInvalidated, driverConfirmation: n.driverConfirmation === 'confirmed' ? 'pending' : n.driverConfirmation }),
  }
}
