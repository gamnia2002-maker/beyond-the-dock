import * as T from 'three'
import type { QualityLevel, QualityProfile } from '../contracts/types'
import { AdaptiveQualityController } from './adaptiveQuality'
import { profiles } from './quality'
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
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    g: number,
    b: number,
  ) => {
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
  let warmed = false
  let env: T.WebGLRenderTarget | undefined
  function setup() {
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 0.98
  }
  function resize() {
    const width = Math.round(window.visualViewport?.width || innerWidth),
      height = Math.round(window.visualViewport?.height || innerHeight)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    gl.setSize(width, height, false)
  }
  const adaptive = new AdaptiveQualityController()
  function density(dpr: number) {
    gl.setPixelRatio(Math.min(devicePixelRatio, dpr))
    resize()
  }
  function onLost(e: Event) {
    e.preventDefault()
    lost = true
    warmed = false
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

  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  return {
    resize,
    prepare(scene: T.Scene) {
      env ??= surroundings(gl)
      scene.environment = env.texture
    },
    compile: (scene: T.Scene) => compileScene(gl, scene, camera),
    get available() {
      return !lost && warmed && !gl.getContext().isContextLost()
    },
    memory: () => ({ ...gl.info.memory }),
    draw(scene: T.Scene) {
      if (lost) return
      // Built on first use and again after a context loss, since target contents do not survive one.
      env ??= surroundings(gl)
      scene.environment = env.texture
      // Upload every pooled variant once, before the first presented frame. Use one
      // scissored pixel to avoid shading a second full screen on mobile.
      if (!warmed) {
        const hidden: T.Object3D[] = [],
          culled: T.Object3D[] = []
        scene.traverse((o) => {
          if (!o.visible) {
            hidden.push(o)
            o.visible = true
          }
          if (o.frustumCulled) {
            culled.push(o)
            o.frustumCulled = false
          }
        })
        try {
          gl.setScissor(0, 0, 1, 1)
          gl.setScissorTest(true)
          gl.render(scene, camera)
          warmed = true
        } finally {
          gl.setScissorTest(false)
          hidden.forEach((o) => (o.visible = false))
          culled.forEach((o) => (o.frustumCulled = true))
        }
      }
      gl.toneMappingExposure = adaptive.getClampedExposure(
        scene.userData.luminance ?? 0.18,
        scene.userData.exposure ?? 1,
        scene.userData.lightingPreset !== 'night',
      )
      gl.render(scene, camera)
    },
    /** Player choice. It also sets the ceiling that frame timing can recover to. */
    quality(q: QualityProfile) {
      const level = (Object.keys(profiles) as QualityLevel[]).find((k) => profiles[k] === q)
      if (level) adaptive.setPreset(level)
      density(q.dpr)
    },
    /** Resolution, shadow size and particle share currently in effect. */
    get profile() {
      return adaptive.currentProfile
    },
    /** Feed one display interval. Returns the new profile only when the tier changes. */
    recordFrame(ms: number) {
      if (lost || !warmed) return
      const before = adaptive.currentProfile,
        next = adaptive.recordFrame(ms)
      if (next === before) return
      density(next.dpr)
      return next
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      env?.dispose()
      env = undefined
      gl.dispose()
    },
  }
}

// A failure here is recoverable. The first draw still warms all pooled variants.
export async function compileScene(
  gl: Pick<T.WebGLRenderer, 'compileAsync' | 'extensions'>,
  scene: T.Scene,
  camera: T.Camera,
) {
  try {
    if (!gl.extensions.has('KHR_parallel_shader_compile') || !gl.compileAsync) return false
    await gl.compileAsync(scene, camera)
    return true
  } catch {
    return false
  }
}
