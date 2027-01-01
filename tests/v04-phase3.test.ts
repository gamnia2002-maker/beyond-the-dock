import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { requestDriverConfirmation, updateEirNotation, type ManagedEirDocument } from '../src/core/eirManager'
import { AdaptiveQualityController } from '../src/rendering/adaptiveQuality'
import { profiles } from '../src/rendering/quality'
import { FactoryDust } from '../src/world/effects/factoryDust'
import {
  applyBakedVertexColors, createLightmapTexture, LIGHTING_PRESETS,
  mixIndirectIrradiance, updateLightmapTexture,
} from '../src/world/lighting/indirectMixer'

const { day, overcast, night } = LIGHTING_PRESETS
const off = { sky: 0, sun: 0, bayLights: 0, inspectionLights: 0, bufferLights: 0 }

describe('baked indirect lighting', () => {
  it('gives every preset distinct, nonzero lighting on each surface', () => {
    const weights = [day.weights, overcast.weights, night.weights]
    expect(new Set(weights.map(w => JSON.stringify(w))).size).toBe(3)
    for (const w of weights) expect(Object.values(w).some(v => v > 0)).toBe(true)
    for (const surface of ['floor', 'wall', 'ceiling'] as const) {
      const maps = weights.map(w => mixIndirectIrradiance(surface, w))
      for (const map of maps) {
        expect(map.length).toBe(16 * 16 * 3)
        expect(map.every(v => Number.isFinite(v) && v >= 0)).toBe(true)
        expect(map.some(v => v > 0)).toBe(true)
      }
      expect(maps[0]).not.toEqual(maps[1])
      expect(maps[0]).not.toEqual(maps[2])
      expect(maps[1]).not.toEqual(maps[2])
      expect(mixIndirectIrradiance(surface, off).every(v => v === 0)).toBe(true)
      for (const key of Object.keys(off)) {
        const full = mixIndirectIrradiance(surface, { ...off, [key]: 1 })
        const half = mixIndirectIrradiance(surface, { ...off, [key]: 0.5 })
        expect(full.some(v => v > 0)).toBe(true)
        expect(full.every((v, i) => half[i] === v / 2)).toBe(true)
      }
    }
  })

  it('updates the existing texture and vertex buffers in place', () => {
    const tex = createLightmapTexture('floor', day.weights)
    const data = tex.image.data
    if (!(data instanceof Float32Array)) throw new Error('Expected float lightmap data')
    const first = data[0]
    const version = tex.version
    updateLightmapTexture(tex, 'floor', night.weights)
    expect(tex.image.data).toBe(data)
    expect(tex.version).toBeGreaterThan(version)
    expect(data[0]).not.toBe(first)
    expect(data[0]).toBe(mixIndirectIrradiance('floor', night.weights)[0])
    const plane = new THREE.PlaneGeometry(1, 1, 2, 2)
    applyBakedVertexColors(plane, 'floor', off)
    const color = plane.getAttribute('color')
    const center = color.getX(4)
    expect(center).toBeGreaterThan(color.getX(0))
    applyBakedVertexColors(plane, 'floor', day.weights)
    expect(plane.getAttribute('color')).toBe(color)
    expect(color.getX(4)).toBeGreaterThan(center)
    plane.dispose()
    tex.dispose()
  })
})

describe('adaptive quality', () => {
  it('restricts every step to the three rendering controls and respects the preset ceiling', () => {
    const controller = new AdaptiveQualityController('high')
    const high = controller.currentProfile
    controller.recordFrame(90)
    expect(controller.currentProfile).toBe(high)
    for (let i = 0; i < 150; i++) {
      const state = controller.recordFrame(36)
      expect(Object.keys(state).sort()).toEqual(['dpr', 'particleRatio', 'shadowMapSize'])
    }
    expect(controller.currentProfile).toEqual(profiles.low)
    for (const key of ['dpr', 'shadowMapSize', 'particleRatio'] as const) {
      expect(controller.currentProfile[key]).toBeLessThan(high[key])
    }
    controller.setPreset('medium')
    for (let i = 0; i < 100; i++) controller.recordFrame(40)
    expect(controller.currentProfile).toEqual(profiles.low)
    for (let i = 0; i < 500; i++) controller.recordFrame(12)
    expect(controller.currentProfile).toEqual(profiles.medium)
  })

  it('keeps exposure readable at luminance extremes', () => {
    const controller = new AdaptiveQualityController()
    for (const base of [0.1, 1, 3]) {
      for (const luminance of [0, 0.18, 100, Number.NaN]) {
        const exposure = controller.getClampedExposure(luminance, base)
        expect(exposure).toBeGreaterThanOrEqual(0.82)
        expect(exposure).toBeLessThanOrEqual(1.18)
      }
    }
    expect(controller.getClampedExposure(0, 1)).toBeGreaterThan(controller.getClampedExposure(10, 1))
  })
})

it('bounds dust bursts, scales live particles and returns to ambient', () => {
  const scene = new THREE.Scene()
  const dust = new FactoryDust(scene)
  const { poolSize, activeCount: ambient } = dust.stats()
  expect(poolSize).toBeLessThanOrEqual(360)
  expect(ambient).toBeGreaterThan(0)
  dust.triggerDoorBurst()
  const puff = dust.stats().activeCount
  expect(puff).toBeGreaterThan(ambient)
  dust.triggerForkliftBurst(new THREE.Vector3(1, 0, 3))
  expect(dust.stats().activeCount).toBeGreaterThan(puff)
  expect(dust.stats()).toMatchObject({ doorBursts: 1, forkliftBursts: 1 })
  for (let i = 0; i < 20; i++) dust.triggerDoorBurst()
  expect(dust.stats().activeCount).toBeLessThanOrEqual(poolSize)
  dust.update(0, 0.25)
  dust.triggerForkliftBurst()
  expect(dust.stats().activeCount).toBeLessThanOrEqual(poolSize / 4)
  for (let i = 0; i < 240; i++) dust.update(1 / 60, 0.25)
  expect(dust.stats().activeCount).toBe(Math.floor(ambient / 4))
  dust.update(0, 1)
  expect(dust.points.geometry.drawRange.count).toBe(ambient)
  dust.dispose()
  expect(scene.children).toHaveLength(0)
  expect(dust.stats().activeCount).toBe(0)
})

it('revises an existing EIR location and invalidates the signed version', () => {
  const id = 'shift-1-eir1'
  const doc = {
    documentVersion: 2,
    notations: [{
      eirNotationId: id, documentVersion: 2, location: 'roof', photoIds: [],
      observation: 'Dent', damageType: 'dent_or_impact', driverConfirmation: 'pending',
      signatureInvalidated: false,
    }],
  } as unknown as ManagedEirDocument
  const signed = requestDriverConfirmation(doc, 'confirmed')
  const revised = updateEirNotation(signed, id, { location: 'door_frame_or_seal' }, [])
  expect(revised.documentVersion).toBe(signed.documentVersion + 1)
  expect(revised.driverConfirmation).toBe('pending')
  expect(revised.notations).toHaveLength(1)
  expect(revised.notations[0]).toMatchObject({
    eirNotationId: id, location: 'door_frame_or_seal', driverConfirmation: 'pending', signatureInvalidated: true,
  })
  expect(signed.notations[0]).toMatchObject({ location: 'roof', driverConfirmation: 'confirmed' })
})
