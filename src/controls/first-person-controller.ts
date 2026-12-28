import * as T from 'three'
import type { View } from './navigation'
export class FirstPerson {
  private target?: T.Vector3
  private aim = new T.Quaternion()
  private keys = new Set<string>()
  constructor(
    private camera: T.PerspectiveCamera,
    el: HTMLCanvasElement,
  ) {
    camera.rotation.order = 'YXZ'
    let pointer = -1,
      x = 0,
      y = 0,
      drag = false
    el.onpointerdown = (e) => {
      if (pointer !== -1) return
      el.setPointerCapture(e.pointerId)
      pointer = e.pointerId
      x = e.clientX
      y = e.clientY
      drag = false
    }
    el.onpointermove = (e) => {
      if (e.pointerId !== pointer) return
      if (!drag && Math.hypot(e.clientX - x, e.clientY - y) < 5) return
      drag = true
      this.rotate(e.clientX - x, e.clientY - y)
      x = e.clientX
      y = e.clientY
    }
    el.onlostpointercapture = (e) => {
      if (pointer === e.pointerId) pointer = -1
    }
    window.addEventListener('keydown', (e) => {
      if (document.querySelector('dialog[open]') || e.target instanceof HTMLSelectElement) return
      this.keys.add(e.key.toLowerCase())
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()))
    window.addEventListener('blur', () => this.keys.clear())
  }
  private rotate(x: number, y: number) {
    const r = this.camera.rotation
    r.y -= x * 0.004
    r.x = T.MathUtils.clamp(r.x - y * 0.004, -1.54, 1.54)
    r.z = 0
    this.aim.copy(this.camera.quaternion)
  }
  move([pos, to]: View, instant = false) {
    const c = this.camera
    this.target = new T.Vector3(...pos)
    this.aim.setFromRotationMatrix(new T.Matrix4().lookAt(this.target, new T.Vector3(...to), c.up))
    if (instant) {
      c.position.copy(this.target)
      c.quaternion.copy(this.aim)
      this.target = undefined
    }
    c.updateMatrixWorld()
  }
  cancel() {
    this.target = undefined
    this.keys.clear()
  }
  step(dt: number) {
    const axis = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const x = axis('d', 'arrowright') - axis('a', 'arrowleft'),
      y = axis('s', 'arrowdown') - axis('w', 'arrowup')
    if (x || y) this.rotate(x * dt * 340, y * dt * 340)
    if (!this.target) return
    const t = 1 - Math.exp(-dt * 10)
    this.camera.position.lerp(this.target, t)
    this.camera.quaternion.slerp(this.aim, t)
    if (this.camera.position.distanceTo(this.target) < 0.001) {
      this.camera.position.copy(this.target)
      this.camera.quaternion.copy(this.aim)
      this.target = undefined
    }
  }
}
