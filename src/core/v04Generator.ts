import {
  V04_CONTRACT_VERSION, cartonKeyFor, containerDamageIdFor, incidentIdFor, truckIdFor,
  type CartonAppearance, type CartonRecord, type ContainerDamageRecord,
  type ContainerLocalPosition, type IncidentLink, type IndicatorKind, type IndicatorState,
  type PalletId, type PalletRow, type RecordLink, type V04EventLog,
} from '../contracts/v04EventLog'
import { generateIncident, type Incident } from './incidentGenerator'
import type { Anomaly } from './incidentRules'

export interface V04Carton extends CartonRecord {
  shippingMark: string
  heavy: boolean
  indicatorKind: IndicatorKind
  indicatorState: IndicatorState
  originalPalletId: PalletId
  originalSlot: number
  labelReadableAtOrigin: boolean
  labelOccludedAtOrigin: boolean
  handlingState: CartonRecord['current']['state']
}

type Source = 'roof_hole' | 'side_rust_through' | 'door_gasket'
export interface V04GeneratedTruck {
  incident: Incident
  containerDamages: ContainerDamageRecord[]
  cartons: V04Carton[]
  incidentLinks: IncidentLink[]
  requiresSafetyStop: boolean
  safetyStopReason?: string
  hasUnrelatedCoincident: boolean
  waterPoints: (ContainerLocalPosition & { palletId: PalletId; source: Source })[]
  lightBeams: (ContainerLocalPosition & { targetPalletId: PalletId })[]
}

const rules = {
  side_panel_impact: [65, ['shifted', 'tilted', 'crushed']],
  corner_post_deformation: [50, ['shifted', 'torn']],
  door_frame_deformation: [45, ['shifted', 'crushed']],
  bottom_rail_deformation: [40, ['shifted', 'tilted']],
  roof_puncture: [75, ['wet']],
  side_panel_rust_through: [65, ['wet']],
  door_seal_damage: [70, ['wet']],
} as const
type Kind = keyof typeof rules
const sources: Partial<Record<Kind, Source>> = {
  roof_puncture: 'roof_hole', side_panel_rust_through: 'side_rust_through', door_seal_damage: 'door_gasket',
}
const equipment: Partial<Record<Anomaly, Kind>> = {
  roof_perforation: 'roof_puncture', side_perforation: 'side_panel_rust_through', gasket_aging: 'door_seal_damage',
}
const impacts = ['side_panel_impact', 'corner_post_deformation', 'door_frame_deformation', 'bottom_rail_deformation'] as const
const cargo: Partial<Record<Anomaly, CartonAppearance>> = {
  pallet_shifted: 'shifted', carton_crushed: 'crushed', water_ingress: 'wet', water_wet: 'wet',
}

export function generateV04Truck(params: {
  shiftId: string; truckIndex: number; seed: number; generatorVersion?: number; fixture?: Anomaly[]; cartonCount?: number
}): V04GeneratedTruck {
  const { shiftId, truckIndex, seed, generatorVersion = 1 } = params
  const incident = generateIncident(seed, generatorVersion, params.fixture)
  // Independent stream. The original cohort selection and manifest are never re-rolled.
  let state = (seed ^ Math.imul(generatorVersion, 0x85ebca6b)) >>> 0
  function draw(limit: number) {
    state = (state + 0x9e3779b9) >>> 0
    let v = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    v = Math.imul(v ^ (v >>> 15), 0x735a2d97)
    return Math.floor(((v ^ (v >>> 15)) >>> 0) * limit / 4294967296)
  }
  const pick = <T>(items: readonly T[]): T => items[draw(items.length)]!
  let sequence = 0
  const record = (): RecordLink => ({
    shiftId, truckIndex, seed, generatorVersion, truckId: truckIdFor(truckIndex),
    recordedAt: '1970-01-01T00:00:00.000Z', simTime: 0, sequence: ++sequence,
  })
  const size = Number.isFinite(params.cartonCount) ? Math.max(16, Math.min(32, Math.trunc(params.cartonCount!))) : 16 + draw(17)
  const cartons = Array.from({ length: size }, (_, i): V04Carton => {
    const slot = i % incident.count
    const row = (1 + Math.floor(slot / 2)) as PalletRow
    const palletId = 'P' + String(slot + 1).padStart(2, '0')
    const cartonId = 'CTN-' + String(i + 1).padStart(3, '0')
    const stackLevel = Math.floor(i / incident.count)
    const localPosition = { x: slot % 2 ? 0.6 : -0.6, y: 0.4 + stackLevel * 0.55, z: 2 * row - 7 }
    const weightKg = 6 + draw(31)
    const kind = pick(['none', 'tilt', 'shock'] as const)
    const status = kind === 'none' ? 'not_applicable' : 'normal'
    const marks = incident.manifest.reference + '/' + palletId
    const occluded = draw(4) === 0
    return {
      ...record(), cartonId, cartonKey: cartonKeyFor(shiftId, truckIndex, cartonId), palletId,
      productName: pick(['Pump assembly', 'Control unit', 'Bearing set', 'Valve kit']),
      serial: incident.number + '/' + cartonId, marks, shippingMark: marks, weightKg,
      heavy: weightKg > 25, handCarryAllowed: weightKg <= 25, appearance: 'normal',
      indicator: { kind, state: status }, indicatorKind: kind, indicatorState: status,
      origin: { palletId, row, side: slot % 2 ? 'right' : 'left', localPosition, stackLevel },
      originalPalletId: palletId, originalSlot: stackLevel, labelOccludedAtOrigin: occluded, labelReadableAtOrigin: !occluded,
      current: { state: 'on_pallet', palletId, localPosition: { ...localPosition } }, handlingState: 'on_pallet', incidentIds: [],
    }
  })
  const truck: V04GeneratedTruck = {
    incident, cartons, containerDamages: [], incidentLinks: [], waterPoints: [], lightBeams: [],
    requiresSafetyStop: false, hasUnrelatedCoincident: false,
  }
  function link(targets: V04Carton[], appearance: CartonAppearance, damage?: ContainerDamageRecord, unrelated = false) {
    const incidentId = incidentIdFor(shiftId, truckIndex, truck.incidentLinks.length + 1)
    const pos = damage?.localPosition ?? targets[0]!.origin.localPosition
    const wet = appearance === 'wet'
    const id = damage?.containerDamageId
    const relation = unrelated ? 'unrelated_coincident' : !id || !targets.length ? 'none' : wet ? 'water_ingress' : 'impact'
    const ids = targets.map(c => c.cartonId)
    truck.incidentLinks.push({
      ...record(), incidentId, containerDamageId: relation === 'none' ? null : id ?? null,
      localPosition: { ...pos }, damageDirection: wet ? [0, -1, 0] : damage?.face === 'door_frame' ? [0, 0, -1] : [-Math.sign(pos.x), 0, 0],
      affectedCartonIds: ids, affectedPalletIds: [...new Set(targets.map(c => c.palletId))],
      evidenceTargetIds: id ? [id, ...ids] : ids, relationshipType: relation,
      confidence: unrelated || relation === 'none' ? 'insufficient' : 'probable',
    })
    for (const c of targets) {
      c.incidentIds.push(incidentId)
      c.appearance = appearance
      if ((c.indicator.kind === 'shock' && ['crushed', 'torn'].includes(appearance)) ||
          (c.indicator.kind === 'tilt' && ['shifted', 'tilted'].includes(appearance))) {
        c.indicator.state = c.indicatorState = 'triggered'
      }
    }
  }

  // When several anomalies hit one slot, relocate a spare top carton during layout
  // so one observation cannot overwrite another. Keep every occupied pallet populated.
  function available(candidates: V04Carton[], reserved: V04Carton[] = []) {
    const unused = candidates.filter(c => !c.incidentIds.length)
    if (unused.length) return pick(unused)
    const base = pick(candidates)
    const spare = cartons.slice().reverse().find(c => !reserved.includes(c) && !c.incidentIds.length && c.origin.stackLevel > 0 &&
      !cartons.some(other => other.palletId === c.palletId && other.origin.stackLevel > c.origin.stackLevel))
    if (!spare) return base
    const level = cartons.filter(c => c.palletId === base.palletId).length
    const localPosition = { ...base.origin.localPosition, y: 0.4 + 0.55 * level }
    spare.palletId = spare.originalPalletId = base.palletId
    spare.originalSlot = level
    spare.marks = spare.shippingMark = base.marks
    spare.origin = { ...base.origin, stackLevel: level, localPosition }
    spare.current = { state: 'on_pallet', palletId: base.palletId, localPosition: { ...localPosition } }
    return spare
  }

  // Reserve the legacy cargo observations first, including every pallet in a wet group.
  const kinds: Kind[] = []
  for (const anomaly of incident.anomalies) {
    const kind = equipment[anomaly]
    if (kind) kinds.push(kind)
    const appearance = cargo[anomaly]
    if (!appearance) continue
    const targets: V04Carton[] = []
    for (const id of incident.affected[anomaly] ?? [pick(cartons).palletId]) {
      targets.push(available(cartons.filter(c => c.palletId === id), targets))
    }
    link(targets, appearance)
    if (appearance !== 'wet' && draw(2)) kinds.push(pick(impacts))
  }

  for (const kind of kinds) {
    const source = sources[kind]
    const door = kind === 'door_frame_deformation' || source === 'door_gasket'
    const corner = kind === 'corner_post_deformation'
    const rail = kind === 'bottom_rail_deformation'
    const last = Math.ceil(incident.count / 2)
    const adjacent = cartons.filter(c => door ? c.origin.row === last : !corner || c.origin.row === 1 || c.origin.row === last)
    const target = available(adjacent)
    const { row, localPosition: p } = target.origin
    const roof = source === 'roof_hole'
    const x = roof ? p.x : Math.sign(p.x) * 1.18
    const z = door ? 6 : corner ? (row === 1 ? -6 : 6) : p.z
    const y = roof ? 2.4 : rail ? 0.1 : source ? 1.9 : p.y
    const severity = pick(['minor', 'moderate', 'severe'] as const)
    const safetyPause = severity === 'severe' && (corner || rail || kind === 'door_frame_deformation')
    const damage: ContainerDamageRecord = {
      ...record(), containerDamageId: containerDamageIdFor(shiftId, truckIndex, truck.containerDamages.length + 1),
      containerNumber: incident.number, kind,
      face: roof ? 'roof' : corner ? 'corner_post' : rail ? 'bottom_rail' : source === 'door_gasket' ? 'door_seal'
        : door ? 'door_frame' : x < 0 ? 'left_side' : 'right_side',
      zone: z < -2 ? 'front' : z > 2 ? 'rear' : 'middle', heightBand: y < 0.8 ? 'low' : y < 1.6 ? 'middle' : 'high',
      localPosition: { x, y, z }, severity, inspection: 'observed', safetyPause, photoIds: [],
    }
    truck.containerDamages.push(damage)
    if (safetyPause) {
      truck.requiresSafetyStop = true
      truck.safetyStopReason ??= kind
    }
    const [chance, appearances] = rules[kind]
    if (roof || source === 'side_rust_through') truck.lightBeams.push({ x, y, z, targetPalletId: target.palletId })
    if (draw(100) < chance) {
      link([target], pick<CartonAppearance>(appearances), damage)
      if (source) {
        truck.waterPoints.push({ x, y, z, source, palletId: target.palletId },
          { x: p.x, y: 0, z: p.z, source, palletId: target.palletId })
      }
    } else {
      const distant = cartons.filter(c => !c.incidentIds.length && Math.abs(c.origin.row - row) >= 3)
      if (distant.length && draw(4) === 0) {
        link([pick(distant)], source ? 'crushed' : 'wet', damage, true)
        truck.hasUnrelatedCoincident = true
      } else link([], 'normal', damage)
    }
  }
  return truck
}

export function createEmptyV04EventLog(truck: V04GeneratedTruck, recordedAt?: string): V04EventLog {
  const { shiftId, truckIndex, truckId, seed, generatorVersion } = truck.cartons[0]!
  const containerNumber = truck.incident.number
  const { cartons, containerDamages, incidentLinks } = structuredClone({
    cartons: truck.cartons, containerDamages: truck.containerDamages, incidentLinks: truck.incidentLinks,
  })
  if (recordedAt !== undefined) {
    if (!Number.isFinite(Date.parse(recordedAt))) throw new RangeError('Invalid recording time')
    for (const row of [...cartons, ...containerDamages, ...incidentLinks]) row.recordedAt = recordedAt
  }
  return {
    contractVersion: V04_CONTRACT_VERSION, shiftId, truckIndex, truckId, seed, generatorVersion, containerNumber,
    cartons, containerDamages, incidentLinks, evidence: [], playerAssessments: [], events: [],
    eir: { shiftId, truckIndex, truckId, containerNumber, documentVersion: 1, notations: [], releasedWithoutNotation: false },
  }
}
