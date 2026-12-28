import type { QualityLevel, QualityProfile } from '../contracts/types'
export const profiles: Record<QualityLevel, QualityProfile> = {
  low: { dpr: 1, shadowMapSize: 1024, particleRatio: 0.4 },
  medium: { dpr: 1.5, shadowMapSize: 2048, particleRatio: 0.6 },
  high: { dpr: 2, shadowMapSize: 2048, particleRatio: 1 },
}
