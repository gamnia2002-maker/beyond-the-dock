import * as T from 'three'
import type { PerspectiveCamera } from 'three'
import type { GameState, PodDecision } from '../contracts/types'
import {
  type CartonId, type CartonRecord, type DriverConfirmation, type EirDamageLocation, type EirDamageType,
  type EvidenceKind, type EvidenceRecord, type PhotoId, type PlayerLinkJudgement, type SuspectedMark,
  type V04EventLog,
} from '../contracts/v04EventLog'
import { generateV04Truck, createEmptyV04EventLog, type V04GeneratedTruck } from '../core/v04Generator'
import {
  addEirNotation, canReleaseEmptyContainer, removeEirNotation, requestDriverConfirmation,
  updateEirNotation, type ManagedEirDocument,
} from '../core/eirManager'
import { scoreV04Truck, type V04SettlementReport } from './v04Scoring'
import { CartonPhysics, type CartonSpec, type GrabResult, type PhysicsSnapshot, type PlacementPreview } from '../physics/cartonPhysics'
import { DOCK_ZONES } from '../world/v04Cartons'

export interface ShotJudgement {
  photoId: PhotoId
  cartonId?: CartonId
  kind: EvidenceKind
  distanceM: number
  valid: boolean
  labelReadable: boolean
  originalState: boolean
  indicatorCloseUp: boolean
  reasonZh: string
  reasonEn: string
}

export interface V04SerializedSession {
  version: 4
  truck: V04GeneratedTruck
  log: V04EventLog
  exteriorInspectedBeforeOpening: boolean
  safetyStopCleared: boolean
  supervisorNotified: boolean
  handling: Record<CartonId, {
    firstMoveSequence?: number
    carriedSafely?: boolean
    handCarried?: boolean
    fullyInsideHold?: boolean
    aisleIntrusion?: boolean
    dropped?: boolean
    mixedIntoAccepted?: boolean
    markedAbnormal?: boolean
  }>
  captures: Record<PhotoId, { distanceM?: number; labelReadable?: boolean; indicatorCloseUp?: boolean }>
  physics?: PhysicsSnapshot
  settlement?: V04SettlementReport
}

function buildCartonSpecs(cartons: CartonRecord[]): CartonSpec[] {
  // Lay out interactive cartons cleanly on the dock staging/inspection tables & pallet edges
  // so players can walk up, inspect wide/close, grab, carry and isolate into HOLD (right) or ACCEPTED (left).
  return cartons.map((c, idx) => {
    const col = idx % 4
    const row = Math.floor(idx / 4)
    const stack = Math.floor(row / 4)
    const zRow = row % 4
    // Place on open dock inspection bay (x: -1.9..-0.5 and 0.5..1.9, z: 3.1..5.3) avoiding aisle center & door swing
    const side = col < 2 ? -1 : 1
    const subCol = col % 2
    const x = side * (1.55 + subCol * 0.52)
    const z = 3.2 + zRow * 0.52
    const h = 0.36
    const y = 0.18 + stack * (h + 0.01)
    return {
      cartonId: c.cartonId,
      palletId: c.palletId,
      weightKg: c.weightKg,
      size: [0.44, h, 0.38] as const,
      position: { x, y, z },
    }
  })
}

export class V04Session {
  truck!: V04GeneratedTruck
  log!: V04EventLog
  physics: CartonPhysics | null = null
  physicsMode: 'pending' | 'rapier' | 'fallback' = 'pending'
  exteriorInspectedBeforeOpening = false
  safetyStopCleared = false
  supervisorNotified = false
  handling: V04SerializedSession['handling'] = {}
  captures: V04SerializedSession['captures'] = {}
  settlement?: V04SettlementReport
  lastShot?: ShotJudgement
  heldCartonId: CartonId | null = null
  preview: PlacementPreview | null = null
  targetedCartonId: CartonId | null = null
  private pendingPhysicsSnap?: PhysicsSnapshot
  private seq = 100
  private simTime = 0
  private initEpoch = 0

  constructor(shiftId: string, truckIndex: number, state: GameState, restored?: V04SerializedSession) {
    if (restored?.version === 4 && restored.truck && restored.log) {
      this.truck = restored.truck
      this.log = restored.log
      this.exteriorInspectedBeforeOpening = restored.exteriorInspectedBeforeOpening
      this.safetyStopCleared = restored.safetyStopCleared
      this.supervisorNotified = restored.supervisorNotified
      this.handling = restored.handling ?? {}
      this.captures = restored.captures ?? {}
      this.settlement = restored.settlement
      this.pendingPhysicsSnap = restored.physics
      this.heldCartonId = restored.physics?.carriedCartonId ?? null
      this.seq = Math.max(100, ...this.log.evidence.map((e) => e.sequence), ...this.log.eir.notations.map((n) => n.sequence)) + 1
    } else {
      this.resetForTruck(shiftId, truckIndex, state)
    }
  }

  resetForTruck(shiftId: string, truckIndex: number, state: GameState) {
    this.disposePhysics()
    const seed = state.incident?.seed ?? 1001
    const fixture = state.incident?.anomalies
    this.truck = generateV04Truck({
      shiftId,
      truckIndex,
      seed,
      generatorVersion: state.incident?.generatorVersion ?? 1,
      fixture,
    })
    this.log = createEmptyV04EventLog(this.truck)
    this.exteriorInspectedBeforeOpening = state.events.some((e) => e.id === 'inspect')
    this.safetyStopCleared = false
    this.supervisorNotified = false
    this.handling = {}
    this.captures = {}
    this.settlement = undefined
    this.lastShot = undefined
    this.heldCartonId = null
    this.preview = null
    this.targetedCartonId = null
    this.pendingPhysicsSnap = undefined
    this.seq = 100
    this.simTime = 0
  }

  async initPhysics(simulateFailure = false): Promise<'rapier' | 'fallback'> {
    const epoch = ++this.initEpoch
    this.disposePhysics()
    const specs = buildCartonSpecs(this.log.cartons)
    const phys = await CartonPhysics.create({
      cartons: specs,
      zones: DOCK_ZONES,
      solids: [
        { position: { x: 0, y: -0.1, z: 0 }, size: [18, 0.2, 28] },
        { position: { x: -7.5, y: 1.5, z: 0 }, size: [0.4, 3, 28] },
        { position: { x: 7.5, y: 1.5, z: 0 }, size: [0.4, 3, 28] },
        { position: { x: 0, y: 1.5, z: 12 }, size: [18, 3, 0.4] },
      ],
      simulateFailure,
    })
    if (epoch !== this.initEpoch) {
      phys.dispose()
      return this.physicsMode === 'rapier' ? 'rapier' : 'fallback'
    }
    this.physics = phys
    this.physicsMode = phys.mode
    if (this.pendingPhysicsSnap) {
      phys.restore(this.pendingPhysicsSnap)
      this.heldCartonId = phys.carriedCartonId
      this.pendingPhysicsSnap = undefined
    }
    return phys.mode
  }

  disposePhysics() {
    this.physics?.dispose()
    this.physics = null
    this.physicsMode = 'pending'
    this.heldCartonId = null
    this.preview = null
  }

  get safetyStopActive() {
    return this.truck.requiresSafetyStop && !this.safetyStopCleared
  }

  get carrySpeedMultiplier() {
    return this.heldCartonId ? 0.65 : 1
  }

  confirmSafetyStop() {
    this.safetyStopCleared = true
    this.supervisorNotified = true
  }

  recordExteriorInspection(doorAlreadyOpen: boolean) {
    if (!doorAlreadyOpen) this.exteriorInspectedBeforeOpening = true
  }

  step(dt: number, camera: PerspectiveCamera) {
    this.simTime += dt
    if (!this.physics) return
    if (this.heldCartonId) {
      const dir = new T.Vector3()
      camera.getWorldDirection(dir)
      const feetY = Math.max(0, camera.position.y - 1.62)
      this.preview = this.physics.updateCarry(camera.position.x, feetY, camera.position.z, dir.x, dir.z)
    } else {
      this.preview = null
    }
    this.physics.advance(dt)
    this.syncHandlingFromPhysics()
  }

  /** World position of a pallet, supplied by the game so a grabbed carton leaves from its pallet. */
  palletAnchor: ((palletId: string) => { x: number; y: number; z: number } | null) | null = null

  grabCarton(cartonId: CartonId): GrabResult {
    if (!this.physics) return { ok: false, reason: 'fallback' }
    const before = this.log.cartons.find((c) => c.cartonId === cartonId)
    if (before?.current.state === 'on_pallet') {
      const anchor = this.palletAnchor?.(before.palletId)
      if (anchor) this.physics.placeCartonAt(cartonId, anchor)
      else this.physics.setCartonEnabled(cartonId, true)
    }
    const res = this.physics.grab(cartonId)
    if (!res.ok) return res
    this.heldCartonId = cartonId
    const h = (this.handling[cartonId] ??= {})
    if (h.firstMoveSequence === undefined) h.firstMoveSequence = ++this.seq
    h.handCarried = true
    h.carriedSafely = true
    const rec = this.log.cartons.find((c) => c.cartonId === cartonId)
    if (rec) rec.current.state = 'carried'
    return res
  }

  placeCarton(): { ok: boolean; inHold: boolean; inAccepted: boolean; reason?: string } {
    if (!this.physics || !this.heldCartonId) return { ok: false, inHold: false, inAccepted: false, reason: 'not_carrying' }
    const id = this.heldCartonId
    const placed = this.physics.place()
    if (!placed) return { ok: false, inHold: false, inAccepted: false, reason: this.preview?.reason ?? 'blocked' }
    this.heldCartonId = null
    this.preview = null
    // Step briefly to settle stability flags
    for (let i = 0; i < 6; i++) this.physics.step()
    this.syncHandlingFromPhysics()
    const inHold = this.physics.isFullyInHoldStable(id)
    const inAccepted = this.physics.isInAcceptedZone(id)
    const rec = this.log.cartons.find((c) => c.cartonId === id)
    if (rec) rec.current.state = inHold ? 'isolated' : 'staged'
    return { ok: true, inHold, inAccepted }
  }

  private syncHandlingFromPhysics() {
    if (!this.physics) return
    const drops = new Set(this.physics.snapshot().dropEvents.map((d) => d.cartonId))
    for (const rec of this.log.cartons) {
      const id = rec.cartonId
      const inHold = this.physics.isFullyInHoldStable(id)
      const inAccepted = this.physics.isInAcceptedZone(id)
      if (inHold || inAccepted || drops.has(id) || this.handling[id]) {
        const h = (this.handling[id] ??= {})
        h.fullyInsideHold = inHold
        h.mixedIntoAccepted = inAccepted && rec.appearance !== 'normal'
        if (drops.has(id)) h.dropped = true
        if (inHold) rec.current.state = 'isolated'
      }
    }
  }

  markCarton(cartonId: CartonId, mark?: SuspectedMark) {
    const rec = this.log.cartons.find((c) => c.cartonId === cartonId)
    if (!rec) return
    rec.playerMark = mark
    const h = (this.handling[cartonId] ??= {})
    h.markedAbnormal = !!mark
  }

  recordPhoto(
    photoId: PhotoId,
    camera: PerspectiveCamera,
    cartonPos: T.Vector3 | null,
    targetCartonId: CartonId | null,
    doorOpened: boolean,
  ): ShotJudgement {
    const seq = ++this.seq
    const distanceM = cartonPos ? Number(camera.position.distanceTo(cartonPos).toFixed(2)) : 2.2
    const rec = targetCartonId ? this.log.cartons.find((c) => c.cartonId === targetCartonId) : undefined
    const h = targetCartonId ? this.handling[targetCartonId] : undefined
    const moved = !!h?.firstMoveSequence
    const originalState = !moved

    let kind: EvidenceKind = doorOpened ? 'carton_original_wide' : 'container_exterior_wide'
    let valid = true
    let labelReadable = true
    let indicatorCloseUp = false
    let reasonZh = '已記錄有效取證照片。'
    let reasonEn = 'Valid evidence photo recorded.'

    if (!doorOpened) {
      this.exteriorInspectedBeforeOpening = true
      kind = distanceM <= 1.3 ? 'container_damage_detail' : 'container_exterior_wide'
      reasonZh = kind === 'container_damage_detail'
        ? `櫃體細節近拍有效（距離 ${distanceM} 公尺）。`
        : `貨櫃外觀遠拍有效（距離 ${distanceM} 公尺）。`
      reasonEn = kind === 'container_damage_detail'
        ? `Container detail close shot valid (${distanceM} m).`
        : `Container exterior wide shot valid (${distanceM} m).`
    } else if (rec) {
      if (distanceM >= 1.5 && distanceM <= 4.0) {
        kind = 'carton_original_wide'
        valid = originalState
        reasonZh = originalState
          ? `原始狀態遠拍有效（${rec.cartonId}，距離 ${distanceM} 公尺）。`
          : `外箱已移動，無法補拍原始狀態遠拍（${rec.cartonId}）。`
        reasonEn = originalState
          ? `Original-position wide shot valid (${rec.cartonId}, ${distanceM} m).`
          : `Carton already moved; original-position wide shot forfeited (${rec.cartonId}).`
      } else if (distanceM >= 0.3 && distanceM <= 1.2) {
        // Distinguish label close-up vs damage/indicator close-up
        const alreadyHasDamage = this.log.evidence.some(
          (e) => e.cartonIds.includes(rec.cartonId) && e.kind === 'carton_damage_detail',
        )
        if (!alreadyHasDamage && rec.appearance !== 'normal') {
          kind = 'carton_damage_detail'
          indicatorCloseUp = rec.indicator.kind !== 'none' && rec.indicator.state !== 'not_applicable'
          reasonZh = `破損與指示器近拍有效（${rec.cartonId}，距離 ${distanceM} 公尺）。`
          reasonEn = `Damage and indicator close shot valid (${rec.cartonId}, ${distanceM} m).`
        } else {
          kind = 'carton_label_close'
          const occludedAtOrigin = rec.origin.stackLevel > 0 && rec.origin.row >= 4
          labelReadable = !occludedAtOrigin || moved
          valid = labelReadable
          reasonZh = labelReadable
            ? `標籤近拍清晰可讀（${rec.cartonId}，距離 ${distanceM} 公尺）。`
            : `原位標籤受遮蔽，請先遠拍後安全取下再拍標籤（${rec.cartonId}）。`
          reasonEn = labelReadable
            ? `Label close shot readable (${rec.cartonId}, ${distanceM} m).`
            : `Label occluded in place; take wide shot first, then remove safely to photograph label (${rec.cartonId}).`
        }
      } else {
        kind = 'carton_original_wide'
        valid = false
        reasonZh = `拍攝距離 ${distanceM} 公尺超出建議範圍（遠拍 1.5 至 4.0 公尺、近拍 0.3 至 1.2 公尺）。`
        reasonEn = `Distance ${distanceM} m outside target range (wide 1.5 to 4.0 m, close 0.3 to 1.2 m).`
      }
    }

    const damageIds = !doorOpened ? this.log.containerDamages.map((d) => d.containerDamageId) : []
    const record: EvidenceRecord = {
      shiftId: this.log.shiftId,
      truckIndex: this.log.truckIndex,
      truckId: this.log.truckId,
      seed: this.log.seed,
      generatorVersion: this.log.generatorVersion,
      recordedAt: new Date().toISOString(),
      simTime: Number(this.simTime.toFixed(2)),
      sequence: seq,
      photoId,
      storageKey: `${this.log.shiftId}/${this.log.truckIndex}/photo/${photoId}`,
      kind,
      stage: doorOpened ? 'post_door' : 'pre_door',
      palletIds: rec ? [rec.palletId] : [],
      cartonIds: rec ? [rec.cartonId] : [],
      containerDamageIds: damageIds,
      incidentIds: this.log.incidentLinks.map((l) => l.incidentId),
      evidenceTargetIds: rec ? [rec.cartonId] : damageIds,
      originalState,
    }
    this.log.evidence.push(record)
    this.captures[photoId] = { distanceM, labelReadable, indicatorCloseUp }
    const judge: ShotJudgement = {
      photoId,
      cartonId: rec?.cartonId,
      kind,
      distanceM,
      valid,
      labelReadable,
      originalState,
      indicatorCloseUp,
      reasonZh,
      reasonEn,
    }
    this.lastShot = judge
    return judge
  }

  addNotation(input: {
    location: EirDamageLocation
    zone: 'front' | 'middle' | 'rear'
    heightBand: 'low' | 'middle' | 'high'
    damageType: EirDamageType
    observation: string
    containerDamageId?: string | null
    photoIds?: PhotoId[]
  }) {
    this.log.eir = addEirNotation(this.log.eir as ManagedEirDocument, input, {
      ...this.log,
      recordedAt: new Date().toISOString(),
      simTime: Number(this.simTime.toFixed(2)),
      sequence: ++this.seq,
    })
  }

  updateNotation(eirNotationId: string, patch: { observation?: string; photoIds?: PhotoId[]; damageType?: EirDamageType; location?: EirDamageLocation; zone?: 'front' | 'middle' | 'rear'; heightBand?: 'low' | 'middle' | 'high' }) {
    this.log.eir = updateEirNotation(
      this.log.eir as ManagedEirDocument,
      eirNotationId,
      patch,
      this.log.evidence.map((e) => e.photoId),
    )
  }

  removeNotation(eirNotationId: string) {
    this.log.eir = removeEirNotation(this.log.eir as ManagedEirDocument, eirNotationId)
  }

  confirmDriver(
    outcome: Exclude<DriverConfirmation, 'pending'>,
    details: { reason?: string; unavailableTime?: string; supervisorNotified?: boolean; substituteEvidenceIds?: PhotoId[] } = {},
  ) {
    if (details.supervisorNotified) this.supervisorNotified = true
    this.log.eir = requestDriverConfirmation(this.log.eir as ManagedEirDocument, outcome, {
      ...details,
      validPhotoIds: this.log.evidence.map((e) => e.photoId),
    })
  }

  submitLinkAssessment(judgement: PlayerLinkJudgement, citedPhotoIds: PhotoId[], incidentId?: string) {
    const link = (incidentId
      ? this.log.incidentLinks.find((l) => l.incidentId === incidentId)
      : this.log.incidentLinks[0])
    const seq = ++this.seq
    this.log.playerAssessments.push({
      shiftId: this.log.shiftId,
      truckIndex: this.log.truckIndex,
      truckId: this.log.truckId,
      seed: this.log.seed,
      generatorVersion: this.log.generatorVersion,
      recordedAt: new Date().toISOString(),
      simTime: Number(this.simTime.toFixed(2)),
      sequence: seq,
      assessmentId: `${this.log.shiftId}-${this.log.truckIndex}-a${seq}`,
      incidentId: link?.incidentId,
      containerDamageId: link?.containerDamageId ?? this.log.containerDamages[0]?.containerDamageId ?? null,
      palletIds: link?.affectedPalletIds ?? [],
      cartonIds: link?.affectedCartonIds ?? [],
      judgement,
      citedPhotoIds: citedPhotoIds.filter((id) => this.log.evidence.some((e) => e.photoId === id)),
    })
  }

  checkRelease() {
    const unsafeCartonBlockingAisle = Object.values(this.handling).some((h) => !!h.aisleIntrusion)
    return canReleaseEmptyContainer({
      doc: this.log.eir as ManagedEirDocument,
      expectedContainerDamages: this.log.containerDamages,
      safetyStopActive: this.safetyStopActive,
      safetyStopCleared: this.safetyStopCleared,
      unsafeCartonBlockingAisle,
    })
  }

  markReleased(withoutNotation = false) {
    this.log.eir.releasedAt = new Date().toISOString()
    if (withoutNotation) this.log.eir.releasedWithoutNotation = true
  }

  settle(talliedPalletIds: string[], pod: PodDecision): V04SettlementReport {
    this.syncHandlingFromPhysics()
    this.settlement = scoreV04Truck({
      log: this.log,
      incident: this.truck.incident,
      exteriorInspectedBeforeOpening: this.exteriorInspectedBeforeOpening, sealChecked: true,
      talliedPalletIds,
      pod: { type: pod.type, record: pod.record ?? { exceptions: [] } },
      captures: this.captures,
      handling: this.handling,
      supervisorNotified: this.supervisorNotified,
    })
    return this.settlement
  }

  serialize(): V04SerializedSession {
    return {
      version: 4,
      truck: this.truck,
      log: this.log,
      exteriorInspectedBeforeOpening: this.exteriorInspectedBeforeOpening,
      safetyStopCleared: this.safetyStopCleared,
      supervisorNotified: this.supervisorNotified,
      handling: this.handling,
      captures: this.captures,
      physics: this.physics?.snapshot(),
      settlement: this.settlement,
    }
  }
}
