import { Box3, Ray, Vector3, type PerspectiveCamera } from 'three'
import type { CollisionProxy, GameState, XYZ } from '../contracts/types'
import { next } from '../core/state-machine'
const box = (x: number, z: number, X: number, Z: number, h = 3): CollisionProxy => ({
  min: [x, -1.3, z],
  max: [X, h, Z],
})
export function proxies(s: GameState, moving = false) {
  const walls = [
    box(-10, -21, -7, 20),
    box(7, -21, 10, 20),
    box(-9, 16, 9, 20),
    box(-9, -21, 9, -17),
    box(-9, -0.65, -1.34, 0.1),
    box(1.34, -0.65, 3.15, 0.1),
    box(4.75, -0.65, 7, 0.1),
    box(3.09, -2.95, 3.15, 0),
    box(4.75, -2.95, 4.81, 0),
    box(-1.25, -12.22, -1.11, 0.08),
    box(1.11, -12.22, 1.25, 0.08),
    box(-1.25, -12.3, 1.25, -12.03),
    box(-1.32, -15.15, 1.32, -12.2),
    box(-5.74, 2.6, -4.26, 6.55),
  ]
  for (const side of [-1, 1]) {
    const x = side * 3
    walls.push(box(x - 0.21, 0.98, x + 0.21, 1.42))
    for (const b of [2.44, 5.2]) walls.push(box(side * b - 0.14, 0.51, side * b + 0.14, 0.79, 1.04))
  }
  if (moving) walls.push(box(-7, -18, 7, 1.65))
  if (s.pending === 'unload') walls.push(box(-4.25, -15.5, 4.25, 14.5))
  if (s.pending === 'open') walls.push(box(-2.2, -0.1, 2.2, 1.48))
  else if (!s.events.some((e) => e.id === 'open')) walls.push(box(-1.23, -0.12, 1.23, 0.21))
  else
    for (const sign of [-1, 1])
      for (let i = 0; i <= 8; i++) {
        const x = sign * (1.17 + 0.105 * i),
          z = 0.11 * i
        walls.push(box(x - 0.14, z - 0.12, x + 0.14, z + 0.12))
      }
  for (const p of s.pallets) {
    const [x, , z] = p.unloaded ? p.slot : p.origin
    const shifted = s.incident?.affected.pallet_shifted?.includes(p.id)
    const w = p.unloaded ? 0.61 : s.incident ? 0.4 : 0.5,
      d = p.unloaded ? 0.5 : 0.61
    walls.push(
      box(
        x - w - (shifted && !p.unloaded && x > 0 ? 0.08 : 0),
        z - d,
        x + w + (shifted && !p.unloaded && x < 0 ? 0.08 : 0),
        z + d + (shifted ? 0.13 : 0),
        1.26,
      ),
    )
  }
  return walls
}
/** Vertical capsule on flat ground. Project its spine onto each overlapping box. */
export function walk(p: Vector3, dx: number, dz: number, walls: CollisionProxy[], radius = 0.215) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.5)))
  for (let i = 0; i < steps; i++)
    for (const axis of ['x', 'z'] as const) {
      const before = p[axis]
      p[axis] += (axis === 'x' ? dx : dz) / steps
      if (
        walls.some(
          ({ min: a, max: b }) =>
            b[1] > 0 &&
            a[1] < 1.82 &&
            Math.max(a[0] - p.x, 0, p.x - b[0]) ** 2 + Math.max(a[2] - p.z, 0, p.z - b[2]) ** 2 < radius ** 2,
        )
      )
        p[axis] = before
    }
}
export function reachable(
  eye: Vector3,
  forward: Vector3,
  target: XYZ,
  range: number,
  walls: CollisionProxy[],
) {
  const dir = new Vector3(...target).sub(eye),
    distance = dir.length()
  if (distance > range || dir.angleTo(forward) > 0.72) return false
  const ray = new Ray(eye, dir.normalize()),
    hit = new Vector3()
  return !walls.some(
    (b) =>
      ray.intersectBox(new Box3(new Vector3(...b.min), new Vector3(...b.max)), hit) &&
      eye.distanceTo(hit) < distance - 0.015,
  )
}
export function context(s: GameState, c: PerspectiveCamera, moving = false) {
  if (moving || s.pending || s.pod) return ''
  const forward = c.getWorldDirection(new Vector3()),
    walls = proxies(s)
  const can = (pos: XYZ, d: number) => reachable(c.position, forward, pos, d, walls)
  if (s.stage === 'tally_and_inspection') {
    for (const p of s.pallets) {
      const [x, , z] = p.slot
      if (!s.tally.includes(p.id) && can([x - Math.sign(x) * 0.63, 0.84, z], 2.7)) return p.id
    }
    return ''
  }
  const id = next(s)
  if (id === 'sign' || !id) return ''
  if (id === 'unload') return c.position.z > 1.8 && can([0, 1.25, 0.35], 4.6) ? id : ''
  if (id === 'open' && c.position.z < 1.8) return ''
  return c.position.z > 0.22 && can([0.34, 1.16, 0.28], id === 'open' ? 3.8 : id === 'inspect' ? 2.6 : 1.65)
    ? id
    : ''
}

/** Each control owns one pointer, so releasing the shutter never interrupts steering. */
export function joystick(el: HTMLElement, axis: { x: number; y: number }) {
  let owner: number | undefined,
    /** Touch.identifier of the owning finger. Its relation to pointerId is not specified. */
    finger: number | undefined,
    byTouch = false,
    pressed = { x: 0, y: 0 },
    /** Press that arrived while the stick was held. It counts only if the old finger proves to be gone. */
    waiting: PointerEvent | undefined
  const knob = el.firstElementChild as HTMLElement
  const reset = () => {
    const id = owner
    owner = finger = waiting = undefined
    axis.x = axis.y = 0
    knob.style.transform = ''
    try {
      if (id !== undefined && el.hasPointerCapture?.(id)) el.releasePointerCapture(id)
    } catch {
      // The pointer ended first, so there is nothing left to release.
    }
  }
  const drag = (e: PointerEvent) => {
    if (e.pointerId !== owner) return
    // A mouse that moves with no button held was released where the page could not see it.
    if (e.pointerType === 'mouse' && e.buttons === 0) return reset()
    const b = el.getBoundingClientRect(),
      x = e.clientX - b.left - b.width / 2,
      y = e.clientY - b.top - b.height / 2
    const radius = b.width * 0.31,
      n = Math.max(radius, Math.hypot(x, y))
    axis.x = x / n
    axis.y = y / n
    knob.style.transform = 'translate(' + radius * axis.x + 'px,' + radius * axis.y + 'px)'
  }
  const press = (e: PointerEvent) => {
    owner = e.pointerId
    finger = undefined
    byTouch = e.pointerType === 'touch'
    pressed = { x: e.clientX, y: e.clientY }
    waiting = undefined
    try {
      el.setPointerCapture(owner)
    } catch {
      // Without capture the window listeners and touch tracking still end the hold.
    }
    drag(e)
  }
  el.onpointerdown = (e) => {
    if (owner === undefined) return press(e)
    // A second finger on the stick must not steal it, but a press whose predecessor vanished must recover.
    if (!byTouch) return press(e)
    waiting = e
  }
  el.onpointermove = drag
  const end = (e: PointerEvent) => {
    if (owner !== undefined && e.pointerId === owner) reset()
    else if (waiting && e.pointerId === waiting.pointerId) waiting = undefined
  }
  el.onpointercancel = el.onpointerup = end
  el.onlostpointercapture = (e) => {
    if (owner !== undefined && e.pointerId === owner) reset()
  }

  const ids = (list: TouchList | undefined) => Array.from(list ?? [], (t) => t.identifier)
  const onTouchStart = (e: TouchEvent) => {
    if (owner === undefined || !byTouch) return
    const active = ids(e.touches),
      changed = ids(e.changedTouches)
    if (finger === undefined) {
      // The touchstart that follows the owning pointerdown names the owning finger.
      const onStick = e.target instanceof Node && el.contains(e.target)
      const near = Array.from(e.changedTouches).find(
        (t) => Math.hypot(t.clientX - pressed.x, t.clientY - pressed.y) < 2,
      )
      if (near) finger = near.identifier
      else if (onStick && changed.length === 1 && !waiting) finger = changed[0]
      if (finger !== undefined && !waiting) return
    }
    // A touch identifier is never reused while its touch is still on the glass, so a new touch that
    // carries the owner's identifier proves the owner's release was lost.
    const ownerGone =
      finger !== undefined && (!active.includes(finger) || changed.includes(finger))
    if (!ownerGone) {
      waiting = undefined
      return
    }
    // The owning finger is no longer on the glass, so its release was lost. Recover.
    const next = waiting
    reset()
    if (next) press(next)
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (owner === undefined || !byTouch) return
    const changed = ids(e.changedTouches)
    if (finger !== undefined) {
      if (changed.includes(finger)) reset()
      return
    }
    // Owner finger not identified yet: if no touch remains on the glass, nothing can still hold the stick.
    if (ids(e.touches).length === 0) reset()
  }
  const prevent = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault()
  }
  el.addEventListener?.('touchstart', prevent, { passive: false })
  el.addEventListener?.('touchmove', prevent, { passive: false })

  const win = typeof window !== 'undefined' ? window : undefined
  // Safety net: a release delivered to another element, or swallowed by a gesture, still ends the hold.
  win?.addEventListener?.('pointerup', end, true)
  win?.addEventListener?.('pointercancel', end, true)
  win?.addEventListener?.('touchstart', onTouchStart, true)
  win?.addEventListener?.('touchend', onTouchEnd, true)
  win?.addEventListener?.('touchcancel', onTouchEnd, true)
  const leave = () => reset()
  win?.addEventListener?.('blur', leave)
  win?.addEventListener?.('pagehide', leave)
  if (typeof document !== 'undefined')
    document.addEventListener?.('visibilitychange', () => {
      if (document.hidden) reset()
    })
  return reset
}
