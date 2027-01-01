import { profiles } from './quality'

const levels = ['low', 'medium', 'high'] as const
type Level = typeof levels[number]
export type AdaptiveQualityState = Readonly<{
  dpr: number
  shadowMapSize: number
  particleRatio: number
}>

// Explicit allowlist so future profile fields cannot affect simulation or scene features.
function profile(level: Level): AdaptiveQualityState {
  const { dpr, shadowMapSize, particleRatio } = profiles[level]
  return Object.freeze({ dpr, shadowMapSize, particleRatio })
}

export class AdaptiveQualityController {
  private ceiling: number
  private tier: number
  private slow = 0
  private fast = 0
  private active: AdaptiveQualityState

  constructor(level: Level = 'high') {
    this.ceiling = this.tier = levels.indexOf(level)
    this.active = profile(level)
  }

  get currentProfile() {
    return this.active
  }

  setPreset(level: Level) {
    this.ceiling = levels.indexOf(level)
    this.select(this.ceiling)
  }

  private select(tier: number) {
    this.tier = tier
    this.active = profile(levels[tier])
    this.slow = this.fast = 0
  }

  recordFrame(frameMs: number) {
    if (Number.isFinite(frameMs) && frameMs > 0) {
      // Hysteresis and a longer recovery window prevent rapid tier changes.
      this.slow = frameMs > 22 ? Math.min(45, this.slow + 1) : Math.max(0, this.slow - 2)
      this.fast = frameMs < 17.5 ? Math.min(180, this.fast + 1) : Math.max(0, this.fast - 4)
      if (this.slow >= 45 && this.tier > 0) this.select(this.tier - 1)
      if (this.fast >= 180 && this.tier < this.ceiling) this.select(this.tier + 1)
    }
    return this.active
  }

  getClampedExposure(sceneLuminance: number, baseExposure: number, allowLift = true): number {
    const luminance = Number.isFinite(sceneLuminance) ? Math.max(0.001, sceneLuminance) : 0.18
    const base = Number.isFinite(baseExposure) ? baseExposure : 1
    let adjustment = Math.max(0.9, Math.min(1.1, (0.18 / luminance) ** 0.12))
    // Night must stay darker than day: auto exposure may dim it, never lift it.
    if (!allowLift) adjustment = Math.min(1, adjustment)
    const lo = allowLift ? 0.82 : 0.4
    return Math.max(lo, Math.min(1.18, base * adjustment))
  }
}
