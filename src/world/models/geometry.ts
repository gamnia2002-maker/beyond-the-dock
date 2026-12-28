import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { decal } from '../materials/procedural-materials'
type V3 = [number, number, number]
/** Texture lookup for a point on a face: dominant normal axis, side of that axis, local position. */
export type FaceUV = (axis: number, side: number, p: number[]) => [number, number]
export interface SlabOptions {
  /** Edge chamfer in metres. */
  r?: number
  /** Metres covered by one texture tile. */
  tile?: number
  /** Align the grain with the longest edge. */
  long?: boolean
  /** Texture offset, used to vary repeated parts. */
  shift?: number
  uv?: FaceUV
}
function build(pos: number[], nor: number[], uv: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return g
}
/** Box with real chamfered edges and texture coordinates measured in metres. */
export function slab(w: number, h: number, d: number, o: SlabOptions = {}) {
  const H = [w / 2, h / 2, d / 2],
    r = Math.min(o.r ?? 0.005, w * 0.3, h * 0.3, d * 0.3),
    tile = o.tile ?? 1,
    shift = o.shift ?? 0,
    L = H.indexOf(Math.max(...H)),
    pos: number[] = [],
    nor: number[] = [],
    uvs: number[] = []
  const metres: FaceUV = (axis, _side, p) => {
    let u = axis === 0 ? 2 : 0,
      v = axis === 1 ? 2 : 1
    if (o.long && axis !== L) {
      u = L
      v = 3 - axis - L
    }
    return [p[u] / tile + shift, p[v] / tile + shift * 1.7]
  }
  const uv = o.uv ?? metres
  const at = (s: number[], a: number) => s.map((v, i) => v * (i === a ? H[i] : H[i] - r))
  const tri = (a: number[], b: number[], c: number[], n: number[]) => {
    const e = b.map((v, i) => v - a[i]),
      f = c.map((v, i) => v - a[i])
    const face =
      (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]
    const m = n.map(Math.abs),
      axis = m.indexOf(Math.max(...m))
    for (const p of face < 0 ? [a, c, b] : [a, b, c]) {
      pos.push(p[0], p[1], p[2])
      nor.push(n[0], n[1], n[2])
      uvs.push(...uv(axis, Math.sign(n[axis]), p))
    }
  }
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    tri(a, b, c, n)
    tri(a, c, d, n)
  }
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3,
      c = (a + 2) % 3
    for (const side of [-1, 1]) {
      const corner = (sb: number, sc: number) => {
        const s = [0, 0, 0]
        s[a] = side
        s[b] = sb
        s[c] = sc
        return at(s, a)
      }
      const n = [0, 0, 0]
      n[a] = side
      quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), n)
    }
    if (r <= 0) continue
    // Chamfers between faces a and b, running along c.
    for (const sa of [-1, 1])
      for (const sb of [-1, 1]) {
        const edge = (sc: number, axis: number) => {
          const s = [0, 0, 0]
          s[a] = sa
          s[b] = sb
          s[c] = sc
          return at(s, axis)
        }
        const n = [0, 0, 0]
        n[a] = sa * Math.SQRT1_2
        n[b] = sb * Math.SQRT1_2
        quad(edge(-1, a), edge(1, a), edge(1, b), edge(-1, b), n)
      }
  }
  if (r > 0)
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) {
          const s = [x, y, z],
            k = 1 / Math.sqrt(3)
          tri(at(s, 0), at(s, 1), at(s, 2), [x * k, y * k, z * k])
        }
  return build(pos, nor, uvs)
}
/** Trapezoid corrugation sampled only at its folds. Phase follows absolute distance, so cuts line up. */
export function wave(from: number, to: number, pitch: number, depth: number): [number, number][] {
  const height = (t: number) => {
    const p = (((t / pitch) % 1) + 1) % 1
    if (p < 0.28) return depth / 2
    if (p < 0.5) return depth / 2 - (depth * (p - 0.28)) / 0.22
    if (p < 0.78) return -depth / 2
    return -depth / 2 + (depth * (p - 0.78)) / 0.22
  }
  const folds = [from]
  for (let k = Math.floor(from / pitch); k * pitch < to; k++)
    for (const q of [0, 0.28, 0.5, 0.78]) {
      const t = (k + q) * pitch
      if (t > from + 1e-5 && t < to - 1e-5) folds.push(t)
    }
  folds.push(to)
  return folds.map((t) => [t, height(t)])
}
/** Sweep a corrugated profile between two edges with flat shaded folds facing `out`. */
export function sheet(
  profile: [number, number][],
  lo: number,
  hi: number,
  place: (t: number, offset: number, u: number) => V3,
  out: V3,
  uv: (t: number, u: number) => [number, number],
) {
  const pos: number[] = [],
    nor: number[] = [],
    uvs: number[] = [],
    facing = new T.Vector3(...out)
  for (let i = 0; i + 1 < profile.length; i++) {
    const [t0, o0] = profile[i],
      [t1, o1] = profile[i + 1]
    const pts: [V3, [number, number]][] = [
      [place(t0, o0, lo), uv(t0, lo)],
      [place(t1, o1, lo), uv(t1, lo)],
      [place(t1, o1, hi), uv(t1, hi)],
      [place(t0, o0, hi), uv(t0, hi)],
    ]
    const a = new T.Vector3(...pts[0][0]),
      n = new T.Vector3(...pts[1][0]).sub(a).cross(new T.Vector3(...pts[3][0]).sub(a)).normalize()
    const flip = n.dot(facing) < 0
    if (flip) n.negate()
    for (const k of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      pos.push(...pts[k][0])
      nor.push(n.x, n.y, n.z)
      uvs.push(...pts[k][1])
    }
  }
  return build(pos, nor, uvs)
}
export const tube = (r: number, h: number, segments = 14, top = r) =>
  new T.CylinderGeometry(top, r, h, segments)
/** Position inside a named decal, with x and y from 0 to 1. */
export function printed(key: string, x: number, y: number): [number, number] {
  const [u0, v0, u1, v1] = decal(key)
  return [u0 + (u1 - u0) * x, v0 + (v1 - v0) * y]
}
export function plate(key: string, w: number, h: number) {
  const g = new T.PlaneGeometry(w, h),
    uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...printed(key, uv.getX(i), uv.getY(i)))
  return g
}
/** Ribbed tyre around the local X axis. */
export function tyre(r: number, w: number, lugs = 26) {
  const list: T.BufferGeometry[] = []
  const wall = new T.LatheGeometry(
    [
      [0.56, -0.42],
      [0.7, -0.5],
      [0.92, -0.48],
      [0.965, -0.4],
      [0.965, 0.4],
      [0.92, 0.48],
      [0.7, 0.5],
      [0.56, 0.42],
    ].map(([a, b]) => new T.Vector2(a * r, b * w)),
    36,
  )
  list.push(wall.toNonIndexed())
  for (let i = 0; i < lugs; i++)
    for (const s of [-1, 1]) {
      const a = ((i + (s > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2
      const lug = slab(r * 0.05, w * 0.44, r * 0.13, { r: 0 })
      lug.rotateX(s * 0.42)
      lug.translate(r * 0.973, s * w * 0.24, 0)
      lug.rotateY(a)
      list.push(lug)
    }
  return mergeGeometries(list).rotateZ(Math.PI / 2)
}
export interface Placement {
  /** Euler rotation. */
  at?: V3
  tint?: number
  /** Final deformation in assembly space. */
  warp?: (v: T.Vector3) => void
}
/** Collects parts by material and emits one mesh per material, so detail stays cheap to draw. */
export class Kit {
  private parts = new Map<T.Material, T.BufferGeometry[]>()
  add(m: T.Material, geometry: T.BufferGeometry, x: number, y: number, z: number, o: Placement = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
    g.applyMatrix4(
      new T.Matrix4().makeRotationFromEuler(new T.Euler(...(o.at ?? [0, 0, 0]))).setPosition(x, y, z),
    )
    const p = g.attributes.position,
      tint = new T.Color(o.tint ?? 0xffffff),
      colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) colors.set([tint.r, tint.g, tint.b], i * 3)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (o.warp) {
      const v = new T.Vector3()
      for (let i = 0; i < p.count; i++) {
        o.warp(v.fromBufferAttribute(p, i))
        p.setXYZ(i, v.x, v.y, v.z)
      }
    }
    if (!this.parts.has(m)) this.parts.set(m, [])
    this.parts.get(m)!.push(g)
    return this
  }
  box(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint?: number,
    o: SlabOptions & Placement = {},
  ) {
    return this.add(m, slab(w, h, d, o), x, y, z, { tint, at: o.at, warp: o.warp })
  }
  /** One merged geometry per material, ready for instancing. */
  geometries() {
    return [...this.parts].map(([m, list]) => {
      const g = mergeGeometries(list)
      list.forEach((p) => p.dispose())
      return [m, g] as const
    })
  }
  into(parent: T.Object3D) {
    return this.geometries().map(([m, g]) => {
      const mesh = new T.Mesh(g, m)
      mesh.castShadow = !(m instanceof T.MeshBasicMaterial) && !m.alphaTest
      mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    })
  }
  /** Repeat the whole assembly with one instanced draw per material. */
  repeat(parent: T.Object3D, places: { p: V3; turn?: number; tint?: number }[]) {
    return this.geometries().map(([m, g]) => {
      const mesh = new T.InstancedMesh(g, m, places.length),
        pose = new T.Matrix4()
      places.forEach(({ p, turn, tint }, i) => {
        mesh.setMatrixAt(i, pose.makeRotationY(turn ?? 0).setPosition(...p))
        if (tint !== undefined) mesh.setColorAt(i, new T.Color(tint))
      })
      mesh.castShadow = !(m instanceof T.MeshBasicMaterial) && !m.alphaTest
      mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    })
  }
}
