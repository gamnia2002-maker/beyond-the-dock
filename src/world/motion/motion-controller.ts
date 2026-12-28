import type { MotionController } from '../../contracts/world-adapter'
import type { GameState, Motion } from '../../contracts/types'
import { has } from '../../core/event-log'
export const phases = ['approach', 'align', 'insert', 'lift', 'transport', 'setdown', 'retract'] as const
const durations = [0.65, 0.18, 0.28, 0.24, 1.2, 0.24, 0.32]
export const smooth = (x: number) => x * x * (3 - 2 * x)
/** Quintic easing: zero velocity and zero acceleration at both ends, so mass never jerks. */
export const heavy = (x: number) => x * x * x * (x * (x * 6 - 15) + 10)
const FLOOR = 0.095
const OPEN = 135
/** Angular frequency of the critically damped door closer, in radians per second. */
const HINGE = 6.4
const DOOR_LIMIT = 1.7
export class DockMotion implements MotionController {
  sealY = 1.16
  velocity = 0
  rod = 0
  angle = 0
  /** Door angular velocity in degrees per second. */
  swing = 0
  active?: Motion
  index = 0
  phase = 0
  elapsed = 0
  dripY = 2.77
  dripSpeed = 0
  ripple = 1
  impacts = 0
  time = 0
  private count: number
  constructor(s: GameState) {
    this.count = s.pallets.length
    if (has(s, 'cut') && s.pending !== 'cut') this.sealY = FLOOR
    if (has(s, 'unlock') && s.pending !== 'unlock') this.rod = 1
    if (has(s, 'open') && s.pending !== 'open') this.angle = OPEN
    this.index = s.pallets.filter((p) => p.unloaded).length
    if (s.pending) this.start(s.pending)
  }
  get progress() {
    const t = Math.min(1, this.elapsed / durations[this.phase])
    return this.phase === 0 || this.phase === 4 ? smooth(t) : heavy(t)
  }
  get inserted() {
    return this.phase >= 3 && this.phase <= 5
  }
  /** Share of the carry posture reached: rises with the lift and drains during setdown. */
  private get carry() {
    if (this.phase === 3) return this.progress
    if (this.phase === 4) return 1
    return this.phase === 5 ? 1 - this.progress : 0
  }
  get lift() {
    return 0.24 * this.carry
  }
  get hydraulic() {
    return this.lift
  }
  /** Mast back tilt in radians, following the hydraulic circuit. */
  get tilt() {
    return 0.026 * this.carry
  }
  /** Decaying oil cushion oscillation in metres right after the load starts travelling. */
  get cushion() {
    return this.phase === 4 ? -0.007 * Math.exp(-6 * this.elapsed) * Math.sin(20 * this.elapsed) : 0
  }
  /** Chassis pitch in radians: the body squats on launch and dips under braking. */
  get pitch() {
    if (this.active !== 'unload') return 0
    const t = Math.min(1, this.elapsed / durations[this.phase])
    const size = [0.007, 0, 0.003, 0, 0.009, 0, 0.005][this.phase] ?? 0
    return size * Math.sin(t * Math.PI * 2)
  }
  start(id: Motion) {
    if (this.active || (id === 'open' && this.rod < 1) || (id === 'unload' && this.angle < OPEN)) return
    this.active = id
    this.elapsed = 0
    this.swing = 0
  }
  step(dt: number, done: (m: Motion, i?: number) => void) {
    this.time += dt
    this.dripY -= (this.dripSpeed += 9.81 * dt) * dt
    this.ripple = Math.min(1, this.ripple + dt * 1.6)
    if (this.dripY <= 0.015) {
      this.impacts++
      this.ripple = 0
      this.dripY = 2.77
      this.dripSpeed = 0
    }
    const id = this.active
    if (!id) return
    this.elapsed += dt
    if (id === 'cut') {
      this.sealY -= (this.velocity += 9.81 * dt) * dt
      if (this.sealY > FLOOR) return
      this.sealY = FLOOR
      // One small metallic bounce, then rest.
      if (this.velocity > 1.5) {
        this.velocity *= -0.24
        return
      }
      this.velocity = 0
    } else if (id === 'unlock') {
      this.rod = heavy(Math.min(1, this.elapsed / 0.6))
      if (this.elapsed < 0.6) return
      this.rod = 1
    } else if (id === 'open') {
      // Critically damped hinge. The push ramps up while the gasket breaks free.
      const push = Math.min(1, this.elapsed / 0.22)
      const pull = HINGE * HINGE * (OPEN - this.angle) * push
      this.swing = Math.max(0, this.swing + (pull - 2 * HINGE * this.swing) * dt)
      this.angle = Math.min(OPEN, this.angle + this.swing * dt)
      if (OPEN - this.angle > 0.06 && this.elapsed < DOOR_LIMIT) return
      this.angle = OPEN
      this.swing = 0
    } else {
      if (this.elapsed < durations[this.phase]) return
      this.elapsed = 0
      if (++this.phase < 7) return
      this.phase = 0
      if (++this.index === this.count) this.active = undefined
      done(id, this.index - 1)
      return
    }
    this.active = undefined
    done(id)
  }
}
