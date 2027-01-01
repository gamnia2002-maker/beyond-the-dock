// BEYOND THE DOCK v0.4 Phase 1 physics lab simulation (no DOM, no Three.js).
// Fixed 60 Hz stepping, Rapier dynamic cartons, kinematic grab/carry, placement preview.
import { FixedStep } from '../core/fixed-timestep'

export type RapierModule = typeof import('@dimforge/rapier3d-compat')
export type EngineMode = 'rapier' | 'fallback'
export type CartonState = 'on_pallet' | 'carried' | 'placed'
export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const WALK_SPEED = 2.35 // m/s, same as the production first-person controller
export const CARRY_SPEED_RATIO = 0.65
export const CARRY_SPEED = WALK_SPEED * CARRY_SPEED_RATIO
export const FIXED_DT = 1 / 60
export const cartonSize: Vec3 = { x: 0.48, y: 0.4, z: 0.56 }
export const palletHeight = 0.16
const HALF = { x: cartonSize.x / 2, y: cartonSize.y / 2, z: cartonSize.z / 2 }
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 }
const CARRY_DISTANCE = 0.75
const CARRY_HEIGHT = 1.95 // above a 4-layer stack (top face 1.76 m)
const PLAYER_RADIUS = 0.3
const GRAB_RANGE = 1.7
const SKIN = 0.012

// width, height, depth, x, y, z
export const boundaries: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [10, 0.2, 10, 0, -0.1, 0],
  [2.2, palletHeight, 1.3, 0, palletHeight / 2, 0],
  [10, 3, 0.2, 0, 1.5, -5],
  [0.2, 3, 10, -5, 1.5, 0],
  [10, 3, 0.2, 0, 1.5, 5],
  [0.2, 3, 10, 5, 1.5, 0],
]
// HOLD isolation area on the floor, right side of the dock.
export const holdArea = { minX: 2.3, maxX: 4.5, minZ: -1.6, maxZ: 1.6 }

export interface CartonSnapshot {
  id: string
  position: Vec3
  rotation: Quat
  sleeping: boolean
  state: CartonState
}
export interface PreviewState {
  visible: boolean
  valid: boolean
  position: Vec3
  reason: 'ok' | 'blocked' | 'out_of_reach' | 'none'
}
export interface PlayerState { x: number; z: number; yaw: number }

export function cartonId(index: number) {
  return 'CTN-' + String(index + 1).padStart(3, '0')
}

export function initialCartonPosition(index: number): Vec3 {
  const layer = Math.floor(index / 8)
  return {
    x: ((index % 4) - 1.5) * 0.5,
    y: palletHeight + (layer + 0.5) * cartonSize.y,
    z: ((Math.floor(index / 4) % 2) - 0.5) * 0.58,
  }
}

export function clampCartonCount(value: number) {
  return Number.isFinite(value) ? Math.max(16, Math.min(32, Math.trunc(value))) : 16
}

/** Loads Rapier. Resolves to null on any failure or after timeoutMs, never rejects. */
export async function loadRapier(options: { simulateFailure?: boolean; timeoutMs?: number } = {}): Promise<RapierModule | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (options.simulateFailure) throw new Error('Simulated initialization failure')
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), options.timeoutMs ?? 10_000)
    })
    const load = (async () => {
      const RAPIER = await import('@dimforge/rapier3d-compat')
      await RAPIER.init()
      return RAPIER
    })()
    return await Promise.race([load, timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

interface Carton {
  id: string
  body?: any
  collider?: any
  state: CartonState
  fallback: Vec3
}

export class LabSimulation {
  readonly mode: EngineMode
  readonly fixedDt = FIXED_DT
  stepCount = 0
  player: PlayerState = { x: 0, z: 2.6, yaw: 0 }
  heldId: string | null = null
  preview: PreviewState = { visible: false, valid: false, position: { x: 0, y: 0, z: 0 }, reason: 'none' }
  lastDrop: { id: string; valid: boolean; position: Vec3 } | null = null
  private world: any
  private cartons: Carton[] = []
  private shape: any
  private clock = new FixedStep()
  private input = { x: 0, z: 0 }
  private turn = 0
  private holdOffset: Vec3 = { x: 0, y: 0, z: 0 }
  private pendingCount: number | null = null
  distanceWalked = 0
  distanceCarried = 0

  constructor(private rapier: RapierModule | null, count = 16) {
    this.mode = rapier ? 'rapier' : 'fallback'
    if (rapier) {
      this.world = new rapier.World({ x: 0, y: -9.81, z: 0 })
      this.world.timestep = FIXED_DT
      for (const [w, h, d, x, y, z] of boundaries) {
        this.world.createCollider(rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z))
      }
      this.shape = new rapier.Cuboid(HALF.x - 0.02, HALF.y - 0.02, HALF.z - 0.02)
    }
    this.build(clampCartonCount(count))
  }

  get cartonCount() { return this.cartons.length }
  get carrying() { return this.heldId !== null }
  get currentSpeed() { return this.carrying ? CARRY_SPEED : WALK_SPEED }

  setCartonCount(value: number) {
    const n = clampCartonCount(value)
    this.releaseHold(false)
    if (this.world) {
      for (const c of this.cartons) if (c.body) this.world.removeRigidBody(c.body)
    }
    this.build(n)
  }

  private build(n: number) {
    this.cartons = Array.from({ length: n }, (_, i) => {
      const p = initialCartonPosition(i)
      const c: Carton = { id: cartonId(i), state: 'on_pallet', fallback: { ...p } }
      if (this.world && this.rapier) {
        const R = this.rapier
        c.body = this.world.createRigidBody(R.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y + 0.002, p.z).setCanSleep(true).lockRotations())
        c.collider = this.world.createCollider(
          R.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setFriction(0.8).setRestitution(0), c.body)
      }
      return c
    })
  }

  /** Movement input in world axes, each component -1..1; turn in radians per second (unused by tests). */
  setInput(x: number, z: number, turn = 0) {
    this.input = { x, z }
    this.turn = turn
  }
  setYaw(yaw: number) { this.player.yaw = yaw }
  setPlayer(x: number, z: number, yaw = this.player.yaw) { this.player = { x, z, yaw } }

  forward(): Vec3 {
    return { x: -Math.sin(this.player.yaw), y: 0, z: -Math.cos(this.player.yaw) }
  }

  private pos(c: Carton): Vec3 {
    if (!c.body) return { ...c.fallback }
    const t = c.body.translation()
    return { x: t.x, y: t.y, z: t.z }
  }

  getCartons(): CartonSnapshot[] {
    return this.cartons.map((c) => {
      const q = c.body ? c.body.rotation() : IDENTITY
      return { id: c.id, position: this.pos(c), rotation: { x: q.x, y: q.y, z: q.z, w: q.w }, sleeping: c.body ? c.body.isSleeping() : true, state: c.state }
    })
  }

  find(id: string) { return this.cartons.find((c) => c.id === id) }

  /** Carton the player faces within grab range, preferring the one most aligned with the view. */
  targetCarton(): string | null {
    const f = this.forward()
    let best: { id: string; score: number } | null = null
    for (const c of this.cartons) {
      const p = this.pos(c)
      const dx = p.x - this.player.x, dz = p.z - this.player.z
      const dist = Math.hypot(dx, dz)
      if (dist > GRAB_RANGE || dist < 1e-4) continue
      const dot = (dx * f.x + dz * f.z) / dist
      if (dot < 0.55) continue
      // Prefer reachable top cartons: alignment first, then height.
      const score = dot + p.y * 0.15 - dist * 0.05
      if (!best || score > best.score) best = { id: c.id, score }
    }
    return best?.id ?? null
  }

  grab(id?: string | null): boolean {
    if (this.heldId || this.mode === 'fallback') return false
    const target = id ?? this.targetCarton()
    const c = target ? this.find(target) : undefined
    if (!c) return false
    const p = this.pos(c)
    if (Math.hypot(p.x - this.player.x, p.z - this.player.z) > GRAB_RANGE + 0.3) return false
    this.heldId = c.id
    c.state = 'carried'
    if (c.body && this.rapier) {
      c.body.setBodyType(this.rapier.RigidBodyType.KinematicPositionBased, true)
      c.body.setRotation(IDENTITY, true)
    }
    // Lift straight up first if something is beside it, then bring it in front of the player.
    this.holdOffset = { x: p.x, y: p.y, z: p.z }
    this.updatePreview()
    return true
  }

  private holdTarget(): Vec3 {
    const f = this.forward()
    return { x: this.player.x + f.x * CARRY_DISTANCE, y: CARRY_HEIGHT, z: this.player.z + f.z * CARRY_DISTANCE }
  }

  /** Moves a kinematic held carton toward target without passing through solids (shape casts). */
  private moveHeld(c: Carton, target: Vec3) {
    const from = this.pos(c)
    const axes: Array<keyof Vec3> = ['y', 'x', 'z']
    const next = { ...from }
    for (const axis of axes) {
      const delta = target[axis] - next[axis]
      if (Math.abs(delta) < 1e-5) continue
      const maxStep = axis === 'y' ? 0.08 : 0.06
      let step = Math.sign(delta) * Math.min(Math.abs(delta), maxStep)
      if (this.world && c.body) {
        const vel = { x: 0, y: 0, z: 0 }
        vel[axis] = Math.sign(step)
        const hit = this.world.castShape(next, IDENTITY, vel, this.shape, SKIN, Math.abs(step) + SKIN, false,
          undefined, undefined, undefined, c.body)
        if (hit) step = Math.sign(step) * Math.max(0, hit.time_of_impact - SKIN)
      }
      next[axis] += step
    }
    if (c.body) c.body.setNextKinematicTranslation(next)
    else c.fallback = next
  }

  private overlaps(p: Vec3, exclude: Carton) {
    if (!this.world) return false
    const hit = this.world.intersectionWithShape(p, IDENTITY, this.shape, undefined, undefined, undefined, exclude.body)
    return !!hit
  }

  private supportHeight(p: Vec3, exclude: Carton) {
    if (!this.world || !this.rapier) return palletHeight
    const ray = new this.rapier.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 })
    const hit = this.world.castRay(ray, 6, true, undefined, undefined, undefined, exclude.body)
    if (!hit) return 0
    return p.y - hit.timeOfImpact
  }

  updatePreview() {
    if (!this.heldId) {
      this.preview = { visible: false, valid: false, position: { x: 0, y: 0, z: 0 }, reason: 'none' }
      return
    }
    const c = this.find(this.heldId)!
    const p = this.pos(c)
    const support = this.supportHeight(p, c)
    const position = { x: p.x, y: support + HALF.y + 0.003, z: p.z }
    let reason: PreviewState['reason'] = 'ok'
    const horiz = Math.hypot(p.x - this.player.x, p.z - this.player.z)
    if (horiz > GRAB_RANGE) reason = 'out_of_reach'
    else if (this.overlaps({ ...position, y: position.y + 0.01 }, c)) reason = 'blocked'
    else if (Math.abs(p.x) > 4.6 || Math.abs(p.z) > 4.6) reason = 'blocked'
    this.preview = { visible: true, valid: reason === 'ok', position, reason }
  }

  drop(): boolean {
    if (!this.heldId) return false
    const c = this.find(this.heldId)!
    this.updatePreview()
    if (!this.preview.valid) return false
    const target = { ...this.preview.position }
    if (c.body && this.rapier) {
      c.body.setBodyType(this.rapier.RigidBodyType.Dynamic, true)
      c.body.setTranslation(target, true)
      c.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      c.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    } else c.fallback = target
    const inHold = target.x - HALF.x >= holdArea.minX && target.x + HALF.x <= holdArea.maxX &&
      target.z - HALF.z >= holdArea.minZ && target.z + HALF.z <= holdArea.maxZ
    c.state = inHold ? 'placed' : 'on_pallet'
    this.lastDrop = { id: c.id, valid: true, position: target }
    this.heldId = null
    this.updatePreview()
    return true
  }

  private releaseHold(place: boolean) {
    if (this.heldId && place) this.drop()
    if (this.heldId) {
      const c = this.find(this.heldId)!
      if (c.body && this.rapier) c.body.setBodyType(this.rapier.RigidBodyType.Dynamic, true)
      c.state = 'on_pallet'
      this.heldId = null
    }
  }

  /** Debug: push a carton sideways to show collision response. */
  impulse(id: string, v: Vec3) {
    const c = this.find(id)
    if (c?.body && c.id !== this.heldId) {
      // v is a target velocity change in m/s; scale by mass so the push is independent of carton density.
      const m = c.body.mass() || 1
      c.body.applyImpulse({ x: v.x * m, y: v.y * m, z: v.z * m }, true)
    }
  }

  step() {
    const dt = FIXED_DT
    this.player.yaw += this.turn * dt
    let { x, z } = this.input
    const len = Math.hypot(x, z)
    if (len > 1) { x /= len; z /= len }
    const speed = this.currentSpeed
    let nx = this.player.x + x * speed * dt
    let nz = this.player.z + z * speed * dt
    nx = Math.max(-4.5, Math.min(4.5, nx))
    nz = Math.max(-4.5, Math.min(4.5, nz))
    // Player body may not walk into the pallet footprint.
    if (Math.abs(nx) < 1.1 + PLAYER_RADIUS && Math.abs(this.player.z) < 0.65 + PLAYER_RADIUS && Math.abs(nz) < 0.65 + PLAYER_RADIUS && Math.abs(nx) < 1.1 + PLAYER_RADIUS) {
      if (Math.abs(this.player.x) >= 1.1 + PLAYER_RADIUS) nx = this.player.x
      else if (Math.abs(this.player.z) >= 0.65 + PLAYER_RADIUS) nz = this.player.z
    }
    const moved = Math.hypot(nx - this.player.x, nz - this.player.z)
    this.player.x = nx
    this.player.z = nz
    if (this.carrying) this.distanceCarried += moved
    else this.distanceWalked += moved

    if (this.heldId) {
      const c = this.find(this.heldId)!
      const target = this.holdTarget()
      // Lift phase: rise to carry height above the original spot before moving toward the player.
      const cur = this.pos(c)
      const goal = cur.y < CARRY_HEIGHT - 0.05 && Math.hypot(cur.x - this.holdOffset.x, cur.z - this.holdOffset.z) < 0.05
        ? { x: this.holdOffset.x, y: CARRY_HEIGHT, z: this.holdOffset.z }
        : target
      this.moveHeld(c, goal)
    }
    if (this.world) this.world.step()
    this.stepCount++
    if (this.heldId) this.updatePreview()
  }

  /** Advances by real elapsed seconds using the fixed-step accumulator. */
  advance(seconds: number) {
    this.clock.advance(seconds, () => this.step())
  }

  run(steps: number) { for (let i = 0; i < steps; i++) this.step() }

  sleepingCount() { return this.getCartons().filter((c) => c.sleeping).length }

  dispose() {
    this.world?.free()
    this.world = undefined
  }
}
