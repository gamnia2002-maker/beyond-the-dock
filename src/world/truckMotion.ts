import * as T from 'three'
import type { Phase } from '../core/truckLifecycle'
import type { Library } from './materials/procedural-materials'
import { Kit, tube, tyre } from './models/geometry'
import { smooth } from './motion/motion-controller'

export const wheelRadius = 0.51
/** Absolute arc length makes seeking a fixed frame identical to integrating wheel travel. */
export function truckPose(phase: Phase, seconds: number) {
  const t = T.MathUtils.clamp(seconds / 8, 0, 1)
  const u = phase === 'docked' ? 0 : phase === 'departing' ? smooth(t) : 1 - smooth(t)
  const distance = 22 * u,
    yaw = 0.085 * u
  const radius = 22 / 0.085
  return {
    distance,
    x: radius * (1 - Math.cos(yaw)),
    z: -radius * Math.sin(yaw),
    yaw: -yaw,
    articulation: -0.075 * Math.sin(Math.PI * u),
    roll: -distance / wheelRadius,
    reverse: phase === 'arriving',
    brake: (phase === 'arriving' && t > 0.78) || (phase === 'departing' && t < 0.08),
    settle: phase === 'arriving' && t > 0.85 ? 0.012 * Math.sin(((t - 0.85) * Math.PI) / 0.15) : 0,
    vibration: phase === 'docked' ? 0 : 0.003 * Math.sin(seconds * 57) * Math.sin(t * Math.PI),
  }
}

/** Round 3 cab attachment. Local origin is the fifth wheel. All dimensions in metres. */
export function tractor(trailer: T.Group, wheels: T.Group[], lib: Library) {
  const cab = new T.Group(),
    k = new Kit(),
    { coat, zinc, iron, rubber } = lib
  trailer.add(cab)
  const glass = new T.MeshStandardMaterial({ color: 0x183444, metalness: 0.52, roughness: 0.13 })
  k.box(iron, 0, -0.39, -2.2, 1.42, 0.34, 4.6)
    .box(coat, 0, 0.34, -3.3, 2.42, 1.48, 2.15, 0xe0dfcf, { r: 0.12 })
    .box(coat, 0, 1.71, -3.25, 2.38, 1.52, 1.95, 0xdbdace, { r: 0.16 })
    .box(glass, 0, 1.62, -4.21, 2.13, 0.91, 0.08, undefined, { r: 0.04, at: [-0.07, 0, 0] })
    .box(rubber, 0, 0.44, -4.375, 1.68, 0.81, 0.08)
    .box(iron, 0, -0.29, -4.36, 2.43, 0.32, 0.19)
  for (let i = 0; i < 7; i++) k.box(zinc, 0, 0.1 + i * 0.105, -4.425, 1.61, 0.025, 0.03)
  const tail = new T.MeshStandardMaterial({ color: 0xa4130c, emissive: 0xff1808 })
  const reverse = new T.MeshStandardMaterial({ color: 0xd1dae1, emissive: 0xeaffff })
  const lamps = new Kit()
  for (const side of [-1, 1]) {
    k.box(glass, 1.19 * side, 1.62, -3.52, 0.04, 0.86, 1.12)
      .box(iron, 1.29 * side, 1.94, -4, 0.39, 0.05, 0.06)
      .box(rubber, 1.44 * side, 1.68, -4, 0.15, 0.54, 0.23, undefined, { r: 0.055 })
      .box(lib.lamp, side * 1.01, 0.05, -4.38, 0.29, 0.21, 0.06)
    lamps
      .box(rubber, side * 0.91, -0.39, -0.13, 0.52, 0.23, 0.12)
      .box(tail, side * 1.01, -0.39, -0.06, 0.24, 0.15, 0.04)
      .box(reverse, side * 0.79, -0.39, -0.06, 0.14, 0.15, 0.04)
    const hub = new T.Group()
    hub.position.set(side * 1.03, -0.78, -3.54)
    cab.add(hub)
    wheels.push(hub)
    new Kit()
      .add(rubber, tyre(wheelRadius, 0.31), 0, 0, 0)
      .add(zinc, tube(0.31, 0.32, 24), 0, 0, 0, { at: [0, 0, Math.PI / 2] })
      .add(iron, tube(0.16, 0.35, 8), 0, 0, 0, { at: [0, 0, Math.PI / 2] })
      .into(hub)
  }
  lamps.into(trailer)
  k.into(cab)
  return {
    cab,
    tail,
    reverse,
    apply(p: ReturnType<typeof truckPose>) {
      trailer.position.set(p.x, 0, p.z)
      trailer.rotation.y = p.yaw
      cab.position.set(0, p.vibration, -10.6)
      cab.rotation.set(-p.settle, p.articulation, 0)
      wheels.forEach((w) => (w.rotation.x = p.roll))
      tail.emissiveIntensity = p.brake ? 5 : 0.8
      reverse.emissiveIntensity = p.reverse ? 4 : 0
    },
  }
}
