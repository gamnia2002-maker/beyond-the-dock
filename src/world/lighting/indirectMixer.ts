import * as THREE from 'three'
import { BAKED_LIGHT_DATA as baked } from './bakedLightData'

type Surface = 'floor' | 'wall' | 'ceiling'
export type LightingPreset = 'day' | 'overcast' | 'night'
export type LightGroupWeights = {
  sky: number
  sun: number
  bayLights: number
  inspectionLights: number
  bufferLights: number
}

export const LIGHTING_PRESETS: Record<LightingPreset, {
  weights: LightGroupWeights
  sunIntensity: number
  sunColor: number
  hemiIntensity: number
  exposure: number
  fogColor: number
  fogDensity: number
  skyTop: number
  skyBottom: number
  bloomStrength: number
}> = {
  day: {
    weights: { sky: 1, sun: 1, bayLights: 0.55, inspectionLights: 0.8, bufferLights: 0.7 },
    sunIntensity: 5.1, sunColor: 0xffe2ba, hemiIntensity: 0.75, exposure: 1,
    fogColor: 0xdce5e9, fogDensity: 0.008, skyTop: 0x86bce4, skyBottom: 0xffedd7, bloomStrength: 0.12,
  },
  overcast: {
    weights: { sky: 0.78, sun: 0.12, bayLights: 0.8, inspectionLights: 0.9, bufferLights: 0.85 },
    sunIntensity: 1.1, sunColor: 0xe4edff, hemiIntensity: 0.65, exposure: 1.05,
    fogColor: 0xb8c4cd, fogDensity: 0.015, skyTop: 0x869caf, skyBottom: 0xdce2e5, bloomStrength: 0.09,
  },
  night: {
    weights: { sky: 0.015, sun: 0, bayLights: 1, inspectionLights: 1, bufferLights: 1 },
    sunIntensity: 0, sunColor: 0xb6ceff, hemiIntensity: 0.035, exposure: 0.62,
    fogColor: 0x070d18, fogDensity: 0.02, skyTop: 0x02060f, skyBottom: 0x0a1628, bloomStrength: 0.18,
  },
}

const tint = {
  sky: [0.67, 0.82, 1],
  sun: [1, 0.76, 0.49],
  bayLights: [0.82, 0.91, 1],
  inspectionLights: [1, 0.94, 0.82],
  bufferLights: [0.68, 1, 0.94],
} as const
const groups = Object.keys(tint) as (keyof LightGroupWeights)[]
const size = baked.size

function mixInto(out: Float32Array, stride: 3 | 4, surface: Surface, weights: LightGroupWeights) {
  out.fill(0)
  for (const group of groups) {
    const scale = weights[group] / 255
    const channel = baked[surface][group]
    const [r, g, b] = tint[group]
    for (let i = 0, j = 0; i < channel.length; i++, j += stride) {
      const strength = channel[i] * scale
      out[j] += strength * r
      out[j + 1] += strength * g
      out[j + 2] += strength * b
    }
  }
  if (stride === 4) for (let j = 3; j < out.length; j += 4) out[j] = 1
}

export function mixIndirectIrradiance(surface: Surface, weights: LightGroupWeights): Float32Array {
  const rgb = new Float32Array(size * size * 3)
  mixInto(rgb, 3, surface, weights)
  return rgb
}

export function createLightmapTexture(surface: Surface, weights: LightGroupWeights): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Float32Array(size * size * 4), size, size, THREE.RGBAFormat, THREE.FloatType)
  tex.colorSpace = THREE.LinearSRGBColorSpace
  updateLightmapTexture(tex, surface, weights)
  return tex
}

export function updateLightmapTexture(tex: THREE.DataTexture, surface: Surface, weights: LightGroupWeights) {
  const { width, height } = tex.image
  const data: unknown = tex.image.data
  if (!(data instanceof Float32Array) || width !== size || height !== size || data.length !== size * size * 4) {
    throw new TypeError('Expected a baked RGBA float lightmap')
  }
  mixInto(data, 4, surface, weights)
  tex.needsUpdate = true
}

export function applyBakedVertexColors(geometry: THREE.BufferGeometry, surface: Surface, weights: LightGroupWeights) {
  const position = geometry.getAttribute('position')
  if (!position) return
  const uv = geometry.getAttribute('uv')
  let color = geometry.getAttribute('color')
  if (!color || color.count !== position.count || color.itemSize !== 3) {
    color = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3)
    geometry.setAttribute('color', color)
  }
  const rgb = mixIndirectIrradiance(surface, weights)
  const { ao, bounce } = baked[surface]
  // Use the center sample for unwrapped geometry without UVs.
  const index = (v: number) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * (size - 1))
  for (let i = 0; i < position.count; i++) {
    const p = index(uv?.getX(i) ?? 0.5) + size * index(uv?.getY(i) ?? 0.5)
    const a = ao[p] / 255
    const b = bounce[p] / 255
    color.setXYZ(i, a + b * rgb[p * 3], a + b * rgb[p * 3 + 1], a + b * rgb[p * 3 + 2])
  }
  color.needsUpdate = true
}
