import * as T from 'three'
import type { XYZ } from '../contracts/types'
import type { Phase } from '../core/truckLifecycle'
import type { Library } from './materials/procedural-materials'
import { loft } from './damageVariants'
import { Kit, plate, sheet, slab, tube, tyre, wave } from './models/geometry'
import { smooth } from './motion/motion-controller'

const { clamp, smoothstep } = T.MathUtils
const quarter = Math.PI / 2,
  reach = 22
export const wheelRadius = 0.51
/** Launch, cruise and stop times in seconds within the eight second phase. */
const drives = {
  departing: { start: 0.6, ramp: 2.2, brake: 8, stop: 9 },
  arriving: { start: 0, ramp: 2.6, brake: 5, stop: 7.8 },
}
/** Distance covered at a top speed of one, with smoothstep speed changes at both ends. */
function covered(t: number, { start, ramp, brake, stop }: (typeof drives)['departing']) {
  const rise = clamp((t - start) / ramp, 0, 1),
    fall = clamp((t - brake) / (stop - brake), 0, 1)
  return (
    ramp * (rise ** 3 - rise ** 4 / 2) +
    clamp(t, start + ramp, brake) -
    start -
    ramp +
    (stop - brake) * (fall - fall ** 3 + fall ** 4 / 2)
  )
}
/** Absolute arc length makes seeking a fixed frame identical to integrating wheel travel. */
export function truckPose(phase: Phase, seconds: number) {
  const s = clamp(seconds, 0, 8),
    moving = phase !== 'docked',
    leaving = phase === 'departing',
    backing = phase === 'arriving',
    drive = drives[leaving ? 'departing' : 'arriving'],
    part = covered(s, drive) / covered(8, drive)
  const u = moving ? clamp(leaving ? part : 1 - part, 0, 1) : 0,
    distance = reach * u,
    yaw = 0.085 * u,
    radius = reach / 0.085,
    rise = clamp((s - drive.start) / drive.ramp, 0, 1),
    fall = clamp((s - drive.brake) / (drive.stop - drive.brake), 0, 1)
  // The diesel shudders as it catches, then settles to idle. It stops before the docked frame.
  const crank = leaving ? 1 + 1.5 * Math.exp(-(((s - 0.35) / 0.24) ** 2)) : 1,
    running = smoothstep(s, 0, 0.12) * (backing ? 1 - smoothstep(s, 7.5, 8) : 1)
  // Backing needs a correction each way before the rig straightens on the dock.
  const bend = Math.sin(Math.PI * u),
    weave = backing ? Math.sin(2 * Math.PI * u) : 0
  return {
    phase,
    distance,
    x: radius * (1 - Math.cos(yaw)),
    z: -radius * Math.sin(yaw),
    yaw: -yaw,
    articulation: -0.058 * bend - 0.021 * weave,
    /** Front axle angle about its king pins. */
    steer: backing ? 0.2 * Math.cos(Math.PI * u) * bend + 0.12 * weave : -0.16 * bend,
    roll: -distance / wheelRadius,
    reverse: backing,
    brake: (backing && s > 4.9) || (leaving && s < 0.55),
    /** Flash level from 0 to 1 while backing. */
    hazard: backing ? smoothstep(Math.sin(seconds * 9.4 + 2.95), -0.1, 0.25) : 0,
    /** Cab pitch on its springs, nose up. Both a launch and a stop in reverse push the same way. */
    settle: !moving
      ? 0
      : leaving
        ? 0.03 * rise * (1 - rise)
        : 0.036 * fall * (1 - fall) - 0.018 * rise * (1 - rise) + 0.006 * Math.sin(smoothstep(s, 7.5, 8) * Math.PI * 2),
    vibration: moving
      ? running * crank * (0.0013 * Math.sin(seconds * 71) + 0.0008 * Math.sin(seconds * 113 + 1))
      : 0,
    /** Yard vehicle progress over the whole exchange. It is centred exactly when the trucks change. */
    crossing: moving ? (leaving ? s : 8 + s) / 16 : 0,
  }
}

/** Upper arc of a mudguard with real thickness, centred on an axle running along X. */
function guard(radius: number, width: number, from: number, to: number) {
  return loft(
    Array.from({ length: 17 }, (_, i) => {
      const a = from + ((to - from) * i) / 16,
        at = (r: number, x: number): XYZ => [x, Math.sin(a) * r, Math.cos(a) * r]
      return [at(radius, -width / 2), at(radius, width / 2), at(radius - 0.014, width / 2), at(radius - 0.014, -width / 2)]
    }),
    { flat: true },
  )
}
/** One hub with tyres, dished rim, hand holes, wheel nuts and a hub cap. */
function wheel(lib: Library, side: number, dual: boolean) {
  const k = new Kit(),
    face = dual ? 0.135 * side : 0,
    axis: XYZ = [0, 0, -side * quarter]
  if (dual) for (const x of [-0.135, 0.135]) k.add(lib.rubber, tyre(wheelRadius, 0.23, 28), x, 0, 0)
  else k.add(lib.rubber, tyre(wheelRadius, 0.3, 32), 0, 0, 0)
  // Listed from the bead to the hub, so the surface faces outward.
  const profile = dual
    ? [
        [0.3, 0.085],
        [0.287, 0.122],
        [0.262, 0.118],
        [0.25, -0.03],
        [0.215, -0.052],
        [0.13, -0.046],
        [0.118, 0.045],
        [0.095, 0.1],
        [0.03, 0.108],
        [0, 0.108],
      ]
    : [
        [0.3, 0.115],
        [0.287, 0.152],
        [0.262, 0.148],
        [0.246, 0.05],
        [0.215, 0.034],
        [0.13, 0.046],
        [0.118, 0.095],
        [0.085, 0.128],
        [0.03, 0.136],
        [0, 0.136],
      ]
  k.add(
    lib.chrome,
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      40,
    ),
    face,
    0,
    0,
    { at: axis, tint: dual ? 0xa9adae : 0xe4e6e6 },
  )
  // Drum behind the disc closes the wheel from every angle.
  k.add(lib.iron, tube(0.292, dual ? 0.2 : 0.05, 28), dual ? -face : -0.05 * side, 0, 0, { at: axis })
  const deck = profile[4][1]
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2,
      b = a + Math.PI / 10,
      out = (h: number) => face + side * (deck + h)
    k.add(lib.chrome, tube(0.0165, 0.034, 6), out(0.021), Math.cos(a) * 0.17, Math.sin(a) * 0.17, { at: axis })
    k.add(lib.iron, tube(0.006, 0.05, 8), out(0.027), Math.cos(a) * 0.17, Math.sin(a) * 0.17, { at: axis })
    k.add(lib.rubber, tube(0.0185, 0.01, 12), out(0.0), Math.cos(b) * 0.212, Math.sin(b) * 0.212, { at: axis })
  }
  return k
}
const nose = 0.298
/** Day cab over the front axle. Coordinates share the fifth wheel origin with the frame. */
function cabin(lib: Library, flash: T.Material, clear: T.Material, head: T.Material) {
  const k = new Kit(),
    { paintwork, chrome, glass, rubber, iron, coat, print, machine } = lib,
    silver = 0xd3d8d6,
    slate = 0x25414d,
    dark = 0x1a1d1f
  /** Side outline in forward distance and height, extruded across the cab with rounded edges. */
  const pressing = (outline: number[][], width: number, tint: number) => {
    const shape = new T.Shape()
    outline.forEach(([a, y], i) => (i ? shape.lineTo(a, y) : shape.moveTo(a, y)))
    const g = new T.ExtrudeGeometry(shape, {
      depth: width - 0.12,
      steps: 1,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelOffset: -0.05,
      bevelSegments: 5,
    })
    g.translate(0, 0, 0.06 - width / 2)
    k.add(paintwork, g, 0, 0, 0, { at: [0, quarter, 0], tint })
  }
  pressing(
    [
      [2.2, -0.12],
      [4.28, -0.12],
      [4.34, 0.75],
      [4.3, 0.95],
      [4.02, 1.86],
      [3.78, 1.98],
      [2.2, 1.98],
    ],
    2.42,
    silver,
  )
  // Air deflector carries the flow over the container.
  pressing(
    [
      [2.3, 1.94],
      [3.72, 1.94],
      [3.36, 2.28],
      [2.86, 2.5],
      [2.3, 2.54],
    ],
    1.96,
    silver,
  )
  // Windscreen: rubber surround, raked tinted glass, wipers and visor.
  k.box(rubber, 0, 1.405, -4.166, 2.14, 0.9, 0.03, undefined, { r: 0.008, at: [nose, 0, 0], tile: 0.4 })
    .box(glass, 0, 1.41, -4.181, 2.03, 0.79, 0.016, undefined, { r: 0.005, at: [nose, 0, 0] })
    .box(machine, 0, 1.9, -4.12, 2.2, 0.03, 0.3, dark, { r: 0.009, at: [-0.22, 0, 0] })
  for (const x of [-0.62, 0.34]) {
    k.box(iron, x, 1.2, -4.263, 0.016, 0.5, 0.012, undefined, { r: 0.003, at: [nose, 0, -0.86] })
    k.box(rubber, x + 0.13, 1.3, -4.238, 0.014, 0.6, 0.014, undefined, { r: 0.003, at: [nose, 0, -1.16] })
  }
  // Grille with a chrome frame, horizontal vanes and dark core behind them.
  k.box(rubber, 0, 0.42, -4.325, 1.54, 0.74, 0.06, undefined, { r: 0.02, tile: 0.3 })
  for (let i = 0; i < 8; i++) k.box(chrome, 0, 0.13 + i * 0.083, -4.366, 1.46, 0.022, 0.05, undefined, { r: 0.006, at: [0.42, 0, 0] })
  for (const x of [-0.49, 0, 0.49]) k.box(iron, x, 0.42, -4.356, 0.022, 0.7, 0.03)
  for (const y of [0.05, 0.795]) k.box(chrome, 0, y, -4.366, 1.6, 0.036, 0.05, undefined, { r: 0.012 })
  k.box(paintwork, 0, 0.885, -4.326, 2.2, 0.075, 0.04, slate, { r: 0.012 })
  for (const s of [-1, 1]) {
    k.box(chrome, s * 0.79, 0.42, -4.366, 0.036, 0.78, 0.05, undefined, { r: 0.012 })
    // Twin round lamps in a dark housing with an amber corner marker.
    k.box(rubber, s * 0.985, 0.2, -4.315, 0.36, 0.31, 0.07, undefined, { r: 0.022, tile: 0.3 })
    for (const x of [0.905, 1.065]) {
      k.add(chrome, new T.TorusGeometry(0.066, 0.011, 8, 28), s * x, 0.215, -4.354, {})
      k.add(chrome, tube(0.066, 0.014, 28, 0.04), s * x, 0.215, -4.35, { at: [quarter, 0, 0], tint: 0xa9b2b6 })
      k.add(head, tube(0.043, 0.014, 24), s * x, 0.215, -4.358, { at: [quarter, 0, 0] })
    }
    k.box(clear, s * 0.985, 0.095, -4.354, 0.31, 0.026, 0.02, undefined, { r: 0.006 })
    k.box(flash, s * 1.19, 0.3, -4.21, 0.052, 0.13, 0.13, undefined, { r: 0.015 })
    // Side window, door shut lines, handle and grab rails.
    k.box(rubber, s * 1.207, 1.37, -3.44, 0.016, 0.69, 1.02, undefined, { r: 0.004, tile: 0.4 })
      .box(glass, s * 1.212, 1.37, -3.44, 0.016, 0.61, 0.94, undefined, { r: 0.004 })
      .box(rubber, s * 1.215, 1.37, -3.72, 0.014, 0.61, 0.022, undefined, { r: 0.003 })
    for (const z of [-2.86, -4.03]) k.box(rubber, s * 1.209, 0.82, z, 0.005, 1.78, 0.011, undefined, { r: 0 })
    for (const y of [-0.055, 1.755]) k.box(rubber, s * 1.209, y, -3.445, 0.005, 0.011, 1.17, undefined, { r: 0 })
    k.box(rubber, s * 1.209, 0.79, -2.99, 0.008, 0.075, 0.19, undefined, { r: 0.002 })
      .box(chrome, s * 1.222, 0.8, -2.99, 0.016, 0.026, 0.165, undefined, { r: 0.005 })
      .add(chrome, tube(0.014, 0.95, 12), s * 1.262, 0.75, -2.74, {})
    for (const y of [0.3, 1.2]) k.add(chrome, tube(0.012, 0.055, 10), s * 1.236, y, -2.74, { at: [0, 0, quarter] })
    k.box(paintwork, s * 1.208, 0.42, -3.3, 0.008, 0.16, 1.9, slate, { r: 0.002 })
    k.add(print, plate('bay04', 0.27, 0.245), s * 1.2155, 0.42, -3.42, { at: [0, s * quarter, 0] })
    // Main and wide angle mirrors on a braced arm.
    for (const y of [1.72, 1.02])
      k.add(iron, tube(0.013, 0.34, 10), s * 1.33, y, -4.02, { at: [0, s * 0.25, quarter] })
    k.add(iron, tube(0.013, 0.78, 10), s * 1.475, 1.37, -4.065, {})
      .box(chrome, s * 1.485, 1.46, -4.1, 0.205, 0.44, 0.085, undefined, { r: 0.024 })
      .box(glass, s * 1.485, 1.46, -4.054, 0.172, 0.4, 0.012, 0xd8e6ec, { r: 0.003 })
      .box(chrome, s * 1.485, 1.1, -4.1, 0.2, 0.19, 0.085, undefined, { r: 0.024 })
      .box(glass, s * 1.485, 1.1, -4.054, 0.168, 0.155, 0.012, 0xd8e6ec, { r: 0.003 })
    // Rotating beacons sit on the deflector.
    k.add(iron, tube(0.075, 0.03, 20), s * 0.68, 2.55, -2.56)
      .add(flash, tube(0.058, 0.095, 20, 0.046), s * 0.68, 2.61, -2.56)
      .add(coat, tube(0.05, 0.012, 20), s * 0.68, 2.663, -2.56, { tint: dark })
  }
  // Five clearance lamps along the roof edge.
  for (const x of [-0.98, -0.5, 0, 0.5, 0.98]) {
    k.box(iron, x, 1.965, -3.84, 0.12, 0.022, 0.07, undefined, { r: 0.006, at: [-0.3, 0, 0] })
    k.add(clear, new T.SphereGeometry(0.03, 14, 8, 0, Math.PI * 2, 0, quarter), x, 1.973, -3.845, { at: [-0.45, 0, 0] })
  }
  // Rear bulkhead window and air connections.
  k.box(rubber, 0, 1.4, -2.196, 1.1, 0.5, 0.02, undefined, { r: 0.006, tile: 0.4 }).box(
    glass,
    0,
    1.4,
    -2.188,
    1.03,
    0.43,
    0.014,
    undefined,
    { r: 0.004 },
  )
  k.box(iron, 0, 0.42, -2.18, 0.62, 0.13, 0.05)
  return k
}
/** Everything below the cab: rails, axles, coupling, tanks, exhaust, guards and bumper. */
function frame(lib: Library) {
  const k = new Kit(),
    { iron, zinc, chrome, rubber, coat, tread, machine, hazard } = lib,
    dark = 0x1a1d1f
  for (const s of [-1, 1]) {
    k.box(iron, s * 0.42, -0.68, -1.5, 0.09, 0.24, 5.3, undefined, { r: 0.008 })
    for (let i = 0; i < 12; i++) k.add(zinc, tube(0.012, 0.014, 6), s * 0.471, -0.64, 0.95 - i * 0.43, { at: [0, 0, quarter] })
    for (const z of [0.55, -0.75]) {
      k.add(coat, guard(0.575, 0.56, 0.35, Math.PI - 0.35), s * 0.925, -0.78, z, { tint: dark })
      // Leaf pack and damper.
      for (let i = 0; i < 4; i++) k.box(iron, s * 0.42, -0.83 - i * 0.022, z, 0.075, 0.018, 1.02 - i * 0.2, undefined, { r: 0.003 })
      k.add(zinc, tube(0.032, 0.34, 12), s * 0.53, -0.72, z - 0.22, { at: [0.3, 0, 0] })
    }
    k.add(coat, guard(0.6, 0.35, 0.2, Math.PI - 0.2), s * 1.03, -0.78, -3.54, { tint: dark })
    // Cab access steps, bumper lamps and towing eyes.
    for (const y of [-0.34, -0.66]) k.box(tread, s * 1.08, y, -2.72, 0.24, 0.032, 0.4, undefined, { tile: 0.3 })
    for (const z of [-2.54, -2.9]) k.box(iron, s * 1.17, -0.42, z, 0.02, 0.6, 0.035)
    k.box(rubber, s * 0.86, -0.4, -4.505, 0.24, 0.13, 0.02, undefined, { r: 0.006 })
      .box(chrome, s * 0.86, -0.4, -4.514, 0.19, 0.085, 0.014, undefined, { r: 0.004 })
      .add(iron, new T.TorusGeometry(0.05, 0.016, 8, 20), s * 0.42, -0.57, -4.5, { at: [0, quarter, 0] })
      .box(hazard, s * 1.09, -0.52, -4.507, 0.24, 0.07, 0.008, undefined, { r: 0, tile: 0.35 })
  }
  // Pressed steel bumper with returned ends and a polished cap.
  k.box(iron, 0, -0.45, -4.38, 2.44, 0.56, 0.24, 0xc4c8ca, { r: 0.045 })
    .box(chrome, 0, -0.165, -4.38, 2.3, 0.022, 0.21, undefined, { r: 0.007 })
    .box(rubber, 0, -0.4, -4.506, 0.86, 0.15, 0.014, undefined, { r: 0.004, tile: 0.3 })
  for (const z of [0.55, -0.75]) {
    k.add(iron, tube(0.085, 1.5, 16), 0, -0.78, z, { at: [0, 0, quarter] }).add(
      iron,
      new T.SphereGeometry(0.2, 20, 14),
      0,
      -0.78,
      z,
    )
  }
  k.box(iron, 0, -0.84, -3.54, 1.7, 0.09, 0.11)
    .add(iron, tube(0.045, 2.6, 12), 0, -0.8, -1.9, { at: [quarter, 0, 0] })
    .box(iron, 0, -0.86, -3.3, 0.6, 0.3, 0.9, 0x8f8a83, { r: 0.05 })
  // Coupling: greased plate, throat and pedestal under the king pin.
  k.add(iron, tube(0.46, 0.036, 40), 0, -0.483, 0, { tint: 0xb4b7b8 })
    .add(rubber, tube(0.4, 0.005, 40), 0, -0.463, 0)
    .add(zinc, tube(0.045, 0.06, 18), 0, -0.45, 0)
    .box(iron, 0, -0.53, 0.05, 0.84, 0.07, 0.42)
    .box(iron, 0, -0.487, 0.48, 0.5, 0.03, 0.3, undefined, { r: 0.008, at: [0.12, 0, 0] })
    .box(tread, 0, -0.5, -1.82, 1.28, 0.022, 0.6, undefined, { tile: 0.4 })
  // Polished fuel tank on the left, batteries and air reservoirs on the right.
  k.add(chrome, tube(0.275, 1.12, 36), -0.93, -0.75, -1.95, { at: [quarter, 0, 0], tint: 0xc9cdce })
  for (const z of [-1.55, -2.35]) k.add(iron, tube(0.281, 0.045, 36), -0.93, -0.75, z, { at: [quarter, 0, 0] })
  k.add(iron, tube(0.05, 0.05, 16), -1.05, -0.47, -2.2)
    .box(coat, 0.93, -0.72, -2.22, 0.46, 0.46, 0.5, dark, { r: 0.02 })
    .box(tread, 0.93, -0.482, -2.22, 0.47, 0.014, 0.51, undefined, { tile: 0.3 })
  for (const y of [-0.62, -0.88]) k.add(zinc, tube(0.115, 0.56, 24), 0.93, y, -1.62, { at: [quarter, 0, 0] })
  // Vertical exhaust with a slotted heat shield.
  k.add(chrome, tube(0.055, 2.9, 22), 1.0, 0.95, -1.99)
    .add(chrome, tube(0.085, 1.25, 24), 1.0, 0.92, -1.99, { tint: 0xd2d5d6 })
    .add(iron, tube(0.05, 0.02, 20), 1.0, 2.402, -1.99, { tint: 0x33302e })
  for (let i = 0; i < 9; i++)
    for (const a of [0.2, 0.9, 1.6])
      k.box(rubber, 1.0 + Math.sin(a) * 0.084, 0.42 + i * 0.125, -1.99 + Math.cos(a) * 0.084, 0.034, 0.05, 0.006, undefined, {
        r: 0.001,
        at: [0, a, 0],
      })
  // Coiled air and electrical lines between the bulkhead and the trailer.
  for (const [x, tint] of [
    [-0.2, 0xa8231a],
    [0, 0x22262a],
    [0.2, 0x1e569c],
  ]) {
    const coil = Array.from({ length: 90 }, (_, i) => {
      const t = i / 89,
        a = t * Math.PI * 16,
        loose = 0.045 * Math.sin(t * Math.PI)
      return new T.Vector3(
        x + Math.cos(a) * loose,
        0.4 - 0.62 * t - 0.16 * Math.sin(t * Math.PI),
        -2.15 + 0.52 * t + Math.sin(a) * loose,
      )
    })
    k.add(machine, new T.TubeGeometry(new T.CatmullRomCurve3(coil), 180, 0.0095, 6), 0, 0, 0, { tint })
  }
  return k
}

/**
 * Bidirectional terminal carrier with one 40 foot box. It crosses the yard lane during an exchange,
 * so its load is between the dock and the gate at the moment one truck becomes the next.
 */
function yardCarrier(scene: T.Object3D, lib: Library) {
  const g = new T.Group(),
    k = new Kit(),
    { coat, iron, hazard, rubber, zinc } = lib,
    box = 0x7f8a86,
    post = 0x5f6a67
  g.position.z = -6.5
  g.rotation.y = -quarter
  scene.add(g)
  k.box(coat, 0, 1.85, 0, 2.34, 2.78, 12.05, box, { r: 0, tile: 3 })
  for (const s of [-1, 1]) {
    k.add(
      coat,
      sheet(
        wave(-5.95, 5.95, 0.278, 0.034),
        0.52,
        3.18,
        (t, o, y) => [s * (1.19 + o), y, t],
        [s, 0, 0],
        (t, y) => [t / 3, y / 3],
      ),
      0,
      0,
      0,
      { tint: box },
    )
    for (const y of [0.46, 3.24]) k.box(coat, s * 1.17, y, 0, 0.12, 0.13, 12.19, post, { r: 0.008 })
    for (const z of [-6.01, 6.01]) k.box(coat, s * 1.14, 1.85, z, 0.16, 2.9, 0.17, post, { r: 0.01 })
    k.box(coat, 0, 0.02, s * 7.0, 2.7, 0.75, 0.8, 0xd8dad2, { r: 0.06 })
      .box(hazard, 0, -0.18, s * 7.41, 2.6, 0.2, 0.012, undefined, { r: 0, tile: 0.7 })
      .box(rubber, 0, -0.56, s * 7.36, 2.5, 0.22, 0.14, undefined, { r: 0.04, tile: 0.4 })
      .add(zinc, tube(0.05, 0.36, 14), s * 0.9, 0.57, s * 7.05)
  }
  k.box(coat, 0, 0.12, 0, 2.7, 0.52, 13.4, 0xd8dad2, { r: 0.03 }).box(iron, 0, -0.32, 0, 1.5, 0.5, 13)
  k.into(g)
  const radius = 0.5,
    places = [-5.4, -4, 4, 5.4].flatMap((z) => [-1.12, 1.12].map((x): XYZ => [x, radius - 1.3, z])),
    rims = new Kit()
      .add(rubber, tyre(radius, 0.4, 24), 0, 0, 0)
      .add(coat, tube(0.29, 0.34, 24), 0, 0, 0, { at: [0, 0, quarter], tint: 0xb9bdba })
      .add(iron, tube(0.12, 0.38, 16), 0, 0, 0, { at: [0, 0, quarter] })
      .repeat(
        g,
        places.map((p) => ({ p })),
      ),
    pose = new T.Matrix4()
  let from = -1,
    last: Phase = 'docked'
  return (p: ReturnType<typeof truckPose>) => {
    // It parks where it stopped and returns with the next truck.
    if (p.phase === 'docked' && last === 'arriving') from = -from
    last = p.phase
    const x = from * (34 - 68 * smooth(p.crossing))
    if (g.position.x === x) return
    g.position.x = x
    pose.makeRotationX(-x / radius)
    for (const rim of rims) {
      places.forEach((at, i) => rim.setMatrixAt(i, pose.setPosition(...at)))
      rim.instanceMatrix.needsUpdate = true
    }
  }
}

/** Tractor, trailer rear lamps and yard traffic. Local origin is the fifth wheel. Metres throughout. */
export function tractor(trailer: T.Group, wheels: T.Group[], lib: Library) {
  const cab = new T.Group(),
    springs = new T.Group(),
    body = new T.Group(),
    lens = (color: number, emissive: number) =>
      new T.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.16 }),
    tail = lens(0x8a100b, 0xff1808),
    reverse = lens(0xd1dae1, 0xeaffff),
    flash = lens(0xc46a0c, 0xff8a10),
    clear = lens(0xc9790f, 0xffa020),
    head = lens(0xdfe6ea, 0xf2f7ff)
  trailer.add(cab)
  // The cab pitches about its suspension while the axles stay on the ground.
  const pivot: XYZ = [0, -0.3, -3.1]
  springs.position.set(...pivot)
  body.position.set(-pivot[0], -pivot[1], -pivot[2])
  springs.add(body)
  cab.add(springs)
  frame(lib).into(cab)
  cabin(lib, flash, clear, head).into(body)
  const steering = [-1, 1].map((side) => {
    const knuckle = new T.Group(),
      hub = new T.Group()
    knuckle.position.set(side * 1.03, -0.78, -3.54)
    knuckle.add(hub)
    cab.add(knuckle)
    wheels.push(hub)
    wheel(lib, side, false).into(hub)
    for (const z of [0.55, -0.75]) {
      const pair = new T.Group()
      pair.position.set(side * 0.925, -0.78, z)
      cab.add(pair)
      wheels.push(pair)
      wheel(lib, side, true).into(pair)
    }
    return knuckle
  })
  // Trailer rear: sealed lamp clusters, underrun bar, reflective tape and flaps.
  const rear = new Kit()
  for (const s of [-1, 1]) {
    rear
      .box(lib.iron, s * 0.86, -0.39, -0.14, 0.66, 0.24, 0.12, undefined, { r: 0.014 })
      .box(lib.rubber, s * 0.86, -0.39, -0.078, 0.62, 0.2, 0.012, undefined, { r: 0.004 })
      .add(tail, tube(0.07, 0.03, 26, 0.062), s * 1.08, -0.39, -0.062, { at: [quarter, 0, 0] })
      .add(tail, tube(0.07, 0.03, 26, 0.062), s * 0.92, -0.39, -0.062, { at: [quarter, 0, 0] })
      .add(flash, tube(0.052, 0.03, 24, 0.045), s * 0.775, -0.39, -0.062, { at: [quarter, 0, 0] })
      .add(reverse, tube(0.052, 0.03, 24, 0.045), s * 0.64, -0.39, -0.062, { at: [quarter, 0, 0] })
      // Corner repeaters carry the signal to the side.
      .box(flash, s * 1.2, -0.39, -0.16, 0.03, 0.1, 0.12, undefined, { r: 0.008 })
      .box(tail, s * 1.2, -0.39, -0.29, 0.03, 0.06, 0.1, undefined, { r: 0.008 })
      .box(lib.iron, s * 0.46, -0.62, -0.32, 0.09, 0.5, 0.09)
      .box(lib.rubber, s * 1.02, -0.86, -0.9, 0.46, 0.56, 0.012, undefined, { r: 0.003, tile: 0.3 })
    for (const x of [1.08, 0.92])
      rear.add(lib.chrome, new T.TorusGeometry(0.073, 0.007, 8, 28), s * x, -0.39, -0.07)
  }
  rear.box(lib.iron, 0, -0.85, -0.28, 2.3, 0.12, 0.08, 0xd0d3d4, { r: 0.012 })
  for (let i = 0; i < 8; i++)
    rear.box(lib.coat, -0.98 + i * 0.28, -0.85, -0.238, 0.26, 0.07, 0.004, i % 2 ? 0xe9e7dc : 0xb4271a, { r: 0 })
  rear.into(trailer)

  /** Camera facing bloom around a lamp. One additive point per lens. */
  const bloom = (parent: T.Object3D, color: number, size: number, at: XYZ[]) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at.flat(), 3))
    const m = new T.PointsMaterial({
        map: lib.maps.glow,
        color,
        size,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
      points = new T.Points(g, m)
    points.raycast = () => {}
    points.renderOrder = 6
    parent.add(points)
    return (level: number) => {
      m.opacity = level
      points.visible = level > 0.01
    }
  }
  const pairOf = (x: number, y: number, z: number): XYZ[] => [
      [-x, y, z],
      [x, y, z],
    ],
    tailGlow = bloom(trailer, 0xff2a14, 0.62, [...pairOf(1.0, -0.39, -0.01), ...pairOf(1.23, -0.39, -0.29)]),
    whiteGlow = bloom(trailer, 0xeaf6ff, 0.6, pairOf(0.64, -0.39, -0.01)),
    amberGlow = bloom(trailer, 0xff8f1c, 0.5, [...pairOf(0.775, -0.39, -0.01), ...pairOf(1.235, -0.39, -0.16)]),
    roofGlow = bloom(body, 0xff9a24, 0.6, [...pairOf(0.68, 2.61, -2.56), ...pairOf(1.25, 0.3, -4.21)]),
    headGlow = bloom(body, 0xf4f8ff, 0.5, [...pairOf(0.905, 0.215, -4.4), ...pairOf(1.065, 0.215, -4.4)])
  // One real light follows the rear lamps, so their colour reaches the apron and the dock face.
  const wash = new T.PointLight(0xffffff, 0, 7, 1.7),
    red = new T.Color(0xff2410),
    white = new T.Color(0xeaf4ff),
    amber = new T.Color(0xff8a18)
  wash.position.set(0, -0.35, 0.55)
  trailer.add(wash)

  // Landing legs stay raised while the trailer is coupled.
  const legs = new Kit()
  for (const s of [-1, 1])
    legs
      .box(lib.iron, s * 0.72, -0.62, -8.35, 0.12, 0.62, 0.12, undefined, { r: 0.008 })
      .box(lib.zinc, s * 0.72, -0.98, -8.35, 0.08, 0.16, 0.08)
      .add(lib.iron, slab(0.24, 0.02, 0.24, { r: 0.004 }), s * 0.72, -1.06, -8.35)
  legs.box(lib.iron, 0, -0.52, -8.35, 1.4, 0.05, 0.05).into(trailer)

  const carrier = yardCarrier(trailer.parent!, lib)
  return {
    cab,
    tail,
    reverse,
    apply(p: ReturnType<typeof truckPose>) {
      const moving = p.phase !== 'docked',
        stop = p.brake ? 1 : 0,
        back = p.reverse ? 1 : 0
      trailer.position.set(p.x, 0, p.z)
      trailer.rotation.y = p.yaw
      cab.position.set(0, 0, -10.6)
      cab.rotation.set(0, p.articulation, 0)
      springs.position.y = pivot[1] + p.vibration
      springs.rotation.set(p.settle, 0, p.vibration * 0.9)
      steering.forEach((k) => (k.rotation.y = p.steer))
      wheels.forEach((w) => (w.rotation.x = p.roll))
      tail.emissiveIntensity = p.brake ? 5 : moving ? 1.5 : 0.5
      reverse.emissiveIntensity = back * 4.5
      flash.emissiveIntensity = p.hazard * 5
      clear.emissiveIntensity = moving ? 2.6 : 0.9
      head.emissiveIntensity = moving ? 4 : 0.15
      tailGlow(moving ? 0.22 + 0.6 * stop : 0)
      whiteGlow(back * 0.8)
      amberGlow(p.hazard * 0.8)
      roofGlow(p.hazard * 0.85)
      headGlow(moving ? 0.6 : 0)
      const r = moving ? 0.8 + 4.5 * stop : 0,
        w = back * 7,
        a = p.hazard * 4
      wash.intensity = r + w + a
      wash.color.setRGB(0, 0, 0)
      if (wash.intensity)
        for (const [color, share] of [
          [red, r],
          [white, w],
          [amber, a],
        ] as const) {
          wash.color.r += (color.r * share) / wash.intensity
          wash.color.g += (color.g * share) / wash.intensity
          wash.color.b += (color.b * share) / wash.intensity
        }
      carrier(p)
    },
  }
}
