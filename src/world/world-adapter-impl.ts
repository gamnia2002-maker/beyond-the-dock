import * as T from 'three'
import type { WorldAdapter } from '../contracts/world-adapter'
import type { CameraPresetId, CollisionProxy, GameState, QualityProfile } from '../contracts/types'
import { ResourcePool } from './resourcePool'
import { truckPose } from './truckMotion'
import type { Phase } from '../core/truckLifecycle'
import { views, type View } from '../controls/navigation'
import { hallLighting, headlamps, lighting } from './lighting/dock-lighting'
import { LIGHTING_PRESETS, type LightingPreset } from './lighting/indirectMixer'
import { FactoryDust } from './effects/factoryDust'
import { acquire, release } from './materials/procedural-materials'

import { DockMotion, smooth } from './motion/motion-controller'
import { V04CartonLayer } from './v04Cartons'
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
const WHEEL = 0.266
export class DockWorld implements WorldAdapter {
  scene = new T.Scene()
  motion: DockMotion
  readonly pool: ResourcePool
  readonly v04Cartons: V04CartonLayer
  readonly dust = new FactoryDust()
  lightingPreset: LightingPreset = 'day'
  private hall
  private dustTime = 0
  private doorOpen = false
  private pass = -1
  private moving = false
  private model
  private lights
  private leak
  private ratio = 0.6
  private frozen?: CameraPresetId
  private trail = new T.Vector3()
  private spin = 0
  private alive = true
  constructor(
    public camera: T.PerspectiveCamera,
    s: GameState,
  ) {
    const lib = acquire()
    this.pool = new ResourcePool(this.scene, lib)
    this.model = this.pool.model
    this.leak = this.pool.leak
    this.lights = lighting(this.scene, camera)
    headlamps(this.model.truck)
    this.hall = hallLighting(this.scene, this.lights, this.model.factory, lib.sky)
    this.setLightingPreset('day')
    this.scene.add(this.dust.points)
    this.v04Cartons = new V04CartonLayer(this.scene)
    this.motion = new DockMotion(s)
    this.reset(s)
  }
  reset(s: GameState) {
    this.frozen = undefined
    this.moving = false
    this.spin = 0
    this.pool.reset(s)
    this.motion = new DockMotion(s)
    // A restored scene starts settled, so doors that are already moving or open raise no dust.
    this.doorOpen = this.motion.active === 'open' || this.motion.angle > 0
    this.pass = -1
    this.sync(s)
  }
  setLightingPreset(preset: LightingPreset) {
    if (!Object.hasOwn(LIGHTING_PRESETS, preset)) return
    this.lightingPreset = preset
    this.hall.apply(preset)
  }
  /** One puff as the gasket breaks, one scuff as each load rolls off the leveller. */
  private stir() {
    const a = this.motion,
      open = a.active === 'open' || a.angle > 0,
      pass = a.active === 'unload' && a.phase === 4 ? a.index : -1
    if (!this.frozen) {
      if (open && !this.doorOpen) this.dust.triggerDoorBurst()
      if (pass >= 0 && pass !== this.pass) this.dust.triggerForkliftBurst(this.model.truck.position)
    }
    this.doorOpen = open
    this.pass = pass
    this.dust.update(Math.max(0, a.time - this.dustTime), this.ratio)
    this.dustTime = a.time
  }
  /** Estimated adaptation level. It follows the same falloff as sky light inside the container. */
  private luminance() {
    const { x, z } = this.camera.position,
      w = LIGHTING_PRESETS[this.lightingPreset].weights,
      hall = 0.05 + 0.13 * w.sky
    return Math.abs(x) < 1.2 && z < 0 ? hall * (0.085 + 0.915 * Math.exp(z * 0.42)) : hall
  }
  travel(phase: Phase, time: number) {
    this.moving = phase !== 'docked'
    this.pool.rig.apply(truckPose(phase, time))
  }
  entity(id: string) {
    return (
      this.model.entities.get(id) ?? this.model.entities.get(id.replace(/Overview$/, '').replace(/^tag/, ''))
    )
  }
  /** Top-centre of a pallet load, where a hand-carried carton is lifted from. */
  palletAnchor(palletId: string) {
    const i = this.pool.model.pallets.findIndex((_, k) => 'P' + String(k + 1).padStart(2, '0') === palletId)
    const load = i >= 0 ? this.pool.model.pallets[i] : undefined
    if (!load) return null
    const v = load.getWorldPosition(new T.Vector3())
    return { x: v.x, y: v.y + 1.25, z: v.z }
  }
  /** Pallet the camera is aimed at, if any, within maxDistance. */
  pickPallet(camera: T.PerspectiveCamera, maxDistance = 4.5): string | null {
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(0, 0), camera)
    ray.far = maxDistance
    let best: { id: string; d: number } | null = null
    this.pool.model.pallets.forEach((load, i) => {
      if (!load.visible) return
      // Pallet meshes are merged batches, so test the ray against the load's world bounds.
      const box = new T.Box3().setFromObject(load)
      const point = ray.ray.intersectBox(box, new T.Vector3())
      if (!point && !box.containsPoint(ray.ray.origin)) return
      const d = point ? point.distanceTo(ray.ray.origin) : 0
      if (d <= maxDistance && (!best || d < best.d)) best = { id: 'P' + String(i + 1).padStart(2, '0'), d }
    })
    return best ? (best as { id: string }).id : null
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
    this.lights.torch.rig.visible = on
  }
  quality(q: QualityProfile) {
    this.ratio = q.particleRatio
    for (const { shadow } of [this.lights.sun, this.lights.torch.light])
      if (shadow.mapSize.x !== q.shadowMapSize) {
        shadow.mapSize.setScalar(q.shadowMapSize)
        shadow.map?.dispose()
        shadow.map = null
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
  /** The severed seal turns flat as it drops, with the pin parting from the lock body. */
  private poseSeal() {
    const { seal } = this.model,
      { pin, body } = seal.userData as { pin: T.Group; body: T.Group },
      c = T.MathUtils.clamp((1.16 - this.motion.sealY) / 1.065, 0, 1)
    seal.position.y = this.motion.sealY
    body.rotation.x = (-c * Math.PI) / 2
    body.position.y = -0.0715 * c
    pin.rotation.z = 1.46 * c
    pin.position.set(-0.075 * c, -0.0785 * c, 0.035 * c)
  }
  /** Tyres turn by the ground distance covered along the truck heading. */
  private rollWheels() {
    const { truck, roll } = this.model,
      moved = truck.position.clone().sub(this.trail),
      travel = -moved.x * Math.sin(truck.rotation.y) - moved.z * Math.cos(truck.rotation.y)
    if (moved.length() < 1.5) this.spin = (this.spin - travel / WHEEL) % (Math.PI * 2)
    this.trail.copy(truck.position)
    roll(this.spin)
  }
  sync(s: GameState) {
    const a = this.motion,
      m = this.model
    this.poseSeal()
    const c = s.incident
    // The bend is modelled in the damaged bolt. Its loosened barrel only hangs off line.
    m.seal.userData.body.rotation.z = c?.anomalies.includes('seal_damaged') && a.sealY > 1 ? -0.16 : 0
    this.pool.damage.update(a.time, this.ratio, this.moving)
    m.seal.visible = !this.moving || a.sealY > 1
    m.rods.forEach((r) => (r.rotation.y = r.userData.swing * (this.moving ? 0 : a.rod) * 1.5))
    // The overlapping right leaf leads; the left follows once its gasket clears.
    const lag = a.active === 'open' && !this.frozen ? 9 * Math.sin((Math.PI * a.angle) / 135) : 0
    const angle = this.moving ? 0 : a.angle
    m.doors.forEach((d, i) => {
      d.rotation.y = ((i ? angle : -Math.max(0, angle - lag)) * Math.PI) / 180
    })
    const carried = (i: number) => a.active === 'unload' && a.index === i && a.inserted
    this.leak?.update(a, this.ratio, (i) => !!s.pallets[i] && !s.pallets[i].unloaded && !carried(i))
    this.flashlight(s.flashlight)
    this.lights.torch.update(this.camera, a.time, !!this.frozen)
    s.pallets.forEach((p, i) => {
      const load = m.pallets[i],
        seep = load.userData.seep as T.Object3D | undefined
      load.position.set(...(p.unloaded ? p.slot : p.origin))
      load.rotation.set(0, p.unloaded ? (-Math.sign(p.slot[0]) * Math.PI) / 2 : 0, 0)
      if (c?.affected.pallet_shifted?.includes(p.id)) {
        load.rotation.z = Math.sign(p.origin[0]) * 0.074 * c.severity
        load.position.y += 0.029 * c.severity
        load.position.z += 0.12 * c.severity
      }
      if (!p.unloaded && this.moving) {
        load.position.applyQuaternion(m.trailer.quaternion).add(m.trailer.position)
        load.rotation.y += m.trailer.rotation.y
      }
      if (seep) seep.visible = !carried(i)
    })
    m.truck.position.set(-5, 0, 4)
    m.truck.rotation.y = 0
    m.mast.position.y = a.lift + a.cushion
    m.mast.rotation.set(a.tilt, 0, 0)
    m.chassis.rotation.x = this.frozen ? 0 : a.pitch
    m.piston.scale.y = 1 + a.hydraulic
    m.piston.position.y = m.piston.scale.y / 2
    m.sweep.rotation.y = a.time * 5.6
    m.beacon.material.color.setHex(Math.sin(a.time * 11.2) > 0 ? 0xffb21a : 0xd86400)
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
        px = T.MathUtils.lerp(prev ? bx * 0.52 : bx, x + 0.085 * sign, smooth(Math.min(1, t * 3)))
        pz = T.MathUtils.lerp(bz, z + 1.3, smooth(Math.max(0, (t - 0.33) / 0.67)))
        rot = prev ? ((sign * Math.PI) / 2) * (1 - smooth(Math.min(1, t * 3))) : 0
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
      if (k === 4 && !this.frozen)
        m.mast.rotation.z = 0.012 * Math.sin(t * 6 * Math.PI) * Math.sin(t * Math.PI) * (1 - t)
      const load = m.pallets[a.index]
      if (a.inserted) {
        // The load is rigid with the forks, so tilt, sway and oil cushion all carry over.
        load.quaternion.copy(m.truck.quaternion).multiply(m.mast.quaternion)
        load.position.set(0, 0, -0.6).applyQuaternion(load.quaternion).add(m.truck.position)
        load.position.y += m.mast.position.y
      } else if (k === 6) {
        load.position.set(...p.slot)
        load.rotation.set(0, turn, 0)
      }
    }
    this.rollWheels()
    this.stir()
    this.scene.userData.luminance = this.luminance()
    this.scene.updateMatrixWorld(true)
  }
  dispose() {
    if (!this.alive) return
    this.alive = false
    this.dust.dispose()
    this.hall.dispose()
    // The camera is still attached here, so the flashlight rig is released as well.
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Points) {
        o.geometry.dispose()
        const list: T.Material[] = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of list) if (!m.userData.shared) m.dispose()
      }
      if (o instanceof T.InstancedMesh) o.dispose()
      if (o instanceof T.Light) o.dispose()
    })
    this.scene.environment = null
    this.scene.remove(this.camera)
    this.camera.clear()
    this.scene.clear()
    release()
  }
}
