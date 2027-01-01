import * as T from 'three'
import { enclose, paint, type Library } from '../materials/procedural-materials'
import { Kit, plate, sheet, tube, wave } from './geometry'

type V3 = [number, number, number]
type Ctx = CanvasRenderingContext2D
export type FixtureMesh = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
export type SurfaceMesh = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

/**
 * Receiving hall handle. Floor, ceiling and side walls carry 0 to 1 room coordinates in `uv`, laid out
 * like bakedLightData (depth grows away from the dock doors, wall V grows upward). `uv1` holds the same
 * coordinates, with the end walls pinned to their true depth, so a lightMap should use channel 1.
 */
export interface FactoryCampusHandle {
  root: T.Group
  floorMesh: SurfaceMesh
  wallMeshes: SurfaceMesh[]
  ceilingMesh: SurfaceMesh
  /** Artificial light only. `userData.lightGroup` names the matching LightGroupWeights key. */
  emissiveFixtures: FixtureMesh[]
  /** Daylight panels. They follow the sky rather than the fixtures. */
  rooflights: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
  /** Access control lenses, lit at every hour. */
  statusLights: FixtureMesh[]
}

const quarter = Math.PI / 2
/** Inner faces of the hall. Walkable space ends at |x| = 7 and z = 16, so fittings stand beyond that. */
const HALL = { x: 8.2, front: -0.25, rear: 19.5, height: 6.5 }
/** Leveller pit in the epoxy, open toward the dock edge. */
const PIT = { x: 1.345, z: 2.66 }
const FLOOR_Y = 0.004
const ink = 0x1c2023,
  slate = 0x4a5660,
  panelGrey = 0xc9d0d3,
  yellow = 0xf0ab12,
  amber = 0xe08a1a,
  white = 0xe9ebe8,
  green = 0x2c7d57,
  steelBlue = 0x3d6478

function random(seed: number) {
  let n = seed
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
/** Scene owned material. Its canvases are released with it when the world is disposed. */
function finish(p: T.MeshStandardMaterialParameters) {
  const m = new T.MeshStandardMaterial(p)
  m.onBeforeCompile = enclose
  for (const t of [p.map, p.roughnessMap]) if (t) m.addEventListener('dispose', () => t.dispose())
  return m
}

/** Sealed slate epoxy, 4 m per tile. Colour and roughness replay one seed, so wear lines up in both. */
function epoxy(rough: boolean) {
  const t = paint(1024, 1024, (c, s) => {
    const r = random(611)
    const tone = (rgb: string, g: number, a: number) => (rough ? `rgba(0,${g},0,${a * 2.4})` : `rgba(${rgb},${a})`)
    c.fillStyle = rough ? 'rgb(0,74,0)' : '#6d7982'
    c.fillRect(0, 0, s, s)
    // Roller laid coating varies slowly in depth. Patches wrap across the tile edge.
    for (let i = 0; i < 34; i++) {
      const x = r() * s,
        y = r() * s,
        k = 70 + r() * 190,
        light = r() < 0.5
      for (const ox of [-s, 0, s])
        for (const oy of [-s, 0, s]) {
          const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, k)
          g.addColorStop(0, light ? tone('152,166,174', 62, 0.1) : tone('66,76,84', 100, 0.1))
          g.addColorStop(1, light ? tone('152,166,174', 62, 0) : tone('66,76,84', 100, 0))
          c.fillStyle = g
          c.fillRect(x + ox - k, y + oy - k, k * 2, k * 2)
        }
    }
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = r() < 0.5 ? tone('196,206,210', 92, 0.09) : tone('38,44,50', 118, 0.1)
      c.fillRect(r() * s, r() * s, 1 + r() * 1.4, 1 + r() * 1.4)
    }
    // Micro scratches from pallet feet and broom lines: mostly visible in the reflection.
    for (let i = 0; i < 90; i++) {
      const x = 40 + r() * (s - 180),
        y = 40 + r() * (s - 80),
        a = (r() - 0.5) * 1.2,
        len = 20 + r() * 110
      c.strokeStyle = tone('188,198,203', 150, 0.07 + r() * 0.09)
      c.lineWidth = 0.7 + r()
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
      c.stroke()
    }
    // Filled saw cut joints on the tile boundary.
    c.fillStyle = tone('44,51,57', 150, 0.4)
    c.fillRect(0, 0, s, 3)
    c.fillRect(0, 0, 3, s)
  })
  if (rough) t.colorSpace = T.NoColorSpace
  t.repeat.set((HALL.x * 2) / 4, HALL.rear / 4)
  return t
}

/** One insulated panel module, full wall height. Canvas bottom is the floor line. */
function cladding() {
  const t = paint(512, 1024, (c, w, h) => {
    const r = random(733),
      metre = h / HALL.height
    c.fillStyle = '#ccd3d6'
    c.fillRect(0, 0, w, h)
    // Micro ribs, then tongue and groove courses.
    for (let y = 0; y < h; y += 13) {
      c.fillStyle = 'rgba(255,255,255,0.13)'
      c.fillRect(0, y, w, 4)
      c.fillStyle = 'rgba(70,82,90,0.07)'
      c.fillRect(0, y + 8, w, 3)
    }
    for (let m = 1.15; m < HALL.height; m += 1.07) {
      c.fillStyle = 'rgba(58,69,77,0.5)'
      c.fillRect(0, h - m * metre, w, 3)
      c.fillStyle = 'rgba(255,255,255,0.4)'
      c.fillRect(0, h - m * metre + 3, w, 2)
    }
    // Impact rated lower course in a deeper grey.
    c.fillStyle = 'rgba(86,101,111,0.62)'
    c.fillRect(0, h - 1.15 * metre, w, 1.15 * metre)
    // Vertical joint cover with its fixings.
    c.fillStyle = 'rgba(92,105,113,0.55)'
    c.fillRect(0, 0, 9, h)
    c.fillStyle = 'rgba(255,255,255,0.35)'
    c.fillRect(9, 0, 2, h)
    for (let y = 30; y < h; y += 84) {
      c.fillStyle = 'rgba(48,56,62,0.6)'
      c.fillRect(3, y, 4, 4)
    }
    // Mop line and a few trolley marks, kept close to the floor.
    const g = c.createLinearGradient(0, h - 0.5 * metre, 0, h)
    g.addColorStop(0, 'rgba(52,54,52,0)')
    g.addColorStop(1, 'rgba(52,54,52,0.34)')
    c.fillStyle = g
    c.fillRect(0, h - 0.5 * metre, w, 0.5 * metre)
    for (let i = 0; i < 9; i++) {
      c.fillStyle = `rgba(34,38,41,${0.08 + r() * 0.12})`
      c.fillRect(30 + r() * (w - 160), h - (0.18 + r() * 0.75) * metre, 24 + r() * 90, 1 + r() * 2)
    }
  })
  t.repeat.set(8, 1)
  return t
}

/** Liner tray ceiling: ribs run away from the dock. */
function decking() {
  const t = paint(256, 256, (c, s) => {
    c.fillStyle = '#c3cacd'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 4; i++) {
      c.fillStyle = 'rgba(64,76,84,0.34)'
      c.fillRect(i * 64, 0, 5, s)
      c.fillStyle = 'rgba(255,255,255,0.26)'
      c.fillRect(i * 64 + 5, 0, 7, s)
    }
  })
  t.repeat.set(16, 1)
  return t
}

const SHEET = 2048
/** Graphic sheet cells in pixels: x, y, width, height. */
const cells = {
  incoming: [0, 0, 1016, 300],
  hold: [1032, 0, 1016, 300],
  accepted: [0, 316, 1016, 300],
  walkway: [1032, 316, 1016, 300],
  keep: [0, 632, 1016, 300],
  authorized: [1032, 632, 1016, 420],
  floorHold: [0, 948, 1016, 300],
  floorAccepted: [1032, 1068, 1016, 300],
  walker: [0, 1264, 420, 700],
  hatch: [436, 1384, 760, 380],
  mat: [1212, 1384, 820, 410],
  form: [436, 1780, 190, 260],
  reader: [642, 1810, 180, 230],
} as const
type Cell = keyof typeof cells
const latin = '"Helvetica Neue", Arial, sans-serif',
  han = '"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", sans-serif'

/** Left aligned copy. Sizes come from character counts, so long lines shrink evenly instead of condensing. */
function copy(c: Ctx, rows: string[], x: number, avail: number, h: number, color: string) {
  c.fillStyle = color
  c.textAlign = 'left'
  c.textBaseline = 'middle'
  const at = rows.length === 2 ? [0.32, 0.7] : [0.22, 0.48, 0.79]
  // Latin lines share one size so a broken phrase still reads as one phrase.
  const longest = Math.max(...rows.slice(0, -1).map((v) => v.length))
  rows.forEach((v, i) => {
    const zh = i === rows.length - 1,
      size = Math.floor(Math.min(104, avail / (zh ? v.length : longest * 0.7)))
    c.font = `${zh ? 700 : 800} ${size}px ${zh ? han : latin}`
    c.fillText(v, x, h * at[i], avail)
  })
}
function graphics() {
  const r = random(877)
  const sign = (field: string, edge: string, color: string, rows: string[]) => (c: Ctx, w: number, h: number) => {
    c.fillStyle = field
    c.fillRect(0, 0, w, h)
    c.fillStyle = edge
    c.fillRect(0, 0, 26, h)
    copy(c, rows, 66, w - 110, h, color)
  }
  /** Traffic wears floor paint through in small flecks. */
  const wear = (c: Ctx, w: number, h: number, count: number) => {
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = '#000'
    for (let i = 0; i < count; i++) c.fillRect(r() * w, r() * h, 2 + r() * 7, 1 + r() * 2.4)
    c.globalCompositeOperation = 'source-over'
  }
  const stencil = (color: string, rows: string[]) => (c: Ctx, w: number, h: number) => {
    copy(c, rows, 20, w - 40, h, color)
    wear(c, w, h, 260)
  }
  const draw: Record<Cell, (c: Ctx, w: number, h: number) => void> = {
    incoming: sign('#22323c', '#8fb4c4', '#f2f5f4', ['INCOMING GOODS', '進貨驗收區']),
    hold: sign('#efb21d', '#1c2023', '#1c2023', ['DAMAGED / HOLD', '異常貨物隔離區']),
    accepted: sign('#23694a', '#e9ebe8', '#f4f7f4', ['ACCEPTED GOODS', '良品暫存區']),
    walkway: sign('#23694a', '#e9ebe8', '#f4f7f4', ['PEDESTRIAN WALKWAY', '人行通道']),
    keep: sign('#efb21d', '#1c2023', '#1c2023', ['KEEP CLEAR', '請保持淨空']),
    authorized: sign('#9c2b23', '#f4f7f4', '#f8f6f3', ['AUTHORIZED', 'PERSONNEL ONLY', '管制區域']),
    floorHold: stencil('#f0b41f', ['DAMAGED / HOLD', '異常貨物隔離區']),
    floorAccepted: stencil('#e6ebe6', ['ACCEPTED GOODS', '良品暫存區']),
    walker: (c, w, h) => {
      c.fillStyle = c.strokeStyle = '#eef1ec'
      c.lineCap = c.lineJoin = 'round'
      c.beginPath()
      c.arc(w * 0.53, 82, 52, 0, 7)
      c.fill()
      const limb = (width: number, points: number[][]) => {
        c.lineWidth = width
        c.beginPath()
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
        c.stroke()
      }
      limb(84, [
        [216, 210],
        [206, 366],
      ])
      limb(44, [
        [218, 196],
        [306, 284],
        [372, 318],
      ])
      limb(44, [
        [208, 196],
        [112, 272],
        [96, 372],
      ])
      limb(54, [
        [220, 380],
        [290, 500],
        [318, 650],
      ])
      limb(54, [
        [200, 380],
        [172, 520],
        [84, 640],
      ])
      wear(c, w, h, 170)
    },
    hatch: (c, w, h) => {
      c.save()
      c.beginPath()
      c.rect(0, 0, w, h)
      c.clip()
      c.fillStyle = '#e39a1f'
      // Chevrons meet on the lane axis and point to the dock.
      for (let y = -h; y < h * 2; y += 112)
        for (const s of [0, 1]) {
          const edge = s ? w : 0
          c.beginPath()
          c.moveTo(w / 2, y)
          c.lineTo(edge, y + w * 0.34)
          c.lineTo(edge, y + w * 0.34 + 48)
          c.lineTo(w / 2, y + 48)
          c.fill()
        }
      c.fillRect(0, 0, w, 16)
      c.fillRect(0, h - 16, w, 16)
      c.restore()
      wear(c, w, h, 340)
    },
    mat: (c, w, h) => {
      c.fillStyle = '#1e4a50'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i <= 40; i++) {
        c.fillStyle = i % 5 ? 'rgba(214,232,228,0.2)' : 'rgba(214,232,228,0.6)'
        c.fillRect(10 + i * 20, 10, i % 5 ? 1 : 2, h - 20)
        if (i <= 19) c.fillRect(10, 10 + i * 20, w - 20, i % 5 ? 1 : 2)
      }
      c.fillStyle = '#e6efec'
      c.font = `700 22px ${latin}`
      c.textAlign = 'left'
      c.textBaseline = 'middle'
      for (let i = 1; i < 8; i++) c.fillText(String(i * 10), 14 + i * 100, 26, 40)
    },
    form: (c, w, h) => {
      c.fillStyle = '#f3f3ee'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#22323c'
      c.textAlign = 'left'
      c.textBaseline = 'middle'
      c.font = `700 25px ${han}`
      c.fillText('進貨檢查表', 16, 28, w - 32)
      for (let i = 0; i < 8; i++) {
        c.fillRect(16, 58 + i * 23, 11, 11)
        c.fillRect(38, 62 + i * 23, 70 + r() * 66, 3)
      }
    },
    reader: (c, w, h) => {
      c.fillStyle = '#20282d'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#3e4b53'
      c.fillRect(18, 18, w - 36, 118)
      c.fillStyle = '#eef1ef'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = `700 46px ${han}`
      c.fillText('管制', w / 2, 78, w - 50)
      for (let i = 0; i < 12; i++) c.fillRect(38 + (i % 4) * 30, 156 + Math.floor(i / 4) * 22, 16, 10)
    },
  }
  return paint(SHEET, SHEET, (c) => {
    for (const key of Object.keys(cells) as Cell[]) {
      const [x, y, w, h] = cells[key]
      c.save()
      c.translate(x, y)
      draw[key](c, w, h)
      c.restore()
    }
  })
}
/** Plane showing one cell. Height follows the cell, so copy is never stretched. */
function graphic(key: Cell, width: number) {
  const [x, y, w, h] = cells[key],
    g = new T.PlaneGeometry(width, (width * h) / w),
    uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + uv.getX(i) * w) / SHEET, 1 - (y + (1 - uv.getY(i)) * h) / SHEET)
  return g
}

/** Forklift tracks in metres: straight runs down the lane and sweeps into the pallet rows. */
const TRACKS = { x: 4.2, near: 2.7, far: 13 }
function tracks() {
  return paint(1024, 1024, (c, w, h) => {
    const r = random(419),
      X = (x: number) => ((x + TRACKS.x) / (TRACKS.x * 2)) * w,
      Z = (z: number) => ((z - TRACKS.near) / (TRACKS.far - TRACKS.near)) * h
    c.lineCap = 'round'
    for (let i = 0; i < 9; i++) {
      const x = (r() - 0.5) * 0.9,
        drift = (r() - 0.5) * 0.5
      for (const s of [-0.44, 0.44]) {
        c.strokeStyle = `rgba(24,27,30,${0.05 + r() * 0.07})`
        c.lineWidth = 12 + r() * 9
        c.beginPath()
        c.moveTo(X(x + s), Z(2.7))
        c.quadraticCurveTo(X(x + s + drift), Z(7), X(x + s - drift), Z(9 + r() * 3.6))
        c.stroke()
      }
    }
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1,
        z = 3 + 1.65 * Math.floor(i / 2)
      for (const k of [-0.4, 0.4]) {
        c.strokeStyle = `rgba(22,25,28,${0.07 + r() * 0.09})`
        c.lineWidth = 9 + r() * 7
        c.beginPath()
        c.moveTo(X(k), Z(z - 1.5))
        c.quadraticCurveTo(X(k), Z(z + k), X(side * (1.7 + r() * 0.5)), Z(z + k))
        c.stroke()
      }
    }
  })
}

/** Evenly split range with extra cuts for openings. */
function span(from: number, to: number, count: number, ...cuts: number[]) {
  const list = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
  return [...list.filter((v) => cuts.every((c) => Math.abs(c - v) > 0.05)), ...cuts].sort((a, b) => a - b)
}
/** Flat grid facing `normal`, dense enough for baked vertex light, with cells left out for openings. */
function surface(
  us: number[],
  vs: number[],
  place: (u: number, v: number) => V3,
  normal: V3,
  skip: (u: number, v: number) => boolean = () => false,
  depth?: number,
) {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    uv1: number[] = [],
    index: number[] = [],
    n = us.length,
    share = (list: number[], v: number) => (v - list[0]) / (list[list.length - 1] - list[0])
  for (const v of vs)
    for (const u of us) {
      pos.push(...place(u, v))
      nor.push(...normal)
      uv.push(share(us, u), share(vs, v))
      uv1.push(depth ?? share(us, u), share(vs, v))
    }
  const a = new T.Vector3(...place(us[0], vs[0])),
    flip =
      new T.Vector3(...place(us[1], vs[0]))
        .sub(a)
        .cross(new T.Vector3(...place(us[0], vs[1])).sub(a))
        .dot(new T.Vector3(...normal)) < 0
  for (let j = 0; j + 1 < vs.length; j++)
    for (let i = 0; i + 1 < n; i++) {
      if (skip((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue
      const p = j * n + i,
        [b, d] = flip ? [p + n, p + 1] : [p + 1, p + n]
      index.push(p, b, d, p + n + 1, d, b)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('uv1', new T.Float32BufferAttribute(uv1, 2))
  g.setIndex(index)
  return g
}

/** Everything the parts below share. */
interface Site {
  root: T.Group
  lib: Library
  /** Solid parts at working height. */
  k: Kit
  /** Parts near the ceiling. They cast no shadow, so evidence surfaces stay evenly lit. */
  high: Kit
  sheet: T.MeshStandardMaterial
  alu: T.MeshStandardMaterial
  clean: T.MeshStandardMaterial
  glass: T.MeshStandardMaterial
}

/** Interior skins. Each is a separate mesh so baked light can be applied per surface. */
function envelope(root: T.Group) {
  const { x: X, front, rear, height } = HALL
  const add = (g: T.BufferGeometry, m: T.MeshStandardMaterial, name: string): SurfaceMesh => {
    const mesh = new T.Mesh(g, m)
    mesh.name = name
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const floorMesh = add(
    surface(
      span(-X, X, 14, -PIT.x, PIT.x),
      span(0.11, rear, 16, PIT.z),
      (x, z) => [x, FLOOR_Y, z],
      [0, 1, 0],
      (x, z) => Math.abs(x) < PIT.x && z < PIT.z,
    ),
    finish({ map: epoxy(false), roughnessMap: epoxy(true), roughness: 1, metalness: 0 }),
    'factory-floor',
  )
  const panel = finish({ map: cladding(), roughness: 0.56, metalness: 0.08 }),
    zs = span(front, rear, 16),
    ys = span(0, height, 6)
  const wallMeshes = [
    add(
      surface(zs, ys, (z, y) => [-X, y, z], [1, 0, 0]),
      panel,
      'factory-wall-left',
    ),
    add(
      surface(zs, ys, (z, y) => [X, y, z], [-1, 0, 0]),
      panel,
      'factory-wall-right',
    ),
    add(
      surface(span(-X, X, 14), ys, (x, y) => [x, y, rear], [0, 0, -1], undefined, 1),
      panel,
      'factory-wall-rear',
    ),
    // Dock face: bay 03, the open bay with its shutter recess, and the stair doorway.
    add(
      surface(
        span(-X, X, 10, -7.6, -4.4, -1.96, 1.96, 3.15, 4.75),
        span(0, height, 6, 2.45, 3.53, 4.2),
        (x, y) => [x, y, front],
        [0, 0, 1],
        (x, y) =>
          (x > -7.6 && x < -4.4 && y < 3.53) || (Math.abs(x) < 1.96 && y < 4.2) || (x > 3.15 && x < 4.75 && y < 2.45),
        0,
      ),
      panel,
      'factory-wall-dock',
    ),
  ]
  const ceilingMesh = add(
    surface(span(-X, X, 12), zs, (x, z) => [x, height, z], [0, -1, 0]),
    finish({ map: decking(), roughness: 0.62, metalness: 0.08 }),
    'factory-ceiling',
  )
  return { floorMesh, wallMeshes, ceilingMesh }
}

/** Slab, outer shell, portal frames and the neighbouring closed bay. */
function building({ lib, k, high, alu }: Site) {
  const { coat, concrete, iron, zinc, hazard, rubber, print } = lib,
    X = HALL.x,
    shell = (x0: number, x1: number, y0: number, y1: number, z = -0.42, d = 0.3) =>
      k.box(coat, (x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, d, panelGrey, { r: 0, tile: 2 })
  k.box(concrete, 0, -0.65, 9.9, 17.4, 1.3, 19.6, 0xe4e2da, { r: 0.012, tile: 6 })
  k.box(iron, 0, -0.06, 0.103, 17.4, 0.125, 0.02, undefined, { r: 0.004 })
  for (const [a, b] of [
    [-X - 0.3, -1.96],
    [1.96, 3.15],
    [4.75, X + 0.3],
  ])
    k.box(concrete, (a + b) / 2, -0.651, -0.245, b - a, 1.298, 0.67, 0xc4c5c0, { r: 0.006, tile: 6 })
  // Insulated dock face around its three openings, plus the recess behind the shutter drum.
  shell(-X - 0.3, -7.6, 0, 6.6)
  shell(-7.6, -4.4, 3.53, 6.6)
  shell(-4.4, -1.96, 0, 6.6)
  shell(-1.96, 1.96, 4.2, 6.6)
  shell(-1.96, 1.96, 3.53, 4.2, -0.74, 0.1)
  shell(1.96, 3.15, 0, 6.6)
  shell(3.15, 4.75, 2.45, 6.6)
  shell(4.75, X + 0.3, 0, 6.6)
  k.box(coat, 0, 6.85, -0.42, 2 * X + 0.6, 0.4, 0.36, slate, { r: 0.01 })
  for (const s of [-1, 1]) k.box(coat, s * (X + 0.16), 3.3, 9.6, 0.3, 6.6, 20.1, panelGrey, { r: 0, tile: 2 })
  k.box(coat, 0, 3.3, 19.66, 2 * X + 0.6, 6.6, 0.3, panelGrey, { r: 0, tile: 2 })
  // Opaque deck only above the left aisle. Sun still enters through the glazed side as before.
  k.box(coat, -5.75, 6.62, 9.6, 5.5, 0.1, 20, slate, { r: 0 })

  /** Rolled I section column with base plate and impact wrap. */
  const column = (x: number, z: number) => {
    k.box(coat, x, 3.1, z, 0.03, 6.2, 0.3, slate, { r: 0 })
    for (const dz of [-0.16, 0.16]) k.box(coat, x, 3.1, z + dz, 0.26, 6.2, 0.024, slate, { r: 0.003 })
    k.box(iron, x, 0.016, z, 0.4, 0.024, 0.46)
    k.box(hazard, x, 0.6, z + 0.176, 0.27, 1.16, 0.012, undefined, { r: 0, tile: 0.7 })
    for (const dx of [-0.16, 0.16])
      for (const dz of [-0.19, 0.19]) k.add(zinc, tube(0.014, 0.03, 6), x + dx, 0.04, z + dz)
  }
  for (const x of [-3, 3]) column(x, 1.2)
  for (const z of [1.2, 7.3, 13.4, 19.25]) {
    for (const s of [-1, 1]) {
      column(s * 7.98, z)
      // Haunch where the rafter meets the column.
      high.box(coat, s * 7.5, 5.82, z, 0.72, 0.03, 0.18, slate, { r: 0, at: [0, 0, s * -0.42] })
    }
    high.box(coat, 0, 6.1, z, 2 * X, 0.3, 0.03, slate, { r: 0 })
    for (const y of [5.95, 6.25]) high.box(coat, 0, y, z, 2 * X, 0.024, 0.22, slate, { r: 0.003 })
  }
  for (const x of [-6.6, -4.2, -1.5, 3.2, 7.2]) high.box(coat, x, 6.37, 9.6, 0.07, 0.2, 19.6, 0x8b969c, { r: 0 })

  // Bay 03 stays closed: a ribbed sectional door in galvanised tracks.
  k.add(
    coat,
    sheet(
      wave(0.05, 3.5, 0.11, 0.022),
      -7.6,
      -4.4,
      (t, o, u) => [u, t, o],
      [0, 0, 1],
      (t, u) => [u, t],
    ),
    0,
    0,
    -0.3,
    { tint: 0xd5dadb },
  )
  k.box(coat, -6, 1.76, -0.37, 3.2, 3.54, 0.06, panelGrey, { r: 0 })
  k.box(rubber, -6, 0.05, -0.27, 3.2, 0.09, 0.07)
  for (const s of [-1, 1]) {
    k.box(zinc, -6 + s * 1.65, 1.77, -0.2, 0.1, 3.54, 0.12)
    k.box(hazard, -6 + s * 1.65, 0.6, -0.135, 0.1, 1.2, 0.01, undefined, { r: 0, tile: 0.5 })
  }
  k.box(coat, -6, 3.66, -0.15, 3.5, 0.26, 0.2, slate, { r: 0.02 })
  k.add(print, plate('bay03', 0.82, 0.74), -6, 4.5, -0.235)
  k.add(print, plate('bay04', 0.82, 0.74), -2.52, 4.62, -0.235)

  // Stair doorway, treads and handrails. The rails sit on the existing stair barriers.
  for (const x of [3.15, 4.75]) k.box(alu, x, 1.24, -0.41, 0.07, 2.48, 0.36)
  k.box(alu, 3.95, 2.46, -0.41, 1.67, 0.07, 0.36)
  for (let i = 0; i < 10; i++) {
    const h = 1.3 * (1 - i / 10)
    k.box(concrete, 3.95, -1.3 + h / 2, -0.055 - 0.31 * i, 1.58, h, 0.31, 0xb9b9ad, { r: 0.006 })
    k.box(hazard, 3.95, -1.3 + h, -0.185 - 0.31 * i, 1.58, 0.008, 0.044, undefined, { r: 0 })
  }
  for (const x of [3.12, 4.78]) {
    for (const drop of [0, 0.45]) k.add(zinc, tube(0.021, 3.26, 12), x, 0.35 - drop, -1.6, { at: [1.17, 0, 0] })
    for (const z of [-0.62, -1.75, -2.9]) {
      const top = 0.35 + (z + 1.6) * 0.4233
      k.add(zinc, tube(0.021, 1, 12), x, top - 0.5, z)
    }
  }
}

/** Leveller pit, bumpers, shelter and the raised roller shutter of the working bay. */
function bay({ lib, k }: Site) {
  const { coat, tread, zinc, rubber, iron, hazard } = lib
  // Running surface is the y = 0 load plane. The lip hinges over the dock edge.
  k.box(tread, 0, -0.009, 1.53, 2.6, 0.022, 2.18, undefined, { tile: 0.5, r: 0.003 })
  k.box(tread, 0, -0.012, 0.275, 2.46, 0.024, 0.29, 0xb8bcbd, { tile: 0.5, r: 0.006 })
  for (let i = 0; i < 9; i++) k.add(zinc, tube(0.014, 0.2), -1.05 + i * 0.2625, -0.007, 0.43, { at: [0, 0, quarter] })
  // Angle frame closes the cut edge of the epoxy around the pit.
  k.box(iron, 0, 0.001, PIT.z, 2 * PIT.x + 0.06, 0.012, 0.05, undefined, { r: 0.002 })
  for (const s of [-1, 1]) {
    k.box(iron, s * (PIT.x + 0.012), 0.001, 1.385, 0.036, 0.012, 2.55, undefined, { r: 0.002 })
    k.box(rubber, s * 1.315, -0.003, 1.4, 0.03, 0.012, 2.5, undefined, { r: 0.002 })
    k.box(hazard, s * 1.25, 0.0025, 1.53, 0.08, 0.003, 2.1, undefined, { r: 0, tile: 0.5 })
    // Laminated bumper: five rubber leaves clamped by steel end plates.
    for (let i = 0; i < 5; i++)
      k.box(rubber, s * 1.48, -0.485 + i * 0.1, 0.045, 0.3, 0.092, 0.23, undefined, { r: 0.014, tile: 0.3 })
    for (const x of [-0.115, 0.115]) {
      k.box(iron, s * 1.48 + x, -0.285, 0.05, 0.022, 0.53, 0.2)
      k.add(zinc, tube(0.016, 0.018, 6), s * 1.48 + x, -0.285, -0.055, { at: [quarter, 0, 0] })
    }
    // Shelter goalpost, foam cushion and the two lips of the shutter guide.
    k.box(coat, s * 1.86, 1.6, -0.42, 0.2, 5.8, 0.26, slate, { r: 0.012 })
    k.box(rubber, s * 1.52, 1.45, -0.4, 0.3, 3, 0.34, undefined, { r: 0.05, tile: 0.35 })
    k.box(coat, s * 1.52, 1.5, -0.226, 0.07, 2.6, 0.006, yellow, { r: 0.001 })
    k.box(zinc, s * 1.82, 1.95, -0.2, 0.014, 3.9, 0.18, undefined, { r: 0.002 })
    for (const z of [-0.235, -0.13]) k.box(zinc, s * 1.775, 1.95, z, 0.09, 3.9, 0.012, undefined, { r: 0.002 })
    for (let i = 0; i < 6; i++)
      k.add(zinc, tube(0.012, 0.012, 6), s * 1.775, 0.3 + i * 0.6, -0.12, { at: [quarter, 0, 0] })
    k.box(coat, s * 1.8, 3.82, -0.4, 0.07, 0.66, 0.62, slate)
  }
  k.box(rubber, 0, 3.02, -0.4, 3.34, 0.3, 0.34, undefined, { r: 0.05, tile: 0.35 })
  k.box(coat, 0, 3.37, -0.42, 4.1, 0.32, 0.3, slate, { r: 0.012 })
  // Slatted curtain wound on its drum. The last slats and the bottom bar rest just under the lintel.
  k.add(zinc, tube(0.25, 3.5, 28), 0, 3.82, -0.4, { at: [0, 0, quarter], tint: 0xbfc4c6 })
  for (let i = 0; i < 9; i++) {
    const y = 3.1 + i * 0.078
    k.box(zinc, 0, y, -0.183, 3.5, 0.07, 0.016, 0xd3d8da, { r: 0.005 })
    k.add(zinc, tube(0.009, 3.5, 8), 0, y + 0.039, -0.179, { at: [0, 0, quarter], tint: 0x8d9395 })
  }
  k.box(hazard, 0, 3.02, -0.183, 3.5, 0.08, 0.04, undefined, { r: 0.004, tile: 0.5 })
  k.box(coat, 2.02, 3.82, -0.3, 0.34, 0.3, 0.3, steelBlue, { r: 0.03 })
}

/** Painted zones and routes. Coat layers stay below the lane numbers at y = 0.009. */
function markings({ root, lib, k, sheet: art }: Site) {
  const { coat, hazard, print } = lib,
    strip = (x0: number, x1: number, z0: number, z1: number, tint: number, top = 0.0065) =>
      k.box(coat, (x0 + x1) / 2, top - 0.002, (z0 + z1) / 2, x1 - x0, 0.004, z1 - z0, tint, { r: 0 }),
    flat = (key: Cell, width: number, x: number, z: number, turn = 0) =>
      k.add(art, graphic(key, width), x, 0.0092, z, { at: [-quarter, 0, turn] })
  for (const s of [-1, 1]) {
    k.box(hazard, s * 4.85, 0.004, 0.32, 6.5, 0.008, 0.36, undefined, { r: 0, tile: 0.8 })
    // Vehicle lane: amber dashes from the leveller to the turning area.
    for (let i = 0; i < 6; i++) strip(s * 1.42 - 0.045, s * 1.42 + 0.045, 2.9 + i * 1.62, 3.95 + i * 1.62, amber)
    for (const z of [3.6, 4.2, 4.8])
      k.box(coat, s * 0.2, 0.0045, z, 0.52, 0.004, 0.09, amber, { r: 0, at: [0, -s * 0.55, 0] })
    // Pallet rows keep their existing pitch and numbering.
    for (let j = 0; j < 7; j++) strip(s * 3 - 1.3, s * 3 + 1.3, 2.1525 + j * 1.65, 2.2075 + j * 1.65, white)
    strip(s * 4.3 - 0.0275, s * 4.3 + 0.0275, 5.9, 12.1, white)
    for (let i = 0; i < 6; i++) {
      const id = 'laneP' + String(2 * i + (s < 0 ? 1 : 2)).padStart(2, '0')
      k.add(print, plate(id, 1.15, 0.58), 3 * s, 0.009, 3 + 1.65 * i, { at: [-quarter, 0, 0] })
      k.add(print, plate(id, 0.5, 0.25), 2.02 * s, 0.009, 3 + 1.65 * i, { at: [-quarter, 0, 0] })
    }
    // Zone frames match DOCK_ZONES: hazard tape for quarantine, solid green for accepted goods.
    const hold = s > 0
    for (const [x, z, w, d] of [
      [3.9, 2.6, 3.32, 0.12],
      [3.9, 5.8, 3.32, 0.12],
      [2.3, 4.2, 0.12, 3.08],
      [5.5, 4.2, 0.12, 3.08],
    ])
      k.box(hold ? hazard : coat, s * x, 0.0062, z, w, 0.004, d, hold ? undefined : green, { r: 0, tile: 0.8 })
  }
  flat('floorHold', 1.55, 4.6, 3.2)
  flat('floorAccepted', 1.55, -4.6, 3.2)
  flat('hatch', 2.75, 0, 13.6)

  // Green route from the stair door, across the front, then down the right wall to the airlock.
  strip(3.35, 4.55, 0.5, 1.45, green, 0.0055)
  strip(3.35, 5.75, 1.45, 2.45, green, 0.0055)
  strip(5.75, 6.95, 1.45, 15.9, green, 0.0055)
  const edge = (x0: number, x1: number, z0: number, z1: number) => strip(x0, x1, z0, z1, white, 0.0075)
  edge(3.31, 3.39, 0.5, 2.49)
  edge(4.51, 4.59, 0.5, 1.41)
  edge(4.51, 6.99, 1.41, 1.49)
  edge(3.39, 5.79, 2.41, 2.49)
  edge(5.71, 5.79, 2.49, 15.9)
  edge(6.91, 6.99, 1.49, 15.9)
  for (const z of [4.2, 9, 13.8]) flat('walker', 0.56, 6.35, z)

  // Inspection bay outline in front of the bench.
  for (const z of [7.7, 11.1]) strip(-7.1, -5.7, z - 0.03, z + 0.03, white)
  strip(-5.73, -5.67, 7.73, 11.07, white)

  const wear = new T.Mesh(
    new T.PlaneGeometry(TRACKS.x * 2, TRACKS.far - TRACKS.near).rotateX(-quarter),
    finish({
      map: tracks(),
      transparent: true,
      depthWrite: false,
      roughness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  )
  wear.position.set(0, FLOOR_Y + 0.0007, (TRACKS.near + TRACKS.far) / 2)
  wear.receiveShadow = true
  wear.raycast = () => {}
  root.add(wear)
}

/** Tubular barrier along X or Z. It stands just outside walkable space. */
function rail(k: Kit, coat: T.Material, iron: T.Material, axis: 'x' | 'z', at: number, from: number, to: number) {
  const length = to - from,
    mid = (from + to) / 2,
    posts = Math.round(length / 1.9),
    put = (v: number): [number, number] => (axis === 'x' ? [v, at] : [at, v])
  for (const y of [0.55, 1.06]) {
    const [x, z] = put(mid)
    k.add(coat, tube(0.026, length, 12), x, y, z, {
      at: axis === 'x' ? [0, 0, quarter] : [quarter, 0, 0],
      tint: yellow,
    })
  }
  for (let i = 0; i <= posts; i++) {
    const [x, z] = put(from + (length * i) / posts)
    k.add(coat, tube(0.03, 1.08, 14), x, 0.54, z, { tint: yellow })
    k.add(coat, new T.SphereGeometry(0.03, 14, 6, 0, Math.PI * 2, 0, quarter), x, 1.08, z, { tint: yellow })
    k.box(iron, x, 0.011, z, 0.15, 0.014, 0.15, undefined, { r: 0.002 })
  }
}

function signage({ lib, k, high, sheet: art }: Site) {
  const { coat, zinc } = lib
  /** Framed board facing `turn` around Y. Hanging boards print on both faces. */
  const board = (kit: Kit, key: Cell, width: number, [x, y, z]: V3, turn = 0, hung = false) => {
    const [, , w, h] = cells[key],
      height = (width * h) / w
    kit.box(coat, x, y, z, width + 0.05, height + 0.05, 0.028, ink, { r: 0.006, at: [0, turn, 0] })
    for (const t of hung ? [turn, turn + Math.PI] : [turn])
      kit.add(art, graphic(key, width), x + Math.sin(t) * 0.0165, y, z + Math.cos(t) * 0.0165, { at: [0, t, 0] })
    if (hung)
      for (const s of [-0.4, 0.4])
        kit.add(zinc, tube(0.006, 5.94 - y - height / 2, 6), x + s * width, (5.94 + y + height / 2) / 2, z)
  }
  board(k, 'incoming', 2.5, [0, 4.72, -0.225])
  board(k, 'keep', 0.98, [2.55, 2.1, -0.225])
  board(k, 'walkway', 1.5, [3.95, 2.82, -0.225])
  board(k, 'accepted', 2.5, [-8.175, 2.95, 4.25], quarter)
  board(k, 'incoming', 2.1, [-8.175, 2.95, 9.4], quarter)
  board(k, 'hold', 2.5, [8.175, 2.95, 4.25], -quarter)
  board(k, 'walkway', 2.1, [8.175, 2.95, 10.35], -quarter)
  board(k, 'keep', 0.98, [8.175, 2.45, 12.05], -quarter)
  board(high, 'accepted', 2, [-3.9, 2.72, 5.9], 0, true)
  board(high, 'hold', 2, [3.9, 3.5, 5.9], 0, true)
}

/** Ductwork, cable tray, sprinkler main and hangers, all above 5 m. */
function services({ lib, high }: Site) {
  const { zinc, coat, iron } = lib
  high.add(zinc, tube(0.3, 17.6, 28), -6.3, 5.5, 9.9, { at: [quarter, 0, 0], tint: 0xe2e6e7 })
  for (let i = 0; i < 12; i++)
    high.add(zinc, tube(0.309, 0.03, 28), -6.3, 5.5, 1.2 + i * 1.58, { at: [quarter, 0, 0], tint: 0xb4babc })
  for (const z of [4.2, 10.4, 16.4]) {
    high.box(coat, -6.3, 5.15, z, 0.5, 0.14, 0.5, 0xdfe3e4, { r: 0.01 })
    for (let i = 0; i < 5; i++)
      high.box(iron, -6.3, 5.076, z - 0.18 + i * 0.09, 0.42, 0.012, 0.03, undefined, { r: 0, at: [0.5, 0, 0] })
  }
  // Ladder tray with two dressed cable bundles.
  for (const s of [-1, 1]) high.box(zinc, 6.5 + s * 0.2, 5.55, 9.6, 0.016, 0.1, 18.8, undefined, { r: 0 })
  for (let i = 0; i < 32; i++) high.box(zinc, 6.5, 5.52, 0.5 + i * 0.6, 0.4, 0.016, 0.03, undefined, { r: 0 })
  for (const [x, r, tint] of [
    [6.4, 0.035, ink],
    [6.52, 0.045, ink],
    [6.62, 0.024, steelBlue],
  ])
    high.add(coat, tube(r, 18.6, 10), x, 5.535 + r, 9.6, { at: [quarter, 0, 0], tint })
  high.add(coat, tube(0.045, 18.8, 12), 2.1, 5.8, 9.6, { at: [quarter, 0, 0], tint: 0xa5322a })
  for (let i = 0; i < 6; i++) high.add(zinc, tube(0.014, 0.1, 8), 2.1, 5.71, 2 + i * 3.1)
  for (const z of [1.2, 7.3, 13.4])
    for (const [x, y] of [
      [-6.6, 5.5],
      [-6, 5.5],
      [6.28, 5.55],
      [6.72, 5.55],
    ])
      high.add(iron, tube(0.006, 5.94 - y, 6), x, (5.94 + y) / 2, z)
}

/** Receiving inspection bench on the left wall, with its lamp head returned as a fixture. */
function inspection({ lib, k, sheet: art, clean }: Site) {
  const { coat, zinc, iron, rubber } = lib,
    x = -7.62,
    z = 9.4
  for (const sx of [-0.33, 0.33])
    for (const sz of [-1.12, 1.12]) {
      k.box(coat, x + sx, 0.44, z + sz, 0.06, 0.86, 0.06, slate)
      k.add(rubber, tube(0.035, 0.02, 12), x + sx, 0.014, z + sz)
    }
  k.box(clean, x, 0.89, z, 0.8, 0.045, 2.44, undefined, { r: 0.008 })
  k.box(zinc, x + 0.402, 0.885, z, 0.012, 0.055, 2.44, undefined, { r: 0.002 })
  k.box(zinc, x, 0.28, z, 0.7, 0.024, 2.24, undefined, { r: 0.004 })
  k.box(coat, x + 0.04, 0.73, z + 0.76, 0.64, 0.24, 0.6, 0xaab3b7, { r: 0.008 })
  for (const y of [0.675, 0.79]) k.box(iron, x + 0.366, y, z + 0.76, 0.014, 0.014, 0.3)
  // Perforated back panel with hand tools hung in order.
  k.box(coat, x - 0.37, 1.45, z, 0.024, 0.72, 2.4, 0xaab3b7, { r: 0.004 })
  for (let i = 0; i < 6; i++) k.box(i % 2 ? iron : coat, x - 0.34, 1.52, z + 0.35 + i * 0.13, 0.03, 0.26, 0.03, steelBlue)
  // Calibration mat lies along the bench and reads from the operator side.
  k.add(art, graphic('mat', 1.0), x + 0.06, 0.9145, z - 0.15, { at: [-quarter, 0, quarter] })
  // Platform scale with a small readout.
  k.box(zinc, x + 0.02, 0.945, z + 0.86, 0.42, 0.05, 0.42, undefined, { r: 0.008 })
  k.box(coat, x - 0.27, 1.05, z + 0.86, 0.04, 0.14, 0.2, ink, { r: 0.008 })
  // Clipboard with the receiving form.
  k.box(coat, x + 0.14, 0.918, z - 0.94, 0.33, 0.008, 0.24, 0x6a4a30, { r: 0.002 })
  k.add(art, graphic('form', 0.2), x + 0.13, 0.9228, z - 0.94, { at: [-quarter, 0, quarter] })
  k.box(zinc, x - 0.005, 0.928, z - 0.94, 0.03, 0.014, 0.09, undefined, { r: 0.003 })
  // Articulated task lamp: base, two arms and a slim head above the mat.
  k.add(iron, tube(0.07, 0.025, 20), x - 0.26, 0.925, z - 0.6)
  k.add(zinc, tube(0.012, 0.52, 10), x - 0.26, 1.19, z - 0.6)
  k.add(zinc, tube(0.01, 0.46, 10), x - 0.06, 1.545, z - 0.49, { at: [0.95, 0, -0.95] })
  k.box(coat, x + 0.08, 1.655, z - 0.15, 0.16, 0.035, 0.62, ink, { r: 0.012 })
  // Extinguisher on the next column.
  k.add(coat, tube(0.075, 0.5, 20), -7.78, 0.62, 6.86, { tint: 0xa5322a })
  k.add(iron, tube(0.03, 0.09, 12), -7.78, 0.91, 6.86)
}

/** Glass and aluminium airlock in the rear right corner. The route ends at its locked door. */
function airlock({ lib, k, sheet: art, alu, clean, glass }: Site) {
  const { coat, iron, zinc } = lib,
    x0 = 3.4,
    x1 = 8.1,
    z0 = 16.12,
    z1 = 19.42,
    H = 2.7,
    door = 6.35,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2
  for (const x of [x0, 4.575, 5.75, 6.95, x1]) k.box(alu, x, H / 2, z0, 0.07, H, 0.09)
  for (const z of [17.77, z1]) k.box(alu, x0, H / 2, z, 0.09, H, 0.07)
  for (const y of [0.05, 2.66]) {
    k.box(alu, cx, y, z0, x1 - x0, 0.08, 0.08)
    k.box(alu, x0, y, cz, 0.08, 0.08, z1 - z0)
  }
  // Panes, each with a low visibility band at eye level.
  const pane = (a: number, b: number, z = z0) => {
    k.box(glass, (a + b) / 2, 1.355, z, b - a - 0.07, 2.53, 0.012, undefined, { r: 0 })
    k.box(clean, (a + b) / 2, 1.42, z - 0.008, b - a - 0.07, 0.045, 0.002, undefined, { r: 0 })
  }
  pane(x0, 4.575)
  pane(4.575, 5.75)
  pane(7.3, x1)
  for (const [a, b] of [
    [z0, 17.77],
    [17.77, z1],
  ])
    k.box(glass, x0, 1.355, (a + b) / 2, 0.012, 2.53, b - a - 0.07, undefined, { r: 0 })
  // Paired sliding leaves on an operator rail.
  for (const s of [-1, 1]) {
    const c = door + s * 0.29
    pane(c - 0.315, c + 0.315, z0 - 0.055)
    for (const e of [-0.265, 0.265]) k.box(alu, c + e, 1.33, z0 - 0.055, 0.045, 2.52, 0.03)
    for (const y of [0.1, 2.57]) k.box(alu, c, y, z0 - 0.055, 0.575, 0.06, 0.03)
    k.box(iron, door + s * 0.075, 1.08, z0 - 0.085, 0.022, 0.42, 0.022)
  }
  k.box(alu, door, 2.68, z0 - 0.07, 1.34, 0.14, 0.12)
  k.box(coat, cx, 3.06, z0 - 0.01, x1 - x0 + 0.1, 0.72, 0.1, slate, { r: 0.01 })
  k.box(clean, cx, 2.76, cz, x1 - x0, 0.1, z1 - z0, undefined, { r: 0 })
  k.box(coat, door, 3.06, z0 - 0.075, 1.56, 0.67, 0.028, ink, { r: 0.006 })
  k.add(art, graphic('authorized', 1.5), door, 3.06, z0 - 0.0915, { at: [0, Math.PI, 0] })
  // Reader post beside the door.
  k.box(clean, 7.13, 1.355, z0, 0.3, 2.53, 0.05, undefined, { r: 0.004 })
  k.box(coat, 7.13, 1.22, z0 - 0.04, 0.17, 0.215, 0.03, ink, { r: 0.006 })
  k.add(art, graphic('reader', 0.15), 7.13, 1.22, z0 - 0.0575, { at: [0, Math.PI, 0] })
  k.box(coat, 7.13, 1.62, z0 - 0.04, 0.12, 0.26, 0.03, ink, { r: 0.006 })

  // Buffer room: pale floor, tack mat, inner bulkhead and the air shower grilles.
  const inner = 18.1
  k.box(clean, cx, 0.01, cz, x1 - x0 - 0.1, 0.01, z1 - z0 - 0.1, undefined, { r: 0 })
  k.box(coat, door, 0.018, 16.85, 1.1, 0.008, 0.8, 0x5d93a8, { r: 0 })
  k.box(clean, cx, 1.35, inner, x1 - x0 - 0.1, H, 0.08, undefined, { r: 0 })
  k.box(alu, door, 1.06, inner - 0.05, 1.04, 2.12, 0.04, undefined, { r: 0.006 })
  k.box(clean, door, 1.05, inner - 0.075, 0.94, 2.02, 0.02, undefined, { r: 0.004 })
  k.box(lib.glass, door, 1.5, inner - 0.088, 0.34, 0.62, 0.01, undefined, { r: 0.004 })
  k.box(zinc, door - 0.38, 1.04, inner - 0.11, 0.03, 0.3, 0.03)
  for (const x of [4.95, 7.52]) {
    k.box(alu, x, 1.35, inner - 0.05, 0.78, 1.86, 0.03, undefined, { r: 0.006 })
    for (let row = 0; row < 5; row++)
      for (const dx of [-0.23, 0, 0.23]) {
        k.add(zinc, tube(0.062, 0.03, 18), x + dx, 0.72 + row * 0.27, inner - 0.075, { at: [quarter, 0, 0] })
        k.add(iron, tube(0.036, 0.012, 14), x + dx, 0.72 + row * 0.27, inner - 0.09, { at: [quarter, 0, 0] })
      }
    for (let i = 0; i < 6; i++) k.box(iron, x, 2.08 + i * 0.026, inner - 0.068, 0.62, 0.012, 0.012, undefined, { r: 0 })
  }
}

/** Rear storage, switchgear and bollards: ordered plant that the player sees but cannot reach. */
function plant({ root, lib, k }: Site) {
  const { coat, iron, zinc, timber } = lib
  rail(k, coat, iron, 'z', 7.1, 1.7, 15.7)
  rail(k, coat, iron, 'x', 16.14, -7.7, 2.7)
  const posts = [-7, -4, -1, 2]
  for (const x of posts)
    for (const z of [18.1, 19.1]) {
      k.box(coat, x, 2.1, z, 0.09, 4.2, 0.07, steelBlue, { r: 0.006 })
      k.box(iron, x, 0.011, z, 0.16, 0.014, 0.14, undefined, { r: 0 })
    }
  for (const y of [1.55, 3.05]) {
    for (const z of [18.1, 19.1]) k.box(coat, -2.5, y, z, 9, 0.12, 0.05, amber, { r: 0.006 })
    k.box(zinc, -2.5, y + 0.07, 18.6, 8.9, 0.02, 1, undefined, { r: 0 })
  }
  for (const x of [-5.5, -2.5, 0.5]) {
    for (let n = 0; n < 5; n++) k.box(timber, x, 0.13, 18.18 + n * 0.21, 1.2, 0.024, 0.14, undefined, { long: true })
    for (const dx of [-0.52, 0, 0.52]) k.box(timber, x + dx, 0.07, 18.6, 0.1, 0.1, 1, undefined, { long: true })
  }
  // Lidded returnable totes. Gaps in the grid keep the store in use rather than staged.
  const tote = new Kit()
    .box(coat, 0, 0.15, 0, 0.56, 0.3, 0.76, undefined, { r: 0.02 })
    .box(coat, 0, 0.315, 0, 0.6, 0.035, 0.8, 0xe3e6e6, { r: 0.008 })
    .box(coat, 0, 0.17, -0.383, 0.22, 0.1, 0.006, 0xf3f4f0, { r: 0 })
  const r = random(211),
    tints = [0x8797a0, 0x8797a0, 0x5f7c8a, 0xb4bcc0],
    places: { p: V3; tint: number }[] = []
  for (const [y, tiers] of [
    [0.143, 3],
    [1.631, 3],
    [3.131, 2],
  ])
    for (const b of [-5.5, -2.5, 0.5])
      for (const dx of y < 1 ? [-0.31, 0.31] : [-0.98, -0.33, 0.33, 0.98])
        for (let n = 0, top = Math.floor(r() * (tiers + 1)); n < top; n++)
          places.push({ p: [b + dx, y + n * 0.335, 18.58], tint: tints[Math.floor(r() * tints.length)] })
  tote.repeat(root, places)

  // Distribution boards and the truck charger on the right wall.
  for (const z of [11.55, 12.5]) {
    k.box(coat, 7.94, 1.06, z, 0.46, 2.0, 0.9, 0xc2c9cb, { r: 0.012 })
    k.box(iron, 7.94, 0.05, z, 0.42, 0.08, 0.86)
    k.box(iron, 7.7, 1.1, z + 0.34, 0.03, 0.2, 0.035)
    for (let i = 0; i < 5; i++) k.box(iron, 7.706, 1.72 + i * 0.05, z, 0.01, 0.016, 0.5, undefined, { r: 0 })
  }
  k.box(coat, 8.05, 1.35, 8.7, 0.28, 0.72, 0.5, 0xc2c9cb, { r: 0.02 })
  k.box(coat, 7.906, 1.5, 8.7, 0.008, 0.16, 0.3, ink, { r: 0 })
  k.add(lib.rubber, new T.TorusGeometry(0.2, 0.018, 8, 32), 7.96, 0.8, 8.7, { at: [0, quarter, 0] })

  const bollard = new Kit()
    .box(iron, 0, 0.014, 0, 0.36, 0.022, 0.36)
    .add(coat, tube(0.095, 1.02, 22), 0, 0.52, 0, { tint: yellow })
    .add(coat, new T.SphereGeometry(0.095, 22, 8, 0, Math.PI * 2, 0, quarter), 0, 1.03, 0, { tint: yellow })
  for (const [y, h] of [
    [0.34, 0.13],
    [0.64, 0.13],
    [0.92, 0.1],
  ])
    bollard.add(coat, tube(0.0965, h, 22), 0, y, 0, { tint: ink })
  for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.14]) bollard.add(zinc, tube(0.015, 0.03, 6), x, 0.038, z)
  // The four inner posts match existing collision. The rest stand outside walkable space.
  bollard.repeat(
    root,
    (
      [
        [-7.4, 0.65],
        [-5.2, 0.65],
        [-2.44, 0.65],
        [2.44, 0.65],
        [5.2, 0.65],
        [7.4, 0.65],
        [-7.3, 7.6],
        [-7.3, 11.2],
        [3.05, 16.45],
      ] as const
    ).map(([x, z]) => ({ p: [x, 0, z] as V3 })),
  )
}

/** Truck court and neighbouring plant buildings, seen past the trailer and through the empty bay. */
function campus({ root, lib }: Site) {
  const { coat, concrete, glass, zinc, rubber } = lib,
    k = new Kit()
  root.add(new T.Mesh(new T.SphereGeometry(95, 36, 24), lib.sky))
  k.box(concrete, 0, -1.36, 0, 120, 0.12, 120, 0x858b8f, { r: 0, tile: 6 })
  for (const x of [-7.9, -4.1, -1.9, 1.9, 7.9])
    k.box(coat, x, -1.298, -9, 0.1, 0.006, 14, x === -1.9 || x === 1.9 ? yellow : white, { r: 0 })
  // Facade wings continue the dock line with closed doors.
  for (const s of [-1, 1]) {
    k.box(coat, s * 18.5, 2.65, -0.42, 20, 7.9, 0.3, panelGrey, { r: 0, tile: 2 })
    k.box(coat, s * 18.5, 6.85, -0.42, 20, 0.4, 0.36, slate, { r: 0.01 })
    for (const x of [12, 18, 24]) {
      k.box(rubber, s * x, 1.45, -0.6, 3.5, 3.3, 0.1, undefined, { r: 0.02, tile: 0.35 })
      k.box(coat, s * x, 1.35, -0.66, 2.8, 2.9, 0.04, 0xdfe3e4, { r: 0 })
    }
  }
  // Plain volumes with glazing ribbons and rooftop plant. All stay clear of the truck and carrier lanes.
  for (const [x, z, w, h, d] of [
    [-31, -46, 18, 9, 11],
    [-10, -47, 21, 12, 12],
    [12, -46, 19, 8.5, 11],
    [32, -47, 18, 11, 12],
    [-27, -27, 13, 7.5, 16],
    [27, -27, 13, 7.5, 16],
  ]) {
    const y = -1.3 + h / 2,
      face = z + d / 2,
      side = x - Math.sign(x) * (w / 2)
    k.box(coat, x, y, z, w, h, d, 0xd2d8da, { r: 0, tile: 5 })
    k.box(coat, x, h - 1.15, z, w + 0.3, 0.5, d + 0.3, slate, { r: 0 })
    for (let level = 2.1; level < h - 2.6; level += 3.1) {
      k.box(glass, x, level, face + 0.02, w - 1.6, 1.15, 0.06, undefined, { r: 0 })
      k.box(glass, side - Math.sign(x) * 0.02, level, z, 0.06, 1.15, d - 1.6, undefined, { r: 0 })
    }
    for (const t of [-0.28, 0.02, 0.3]) k.box(zinc, x + t * w, h - 0.3, z, 2.2, 1.3, 2.6, undefined, { r: 0, tile: 3 })
  }
  for (const m of k.into(root)) m.castShadow = false
}

/** High bays, bench lamp, airlock strip and access lenses, split so each group dims on its own. */
function fixtures(root: T.Group, lib: Library) {
  const emit = (color: number, intensity: number, group: string, build: (k: Kit, m: T.Material) => void) => {
    const m = finish({ color: 0x9aa3a6, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }),
      k = new Kit()
    build(k, m)
    const mesh = k.into(root)[0] as FixtureMesh
    mesh.castShadow = mesh.receiveShadow = false
    mesh.name = 'factory-' + group
    mesh.userData.lightGroup = group
    return mesh
  }
  // Same plan positions as the bayLights group in the bake.
  const bays = [0.2, 0.5, 0.8].flatMap((t) => [-4.1, 4.1].map((x): V3 => [x, 5.42, HALL.rear * t]))
  const body = new Kit().box(lib.coat, 0, 0.05, 0, 0.34, 0.06, 2.3, 0xdde1e2, { r: 0.012 })
  for (let i = 0; i < 15; i++) body.box(lib.zinc, 0, 0.1, -1.05 + i * 0.15, 0.28, 0.05, 0.012, undefined, { r: 0 })
  for (const z of [-0.9, 0.9]) body.add(lib.iron, tube(0.006, 0.96, 5), 0, 0.56, z)
  for (const m of body.repeat(
    root,
    bays.map((p) => ({ p })),
  ))
    m.castShadow = false
  const emissiveFixtures = [
    emit(0xf1f6ff, 2.6, 'bayLights', (k, m) => {
      for (const [x, y, z] of bays) for (const s of [-0.08, 0.08]) k.box(m, x + s, y + 0.012, z, 0.11, 0.018, 2.2)
    }),
    emit(0xfff0d8, 2.4, 'inspectionLights', (k, m) => k.box(m, -7.54, 1.634, 9.25, 0.12, 0.01, 0.56, undefined, { r: 0 })),
    emit(0xdffaf4, 1.9, 'bufferLights', (k, m) => k.box(m, 5.75, 2.69, 17.1, 3.6, 0.025, 0.2)),
  ]
  const lens = (color: number, y: number, name: string) =>
    emit(color, 2.2, name, (k, m) => k.add(m, tube(0.036, 0.016, 20), 7.13, y, 16.06, { at: [quarter, 0, 0] }))
  const statusLights = [lens(0x2fd07a, 1.56, 'accessGranted'), lens(0xffa21f, 1.68, 'accessControlled')]
  return { emissiveFixtures, statusLights }
}

export function factoryCampus(scene: T.Scene, lib: Library): FactoryCampusHandle {
  const root = new T.Group()
  root.name = 'factory-campus'
  scene.add(root)
  const site: Site = {
    root,
    lib,
    k: new Kit(),
    high: new Kit(),
    sheet: finish({
      map: graphics(),
      roughness: 0.58,
      alphaTest: 0.4,
      alphaToCoverage: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    alu: finish({ color: 0xc4cacd, metalness: 0.8, roughness: 0.36 }),
    clean: finish({ color: 0xe4e9e9, roughness: 0.42 }),
    glass: finish({ color: 0xbfdadd, roughness: 0.06, transparent: true, opacity: 0.17, depthWrite: false }),
  }
  const skins = envelope(root)
  building(site)
  bay(site)
  markings(site)
  signage(site)
  services(site)
  inspection(site)
  airlock(site)
  plant(site)
  campus(site)
  for (const m of site.k.into(root)) if (m.material === site.glass) m.castShadow = false
  for (const m of site.high.into(root)) m.castShadow = false
  const lights = fixtures(root, lib)
  // Glazed strips sit over the sunlit side, where the roof casts no shadow.
  const day = new T.MeshBasicMaterial({ color: new T.Color().setRGB(1.02, 1.12, 1.2) })
  const rooflights = new Kit()
    .box(day, 0.3, 6.485, 9.6, 1.1, 0.02, 18, undefined, { r: 0 })
    .box(day, 5.2, 6.485, 9.6, 1.1, 0.02, 18, undefined, { r: 0 })
    .into(root)[0] as FactoryCampusHandle['rooflights']
  rooflights.receiveShadow = false
  rooflights.name = 'factory-rooflights'
  return { root, ...skins, ...lights, rooflights }
}
