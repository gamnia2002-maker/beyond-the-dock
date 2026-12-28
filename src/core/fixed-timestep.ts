export class FixedStep {
  private remainder = 0
  readonly dt = 1 / 60
  constructor(readonly maxSubSteps = 12) {}
  advance(seconds: number, tick: (dt: number) => void) {
    if (!Number.isFinite(seconds) || seconds <= 0) return
    this.remainder += Math.min(seconds, this.dt * this.maxSubSteps)
    while (this.remainder + 1e-10 >= this.dt) {
      this.remainder -= this.dt
      tick(this.dt)
    }
  }
}
