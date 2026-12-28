import * as T from 'three'
import type { ScenarioConfig } from '../../contracts/types'
import { hull, type Library } from '../materials/procedural-materials'
import { leak, shaft } from '../effects/g02-effects'
import { Kit, plate, printed, sheet, slab, tube, tyre, wave, type FaceUV } from './geometry'

const ink = 0x1c2023,
  slate = 0x4a5660,
  yellow = 0xf0ab12,
  white = 0xe9e7dc,
  liner = 0x929b98,
  oxide = 0x7c3118,
  cladding = 0x8e9ba3
/** Interior corrugation: one 278 mm pitch, 34 mm deep, as on a real high cube. */
const RIB = 0.278,
  RIB_DEPTH = 0.034
const quarter = Math.PI / 2

function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
/** Presentation only: evidence rays and bounds tests never collide with it. */
export function ghost(o: T.Object3D) {
  o.raycast = () => {}
  return o
}
function noise(seed: number) {
  let n = seed * 7919 + 17
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}

/** Concrete apron, bay structure, lighting fixtures, lane paint and the port beyond. */
function yard(scene: T.Scene, lib: Library) {
  const g = group(scene),
    k = new Kit(),
    { coat, concrete, rubber, hazard, iron, tread, zinc, lamp, print } = lib
  const sky = new T.Mesh(new T.SphereGeometry(95, 36, 24), lib.sky)
  scene.add(sky)
  k.box(concrete, 0, -1.36, 0, 120, 0.12, 120, 0x8f9395, { r: 0, tile: 6 })
  k.box(concrete, 0, -0.65, 15.1, 42, 1.3, 30, 0xe4e2da, { r: 0.012, tile: 6 })
  k.box(iron, 0, -0.06, 0.103, 42, 0.125, 0.02, undefined, { r: 0.004 })
  // Outside stair at the open right apron. The camera follows a smooth grade.
  for (let i = 0; i < 10; i++) {
    const h = 1.3 * (1 - i / 10)
    k.box(concrete, 3.95, -1.3 + h / 2, -0.055 - 0.31 * i, 1.6, h, 0.31, 0xb9b9ad, { r: 0.006 })
    k.box(hazard, 3.95, -1.3 + h, -0.185 - 0.31 * i, 1.6, 0.008, 0.044, undefined, { r: 0 })
  }
  // Recessed leveller with a hinged lip. Its running surface is the y = 0 load plane.
  k.box(tread, 0, -0.009, 1.53, 2.6, 0.022, 2.18, undefined, { tile: 0.5, r: 0.003 })
  k.box(tread, 0, -0.012, 0.275, 2.46, 0.024, 0.29, 0xb8bcbd, { tile: 0.5, r: 0.006 })
  for (let i = 0; i < 9; i++) k.add(zinc, tube(0.014, 0.2), -1.05 + i * 0.2625, -0.007, 0.43, { at: [0, 0, quarter] })
  for (const s of [-1, 1]) {
    k.box(rubber, s * 1.315, -0.003, 1.4, 0.03, 0.012, 2.5, undefined, { r: 0.002 })
    // Laminated bumper: five rubber leaves clamped by steel end plates.
    for (let i = 0; i < 5; i++)
      k.box(rubber, s * 1.48, -0.485 + i * 0.1, 0.045, 0.3, 0.092, 0.23, undefined, { r: 0.014, tile: 0.3 })
    for (const x of [-0.115, 0.115]) {
      k.box(iron, s * 1.48 + x, -0.285, 0.05, 0.022, 0.53, 0.2)
      k.add(zinc, tube(0.016, 0.018, 6), s * 1.48 + x, -0.285, -0.055, { at: [quarter, 0, 0] })
    }
    k.box(coat, s * 1.42, 0.003, 6.3, 0.08, 0.006, 12, yellow, { r: 0 })
    k.box(hazard, s * 6, 0.004, 0.32, 8.8, 0.008, 0.36, undefined, { r: 0, tile: 0.8 })
    for (let j = 0; j < 7; j++) k.box(coat, s * 3, 0.0035, 2.18 + j * 1.65, 2.6, 0.007, 0.055, white, { r: 0 })
    k.box(coat, s * 4.3, 0.003, 7.13, 0.055, 0.006, 9.95, white, { r: 0 })
    for (let i = 0; i < 6; i++) {
      const id = 'laneP' + String(2 * i + (s < 0 ? 1 : 2)).padStart(2, '0')
      k.add(print, plate(id, 1.15, 0.58), 3 * s, 0.009, 3 + 1.65 * i, { at: [-quarter, 0, 0] })
      k.add(print, plate(id, 0.5, 0.25), 2.02 * s, 0.009, 3 + 1.65 * i, { at: [-quarter, 0, 0] })
    }
    for (const z of [3.6, 4.2, 4.8])
      k.box(coat, s * 0.2, 0.004, z, 0.52, 0.007, 0.09, yellow, { r: 0, at: [0, -s * 0.55, 0] })
    // Dock shelter: goalpost, compressed foam cushions and door tracks.
    k.box(coat, s * 1.86, 1.6, -0.42, 0.2, 5.8, 0.26, slate, { r: 0.012 })
    k.box(rubber, s * 1.52, 1.45, -0.4, 0.3, 3, 0.34, undefined, { r: 0.05, tile: 0.35 })
    k.box(coat, s * 1.52, 1.5, -0.226, 0.07, 2.6, 0.006, yellow, { r: 0.001 })
    for (const x of [1.72, 1.78]) k.box(zinc, s * x, 1.95, -0.255, 0.014, 3.9, 0.07, undefined, { r: 0.002 })
    for (let i = 0; i < 6; i++)
      k.add(zinc, tube(0.012, 0.012, 6), s * 1.86, 0.3 + i * 0.6, -0.285, { at: [quarter, 0, 0] })
  }
  k.box(rubber, 0, 3.02, -0.4, 3.34, 0.3, 0.34, undefined, { r: 0.05, tile: 0.35 })
  k.box(coat, 0, 3.37, -0.42, 4.1, 0.32, 0.3, slate, { r: 0.012 })
  // Rolled steel door above the opening, with its bottom bar, shaft and motor.
  k.add(zinc, tube(0.27, 3.5, 28), 0, 3.82, -0.4, { at: [0, 0, quarter], tint: 0xbfc4c6 })
  for (let i = 0; i < 15; i++)
    k.box(
      zinc,
      0,
      3.82 - 0.27 + i * 0.036,
      -0.133 - Math.pow(Math.abs(i - 7) / 7, 2) * 0.09,
      3.46,
      0.012,
      0.018,
      0x8d9395,
      { r: 0.002 },
    )
  for (const s of [-1, 1]) k.box(coat, s * 1.8, 3.82, -0.4, 0.07, 0.66, 0.62, slate)
  k.box(coat, 2.02, 3.82, -0.36, 0.34, 0.3, 0.3, 0x2f5f8a, { r: 0.03 })
  // Warehouse wall, sectional doors and dock numbers.
  const wall = (x0: number, x1: number, y0: number, y1: number) =>
    k.add(
      coat,
      sheet(
        wave(x0, x1, 0.3, 0.04),
        y0,
        y1,
        (t, o, y) => [t, y, o],
        [0, 0, 1],
        (t, y) => [t / 1.4, y / 1.4],
      ),
      0,
      0,
      -0.27,
      { tint: cladding },
    )
  wall(-21, -1.95, 3.7, 6.45)
  k.box(concrete, -11.48, 0.35, -0.4, 19.04, 1.9, 0.3, 0xd2d0c8, { tile: 6, r: 0.01 })
  for (const n of [1, 2, 3]) {
    const x = -6 * (4 - n)
    k.add(
      coat,
      sheet(
        wave(0.05, 3.35, 0.11, 0.022),
        x - 1.6,
        x + 1.6,
        (t, o, u) => [u, t, o],
        [0, 0, 1],
        (t, u) => [u, t],
      ),
      0,
      0,
      -0.17,
      { tint: 0xc3c8c6 },
    )
    k.box(rubber, x, 0.05, -0.16, 3.2, 0.09, 0.07)
    for (const s of [-1, 1]) {
      k.box(zinc, x + s * 1.65, 1.75, -0.14, 0.1, 3.5, 0.14)
      k.box(hazard, x + s * 1.65, 0.6, -0.066, 0.1, 1.2, 0.01, undefined, { r: 0, tile: 0.5 })
      wall(x + s * 2.35 - 0.65, x + s * 2.35 + 0.65, 1.25, 3.7)
    }
    k.box(coat, x, 3.62, -0.1, 3.6, 0.34, 0.36, slate, { r: 0.03 })
    k.add(print, plate('bay0' + n, 0.82, 0.74), x, 4.5, -0.235)
  }
  wall(-2.95, -1.96, 1.25, 3.7)
  k.box(coat, -2.5, 4.62, -0.2, 0.9, 0.82, 0.05, ink)
  k.add(print, plate('bay04', 0.8, 0.73), -2.5, 4.62, -0.17)
  // Structural steel. Translucent bays 0 and 1 let the sun reach the working face.
  for (let i = -3; i <= 3; i++) {
    const x = i * 6 - 3
    for (const z of [1.2, 19.4]) {
      k.box(coat, x, 3.2, z, 0.03, 6.4, 0.3, slate, { r: 0 })
      for (const dz of [-0.16, 0.16]) k.box(coat, x, 3.2, z + dz, 0.26, 6.4, 0.024, slate, { r: 0.003 })
      k.box(iron, x, 0.012, z, 0.44, 0.024, 0.46)
      k.box(hazard, x, 0.6, z + 0.176, 0.27, 1.16, 0.012, undefined, { r: 0, tile: 0.7 })
      for (const dx of [-0.17, 0.17])
        for (const dz of [-0.19, 0.19]) k.add(zinc, tube(0.014, 0.03, 6), x + dx, 0.036, z + dz)
    }
    for (const y of [5.72, 6.32]) k.box(coat, x, y, 10.2, 0.16, 0.09, 18.6, slate, { r: 0.004 })
    for (let n = 0; n < 12; n++)
      k.box(coat, x, 6.02, 1.7 + n * 1.55, 0.05, 0.05, 1.6, slate, { r: 0, at: [n % 2 ? 0.37 : -0.37, 0, 0] })
  }
  for (const z of [1.4, 4.5, 7.6, 10.7, 13.8, 16.9, 19.3]) k.box(coat, -3, 6.44, z, 36, 0.13, 0.07, slate, { r: 0 })
  const panel = (x: number, tint: number) => {
    const p = new T.Mesh(
      new Kit()
        .add(
          coat,
          sheet(
            wave(1.2, 20, 0.3, 0.045),
            x - 2.98,
            x + 2.98,
            (t, o, u) => [u, o, t],
            [0, -1, 0],
            (t, u) => [u, t],
          ),
          0,
          6.55,
          0,
          { tint },
        )
        .geometries()[0][1],
      coat,
    )
    return p
  }
  for (let i = -3; i <= 2; i++) {
    const skylight = i === 0 || i === 1
    const p = panel(i * 6, skylight ? 0xf4f8f2 : 0x9fabb0)
    p.castShadow = !skylight
    p.receiveShadow = true
    g.add(p)
  }
  k.into(g)
  const bollard = new Kit()
    .box(iron, 0, 0.012, 0, 0.36, 0.024, 0.36)
    .add(coat, tube(0.095, 1.02, 22), 0, 0.52, 0, { tint: yellow })
    .add(coat, new T.SphereGeometry(0.095, 22, 8, 0, Math.PI * 2, 0, quarter), 0, 1.03, 0, { tint: yellow })
    .add(coat, tube(0.0965, 0.13, 22), 0, 0.34, 0, { tint: ink })
    .add(coat, tube(0.0965, 0.13, 22), 0, 0.64, 0, { tint: ink })
    .add(coat, tube(0.0965, 0.1, 22), 0, 0.92, 0, { tint: ink })
  for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.14]) bollard.add(zinc, tube(0.015, 0.03, 6), x, 0.036, z)
  bollard.repeat(
    g,
    [-8.4, -5.2, -2.44, 2.44, 5.2, 8.4].map((x) => ({ p: [x, 0, 0.65] })),
  )
  const fixture = new Kit()
    .box(coat, 0, 0.055, 0, 1.5, 0.07, 0.3, 0xd6dadb, { r: 0.012 })
    .box(lamp, 0, 0.012, 0, 1.42, 0.016, 0.22, undefined, { r: 0.003 })
  for (let i = 0; i < 9; i++) fixture.box(zinc, -0.64 + i * 0.16, 0.115, 0, 0.012, 0.05, 0.26, undefined, { r: 0 })
  for (const x of [-0.6, 0.6]) fixture.add(iron, tube(0.006, 0.5, 5), x, 0.38, 0)
  fixture.repeat(
    g,
    [-3, -2, -1, 0, 1, 2, 3].flatMap((i) =>
      [3.4, 8.4, 13.4].map((z) => ({ p: [i * 6, 5.62, z] as [number, number, number] })),
    ),
  )
  port(g, lib)
}

/** Distant silhouettes: stacked boxes, gantry cranes and sheds softened by haze. */
function port(g: T.Object3D, lib: Library) {
  const { coat, iron } = lib,
    box = new Kit()
  box.box(coat, 0, 0, 0, 5.86, 2.5, 2.34, undefined, { r: 0, tile: 3 })
  for (const s of [-1, 1]) {
    box.add(
      coat,
      sheet(
        wave(-2.9, 2.9, RIB, 0.05),
        -1.12,
        1.16,
        (t, o, y) => [t, y, s * (1.195 + o)],
        [0, 0, s],
        (t, y) => [t / 3, y / 3],
      ),
      0,
      0,
      0,
    )
    for (const x of [-2.96, 2.96]) box.box(coat, x, 0, s * 1.15, 0.16, 2.58, 0.16, 0xc9c5bd, { r: 0 })
    for (const y of [-1.21, 1.22]) box.box(coat, 0, y, s * 1.18, 5.9, 0.14, 0.12, 0xc9c5bd, { r: 0 })
  }
  const colors = [0x2f6273, 0x8b3f2b, 0x35526b, 0xb39a68, 0x5c6a52, 0x9a9c97],
    stack: { p: [number, number, number]; tint: number }[] = []
  for (let i = -7; i <= 7; i++)
    for (let row = 0; row < 2; row++)
      for (let level = 0; level < 1 + ((i * i + row * 2 + 9) % 4); level++)
        if (i !== 0)
          stack.push({
            p: [i * 6.25 + row * 0.7, -0.01 + level * 2.6, -20 - row * 3.4],
            tint: colors[Math.abs(i * 3 + level * 5 + row) % colors.length],
          })
  box.repeat(g, stack)
  const crane = new Kit()
  for (const s of [-1, 1])
    for (const z of [-3, 3]) {
      crane.box(coat, s * 4, 7, z, 0.62, 14.2, 0.62, 0xc9591f, { r: 0, at: [0, 0, s * 0.09] })
      crane.box(iron, s * 4.6, 0.3, z, 1.6, 0.6, 0.5, undefined, { r: 0 })
      crane.box(coat, s * 3, 17.3, z * 0.3, 0.1, 9.5, 0.1, 0x9aa1a4, { r: 0, at: [0, 0, s * 1.0] })
    }
  for (const z of [-1, 1]) crane.box(coat, 0, 14.2, z, 24, 0.8, 0.32, 0xd3652a, { r: 0 })
  for (let i = 0; i < 12; i++) crane.box(coat, -11 + i * 2, 14.2, 0, 0.18, 0.18, 2, 0xd3652a, { r: 0 })
  crane.box(coat, 0, 17, 0, 0.7, 6, 0.7, 0xd3652a, { r: 0 }).box(coat, 5, 12.9, 0, 2, 1.9, 1.7, 0xdadbd4, { r: 0 })
  crane.repeat(
    g,
    [-19, 12, 24].map((x) => ({ p: [x, -1.3, -31] })),
  )
  const sheds = new Kit()
  for (let i = -6; i < 7; i++) {
    const h = 4 + ((i * i) % 5)
    sheds.box(coat, i * 6, h / 2 - 1.3, -46, 5.96, h, 11, 0x8697a1, { r: 0, tile: 5 })
    sheds.box(coat, i * 6, h - 2.7, -40.4, 5.2, 0.7, 0.1, 0x33495a, { r: 0 })
  }
  for (const m of sheds.into(g)) m.castShadow = false
}

/** Stationary container shell, trailer and trailer running gear. */
function shell(scene: T.Scene, lib: Library, cfg: ScenarioConfig) {
  const g = group(scene),
    k = new Kit(),
    { coat, steel, deck, iron, zinc, rubber, tread, print, rust } = lib,
    [length] = cfg.dimensions,
    mid = -length / 2,
    floor: FaceUV = (_a, _s, p) => [p[0] / 2.35 + 0.5, p[2] / 2.4]
  const roofPatch = group(g),
    sidePatch = group(g),
    roofRim = group(g),
    wheels: T.Group[] = []
  k.box(deck, 0, -0.02, -6.13, 2.34, 0.04, 11.98, undefined, { r: 0, uv: floor })
  k.box(tread, 0, -0.018, -0.13, 2.2, 0.042, 0.24, 0xb4b8b8, { tile: 0.5 })
  for (let i = 0; i < 40; i++) k.box(iron, 0, -0.085, -0.3 - i * 0.297, 2.3, 0.09, 0.045, undefined, { r: 0 })
  for (const s of [-1, 1]) {
    const out: [number, number, number] = [s, 0, 0]
    const panel = (from: number, to: number, low: number, high: number, kit = k) => {
      const skin = wave(from, to, RIB, RIB_DEPTH)
      kit.add(
        steel,
        sheet(
          skin,
          low,
          Math.min(2.665, high),
          (t, o, y) => [s * (1.197 + o), y, -t],
          out,
          (t, y) => [t / 2.6, y / 2.7],
        ),
        0,
        0,
        0,
      )
      kit.add(
        coat,
        sheet(
          skin,
          low,
          high,
          (t, o, y) => [s * (1.19 + o), y, -t],
          [-s, 0, 0],
          (t, y) => [t / 1.3, y / 1.3],
        ),
        0,
        0,
        0,
        { tint: liner },
      )
    }
    if (s === 1) {
      panel(0.15, 8.85, 0.03, 2.68)
      panel(9.02, length - 0.15, 0.03, 2.68)
      panel(8.85, 9.02, 0.03, 1.69)
      panel(8.85, 9.02, 1.86, 2.68)
      const patch = new Kit()
      panel(8.85, 9.02, 1.69, 1.86, patch)
      patch.into(sidePatch)
    } else panel(0.15, length - 0.15, 0.03, 2.68)
    k.box(coat, s * 1.165, -0.045, mid, 0.1, 0.15, length - 0.3, hull)
    k.box(coat, s * 1.183, 2.712, mid, 0.068, 0.1, length - 0.3, hull)
    k.box(coat, s * 1.112, 0.09, mid, 0.012, 0.16, length - 0.4, 0x6d6a62, { r: 0.003 })
    for (const z of [-0.075, -length + 0.075]) k.box(coat, s * 1.155, 1.33, z, 0.126, 2.68, 0.15, hull, { r: 0.012 })
    // Fork pockets, reflective tape and lashing rings.
    for (const z of [-5.05, -7.1]) {
      k.box(iron, s * 1.216, -0.05, z, 0.006, 0.108, 0.37, 0x1a1a1a, { r: 0.002 })
      for (const y of [-0.108, 0.01]) k.box(coat, s * 1.219, y, z, 0.01, 0.014, 0.42, oxide)
    }
    for (let n = 0; n < 12; n++)
      if (n !== 4 && n !== 6)
        k.box(coat, s * 1.2165, -0.045, -0.6 - n, 0.004, 0.05, 0.92, n % 2 ? 0xb4271a : white, { r: 0 })
    for (let i = 0; i < 9; i++) {
      const z = -0.85 - i * 1.3
      k.box(iron, s * 1.1, 0.004, z, 0.09, 0.008, 0.13, undefined, { r: 0.002 })
      k.add(zinc, new T.TorusGeometry(0.03, 0.0065, 6, 16), s * 1.1, 0.02, z, { at: [quarter * 0.86, 0, 0] })
      k.add(zinc, tube(0.007, 0.2, 6), s * 1.158, 1.3, z)
    }
    // Stencils follow the corrugation instead of floating over it.
    const stencil = (key: string, t0: number, t1: number, y0: number, y1: number) =>
      k.add(
        print,
        sheet(
          wave(t0, t1, RIB, RIB_DEPTH),
          y0,
          y1,
          (t, o, y) => [s * (1.199 + o), y, -t],
          out,
          (t, y) => {
            const x = (t - t0) / (t1 - t0)
            return printed(key, s > 0 ? x : 1 - x, (y - y0) / (y1 - y0))
          },
        ),
        0,
        0,
        0,
      )
    stencil('prefix', 3.9, 8.1, 1.2, 2.355)
    stencil('number', 0.75, 2.85, 2.22, 2.5)
    stencil('type', 2.32, 2.84, 1.99, 2.2)
    stencil('height', 0.32, 0.72, 2.28, 2.47)
  }
  // Header, sill, keepers for the cam rods, front bulkhead.
  k.box(coat, 0, 2.715, -0.075, 2.19, 0.115, 0.13, hull, { r: 0.01 })
  k.box(coat, 0, -0.075, -0.07, 2.19, 0.08, 0.13, hull, { r: 0.01 })
  for (const s of [-1, 1])
    for (const x of [0.24, 0.93])
      for (const y of [2.742, -0.032]) k.box(iron, s * (1.18 - x), y, 0.09, 0.1, 0.034, 0.2, undefined, { r: 0.006 })
  const front = wave(-1.1, 1.1, RIB, RIB_DEPTH)
  k.add(
    steel,
    sheet(
      front,
      0,
      2.7,
      (t, o, y) => [t, y, -length + 0.03 - o],
      [0, 0, -1],
      (t, y) => [t / 2.6, y / 2.7],
    ),
    0,
    0,
    0,
  )
  k.add(
    coat,
    sheet(
      front,
      0,
      2.7,
      (t, o, y) => [t, y, -length + 0.04 - o],
      [0, 0, 1],
      (t, y) => [t / 1.3, y / 1.3],
    ),
    0,
    0,
    0,
    { tint: liner },
  )
  k.box(coat, 0, 2.715, -length + 0.06, 2.19, 0.115, 0.11, hull).box(
    coat,
    0,
    -0.06,
    -length + 0.06,
    2.19,
    0.11,
    0.11,
    hull,
  )
  // Eight ISO corner castings: a dark core framed so every aperture has depth.
  for (const s of [-1, 1])
    for (const y of [-0.061, 2.717])
      for (const e of [0, 1]) {
        const x = s * 1.138,
          z = e ? -length + 0.089 : -0.089,
          end = e ? -1 : 1
        k.box(iron, x - s * 0.012, y, z - end * 0.012, 0.136, 0.116, 0.152, 0x3a3a3a, { r: 0 })
        for (const v of [-1, 1]) {
          k.box(coat, x + s * 0.07, y + v * 0.044, z, 0.022, 0.03, 0.178, oxide, { r: 0.004 })
          k.box(coat, x + s * 0.07, y, z + v * 0.067, 0.022, 0.118, 0.044, oxide, { r: 0.004 })
          k.box(coat, x, y + v * 0.045, z + end * 0.078, 0.162, 0.028, 0.022, oxide, { r: 0.004 })
          k.box(coat, x + v * 0.057, y, z + end * 0.078, 0.048, 0.118, 0.022, oxide, { r: 0.004 })
        }
      }
  // Roof skins. In G02 four separate panels leave a true opening through both.
  const roof = (from: number, to: number, x0: number, x1: number, kit = k) => {
    const p = wave(from, to, 0.209, 0.02)
    kit.add(
      coat,
      sheet(
        p,
        x0,
        x1,
        (t, o, x) => [x, 2.752 + o, -t],
        [0, 1, 0],
        (t, x) => [x, t],
      ),
      0,
      0,
      0,
      { tint: hull },
    )
    kit.add(
      coat,
      sheet(
        p,
        x0,
        x1,
        (t, o, x) => [x, 2.738 + o, -t],
        [0, -1, 0],
        (t, x) => [x, t],
      ),
      0,
      0,
      0,
      { tint: liner },
    )
  }
  if (cfg.id === 'G02') {
    const [x, , z] = leak,
      a = 0.055
    roof(0.1, -z - a, -1.16, 1.16)
    roof(-z + a, length - 0.1, -1.16, 1.16)
    roof(-z - a, -z + a, -1.16, x - a)
    roof(-z - a, -z + a, x + a, 1.16)
    const patch = new Kit(),
      rim = new Kit()
    roof(-z - a, -z + a, x - a, x + a, patch)
    patch.into(roofPatch)
    for (const s of [-1, 1]) {
      rim.box(rust, x + s * (a + 0.002), 2.747, z, 0.004, 0.034, 0.118, undefined, { r: 0 })
      rim.box(rust, x, 2.747, z + s * (a + 0.002), 0.118, 0.034, 0.004, undefined, { r: 0 })
    }
    rim.into(roofRim)
  } else roof(0.1, length - 0.1, -1.16, 1.16)
  // Skeletal trailer below the box.
  for (const s of [-1, 1]) {
    k.box(coat, s * 0.46, -0.3, mid, 0.13, 0.3, length - 0.3, ink)
    // The drive axles belong to the tractor, so they steer with it around the fifth wheel.
    for (const z of [-1.5, -2.62, -3.74]) {
      const wheel = group(g, s * 1.02, -0.78, z),
        hub = new Kit()
      wheels.push(wheel)
      hub.add(rubber, tyre(0.51, 0.3), 0, 0, 0)
      hub.add(coat, tube(0.3, 0.2, 24), s * 0.01, 0, 0, { at: [0, 0, quarter], tint: 0xa9adab })
      hub.add(iron, tube(0.13, 0.27, 16), s * 0.03, 0, 0, { at: [0, 0, quarter] })
      for (let n = 0; n < 8; n++) {
        const t = (n / 8) * Math.PI * 2
        hub.add(zinc, tube(0.016, 0.03, 6), s * 0.122, Math.cos(t) * 0.2, Math.sin(t) * 0.2, {
          at: [0, 0, quarter],
        })
      }
      hub.into(wheel)
    }
  }
  for (const z of [-1.5, -2.62, -3.74]) k.add(iron, tube(0.07, 2), 0, -0.78, z, { at: [0, 0, quarter] })
  // The front member stays between the rails to clear the articulating drive tyres.
  for (const z of [-0.4, -4.6, -8, -11.6]) k.box(coat, 0, -0.29, z, z < -11 ? 1 : 2.2, 0.16, 0.14, ink)
  k.into(g)
  return { g, roofPatch, sidePatch, roofRim, wheels }
}

/** Torn sheet metal around the G02 opening. Kept out of the evidence blockers. */
function perforation(scene: T.Scene, lib: Library) {
  const [x, , z] = leak,
    r = noise(5),
    n = 34,
    rings = Array.from({ length: n }, () => {
      const inner = 0.037 + r() * 0.017
      return [
        [inner, -0.012 - r() * 0.016],
        [0.062 + r() * 0.008, -0.002],
        [0.092 + r() * 0.02, 0.0015],
      ]
    }),
    pos: number[] = [],
    uv: number[] = []
  const at = (i: number, ring: number) => {
    const t = (i / n) * Math.PI * 2,
      [d, y] = rings[i % n][ring]
    pos.push(Math.cos(t) * d, y, Math.sin(t) * d)
    uv.push(Math.cos(t) * d * 3, Math.sin(t) * d * 3)
  }
  for (let i = 0; i < n; i++)
    for (const ring of [0, 1])
      for (const [di, dr] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ])
        at(i + di, ring + dr)
  const rim = new T.BufferGeometry()
  rim.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  rim.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  rim.computeVertexNormals()
  const g = group(scene)
  new Kit().add(lib.rust, rim.clone(), x, 2.725, z).into(g)
  new Kit().add(lib.rust, rim.clone(), x, 2.766, z, { at: [Math.PI, 0.4, 0] }).into(g)
  // Invisible aperture marker for evidence framing. It writes neither colour nor depth.
  const opening = new T.Mesh(
    new T.BoxGeometry(0.105, 0.005, 0.105),
    new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  )
  opening.position.set(x, 2.705, z)
  g.add(opening)
  return opening
}

/** One door leaf. `s` is the hinge side; local X runs from the hinge toward the centre line. */
function leaf(scene: T.Scene, lib: Library, s: number) {
  const g = group(scene, s * 1.18, 0, 0.02),
    k = new Kit(),
    { coat, steel, zinc, iron, rubber, print } = lib,
    skin = wave(0.115, 2.61, 0.499, 0.036),
    rods: T.Group[] = []
  const X = (x: number) => -s * x
  k.add(
    steel,
    sheet(
      skin,
      Math.min(X(0.08), X(1.1)),
      Math.max(X(0.08), X(1.1)),
      (t, o, u) => [u, t, 0.02 + o],
      [0, 0, 1],
      (t, u) => [u / 2.6 + (s > 0 ? 0.47 : 0.02), t / 2.7],
    ),
    0,
    0,
    0,
  )
  k.add(
    coat,
    sheet(
      skin,
      Math.min(X(0.08), X(1.1)),
      Math.max(X(0.08), X(1.1)),
      (t, o, u) => [u, t, 0.008 + o],
      [0, 0, -1],
      (t, u) => [u, t],
    ),
    0,
    0,
    0,
    { tint: liner },
  )
  for (const x of [0.05, 1.125]) k.box(coat, X(x), 1.36, 0.012, 0.09, 2.68, 0.07, hull, { r: 0.008 })
  for (const y of [0.07, 2.65]) k.box(coat, X(0.59), y, 0.012, 1.0, 0.1, 0.07, hull, { r: 0.008 })
  // Double lip weather gasket on all four edges.
  for (const z of [-0.012, 0.03]) {
    for (const x of [0.002, 1.172]) k.box(rubber, X(x), 1.36, z, 0.016, 2.69, 0.022, undefined, { r: 0.005, tile: 0.3 })
    for (const y of [0.016, 2.704])
      k.box(rubber, X(0.587), y, z, 1.17, 0.016, 0.022, undefined, { r: 0.005, tile: 0.3 })
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.29 + i * 0.697
    k.box(coat, X(0.105), y, 0.062, 0.2, 0.088, 0.022, hull, { r: 0.007 })
    k.box(iron, X(0.02), y, 0.07, 0.05, 0.15, 0.03, undefined, { r: 0.006 })
    k.add(zinc, tube(0.017, 0.19), X(0), y, 0.078)
    for (const dy of [-0.055, 0, 0.055]) k.add(iron, tube(0.025, 0.045), X(0), y + dy, 0.078)
    for (const x of [0.075, 0.12, 0.165])
      for (const dy of [-0.022, 0.022])
        k.add(zinc, tube(0.0095, 0.014, 6), X(x), y + dy, 0.078, { at: [quarter, 0, 0] })
  }
  for (const x of [0.24, 0.93]) {
    const r = group(g, X(x), 0, 0.14),
      way = x > 0.5 ? s : -s,
      rod = new Kit()
    r.userData.swing = -way
    rods.push(r)
    rod.add(zinc, tube(0.0205, 2.7, 16), 0, 1.365, 0)
    for (const y of [0.035, 2.715]) {
      rod.box(iron, 0, y, 0, 0.066, 0.05, 0.052, undefined, { r: 0.01 })
      rod.box(iron, way * 0.034, y, -0.022, 0.04, 0.036, 0.04, undefined, { r: 0.012 })
    }
    for (const y of [0.24, 0.82, 1.62, 2.44]) {
      rod.add(iron, tube(0.028, 0.022, 16), 0, y + 0.052, 0)
      k.box(iron, X(x), y, 0.085, 0.13, 0.07, 0.07, undefined, { r: 0.008 })
      k.box(iron, X(x), y, 0.15, 0.062, 0.07, 0.05, undefined, { r: 0.014 })
      for (const dx of [-0.05, 0.05]) k.add(zinc, tube(0.009, 0.012, 6), X(x) + dx, y, 0.125, { at: [quarter, 0, 0] })
    }
    // Forged hub, flat handle bar and rubber grip.
    rod.box(iron, 0, 1.06, 0.012, 0.058, 0.09, 0.062, undefined, { r: 0.012 })
    rod.box(zinc, way * 0.16, 1.06, 0.044, 0.32, 0.04, 0.012, undefined, { r: 0.005 })
    rod.box(rubber, way * 0.268, 1.06, 0.044, 0.12, 0.05, 0.024, undefined, { r: 0.01, tile: 0.2 })
    rod.into(r)
    k.box(iron, X(x) + way * 0.2, 1.018, 0.13, 0.07, 0.03, 0.12, undefined, { r: 0.007 })
  }
  const stencil = (key: string, x: number, y: number, w: number, h: number) =>
    k.add(
      print,
      sheet(
        wave(y - h / 2, y + h / 2, 0.499, 0.036),
        x - w / 2,
        x + w / 2,
        (t, o, u) => [u, t, 0.0222 + o],
        [0, 0, 1],
        (t, u) => printed(key, (u - x) / w + 0.5, (t - y) / h + 0.5),
      ),
      0,
      0,
      0,
    )
  if (s > 0) {
    stencil('number', -0.585, 2.31, 0.62, 0.083)
    stencil('type', -0.785, 2.18, 0.22, 0.092)
    stencil('weights', -0.585, 1.82, 0.6, 0.42)
    stencil('height', -0.585, 0.5, 0.4, 0.19)
  } else {
    stencil('prefix', 0.585, 2.26, 0.6, 0.165)
    stencil('cube', 0.585, 2.08, 0.54, 0.108)
    stencil('plate', 0.44, 1.42, 0.24, 0.175)
    stencil('caution', 0.585, 0.5, 0.5, 0.22)
  }
  k.into(g)
  return { g, rods }
}

/** High security bolt seal. The pin and body separate as the cut seal drops. */
function boltSeal(scene: T.Scene, lib: Library) {
  const g = group(scene, 0.31, 1.16, 0.255),
    pin = group(g),
    body = group(g),
    { zinc, machine, iron, print } = lib
  new Kit()
    .add(zinc, tube(0.0075, 0.13, 14), 0, -0.012, 0)
    .add(zinc, tube(0.0165, 0.012, 18, 0.012), 0, 0.058, 0)
    .add(machine, tube(0.0125, 0.03, 16), 0, 0.034, 0, { tint: yellow })
    .into(pin)
  const k = new Kit()
    .add(machine, tube(0.0215, 0.05, 20, 0.019), 0, -0.064, 0, { tint: yellow })
    .add(machine, tube(0.0224, 0.009, 20), 0, -0.05, 0, { tint: 0xb3261c })
    .add(machine, tube(0.0224, 0.009, 20), 0, -0.078, 0, { tint: 0xb3261c })
    .add(iron, tube(0.012, 0.004, 14), 0, -0.091, 0)
    .box(machine, 0.063, 0, 0.018, 0.176, 0.054, 0.009, yellow, { r: 0.003 })
    .box(machine, 0, -0.03, 0.012, 0.024, 0.05, 0.012, yellow, { r: 0.003 })
    .add(print, plate('seal', 0.17, 0.0452), 0.063, 0, 0.0236)
    .add(print, plate('seal', 0.17, 0.0452), 0.063, 0, 0.0124, { at: [0, Math.PI, 0] })
  k.into(body)
  Object.assign(g.userData, { pin, body })
  return g
}

/** Continuous film sleeve with rounded corners, tension waists and a gathered top edge. */
function sleeve() {
  const pts: [number, number][] = [],
    w = 0.494,
    d = 0.586,
    c = 0.03
  for (const [sx, sz, a] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ])
    for (let i = 0; i <= 3; i++) {
      const t = (a + i / 3) * quarter
      pts.push([sx * (w - c) + Math.cos(t) * c, sz * (d - c) + Math.sin(t) * c])
    }
  pts.push(pts[0])
  const rows = [0.1, 0.16, 0.5, 0.52, 0.85, 0.87, 1.18, 1.222],
    pull = [0.01, 0, 0.001, 0.004, 0.001, 0.004, 0, 0.03],
    pos: number[] = [],
    uv: number[] = [],
    index: number[] = []
  rows.forEach((y, j) => {
    let u = 0
    pts.forEach(([x, z], i) => {
      if (i) u += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
      pos.push(x * (1 - pull[j]), y, z * (1 - pull[j]))
      uv.push(u * 1.3, y * 1.3)
      if (j && i) {
        const b = j * pts.length + i,
          a = b - pts.length
        index.push(a - 1, b - 1, a, b - 1, b, a)
      }
    })
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function pallets(scene: T.Scene, lib: Library, cfg: ScenarioConfig) {
  const film = sleeve(),
    seep = new T.PlaneGeometry(1.36, 1.56)
  return cfg.pallets.map((p, index) => {
    const g = group(scene, ...p.origin),
      k = new Kit(),
      r = noise(index + 3),
      { timber, coat, print } = lib,
      wood = () => [0xffffff, 0xe9dcc8, 0xd7c6ae, 0xf3e4cc][Math.floor(r() * 4)]
    const plank = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      k.box(timber, x, y, z, w, h, d, p.wet ? 0x9a8672 : wood(), { long: true, shift: r(), r: 0.004 })
    for (const x of [-0.45, 0, 0.45]) plank(x, 0.072, 0, 0.09, 0.1, 1.19)
    for (const z of [-0.545, 0, 0.545]) plank(0, 0.011, z, 1, 0.022, 0.1)
    for (let n = 0; n < 7; n++) plank(0, 0.135, -0.53 + 0.17667 * n, 1, 0.026, 0.13)
    // Saturated tiers settle, so everything above leans toward the weak side.
    const lean = index % 2 ? -1 : 1
    const settle = (v: T.Vector3) => {
      const up = T.MathUtils.clamp((v.y - 0.16) / 0.7, 0, 1)
      v.y -= up * (0.018 + 0.034 * T.MathUtils.clamp(0.5 + lean * v.x, 0, 1))
      v.x += lean * up * 0.004
    }
    for (let i = 0; i < 3; i++)
      for (const x of [-0.243, 0.243])
        for (const z of [-0.288, 0.288]) {
          const soaked = p.wet && i < 2,
            base = Math.floor(r() * 4)
          const cell = (axis: number, side: number, u: number, v: number): [number, number] => {
            const c = axis === 1 ? 2 : [0, 1, 3][(base + axis + (side > 0 ? 1 : 0)) % 3]
            return [((c % 2) + 0.004 + u * 0.992) / 2, (1 - Math.floor(c / 2) + 0.004 + v * 0.992) / 2]
          }
          const w = 0.476,
            h = 0.346,
            d = 0.566
          const face: FaceUV = (axis, side, q) => {
            const u = axis === 0 ? 0.5 - (side * q[2]) / d : axis === 1 ? q[0] / w + 0.5 : 0.5 + (side * q[0]) / w
            const v = axis === 1 ? 0.5 - q[2] / d : q[1] / h + 0.5
            return cell(axis, side, T.MathUtils.clamp(u, 0, 1), T.MathUtils.clamp(v, 0, 1))
          }
          let carton: T.BufferGeometry
          if (soaked) {
            // Subdivided walls bulge at mid height and buckle where the board has softened.
            carton = new T.BoxGeometry(w - 0.008, h, d - 0.008, 6, 6, 6)
            const q = carton.attributes.position,
              n = carton.attributes.normal,
              uv = carton.attributes.uv,
              phase = r() * 6
            for (let j = 0; j < q.count; j++) {
              const [a, b, c] = [q.getX(j), q.getY(j), q.getZ(j)],
                axis = Math.abs(n.getX(j)) > 0.5 ? 0 : Math.abs(n.getY(j)) > 0.5 ? 1 : 2,
                t = b / h + 0.5
              uv.setXY(j, ...face(axis, Math.sign([n.getX(j), n.getY(j), n.getZ(j)][axis]), [a, b, c]))
              const swell = 1 + Math.sin(t * Math.PI) * (0.026 + 0.016 * Math.sin(a * 23 + c * 19 + b * 31 + phase))
              q.setXYZ(j, a * swell, b, c * swell)
            }
            carton.computeVertexNormals()
          } else carton = slab(w, h, d, { r: 0.006, uv: face })
          k.add(
            soaked ? lib.soaked : lib.carton,
            carton,
            x + (r() - 0.5) * 0.005,
            0.325 + i * 0.35,
            z + (r() - 0.5) * 0.006,
            {
              at: [0, (r() - 0.5) * 0.012, 0],
              tint: [0xffffff, 0xf3ebdf, 0xe8dccb][Math.floor(r() * 3)],
              warp: p.wet ? settle : undefined,
            },
          )
        }
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const o = { r: 0.0015, warp: p.wet ? settle : undefined },
          tint = p.wet ? 0x8a6c4b : 0xc7a878
        k.box(coat, x * 0.4885, 0.68, z * 0.55, 0.005, 1.05, 0.06, tint, o)
        k.box(coat, x * 0.46, 0.68, z * 0.5805, 0.06, 1.05, 0.005, tint, o)
      }
    for (const s of [-1, 1])
      k.add(print, plate(p.id, 0.34, 0.2125), 0, 0.83, s * 0.5925, { at: [0, s < 0 ? Math.PI : 0, 0] })
    k.into(g)
    const wrap = new T.Mesh(film, p.wet ? lib.beaded : lib.wrap)
    wrap.renderOrder = 3
    g.add(ghost(wrap))
    if (p.wet) {
      const stain = new T.Mesh(seep, lib.seep)
      stain.rotation.x = -quarter
      stain.position.y = 0.005
      stain.renderOrder = 1
      stain.receiveShadow = true
      g.add(ghost(stain))
      g.userData.seep = stain
    }
    return g
  })
}

/** Counterbalance truck. Forks point toward local negative Z and wheels rest on y = 0. */
function forklift(scene: T.Scene, lib: Library) {
  const truck = group(scene),
    chassis = group(truck),
    mast = group(truck),
    { machine, coat, iron, zinc, rubber, hazard, lamp, print } = lib,
    k = new Kit(),
    m = new Kit()
  k.box(machine, 0, 0.44, 1.0, 0.72, 0.36, 1.55, yellow, { r: 0.03 })
  k.box(machine, 0, 0.6, 1.02, 0.98, 0.12, 0.7, yellow, { r: 0.03 })
  // Cast counterweight with a stepped, rounded tail.
  k.box(iron, 0, 0.6, 1.84, 1.02, 0.62, 0.4, 0xb8bcc0, { r: 0.09 })
  k.box(machine, 0, 0.99, 1.79, 0.98, 0.2, 0.44, yellow, { r: 0.06 })
  k.box(hazard, 0, 0.5, 2.043, 0.72, 0.12, 0.008, undefined, { r: 0, tile: 0.4 })
  k.add(print, plate('load', 0.3, 0.14), 0, 0.78, 2.0425)
  k.box(iron, 0, 0.42, 2.05, 0.09, 0.12, 0.05)
  k.box(coat, 0, 0.8, 1.22, 0.68, 0.32, 0.66, 0x30363a, { r: 0.04 })
  k.box(rubber, 0, 0.41, 0.62, 0.8, 0.03, 0.44, undefined, { tile: 0.2 })
  k.box(machine, 0, 0.76, 0.4, 0.74, 0.62, 0.12, yellow, { r: 0.03 })
  k.box(coat, 0, 1.09, 0.42, 0.56, 0.08, 0.16, ink, { r: 0.02 })
  k.box(coat, 0.17, 1.135, 0.43, 0.12, 0.004, 0.08, 0x9fd8c0, { r: 0 })
  // Seat cushions, column, wheel and hydraulic levers.
  k.box(rubber, 0, 1.0, 1.16, 0.48, 0.1, 0.46, undefined, { r: 0.03, tile: 0.3 })
  k.box(rubber, 0, 1.28, 1.41, 0.46, 0.5, 0.1, undefined, { r: 0.04, tile: 0.3, at: [0.14, 0, 0] })
  k.add(iron, tube(0.025, 0.36), 0, 1.0, 0.55, { at: [0.5, 0, 0] })
  k.add(rubber, new T.TorusGeometry(0.165, 0.015, 10, 32), 0, 1.17, 0.65, { at: [-1.05, 0, 0] })
  for (const t of [0, 2.1, 4.2])
    k.box(
      iron,
      Math.cos(t) * 0.08,
      1.17 + Math.sin(t) * 0.04,
      0.65 - Math.sin(t) * 0.07,
      0.16,
      0.014,
      0.022,
      undefined,
      {
        at: [-1.05, 0, t],
      },
    )
  for (let i = 0; i < 3; i++) {
    k.add(zinc, tube(0.007, 0.16, 8), 0.2 + i * 0.05, 1.17, 0.46, { at: [-0.2, 0, 0] })
    k.add(rubber, new T.SphereGeometry(0.018, 10, 8), 0.2 + i * 0.05, 1.25, 0.444)
  }
  for (const s of [-1, 1]) {
    k.box(machine, s * 0.44, 0.56, 0.42, 0.24, 0.05, 0.6, yellow, { r: 0.015 })
    k.box(machine, s * 0.44, 0.52, 0.735, 0.24, 0.16, 0.04, yellow, { r: 0.012, at: [-0.4, 0, 0] })
    k.box(iron, s * 0.45, 0.3, 1.02, 0.16, 0.03, 0.34, undefined, { r: 0.008 })
    // Overhead guard uprights: raked at the front, vertical over the counterweight.
    k.box(coat, s * 0.43, 1.6, 0.46, 0.06, 1.06, 0.07, ink, { r: 0.014, at: [0.1, 0, 0] })
    k.box(coat, s * 0.43, 1.58, 1.78, 0.06, 1.04, 0.07, ink, { r: 0.014 })
    k.box(coat, s * 0.43, 2.12, 1.15, 0.07, 0.07, 1.36, ink, { r: 0.014 })
    // Headlight pods face the load.
    k.add(coat, tube(0.062, 0.09, 20, 0.05), s * 0.36, 1.99, 0.43, { at: [quarter, 0, 0], tint: ink })
    k.add(lamp, tube(0.05, 0.008, 20), s * 0.36, 1.99, 0.383, { at: [quarter, 0, 0] })
    k.box(coat, s * 0.41, 0.92, 2.014, 0.1, 0.07, 0.012, 0xa4170f, { r: 0.004 })
    // Outer mast channels, tilt cylinders and lift chains.
    k.box(iron, s * 0.385, 1.0, 0.17, 0.03, 1.98, 0.13, undefined, { r: 0.004 })
    for (const z of [0.115, 0.225]) k.box(iron, s * 0.36, 1.0, z, 0.07, 1.98, 0.018, undefined, { r: 0.003 })
    k.add(zinc, tube(0.02, 0.36), s * 0.3, 0.66, 0.3, { at: [1.1, 0, 0] })
    k.box(iron, s * 0.09, 1.05, 0.15, 0.022, 1.7, 0.01, 0x55514a, { r: 0 })
  }
  for (const y of [0.32, 1.96]) k.box(iron, 0, y, 0.2, 0.78, 0.09, 0.05)
  for (let i = 0; i < 7; i++) k.box(coat, 0, 2.135, 0.52 + i * 0.21, 0.84, 0.028, 0.04, ink, { r: 0.006 })
  k.add(iron, tube(0.062, 0.62, 18), 0, 0.42, 0.19)
  operator(k, lib)
  k.into(chassis)
  // Moving inner mast, carriage, load backrest and tapered forks.
  for (const s of [-1, 1]) {
    m.box(iron, s * 0.31, 0.98, 0.1, 0.05, 1.86, 0.08, 0xc9ccce, { r: 0.005 })
    m.box(coat, s * 0.44, 0.8, 0.045, 0.035, 0.9, 0.04, ink, { r: 0.008 })
    m.box(iron, s * 0.225, 0.36, 0.022, 0.11, 0.58, 0.042, undefined, { r: 0.006 })
    m.box(iron, s * 0.225, 0.0945, -0.55, 0.11, 0.045, 1.14, undefined, {
      r: 0.008,
      warp: (v) => {
        const t = T.MathUtils.clamp((-v.z - 0.12) / 1, 0, 1)
        v.y = 0.072 + (v.y - 0.072) * (1 - 0.68 * t)
        v.x = s * 0.225 + (v.x - s * 0.225) * (1 - 0.3 * Math.pow(t, 6))
      },
    })
    for (const y of [0.2, 0.52]) m.box(iron, s * 0.225, y, 0.058, 0.13, 0.05, 0.05, undefined, { r: 0.01 })
  }
  for (const y of [0.2, 0.52]) m.box(iron, 0, y, 0.068, 0.94, 0.09, 0.04, undefined, { r: 0.008 })
  m.box(coat, 0, 1.245, 0.045, 0.915, 0.04, 0.04, ink, { r: 0.008 })
  for (let i = 0; i < 5; i++) m.box(coat, -0.28 + i * 0.14, 0.9, 0.045, 0.022, 0.68, 0.026, ink, { r: 0.004 })
  m.into(mast)
  const piston = new T.Mesh(new Kit().add(zinc, tube(0.036, 1, 20), 0, 0, 0).geometries()[0][1], zinc)
  piston.position.set(0, 0.5, 0.19)
  piston.castShadow = piston.receiveShadow = true
  truck.add(piston)
  // Four rolling wheels share one instanced draw per material.
  const wheel = new Kit()
    .add(rubber, tyre(0.266, 0.2, 22), 0, 0, 0)
    .add(machine, tube(0.158, 0.15, 24), 0, 0, 0, { at: [0, 0, quarter], tint: 0xd8dad6 })
    .add(iron, tube(0.06, 0.19, 16), 0, 0, 0, { at: [0, 0, quarter] })
  for (let n = 0; n < 6; n++) {
    const t = (n / 6) * Math.PI * 2
    wheel.add(zinc, tube(0.012, 0.172, 6), 0, Math.cos(t) * 0.108, Math.sin(t) * 0.108, { at: [0, 0, quarter] })
  }
  const places = [0.42, 1.63].flatMap((z) => [-1, 1].map((s): [number, number, number] => [s * 0.44, 0.266, z]))
  const wheels = wheel.repeat(
    truck,
    places.map((p) => ({ p })),
  )
  const pose = new T.Matrix4()
  const roll = (angle: number) =>
    wheels.forEach((w) => {
      places.forEach((p, i) => w.setMatrixAt(i, pose.makeRotationX(angle).setPosition(...p)))
      w.instanceMatrix.needsUpdate = true
    })
  const beacon = new T.Mesh(tube(0.06, 0.12, 20, 0.05), new T.MeshBasicMaterial({ color: 0xff8a00 }))
  beacon.position.set(0.3, 2.225, 1.7)
  chassis.add(beacon)
  const sweep = group(chassis, 0.3, 2.23, 1.7)
  for (const s of [-1, 1]) {
    const fan = new T.Mesh(new T.CylinderGeometry(0.02, 0.3, 1.1, 20, 1, true), shaft(0xff8a14, 0.16))
    fan.rotation.z = s * quarter
    fan.position.x = s * 0.56
    fan.renderOrder = 4
    sweep.add(ghost(fan))
  }
  return { truck, chassis, mast, piston, beacon, sweep, roll }
}

/** Seated driver in a hard hat and reflective vest. */
function operator(k: Kit, { coat }: Library) {
  const cloth = 0x27394c,
    vest = 0xc6e021,
    skin = 0xb98463
  k.add(coat, new T.CapsuleGeometry(0.155, 0.3, 6, 18), 0, 1.34, 1.2, { tint: vest })
  for (const y of [1.24, 1.38]) k.add(coat, tube(0.159, 0.035, 20), 0, y, 1.2, { tint: 0xe9ecea })
  k.add(coat, tube(0.05, 0.1), 0, 1.6, 1.19, { tint: skin })
  k.add(coat, new T.SphereGeometry(0.1, 20, 16), 0, 1.71, 1.18, { tint: skin })
  k.add(coat, new T.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, quarter), 0, 1.735, 1.18, { tint: 0xf0ab12 })
  k.add(coat, tube(0.142, 0.012, 24), 0, 1.738, 1.165, { tint: 0xf0ab12 })
  const limb = (a: number[], b: number[], r: number, tint: number) => {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b),
      dir = to.clone().sub(from),
      e = new T.Euler().setFromQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize()),
      ),
      c = from.add(to).multiplyScalar(0.5)
    k.add(coat, new T.CapsuleGeometry(r, dir.length(), 4, 12), c.x, c.y, c.z, { at: [e.x, e.y, e.z], tint })
  }
  for (const s of [-1, 1]) {
    limb([s * 0.17, 1.5, 1.19], [s * 0.24, 1.27, 1.04], 0.047, vest)
    limb([s * 0.24, 1.27, 1.04], [s * 0.13, 1.21, 0.74], 0.038, cloth)
    k.add(coat, new T.SphereGeometry(0.043, 12, 10), s * 0.125, 1.21, 0.7, { tint: 0x2b2d2e })
    limb([s * 0.1, 1.1, 1.14], [s * 0.15, 1.09, 0.8], 0.072, cloth)
    limb([s * 0.15, 1.06, 0.78], [s * 0.15, 0.56, 0.66], 0.055, cloth)
    k.box(coat, s * 0.15, 0.475, 0.61, 0.1, 0.09, 0.27, ink, { r: 0.025 })
  }
}

export function dock(scene: T.Scene, cfg: ScenarioConfig, lib: Library) {
  const entities = new Map<string, T.Object3D>()
  scene.fog = new T.FogExp2(0xb9cdd8, 0.011)
  yard(scene, lib)
  const trailer = group(scene)
  const body = shell(scene, lib, cfg)
  trailer.add(body.g)
  if (cfg.id === 'G02') entities.set('hole', perforation(scene, lib))
  const leaves = [-1, 1].map((s) => leaf(scene, lib, s)),
    doors = leaves.map((l) => l.g),
    rods = leaves.flatMap((l) => l.rods)
  entities.set('exterior', doors[1])
  // Hasp that carries the seal pin.
  new Kit()
    .box(lib.iron, -0.87, 1.12, 0.183, 0.105, 0.05, 0.04, undefined, { r: 0.008 })
    .box(lib.zinc, -0.87, 1.165, 0.207, 0.12, 0.014, 0.1, undefined, { r: 0.004 })
    .box(lib.iron, -0.905, 1.06, 0.16, 0.03, 0.13, 0.05, undefined, { r: 0.006 })
    .into(doors[1])
  const seal = boltSeal(scene, lib)
  entities.set('seal', seal)
  trailer.add(...doors, seal)
  const hole = entities.get('hole')
  if (hole?.parent) trailer.add(hole.parent)
  const loads = pallets(scene, lib, cfg)
  const dry = pallets(scene, lib, {
    ...cfg,
    pallets: cfg.pallets.filter((p) => p.wet).map((p) => ({ ...p, wet: false })),
  })
  cfg.pallets.forEach((p, i) => entities.set(p.id, loads[i]))
  entities.set('stowage', loads[0])
  const lift = forklift(scene, lib)
  const blockers: T.Object3D[] = [body.g, ...doors, seal, ...loads, lift.truck]
  return { body, trailer, dry, entities, blockers, doors, rods, seal, pallets: loads, ...lift }
}
