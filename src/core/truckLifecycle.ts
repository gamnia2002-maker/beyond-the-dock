export type Phase = 'docked' | 'departing' | 'arriving'
export class TruckLifecycle {
  phase: Phase = 'docked'
  elapsed = 0
  release(complete: boolean, safe: boolean) {
    if (!complete || !safe || this.phase !== 'docked') return false
    this.phase = 'departing'
    this.elapsed = 0
    return true
  }
  step(dt: number, onExit: () => void, onDock: () => void) {
    if (this.phase === 'docked' || dt <= 0) return
    this.elapsed += dt
    if (this.elapsed + 1e-9 < 8) return
    this.elapsed = Math.max(0, this.elapsed - 8)
    if (this.phase === 'departing') {
      this.phase = 'arriving'
      onExit()
      if (this.elapsed >= 8) this.step(Number.EPSILON, onExit, onDock)
    } else {
      this.phase = 'docked'
      this.elapsed = 0
      onDock()
    }
  }
}
