import type { MotionController } from '../../contracts/world-adapter'
import type { GameState, Motion } from '../../contracts/types'
import { has } from '../../core/event-log'
export const phases = ['approach', 'align', 'insert', 'lift', 'transport', 'setdown', 'retract'] as const
const durations = [0.65, 0.18, 0.28, 0.24, 1.2, 0.24, 0.32]
export const smooth = (x: number) => x * x * (3 - 2 * x)
export class DockMotion implements MotionController {
  sealY = 1.16
  velocity = 0
  rod = 0
  angle = 0
  active?: Motion
  index = 0
  phase = 0
  elapsed = 0
  dripY = 2.77
  dripSpeed = 0
  ripple = 1
  impacts = 0
  time = 0
  constructor(s: GameState) {
    if (has(s, 'cut') && s.pending !== 'cut') this.sealY = 0.095
    if (has(s, 'unlock') && s.pending !== 'unlock') this.rod = 1
    if (has(s, 'open') && s.pending !== 'open') this.angle = 135
    this.index = s.pallets.filter((p) => p.unloaded).length
    if (s.pending) this.start(s.pending)
  }
  get progress() {
    return smooth(Math.min(1, this.elapsed / durations[this.phase]))
  }
  get inserted() {
    return this.phase >= 3 && this.phase <= 5
  }
  get lift() {
    return (
      0.24 *
      (this.phase === 3
        ? this.progress
        : this.phase === 4
          ? 1
          : this.phase === 5
            ? 1 - this.progress
            : 0)
    )
  }
  get hydraulic() {
    return this.lift
  }
  start(id: Motion) {
    if (this.active || (id === 'open' && this.rod < 1) || (id === 'unload' && this.angle < 135)) return
    this.active = id
    this.elapsed = 0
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
      this.sealY = Math.max(0.095, this.sealY - (this.velocity += 9.81 * dt) * dt)
      if (this.sealY > 0.095) return
      this.velocity = 0
    } else if (id === 'unlock') {
      this.rod = smooth(Math.min(1, this.elapsed / 0.55))
      if (this.rod < 1) return
    } else if (id === 'open') {
      const t = Math.min(1, this.elapsed / 1.65)
      this.angle = t < 0.4 ? 45 * smooth(t / 0.4) : 45 + 90 * smooth((t - 0.4) / 0.6)
      if (t < 1) return
    } else {
      if (this.elapsed < durations[this.phase]) return
      this.elapsed = 0
      if (++this.phase < 7) return
      this.phase = 0
      if (++this.index === 12) this.active = undefined
      done(id, this.index - 1)
      return
    }
    this.active = undefined
    done(id)
  }
}
