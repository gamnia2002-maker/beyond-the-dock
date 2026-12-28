import * as T from 'three'
import type { QualityProfile } from '../contracts/types'
export function renderer(canvas: HTMLCanvasElement, camera: T.PerspectiveCamera) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  let lost = false
  function setup() {
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.08
  }
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    gl.setSize(innerWidth, innerHeight, false)
  }
  setup()
  resize()
  window.addEventListener('resize', resize)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    setup()
    resize()
    lost = false
  })
  return {
    draw(scene: T.Scene) {
      if (!lost) gl.render(scene, camera)
    },
    quality(q: QualityProfile) {
      gl.setPixelRatio(Math.min(devicePixelRatio, q.dpr))
      resize()
    },
  }
}
