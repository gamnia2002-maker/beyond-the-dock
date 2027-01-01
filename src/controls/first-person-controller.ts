import * as T from 'three'
import type { View } from './navigation'
import { walk } from './freeMovement'
import type { CollisionProxy } from '../contracts/types'
export class FirstPerson {
  axis = { x: 0, y: 0 }
  obstacles?: () => CollisionProxy[]
  disabled = false
  speedMultiplier = 1
  private release = () => {}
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
    this.release = () => {
      if (pointer !== -1 && el.hasPointerCapture?.(pointer)) el.releasePointerCapture(pointer)
      pointer = -1
    }
    el.onpointerdown = (e) => {
      if (this.disabled || pointer !== -1 || (e.pointerType !== 'mouse' && e.clientX < innerWidth / 2)) return
      el.setPointerCapture(e.pointerId)
      pointer = e.pointerId
      x = e.clientX
      y = e.clientY
      drag = false
    }
    el.onpointermove = (e) => {
      if (this.disabled || e.pointerId !== pointer) return
      if (!drag && Math.hypot(e.clientX - x, e.clientY - y) < 5) return
      drag = true
      this.rotate(e.clientX - x, e.clientY - y)
      x = e.clientX
      y = e.clientY
    }
    el.onpointercancel =
      el.onpointerup =
      el.onlostpointercapture =
        (e) => {
          if (pointer === e.pointerId) pointer = -1
        }
    window.addEventListener('keydown', (e) => {
      if (this.disabled || document.querySelector('dialog[open]') || e.target instanceof HTMLSelectElement)
        return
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
    if (instant || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      c.position.copy(this.target)
      c.quaternion.copy(this.aim)
      this.target = undefined
    }
    c.updateMatrixWorld()
  }
  cancel() {
    this.target = undefined
    this.release()
    this.keys.clear()
  }
  step(dt: number) {
    const axis = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const x = axis('d', 'arrowright') - axis('a', 'arrowleft'),
      y = axis('s', 'arrowdown') - axis('w', 'arrowup')
    if (this.disabled) return
    if (this.obstacles && !this.target) {
      const u = x + this.axis.x,
        v = y + this.axis.y,
        speed = (dt * 2.35 * this.speedMultiplier) / Math.max(1, Math.hypot(u, v))
      if (!u && !v) return
      const yaw = this.camera.rotation.y,
        a = Math.cos(yaw),
        b = Math.sin(yaw)
      const p = this.camera.position
      walk(p, (u * a + v * b) * speed, (v * a - u * b) * speed, this.obstacles())
      const outside = Math.abs(p.x) > 1.25 || p.z < -12.2
      p.y =
        1.62 -
        (outside
          ? 1.3 * (p.x >= 3.15 && p.x <= 4.75 ? T.MathUtils.clamp(-p.z / 3, 0, 1) : Number(p.z < 0))
          : 0)
      return
    }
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
