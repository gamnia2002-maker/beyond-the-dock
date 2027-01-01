import { afterEach, describe, expect, it, vi } from 'vitest'
import { joystick } from '../src/controls/freeMovement'

type Handler = (e: any) => void
class Target {
  listeners = new Map<string, Handler[]>()
  addEventListener(type: string, fn: Handler) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn])
  }
  fire(type: string, e: any) {
    for (const fn of this.listeners.get(type) ?? []) fn(e)
  }
}

function setup() {
  const win = new Target()
  const doc = Object.assign(new Target(), { hidden: false })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('Node', class {})
  const captured = new Set<number>()
  const stick = Object.assign(new Target(), {
    firstElementChild: { style: { transform: '' } },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    contains: () => true,
  }) as any
  const axis = { x: 0, y: 0 }
  const reset = joystick(stick, axis)
  const pointer = (pointerId: number, clientX: number, clientY: number, pointerType = 'touch') =>
    ({ pointerId, clientX, clientY, pointerType, target: stick }) as any
  const touch = (id: number, x: number, y: number) => ({ identifier: id, clientX: x, clientY: y })
  const touchEvent = (changed: any[], active: any[], target: any = stick) => ({ changedTouches: changed, touches: active, target, cancelable: true, preventDefault() {} })
  return { win, doc, stick, axis, reset, pointer, touch, touchEvent }
}

afterEach(() => vi.unstubAllGlobals())

describe('joystick reset paths', () => {
  it('ignores other pointers and resets on cancel or lost capture of its own pointer', () => {
    const { win, stick, axis, pointer } = setup()
    stick.onpointerdown(pointer(1, 50, 10))
    stick.onpointerdown(pointer(2, 60, 60))
    expect(axis.y).toBe(-1)
    win.fire('pointerup', pointer(2, 60, 60))
    expect(axis.y).toBe(-1)
    stick.onpointercancel(pointer(1, 50, 10))
    expect(axis).toEqual({ x: 0, y: 0 })
    stick.onpointerdown(pointer(3, 90, 50))
    expect(axis.x).toBe(1)
    stick.onlostpointercapture(pointer(3, 90, 50))
    expect(axis).toEqual({ x: 0, y: 0 })
  })

  it('resets when the owning pointer is released on another element', () => {
    const { win, stick, axis, pointer } = setup()
    stick.onpointerdown(pointer(1, 50, 10))
    win.fire('pointerup', { ...pointer(1, 700, 30), target: {} })
    expect(axis).toEqual({ x: 0, y: 0 })
    expect(stick.firstElementChild.style.transform).toBe('')
  })

  it('resets on touchcancel of the owning finger even while another finger stays down', () => {
    const { win, stick, axis, pointer, touch, touchEvent } = setup()
    stick.onpointerdown(pointer(1, 50, 10))
    win.fire('touchstart', touchEvent([touch(7, 50, 10)], [touch(7, 50, 10)]))
    win.fire('touchstart', touchEvent([touch(8, 600, 150)], [touch(7, 50, 10), touch(8, 600, 150)], {}))
    win.fire('touchcancel', touchEvent([touch(7, 50, 10)], [touch(8, 600, 150)]))
    expect(axis).toEqual({ x: 0, y: 0 })
  })

  it('lets a new press take over when the previous release never arrived, but not while the owner is down', () => {
    const { win, stick, axis, pointer, touch, touchEvent } = setup()
    stick.onpointerdown(pointer(1, 50, 10))
    win.fire('touchstart', touchEvent([touch(7, 50, 10)], [touch(7, 50, 10)]))
    // Second finger lands while the owner is still down: ignored.
    stick.onpointerdown(pointer(2, 70, 70))
    win.fire('touchstart', touchEvent([touch(8, 70, 70)], [touch(7, 50, 10), touch(8, 70, 70)]))
    expect(axis.y).toBe(-1)
    stick.onpointerup(pointer(2, 70, 70))
    expect(axis.y).toBe(-1)
    // Owner release is lost, then the same touch identifier starts again elsewhere.
    win.fire('touchstart', touchEvent([touch(7, 600, 150)], [touch(7, 600, 150)], {}))
    expect(axis).toEqual({ x: 0, y: 0 })
  })

  it('resets on blur and when the page is hidden', () => {
    const { win, doc, stick, axis, pointer } = setup()
    stick.onpointerdown(pointer(1, 50, 10))
    win.fire('blur', {})
    expect(axis).toEqual({ x: 0, y: 0 })
    stick.onpointerdown(pointer(2, 50, 10))
    doc.hidden = true
    doc.fire('visibilitychange', {})
    expect(axis).toEqual({ x: 0, y: 0 })
  })
})
