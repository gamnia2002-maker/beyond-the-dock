import * as T from 'three'
import type { XYZ } from '../contracts/types'
import type { Incident } from '../core/incidentGenerator'
import type { Library } from './materials/procedural-materials'
import { Kit, sheet, slab, tube, wave } from './models/geometry'
import type { dock } from './models/dock-world'
import { leak, shaft } from './effects/g02-effects'

type Warp = (v: T.Vector3) => void
const yellow = 0xf0ab12,
  red = 0xb3261c,
  board = 0xc7a878
const { clamp, smoothstep } = T.MathUtils

function noise(seed: number) {
  let n = seed * 7919 + 17
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
/** Presentation only. Translucent and lighting parts never intercept evidence rays. */
function quiet<O extends T.Object3D>(parent: T.Object3D, o: O, order = 0) {
  o.raycast = () => {}
  o.renderOrder = order
  parent.add(o)
  return o
}
/** Deform a finished part, then relight it from the deformed surface. */
function bend(g: T.BufferGeometry, warp?: Warp) {
  const p = g.attributes.position,
    v = new T.Vector3()
  if (warp)
    for (let i = 0; i < p.count; i++) {
      warp(v.fromBufferAttribute(p, i))
      p.setXYZ(i, v.x, v.y, v.z)
    }
  g.computeVertexNormals()
  return g
}
function mesh(pos: number[], uv: number[], index?: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (index) g.setIndex(index)
  return g
}

interface LoftOptions {
  /** Keep every fold crisp. */
  flat?: boolean
  /** Join the last ring to the first one instead of capping both ends. */
  closed?: boolean
  tile?: number
  warp?: Warp
}
/** Skin a chain of matching cross sections. Winding follows the direction of travel. */
export function loft(rings: XYZ[][], { flat, closed, tile = 1, warp }: LoftOptions = {}) {
  const n = rings[0].length,
    centre = rings.map((ring) =>
      ring.reduce((sum, p) => sum.add(new T.Vector3(...p)), new T.Vector3()).divideScalar(n),
    ),
    spin = new T.Vector3(),
    pos: number[] = [],
    uv: number[] = [],
    index: number[] = []
  rings[0].forEach((p, i) => {
    const next = new T.Vector3(...rings[0][(i + 1) % n]).sub(centre[0])
    spin.add(new T.Vector3(...p).sub(centre[0]).cross(next))
  })
  const flip = spin.dot(centre[1].clone().sub(centre[0])) < 0
  const face = (a: number, b: number, c: number) => index.push(a, flip ? c : b, flip ? b : c)
  const loop = closed ? [...rings, rings[0]] : rings
  let v = 0
  loop.forEach((ring, j) => {
    if (j) v += centre[j % rings.length].distanceTo(centre[j - 1])
    let u = 0
    for (let i = 0; i <= n; i++) {
      const p = ring[i % n]
      if (i) u += Math.hypot(...p.map((q, k) => q - ring[i - 1][k]))
      pos.push(...p)
      uv.push(u / tile, v / tile)
      if (i && j) {
        const d = j * (n + 1) + i,
          b = d - n - 1
        face(b - 1, b, d - 1)
        face(b, d, d - 1)
      }
    }
  })
  if (!closed)
    for (const last of [false, true]) {
      const j = last ? rings.length - 1 : 0,
        base = pos.length / 3
      for (const p of [centre[j].toArray(), ...rings[j]]) {
        pos.push(...p)
        uv.push((p[0] + p[2]) / tile, p[1] / tile)
      }
      for (let i = 0; i < n; i++) {
        const a = base + 1 + i,
          b = base + 1 + ((i + 1) % n)
        if (last) face(base, a, b)
        else face(base, b, a)
      }
    }
  const g = mesh(pos, uv, index)
  return bend(flat ? g.toNonIndexed() : g, warp)
}
interface RibbonOptions extends LoftOptions {
  width: number | ((t: number) => number)
  thick: number
  twist?: (t: number) => number
}
/** Flat band along a path. `across` is the untwisted width direction. */
function ribbon(path: XYZ[], across: XYZ, { width, thick, twist, ...o }: RibbonOptions) {
  const pts = path.map((p) => new T.Vector3(...p)),
    last = pts.length - 1
  return loft(
    pts.map((p, i) => {
      const t = i / last,
        along = pts[Math.min(i + 1, last)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(),
        w = new T.Vector3(...across),
        half = (typeof width === 'number' ? width : width(t)) / 2
      w.addScaledVector(along, -w.dot(along)).normalize()
      if (twist) w.applyAxisAngle(along, twist(t))
      const up = along.clone().cross(w)
      return [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([a, b]): XYZ => {
        const q = p
          .clone()
          .addScaledVector(w, a * half)
          .addScaledVector(up, (b * thick) / 2)
        return [q.x, q.y, q.z]
      })
    }),
    { flat: true, ...o },
  )
}

/** Position on a holed skin: radius, angle, depth toward the strike and which face of the sheet. */
type Skin = (r: number, a: number, depth: number, face: 1 | -1) => XYZ
/**
 * Metal failed by corrosion and impact. A closed section swept around the opening gives the sheet
 * true thickness, uneven teeth follow the tear and a few petals fold through toward the cargo.
 */
function rupture(kit: Kit, lib: Library, seed: number, inner: number, outer: number, curl: number, at: Skin) {
  const r = noise(seed),
    n = 46,
    mid = (inner + outer) * 0.47
  kit.add(
    lib.rust,
    loft(
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2,
          tip = inner * (0.7 + 0.5 * r() + 0.1 * Math.sin(a * 3 + seed)),
          drop = curl * (0.2 + 0.7 * r()),
          rough = outer * (0.93 + 0.12 * r())
        return [
          at(rough, a, 0, 1),
          at(mid, a, 0.004 + 0.004 * r(), 1),
          at(tip, a, drop, 1),
          at(tip + 0.004, a, drop - 0.004, -1),
          at(mid, a, 0, -1),
          at(rough * 0.94, a, 0, -1),
        ]
      }),
      { flat: true, closed: true, tile: 0.3 },
    ),
    0,
    0,
    0,
  )
  for (let k = 0; k < 9; k++) {
    const a = ((k + r() * 0.7) / 9) * Math.PI * 2,
      reach = inner * (0.45 + 0.4 * r()),
      fall = curl * (0.8 + 0.8 * r()),
      wide = inner * (0.5 + 0.35 * r()),
      [ax, ay, az] = at(mid, a - 0.05, 0, 1),
      [bx, by, bz] = at(mid, a + 0.05, 0, 1)
    const path = Array.from({ length: 6 }, (_, i) => {
      const t = i / 5
      // The tip rolls back under the sheet once it has bent through.
      return at(mid - reach * Math.sin(t * 2.1), a + 0.1 * t * (r() - 0.5), 0.004 + fall * t * (1 - 0.25 * t), 1)
    })
    kit.add(
      k % 3 ? lib.rust : lib.iron,
      ribbon(path, [bx - ax, by - ay, bz - az], { width: (t) => wide * (1 - t) + 0.002, thick: 0.0026, tile: 0.2 }),
      0,
      0,
      0,
      { tint: k % 3 ? [0xffffff, 0xd9b9a0][k % 2] : 0xa39a92 },
    )
  }
}

/** Dust drifting inside a light shaft. Local Y runs from the floor to the opening. */
function motes(length: number, top: number, bottom: number) {
  const n = 130,
    r = noise(61),
    pos = new Float32Array(n * 3),
    seed = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const v = r(),
      a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * (bottom + (top - bottom) * v)
    pos.set([Math.cos(a) * d, (v - 0.5) * length, Math.sin(a) * d], i * 3)
    seed[i] = r()
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('aSeed', new T.BufferAttribute(seed, 1))
  const mat = new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      varying float vMote;
      void main() {
        float t = uTime * ( 0.08 + aSeed * 0.15 ) + aSeed * 40.0;
        vec3 p = position + vec3( sin( t ), sin( t * 0.7 + 2.0 ) * 1.5, cos( t * 0.9 ) ) * 0.02;
        vec4 eye = modelViewMatrix * vec4( p, 1.0 );
        vMote = 0.3 + 0.7 * abs( sin( t * 2.1 ) );
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp( ( 3.5 + aSeed * 6.5 ) / max( -eye.z, 0.3 ), 1.0, 8.0 );
      }`,
    fragmentShader: `
      varying float vMote;
      void main() {
        float d = length( gl_PointCoord - 0.5 );
        gl_FragColor = vec4( 1.0, 0.92, 0.76, ( 1.0 - smoothstep( 0.1, 0.5, d ) ) * vMote * 0.5 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  return { points: new T.Points(g, mat), mat, n }
}

/** Side wall corrugation at a distance from the doors, matching the shell panels. */
function rib(t: number) {
  const p = (((t / 0.278) % 1) + 1) % 1
  if (p < 0.28) return 0.017
  if (p < 0.5) return 0.017 * (1 - (p - 0.28) / 0.11)
  if (p < 0.78) return -0.017
  return 0.017 * ((p - 0.78) / 0.11 - 1)
}
const wound: XYZ = [1.18, 1.775, -8.935]
function sideWall(lib: Library) {
  const g = new T.Group(),
    kit = new Kit(),
    [x0, y0, z0] = wound
  g.position.set(...wound)
  rupture(kit, lib, 5, 0.056, 0.138, 0.052, (r, a, depth, face) => {
    const z = r * Math.sin(a),
      skin = rib(-(z0 + z)) + (face > 0 ? 1.185 : 1.204)
    return [skin - x0 - depth, r * Math.cos(a), z]
  })
  // The rust section stays first: it is the evidence target.
  kit.into(g)
  // Rust weeps down both faces of the panel, following the corrugation.
  for (const face of [-1, 1]) {
    const from = 8.795,
      to = 9.075,
      low = 0.78,
      high = 1.71
    quiet(
      g,
      new T.Mesh(
        sheet(
          wave(from, to, 0.278, 0.034),
          low,
          high,
          (t, o, y) => [(face < 0 ? 1.1885 : 1.1985) + o - x0, y - y0, -t - z0],
          [face, 0, 0],
          (t, y) => [(t - from) / (to - from), (y - low) / (high - low)],
        ),
        lib.bleed,
      ),
      1,
    )
  }
  // Daylight enters high and lands on the boards between the rear rows.
  const end = new T.Vector3(-1.68, -1.763, 0),
    length = end.length(),
    lean = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), end.clone().negate().normalize()),
    centre = end.clone().multiplyScalar(0.5)
  const cone = (top: number, bottom: number, power: number) => {
    const c = quiet(
      g,
      new T.Mesh(new T.CylinderGeometry(top, bottom, length, 36, 1, true), shaft(0xffeac1, power)),
      5,
    )
    c.position.copy(centre)
    c.quaternion.copy(lean)
    return c
  }
  const beam = cone(0.05, 0.19, 0.22),
    core = cone(0.022, 0.09, 0.24),
    dust = motes(length, 0.05, 0.19)
  quiet(g, dust.points, 6)
  dust.points.position.copy(centre)
  dust.points.quaternion.copy(lean)
  const glow = (size: number, opacity: number) =>
    quiet(
      g,
      new T.Mesh(
        new T.CircleGeometry(size, 28),
        new T.MeshBasicMaterial({
          map: lib.maps.glow,
          color: 0xfff0cd,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
      5,
    )
  const glare = glow(0.17, 0.5)
  glare.position.x = -0.07
  glare.rotation.y = -Math.PI / 2
  const patch = glow(0.27, 0.42)
  patch.position.copy(end)
  patch.rotation.x = -Math.PI / 2
  patch.scale.set(1.35, 0.8, 1)
  const spot = new T.SpotLight(0xffebc2, 52, 4.5, 0.1, 0.55)
  spot.position.set(0, 0, 0)
  spot.target.position.copy(end)
  g.add(spot, spot.target)
  return { group: g, beam, core, dust }
}
/** Teeth and scale around the roof opening. The aperture itself stays clear for the shaft. */
function roofWound(parent: T.Object3D, lib: Library) {
  const [x, , z] = leak,
    kit = new Kit(),
    half = 0.34
  rupture(kit, lib, 8, 0.05, 0.088, 0.046, (r, a, depth, face) => [
    x + r * Math.cos(a),
    (face > 0 ? 2.724 : 2.768) - depth,
    z + r * Math.sin(a),
  ])
  kit.into(parent)
  quiet(
    parent,
    new T.Mesh(
      sheet(
        wave(-z - half, -z + half, 0.209, 0.02),
        x - half,
        x + half,
        (t, o, u) => [u, 2.7365 + o, -t],
        [0, -1, 0],
        (t, u) => [(u - x + half) / (2 * half), (t + z + half) / (2 * half)],
      ),
      lib.scab,
    ),
    1,
  )
}

/** Perished seam rubber: seven brittle lengths, each with its own shrinkage, split ends and lift. */
function weatherStrip(lib: Library) {
  const g = new T.Group(),
    kit = new Kit(),
    r = noise(19)
  for (const [k, [from, to, lift]] of [
    [-1.2, -0.8, 0.052],
    [-0.782, -0.47, 0],
    [-0.44, -0.06, 0.036],
    [-0.042, 0.27, 0],
    [0.292, 0.62, 0.05],
    [0.65, 0.92, 0],
    [0.944, 1.2, 0.03],
  ].entries()) {
    const n = Math.ceil((to - from) / 0.022)
    kit.add(
      lib.perished,
      loft(
        Array.from({ length: n + 1 }, (_, j) => {
          const t = j / n,
            y = from + (to - from) * t,
            free = Math.pow(k % 2 ? 1 - t : t, 3),
            fat = 1 + 0.16 * Math.sin(y * 37 + k) + 0.1 * Math.sin(y * 83),
            cx = 0.006 * Math.sin(y * 9 + k * 2) - lift * 0.45 * free,
            cz = 0.004 * Math.sin(y * 15 + k) + lift * free
          return Array.from({ length: 10 }, (_, i): XYZ => {
            const a = (i / 10) * Math.PI * 2,
              // Only the broken ends are ragged.
              rag = j === 0 || j === n ? 0.011 * Math.sin(i * 2.7 + k * 3) : 0
            // A pinched waist reads as a hollow bulb that has taken a set.
            const pinch = 1 - 0.3 * Math.pow(Math.max(0, Math.cos(a - 1.1)), 4)
            return [cx + Math.cos(a) * 0.0185 * fat * pinch, y + rag, cz + Math.sin(a) * 0.0125 * fat * pinch]
          })
        }),
        { tile: 0.16 },
      ),
      0,
      0,
      0,
    )
    // Split outer lip peeling off the bulb.
    const lip = Array.from({ length: 9 }, (_, i): XYZ => {
      const t = i / 8
      return [
        0.021 + 0.013 * Math.sin(t * 3 + k),
        from + 0.03 + (to - from - 0.06) * t,
        0.006 + 0.02 * Math.pow(t, 3) + lift * 0.4 * (k % 2 ? 1 - t : t),
      ]
    })
    kit.add(
      lib.perished,
      ribbon(lip, [1, 0, 0.35], {
        width: (t) => 0.02 * (0.55 + 0.45 * Math.sin(t * 17 + k * 2)) + 0.004,
        thick: 0.0032,
        twist: (t) => 0.7 * Math.sin(t * 5 + k),
        tile: 0.16,
      }),
      0,
      0,
      0,
    )
  }
  for (let i = 0; i < 16; i++)
    kit.box(lib.perished, 0.016 * (r() * 2 - 1), -1.15 + r() * 2.3, 0.012, 0.011, 0.005 + r() * 0.012, 0.005, undefined, {
      r: 0.001,
      at: [r() - 0.5, r() * 2, r() * 3],
    })
  // Exposed retaining strip, rusted where the rubber has pulled away.
  kit.box(lib.rust, 0.002, 0, -0.013, 0.021, 2.4, 0.004, 0xc9a58e, { r: 0.001, tile: 0.3 })
  kit.into(g)
  return g
}

/** Outer corner of the crushed top carton, in load space with the aisle toward positive X. */
const corner = new T.Vector3(0.481, 1.198, 0.571)
/** One displacement field for board, film and contents, so everything collapses together. */
function crumple(v: T.Vector3, depth = 0.9) {
  const near = clamp(1 - v.distanceTo(corner) / 0.44, 0, 1),
    w = near * near * (3 - 2 * near) * depth,
    fold = (k: number) => Math.abs((((k % 1) + 1) % 1) - 0.5) * 2 - 0.5
  if (!w) return
  const a = fold((v.x * 1.3 - v.z + v.y * 1.7) * 8.5),
    b = fold((v.x + v.z * 1.2 - v.y) * 6.5)
  v.x -= w * (0.1 + 0.052 * a)
  v.y -= w * (0.125 + 0.04 * b)
  v.z -= w * (0.105 - 0.052 * a + 0.02 * b)
}
const middle: XYZ = [0.243, 1.025, 0.288],
  half: XYZ = [0.238, 0.173, 0.283]
/** Finely divided carton with a burst corner, a second inner face and visible board thickness. */
function crushedCarton(kit: Kit, lib: Library) {
  const cells = [18, 14, 20],
    skin = 0.0065,
    outer = { pos: [] as number[], uv: [] as number[] },
    liner = { pos: [] as number[], uv: [] as number[] }
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      const b = (a + 1) % 3,
        c = (a + 2) % 3,
        picture = a === 1 ? 2 : [0, 1, 3][(a + (s > 0 ? 1 : 0)) % 3]
      const point = (i: number, j: number) => {
        const p: XYZ = [0, 0, 0]
        p[a] = s * half[a]
        p[b] = half[b] * ((2 * i) / cells[b] - 1)
        p[c] = half[c] * ((2 * j) / cells[c] - 1)
        return p
      }
      const torn = (i: number, j: number) => {
        if (a === 1 || s < 0 || i < 0 || j < 0 || i >= cells[b] || j >= cells[c]) return false
        const p = point(i + 0.5, j + 0.5),
          rise = (p[1] + 0.115) / 0.235,
          inset = half[2 - a] - p[2 - a]
        return rise > 0 && rise < 1 && inset < Math.sin(rise * Math.PI) * (0.14 + 0.04 * Math.sin(p[1] * 170 + a * 2))
      }
      const face = (p: XYZ): [number, number] => {
        const u = a === 0 ? 0.5 - (s * p[2]) / (2 * half[2]) : p[0] / (2 * half[0]) + 0.5,
          v = a === 1 ? 0.5 - p[2] / (2 * half[2]) : p[1] / (2 * half[1]) + 0.5,
          x = a === 2 && s < 0 ? 1 - u : u
        return [
          ((picture % 2) + 0.004 + x * 0.992) / 2,
          (1 - Math.floor(picture / 2) + 0.004 + clamp(v, 0, 1) * 0.992) / 2,
        ]
      }
      const inset = (p: XYZ) => p.map((v, i) => (v * (half[i] - skin)) / half[i]) as XYZ
      const emit = (to: typeof outer, quad: XYZ[], uv: (p: XYZ) => [number, number], turn: boolean) => {
        for (const k of turn ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
          to.pos.push(...quad[k].map((v, i) => v + middle[i]))
          to.uv.push(...uv(quad[k]))
        }
      }
      const metres = (p: XYZ): [number, number] => [(p[0] + p[2]) * 3, p[1] * 3]
      for (let i = 0; i < cells[b]; i++)
        for (let j = 0; j < cells[c]; j++) {
          if (torn(i, j)) continue
          const quad = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)]
          emit(outer, quad, face, s < 0)
          emit(liner, quad.map(inset), metres, s > 0)
          // Flute edge wherever a neighbour has torn away.
          for (const [k, di, dj] of [
            [0, 0, -1],
            [1, 1, 0],
            [2, 0, 1],
            [3, -1, 0],
          ]) {
            if (!torn(i + di, j + dj)) continue
            const p = quad[k],
              q = quad[(k + 1) % 4],
              rim = [p, q, inset(q), inset(p)]
            emit(liner, rim, metres, false)
            emit(liner, rim, metres, true)
          }
        }
    }
  kit.add(lib.carton, bend(mesh(outer.pos, outer.uv), crumple), 0, 0, 0)
  kit.add(lib.flute, bend(mesh(liner.pos, liner.uv), crumple), 0, 0, 0)
}
/** Packaging opened by the impact, built once for an aisle on positive X and mirrored when needed. */
function crushedCorner(lib: Library) {
  const g = new T.Group(),
    kit = new Kit(),
    film = new Kit(),
    r = noise(27),
    [mx, my, mz] = middle
  crushedCarton(kit, lib)
  // Retail boxes and void fill show through the burst corner.
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < 2; k++) {
        const box = slab(0.096, 0.118, 0.12, { r: 0.003 })
        box.applyMatrix4(
          new T.Matrix4()
            .makeRotationFromEuler(new T.Euler(0.08 * (r() - 0.5), 0.16 * (r() - 0.5), 0.1 * (r() - 0.5)))
            .setPosition(mx + 0.052 + i * 0.106, my - 0.103 + k * 0.128, mz + 0.05 + j * 0.138),
        )
        kit.add(lib.coat, bend(box, crumple), 0, 0, 0, { tint: [0xe9ecec, 0x2f6f9c, 0xdde3e2, 0xd8862c][(i + j * 2 + k) % 4] })
      }
  for (const [x, y, z, size] of [
    [0.166, 0.02, 0.222, 0.05],
    [0.178, -0.06, 0.19, 0.042],
    [0.172, 0.09, 0.2, 0.046],
  ]) {
    const wad = new T.IcosahedronGeometry(size, 2),
      p = wad.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.2 * Math.sin(p.getX(i) * 210 + p.getY(i) * 160) * Math.cos(p.getZ(i) * 190)
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
    }
    wad.translate(mx + x, my + y, mz + z)
    kit.add(lib.flute, bend(wad, crumple), 0, 0, 0, { tint: 0xe2c9a4 })
  }
  // Torn flaps stay hinged on the panels and curl away from the breach.
  const flap = (start: XYZ, along: XYZ, out: XYZ, length: number, height: number, curl: number) => {
    const p = new T.Vector3(...start),
      dir = new T.Vector3(...along),
      face = new T.Vector3(...out),
      rings: XYZ[][] = []
    for (let i = 0; i <= 10; i++) {
      const t = i / 10,
        a = curl * t * (0.5 + 0.5 * t),
        step = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(face, Math.sin(a)),
        normal = face.clone().multiplyScalar(Math.cos(a)).addScaledVector(dir, -Math.sin(a))
      if (i) p.addScaledVector(step, length / 10)
      const up = height * (1 - 0.6 * t) * (0.72 + 0.5 * r()) * 0.5,
        down = height * (1 - 0.35 * t) * (0.72 + 0.5 * r()) * 0.5
      rings.push(
        [
          [up, 1],
          [-down, 1],
          [-down, -1],
          [up, -1],
        ].map(([y, n]): XYZ => {
          const q = p.clone().addScaledVector(normal, n * 0.0032)
          return [q.x, q.y + y, q.z]
        }),
      )
    }
    kit.add(lib.flute, loft(rings, { flat: true, tile: 0.34, warp: crumple }), 0, 0, 0)
  }
  flap([mx + 0.1, my + 0.01, mz + half[2]], [1, 0, 0], [0, 0, 1], 0.15, 0.17, 2.1)
  flap([mx + half[0], my - 0.02, mz + 0.14], [0, 0, 1], [1, 0, 0], 0.13, 0.15, 1.7)
  flap([mx + 0.16, my - 0.1, mz + half[2]], [1, 0, 0], [0, 0, 1], 0.07, 0.05, 2.7)
  // The corner board folds instead of stretching.
  kit.add(
    lib.coat,
    loft(
      Array.from({ length: 25 }, (_, i) => {
        const y = 0.155 + i * 0.0437,
          kink = 0.034 * Math.exp(-Math.pow((y - 0.93) / 0.055, 2))
        return [
          [0.431, 0.583],
          [0.491, 0.583],
          [0.491, 0.52],
          [0.486, 0.52],
          [0.486, 0.578],
          [0.431, 0.578],
        ].map(([x, z]): XYZ => [x + kink, y, z + kink])
      }),
      { flat: true, warp: crumple },
    ),
    0,
    0,
    0,
    { tint: board },
  )
  kit.into(g)
  // Stretch film rips into bright ropes and loose tails.
  for (let k = 0; k < 9; k++) {
    const front = k < 6,
      base = front ? 0.2 + 0.05 * k : 0.33 + 0.07 * (k - 6),
      drop = 0.2 + 0.22 * r(),
      phase = r() * 6
    const path = Array.from({ length: 15 }, (_, i): XYZ => {
      const t = i / 14,
        swing = 0.035 * Math.sin(t * 4.6 + phase) * t,
        away = 0.012 + 0.05 * t * (0.6 + Math.sin(t * 3.4 + phase) * 0.5),
        y = 1.15 - 0.06 * r() * t - drop * t
      return front ? [base + swing, y, 0.55 + away] : [0.45 + away, y, base + swing]
    })
    film.add(
      lib.shred,
      ribbon(path, front ? [1, 0, 0] : [0, 0, 1], {
        width: (t) => 0.018 + 0.05 * Math.abs(Math.sin(t * 5 + phase)) * (1 - 0.5 * t),
        thick: 0.0008,
        twist: (t) => 1.8 * t * Math.sin(phase + t * 4),
        tile: 0.3,
      }),
      0,
      0,
      0,
    )
  }
  for (const m of film.into(g)) {
    m.castShadow = false
    m.raycast = () => {}
    m.renderOrder = 4
  }
  return g
}

/** Banding on a displaced load: one strap stretched and twisted, one snapped, and a split deck board. */
function strainedStraps(lib: Library) {
  const g = new T.Group(),
    kit = new Kit(),
    lean = (y: number) => ((y - 0.325) / 0.35) * 0.024,
    green = 0x1d6b48
  const strap = (path: XYZ[], twist?: (t: number) => number) =>
    kit.add(lib.machine, ribbon(path, [0, 0, 1], { width: 0.019, thick: 0.0022, twist, tile: 0.2 }), 0, 0, 0, {
      tint: green,
    })
  const column = (x: number, z: number, from: number, to: number, n: number, bow = 0) =>
    Array.from({ length: n }, (_, i): XYZ => {
      const t = i / (n - 1),
        y = from + (to - from) * t
      return [x + lean(y) + Math.sign(x) * bow * Math.sin(t * Math.PI), y, z + bow * 0.6 * Math.sin(t * Math.PI)]
    })
  // Twisted strap: aisle side, over the lid and down the far side.
  strap(
    [
      ...column(0.51, 0.3, 0.12, 1.2, 22, 0.024),
      [0.48 + lean(1.2), 1.212, 0.3],
      [0, 1.209, 0.302],
      [-0.44, 1.212, 0.3],
      ...column(-0.505, 0.3, 1.2, 0.12, 8),
    ],
    (t) => Math.PI * smoothstep(t, 0.08, 0.5),
  )
  // Snapped strap: the freed end springs over the edge and coils.
  const tail: XYZ[] = []
  let x = 0.5 + lean(1.2),
    y = 1.216
  for (let i = 0; i < 20; i++) {
    const a = 0.5 - i * 0.27
    x += Math.cos(a) * 0.022
    y += Math.sin(a) * 0.022
    tail.push([x, y, -0.26 + i * 0.0035])
  }
  strap([
    ...column(-0.505, -0.26, 0.12, 1.2, 8),
    [-0.44, 1.212, -0.26],
    [0, 1.209, -0.26],
    [0.44 + lean(1.2), 1.212, -0.26],
    ...tail,
  ])
  strap(
    Array.from({ length: 14 }, (_, i): XYZ => {
      const t = i / 13
      return [0.508 + 0.13 * t * t, 0.12 + 0.34 * Math.sin(t * 2.3), -0.26 + 0.1 * t * t]
    }),
    (t) => 1.9 * t * t,
  )
  // Crimp seals and pressed edge protectors.
  kit.box(lib.zinc, 0.514 + lean(0.32), 0.32, 0.303, 0.006, 0.042, 0.026, undefined, { r: 0.001 })
  kit.box(lib.zinc, 0.1, 1.214, -0.26, 0.042, 0.006, 0.026, undefined, { r: 0.001 })
  for (const s of [-1, 1]) {
    kit.box(lib.coat, s * 0.492 + lean(1.2), 1.17, 0.3, 0.006, 0.07, 0.075, board, { r: 0.001, at: [0, 0, s * 0.06] })
    kit.box(lib.coat, s * 0.462 + lean(1.2), 1.205, 0.3, 0.07, 0.006, 0.075, board, { r: 0.001 })
  }
  // The deck board under the heavy side has split and lifted off its nails.
  const timber = { long: true, r: 0.003 }
  kit.box(lib.timber, 0.47, 0.128, 0.37, 0.2, 0.022, 0.1, 0xe6d2b4, { ...timber, at: [0.05, 0.12, -0.27] })
  kit.box(lib.timber, 0.535, 0.108, 0.335, 0.13, 0.014, 0.024, 0xf4e6cd, { ...timber, at: [0, 0.3, -0.42] })
  kit.box(lib.timber, 0.53, 0.112, 0.4, 0.11, 0.011, 0.019, 0xf4e6cd, { ...timber, at: [0.2, -0.2, -0.36] })
  kit.into(g)
  return g
}

/** Shallow standing water with a rounded meniscus, so the rim catches light as well as the surface. */
function pool(seed: number, rx: number, rz: number) {
  const n = 56,
    pos = [0, 0.0042, 0],
    uv = [0, 0],
    index: number[] = [],
    shape = (a: number) =>
      1 + 0.15 * Math.sin(a * 3 + seed) + 0.09 * Math.sin(a * 5 + seed * 2.3) + 0.04 * Math.sin(a * 11 + seed)
  ;[
    [0.5, 0.0042],
    [0.93, 0.0042],
    [0.975, 0.0031],
    [1, 0],
  ].forEach(([k, y], j) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        x = Math.cos(a) * rx * k * shape(a),
        z = Math.sin(a) * rz * k * shape(a)
      pos.push(x, y, z)
      uv.push(x * 2, z * 2)
      const c = 1 + j * n + i,
        d = 1 + j * n + ((i + 1) % n)
      if (j) index.push(c - n, d - n, c, d - n, d, c)
      else index.push(0, d, c)
    }
  })
  return bend(mesh(pos, uv, index))
}

/** Bolt pin bent by a pry bar and sheared above a barrel that has split into two shells. */
function brokenSeal(m: ReturnType<typeof dock>, lib: Library) {
  const { pin, body } = m.seal.userData as { pin: T.Group; body: T.Group },
    intact = [...pin.children, ...body.children.filter((o) => o instanceof T.Mesh && o.material === lib.machine)],
    bentPin = new T.Group(),
    split = new T.Group(),
    k = new Kit(),
    b = new Kit()
  const path: [number, number][] = [
    [0, 0.056],
    [0, 0.044],
    [0.0006, 0.034],
    [0.003, 0.024],
    [0.0075, 0.013],
    [0.013, 0.002],
    [0.0175, -0.01],
    [0.019, -0.022],
    [0.0185, -0.028],
  ]
  k.add(
    lib.zinc,
    loft(
      path.map(([x, y], j) =>
        Array.from({ length: 14 }, (_, i): XYZ => {
          const a = (i / 14) * Math.PI * 2,
            end = j === path.length - 1,
            // Necked and torn on a slant where the bolt let go.
            r = 0.0075 * (end ? 0.8 : 1)
          return [x + Math.cos(a) * r, y + (end ? 0.006 * Math.cos(a) + 0.0016 * Math.sin(i * 2.4) : 0), Math.sin(a) * r]
        }),
      ),
      { tile: 0.1 },
    ),
    0,
    0,
    0,
  )
    .add(lib.zinc, tube(0.0165, 0.012, 18, 0.012), 0, 0.058, 0, { at: [0, 0, 0.12] })
    .add(lib.machine, tube(0.0125, 0.026, 16), 0.0005, 0.036, 0, { tint: yellow, at: [0, 0, 0.08] })
    .into(bentPin)
  b.box(lib.machine, 0.063, 0, 0.018, 0.176, 0.054, 0.009, yellow, { r: 0.003 })
    .box(lib.machine, 0, -0.03, 0.012, 0.024, 0.05, 0.012, yellow, { r: 0.003 })
    .add(lib.zinc, tube(0.0075, 0.03, 14), 0.002, -0.052, 0, { at: [0.05, 0, -0.2] })
    .add(lib.iron, tube(0.0105, 0.044, 14), 0, -0.066, 0, { tint: 0x55504a })
  // Shell sections swept around the barrel axis with broken long edges.
  const shell = (from: number, to: number, tint: number, y0: number, y1: number, out: number, jag: number, at: XYZ) => {
    const n = Math.ceil((to - from) / 0.2)
    b.add(
      lib.machine,
      loft(
        Array.from({ length: n + 1 }, (_, i) => {
          const a = from + ((to - from) * i) / n,
            top = y1 - jag * Math.abs(Math.sin(a * 7.3)),
            low = y0 + jag * 0.7 * Math.abs(Math.sin(a * 5.1 + 1)),
            slip = i === 0 || i === n ? jag * 1.6 : 0,
            side = (radius: number, y: number, shift: number): XYZ => [
              Math.cos(a + shift) * radius + at[0],
              y + at[1],
              Math.sin(a + shift) * radius + at[2],
            ]
          return [side(0.0135, low, 0), side(out, low, slip * 14), side(out, top, -slip * 14), side(0.0135, top, 0)]
        }),
        { flat: true, tile: 0.2 },
      ),
      0,
      0,
      0,
      { tint },
    )
  }
  for (const [from, to, at] of [
    [1.82, 5.8, [0, 0, 0]],
    [6.1, 7.64, [0.0035, -0.004, 0.0035]],
  ] as [number, number, XYZ][]) {
    shell(from, to, yellow, -0.089, -0.04, 0.0212, 0.005, at)
    shell(from + 0.05, to - 0.05, red, -0.0545, -0.0455, 0.0224, 0.0004, at)
    shell(from + 0.05, to - 0.05, red, -0.0825, -0.0735, 0.0224, 0.0004, at)
  }
  b.into(split)
  pin.add(bentPin)
  body.add(split)
  return (damaged: boolean) => {
    intact.forEach((o) => (o.visible = !damaged))
    bentPin.visible = split.visible = damaged
  }
}

/**
 * Every anomaly is modelled once and stays attached to the scene. Configuration only toggles
 * visibility, moves pooled parts between loads and rewrites existing vertex buffers.
 */
export function damageVariants(m: ReturnType<typeof dock>, lib: Library) {
  const wall = sideWall(lib),
    side = wall.group,
    gasket = weatherStrip(lib),
    tear = crushedCorner(lib),
    straps = strainedStraps(lib),
    breakSeal = brokenSeal(m, lib),
    hole = m.entities.get('hole')!.parent!
  m.trailer.add(side, tear, straps)
  m.entities.set('side', side.children[0])
  roofWound(hole, lib)
  // The strip belongs to the overlapping right leaf and swings with it.
  gasket.position.set(-1.165, 1.42, 0.057)
  m.doors[1].add(gasket)
  m.entities.set('gasket', gasket)
  const stains = m.doors.map((door, i) => {
    const stain = quiet(door, new T.Mesh(new T.PlaneGeometry(0.088, 1.62), lib.seepage), 1)
    stain.position.set(i ? -1.125 : 1.125, 0.85, 0.0482)
    return stain
  })
  const sill = quiet(m.trailer, new T.Mesh(new T.PlaneGeometry(0.86, 0.34), lib.seep), 1)
  sill.rotation.x = -Math.PI / 2
  sill.position.set(0.02, 0.0045, 0.262)
  const puddles = ['P09', 'P10', 'P11'].map((id, i) => {
    const kit = new Kit(),
      s = i % 2 ? 1 : -1,
      z = i < 2 ? -8.12 : -9.75
    kit
      .add(lib.puddle, pool(i + 1, 0.2, 0.36), s * 0.34, 0.002, z + 0.06)
      .add(lib.puddle, pool(i + 5, 0.075, 0.1), s * 0.13, 0.002, z - 0.36)
      .add(lib.puddle, pool(i + 8, 0.045, 0.034), s * 0.09, 0.002, z + 0.41)
    const group = new T.Group()
    for (const part of kit.into(group)) {
      part.castShadow = false
      part.raycast = () => {}
      part.renderOrder = 2
    }
    m.trailer.add(group)
    return { id, group }
  })

  const base = new Map<T.BufferGeometry, Float32Array>(),
    soft: T.Material[] = [lib.carton, lib.soaked, lib.wrap, lib.beaded, lib.coat],
    touched = new Set<T.Group>(),
    v = new T.Vector3()
  /** Always starts from the pristine load. `dir` points from the load toward the aisle. */
  function deform(load: T.Group, crush: number, shift: number, dir: number) {
    const wet = !!load.userData.seep
    for (const o of load.children) {
      if (!(o instanceof T.Mesh) || !soft.includes(o.material)) continue
      const g = o.geometry as T.BufferGeometry,
        p = g.attributes.position,
        carton = o.material === lib.carton
      if (!base.has(g)) base.set(g, new Float32Array(p.array))
      const rest = base.get(g)!
      for (let i = 0; i < p.count; i++) {
        v.fromArray(rest, i * 3)
        if (crush) {
          const x = v.x * dir
          // The corner carton and its edge board hand over to the detailed replacement.
          if (
            (carton && x > 0 && v.z > 0 && v.y > (wet ? 0.5 : 0.85)) ||
            (o.material === lib.coat && x > 0.4 && v.z > 0.4)
          )
            v.set(dir * middle[0], 1, middle[2])
          else {
            v.x = x
            crumple(v, crush)
            v.x *= dir
          }
        }
        if (shift) {
          const tier = (v.y - 0.15) / 0.35
          // Dry cartons slide tier by tier. Film, edge boards and soft board shear between them.
          if (carton && !wet) v.x += dir * shift * 0.024 * clamp(Math.floor(tier), 0, 2)
          else v.x = v.x * (1 + 0.026 * shift) + dir * shift * 0.024 * clamp(tier - 0.5, -0.3, 2.6)
        }
        p.setXYZ(i, v.x, v.y, v.z)
      }
      p.needsUpdate = true
      g.computeBoundingBox()
      g.computeBoundingSphere()
    }
  }
  let strip = false
  return {
    side,
    gasket,
    tear,
    beam: wall.beam,
    configure(c: Incident | undefined, legacyWet: boolean) {
      const has = (k: Incident['anomalies'][number]) => !!c?.anomalies.includes(k),
        find = (k: 'carton_crushed' | 'pallet_shifted') =>
          m.pallets.findIndex((_, i) => c?.affected[k]?.includes('P' + String(i + 1).padStart(2, '0')))
      const roof = c ? has('roof_perforation') : legacyWet
      m.body.roofPatch.visible = !roof
      m.body.roofRim.visible = hole.visible = roof
      side.visible = has('side_perforation')
      m.body.sidePatch.visible = !side.visible
      strip = has('gasket_aging')
      gasket.visible = strip
      for (const o of [...stains, sill]) o.visible = strip
      breakSeal(has('seal_damaged'))
      for (const p of puddles) p.group.visible = !!(c?.affected.water_ingress ?? c?.affected.water_wet)?.includes(p.id)
      touched.forEach((load) => deform(load, 0, 0, 1))
      touched.clear()
      const crushed = find('carton_crushed'),
        shifted = find('pallet_shifted')
      for (const i of new Set([crushed, shifted]))
        if (i >= 0) {
          const load = m.pallets[i]
          // Odd labels stand on the left, so their aisle is on the right.
          deform(load, i === crushed ? c!.severity : 0, i === shifted ? c!.severity : 0, i % 2 ? -1 : 1)
          touched.add(load)
        }
      for (const [part, i] of [
        [tear, crushed],
        [straps, shifted],
      ] as const) {
        part.visible = i >= 0
        part.scale.x = i % 2 ? -1 : 1
        ;(i < 0 ? m.trailer : m.pallets[i]).add(part)
      }
      tear.position.x = crushed >= 0 && crushed === shifted ? tear.scale.x * c!.severity * 0.048 : 0
    },
    update(time: number, ratio: number, moving: boolean) {
      wall.beam.material.uniforms.uTime.value = time
      wall.core.material.uniforms.uTime.value = time
      wall.dust.mat.uniforms.uTime.value = time
      wall.dust.points.geometry.setDrawRange(0, Math.round(wall.dust.n * ratio))
      // The damp sill mark lies on the dock and cannot leave with the truck.
      sill.visible = strip && !moving
    },
  }
}
