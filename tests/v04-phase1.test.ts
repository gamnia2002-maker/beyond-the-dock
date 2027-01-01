import { describe, expect, it } from 'vitest'
import {
  V04_CONTRACT_VERSION, cartonKeyFor, containerDamageIdFor, eirNotationIdFor, eventIdFor, incidentIdFor,
  photoIdFor, reviseEirNotation, truckIdFor, validateEventLog, type RecordLink, type V04EventLog,
} from '../src/contracts/v04EventLog'
import { CARRY_SPEED, CARRY_SPEED_RATIO, LabSimulation, WALK_SPEED, loadRapier } from '../src/physics-lab/simulation'

const shiftId = 'shift-7f3a'
const truckIndex = 3
const link = (sequence: number): RecordLink => ({
  shiftId, truckIndex, truckId: truckIdFor(truckIndex), seed: 4242, generatorVersion: 1,
  recordedAt: '2027-01-01T05:00:00.000Z', simTime: sequence * 10, sequence,
})

function fixture(): V04EventLog {
  const p1 = photoIdFor(shiftId, truckIndex, 1)
  const p2 = photoIdFor(shiftId, truckIndex, 2)
  const cd1 = containerDamageIdFor(shiftId, truckIndex, 1)
  const i1 = incidentIdFor(shiftId, truckIndex, 1)
  const carton = (n: number, appearance: 'normal' | 'crushed') => ({
    ...link(n), cartonId: 'CTN-' + String(n).padStart(3, '0'), cartonKey: cartonKeyFor(shiftId, truckIndex, 'CTN-' + String(n).padStart(3, '0')),
    palletId: 'P05', productName: 'Server Power Module', serial: 'SN-000' + n, marks: 'BTD-DEMO', weightKg: 8,
    handCarryAllowed: true, appearance, indicator: { kind: 'tilt' as const, state: 'normal' as const },
    origin: { palletId: 'P05', row: 3 as const, side: 'left' as const, localPosition: { x: -0.8, y: 0.6, z: -1.2 }, stackLevel: 1 },
    current: { state: 'on_pallet' as const, palletId: 'P05', localPosition: { x: -0.8, y: 0.6, z: -1.2 } },
    incidentIds: appearance === 'crushed' ? [i1] : [],
  })
  return {
    contractVersion: V04_CONTRACT_VERSION, shiftId, truckIndex, truckId: truckIdFor(truckIndex), seed: 4242, generatorVersion: 1,
    containerNumber: 'BTDU 000001 0',
    containerDamages: [{
      ...link(1), containerDamageId: cd1, containerNumber: 'BTDU 000001 0', kind: 'side_panel_impact', face: 'left_side',
      zone: 'middle', heightBand: 'middle', localPosition: { x: -1.2, y: 1.1, z: -1.0 }, severity: 'moderate',
      inspection: 'observed', safetyPause: false, photoIds: [p1],
    }],
    cartons: [carton(1, 'crushed'), carton(2, 'normal')],
    evidence: [
      { ...link(1), photoId: p1, kind: 'container_damage_detail', stage: 'arrival_exterior', originalState: true, cartonIds: [], palletIds: [], containerDamageIds: [cd1], incidentIds: [], evidenceTargetIds: ['left_side_middle'], storageKey: shiftId + '/' + truckIndex + '/photo/' + p1 },
      { ...link(2), photoId: p2, kind: 'carton_original_wide', stage: 'initial_interior', originalState: true, cartonIds: ['CTN-001'], palletIds: ['P05'], containerDamageIds: [], incidentIds: [i1], evidenceTargetIds: ['P05'], storageKey: shiftId + '/' + truckIndex + '/photo/' + p2 },
    ],
    incidentLinks: [{
      ...link(3), incidentId: i1, containerDamageId: cd1, localPosition: { x: -1.2, y: 1.1, z: -1.0 }, damageDirection: [1, 0, 0],
      affectedPalletIds: ['P05', 'P07'], affectedCartonIds: ['CTN-001'], evidenceTargetIds: ['left_side_middle', 'P05'],
      relationshipType: 'impact', confidence: 'probable',
    }],
    playerAssessments: [{ ...link(4), assessmentId: 'A1', incidentId: i1, containerDamageId: cd1, cartonIds: ['CTN-001'], palletIds: ['P05'], judgement: 'possibly_related', citedPhotoIds: [p1, p2] }],
    eir: {
      shiftId, truckIndex, truckId: truckIdFor(truckIndex), containerNumber: 'BTDU 000001 0', documentVersion: 1, releasedWithoutNotation: false,
      notations: [{
        ...link(5), eirNotationId: eirNotationIdFor(shiftId, truckIndex, 1), containerNumber: 'BTDU 000001 0', containerDamageId: cd1,
        location: 'left_side', zone: 'middle', heightBand: 'middle', damageType: 'dent_or_impact', observation: '左側板中段凹陷',
        photoIds: [p1], driverConfirmation: 'confirmed', documentVersion: 1, signatureInvalidated: false, recordedBeforeRelease: true,
      }],
    },
    events: [{ eventId: eventIdFor(shiftId, truckIndex, 1), id: 'arrival', sequence: 1, recordedAt: '2027-01-01T05:00:00.000Z' }],
  }
}

describe('v0.4 Phase 1 data contract', () => {
  it('builds stable ids consistent with v0.3 photo and event ids', () => {
    expect(truckIdFor(3)).toBe('TRUCK-003')
    expect(photoIdFor(shiftId, 3, 2)).toBe('shift-7f3a-3-p2')
    expect(eventIdFor(shiftId, 3, 1)).toBe('shift-7f3a-3-e1')
    expect(containerDamageIdFor(shiftId, 3, 1)).toBe('shift-7f3a-3-cd1')
    expect(incidentIdFor(shiftId, 3, 1)).toBe('shift-7f3a-3-i1')
    expect(eirNotationIdFor(shiftId, 3, 1)).toBe('shift-7f3a-3-eir1')
    expect(cartonKeyFor(shiftId, 3, 'CTN-001')).toBe('shift-7f3a-3-CTN-001')
  })
  it('accepts a consistent container damage to in-container damage log', () => {
    expect(validateEventLog(fixture())).toEqual({ ok: true, errors: [] })
  })
  it('rejects broken references, truck linkage and seed mismatches', () => {
    const log = fixture()
    log.incidentLinks[0].affectedCartonIds = ['CTN-099']
    log.eir.notations[0].photoIds = ['shift-7f3a-3-p9']
    log.cartons[1].seed = 1
    log.evidence[0].truckId = 'TRUCK-004'
    const r = validateEventLog(log)
    expect(r.ok).toBe(false)
    expect(r.errors.join('|')).toMatch(/unknown cartonId CTN-099/)
    expect(r.errors.join('|')).toMatch(/unknown photoId/)
    expect(r.errors.join('|')).toMatch(/seed mismatch/)
    expect(r.errors.join('|')).toMatch(/truckId mismatch/)
  })
  it('keeps causal links tied to a container damage and allows unrelated damage', () => {
    const bad = fixture()
    bad.incidentLinks[0].containerDamageId = null
    expect(validateEventLog(bad).ok).toBe(false)
    const unrelated = fixture()
    unrelated.incidentLinks[0].containerDamageId = null
    unrelated.incidentLinks[0].relationshipType = 'none'
    unrelated.incidentLinks[0].confidence = 'insufficient'
    expect(validateEventLog(unrelated).ok).toBe(true)
  })
  it('invalidates a driver confirmation when the EIR is revised', () => {
    const doc = fixture().eir
    const revised = reviseEirNotation(doc, eirNotationIdFor(shiftId, truckIndex, 1), { observation: '左側板中段凹陷，範圍加大' })
    expect(revised.documentVersion).toBe(2)
    expect(revised.notations[0].driverConfirmation).toBe('pending')
    expect(revised.notations[0].signatureInvalidated).toBe(true)
    expect(doc.notations[0].driverConfirmation).toBe('confirmed')
  })
})

describe('v0.4 Phase 1 physics lab', () => {
  it('loads Rapier and falls back safely when initialization fails', async () => {
    const ok = await loadRapier()
    expect(ok).toBeTruthy()
    expect(await loadRapier({ simulateFailure: true })).toBeNull()
    const fallback = new LabSimulation(null, 24)
    expect(fallback.mode).toBe('fallback')
    expect(fallback.cartonCount).toBe(24)
    expect(fallback.grab()).toBe(false)
    fallback.setInput(1, 0)
    fallback.run(60)
    expect(fallback.getCartons()).toHaveLength(24)
    expect(fallback.getCartons().every((c) => Number.isFinite(c.position.y))).toBe(true)
  })

  it('keeps 16 and 32 carton stacks stable and asleep', async () => {
    const R = await loadRapier()
    for (const n of [16, 32]) {
      const s = new LabSimulation(R, n)
      s.run(300)
      const cs = s.getCartons()
      expect(cs).toHaveLength(n)
      expect(s.sleepingCount()).toBe(n)
      for (const c of cs) {
        expect(c.position.y).toBeGreaterThan(0.3)
        expect(Math.abs(c.position.x)).toBeLessThan(1.1)
        expect(Math.abs(c.position.z)).toBeLessThan(0.65)
      }
      const top = Math.max(...cs.map((c) => c.position.y))
      expect(top).toBeLessThan(0.16 + Math.ceil(n / 8) * 0.4 + 0.05)
      s.dispose()
    }
  })

  it('carries at about 65 percent of walking speed', async () => {
    const R = await loadRapier()
    const s = new LabSimulation(R, 16)
    s.run(200)
    s.setPlayer(-3, 3, 0)
    s.setInput(1, 0)
    const a = { ...s.player }
    s.run(60)
    const walk = Math.hypot(s.player.x - a.x, s.player.z - a.z)
    s.setInput(0, 0)
    s.setPlayer(0.25, 1.6, 0)
    expect(s.grab()).toBe(true)
    s.run(60)
    s.setInput(1, 0)
    const b = { ...s.player }
    s.run(60)
    const carry = Math.hypot(s.player.x - b.x, s.player.z - b.z)
    expect(walk).toBeCloseTo(WALK_SPEED, 2)
    expect(carry / walk).toBeCloseTo(CARRY_SPEED_RATIO, 2)
    expect(CARRY_SPEED / WALK_SPEED).toBeCloseTo(0.65, 5)
    s.dispose()
  })

  it('grabs, carries without tunnelling, previews and places a carton in the HOLD area', async () => {
    const R = await loadRapier()
    const s = new LabSimulation(R, 32)
    s.run(240)
    s.setPlayer(0.25, 1.6, 0)
    const target = s.targetCarton()
    expect(target).toBeTruthy()
    expect(s.grab()).toBe(true)
    s.run(60)
    const held = () => s.getCartons().find((c) => c.id === s.heldId)!
    expect(held().state).toBe('carried')
    expect(held().position.y).toBeGreaterThan(1.8)
    s.setInput(1, 0)
    s.run(110)
    s.setInput(0, 0)
    s.run(30)
    const h = held().position
    expect(h.x).toBeGreaterThan(2.6)
    expect(h.x).toBeLessThan(4.2)
    expect(s.preview.visible).toBe(true)
    expect(s.preview.valid).toBe(true)
    expect(s.preview.position.y).toBeLessThan(0.3)
    const id = s.heldId!
    expect(s.drop()).toBe(true)
    s.run(120)
    const placed = s.getCartons().find((c) => c.id === id)!
    expect(placed.state).toBe('placed')
    expect(placed.position.y).toBeCloseTo(0.2, 1)
    expect(placed.sleeping).toBe(true)
    // Remaining stack stays settled and nothing fell through the floor.
    for (const c of s.getCartons()) expect(c.position.y).toBeGreaterThan(0.15)
    s.dispose()
  })

  it('refuses to place where the preview is blocked and keeps ids stable', async () => {
    const R = await loadRapier()
    const s = new LabSimulation(R, 16)
    s.run(200)
    const ids = s.getCartons().map((c) => c.id)
    expect(ids[0]).toBe('CTN-001')
    s.setPlayer(0.25, 1.6, 0)
    expect(s.grab()).toBe(true)
    s.run(60)
    // Held carton is still above the pallet stack edge, preview overlaps the pallet/stack.
    expect(s.preview.valid).toBe(false)
    expect(s.drop()).toBe(false)
    expect(s.heldId).toBeTruthy()
    expect(s.getCartons().map((c) => c.id)).toEqual(ids)
    s.dispose()
  })

  it('responds to collisions and clears bodies when the carton count changes', async () => {
    const R = await loadRapier()
    const s = new LabSimulation(R, 16)
    s.run(240)
    const before = s.getCartons().find((c) => c.id === 'CTN-013')!.position
    s.impulse('CTN-013', { x: 4, y: 0, z: 0 })
    s.run(90)
    const after = s.getCartons().find((c) => c.id === 'CTN-013')!.position
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.05)
    s.setCartonCount(32)
    expect(s.cartonCount).toBe(32)
    s.run(300)
    expect(s.sleepingCount()).toBe(32)
    s.dispose()
  })
})
