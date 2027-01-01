import { expect, it } from 'vitest'
import { AdaptiveQualityController } from '../src/rendering/adaptiveQuality'
import { LIGHTING_PRESETS, mixIndirectIrradiance } from '../src/world/lighting/indirectMixer'

const { day, overcast, night } = LIGHTING_PRESETS

it('keeps night exposure and brightness below day without lifting dark night scenes', () => {
  const controller = new AdaptiveQualityController()
  const levels = [0, 0.001, 0.02, 0.08, 0.18, 0.5, 1, 10]
  for (const n of levels) {
    const ne = controller.getClampedExposure(n, night.exposure, false)
    expect(ne).toBeLessThanOrEqual(night.exposure)
    expect(ne).toBeGreaterThanOrEqual(0.4)
    for (const d of levels) {
      expect(ne).toBeLessThan(controller.getClampedExposure(d, day.exposure))
      expect(ne).toBeLessThan(controller.getClampedExposure(d, overcast.exposure))
    }
  }
  expect(night.sunIntensity).toBe(0)
  expect(night.hemiIntensity * night.exposure).toBeLessThan(day.hemiIntensity * day.exposure * 0.2)
  for (const surface of ['floor', 'wall', 'ceiling'] as const) {
    const sum = (w: typeof day.weights) => mixIndirectIrradiance(surface, w).reduce((a, b) => a + b, 0)
    expect(sum(night.weights) * night.exposure).toBeLessThan(sum(day.weights) * day.exposure)
  }
  const luminance = (hex: number) => ((hex >> 16) & 255) * 0.2126 + ((hex >> 8) & 255) * 0.7152 + (hex & 255) * 0.0722
  expect(luminance(night.skyTop)).toBeLessThan(luminance(day.skyTop) * 0.2)
  expect(luminance(night.skyBottom)).toBeLessThan(luminance(day.skyBottom) * 0.2)
  expect(night.skyBottom & 255).toBeGreaterThan((night.skyBottom >> 16) & 255)
  expect(night.weights.bayLights).toBe(1)
})

it('preserves the original day and overcast lighting and exposure', () => {
  expect(day).toEqual({
    weights: { sky: 1, sun: 1, bayLights: 0.55, inspectionLights: 0.8, bufferLights: 0.7 },
    sunIntensity: 5.1, sunColor: 0xffe2ba, hemiIntensity: 0.75, exposure: 1,
    fogColor: 0xdce5e9, fogDensity: 0.008, skyTop: 0x86bce4, skyBottom: 0xffedd7, bloomStrength: 0.12,
  })
  expect(overcast).toEqual({
    weights: { sky: 0.78, sun: 0.12, bayLights: 0.8, inspectionLights: 0.9, bufferLights: 0.85 },
    sunIntensity: 1.1, sunColor: 0xe4edff, hemiIntensity: 0.65, exposure: 1.05,
    fogColor: 0xb8c4cd, fogDensity: 0.015, skyTop: 0x869caf, skyBottom: 0xdce2e5, bloomStrength: 0.09,
  })
  const controller = new AdaptiveQualityController()
  for (const preset of [day, overcast]) {
    for (const luminance of [0.01, 0.18, 0.6, 2]) {
      const adjustment = Math.max(0.9, Math.min(1.1, (0.18 / luminance) ** 0.12))
      const expected = Math.max(0.82, Math.min(1.18, preset.exposure * adjustment))
      expect(controller.getClampedExposure(luminance, preset.exposure)).toBeCloseTo(expected)
    }
  }
})
