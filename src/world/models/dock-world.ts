import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ScenarioConfig } from '../../contracts/types'
import { ink, paint, surfaces } from '../materials/procedural-materials'
import { leak } from '../effects/g02-effects'
export function dock(scene: T.Scene, cfg: ScenarioConfig) {
  const textures = surfaces(),
    entities = new Map<string, T.Object3D>(),
    blockers: T.Object3D[] = []
  const mats = new Map<number, T.Material>()
  function material(m: number | T.Material) {
    if (typeof m !== 'number') return m
    if (!mats.has(m)) mats.set(m, new T.MeshStandardMaterial({ color: m }))
    return mats.get(m)!
  }
  function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    parent.add(g)
    g.position.set(x, y, z)
    return g
  }
  const cube = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, 16)
  function box(
    parent: T.Object3D,
    m: number | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    geo: T.BufferGeometry = cube,
  ) {
    const o = new T.Mesh(geo, material(m))
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    parent.add(o)
    o.castShadow = o.receiveShadow = true
    return o
  }
  const black = 0x20262b,
    gray = 0x455566,
    yellow = 0xffb40c,
    white = 0xecebe1,
    metal = new T.MeshStandardMaterial({ color: 0xabb5b9, metalness: 0.48, roughness: 0.38 }),
    light = new T.MeshBasicMaterial({ color: 0xfff9e8 }),
    steel = textures.steel
  function label(
    g: T.Object3D,
    str: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    bg = '#00000000',
    fg = '#fff7df',
    rot = 0,
  ) {
    const mat = new T.MeshStandardMaterial({
      map: ink(str, bg, fg, 512, Math.max(64, Math.min(512, (512 * h) / w))),
      transparent: true,
      alphaTest: 0.35,
    })
    const mesh = box(g, mat, x, y, z, w, h, 1, new T.PlaneGeometry())
    mesh.castShadow = false
    mesh.rotation.y = rot
    return mesh
  }
  // Batch rigid assemblies while keeping moving pieces independent.
  function batch(g: T.Group) {
    const sets = new Map<T.Material, T.Mesh[]>()
    for (const child of g.children)
      if (child instanceof T.Mesh && !child.material.transparent) {
        if (!sets.has(child.material)) sets.set(child.material, [])
        sets.get(child.material)!.push(child)
      }
    for (const [m, list] of sets)
      if (list.length > 2) {
        const parts = list.map((o) => {
          o.updateMatrix()
          return o.geometry.clone().applyMatrix4(o.matrix)
        })
        const merged = mergeGeometries(parts)
        g.remove(...list)
        box(g, m, 0, 0, 0, 1, 1, 1, merged)
        parts.forEach((p) => p.dispose())
      }
  }
  const yard = group(scene)
  scene.fog = new T.FogExp2(0xbdd5e1, 0.015)
  const sky = paint(2048, 512, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#2677be')
    grad.addColorStop(0.41, '#6eafdf')
    grad.addColorStop(0.505, '#e1edf2')
    grad.addColorStop(1, '#a2abb3')
    c.fillStyle = grad
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 38; i++) {
      const x = (i * 379) % w,
        y = 161 + ((i * 23) % 91)
      c.save()
      c.translate(x, y)
      c.scale(4, 1)
      const haze = c.createRadialGradient(0, 0, 0, 0, 0, 9 + (i % 9))
      haze.addColorStop(0, '#ffffff75')
      haze.addColorStop(1, '#ffffff00')
      c.fillStyle = haze
      c.fillRect(-18, -18, 36, 36)
      c.restore()
    }
  })
  scene.add(
    new T.Mesh(
      new T.SphereGeometry(95, 36, 24),
      new T.MeshBasicMaterial({ map: sky, side: T.BackSide, toneMapped: false }),
    ),
  )
  box(yard, 0x73818a, 0, -1.36, 0, 120, 0.12, 120)
  box(yard, textures.floor, 0, -0.65, 15.1, 42, 1.3, 30)
  box(yard, gray, 0, -0.049, 1.31, 2.65, 0.1, 2.62)
  for (let i = 0; i < 24; i++) box(yard, 0x637078, 0, 0.003, 0.16 + i * 0.099, 2.62, 0.006, 0.014)
  for (const sign of [-1, 1]) {
    box(yard, black, sign * 1.48, -0.29, 0.06, 0.3, 0.58, 0.25)
    box(yard, yellow, sign * 1.38, 0.005, 6.2, 0.09, 0.01, 12.2)
    box(yard, textures.stripe, sign * 6, 0.008, 0.32, 8.8, 0.015, 0.4)
    for (let j = 0; j < 7; j++) box(yard, white, sign * 3, 0.005, 2.18 + j * 1.65, 2.6, 0.01, 0.045)
    for (const x of [2.44, 5.2, 8.4]) {
      box(yard, black, x * sign, 0.05, 0.65, 0.38, 0.1, 0.38)
      box(yard, yellow, x * sign, 0.55, 0.65, 0.19, 1.1, 0.19, round)
      for (const y of [0.32, 0.82]) box(yard, black, x * sign, y, 0.65, 0.193, 0.14, 0.193, round)
    }
  }
  // Portal frames, ribbed siding, service bays and work lights.
  for (let i = -3; i <= 3; i++) {
    const x = i * 6
    box(yard, gray, x - 3, 3.2, 1.2, 0.29, 6.4, 0.34)
    box(yard, yellow, x - 3, 0.65, 1.2, 0.31, 1.3, 0.36)
    box(yard, gray, x - 3, 6.22, 10, 0.26, 0.42, 19)
    box(yard, 0xabbac0, x, 6.55, 11.8, 6, 0.12, 16.4)
    for (const z of [2, 6, 10, 14, 18]) {
      box(yard, gray, x, 6.05, z, 6, 0.19, 0.15)
      box(yard, light, x, 5.93, z, 2.7, 0.045, 0.22)
    }
    if (i === 0) {
      box(yard, gray, -2.56, 3.64, 1.21, 0.81, 0.9, 0.18)
      label(yard, '04', -2.56, 3.64, 1.31, 0.79, 0.74, '#172735', '#ffbb23')
    }
    if (i < 0) {
      box(yard, 0x82919e, x, 2.95, -0.4, 6, 7, 0.3)
      for (let n = 0; n < 34; n++) box(yard, 0x647382, x, n * 0.132, -0.2, 5, 0.047, 0.075)
      box(yard, gray, x - 2.5, 2.25, -0.08, 0.14, 4.5, 0.18)
      label(yard, '0' + (4 + i), x, 5, -0.15, 1.5, 0.85, '#162939')
    }
  }
  for (let i = -6; i < 6; i++) {
    const x = i * 5.6
    const h = 4 + ((i * i) % 5)
    box(yard, 0x96a8b3, x, h / 2 - 1, -36, 5.58, h, 11)
    box(yard, 0x405d72, x, h - 2.5, -30.4, 5.58, 0.7, 0.1)
    for (let j = 0; j < 3; j++) {
      const z = -19 - j * 2.6
      if ((i + j) % 3 === 0) continue
      const color = [0x346379, 0x9a4936, 0x315266, 0xbda77c][Math.abs(i + j) % 4]
      box(yard, color, x, 0.1 + j * 2.49, z, 5.52, 2.48, 2.44)
      for (let n = -9; n <= 9; n++)
        box(yard, color, x + n * 0.28, 0.1 + j * 2.49, z + 1.225, 0.14, 2.25, 0.07)
    }
  }
  for (const x of [-17, 5, 21]) {
    const crane = group(yard, x, -1.3, -28)
    for (const s of [-1, 1]) {
      box(crane, 0xda6622, s * 4, 7, 0, 0.6, 14, 0.8).rotation.z = s * 0.13
      box(crane, gray, s * 3, 15, 0, 0.07, 12, 0.07).rotation.z = s * 1.05
    }
    box(crane, 0xe67a28, 0, 14, 0, 19, 0.68, 0.95)
    box(crane, 0xe67a28, 0, 16, 0, 0.5, 4, 0.5)
    box(crane, gray, 5, 12.8, 0, 1.7, 1.6, 1.2)
    batch(crane)
  }
  // Painted position numbers, lane ends and approach chevrons.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const n = 2 * i + (s < 0 ? 1 : 2)
      label(
        yard,
        'P' + String(n).padStart(2, '0'),
        3 * s,
        0.014,
        3 + 1.65 * i,
        1.15,
        0.58,
        '#00000000',
        '#ffce41',
      ).rotation.x = -Math.PI / 2
    }
    for (const z of [3.6, 4.2, 4.8]) {
      const arrow = box(yard, yellow, s * 0.23, 0.009, z, 0.56, 0.012, 0.09)
      arrow.rotation.y = -s * 0.55
    }
    box(yard, yellow, 2.14 * s, 0.012, 1.64, 1.46, 0.016, 0.075)
    for (let i = 0; i < 5; i++) {
      const bar = box(yard, yellow, s * (1.58 + i * 0.208), 0.01, 1.18, 0.086, 0.014, 0.85)
      bar.rotation.y = s * 0.42
    }
  }
  batch(yard)
  const body = group(scene)
  blockers.push(body)
  const [length, width, height] = cfg.dimensions
  box(body, black, 0, -0.265, -length / 2, 2.42, 0.28, length)
  box(body, textures.wood, 0, -0.06, -length / 2, 2.39, 0.12, length)
  box(body, steel, 0, 1.38, -12.15, width, 2.8, 0.084)
  const inner = 0x57616a
  function roof(x: number, z: number, w: number, d: number) {
    box(body, steel, x, 2.74, z, w, 0.072, d)
  }
  if (cfg.id === 'G02') {
    const [x, , z] = leak
    roof(0, (z + 0.055) / 2, width, -z - 0.055)
    roof(0, (z - 0.055 - length) / 2, width, length + z - 0.055)
    for (const s of [-1, 1]) {
      const w = width / 2 - x * s - 0.055
      roof(x + s * (w / 2 + 0.055), z, w, 0.11)
    }
    const opening = box(
      scene,
      new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      x,
      2.705,
      z,
      0.105,
      0.005,
      0.105,
    )
    opening.castShadow = false
    entities.set('hole', opening)
    const skylight = box(scene, light, x, 2.82, z, 0.18, 0.003, 0.18)
    skylight.castShadow = false
  } else roof(0, -length / 2, width, length)
  for (const s of [-1, 1]) {
    box(body, steel, 1.16 * s, 1.345, -length / 2, 0.048, 2.69, length)
    box(body, inner, 1.128 * s, 1.345, -length / 2, 0.012, 2.69, length)
    for (let i = 0; i < 42; i++) {
      box(body, steel, 1.194 * s, 1.33, -0.21 - i * 0.285, 0.05, 2.52, 0.145)
      box(body, inner, 1.11 * s, 1.33, -0.21 - i * 0.285, 0.032, 2.57, 0.13)
    }
    for (const y of [-0.058, 2.72]) box(body, 0x922f1c, 1.15 * s, y, -length / 2, 0.138, 0.112, length)
    for (const z of [-0.07, -12.1]) box(body, 0x94331e, 1.15 * s, 1.33, z, 0.138, 2.88, 0.14)
    for (const z of [-1.5, -2.62, -3.74, -10.6]) {
      for (const [size, m, offset] of [
        [1.02, black, 1],
        [0.58, gray, 1.18],
        [0.29, metal, 1.21],
      ] as const)
        box(body, m, s * offset, -0.78, z, size, 0.27, size, round).rotation.z = Math.PI / 2
    }
    label(body, 'BTDK', 1.224 * s, 1.77, -6, 4.4, 1.15, undefined, undefined, (s * Math.PI) / 2)
    label(body, cfg.number, 1.225 * s, 2.36, -1.8, 2.1, 0.29, undefined, undefined, (s * Math.PI) / 2)
  }
  for (const s of [-1, 1]) {
    for (const y of [0.1, 2.59]) {
      box(body, black, 1.155 * s, y, 0.005, 0.081, 0.12, 0.03)
    }
    for (let n = 0; n < 12; n++)
      box(body, n % 2 ? 0xca2d1a : white, 1.213 * s, -0.214, -0.52 - n, 0.009, 0.05, 0.95)
  }
  batch(body)
  const rods: T.Group[] = [],
    doors = [-1, 1].map((s) => {
      const g = group(scene, s * 1.18, 0, 0.02)
      blockers.push(g)
      box(g, black, -s * 0.59, 1.34, 0, 1.18, 2.76, 0.08)
      box(g, steel, -s * 0.59, 1.34, 0.044, 1.125, 2.69, 0.05)
      box(g, inner, -s * 0.59, 1.34, -0.045, 1.125, 2.69, 0.02)
      for (let j = 0; j < 5; j++) box(g, steel, -s * 0.59, 0.28 + j * 0.532, 0.072, 1.05, 0.37, 0.042)
      for (const x of [0.24, 0.93]) {
        const r = group(g, -s * x, 0, 0.14)
        r.userData.swing = x > 0.5 ? -s : s
        rods.push(r)
        box(r, metal, 0, 1.33, 0, 0.048, 2.73, 0.048, round)
        for (const y of [0.1, 0.82, 1.58, 2.56]) {
          box(g, gray, -s * x, y, 0.115, 0.11, 0.11, 0.08)
          box(r, metal, 0, y, 0, 0.074, 0.084, 0.074, round)
        }
        box(r, metal, (x > 0.5 ? s : -s) * 0.15, 1.06, 0.046, 0.34, 0.046, 0.035)
        box(r, black, (x > 0.5 ? s : -s) * 0.246, 1.06, 0.047, 0.16, 0.055, 0.042)
        batch(r)
      }
      for (let i = 0; i < 4; i++) {
        box(g, metal, -s * 0.087, 0.29 + i * 0.697, 0.116, 0.2, 0.086, 0.039)
        for (const off of [0.065, 0.136])
          box(g, gray, -s * off, 0.29 + i * 0.697, 0.14, 0.024, 0.013, 0.024, round).rotation.x =
            Math.PI / 2
        box(g, metal, 0, 0.29 + i * 0.697, 0.119, 0.065, 0.17, 0.065, round)
      }
      if (s > 0) {
        label(g, cfg.number, -0.585, 2.29, 0.1, 0.64, 0.127)
        label(g, '45G1', -0.705, 2.12, 0.1, 0.32, 0.105)
        ;[
          'MAX GR.   30 480 KG',
          'TARE          3 980 KG',
          'NET          26 500 KG',
          'CU. CAP.     76.4 M³',
        ].forEach((v, i) => label(g, v, -0.584, 1.89 - i * 0.111, 0.1, 0.59, 0.083))
        label(g, "9'6 HIGH", -0.56, 0.52, 0.105, 0.43, 0.18, '#ffbd0c', '#111111')
      } else {
        label(g, 'BTDK', 0.59, 2.23, 0.098, 0.62, 0.22)
        label(g, 'HIGH CUBE', 0.59, 2.05, 0.099, 0.58, 0.1)
        label(g, 'CAUTION', 0.57, 0.61, 0.099, 0.49, 0.13, '#ffc328', '#181919')
        label(g, 'KEEP CLEAR', 0.57, 0.48, 0.099, 0.49, 0.13, '#e8e5db', '#1d252a')
      }
      batch(g)
      return g
    })
  entities.set('exterior', doors[1])
  const latch = group(doors[1], -0.87, 1.157, 0.194)
  box(latch, gray, 0, -0.037, 0, 0.103, 0.128, 0.038)
  box(latch, metal, 0, 0.012, 0.023, 0.12, 0.021, 0.09)
  for (const x of [-0.04, 0.04]) box(latch, black, x, 0.026, 0.02, 0.013, 0.008, 0.013, round)
  const seal = group(scene, 0.31, 1.16, 0.255)
  entities.set('seal', seal)
  blockers.push(seal)
  box(seal, metal, 0, -0.02, 0, 0.022, 0.15, 0.022, round)
  box(seal, yellow, 0, 0.046, 0, 0.043, 0.072, 0.043, round)
  box(seal, yellow, 0, -0.073, 0, 0.055, 0.042, 0.055, round)
  box(seal, yellow, 0.063, 0, 0.018, 0.173, 0.053, 0.012)
  label(seal, cfg.seal, 0.063, 0, 0.025, 0.167, 0.04, '#ffb509', '#161719')
  const pallets = cfg.pallets.map((p) => {
    const g = group(scene, ...p.origin)
    blockers.push(g)
    entities.set(p.id, g)
    for (const x of [-0.45, 0, 0.45]) box(g, 0x88562e, x, 0.065, 0, 0.09, 0.13, 1.2)
    for (let n = 0; n < 7; n++) box(g, 0xc08a54, 0, 0.137, -0.51 + 0.17 * n, 1, 0.03, 0.14)
    for (let i = 0; i < 3; i++)
      for (const x of [-0.244, 0.244])
        for (const z of [-0.29, 0.29]) {
          const damaged = p.wet && i < 2
          const b = box(
            g,
            damaged ? textures.wet : textures.box,
            x,
            0.325 + i * 0.352,
            z,
            0.478,
            0.345,
            0.57,
          )
          if (damaged) {
            b.rotation.z = x * 0.15
            b.scale.y *= 0.94
          }
        }
    box(
      g,
      new T.MeshStandardMaterial({
        color: 0xd3edf8,
        opacity: 0.075,
        transparent: true,
        depthWrite: false,
        roughness: 0.19,
      }),
      0,
      0.682,
      0,
      0.984,
      1.065,
      1.17,
    ).castShadow = false
    for (const sign of [-1, 1])
      label(g, p.id, 0, 0.81, sign * 0.59, 0.35, 0.17, '#faf5df', '#171e23', sign < 0 ? Math.PI : 0)
    batch(g)
    return g
  })
  entities.set('stowage', pallets[0])
  const truck = group(scene),
    mast = group(truck)
  blockers.push(truck)
  box(truck, yellow, 0, 0.48, 1.05, 0.96, 0.58, 1.62)
  box(truck, black, 0, 0.58, 1.77, 1, 0.65, 0.54)
  box(truck, yellow, 0, 0.68, 1.83, 1.02, 0.32, 0.48)
  box(truck, gray, 0, 2.01, 1.18, 1, 0.095, 1.34)
  for (const s of [-1, 1]) {
    for (const z of [0.54, 1.78]) box(truck, black, s * 0.433, 1.36, z, 0.067, 1.3, 0.067)
    for (const z of [0.42, 1.63]) {
      box(truck, black, s * 0.44, 0.266, z, 0.53, 0.2, 0.53, round).rotation.z = 1.571
      box(truck, metal, s * 0.545, 0.266, z, 0.27, 0.02, 0.27, round).rotation.z = 1.571
    }
    box(truck, black, s * 0.385, 1, 0.17, 0.083, 1.99, 0.125)
    box(mast, gray, s * 0.3, 0.94, 0.09, 0.072, 1.86, 0.085)
    box(mast, black, s * 0.225, 0.097, -0.6, 0.09, 0.05, 1.2)
    box(mast, black, s * 0.225, 0.42, 0, 0.09, 0.72, 0.06)
    box(truck, 0x203349, s * 0.15, 0.84, 0.886, 0.21, 0.2, 0.51)
    box(truck, 0xeea270, s * 0.24, 1.23, 0.878, 0.135, 0.14, 0.49).rotation.x = -0.32
  }
  box(mast, gray, 0, 0.49, 0, 0.78, 0.14, 0.08)
  const piston = box(truck, metal, 0, 0.5, 0.19, 0.095, 1, 0.095, round)
  box(truck, black, 0, 0.32, 0.19, 0.14, 0.55, 0.14, round)
  const steering = box(
    truck,
    black,
    0,
    1.1,
    0.62,
    0.4,
    0.4,
    0.4,
    new T.TorusGeometry(0.44, 0.046, 8, 24),
  )
  steering.rotation.x = -0.93
  box(truck, black, 0, 0.92, 0.58, 0.047, 0.48, 0.047, round).rotation.x = 0.2
  box(truck, black, 0, 1.04, 1.33, 0.65, 0.65, 0.15)
  box(truck, 0xd3f229, 0, 1.16, 1.12, 0.46, 0.56, 0.3)
  box(truck, white, 0, 1.13, 1.12, 0.47, 0.064, 0.31)
  box(truck, 0xbf8156, 0, 1.597, 1.095, 0.305, 0.344, 0.31, round)
  box(truck, yellow, 0, 1.77, 1.075, 0.38, 0.16, 0.395, round)
  box(truck, yellow, 0, 1.716, 1.027, 0.405, 0.044, 0.49, round)
  const beacon = box(
    truck,
    new T.MeshBasicMaterial({ color: 0xff8800 }),
    0.34,
    2.15,
    1.65,
    0.144,
    0.19,
    0.144,
    round,
  )
  return { entities, blockers, doors, rods, seal, pallets, truck, mast, piston, beacon }
}
