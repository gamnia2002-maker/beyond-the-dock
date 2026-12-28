import * as T from 'three'
import type { WorldAdapter } from '../contracts/world-adapter'
import type { CameraPresetId, CollisionProxy, GameState, QualityProfile } from '../contracts/types'
import { scenario } from '../scenarios/scenarios'
import { views, type View } from '../controls/navigation'
import { lighting } from './lighting/dock-lighting'
import { dock } from './models/dock-world'
import { effects } from './effects/g02-effects'
import { DockMotion, smooth } from './motion/motion-controller'
const presets: Record<CameraPresetId, View> = {
  S01: views.dock_overview,
  S02: views.seal_closeup,
  S03: [
    [0.48, 1.48, 4],
    [0, 1.24, 0],
  ],
  S04: views.container_rear,
  S05: [
    [4.3, 1.64, 3.7],
    [0, 1.07, 1.48],
  ],
  S06: [
    [0.87, 1.59, -8.955],
    [-0.53, 0.66, -8.85],
  ],
}
export class DockWorld implements WorldAdapter {
  scene = new T.Scene()
  motion: DockMotion
  private model
  private lights
  private leak
  private ratio = 0.6
  private frozen?: CameraPresetId
  constructor(
    public camera: T.PerspectiveCamera,
    s: GameState,
  ) {
    this.motion = new DockMotion(s)
    this.model = dock(this.scene, scenario(s.scenario))
    this.lights = lighting(this.scene, camera)
    if (s.scenario === 'G02') {
      this.leak = effects(this.scene)
      this.model.entities.set('water', this.leak.water)
    }
    this.sync(s)
  }
  entity(id: string) {
    return this.model.entities.get(id)
  }
  bounds(id: string) {
    const o = this.entity(id)
    if (o) return new T.Box3().setFromObject(o)
  }
  occluders() {
    return this.model.blockers
  }
  collisions(): CollisionProxy[] {
    const range = this.motion.angle
    if (this.motion.active === 'unload') return [{ min: [-4, 0, -12], max: [4, 3, 13] }]
    if (range < 135) return [{ min: [-1.25, 0, -12.2], max: [1.25, 3, range ? 1.4 : 0.18] }]
    return this.model.doors.map((d) => {
      const b = new T.Box3().setFromObject(d)
      return { min: b.min.toArray(), max: b.max.toArray() }
    })
  }
  flashlight(on: boolean) {
    this.lights.torch.visible = on
  }
  quality(q: QualityProfile) {
    this.ratio = q.particleRatio
    for (const l of [this.lights.sun, this.lights.torch]) {
      const shadow = l.shadow
      if (shadow.mapSize.x !== q.shadowMapSize) {
        shadow.mapSize.setScalar(q.shadowMapSize)
        shadow.map?.dispose()
        shadow.map = null
      }
    }
  }
  preset(id: CameraPresetId) {
    this.frozen = id
    const [p, t] = presets[id]
    this.camera.position.set(...p)
    this.camera.lookAt(...t)
    this.camera.updateMatrixWorld()
    if (id === 'S03') this.motion.angle = 45
    if (id === 'S05') {
      this.motion.phase = 4
      this.motion.elapsed = 0.4
    }
    this.flashlight(id === 'S06')
  }
  sync(s: GameState) {
    const a = this.motion,
      m = this.model
    m.seal.position.y = a.sealY
    m.rods.forEach((r) => (r.rotation.y = r.userData.swing * a.rod * 1.5))
    m.doors.forEach((d, i) => (d.rotation.y = ((i ? 1 : -1) * a.angle * Math.PI) / 180))
    this.leak?.update(a, this.ratio)
    this.flashlight(s.flashlight)
    s.pallets.forEach((p, i) => {
      m.pallets[i].position.set(...(p.unloaded ? p.slot : p.origin))
      m.pallets[i].rotation.y = p.unloaded ? (-Math.sign(p.slot[0]) * Math.PI) / 2 : 0
    })
    m.truck.position.set(-5, 0, 4)
    m.truck.rotation.y = 0
    m.mast.position.y = a.lift
    m.mast.rotation.z = 0
    m.piston.scale.y = 1 + a.hydraulic
    m.piston.position.y = m.piston.scale.y / 2
    ;(m.beacon.material as T.MeshBasicMaterial).color.setHex(a.time % 1 < 0.5 ? 0xffc300 : 0xcd5900)
    if (a.active === 'unload') {
      const p = s.pallets[a.index],
        [x, , z] = p.origin,
        [sx, , sz] = p.slot
      const t = a.progress,
        k = a.phase,
        sign = Math.sign(sx),
        turn = (-sign * Math.PI) / 2
      let px = x,
        pz = z,
        rot = 0
      if (k === 0) {
        const prev = s.pallets[a.index - 1]
        const [bx, , bz] = prev ? prev.slot : [-5, 0, 4]
        px = T.MathUtils.lerp(prev ? bx * 0.52 : bx, x + 0.085 * sign, Math.min(1, t * 3))
        pz = T.MathUtils.lerp(bz, z + 1.3, Math.max(0, (t - 0.33) / 0.67))
        rot = prev ? ((sign * Math.PI) / 2) * Math.max(0, 1 - t * 3) : 0
      }
      if (k === 1) {
        pz += 1.3
        px += 0.085 * sign * (1 - t)
      }
      if (k === 2) pz += 1.3 * (1 - t)
      if (k === 4) {
        pz = T.MathUtils.lerp(z, sz, Math.min(1, t / 0.64))
        rot = turn * smooth(T.MathUtils.clamp((t - 0.52) / 0.27, 0, 1))
        px = T.MathUtils.lerp(x, sx, smooth(Math.max(0, (t - 0.64) / 0.36)))
      }
      if (k >= 5) {
        px = sx
        pz = sz
        rot = turn
      }
      if (k === 6) px -= sign * 1.44 * t
      if (this.frozen === 'S05') {
        px = -0.5
        pz = 0.94
        rot = 0
      }
      m.truck.rotation.y = rot
      m.truck.position.set(px + Math.sin(rot) * 0.6, 0, pz + Math.cos(rot) * 0.6)
      if (k === 4 && !this.frozen) {
        const sway = 0.014 * Math.sin(t * 6 * Math.PI) * Math.sin(t * Math.PI) * (1 - t)
        m.mast.rotation.z = sway
      } else m.mast.rotation.z = 0
      if (a.inserted) {
        const load = m.pallets[a.index]
        load.rotation.y = rot
        load.position.set(px, a.lift, pz)
      } else if (k === 6) {
        m.pallets[a.index].position.set(...p.slot)
        m.pallets[a.index].rotation.y = turn
      }
    }
    this.scene.updateMatrixWorld(true)
  }
  dispose() {
    this.scene.remove(this.camera)
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
      }
      if (o instanceof T.Light) o.dispose()
    })
    this.camera.clear()
  }
}
