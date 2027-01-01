import { FixedStep } from '../core/fixed-timestep'

export type RapierModule = typeof import('@dimforge/rapier3d')
export type EngineMode = 'rapier' | 'fallback'

/** Loads Rapier. Resolves to null on any failure or after timeoutMs, never rejects. */
export async function loadRapier(options: { simulateFailure?: boolean; timeoutMs?: number } = {}): Promise<RapierModule | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (options.simulateFailure || new URLSearchParams(globalThis.location?.search).get('physics') === 'fail') return null
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.timeoutMs ?? 10_000)
    })
    const load = import('@dimforge/rapier3d')
    return await Promise.race([load, timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export interface Vec3 { x: number; y: number; z: number }
export interface Box { position: Vec3; size: readonly [number, number, number] }
export interface CartonSpec extends Box { cartonId: string; palletId: string; weightKg: number }
export interface Zone { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Zones { hold: Zone; accepted: Zone; aisle: Zone }

export interface PhysicsOptions {
  count?: number
  cartons?: readonly CartonSpec[]
  solids?: readonly Box[]
  zones?: Zones
  simulateFailure?: boolean
  timeoutMs?: number
}
export interface PlacementPreview extends Vec3 {
  valid: boolean
  reason: 'ok' | 'blocked' | 'out_of_reach' | 'aisle_blocked' | 'unstable'
  inHoldZone: boolean
  inAcceptedZone: boolean
  overlapsAisle: boolean
}
export type GrabResult = { ok: true } | {
  ok: false
  reason: 'heavy' | 'unstable_stack' | 'fallback' | 'not_found' | 'already_carrying'
}
interface CartonState extends CartonSpec { heavy: boolean; velocity: Vec3; sleeping: boolean }
interface DropEvent { cartonId: string; impactSpeed: number; position: Vec3 }
interface CarryTarget { player: Vec3; goal: Vec3 }
export interface PhysicsSnapshot {
  cartons: CartonState[]
  carriedCartonId: string | null
  target: CarryTarget | null
  dropEvents: DropEvent[]
}

const zero = { x: 0, y: 0, z: 0 }
const carryHeight = 2.05
const impactThreshold = 4 // m/s
const skin = 0.002
const zones: Zones = {
  hold: { minX: 2.3, maxX: 4.5, minZ: -1.6, maxZ: 1.6 },
  accepted: { minX: -4.5, maxX: -2.3, minZ: -1.6, maxZ: 1.6 },
  aisle: { minX: -4.9, maxX: 4.9, minZ: 2, maxZ: 3.5 },
}
function box(x: number, y: number, z: number, ...size: Box['size']): Box {
  return { position: { x, y, z }, size }
}
const solids = [
  box(0, -0.1, 0, 10, 0.2, 10),
  ...[-1, 1].flatMap(side => [
    box(5 * side, 1.5, 0, 0.2, 3, 10),
    box(0, 1.5, 5 * side, 10, 3, 0.2),
    box(1.3 * side, 1.5, -2.5, 0.1, 3, 4.8),
    box(0.56 * side, 0.08, -1, 1.1, 0.16, 1.3),
  ]),
  box(0, 1.5, -4.8, 2.6, 3, 0.1),
]
function manifest(count: number): CartonSpec[] {
  return Array.from({ length: Math.max(16, Math.min(32, Math.trunc(count) || 16)) }, (_, i) => ({
    cartonId: 'CTN-' + String(i + 1).padStart(3, '0'),
    palletId: i % 4 < 2 ? 'P01' : 'P02',
    weightKg: i % 8 === 7 ? 28 : 12,
    ...box((i % 4 - 1.5) * 0.54, 0.36 + Math.floor(i / 8) * 0.4,
      -1 + (i % 8 < 4 ? -0.29 : 0.29), 0.48, 0.4, 0.56),
  }))
}

function footprint({ position: p, size: [w, , d] }: Box): Zone {
  return { minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2 }
}
function overlaps(a: Zone, b: Zone) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
}
function inside(a: Zone, b: Zone) {
  return a.minX > b.minX && a.maxX < b.maxX && a.minZ > b.minZ && a.maxZ < b.maxZ
}
// Equal-sized cartons may be stacked flush. Allow for Rapier float32 rounding.
function supported(area: Zone, surface: Box | CartonState) {
  const base = footprint(surface)
  const tolerance = 1e-5
  return area.minX >= base.minX - tolerance && area.maxX <= base.maxX + tolerance &&
    area.minZ >= base.minZ - tolerance && area.maxZ <= base.maxZ + tolerance &&
    (!('velocity' in surface) || speed(surface.velocity) < 0.05)
}
function speed(v: Vec3) { return Math.hypot(v.x, v.y, v.z) }
function top(b: Box) { return b.position.y + b.size[1] / 2 }
const axes = ['x', 'y', 'z'] as const

// Locked rotations make a swept AABB exact. Clip each axis against the entire
// path, including thin walls between the current pose and the next one.
function sweep(c: Box, goal: Vec3, obstacles: Box[]) {
  const p = { ...c.position }
  for (const i of [1, 0, 2]) {
    const axis = axes[i]
    let delta = Math.max(-0.075, Math.min(0.075, goal[axis] - p[axis]))
    const sign = Math.sign(delta)
    if (!sign) continue
    for (const b of obstacles) {
      const distance = sign * (b.position[axis] - p[axis])
      if (distance <= 0) continue
      const gap = distance - (c.size[i] + b.size[i]) / 2
      if (gap >= Math.abs(delta) + skin) continue
      if (axes.some((a, j) => j !== i &&
        Math.abs(b.position[a] - p[a]) >= (c.size[j] + b.size[j]) / 2)) continue
      delta = sign * Math.max(0, gap - skin)
    }
    p[axis] += delta
  }
  return p
}

export class CartonPhysics {
  private clock = new FixedStep()
  private world?: import('@dimforge/rapier3d').World
  private bodies = new Map<string, import('@dimforge/rapier3d').RigidBody>()
  private cartons: CartonState[]
  private held: CartonState | null = null
  private target: CarryTarget | null = null
  private events: DropEvent[] = []
  readonly zones: Zones
  readonly solids: readonly Box[]

  static async create(options: PhysicsOptions = {}) {
    return new CartonPhysics(await loadRapier(options), options)
  }

  private constructor(private R: RapierModule | null, options: PhysicsOptions) {
    this.zones = options.zones ?? zones
    this.solids = options.solids ?? solids
    this.cartons = structuredClone(options.cartons ?? manifest(options.count ?? 16)).map(c => ({
      ...c, heavy: c.weightKg > 25, velocity: { ...zero }, sleeping: !R,
    }))
    if (!R) return
    try {
      const world = this.world = new R.World({ x: 0, y: -9.81, z: 0 })
      world.timestep = 1 / 60
      for (const { position: p, size: [w, h, d] } of this.solids) {
        world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(p.x, p.y, p.z))
      }
      for (const { cartonId, position: p, size: [w, h, d], weightKg } of this.cartons) {
        const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
          .lockRotations().setCanSleep(true).setCcdEnabled(true))
        world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setMass(weightKg).setFriction(0.8), body)
        this.bodies.set(cartonId, body)
      }
    } catch {
      this.dispose()
    }
  }

  get mode(): EngineMode { return this.world ? 'rapier' : 'fallback' }
  get carriedCartonId() { return this.held?.cartonId ?? null }
  get carrySpeedMultiplier() { return this.held ? 0.65 : 1 }
  get dropCount() { return this.events.length }
  getCartons() { return structuredClone(this.cartons) }

  /** Hidden cartons must not block the player. Disabling the body removes its colliders from queries and contacts. */
  setCartonEnabled(cartonId: string, enabled: boolean) {
    const body = this.bodies.get(cartonId)
    if (!body || body.isEnabled() === enabled) return
    body.setEnabled(enabled)
  }
  private obstacles(): (Box | CartonState)[] { return [...this.solids, ...this.cartons.filter(c => c !== this.held)] }

  /** Move a carton that is still attached to its pallet to that pallet before it is carried away. */
  placeCartonAt(cartonId: string, position: { x: number; y: number; z: number }) {
    const c = this.cartons.find(b => b.cartonId === cartonId)
    if (!c) return
    c.position = { ...position }
    c.velocity = { ...zero }
    const body = this.bodies.get(cartonId)
    if (!body) return
    body.setEnabled(true)
    body.setTranslation(c.position, true)
    body.setLinvel(zero, true)
  }

  grab(cartonId: string): GrabResult {
    if (!this.world || !this.R) return { ok: false, reason: 'fallback' }
    if (this.held) return { ok: false, reason: 'already_carrying' }
    const c = this.cartons.find(b => b.cartonId === cartonId)
    if (!c) return { ok: false, reason: 'not_found' }
    if (c.heavy) return { ok: false, reason: 'heavy' }
    // Cartons still attached to a pallet are disabled and never rest on another carton.
    if (this.cartons.some(b => b !== c && (this.bodies.get(b.cartonId)?.isEnabled() ?? true) && overlaps(footprint(c), footprint(b)) &&
      Math.abs(b.position.y - b.size[1] / 2 - top(c)) < 0.025)) {
      return { ok: false, reason: 'unstable_stack' }
    }
    const body = this.bodies.get(cartonId)!
    body.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true)
    body.setLinvel(zero, true)
    c.velocity = { ...zero }
    c.sleeping = false
    this.held = c
    return { ok: true }
  }

  // Player Y is the elevation of the player's feet. Motion runs on fixed ticks.
  updateCarry(x: number, y: number, z: number, forwardX: number, forwardZ: number) {
    const length = Math.hypot(forwardX, forwardZ)
    if (this.held && length > 0 && [x, y, z, length].every(Number.isFinite)) {
      this.target = { player: { x, y, z }, goal: {
        x: x + 0.75 * forwardX / length, y: y + carryHeight, z: z + 0.75 * forwardZ / length,
      } }
    } else this.target = null
    return this.preview
  }

  get preview(): PlacementPreview {
    const c = this.held
    if (!c || !this.target) return { ...zero, valid: false, reason: 'blocked',
      inHoldZone: false, inAcceptedZone: false, overlapsAisle: false }
    const { goal, player } = this.target
    const { x, z } = c.position
    const area = footprint(c)
    const overlapsAisle = overlaps(area, this.zones.aisle)
    const surfaces = this.obstacles().filter(b =>
      overlaps(area, footprint(b)) && b.position.y - b.size[1] / 2 < top(c))
    const support = Math.max(...surfaces.map(top))
    const y = Number.isFinite(support) ? support + c.size[1] / 2 + skin : c.position.y
    let reason: PlacementPreview['reason'] = 'ok'
    if (Math.hypot(x - player.x, z - player.z) > 1.7) reason = 'out_of_reach'
    else if (Math.hypot(x - goal.x, z - goal.z) > 0.08 || y > c.position.y + 0.01 ||
      Math.abs(c.position.y - goal.y) > 0.08) reason = 'blocked'
    else if (overlapsAisle) reason = 'aisle_blocked'
    else if (!surfaces.some(b => Math.abs(top(b) - support) < 0.01 && supported(area, b))) reason = 'unstable'
    return { x, y, z, valid: reason === 'ok', reason, overlapsAisle,
      inHoldZone: inside(area, this.zones.hold), inAcceptedZone: overlaps(area, this.zones.accepted) }
  }

  place() {
    const c = this.held
    const p = this.preview
    if (!c || !this.R || !p.valid) return false
    const body = this.bodies.get(c.cartonId)!
    // A valid placement is lowered onto its support. Only uncontrolled falls in step() are drops.
    c.position = { x: p.x, y: p.y, z: p.z }
    c.velocity = { ...zero }
    body.setBodyType(this.R.RigidBodyType.Dynamic, true)
    body.setTranslation(c.position, true)
    body.setLinvel(zero, true)
    this.held = this.target = null
    return true
  }

  private recordDrop(c: CartonState, impactSpeed: number) {
    this.events.push({ cartonId: c.cartonId, position: { ...c.position }, impactSpeed })
  }

  advance(seconds: number) {
    this.clock.advance(seconds, () => this.step())
  }

  step() {
    if (!this.world) return
    if (this.held) {
      const c = this.held
      const goal = this.target?.goal ?? { ...c.position, y: carryHeight }
      const next = sweep(c, c.position.y < goal.y - skin ? { ...c.position, y: goal.y } : goal, this.obstacles())
      this.bodies.get(c.cartonId)!.setNextKinematicTranslation(next)
    }
    this.world.step()
    for (const c of this.cartons) {
      const body = this.bodies.get(c.cartonId)!
      const fallSpeed = -c.velocity.y
      c.position = { ...body.translation() }
      c.velocity = { ...body.linvel() }
      c.sleeping = body.isSleeping()
      if (c !== this.held && fallSpeed > impactThreshold && c.velocity.y > -0.5) this.recordDrop(c, fallSpeed)
    }
  }

  isFullyInHoldStable(cartonId: string) {
    const c = this.cartons.find(b => b.cartonId === cartonId)
    return !!c && c !== this.held && inside(footprint(c), this.zones.hold) &&
      !overlaps(footprint(c), this.zones.aisle) && speed(c.velocity) < 0.05
  }

  isInAcceptedZone(cartonId: string) {
    const c = this.cartons.find(b => b.cartonId === cartonId)
    return !!c && c !== this.held && overlaps(footprint(c), this.zones.accepted) && !overlaps(footprint(c), this.zones.hold)
  }

  snapshot(): PhysicsSnapshot {
    return structuredClone({ cartons: this.cartons, carriedCartonId: this.carriedCartonId,
      target: this.target, dropEvents: this.events })
  }

  /** Restore into the same truck manifest and static layout. */
  restore(snapshot: PhysicsSnapshot) {
    const snap = structuredClone(snapshot)
    const saved = new Map(snap.cartons.map(c => [c.cartonId, c]))
    if (saved.size !== this.cartons.length || this.cartons.some(c => !saved.has(c.cartonId))) return false
    this.clock = new FixedStep()
    this.events = snap.dropEvents
    this.held = this.world ? this.cartons.find(c => c.cartonId === snap.carriedCartonId) ?? null : null
    this.target = this.held ? snap.target : null
    for (const c of this.cartons) {
      const state = saved.get(c.cartonId)!
      c.position = state.position
      c.velocity = this.world ? state.velocity : { ...zero }
      c.sleeping = !this.world || state.sleeping
      const body = this.bodies.get(c.cartonId)
      if (!body || !this.R) continue
      const types = this.R.RigidBodyType
      body.setBodyType(c === this.held ? types.KinematicPositionBased : types.Dynamic, true)
      body.setTranslation(c.position, true)
      if (c === this.held) body.setNextKinematicTranslation(c.position)
      body.setLinvel(c.velocity, true)
      if (c.sleeping) body.sleep()
    }
    // Without an engine a carried carton would hang in mid-air, so rest it on what is below.
    const carried = this.world ? undefined : this.cartons.find(c => c.cartonId === snap.carriedCartonId)
    if (carried) {
      const below = this.obstacles().filter(b => b !== carried && overlaps(footprint(carried), footprint(b)) &&
        top(b) <= carried.position.y - carried.size[1] / 2 + skin)
      if (below.length) carried.position.y = Math.max(...below.map(top)) + carried.size[1] / 2 + skin
    }
    return true
  }

  dispose() {
    this.world?.free()
    this.world = undefined
    this.bodies.clear()
    this.held = this.target = null
    for (const c of this.cartons) {
      c.sleeping = true
      c.velocity = { ...zero }
    }
  }
}
