import { it, expect } from 'vitest'
import { FixedStep } from '../src/core/fixed-timestep'
import { DockMotion } from '../src/world/motion/motion-controller'
import { initial } from '../src/core/state-machine'
it('steps at 60 Hz with bounded catch-up', () => {
  for (const fps of [30, 60, 90, 144]) {
    let steps = 0
    const clock = new FixedStep()
    for (let i = 0; i < fps; i++) clock.advance(1 / fps, () => steps++)
    expect(steps).toBe(60)
    clock.advance(20, () => steps++)
    expect(steps).toBe(72)
  }
})
it('rests on floor, interlocks rods, stops at 135 and syncs ripple impacts', () => {
  const a = new DockMotion(initial('G02'))
  const step = () => a.step(1 / 60, () => {})
  a.start('open')
  step()
  expect(a.angle).toBe(0)
  a.start('cut')
  for (let i = 0; i < 70; i++) {
    const count = a.impacts
    step()
    expect(a.sealY).toBeGreaterThanOrEqual(0.095)
    if (a.impacts > count) expect(a.ripple).toBe(0)
  }
  expect(a.impacts).toBeGreaterThan(0)
  expect(a.velocity).toBe(0)
  expect(a.sealY).toBe(0.095)
  a.start('unlock')
  for (let i = 0; i < 40; i++) step()
  a.start('open')
  for (let i = 0; i < 200; i++) {
    const angle = a.angle
    step()
    expect(a.angle).toBeGreaterThanOrEqual(angle)
    expect(a.angle).toBeLessThanOrEqual(135)
  }
  expect(a.angle).toBe(135)
})
it('inserts before lifting, keeps hydraulics aligned and lands before release', () => {
  const a = new DockMotion(initial('G01'))
  a.angle = 135
  a.start('unload')
  const completed: number[] = []
  let lifted = false
  for (let i = 0; i < 3000; i++) {
    a.step(1 / 60, (_, n) => {
      expect(a.lift).toBe(0)
      completed.push(n!)
    })
    if (a.lift) {
      lifted = true
      expect(a.inserted).toBe(true)
    }
    if (a.phase === 6) expect(a.lift).toBe(0)
    expect(a.hydraulic).toBe(a.lift)
  }
  expect(lifted).toBe(true)
  expect(completed).toEqual(Array.from({ length: 12 }, (_, i) => i))
})

import { vi } from 'vitest'
import { PerspectiveCamera } from 'three'
import { DockWorld } from '../src/world/world-adapter-impl'
import { act, complete } from '../src/core/state-machine'
it('bounds the door sweep and places all delivered loads on the dock plane', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const s = initial('G02')
    act(s, 'inspect')
    for (const id of ['cut', 'unlock'] as const) {
      act(s, id)
      complete(s, id)
    }
    const w = new DockWorld(new PerspectiveCamera(), s)
    act(s, 'open')
    w.motion.start('open')
    const step = () => w.motion.step(1 / 60, (id, index) => complete(s, id, index))
    for (let i = 0; i < 50; i++) step()
    w.sync(s)
    expect(w.collisions()[0].max[2]).toBeGreaterThan(1.2)
    for (let i = 0; i < 60; i++) step()
    w.sync(s)
    const doors = w.collisions()
    expect(doors).toHaveLength(2)
    expect(doors[0].max[0]).toBeLessThan(-1)
    expect(doors[1].min[0]).toBeGreaterThan(1)
    act(s, 'unload')
    w.motion.start('unload')
    expect(w.collisions()[0].max[0]).toBe(4)
    for (let i = 0; i < 3000; i++) {
      step()
      if (w.motion.phase === 6 && w.motion.elapsed === 0) {
        w.sync(s)
        const p = s.pallets[w.motion.index]
        expect(w.entity(p.id)?.position.toArray()).toEqual(p.slot)
        expect(w.bounds(p.id)?.min.y).toBeCloseTo(0, 5)
      }
    }
    expect(s.pallets.every((p) => p.unloaded)).toBe(true)
    w.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})
