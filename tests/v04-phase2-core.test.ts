import { describe, expect, it } from 'vitest'
import {
  photoIdFor, validateEventLog, type ContainerDamageRecord, type EirDamageLocation, type EirDamageType,
  type EvidenceRecord, type V04EventLog,
} from '../src/contracts/v04EventLog'
import {
  EIR_PRESET_PHRASES, addEirNotation, canReleaseEmptyContainer, removeEirNotation, requestDriverConfirmation,
  updateEirNotation, type ManagedEirDocument,
} from '../src/core/eirManager'
import type { Anomaly, Receipt } from '../src/core/incidentRules'
import { createEmptyV04EventLog, generateV04Truck, type V04GeneratedTruck } from '../src/core/v04Generator'
import { scoreV04Truck, type V04ScoringInput } from '../src/gameplay/v04Scoring'
import { CartonPhysics, loadRapier } from '../src/physics/cartonPhysics'

const shiftId = 'shift-p2'
const make = (seed: number, fixture?: Anomaly[]) => generateV04Truck({ shiftId, truckIndex: 2, seed, fixture })
const causal = (type?: string) => type === 'impact' || type === 'water_ingress'
const linkFor = (t: V04GeneratedTruck, d: ContainerDamageRecord) =>
  t.incidentLinks.find(l => l.evidenceTargetIds.includes(d.containerDamageId))!

function findTruck(match: (t: V04GeneratedTruck) => boolean, fixture?: Anomaly[]) {
  for (let seed = 0; seed < 5000; seed++) {
    const t = make(seed, fixture)
    if (match(t)) return t
  }
  throw new Error('No matching seed')
}

describe('v0.4 generator', () => {
  it('keeps the arrival distribution, layout bounds and valid logs over 10,000 seeds', () => {
    const arrivals = [0, 0, 0, 0]
    const seen = { intactCargo: 0, cargoOnly: 0, unrelated: 0 }
    const problems: string[] = []
    for (let seed = 0; seed < 10_000; seed++) {
      const t = make(seed)
      const check = (ok: boolean, what: string) => { if (!ok) problems.push(seed + ': ' + what) }
      const hurt = t.cartons.filter(c => c.appearance !== 'normal')
      arrivals[Math.min(3, t.incident.anomalies.length)]++
      if (t.containerDamages.length && !hurt.length) seen.intactCargo++
      if (!t.containerDamages.length && hurt.length) seen.cargoOnly++
      if (t.hasUnrelatedCoincident) seen.unrelated++

      check(t.cartons.length >= 16 && t.cartons.length <= 32, 'carton count')
      check(new Set(t.cartons.map(c => c.palletId)).size === t.incident.count, 'pallet coverage')
      check(t.cartons.every(c => /^P(0[1-9]|1[0-2])$/.test(c.palletId)), 'pallet id')
      check(new Set(t.cartons.map(c => c.palletId + '/' + c.origin.stackLevel)).size === t.cartons.length, 'shared slot')
      if (!t.incident.anomalies.length) check(!hurt.length && !t.containerDamages.length && !t.incidentLinks.length, 'normal arrival')
      const severe = t.containerDamages.some(d => d.severity === 'severe' &&
        ['corner_post_deformation', 'door_frame_deformation', 'bottom_rail_deformation'].includes(d.kind))
      check(t.requiresSafetyStop === severe, 'safety stop')
      for (const l of t.incidentLinks.filter(l => l.relationshipType === 'unrelated_coincident')) {
        const d = t.containerDamages.find(d => d.containerDamageId === l.containerDamageId)!
        const c = t.cartons.find(c => c.cartonId === l.affectedCartonIds[0])!
        const waterSource = /roof|rust|seal/.test(d.kind)
        check((c.appearance === 'wet') !== waterSource && Math.abs(c.origin.localPosition.z - d.localPosition.z) >= 4, 'unrelated link')
      }
      if (seed % 10 === 0) {
        const r = validateEventLog(createEmptyV04EventLog(t))
        check(r.ok, r.errors.join('|'))
      }
    }
    expect(problems).toEqual([])
    expect(arrivals).toEqual([1800, 4500, 2700, 1000])
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(50)
  }, 120_000)

  it('links container damage to cargo at the specified conditional rates', () => {
    const rates: Record<string, number> = {
      side_panel_impact: 0.65, corner_post_deformation: 0.5, door_frame_deformation: 0.45, bottom_rail_deformation: 0.4,
      roof_puncture: 0.75, side_panel_rust_through: 0.65, door_seal_damage: 0.7,
    }
    const tally: Record<string, { n: number; linked: number }> = {}
    const run = (fixture: Anomaly[], seeds: number) => {
      for (let seed = 0; seed < seeds; seed++) {
        const t = make(seed, fixture)
        for (const d of t.containerDamages) {
          const row = tally[d.kind] ??= { n: 0, linked: 0 }
          row.n++
          row.linked += Number(causal(linkFor(t, d).relationshipType))
        }
      }
    }
    for (const a of ['roof_perforation', 'side_perforation', 'gasket_aging'] as const) run([a], 4000)
    run(['pallet_shifted'], 24_000)
    for (const [kind, rate] of Object.entries(rates)) {
      expect(tally[kind].n, kind).toBeGreaterThan(2000)
      expect(Math.abs(tally[kind].linked / tally[kind].n - rate), kind).toBeLessThan(0.035)
    }
  }, 120_000)

  it('is deterministic and drives light and water from the same damage record', () => {
    expect(make(4242)).toEqual(make(4242))
    const t = findTruck(t => causal(t.incidentLinks[0]?.relationshipType), ['roof_perforation'])
    const d = t.containerDamages[0]
    const pallet = linkFor(t, d).affectedPalletIds[0]
    expect(t.lightBeams).toEqual([{ ...d.localPosition, targetPalletId: pallet }])
    expect(t.waterPoints[0]).toEqual({ ...d.localPosition, source: 'roof_hole', palletId: pallet })
    expect(t.waterPoints[1]).toMatchObject({ y: 0, palletId: pallet })
    const dry = findTruck(t => !causal(t.incidentLinks[0]?.relationshipType), ['roof_perforation'])
    expect(dry.waterPoints).toEqual([])
  })
})

describe('v0.4 carton physics', () => {
  const run = (s: CartonPhysics, steps: number) => { for (let i = 0; i < steps; i++) s.step() }
  const carton = (s: CartonPhysics, id: string) => s.getCartons().find(c => c.cartonId === id)!
  async function lifted() {
    const s = await CartonPhysics.create()
    expect(s.mode).toBe('rapier')
    run(s, 120)
    expect(s.grab('CTN-013')).toEqual({ ok: true })
    s.updateCarry(-0.8, 0, 1.2, 0, -1)
    run(s, 120)
    return s
  }

  it('falls back safely on failure and timeout', async () => {
    expect(await loadRapier({ simulateFailure: true })).toBeNull()
    const s = await CartonPhysics.create({ simulateFailure: true, count: 32 })
    expect(s.mode).toBe('fallback')
    expect(s.grab('CTN-013')).toEqual({ ok: false, reason: 'fallback' })
    s.advance(1)
    expect(s.getCartons()).toHaveLength(32)
    s.dispose()
  })

  it('rejects heavy and unstable grabs, and slows the carrier to 65 percent', async () => {
    const s = await CartonPhysics.create()
    run(s, 120)
    expect(s.grab('CTN-016')).toEqual({ ok: false, reason: 'heavy' })
    expect(s.grab('CTN-005')).toEqual({ ok: false, reason: 'unstable_stack' })
    expect(s.carrySpeedMultiplier).toBe(1)
    expect(s.grab('CTN-013')).toEqual({ ok: true })
    expect(s.carrySpeedMultiplier).toBe(0.65)
    expect(s.grab('CTN-014')).toEqual({ ok: false, reason: 'already_carrying' })
    s.dispose()
  })

  it('refuses the aisle, then places fully and stably in HOLD without counting a drop', async () => {
    const s = await lifted()
    s.updateCarry(3.4, 0, 2, 0, 1)
    run(s, 240)
    expect(s.preview).toMatchObject({ valid: false, reason: 'aisle_blocked', overlapsAisle: true })
    expect(s.place()).toBe(false)
    s.updateCarry(2.65, 0, 0.4, 1, 0)
    run(s, 240)
    expect(s.preview).toMatchObject({ valid: true, inHoldZone: true, overlapsAisle: false })
    expect(s.isFullyInHoldStable('CTN-013')).toBe(false)
    expect(s.place()).toBe(true)
    run(s, 120)
    expect(s.isFullyInHoldStable('CTN-013')).toBe(true)
    expect(carton(s, 'CTN-013').position.y).toBeCloseTo(0.2, 1)
    expect(s.dropCount).toBe(0)
    s.dispose()
  })

  it('does count an uncontrolled fall as a drop', async () => {
    const s = await CartonPhysics.create({ cartons: [
      { cartonId: 'CTN-001', palletId: 'P01', weightKg: 10, position: { x: 3, y: 2.5, z: 0 }, size: [0.48, 0.4, 0.56] },
    ] })
    run(s, 180)
    expect(s.dropCount).toBe(1)
    s.dispose()
  })

  it('restores mid-carry, rests the carton when the engine is missing, and disposes cleanly', async () => {
    const s = await lifted()
    const snap = s.snapshot()
    s.dispose()
    s.dispose()
    expect([s.mode, s.carriedCartonId]).toEqual(['fallback', null])
    s.step()

    const next = await CartonPhysics.create()
    expect(next.restore(snap)).toBe(true)
    expect(next.carriedCartonId).toBe('CTN-013')
    next.updateCarry(2.65, 0, 0.4, 1, 0)
    run(next, 240)
    expect(next.place()).toBe(true)
    next.dispose()

    const offline = await CartonPhysics.create({ simulateFailure: true })
    expect(offline.restore(snap)).toBe(true)
    expect(offline.carriedCartonId).toBeNull()
    expect(carton(offline, 'CTN-013').position.y).toBeLessThan(0.25)
  })
})

const locations: Partial<Record<string, EirDamageLocation>> = { door_frame: 'door_frame_or_seal', door_seal: 'door_frame_or_seal' }
const types: Partial<Record<string, EirDamageType>> = {
  side_panel_impact: 'dent_or_impact', door_seal_damage: 'seal_damage',
  roof_puncture: 'puncture_or_rust_through', side_panel_rust_through: 'puncture_or_rust_through',
}
const noteFor = (d: ContainerDamageRecord, photoIds: string[]) => ({
  containerDamageId: d.containerDamageId, location: locations[d.face] ?? d.face as EirDamageLocation,
  zone: d.zone, heightBand: d.heightBand, damageType: types[d.kind] ?? 'structural_deformation' as const,
  observation: 'Visible damage', photoIds,
})

/** A complete playthrough: every photo, mark, notation and report done correctly. */
function perfect(truck: V04GeneratedTruck) {
  const log: V04EventLog = createEmptyV04EventLog(truck)
  const { incident } = truck
  const captures: NonNullable<V04ScoringInput['captures']> = {}
  const handling: NonNullable<V04ScoringInput['handling']> = {}
  let sequence = 1000
  const shoot = (over: Partial<EvidenceRecord>, capture = {}) => {
    const { shiftId, truckIndex, truckId, seed, generatorVersion } = log
    const photoId = photoIdFor(shiftId, truckIndex, log.evidence.length + 1)
    log.evidence.push({
      shiftId, truckIndex, truckId, seed, generatorVersion, recordedAt: '2027-01-01T05:00:00.000Z', simTime: 1, sequence: ++sequence,
      photoId, kind: 'seal', stage: 'initial_interior', originalState: true, cartonIds: [], palletIds: [], containerDamageIds: [],
      incidentIds: [], evidenceTargetIds: [], storageKey: shiftId + '/' + truckIndex + '/photo/' + photoId, ...over,
    })
    captures[photoId] = capture
    return photoId
  }
  const damagePhotos = log.containerDamages.map(d => shoot({ kind: 'container_damage_detail', containerDamageIds: [d.containerDamageId] }))
  const damaged = truck.cartons.filter(c => c.appearance !== 'normal')
  for (const c of damaged) {
    const cartonIds = [c.cartonId]
    shoot({ kind: 'carton_original_wide', cartonIds }, { distanceM: 2 })
    shoot({ kind: 'carton_damage_detail', cartonIds }, { distanceM: 0.8 })
    shoot({ kind: 'carton_damage_detail', cartonIds }, { distanceM: 0.5, indicatorCloseUp: true })
    if (!c.labelOccludedAtOrigin) shoot({ kind: 'carton_label_close', cartonIds }, { labelReadable: true })
    const firstMoveSequence = ++sequence
    if (c.labelOccludedAtOrigin) shoot({ kind: 'carton_label_close', cartonIds, originalState: false }, { labelReadable: true })
    handling[c.cartonId] = { firstMoveSequence, carriedSafely: true, fullyInsideHold: true }
  }
  const { shiftId, truckIndex, truckId, seed, generatorVersion } = log
  log.playerAssessments = log.incidentLinks.map((l, i) => ({
    shiftId, truckIndex, truckId, seed, generatorVersion, recordedAt: '2027-01-01T05:10:00.000Z', simTime: 2, sequence: ++sequence,
    assessmentId: 'A' + i, incidentId: l.incidentId,
    containerDamageId: l.containerDamageId ?? l.evidenceTargetIds.find(id => id.includes('-cd')) ?? null,
    cartonIds: l.affectedCartonIds, palletIds: l.affectedPalletIds,
    judgement: causal(l.relationshipType) ? 'possibly_related' as const : 'no_clear_relation' as const,
    citedPhotoIds: log.evidence.map(p => p.photoId),
  }))
  let doc: ManagedEirDocument = log.eir
  log.containerDamages.forEach((d, i) => { doc = addEirNotation(doc, noteFor(d, [damagePhotos[i]]), log) })
  if (doc.notations.length) doc = requestDriverConfirmation(doc, 'confirmed')
  log.eir = doc

  const exceptions: Anomaly[] = incident.anomalies.filter(a => ['seal_damaged', 'seal_mismatch', 'shortage'].includes(a))
  const affected: NonNullable<Receipt['affected']> = {}
  for (const c of damaged) {
    const kind = c.appearance === 'wet' ? 'water_ingress' : ['crushed', 'torn'].includes(c.appearance) ? 'carton_crushed' : 'pallet_shifted'
    affected[kind] = [...new Set([...(affected[kind] ?? []), c.palletId])]
    if (!exceptions.includes(kind)) exceptions.push(kind)
  }
  const input: V04ScoringInput = {
    log, incident, captures, handling, exteriorInspectedBeforeOpening: true, sealChecked: true,
    talliedPalletIds: Array.from({ length: incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
    pod: { type: exceptions.length ? 'qualified' : 'clean',
      record: { exceptions, affected, seal: incident.seal, actual: incident.count, expected: 12 } },
    notificationsSent: true, supervisorNotified: true, followUpCompleted: true,
  }
  return input
}
const linkedTruck = () => findTruck(t => causal(t.incidentLinks[0]?.relationshipType) && t.incidentLinks.length === 1, ['side_perforation'])
const full = { exterior_seal: 15, original_photos: 25, causal_link: 10, tally: 10, carton_handling: 15, pod: 10, eir: 10, reporting: 5 }

describe('v0.4 EIR', () => {
  const setup = () => {
    const { log } = perfect(linkedTruck())
    return { log, damage: log.containerDamages[0], photo: log.evidence[0].photoId, doc: createEmptyV04EventLog(linkedTruck()).eir as ManagedEirDocument }
  }

  it('fills truck data, supports several notations and accepts only real photos from this truck', () => {
    const { log, damage, photo, doc } = setup()
    const foreign = { ...log.evidence[0], photoId: photoIdFor(shiftId, 3, 1), truckIndex: 3, truckId: 'TRUCK-003' }
    const context = { ...log, evidence: [...log.evidence, foreign], recordedAt: '2027-01-01T06:00:00.000Z' }
    let d = addEirNotation(doc, noteFor(damage, [photo, foreign.photoId, photoIdFor(shiftId, 2, 999)]), context)
    d = addEirNotation(d, noteFor(damage, []), context)
    expect(d.notations).toHaveLength(2)
    expect(d.notations[0]).toMatchObject({ truckId: 'TRUCK-002', containerNumber: log.containerNumber,
      recordedAt: '2027-01-01T06:00:00.000Z', photoIds: [photo] })
    d = updateEirNotation(d, d.notations[1].eirNotationId, { photoIds: [photo, foreign.photoId] }, [photo, foreign.photoId])
    expect(d.notations[1].photoIds).toEqual([photo])
    expect(validateEventLog({ ...log, eir: d })).toEqual({ ok: true, errors: [] })
  })

  it('bumps the version and withdraws confirmation on every add, edit and removal', () => {
    const { log, damage, photo, doc } = setup()
    const first = addEirNotation(doc, noteFor(damage, [photo]), log)
    expect(first.documentVersion).toBe(doc.documentVersion + 1)
    const signed = requestDriverConfirmation(addEirNotation(first, noteFor(damage, []), log), 'confirmed')
    const [a, b] = signed.notations.map(n => n.eirNotationId)
    for (const d of [addEirNotation(signed, noteFor(damage, []), log),
      updateEirNotation(signed, a, { observation: 'Revised' }, [photo]), removeEirNotation(signed, b)]) {
      expect(d.documentVersion).toBe(signed.documentVersion + 1)
      expect(d.driverConfirmation).toBe('pending')
      expect(d.notations.every(n => n.driverConfirmation === 'pending')).toBe(true)
      expect(d.notations[0].signatureInvalidated).toBe(true)
    }
  })

  it('warns on an incomplete EIR but hard blocks only unsafe release', () => {
    const { log, damage, photo, doc } = setup()
    const release = (d: ManagedEirDocument, over = {}) => canReleaseEmptyContainer({
      doc: d, expectedContainerDamages: [damage], safetyStopActive: false, safetyStopCleared: false, unsafeCartonBlockingAisle: false, ...over })
    expect(release(doc)).toMatchObject({ allowed: true, eirComplete: false })
    expect(release(doc).warnings).toHaveLength(1)
    const noted = addEirNotation(doc, noteFor(damage, [photo]), log)
    const refuse = (validPhotoIds: string[]) => requestDriverConfirmation(noted, 'refused',
      { reason: 'Disputes wording', supervisorNotified: true, substituteEvidenceIds: [photoIdFor(shiftId, 2, 999), photo], validPhotoIds })
    expect(refuse([photo]).substituteEvidenceIds).toEqual([photo])
    expect(release(refuse([photo])).eirComplete).toBe(true)
    expect(release(refuse([])).warnings).toEqual(['handoff_incomplete'])
    expect(release(requestDriverConfirmation(noted, 'confirmed')).eirComplete).toBe(true)
    expect(release(noted, { safetyStopActive: true })).toMatchObject({ allowed: false, blockReasons: ['safety_stop_active'] })
    expect(release(noted, { safetyStopActive: true, safetyStopCleared: true }).allowed).toBe(true)
    expect(release(noted, { unsafeCartonBlockingAisle: true })).toMatchObject({ allowed: false, blockReasons: ['aisle_blocked'] })
  })
})

describe('v0.4 scoring', () => {
  it('gives 100 for a correct playthrough of normal and abnormal arrivals', () => {
    const normal = scoreV04Truck(perfect(findTruck(t => !t.incident.anomalies.length)))
    expect(normal).toMatchObject({ score: 100, breakdown: full })
    const failures: string[] = []
    for (let seed = 0; seed < 500; seed++) {
      const r = scoreV04Truck(perfect(make(seed)))
      if (r.score !== 100) failures.push(seed + ': ' + JSON.stringify(r.breakdown))
    }
    expect(failures).toEqual([])
  })

  it('withholds the causal points that depend on evidence', () => {
    const points = (edit: (a: V04EventLog['playerAssessments'][number]) => void) => {
      const input = perfect(linkedTruck())
      edit(input.log.playerAssessments[0])
      return scoreV04Truck(input).breakdown.causal_link
    }
    expect(points(() => {})).toBe(10)
    expect(points(a => { a.citedPhotoIds = [] })).toBe(7)
    expect(points(a => { a.judgement = 'no_clear_relation' })).toBe(6)
    expect(points(a => { a.palletIds = [] })).toBe(6)
  })

  it('deducts each carton handling failure once', () => {
    const points = (over: object) => {
      const input = perfect(linkedTruck())
      for (const id of Object.keys(input.handling!)) Object.assign(input.handling![id]!, over)
      return scoreV04Truck(input).breakdown.carton_handling
    }
    expect(points({ dropped: true })).toBe(10)
    expect(points({ dropped: true, carriedSafely: false })).toBe(10)
    expect(points({ mixedIntoAccepted: true })).toBe(0)
    expect(points({ mixedIntoAccepted: true, fullyInsideHold: false, dropped: true })).toBe(0)
  })

  it('scores EIR parts and never penalises a properly handled refusal', () => {
    const points = (edit: (doc: ManagedEirDocument, photo: string) => ManagedEirDocument) => {
      const input = perfect(linkedTruck())
      input.log.eir = edit(input.log.eir, input.log.evidence[0].photoId)
      return scoreV04Truck(input).breakdown.eir
    }
    const patch = (over: object) => (doc: ManagedEirDocument) => ({ ...doc, notations: doc.notations.map(n => ({ ...n, ...over })) })
    expect(points(patch({ location: 'roof' }))).toBe(7)
    expect(points(patch({ damageType: 'seal_damage' }))).toBe(8)
    expect(points(patch({ photoIds: [] }))).toBe(8)
    expect(points(patch({ recordedBeforeRelease: false }))).toBe(9)
    const refuse = (details: object) => (doc: ManagedEirDocument, photo: string) => requestDriverConfirmation(doc, 'refused',
      { reason: 'Disputes wording', supervisorNotified: true, substituteEvidenceIds: [photo], validPhotoIds: [photo], ...details })
    expect(points(refuse({}))).toBe(10)
    expect(points(refuse({ supervisorNotified: false }))).toBeLessThan(10)
  })

  it('deducts only confirmation points when a timely EIR lacks driver confirmation', () => {
    const input = perfect(linkedTruck())
    const doc = input.log.eir as ManagedEirDocument
    const photo = input.log.evidence[0].photoId
    const n = doc.notations[0]
    input.log.eir = updateEirNotation(doc, n.eirNotationId, { observation: 'Revised observation' }, [photo])
    expect(scoreV04Truck(input).breakdown.eir).toBe(8)
    expect(scoreV04Truck(input).debriefCards.map(c => c.id)).not.toContain('release_without_eir')

    for (const outcome of ['unavailable', 'refused'] as const) {
      const details = { reason: 'Signature could not be obtained', unavailableTime: '2027-01-01 15:30 UTC+8', supervisorNotified: true,
        substituteEvidenceIds: [photo], validPhotoIds: [photo] }
      const scored = (over: object) => {
        input.log.eir = requestDriverConfirmation(doc, outcome, { ...details, ...over })
        return scoreV04Truck(input).breakdown.eir
      }
      expect(scored({})).toBe(10)
      expect(scored({ reason: '' })).toBe(8)
      expect(scored({ substituteEvidenceIds: [] })).toBe(8)
      expect(scored({ supervisorNotified: false })).toBe(8)
    }

    const late = { ...doc, releasedAt: '2027-01-01T07:00:00.000Z' }
    input.log.eir = updateEirNotation(late, n.eirNotationId, { observation: 'Recorded after release' }, [photo])
    expect(scoreV04Truck(input).breakdown.eir).toBe(7)
  })

  it('explains independent cargo damage alongside container damage', () => {
    const independent = findTruck(t => t.containerDamages.length > 0 && t.incidentLinks.some(l =>
      l.affectedCartonIds.length > 0 && (l.relationshipType === 'none' || l.relationshipType === 'unrelated_coincident')))
    const card = scoreV04Truck(perfect(independent)).debriefCards.find(c => c.id === 'independent_cargo_damage')
    expect(card?.['zh-TW']).toContain('獨立於貨櫃異常')
    expect(card?.en).toContain('independently')
    expect(JSON.stringify(card)).not.toMatch(/[\u2013\u2014]/)
    for (const t of [linkedTruck(), findTruck(t => !t.incident.anomalies.length)]) {
      expect(scoreV04Truck(perfect(t)).debriefCards.map(c => c.id)).not.toContain('independent_cargo_damage')
    }
  })

  it('accepts true equipment observations on the POD but not invented ones', () => {
    const points = (extra: Anomaly) => {
      const input = perfect(linkedTruck())
      input.pod!.record.exceptions.push(extra)
      return scoreV04Truck(input).breakdown.pod
    }
    expect(points('side_perforation')).toBe(10)
    expect(points('roof_perforation')).toBe(0)
  })

  it('shows the release card only for unnoted damage, with cautious Traditional Chinese wording', () => {
    const release = (t: V04GeneratedTruck) => {
      const input = perfect(t)
      input.log.eir = { ...createEmptyV04EventLog(t).eir, releasedAt: '2027-01-01T07:00:00.000Z', releasedWithoutNotation: true }
      Object.assign(input, { exteriorInspectedBeforeOpening: false, prematureCausationClaim: true })
      for (const h of Object.values(input.handling!)) Object.assign(h!, { firstMoveSequence: 1, mixedIntoAccepted: true })
      return scoreV04Truck(input).debriefCards
    }
    const cards = release(linkedTruck())
    expect(cards).toHaveLength(6)
    const text = cards.find(c => c.id === 'release_without_eir')!['zh-TW']
    expect(text).toContain('可能')
    expect(text).toContain('尚待確認')
    expect(cards.find(c => c.id === 'spatial_disclaimer')!['zh-TW']).toMatch(/不等於證明肇因或責任/)
    const undamaged = release(findTruck(t => !t.incident.anomalies.length))
    expect(undamaged.map(c => c.id)).not.toContain('release_without_eir')
    // Dashes only: tests/i18n-redlines.test.ts scans all sources for simplified forms.
    expect(JSON.stringify([cards, EIR_PRESET_PHRASES])).not.toMatch(/[\u2013\u2014]/)
  })
})

describe('v0.4 Phase 2 spec decisions', () => {
  it('Decision 1: driver unavailable requires reason, time, supervisor notice and valid substitute photos for zero deduction', () => {
    const truck = generateV04Truck({ shiftId: 'dec', truckIndex: 1, seed: 3, fixture: ['roof_perforation'] })
    const log = createEmptyV04EventLog(truck)
    const dmg = log.containerDamages[0]!
    const photo = {
      shiftId: log.shiftId, truckIndex: log.truckIndex, truckId: log.truckId, seed: log.seed,
      generatorVersion: log.generatorVersion, recordedAt: '2027-01-01T08:00:00.000Z', simTime: 10, sequence: 5,
      photoId: log.shiftId + '-' + log.truckIndex + '-p1',
      storageKey: log.shiftId + '/' + log.truckIndex + '/photo/' + log.shiftId + '-' + log.truckIndex + '-p1',
      kind: 'container_damage_detail' as const, palletIds: [], cartonIds: [], containerDamageIds: [dmg.containerDamageId],
      stage: 'pre_door' as const, incidentIds: [], evidenceTargetIds: [dmg.containerDamageId], originalState: true,
    }
    log.evidence.push(photo)
    log.eir = addEirNotation(log.eir, {
      location: 'roof', zone: dmg.zone, heightBand: dmg.heightBand, damageType: 'puncture_or_rust_through',
      observation: 'Roof hole noted.', containerDamageId: dmg.containerDamageId, photoIds: [photo.photoId],
    }, log)

    // Missing unavailableTime => loses confirmation 2 points
    log.eir = requestDriverConfirmation(log.eir, 'unavailable', {
      reason: 'Driver left gate before inspection',
      supervisorNotified: true,
      substituteEvidenceIds: [photo.photoId],
      validPhotoIds: [photo.photoId],
    })
    const missingTime = scoreV04Truck({
      log, incident: truck.incident, exteriorInspectedBeforeOpening: true, sealChecked: true,
      talliedPalletIds: Array.from({ length: truck.incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
      pod: { type: 'clean', record: { exceptions: [] } },
    })
    expect(missingTime.breakdown.eir).toBe(8)

    // With unavailableTime => full 10/10 EIR (zero deduction)
    log.eir = requestDriverConfirmation(log.eir, 'unavailable', {
      reason: 'Driver left gate before inspection',
      unavailableTime: '2027-01-01 15:40 UTC+8',
      supervisorNotified: true,
      substituteEvidenceIds: [photo.photoId],
      validPhotoIds: [photo.photoId],
    })
    const complete = scoreV04Truck({
      log, incident: truck.incident, exteriorInspectedBeforeOpening: true, sealChecked: true,
      talliedPalletIds: Array.from({ length: truck.incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
      pod: { type: 'clean', record: { exceptions: [] } },
    })
    expect(complete.breakdown.eir).toBe(10)
  })

  it('Decision 2: EIR timely 1 point depends only on pre-release notation, not driver confirmation (pending loses only 2 pts)', () => {
    const truck = generateV04Truck({ shiftId: 'dec2', truckIndex: 1, seed: 3, fixture: ['roof_perforation'] })
    const log = createEmptyV04EventLog(truck)
    const dmg = log.containerDamages[0]!
    const photo = {
      shiftId: log.shiftId, truckIndex: log.truckIndex, truckId: log.truckId, seed: log.seed,
      generatorVersion: log.generatorVersion, recordedAt: '2027-01-01T08:00:00.000Z', simTime: 10, sequence: 5,
      photoId: log.shiftId + '-' + log.truckIndex + '-p1',
      storageKey: log.shiftId + '/' + log.truckIndex + '/photo/' + log.shiftId + '-' + log.truckIndex + '-p1',
      kind: 'container_damage_detail' as const, palletIds: [], cartonIds: [], containerDamageIds: [dmg.containerDamageId],
      stage: 'pre_door' as const, incidentIds: [], evidenceTargetIds: [dmg.containerDamageId], originalState: true,
    }
    log.evidence.push(photo)
    log.eir = addEirNotation(log.eir, {
      location: 'roof', zone: dmg.zone, heightBand: dmg.heightBand, damageType: 'puncture_or_rust_through',
      observation: 'Roof hole noted before release.', containerDamageId: dmg.containerDamageId, photoIds: [photo.photoId],
    }, log)
    // Driver confirmation remains pending, notation was recordedBeforeRelease = true
    const report = scoreV04Truck({
      log, incident: truck.incident, exteriorInspectedBeforeOpening: true, sealChecked: true,
      talliedPalletIds: Array.from({ length: truck.incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
      pod: { type: 'clean', record: { exceptions: [] } },
    })
    // 3 (loc) + 2 (type) + 2 (photo) + 0 (pending confirm) + 1 (timely pre-release) = 8
    expect(report.breakdown.eir).toBe(8)
  })

  it('Decision 3: coincidental water damage settlement explains why it was judged unrelated', () => {
    const truck = generateV04Truck({ shiftId: 'dec3', truckIndex: 1, seed: 3, fixture: ['roof_perforation', 'water_ingress'] })
    const log = createEmptyV04EventLog(truck)
    // Force an unrelated coincident wet carton + roof hole link to test the settlement explanation directly
    const wetCarton = log.cartons.find(c => c.appearance === 'wet') ?? log.cartons[0]!
    wetCarton.appearance = 'wet'
    log.incidentLinks.push({
      shiftId: log.shiftId, truckIndex: log.truckIndex, truckId: log.truckId, seed: log.seed,
      generatorVersion: log.generatorVersion, recordedAt: '2027-01-01T08:00:00.000Z', simTime: 0, sequence: 99,
      incidentId: log.shiftId + '-' + log.truckIndex + '-i99',
      containerDamageId: log.containerDamages[0]?.containerDamageId ?? null,
      localPosition: { x: 0, y: 1, z: 0 }, damageDirection: [0, -1, 0],
      affectedPalletIds: [wetCarton.palletId], affectedCartonIds: [wetCarton.cartonId],
      evidenceTargetIds: [wetCarton.cartonId], relationshipType: 'unrelated_coincident', confidence: 'insufficient',
    })
    const report = scoreV04Truck({
      log, incident: truck.incident, exteriorInspectedBeforeOpening: true, sealChecked: true,
      talliedPalletIds: Array.from({ length: truck.incident.count }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
      pod: { type: 'clean', record: { exceptions: [] } },
    })
    const card = report.debriefCards.find(c => c.id === 'coincidental_water_unrelated')
    expect(card).toBeDefined()
    expect(card!['zh-TW']).toContain('不吻合')
    expect(card!.en).toContain('does not match')
  })
})
