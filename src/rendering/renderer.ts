import * as T from 'three'
import type { QualityProfile } from '../contracts/types'
/** Prefiltered dock surroundings: sky dome, warm sun, LED strips, canopy and dark apron. */
function surroundings(gl: T.WebGLRenderer) {
  const room = new T.Scene(),
    dome = new T.SphereGeometry(20, 48, 32),
    p = dome.attributes.position,
    tones = new Float32Array(p.count * 3),
    zenith = new T.Color().setRGB(0.34, 0.56, 0.92),
    horizon = new T.Color().setRGB(1.15, 1.06, 0.92),
    ground = new T.Color().setRGB(0.15, 0.145, 0.135),
    c = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 20
    if (y > 0) c.copy(horizon).lerp(zenith, Math.min(1, y * 2.2))
    else c.copy(horizon).lerp(ground, Math.min(1, -y * 9))
    tones.set([c.r, c.g, c.b], i * 3)
  }
  dome.setAttribute('color', new T.BufferAttribute(tones, 3))
  room.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })))
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, r: number, g: number, b: number) => {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshBasicMaterial({ color: new T.Color().setRGB(r, g, b) }),
    )
    m.position.set(x, y, z)
    room.add(m)
  }
  block(-9, 2, 2, 0.4, 8, 16, 0.2, 0.22, 0.23)
  block(-2, 6.6, 9, 13, 0.2, 9, 0.13, 0.14, 0.15)
  for (const x of [-6, -2, 2]) block(x, 6.2, 8, 2.6, 0.08, 0.5, 14, 13.6, 12.4)
  block(7.6, 9.7, 11.9, 1.5, 1.5, 1.5, 60, 49, 34)
  for (const x of [-7, 0, 7]) block(x, 1, -13, 5, 3, 2, 0.12, 0.17, 0.19)
  const pmrem = new T.PMREMGenerator(gl),
    target = pmrem.fromScene(room, 0.02, 0.1, 40)
  pmrem.dispose()
  room.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.geometry.dispose()
    o.material.dispose()
  })
  return target
}
export function renderer(canvas: HTMLCanvasElement, camera: T.PerspectiveCamera) {
  const gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  let lost = false
  let env: T.WebGLRenderTarget | undefined
  function setup() {
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 0.98
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    gl.setSize(innerWidth, innerHeight, false)
  }
  function onLost(e: Event) {
    e.preventDefault()
    lost = true
    env?.dispose()
    env = undefined
  }
  function onRestored() {
    setup()
    resize()
    lost = false
  }
  setup()
  resize()
  window.addEventListener('resize', resize)
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  return {
    draw(scene: T.Scene) {
      if (lost) return
      // Built on first use and again after a context loss, since target contents do not survive one.
      env ??= surroundings(gl)
      scene.environment = env.texture
      gl.render(scene, camera)
    },
    quality(q: QualityProfile) {
      gl.setPixelRatio(Math.min(devicePixelRatio, q.dpr))
      resize()
    },
    dispose() {
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      env?.dispose()
      env = undefined
      gl.dispose()
    },
  }
}
