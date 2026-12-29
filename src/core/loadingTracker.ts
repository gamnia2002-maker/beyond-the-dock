export const weights = { init: 10, scene: 30, materials: 25, shader: 25, restore: 10 }
export type Stage = keyof typeof weights
const stages = Object.keys(weights) as Stage[]
export class LoadingTracker {
  private done = new Set<Stage>()
  private start: number
  private retry: number
  readonly minDisplayMs = 1200
  firstFrame = false
  fallback = false
  error = ''
  constructor(private now = () => performance.now()) {
    this.start = this.retry = now()
  }
  finish(stage: Stage) {
    this.done.add(stage)
  }
  keepWaiting() {
    this.retry = this.now()
  }
  get state() {
    const now = this.now(),
      elapsedMs = now - this.start,
      wait = now - this.retry
    const stage = stages.find((k) => !this.done.has(k)) ?? ('ready' as const)
    const progress = stages.reduce((p, k) => p + (this.done.has(k) ? weights[k] : 0), 0)
    const ready = stage === 'ready' && this.firstFrame && !this.error
    return {
      stage,
      completed: [...this.done],
      progress,
      elapsedMs,
      minDisplayMs: this.minDisplayMs,
      ready,
      firstFrame: this.firstFrame,
      fallback: this.fallback,
      error: this.error,
      canDismiss: ready && elapsedMs >= this.minDisplayMs,
      timeout: ready ? 0 : wait >= 60000 ? 60 : wait >= 30000 ? 30 : wait >= 10000 ? 10 : 0,
    }
  }
}
