import * as T from 'three'
type Ctx = CanvasRenderingContext2D
type Paint = (c: Ctx, w: number, h: number) => void
interface Maps {
  map: T.Texture
  normalMap: T.Texture
  orm: T.Texture
}
/** Layers painted together so colour, relief and surface response always line up. */
interface Layers {
  /** Base colour. */
  c: Ctx
  /** Height, mid grey is level. */
  h: Ctx
  /** Occlusion in red, roughness in green, metalness in blue. */
  o: Ctx
  s: number
  r: () => number
}
interface Program {
  vertexShader: string
  fragmentShader: string
}

export const hull = 0x2c6473

function random(seed: number) {
  let n = seed
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}
function canvas(w: number, h: number, read = false) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return { el, c: el.getContext('2d', { willReadFrequently: read })! }
}
function texture(el: HTMLCanvasElement, srgb: boolean) {
  const t = new T.CanvasTexture(el)
  if (srgb) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 8
  return t
}
export function paint(w: number, h: number, fn: Paint) {
  const { el, c } = canvas(w, h)
  fn(c, w, h)
  return texture(el, true)
}
/** Tangent space normals from a tiling height canvas. */
function normals(source: Ctx, s: number, depth: number) {
  const { el, c } = canvas(s, s)
  const data = source.getImageData(0, 0, s, s)?.data
  const out = c.createImageData(s, s)
  if (data && out?.data) {
    const at = (x: number, y: number) => data[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const nx = (at(x - 1, y) - at(x + 1, y)) * depth
        const ny = (at(x, y + 1) - at(x, y - 1)) * depth
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1)
        const i = (y * s + x) * 4
        out.data[i] = (nx * inv * 0.5 + 0.5) * 255
        out.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255
        out.data[i + 2] = (inv * 0.5 + 0.5) * 255
        out.data[i + 3] = 255
      }
    c.putImageData(out, 0, 0)
  }
  return texture(el, false)
}
function fill(c: Ctx, s: number, color: string) {
  c.fillStyle = color
  c.fillRect(0, 0, s, s)
}
const orm = (ao: number, rough: number, metal: number, a = 1) => `rgba(${ao},${rough},${metal},${a})`
/** Soft elliptical stain that wraps across tile edges. */
function blob(c: Ctx, s: number, x: number, y: number, rx: number, ry: number, rgb: string, a: number) {
  for (const ox of [-s, 0, s])
    for (const oy of [-s, 0, s]) {
      const px = x + ox,
        py = y + oy
      if (px + rx < 0 || px - rx > s || py + ry < 0 || py - ry > s) continue
      c.save()
      c.translate(px, py)
      c.scale(rx, ry)
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, `rgba(${rgb},${a})`)
      g.addColorStop(0.55, `rgba(${rgb},${a * 0.55})`)
      g.addColorStop(1, `rgba(${rgb},0)`)
      c.fillStyle = g
      c.fillRect(-1, -1, 2, 2)
      c.restore()
    }
}
function line(c: Ctx, color: string, width: number, points: number[][]) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
}
function speckle(l: Layers, count: number, alpha: number, size = 2) {
  for (let i = 0; i < count; i++) {
    const x = l.r() * l.s,
      y = l.r() * l.s,
      k = 0.6 + l.r() * size,
      up = l.r() < 0.5
    l.c.fillStyle = up ? `rgba(255,250,240,${alpha})` : `rgba(18,14,10,${alpha})`
    l.c.fillRect(x, y, k, k)
    l.h.fillStyle = up ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)'
    l.h.fillRect(x, y, k, k)
  }
}
/** Broken paint exposing primer and oxide, with a run of rust below it. */
function chip(l: Layers, x: number, y: number, size: number, run: number) {
  const { c, h, o, r } = l
  const edge = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2,
      d = size * (0.55 + r() * 0.6)
    return [Math.cos(a) * d, Math.sin(a) * d * 0.8]
  })
  const shape = (ctx: Ctx, color: string, k: number) => {
    ctx.fillStyle = color
    ctx.beginPath()
    edge.forEach(([ex, ey], i) => (i ? ctx.lineTo(x + ex * k, y + ey * k) : ctx.moveTo(x + ex * k, y + ey * k)))
    ctx.closePath()
    ctx.fill()
  }
  if (run > 0) {
    const g = c.createLinearGradient(0, y, 0, y + run)
    g.addColorStop(0, 'rgba(112,50,22,0.5)')
    g.addColorStop(1, 'rgba(112,50,22,0)')
    c.fillStyle = g
    c.fillRect(x - size * 0.4, y, size * 0.8, run)
  }
  shape(c, 'rgba(176,166,150,0.65)', 1.22)
  shape(c, '#6b3219', 1)
  shape(c, 'rgba(45,22,13,0.7)', 0.5)
  shape(h, '#5c5c5c', 1)
  shape(o, orm(205, 226, 45), 1.05)
}
function pbr(
  seed: number,
  s: number,
  base: string,
  rough: number,
  metal: number,
  depth: number,
  draw: (l: Layers) => void,
): Maps {
  const c = canvas(s, s),
    h = canvas(s, s, true),
    o = canvas(s, s)
  fill(c.c, s, base)
  fill(h.c, s, '#808080')
  fill(o.c, s, orm(255, rough, metal))
  draw({ c: c.c, h: h.c, o: o.c, s, r: random(seed) })
  return { map: texture(c.el, true), normalMap: normals(h.c, s, depth), orm: texture(o.el, false) }
}

const varyings = 'varying vec3 vDockPosition;\nvarying vec3 vDockNormal;\n'
/**
 * Shared shader hook. Sky and environment light decay with depth inside the steel box, so the
 * interior is genuinely dark while direct sun, the roof beam and the flashlight stay physical.
 */
export function enclose(shader: Program) {
  shader.vertexShader =
    varyings +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 dockPosition = vec4( transformed, 1.0 );
      vec3 dockNormal = objectNormal;
      #ifdef USE_INSTANCING
        dockPosition = instanceMatrix * dockPosition;
        dockNormal = mat3( instanceMatrix ) * dockNormal;
      #endif
      vDockPosition = ( modelMatrix * dockPosition ).xyz;
      vDockNormal = mat3( modelMatrix ) * dockNormal;`,
    )
  shader.fragmentShader =
    varyings +
    shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `vec3 dockP = vDockPosition + normalize( vDockNormal ) * 0.06;
      float dockInside = ( 1.0 - smoothstep( 1.19, 1.215, abs( dockP.x ) ) )
        * smoothstep( -0.03, 0.0, dockP.y ) * ( 1.0 - smoothstep( 2.72, 2.75, dockP.y ) )
        * ( 1.0 - smoothstep( -0.3, 0.05, dockP.z ) ) * step( -12.19, dockP.z );
      float dockSky = mix( 1.0, 0.085 + 0.75 * exp( min( dockP.z, 0.0 ) * 0.42 ), dockInside );
      dockSky *= 1.0 - 0.3 * smoothstep( 2.0, 9.0, dockP.z );
      irradiance *= dockSky;
      iblIrradiance *= dockSky;
      radiance *= dockSky;
      clearcoatRadiance *= dockSky;
      #include <lights_fragment_end>`,
    )
}
function exteriorContainer(shader: Program) {
  enclose(shader)
  shader.vertexShader = `varying vec3 vExteriorCamera;
${shader.vertexShader.replace(
    '#include <project_vertex>',
    `#include <project_vertex>
    vExteriorCamera = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`,
  )}`
  shader.fragmentShader = `varying vec3 vExteriorCamera;
${shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
    if (abs(vExteriorCamera.x) < 1.17 && vExteriorCamera.y > 0.0 && vExteriorCamera.y < 2.74 &&
        vExteriorCamera.z < 0.0 && vExteriorCamera.z > -12.15) discard;`,
  )}`
}
/**
 * Weathering in object space. It runs across part and texture seams, so stains climb a whole load
 * and grime gathers on a whole cab. Bodies may change diffuseColor, roughnessFactor and metalnessFactor.
 * Each hook below stays a named function because three keys its program cache on the hook source.
 */
function weather(shader: Program, body: string) {
  enclose(shader)
  shader.vertexShader =
    'varying vec3 vLocal;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLocal = transformed;')
  shader.fragmentShader =
    `varying vec3 vLocal;
    float gritHash( vec2 p ) {
      return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
    }
    float gritNoise( vec2 p ) {
      vec2 i = floor( p );
      vec2 f = fract( p );
      f = f * f * ( 3.0 - 2.0 * f );
      return mix( mix( gritHash( i ), gritHash( i + vec2( 1.0, 0.0 ) ), f.x ),
        mix( gritHash( i + vec2( 0.0, 1.0 ) ), gritHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
    }
    ` +
    shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      '#include <metalnessmap_fragment>\n' + body,
    )
}
/** Water wicks up the board in uneven fingers and leaves a tide line where each advance dried. */
function capillary(shader: Program) {
  weather(
    shader,
    `float wickRun = vLocal.x + vLocal.z;
    float wickTop = 0.46 + 0.22 * gritNoise( vec2( wickRun * 3.1, 2.0 ) )
      + 0.075 * gritNoise( vec2( wickRun * 13.0, 5.0 ) ) + 0.024 * gritNoise( vec2( wickRun * 47.0, 9.0 ) );
    float wickSoak = 1.0 - smoothstep( wickTop - 0.05, wickTop + 0.012, vLocal.y );
    float wickEdge = ( vLocal.y - wickTop ) * 64.0;
    float wickOld = ( vLocal.y - wickTop * 0.66 - 0.05 ) * 88.0;
    float wickTide = exp( -wickEdge * wickEdge ) + 0.55 * exp( -wickOld * wickOld );
    float wickPool = 1.0 - smoothstep( 0.14, 0.34, vLocal.y );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.68, 0.61, 0.55 ), wickSoak );
    diffuseColor.rgb *= 1.0 - 0.38 * min( wickTide, 1.0 ) - 0.22 * wickPool;
    roughnessFactor = mix( roughnessFactor, 0.3, wickSoak * ( 0.55 + 0.35 * wickPool ) );`,
  )
}
/** Metallic base coat under road film. Spray climbs from the wheels and dulls the flake. */
function roadwear(shader: Program) {
  weather(
    shader,
    `vec2 roadFlow = vLocal.zy + vec2( vLocal.x, 0.0 );
    float roadFilm = 0.6 * gritNoise( roadFlow * vec2( 5.0, 2.2 ) ) + 0.4 * gritNoise( roadFlow * vec2( 23.0, 7.0 ) );
    float roadRun = smoothstep( 0.62, 0.95, gritNoise( vec2( roadFlow.x * 31.0, roadFlow.y * 1.3 ) ) );
    float roadLow = 1.0 - smoothstep( -0.35, 0.75, vLocal.y );
    float roadGrime = clamp( roadLow * ( 0.2 + 0.75 * roadFilm ) + 0.07 * roadFilm + 0.09 * roadRun, 0.0, 0.8 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.1, 0.078 ), roadGrime );
    roughnessFactor = mix( roughnessFactor, 0.84, roadGrime );
    metalnessFactor = 0.42 * ( 1.0 - roadGrime );`,
  )
}
/** Film is nearly invisible until it catches light, so specular energy also raises coverage. */
function glaze(shader: Program) {
  enclose(shader)
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `float filmGlint = max3( reflectedLight.directSpecular + reflectedLight.indirectSpecular );
    #ifdef USE_CLEARCOAT
      filmGlint += max3( clearcoatSpecularDirect + clearcoatSpecularIndirect );
    #endif
    diffuseColor.a = clamp( diffuseColor.a + filmGlint * 1.6, 0.0, 0.78 );
    #include <opaque_fragment>`,
  )
}

/** Regions of the shared decal sheet as u0, v0, u1, v1. */
const regions = new Map<string, [number, number, number, number]>()
export const decal = (key: string) => regions.get(key) ?? [0, 0, 1, 1]
function write(c: Ctx, str: string, x: number, y: number, size: number, color: string, max: number) {
  c.fillStyle = color
  c.font = '900 ' + Math.round(size) + 'px "Arial Narrow", Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(str, x, y, max)
}
function bars(c: Ctx, r: () => number, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#14171a'
  for (let i = x; i < x + w;) {
    const k = 1 + Math.floor(r() * 4)
    c.fillRect(i, y, k, h)
    i += k + 1 + Math.floor(r() * 4)
  }
}
function sheet() {
  const r = random(911)
  const plain =
    (str: string, color: string): Paint =>
    (c, w, h) =>
      write(c, str, w / 2, h * 0.54, h * 0.92, color, w * 0.96)
  const sign =
    (rows: string[], bg: string, fg: string): Paint =>
    (c, w, h) => {
      c.fillStyle = bg
      c.fillRect(0, 0, w, h)
      c.strokeStyle = fg
      c.lineWidth = 6
      c.strokeRect(9, 9, w - 18, h - 18)
      rows.forEach((v, i) =>
        write(c, v, w / 2, (h * (i + 0.62)) / (rows.length + 0.2), (h * 0.74) / rows.length, fg, w * 0.86),
      )
    }
  const ids = Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'))
  const items: [string, number, number, Paint][] = [
    ['number', 1024, 136, plain('BTDK 409281 7', '#f4f0df')],
    ['prefix', 640, 176, plain('BTDK', '#f4f0df')],
    ['cube', 480, 96, plain('HIGH CUBE', '#f4f0df')],
    ['type', 240, 100, plain('45G1', '#f4f0df')],
    [
      'weights',
      620,
      420,
      (c, w, h) =>
        [
          ['MAX GR.', '30 480 KG'],
          ['', '67 200 LB'],
          ['TARE', '3 980 KG'],
          ['', '8 770 LB'],
          ['NET', '26 500 KG'],
          ['CU. CAP.', '76.4 M³'],
        ].forEach(([a, b], i) => {
          const y = (h * (i + 0.6)) / 6
          write(c, a, w * 0.2, y, 58, '#f4f0df', w * 0.38)
          write(c, b, w * 0.7, y, 58, '#f4f0df', w * 0.54)
        }),
    ],
    ['height', 360, 170, sign(["9'6 HIGH", '2.896 M'], '#f3b51c', '#14171a')],
    ['caution', 480, 210, sign(['CAUTION', 'KEEP CLEAR OF DOORS'], '#f3b51c', '#14171a')],
    [
      'plate',
      260,
      190,
      (c, w, h) => {
        c.fillStyle = '#b9bdba'
        c.fillRect(0, 0, w, h)
        write(c, 'SAFETY APPROVAL', w / 2, 26, 24, '#1d2326', w * 0.9)
        for (let i = 0; i < 6; i++) {
          c.fillStyle = '#4b5357'
          c.fillRect(18, 52 + i * 22, 80 + r() * 40, 7)
          c.fillRect(150, 52 + i * 22, 50 + r() * 40, 7)
        }
      },
    ],
    [
      'seal',
      512,
      136,
      (c, w, h) => {
        c.fillStyle = '#f5b718'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#b3261c'
        c.fillRect(0, 0, w, 16)
        c.fillRect(0, h - 16, w, 16)
        write(c, 'SL-884210', w / 2, h * 0.53, 104, '#111315', w * 0.94)
      },
    ],
    ['load', 300, 140, sign(['2.5 T'], '#1b2023', '#f3b51c')],
    ...['01', '02', '03', '04'].map((n): [string, number, number, Paint] => [
      'bay' + n,
      220,
      200,
      sign([n], '#172735', '#f6c33a'),
    ]),
    ...ids.map((id): [string, number, number, Paint] => [
      id,
      320,
      200,
      (c, w, h) => {
        c.fillStyle = '#f6f3e8'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#17303b'
        c.fillRect(0, 0, w, 22)
        write(c, id, w / 2, h * 0.43, 118, '#14171a', w * 0.9)
        bars(c, r, 28, h * 0.74, w - 56, 38)
      },
    ]),
    ...ids.map((id): [string, number, number, Paint] => [
      'lane' + id,
      300,
      150,
      (c, w, h) => {
        write(c, id, w / 2, h * 0.54, h * 0.95, '#f2c02e', w * 0.94)
        // Foot and wheel traffic wears the floor paint through.
        c.globalCompositeOperation = 'destination-out'
        c.fillStyle = '#000'
        for (let i = 0; i < 260; i++) c.fillRect(r() * w, r() * h, 1 + r() * 5, 1 + r() * 2)
        c.globalCompositeOperation = 'source-over'
      },
    ]),
  ]
  const S = 2048,
    gap = 10
  return paint(S, S, (c) => {
    let x = gap,
      y = gap,
      row = 0
    for (const [key, w, h, draw] of items) {
      if (x + w + gap > S) {
        x = gap
        y += row + gap
        row = 0
      }
      c.save()
      c.translate(x, y)
      draw(c, w, h)
      c.restore()
      regions.set(key, [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S])
      x += w + gap
      row = Math.max(row, h)
    }
  })
}

/** Four cells: 0 shipping label, 1 handling icons, 2 taped lid, 3 plain face with print. */
function cartons(wet: boolean) {
  return pbr(wet ? 61 : 47, 1024, '#bf9461', 205, 0, 2.2, (l) => {
    const { c, h, o, r } = l,
      q = 512,
      print = '#4a2f1b'
    speckle(l, 9000, 0.05)
    for (let i = 0; i < 128; i++) {
      c.fillStyle = 'rgba(82,52,26,0.07)'
      c.fillRect(i * 8, 0, 3, 1024)
      h.fillStyle = 'rgba(0,0,0,0.07)'
      h.fillRect(i * 8, 0, 3, 1024)
    }
    for (let cell = 0; cell < 4; cell++) {
      const x0 = (cell % 2) * q,
        y0 = Math.floor(cell / 2) * q
      const at = (fn: () => void) => {
        c.save()
        h.save()
        o.save()
        for (const ctx of [c, h, o]) {
          ctx.beginPath()
          ctx.rect(x0, y0, q, q)
          ctx.clip()
          ctx.translate(x0, y0)
        }
        fn()
        for (const ctx of [c, h, o]) ctx.restore()
      }
      const tape = (x: number, y: number, w: number, d: number) => {
        c.fillStyle = 'rgba(226,190,128,0.82)'
        c.fillRect(x, y, w, d)
        c.strokeStyle = 'rgba(110,74,38,0.5)'
        c.lineWidth = 2
        c.strokeRect(x, y, w, d)
        h.fillStyle = '#979797'
        h.fillRect(x, y, w, d)
        o.fillStyle = orm(255, 74, 0)
        o.fillRect(x, y, w, d)
      }
      at(() => {
        // Rolled board edges with the flute showing through.
        for (let i = 0; i < q; i += 8)
          for (const y of [0, q - 8]) {
            c.fillStyle = i % 16 ? 'rgba(70,42,20,0.55)' : 'rgba(234,200,150,0.5)'
            c.fillRect(i, y, 8, 8)
          }
        for (const ctx of [c, h]) {
          ctx.strokeStyle = 'rgba(48,28,12,0.4)'
          ctx.lineWidth = 5
          ctx.strokeRect(2, 2, q - 4, q - 4)
        }
        o.strokeStyle = orm(170, 215, 0, 0.7)
        o.lineWidth = 18
        o.strokeRect(0, 0, q, q)
        if (cell === 0) {
          tape(222, 0, 68, 150)
          tape(222, 430, 68, 82)
          c.fillStyle = '#f1eee4'
          c.fillRect(270, 190, 204, 196)
          o.fillStyle = orm(255, 120, 0)
          o.fillRect(270, 190, 204, 196)
          h.fillStyle = '#929292'
          h.fillRect(270, 190, 204, 196)
          write(c, 'LOT 4092', 372, 218, 34, '#14171a', 180)
          bars(c, r, 288, 242, 168, 70)
          write(c, 'QTY 24', 336, 342, 28, '#14171a', 100)
          write(c, '12 KG', 430, 342, 28, '#14171a', 80)
          write(c, 'DRY GOODS', 130, 250, 40, print, 200)
        } else if (cell === 1) {
          c.strokeStyle = c.fillStyle = print
          c.lineWidth = 8
          // Two arrows, umbrella and glass.
          for (const x of [86, 146]) {
            c.fillRect(x - 6, 190, 12, 78)
            c.beginPath()
            c.moveTo(x - 24, 196)
            c.lineTo(x, 156)
            c.lineTo(x + 24, 196)
            c.fill()
          }
          c.fillRect(60, 278, 112, 8)
          c.beginPath()
          c.arc(256, 218, 52, Math.PI, 0)
          c.fill()
          c.beginPath()
          c.moveTo(256, 216)
          c.lineTo(256, 270)
          c.arc(270, 270, 14, Math.PI, 0, true)
          c.stroke()
          c.beginPath()
          c.moveTo(366, 160)
          c.lineTo(436, 160)
          c.lineTo(420, 218)
          c.lineTo(382, 218)
          c.fill()
          c.fillRect(397, 216, 8, 54)
          c.fillRect(372, 268, 58, 10)
          write(c, 'THIS SIDE UP', 116, 316, 26, print, 150)
          write(c, 'KEEP DRY', 262, 316, 26, print, 120)
          write(c, 'FRAGILE', 401, 316, 26, print, 120)
          tape(222, 0, 68, 110)
        } else if (cell === 2) {
          c.fillStyle = 'rgba(40,22,10,0.7)'
          c.fillRect(0, 254, q, 4)
          tape(0, 222, q, 68)
        } else {
          c.strokeStyle = print
          c.lineWidth = 5
          c.beginPath()
          c.arc(400, 392, 52, 0, 7)
          c.stroke()
          write(c, 'FLUTE BC', 400, 380, 22, print, 84)
          write(c, '14 KN/M', 400, 406, 20, print, 84)
          write(c, 'RECEIVING COPY', 170, 120, 34, print, 260)
          tape(222, 460, 68, 52)
        }
        if (!wet) {
          blob(c, 2048, r() * q, r() * q, 90, 60, '84,54,28', 0.16)
          return
        }
        if (cell === 2) {
          for (let i = 0; i < 9; i++) {
            const x = r() * q,
              y = r() * q,
              k = 60 + r() * 120
            blob(c, 4096, x, y, k, k * 0.8, '58,33,15', 0.5)
            blob(o, 4096, x, y, k, k * 0.8, '225,80,0', 0.8)
          }
          return
        }
        // Capillary fronts climb the face, leaving a dark tide line at every advance.
        for (let level = 0; level < 5; level++) {
          const top = q * (0.2 + level * 0.15),
            p = r() * 7
          const front = Array.from({ length: 65 }, (_, i) => {
            const x = i * 8
            const y =
              top + Math.sin(x * 0.012 + p) * 34 + Math.sin(x * 0.047 + p * 2) * 15 + Math.sin(x * 0.16 + p) * 6 * r()
            return [x, y]
          })
          for (const [ctx, color] of [
            [c, 'rgba(58,33,15,0.27)'],
            [o, orm(232, 84, 0, 0.36)],
          ] as [Ctx, string][]) {
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.moveTo(0, q)
            front.forEach(([x, y]) => ctx.lineTo(x, y))
            ctx.lineTo(q, q)
            ctx.fill()
          }
          line(c, 'rgba(38,19,8,0.5)', 3 + level * 0.6, front)
        }
        // Saturated board buckles between the flutes.
        for (let i = 0; i < 46; i++) {
          const y = q * (0.42 + r() * 0.58)
          blob(h, 4096, r() * q, y, 30 + r() * 80, 7 + r() * 15, r() < 0.5 ? '20,20,20' : '240,240,240', 0.42)
        }
      })
    }
  })
}

function make() {
  const made: T.Material[] = []
  function keep<M extends T.Material>(m: M) {
    m.userData.shared = true
    made.push(m)
    return m
  }
  function solid(m: Maps, p: T.MeshStandardMaterialParameters = {}) {
    const mat = new T.MeshStandardMaterial({
      map: m.map,
      normalMap: m.normalMap,
      roughnessMap: m.orm,
      metalnessMap: m.orm,
      aoMap: m.orm,
      roughness: 1,
      metalness: 1,
      vertexColors: true,
      ...p,
    })
    mat.onBeforeCompile = enclose
    return keep(mat)
  }
  // Container side. V spans the full panel height, so corrosion gathers where water sits.
  const steel = pbr(84, 1024, '#2c6473', 128, 0, 3, (l) => {
    const { c, h, o, r, s } = l
    speckle(l, 14000, 0.045)
    for (let i = 0; i < 44; i++)
      blob(c, s, r() * s, r() * s, 60 + r() * 170, 50 + r() * 120, r() < 0.5 ? '118,164,168' : '12,38,48', 0.13)
    const fade = c.createLinearGradient(0, 0, 0, s)
    fade.addColorStop(0, 'rgba(196,214,208,0.2)')
    fade.addColorStop(0.5, 'rgba(196,214,208,0.03)')
    fade.addColorStop(0.8, 'rgba(40,30,20,0)')
    fade.addColorStop(1, 'rgba(48,32,20,0.55)')
    c.fillStyle = fade
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 80; i++) {
      const x = r() * s,
        len = s * (0.15 + r() * 0.6),
        g = c.createLinearGradient(0, 0, 0, len)
      g.addColorStop(0, 'rgba(24,26,24,0.26)')
      g.addColorStop(1, 'rgba(24,26,24,0)')
      c.fillStyle = g
      c.fillRect(x, 0, 2 + r() * 9, len)
    }
    for (const x of [0, s / 2]) {
      c.fillStyle = 'rgba(10,28,34,0.7)'
      c.fillRect(x, 0, 4, s)
      h.fillStyle = '#383838'
      h.fillRect(x, 0, 4, s)
      h.fillStyle = '#a8a8a8'
      h.fillRect(x + 4, 0, 7, s)
      for (let i = 0; i < 7; i++) chip(l, x + 5, r() * s, 3 + r() * 5, 30 + r() * 90)
    }
    for (let i = 0; i < 90; i++) {
      const y = s * (1 - Math.pow(r(), 2.4) * 0.24),
        x = r() * s,
        k = 14 + r() * 58
      blob(c, 8192, x, y, k, k * 0.55, '112,50,22', 0.5)
      blob(o, 8192, x, y, k, k * 0.55, '215,226,30', 0.7)
    }
    for (let i = 0; i < 130; i++) chip(l, r() * s, s * (1 - Math.pow(r(), 2.1) * 0.5), 2 + r() * 8, r() * 40)
    for (let i = 0; i < 22; i++) chip(l, r() * s, s * r() * 0.07, 2 + r() * 6, 60 + r() * 190)
    for (let i = 0; i < 16; i++) {
      const x = r() * s,
        y = s * (0.3 + r() * 0.45),
        w = 40 + r() * 190
      line(c, 'rgba(188,200,196,0.45)', 1 + r() * 2, [
        [x, y],
        [x + w, y + r() * 14 - 7],
      ])
      line(h, '#606060', 2, [
        [x, y],
        [x + w, y + r() * 14 - 7],
      ])
    }
  })
  // Neutral coat. Vertex colour supplies the pigment, the map supplies the wear.
  const coat = pbr(21, 512, '#e6e6e2', 122, 0, 1.6, (l) => {
    const { c, r, s } = l
    speckle(l, 7000, 0.05)
    for (let i = 0; i < 26; i++) blob(c, s, r() * s, r() * s, 40 + r() * 100, 30 + r() * 80, '70,62,52', 0.14)
    for (let i = 0; i < 26; i++) {
      const x = r() * s,
        y = r() * s
      line(c, 'rgba(60,52,44,0.3)', 1, [
        [x, y],
        [x + r() * 60 - 30, y + r() * 60 - 30],
      ])
    }
    for (let i = 0; i < 20; i++) chip(l, r() * s, r() * s, 1.5 + r() * 3.5, r() * 22)
  })
  const deck = pbr(33, 1024, '#80603f', 178, 0, 2.6, (l) => {
    const { c, h, o, r, s } = l,
      n = 8,
      w = s / n
    for (let p = 0; p < n; p++) {
      c.fillStyle = r() < 0.5 ? `rgba(38,22,10,${r() * 0.34})` : `rgba(210,170,118,${r() * 0.22})`
      c.fillRect(p * w, 0, w, s)
      for (let i = 0; i < 70; i++) {
        const x = p * w + r() * w,
          k = 0.7 + r() * 1.8
        c.fillStyle = `rgba(36,20,9,${0.08 + r() * 0.2})`
        c.fillRect(x, 0, k, s)
        h.fillStyle = 'rgba(0,0,0,0.13)'
        h.fillRect(x, 0, k, s)
      }
      for (let i = 0; i < 3; i++) {
        const x = p * w + 22 + r() * (w - 44),
          y = r() * s
        blob(c, s, x, y, 9, 20, '34,17,7', 0.75)
        blob(h, s, x, y, 9, 20, '40,40,40', 0.6)
      }
      const joint = ((p * 5) % n) * w + 64
      for (const [x, y, dx, dy] of [
        [p * w, 0, 5, s],
        [p * w, joint, w, 5],
      ]) {
        c.fillStyle = '#190f08'
        c.fillRect(x, y, dx, dy)
        h.fillStyle = '#1c1c1c'
        h.fillRect(x, y, dx, dy)
        o.fillStyle = orm(90, 230, 0)
        o.fillRect(x, y, dx, dy)
      }
    }
    speckle(l, 9000, 0.06)
    // Forklift tyre scuffs polish two running tracks.
    for (let i = 0; i < 70; i++) {
      const x = s * ((i % 2 ? 0.27 : 0.73) + (r() - 0.5) * 0.14),
        y = r() * s,
        len = 90 + r() * 330,
        bend = (r() - 0.5) * 60,
        path = [
          [x, y],
          [x + bend * 0.3, y + len * 0.5],
          [x + bend, y + len],
        ]
      line(c, `rgba(17,14,12,${0.06 + r() * 0.12})`, 8 + r() * 22, path)
      line(o, orm(255, 128, 0, 0.22), 24, path)
    }
    // Screw lines sit on the steel cross members beneath.
    for (let row = 0; row < 8; row++) {
      const y = (row + 0.5) * w
      c.fillStyle = 'rgba(26,16,10,0.24)'
      c.fillRect(0, y - 7, s, 14)
      for (let p = 0; p < n * 2; p++) {
        const x = (p + 0.5) * (w / 2)
        for (const [ctx, color, k] of [
          [c, '#2a2522', 6.5],
          [c, '#77716a', 4.5],
          [h, '#3a3a3a', 6.5],
          [h, '#6c6c6c', 4],
          [o, orm(190, 110, 210), 5],
        ] as [Ctx, string, number][]) {
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.arc(x, y, k, 0, 7)
          ctx.fill()
        }
      }
    }
  })
  const timber = pbr(57, 512, '#bd9160', 208, 0, 2.4, (l) => {
    const { c, h, r, s } = l
    for (let b = 0; b < 4; b++) {
      c.fillStyle = r() < 0.5 ? `rgba(70,42,18,${r() * 0.3})` : `rgba(238,206,154,${r() * 0.3})`
      c.fillRect(0, (b * s) / 4, s, s / 4)
    }
    for (let i = 0; i < 230; i++) {
      const y = r() * s,
        k = 0.6 + r() * 1.7
      c.fillStyle = `rgba(82,48,20,${0.08 + r() * 0.22})`
      c.fillRect(0, y, s, k)
      h.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.16})`
      h.fillRect(0, y, s, k)
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * s,
        y = r() * s
      for (const k of [1.7, 1]) blob(c, s, x, y, 17 * k, 7 * k, k > 1 ? '104,62,28' : '40,20,8', 0.8)
      blob(h, s, x, y, 15, 7, '50,50,50', 0.6)
    }
    speckle(l, 5000, 0.07)
    for (let i = 0; i < 12; i++) blob(c, s, r() * s, r() * s, 60, 26, '58,48,40', 0.2)
    // Nail heads with a faint iron stain in the grain.
    for (const x of [0.05, 0.5, 0.95])
      for (let i = 0; i < 8; i++) {
        const px = x * s + (i % 2 ? 5 : -5),
          py = ((i + 0.5) * s) / 8
        blob(c, s, px, py, 15, 5, '52,34,24', 0.5)
        c.fillStyle = '#5d5a56'
        c.beginPath()
        c.arc(px, py, 2.6, 0, 7)
        c.fill()
      }
  })
  const film = (droplets: boolean) =>
    pbr(droplets ? 73 : 72, 512, '#ffffff', 40, 0, 1.5, (l) => {
      const { h, r, s } = l
      for (let i = 0; i < 90; i++) {
        const x = r() * s,
          y = r() * s,
          lean = 40 + r() * 120
        for (const ox of [-s, 0, s])
          line(h, r() < 0.5 ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.26)', 1.5 + r() * 7, [
            [x + ox, y],
            [x + ox + lean, y + 10 + r() * 34],
          ])
      }
      for (let i = 0; i < 4; i++) {
        h.fillStyle = 'rgba(255,255,255,0.42)'
        h.fillRect(0, i * 128 + r() * 30, s, 5)
      }
      if (droplets)
        for (let i = 0; i < 420; i++) {
          const k = 1.5 + r() * 4
          blob(h, s, r() * s, r() * s, k, k * 1.3, '255,255,255', 0.95)
        }
    })
  const wrapMaterial = (m: Maps, wet: boolean) => {
    const mat = new T.MeshPhysicalMaterial({
      color: wet ? 0xb4cdd4 : 0xe2eef2,
      normalMap: m.normalMap,
      normalScale: new T.Vector2(0.7, 0.7),
      roughness: wet ? 0.1 : 0.17,
      clearcoat: 0.7,
      clearcoatRoughness: wet ? 0.04 : 0.09,
      transparent: true,
      opacity: wet ? 0.1 : 0.07,
      depthWrite: false,
    })
    mat.onBeforeCompile = glaze
    return keep(mat)
  }
  const rubber = pbr(91, 256, '#222325', 216, 0, 1.7, (l) => {
    speckle(l, 8000, 0.09, 1.4)
    for (let i = 0; i < 12; i++) blob(l.c, l.s, l.r() * l.s, l.r() * l.s, 50, 30, '118,112,102', 0.12)
  })
  const concrete = pbr(12, 1024, '#83847f', 196, 0, 2, (l) => {
    const { c, h, o, r, s } = l
    for (let i = 0; i < 60; i++)
      blob(c, s, r() * s, r() * s, 60 + r() * 200, 50 + r() * 150, r() < 0.5 ? '176,176,168' : '58,58,56', 0.14)
    speckle(l, 26000, 0.085)
    for (let i = 0; i < 260; i++) {
      const x = r() * s,
        y = r() * s,
        k = 1 + r() * 2.4
      blob(c, s, x, y, k * 1.4, k * 1.4, '32,32,30', 0.6)
      blob(h, s, x, y, k * 1.4, k * 1.4, '20,20,20', 0.8)
    }
    for (let i = 0; i < 5; i++) {
      let x = r() * s,
        y = r() * s,
        a = r() * 7
      const path = [[x, y]]
      for (let j = 0; j < 22; j++) {
        a += (r() - 0.5) * 0.9
        path.push([(x += Math.cos(a) * 11), (y += Math.sin(a) * 11)])
      }
      line(c, 'rgba(38,38,36,0.55)', 1.4, path)
      line(h, '#444444', 1.6, path)
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * s,
        y = r() * s,
        k = 18 + r() * 62
      blob(c, s, x, y, k, k * 0.7, '26,24,21', 0.52)
      blob(o, s, x, y, k, k * 0.7, '245,72,0', 0.8)
    }
    for (let i = 0; i < 14; i++) {
      const x = r() * s,
        bend = r() * 60 - 30
      line(c, 'rgba(24,24,24,0.09)', 22, [
        [x, 0],
        [x + bend, s / 2],
        [x, s],
      ])
    }
    // Sawn expansion joints land on the tile boundary.
    for (const [x, y, w, d] of [
      [0, 0, s, 5],
      [0, 0, 5, s],
    ]) {
      c.fillStyle = '#2b2c2a'
      c.fillRect(x, y, w, d)
      h.fillStyle = '#1e1e1e'
      h.fillRect(x, y, w, d)
      o.fillStyle = orm(110, 220, 0)
      o.fillRect(x, y, w, d)
    }
  })
  const hazard = pbr(14, 256, '#e3a516', 150, 0, 1.4, (l) => {
    const { c, r, s } = l
    c.fillStyle = '#1a1c1d'
    for (let i = -s; i < s; i += 128) {
      c.beginPath()
      c.moveTo(i, 0)
      c.lineTo(i + 64, 0)
      c.lineTo(i + 64 + s, s)
      c.lineTo(i + s, s)
      c.fill()
    }
    speckle(l, 3000, 0.1)
    for (let i = 0; i < 26; i++) blob(c, s, r() * s, r() * s, 4 + r() * 16, 3 + r() * 9, '112,110,104', 0.6)
  })
  const zinc = pbr(16, 256, '#a7adaf', 104, 225, 1.1, (l) => {
    const { c, r, s } = l
    for (let i = 0; i < 40; i++)
      blob(c, s, r() * s, r() * s, 14 + r() * 34, 12 + r() * 26, r() < 0.5 ? '205,210,212' : '94,100,102', 0.24)
    speckle(l, 1500, 0.08)
    for (let i = 0; i < 9; i++) blob(c, s, r() * s, r() * s, 6 + r() * 12, 5 + r() * 9, '112,60,30', 0.4)
  })
  const iron = pbr(17, 256, '#34373a', 128, 190, 1.4, (l) => {
    const { c, r, s } = l
    speckle(l, 3000, 0.08)
    for (let i = 0; i < 60; i++) {
      const x = r() * s,
        y = r() * s
      line(c, 'rgba(178,182,184,0.24)', 1, [
        [x, y],
        [x + r() * 80, y + r() * 6 - 3],
      ])
    }
    for (let i = 0; i < 8; i++) blob(c, s, r() * s, r() * s, 12, 9, '102,52,26', 0.45)
  })
  const tread = pbr(18, 512, '#575c5e', 118, 205, 3, (l) => {
    const { c, h, r, s } = l
    speckle(l, 3500, 0.09)
    const n = 8,
      k = s / n
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        for (const [ctx, color] of [
          [c, 'rgba(178,184,186,0.4)'],
          [h, '#e4e4e4'],
        ] as [Ctx, string][]) {
          ctx.save()
          ctx.translate((x + 0.5) * k, (y + 0.5) * k)
          ctx.rotate((x + y) % 2 ? 0.785 : -0.785)
          ctx.fillStyle = color
          ctx.fillRect(-k * 0.34, -k * 0.075, k * 0.68, k * 0.15)
          ctx.restore()
        }
    for (let i = 0; i < 16; i++) blob(c, s, r() * s, r() * s, 60, 34, '56,34,22', 0.3)
  })
  const rust = pbr(19, 256, '#6d351b', 226, 40, 3.6, (l) => {
    const { c, h, o, r, s } = l
    for (let i = 0; i < 170; i++) {
      const x = r() * s,
        y = r() * s,
        k = 4 + r() * 22
      blob(c, s, x, y, k, k, r() < 0.5 ? '164,84,36' : '38,17,9', 0.5)
      blob(h, s, x, y, k, k * 0.7, r() < 0.5 ? '255,255,255' : '0,0,0', 0.34)
    }
    // Scale flakes away in places and leaves pitted bright metal.
    for (let i = 0; i < 26; i++) {
      const x = r() * s,
        y = r() * s,
        k = 2 + r() * 7
      blob(c, s, x, y, k, k * 0.6, '150,140,130', 0.55)
      blob(o, s, x, y, k, k * 0.6, '230,104,205', 0.85)
      blob(h, s, x, y, k, k * 0.6, '20,20,20', 0.5)
    }
  })
  // Perished rubber: chalky bloom and cracks running across the strip.
  const perished = pbr(43, 256, '#34322e', 232, 0, 3.2, (l) => {
    const { c, h, o, r, s } = l
    speckle(l, 4200, 0.09, 1.4)
    for (let i = 0; i < 24; i++) blob(c, s, r() * s, r() * s, 14 + r() * 38, 8 + r() * 22, '150,142,126', 0.2)
    for (let i = 0; i < 74; i++) {
      const x = r() * s,
        y = r() * s,
        len = 18 + r() * 90,
        path = Array.from({ length: 7 }, (_, n) => [x + (len * n) / 6, y + (r() - 0.5) * 9])
      for (const ox of [-s, 0]) {
        const at = path.map(([px, py]) => [px + ox, py])
        line(c, 'rgba(8,7,6,0.85)', 1 + r() * 2.2, at)
        line(h, 'rgba(0,0,0,0.75)', 1.4 + r() * 2.6, at)
        line(o, orm(80, 250, 0), 2, at)
      }
    }
  })
  // Raw side of torn board: open flutes and loose kraft fibre.
  const flute = pbr(44, 256, '#b58d5e', 226, 0, 3, (l) => {
    const { c, h, r, s } = l
    for (let i = 0; i < 32; i++) {
      c.fillStyle = 'rgba(74,46,22,0.34)'
      c.fillRect(i * 8, 0, 3, s)
      h.fillStyle = 'rgba(0,0,0,0.55)'
      h.fillRect(i * 8, 0, 4, s)
    }
    for (let i = 0; i < 260; i++) {
      const x = r() * s,
        y = r() * s
      line(c, r() < 0.6 ? 'rgba(236,206,160,0.5)' : 'rgba(70,42,20,0.4)', 0.8, [
        [x, y],
        [x + r() * 16 - 8, y + r() * 16 - 8],
      ])
    }
    speckle(l, 1800, 0.08)
  })
  /** Vertical runs fed from the top edge. Shared by rust weeping and dirty water. */
  const runs = (seed: number, rgb: string, count: number, top: number) =>
    paint(256, 512, (c, w, h) => {
      const r = random(seed)
      for (let i = 0; i < count; i++) {
        const x = w * (0.5 + (r() - 0.5) * (0.3 + r() * 0.56)),
          len = h * (0.18 + Math.pow(r(), 1.7) * 0.8),
          k = 1.5 + r() * 9
        for (const spread of [2.2, 1]) {
          const g = c.createLinearGradient(0, 0, 0, len)
          g.addColorStop(0, `rgba(${rgb},${top / spread})`)
          g.addColorStop(0.65, `rgba(${rgb},${(top * 0.5) / spread})`)
          g.addColorStop(1, `rgba(${rgb},0)`)
          c.fillStyle = g
          c.fillRect(x - (k * spread) / 2, 0, k * spread, len)
        }
        // Each run ends in a heavier bead.
        blob(c, 4096, x, len * 0.9, k * 0.8, k * 2.6, rgb, top * 0.6)
      }
    })
  const bleed = runs(41, '104,44,16', 34, 0.42),
    seepage = runs(42, '13,11,9', 40, 0.5)
  // Corrosion bloom around an opening. The centre stays clear so the daylight is never veiled.
  const scab = paint(256, 256, (c, w) => {
    const r = random(45),
      m = w / 2
    for (let i = 0; i < 150; i++) {
      const a = r() * Math.PI * 2,
        d = m * (0.24 + Math.pow(r(), 1.8) * 0.6),
        k = 5 + r() * 19 * (1.2 - d / m)
      blob(c, 4096, m + Math.cos(a) * d, m + Math.sin(a) * d, k, k * 0.8, r() < 0.6 ? '122,54,20' : '48,22,12', 0.6)
    }
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = '#000'
    c.beginPath()
    c.arc(m, m, m * 0.19, 0, 7)
    c.fill()
    c.globalCompositeOperation = 'source-over'
  })
  const ripple = pbr(23, 256, '#ffffff', 10, 0, 1.6, ({ h, r, s }) => {
    for (let i = 0; i < 150; i++) {
      const k = 16 + r() * 44
      blob(h, s, r() * s, r() * s, k, k * 0.7, r() < 0.5 ? '255,255,255' : '0,0,0', 0.2)
    }
  })
  /** Puddle coverage in metres: 1.78 across the deck, 1.0 along it. */
  const pool =
    (soft: number, grow: number, color: string, a: number): Paint =>
    (c, w, h) => {
      const r = random(29)
      c.fillStyle = color
      for (const [x, z, rx, rz] of [
        [0.49, 0.5, 0.4, 0.25],
        [0.3, 0.42, 0.24, 0.24],
        [0.68, 0.6, 0.3, 0.23],
        [0.95, 0.47, 0.34, 0.16],
        [1.24, 0.52, 0.27, 0.13],
        [1.46, 0.5, 0.15, 0.08],
      ])
        for (let i = 0; i < 9; i++) {
          const k = grow * (1 + soft * (i / 8 - 0.4)),
            p = r() * 6
          c.globalAlpha = a
          c.beginPath()
          for (let n = 0; n <= 40; n++) {
            const t = (n / 40) * Math.PI * 2,
              q = k * (1 + 0.055 * Math.sin(t * 3 + p) + 0.035 * Math.sin(t * 7 + p))
            c.lineTo(((x + Math.cos(t) * rx * q) / 1.78) * w, (z + Math.sin(t) * rz * q) * h)
          }
          c.fill()
        }
      c.globalAlpha = 1
    }
  const mask = canvas(512, 256)
  fill(mask.c, 512, '#000')
  pool(0.1, 1, '#fff', 0.5)(mask.c, 512, 256)
  const poolMask = texture(mask.el, false)
  const poolHalo = paint(512, 256, pool(0.35, 1.13, '#120a05', 0.11))
  const seep = paint(256, 256, (c, w) => {
    const r = random(31)
    for (let i = 0; i < 34; i++) {
      const t = (i / 34) * Math.PI * 2
      blob(c, 4096, w / 2 + Math.cos(t) * 68, w / 2 + Math.sin(t) * 74, 28 + r() * 24, 24 + r() * 24, '20,14,9', 0.42)
    }
    blob(c, 4096, w / 2, w / 2, 110, 116, '20,14,9', 0.85)
  })
  const halo = paint(128, 128, (c, w) => blob(c, 4096, w / 2, w / 2, 63, 63, '255,255,255', 1))
  const sky = paint(2048, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h),
      r = random(37)
    for (const [t, color] of [
      [0, '#2d6fae'],
      [0.36, '#78aed6'],
      [0.47, '#c4dbe6'],
      [0.505, '#f0e6d4'],
      [0.53, '#b2b7b8'],
      [1, '#84898a'],
    ] as [number, string][])
      g.addColorStop(t, color)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 90; i++) {
      const y = 120 + r() * 112,
        k = 40 + r() * 150
      blob(c, w, r() * w, y, k, 4 + r() * 13, '255,250,242', 0.3)
    }
  })
  const damp = (map: T.Texture, roughness = 0.22) => {
    const m = new T.MeshStandardMaterial({
      map,
      transparent: true,
      roughness,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    m.onBeforeCompile = enclose
    return keep(m)
  }
  const print = new T.MeshStandardMaterial({
    map: sheet(),
    roughness: 0.55,
    alphaTest: 0.35,
    alphaToCoverage: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  print.onBeforeCompile = enclose
  const dry = film(false),
    beaded = film(true)
  const soaked = solid(cartons(true))
  soaked.onBeforeCompile = capillary
  const paintwork = new T.MeshPhysicalMaterial({
    map: coat.map,
    normalMap: coat.normalMap,
    normalScale: new T.Vector2(0.22, 0.22),
    roughnessMap: coat.orm,
    metalnessMap: coat.orm,
    aoMap: coat.orm,
    roughness: 0.66,
    metalness: 1,
    vertexColors: true,
    clearcoat: 0.7,
    clearcoatRoughness: 0.14,
  })
  paintwork.onBeforeCompile = roadwear
  // Torn film folds on itself, so it is denser and brighter than the tensioned sleeve.
  const shred = new T.MeshPhysicalMaterial({
    color: 0xe9f3f6,
    normalMap: dry.normalMap,
    roughness: 0.11,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: T.DoubleSide,
  })
  shred.onBeforeCompile = glaze
  const puddle = new T.MeshPhysicalMaterial({
    color: 0x0a1114,
    roughness: 0.03,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  puddle.onBeforeCompile = glaze
  const gloss = (color: number, metalness: number, roughness: number) => {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness, vertexColors: true })
    m.onBeforeCompile = enclose
    return keep(m)
  }
  const steelMaterial = solid(steel)
  // The exterior skin and its stencils are hidden by the inner liner. At grazing angles,
  // multisampled edges and decal depth bias can still leak them into the interior view.
  const exteriorOnly = (source: T.MeshStandardMaterial) => {
    const m = source.clone()
    m.onBeforeCompile = exteriorContainer
    return keep(m)
  }
  const lib = {
    steel: steelMaterial,
    exteriorSteel: exteriorOnly(steelMaterial),
    exteriorPrint: exteriorOnly(print),
    coat: solid(coat),
    machine: solid(coat, { roughness: 0.68 }),
    deck: solid(deck),
    timber: solid(timber),
    carton: solid(cartons(false)),
    soaked,
    flute: solid(flute),
    rubber: solid(rubber),
    perished: solid(perished),
    paintwork: keep(paintwork),
    chrome: gloss(0xdde2e4, 1, 0.13),
    glass: gloss(0x25353d, 0.86, 0.05),
    shred: keep(shred),
    puddle: keep(puddle),
    bleed: damp(bleed, 0.88),
    scab: damp(scab, 0.92),
    seepage: damp(seepage),
    concrete: solid(concrete),
    hazard: solid(hazard),
    zinc: solid(zinc),
    iron: solid(iron),
    tread: solid(tread),
    rust: solid(rust, { side: T.DoubleSide }),
    wrap: wrapMaterial(dry, false),
    beaded: wrapMaterial(beaded, true),
    halo: damp(poolHalo),
    seep: damp(seep),
    print: keep(print),
    lamp: keep(new T.MeshBasicMaterial({ color: new T.Color().setRGB(3.2, 3.1, 2.8) })),
    sky: keep(new T.MeshBasicMaterial({ map: sky, side: T.BackSide, toneMapped: false, fog: false })),
    /** Raw maps for the effect materials, which carry per scene uniforms. */
    maps: { ripple: ripple.normalMap, pool: poolMask, glow: halo },
  }
  const textures = new Set<T.Texture>([
    ripple.map,
    ripple.normalMap,
    ripple.orm,
    dry.map,
    dry.orm,
    beaded.map,
    beaded.orm,
    poolMask,
    halo,
  ])
  for (const m of made) for (const v of Object.values(m)) if (v instanceof T.Texture) textures.add(v)
  return {
    lib,
    dispose() {
      textures.forEach((t) => t.dispose())
      made.forEach((m) => m.dispose())
      regions.clear()
    },
  }
}

let shared: ReturnType<typeof make> | undefined
let users = 0
export type Library = ReturnType<typeof make>['lib']
/** Borrow the singleton library. Each acquire needs one matching release. */
export function acquire(): Library {
  users++
  return (shared ??= make()).lib
}
/** Frees every canvas, texture and material once no world has borrowed them again this tick. */
export function release() {
  users = Math.max(0, users - 1)
  queueMicrotask(() => {
    if (users || !shared) return
    shared.dispose()
    shared = undefined
  })
}

/** Repaint only mutable atlas cells. The original CanvasTexture stays on the GPU. */
export function stamp(lib: Library, number: string, seal: string) {
  const map = lib.print.map!,
    canvas = map.image as HTMLCanvasElement
  const c = canvas.getContext('2d')!
  for (const [key, text] of [
    ['prefix', number.slice(0, 4)],
    ['number', number],
    ['seal', seal],
  ]) {
    const [u, v, r, t] = decal(key),
      w = (r - u) * canvas.width,
      h = (t - v) * canvas.height
    c.save()
    c.translate(u * canvas.width, (1 - t) * canvas.height)
    c.clearRect(0, 0, w, h)
    if (key === 'seal') {
      c.fillStyle = '#f5b718'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#b3261c'
      c.fillRect(0, 0, w, 16)
      c.fillRect(0, h - 16, w, 16)
      // A bright lower lip makes the serial read as moulded, not printed on.
      write(c, text, w / 2 + 2, h * 0.53 + 3, 104, '#ffe08c', w * 0.94)
      write(c, text, w / 2, h * 0.53, 104, '#0b0d0e', w * 0.94)
    } else write(c, text, w / 2, h * 0.54, h * 0.92, '#f4f0df', w * 0.96)
    c.restore()
  }
  map.needsUpdate = true
}
