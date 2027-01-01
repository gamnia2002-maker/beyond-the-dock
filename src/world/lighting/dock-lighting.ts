import * as T from 'three'
import { shaft } from '../effects/g02-effects'
import type { FactoryCampusHandle, SurfaceMesh } from '../models/factory-campus'
import {
  applyBakedVertexColors,
  createLightmapTexture,
  LIGHTING_PRESETS,
  updateLightmapTexture,
  type LightGroupWeights,
  type LightingPreset,
} from './indirectMixer'

/** Hand held lamp: sits low and right of the eye, trails the view, then settles. */
export class Flashlight {
  /** Everything that moves with the wrist. Hidden rigs cost no light or shadow pass. */
  readonly rig = new T.Group()
  readonly light = new T.SpotLight(0xfff0d6, 30, 14, 0.44, 0.72, 1.7)
  private yaw = 0
  private pitch = 0
  private yawSpeed = 0
  private pitchSpeed = 0
  private last = -1
  private look = new T.Euler(0, 0, 0, 'YXZ')
  private cone: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  constructor(camera: T.PerspectiveCamera) {
    const { light, rig } = this
    light.castShadow = true
    light.shadow.bias = -0.0006
    light.shadow.normalBias = 0.012
    light.shadow.camera.near = 0.12
    light.shadow.radius = 2.2
    light.target.position.set(-0.02, 0.05, -1)
    const reach = 2.4
    const beam = new T.CylinderGeometry(0.02, reach * 0.36, reach, 36, 1, true)
    // Source at the origin, spreading along local negative Z.
    beam.translate(0, -reach / 2, 0)
    beam.rotateX(Math.PI / 2)
    this.cone = new T.Mesh(beam, shaft(0xffecc8, 0.05))
    this.cone.renderOrder = 7
    this.cone.raycast = () => {}
    rig.position.set(0.15, -0.17, -0.04)
    rig.rotation.order = 'YXZ'
    rig.visible = false
    rig.add(light, light.target, this.cone)
    camera.add(rig)
  }
  /** Damped wrist spring, integrated on simulation time so fixed stepping stays repeatable. */
  update(camera: T.PerspectiveCamera, time: number, settled: boolean) {
    this.look.setFromQuaternion(camera.quaternion, 'YXZ')
    const dt = Math.min(0.2, time - this.last),
      first = this.last < 0
    this.last = time
    const turn = Math.atan2(Math.sin(this.look.y - this.yaw), Math.cos(this.look.y - this.yaw))
    this.yaw = this.look.y - turn
    // A cut to another viewpoint is not a wrist movement.
    if (first || settled || dt < 0 || Math.abs(turn) > 0.9) {
      this.yaw = this.look.y
      this.pitch = this.look.x
      this.yawSpeed = this.pitchSpeed = 0
    } else if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt * 120)),
        h = dt / n
      for (let i = 0; i < n; i++) {
        this.yawSpeed += (95 * (this.look.y - this.yaw) - 12.5 * this.yawSpeed) * h
        this.pitchSpeed += (95 * (this.look.x - this.pitch) - 12.5 * this.pitchSpeed) * h
        this.yaw += this.yawSpeed * h
        this.pitch += this.pitchSpeed * h
      }
    }
    const lag = (v: number) => T.MathUtils.clamp(v, -0.24, 0.24)
    this.rig.rotation.set(
      lag(this.pitch - this.look.x) + 0.0045 * Math.sin(time * 1.7) + 0.002 * Math.sin(time * 4.3),
      lag(this.yaw - this.look.y) + 0.005 * Math.sin(time * 1.1 + 0.6),
      0,
    )
    this.cone.material.uniforms.uTime.value = time
  }
}

export function lighting(scene: T.Scene, camera: T.PerspectiveCamera) {
  // Low warm sun reaches about three metres into the open box and stops at the first loads.
  const sun = new T.DirectionalLight(0xffe2ba, 5.1)
  sun.position.set(9.4, 12, 14.7)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 0.1, far: 45 })
  sun.shadow.normalBias = 0.02
  sun.shadow.bias = -0.0003
  sun.shadow.radius = 1.6
  const sky = new T.HemisphereLight(0xcfe3f7, 0x8d8475, 0.75)
  const bay = new T.PointLight(0xe8f3ff, 26, 15, 1.8)
  bay.position.set(-1.5, 5.3, 8.4)
  const torch = new Flashlight(camera)
  scene.environmentIntensity = 0.5
  scene.add(sun, sky, bay, camera)
  return { sun, sky, bay, torch }
}

type Surface = Parameters<typeof createLightmapTexture>[0]
/** Middle of the preset gradient, used to tint the painted dome relative to its daylight original. */
const skyTone = (p: LightingPreset) =>
  new T.Color(LIGHTING_PRESETS[p].skyTop).lerp(new T.Color(LIGHTING_PRESETS[p].skyBottom), 0.5)

/** Baked indirect light and the preset switch. Every change rewrites existing buffers and uniforms. */
export function hallLighting(
  scene: T.Scene,
  { sun, sky, bay }: Pick<ReturnType<typeof lighting>, 'sun' | 'sky' | 'bay'>,
  factory: FactoryCampusHandle,
  dome: T.MeshBasicMaterial,
) {
  const day = LIGHTING_PRESETS.day,
    surfaces: [Surface, SurfaceMesh[]][] = [
      ['floor', [factory.floorMesh]],
      ['wall', factory.wallMeshes],
      ['ceiling', [factory.ceilingMesh]],
    ]
  const baked = surfaces.map(([surface, meshes]) => {
    const map = createLightmapTexture(surface, day.weights)
    map.channel = 1
    map.minFilter = map.magFilter = T.LinearFilter
    const views = meshes.map(({ geometry, material }) => {
      material.lightMap = map
      material.lightMapIntensity = 2
      material.vertexColors = true
      // Sample through uv1, which pins the end walls to their true depth. The view is never drawn.
      const view = new T.BufferGeometry()
      view.setAttribute('position', geometry.getAttribute('position'))
      view.setAttribute('uv', geometry.getAttribute('uv1'))
      applyBakedVertexColors(view, surface, day.weights)
      geometry.setAttribute('color', view.getAttribute('color'))
      return view
    })
    return { surface, map, views }
  })
  const fixtures = factory.emissiveFixtures.map(({ material, userData }) => ({
      material,
      base: material.emissiveIntensity,
      group: userData.lightGroup as keyof LightGroupWeights,
    })),
    panel = factory.rooflights.material,
    glow = panel.color.clone(),
    clear = skyTone('day')
  return {
    apply(preset: LightingPreset) {
      const p = LIGHTING_PRESETS[preset],
        w = p.weights
      for (const { surface, map, views } of baked) {
        updateLightmapTexture(map, surface, w)
        for (const view of views) applyBakedVertexColors(view, surface, w)
      }
      sun.intensity = p.sunIntensity
      sun.color.setHex(p.sunColor)
      sky.intensity = p.hemiIntensity
      bay.intensity = (26 * w.bayLights) / day.weights.bayLights
      scene.environmentIntensity = 0.5 * (0.25 + 0.75 * w.sky)
      const fog = scene.fog as T.FogExp2
      fog.color.setHex(p.fogColor)
      fog.density = p.fogDensity
      const tone = skyTone(preset)
      dome.color.setRGB(tone.r / clear.r, tone.g / clear.g, tone.b / clear.b)
      for (const f of fixtures) f.material.emissiveIntensity = f.base * w[f.group]
      panel.color.copy(glow).multiplyScalar(0.7 * w.sky + 0.3 * w.sun)
      scene.userData.exposure = p.exposure
      scene.userData.lightingPreset = preset
    },
    dispose: () => baked.forEach(({ map }) => map.dispose()),
  }
}

/** Twin LED pods on the forklift, resolved as one light between the lenses. */
export function headlamps(truck: T.Object3D) {
  const lamp = new T.SpotLight(0xeaf3ff, 15, 9, 0.52, 0.8, 1.6)
  lamp.position.set(0, 1.99, 0.36)
  lamp.target.position.set(0, 0.35, -3.4)
  truck.add(lamp, lamp.target)
  return lamp
}
