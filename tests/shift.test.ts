import { expect, it, vi } from 'vitest'
import { PerspectiveCamera, Vector3, Mesh, Points } from 'three'
import { arrival, generateIncident } from '../src/core/incidentGenerator'
import { anomalies, receiptRules, targets, type Anomaly } from '../src/core/incidentRules'
import { ShiftManager } from '../src/core/shiftManager'
import { TruckLifecycle } from '../src/core/truckLifecycle'
import { act, complete } from '../src/core/state-machine'
import { report } from '../src/gameplay/scoring'
import { capture } from '../src/evidence/evidence-scorer'
import { context, proxies, reachable, walk } from '../src/controls/freeMovement'
import { Archive, lowQuota } from '../src/storage/indexeddb'
import { DockWorld } from '../src/world/world-adapter-impl'
import { truckPose, wheelRadius } from '../src/world/truckMotion'
import { DockMotion } from '../src/world/motion/motion-controller'
import type { GameState, PodDecision, XYZ } from '../src/contracts/types'
import { messages } from '../src/ui/i18n'

const make = (keys: Anomaly[] = []) => arrival(generateIncident(145, 1, keys))
function open(s: GameState) {
  act(s, 'inspect')
  for (const a of ['cut', 'unlock', 'open'] as const) {
    act(s, a)
    complete(s, a)
  }
}
it('reproduces versioned cases and covers 10,000 consecutive seeds', () => {
  expect(generateIncident(213)).toEqual(generateIncident(213))
  expect(generateIncident(213, 2)).not.toEqual(generateIncident(213))
  const counts = [0, 0, 0, 0],
    seen = new Set(),
    sizes = new Set()
  for (let seed = 0; seed < 10000; seed++) {
    const c = generateIncident(seed)
    counts[Math.min(c.anomalies.length, 3)]++
    c.anomalies.forEach((k) => seen.add(k))
    if (c.anomalies.includes('shortage')) sizes.add(c.count)
    if (
      c.anomalies.includes('seal_mismatch') === (c.seal === c.manifest.seal) ||
      c.manifest.pallets !== 12 ||
      c.manifest.number !== c.number ||
      c.anomalies.includes('shortage') !== c.count < 12 ||
      new Set(c.anomalies).size !== c.anomalies.length ||
      Object.values(c.affected)
        .flat()
        .some((id) => Number(id.slice(1)) > c.count)
    )
      throw Error(String(seed))
  }
  expect(counts).toEqual([1800, 4500, 2700, 1000])
  expect(seen).toEqual(new Set(anomalies))
  expect(sizes).toEqual(new Set([10, 11]))
})
it('completes real forklift callbacks at the actual shortage count', () => {
  for (const count of [10, 11]) {
    const s = arrival({ ...generateIncident(12, 1, ['shortage']), count })
    open(s)
    act(s, 'unload')
    const motion = new DockMotion(s)
    for (let i = 0; i < 3000; i++) motion.step(1 / 60, (a, n) => complete(s, a, n))
    expect(motion.index).toBe(count)
    expect(motion.active).toBeUndefined()
    expect(s.stage).toBe('tally_and_inspection')
    expect(s.pallets).toHaveLength(count)
  }
})
it('uses a sliding capsule at the doors, inside the aisle, beside cargo and around vehicles', () => {
  const s = make(),
    p = new Vector3(0, 1.62, 2)
  walk(p, 0, -10, proxies(s))
  expect(p.z).toBeGreaterThan(0.4)
  open(s)
  walk(p, 0, -4, proxies(s))
  expect(p.z).toBeLessThan(-3)
  walk(p, 2, 0, proxies(s))
  expect(p.x).toBeLessThan(0.2)
  p.x = 0
  walk(p, 0, -16, proxies(s))
  expect(p.z).toBeGreaterThan(-12.03)
  expect(p.z).toBeLessThan(-11)
  walk(p, 7, 0, proxies(s))
  expect(p.x).toBeLessThan(1)
  p.set(5, 1.62, 4)
  act(s, 'unload')
  walk(p, -8, 0, proxies(s))
  expect(p.x).toBeGreaterThan(4.25)
  walk(p, 0, -10, proxies(s, true))
  expect(p.z).toBeGreaterThan(1.65)
  s.pallets.forEach((_, i) => complete(s, 'unload', i))
  p.set(0, 1.62, 3)
  walk(p, 6, 0, proxies(s))
  expect(p.x).toBeLessThan(2.4)
  expect(p.x).toBeGreaterThan(2)
})
it('requires distance, sightline, direction and a live action stage', () => {
  const s = make(),
    cam = new PerspectiveCamera()
  cam.position.set(0.34, 1.62, 1)
  cam.lookAt(0.34, 1.16, 0.28)
  expect(context(s, cam)).toBe('inspect')
  act(s, 'inspect')
  expect(context(s, cam)).toBe('cut')
  expect(context(s, cam, true)).toBe('')
  const eye = new Vector3(0, 1, 2),
    dir = new Vector3(0, 0, -1),
    pos: XYZ = [0, 1, 0]
  expect(reachable(eye, dir, pos, 1, [])).toBe(false)
  expect(reachable(eye, dir, pos, 3, [{ min: [-1, 0, 0.8], max: [1, 3, 1] }])).toBe(false)
  expect(reachable(eye, dir.negate(), pos, 3, [])).toBe(false)
  act(s, 'cut')
  expect(context(s, cam)).toBe('')
})
function documented(keys: Anomaly[], handover: boolean) {
  const s = make(keys),
    c = s.incident!
  c.eirApplicable = handover
  const { pod, eir } = receiptRules(c)
  s.tally = s.pallets.map((p) => p.id)
  s.photos = targets(c).map((t) => ({
    stage: t.stages[0],
    timestamp: 0,
    grade: 'A',
    delta: t.weight,
    hits: [t.id],
  }))
  const d: PodDecision = {
    type: pod.length ? 'qualified' : 'clean',
    record: { exceptions: pod, actual: c.count, expected: 12, affected: c.affected, seal: c.seal },
    eir: eir ? { exceptions: eir, seal: c.seal } : undefined,
  }
  return { s, d }
}
it('allows 100 on normal and every defect with and without equipment interchange', () => {
  for (const k of [[], ...anomalies.map((k) => [k]), [...anomalies]])
    for (const handover of [true, false]) {
      const { s, d } = documented(k, handover)
      expect(report(s, d)).toMatchObject({ score: 100, criticalMisses: 0 })
      delete d.eir
      expect(report(s, d).score).toBe(handover ? 92 : 100)
    }
})
it('does not infer equipment damage from wet or shifted cargo or accept a photo instead of a tally', () => {
  const { s, d } = documented(
    ['water_ingress', 'shortage', 'pallet_shifted', 'seal_mismatch', 'side_perforation'],
    true,
  )
  expect(d.eir!.exceptions.sort()).toEqual(['seal_mismatch', 'side_perforation'])
  expect(d.record!.exceptions).not.toContain('side_perforation')
  s.tally.pop()
  expect(report(s, d).breakdown.pod).toBe(0)
  s.tally = s.pallets.map((p) => p.id)
  d.record!.seal = s.incident!.manifest.seal
  expect(report(s, d).criticalMisses).toBeGreaterThan(0)
  d.record!.seal = s.incident!.seal
  d.record!.affected = {}
  expect(report(s, d).breakdown.pod).toBe(0)
})
it('settles only once across reload and preserves points after streak breaks', () => {
  let h = new ShiftManager()
  for (const [i, score, misses, streak] of [
    [1, 90, 0, 1],
    [2, 100, 0, 2],
    [3, 99, 1, 0],
    [4, 89, 0, 0],
    [5, 96, 0, 1],
  ]) {
    expect(h.settle(i, score, misses)).toBe(true)
    h = Object.assign(new ShiftManager(), JSON.parse(JSON.stringify(h)))
    expect(h.settle(i, score, misses)).toBe(false)
    expect(h.streak).toBe(streak)
    h.next()
  }
  expect(h.total).toBe(474)
  expect(h.processed).toBe(5)
})
it('requires clearance, prevents duplicate departures and keeps wheels tied to signed travel', () => {
  const life = new TruckLifecycle()
  expect(life.release(false, true)).toBe(false)
  expect(life.release(true, false)).toBe(false)
  const events: string[] = []
  const step = (dt: number) =>
    life.step(
      dt,
      () => events.push('exit'),
      () => events.push('dock'),
    )
  expect(life.release(true, true)).toBe(true)
  expect(life.release(true, true)).toBe(false)
  step(7.99)
  expect(events).toEqual([])
  step(0.01)
  expect(life.phase).toBe('arriving')
  expect(events).toEqual(['exit'])
  expect(life.release(true, true)).toBe(false)
  step(8)
  expect(events).toEqual(['exit', 'dock'])
  for (const phase of ['departing', 'arriving'] as const) {
    let p = truckPose(phase, 0)
    for (let i = 1; i <= 480; i++) {
      const q = truckPose(phase, i / 60)
      expect(q.roll - p.roll).toBeCloseTo(-(q.distance - p.distance) / wheelRadius, 10)
      expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeCloseTo(Math.abs(q.distance - p.distance), 7)
      p = q
    }
  }
})
it('keeps independent records and images on quota failure or missing IndexedDB', async () => {
  const warn = vi.fn(),
    db = new Archive(warn),
    s = make(['shortage'])
  s.pod = { type: 'clean' }
  s.report = report(s, s.pod)
  await db.save('a', s)
  await db.photo('a', 0, new Blob(['dock']))
  s.report.score = 1000
  await db.save('b', s)
  expect((await db.read('a'))?.report?.score).not.toBe(1000)
  expect(await (await db.image('a', 0))?.text()).toBe('dock')
  expect(lowQuota({ quota: 1e9, usage: 1e8 })).toBe(false)
  expect(lowQuota({ quota: 1e9, usage: 9e8 })).toBe(true)
  expect(warn).toHaveBeenCalled()
})
it('retains pooled geometry and removes every old anomaly across twenty real scene swaps', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const w = new DockWorld(new PerspectiveCamera(), make())
    const ids = () => {
      const set = new Set<string>()
      w.scene.traverse((o) => {
        if (o instanceof Mesh || o instanceof Points) set.add(o.geometry.uuid)
      })
      return set
    }
    const start = ids(),
      pool = w.pool.stats()
    for (let i = 0; i < 20; i++) {
      const s = make(i % 2 ? [] : [...anomalies])
      w.reset(s)
      const stats = w.pool.stats()
      expect(stats.trailer).toBe(pool.trailer)
      expect(stats.palletSlots).toEqual(pool.palletSlots)
      expect(stats.active).toBe(s.pallets.length)
      expect(!!w.entity('P12')).toBe(!!(i % 2))
      expect(w.pool.damage.side.visible).toBe(!(i % 2))
      expect(w.pool.damage.tear.visible).toBe(!(i % 2))
      expect(w.pool.leak.water.visible).toBe(!(i % 2))
      expect(ids()).toEqual(start)
    }
    w.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('exposes both languages for every incident and shift action', () => {
  for (const k of [...anomalies, 'end', 'release', 'rotate', 'safety', 'podTitle', 'eirTitle', 'storage']) {
    expect(messages.en[k]).toBeTruthy()
    expect(messages['zh-TW'][k]).toMatch(/[\u4e00-\u9fff]/)
  }
})
it('frames every procedural target in the real scene, including original-state windows', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const s = make([...anomalies]),
      cam = new PerspectiveCamera(48, 1.6, 0.025, 125)
    const w = new DockWorld(cam, s),
      list = targets(s.incident!)
    const shot = (id: string, p: XYZ) => {
      cam.position.set(...p)
      cam.lookAt(w.bounds(id)!.getCenter(new Vector3()))
      w.sync(s)
      const photo = capture(s, list, w)
      expect(photo.hits, id).toContain(id)
      s.photos.push(photo)
    }
    shot('exterior', [4.55, 1.83, 5.55])
    shot('seal', [0.35, 1.62, 0.89])
    shot('gasket', [0, 1.62, 1])
    open(s)
    w.reset(s)
    shot('stowage', [0, 1.62, 3.55])
    for (const id of ['water', 'hole', 'side']) {
      shot(id, [0, 1.62, -8.935])
      shot(id + 'Overview', [0, 1.62, -6.8])
    }
    for (const p of s.pallets) if (list.some((t) => t.id === p.id)) shot(p.id, [0, 1.62, p.origin[2]])
    act(s, 'unload')
    expect(capture(s, list, w).hits).toEqual([])
    s.pallets.forEach((_, i) => complete(s, 'unload', i))
    w.reset(s)
    shot('emptyContainer', [0, 1.62, 1.52])
    for (const p of s.pallets)
      if (list.some((t) => t.id === 'tag' + p.id))
        shot('tag' + p.id, [0.4 * Math.sign(p.slot[0]), 1.62, p.slot[2]])
    expect(new Set(s.photos.flatMap((p) => p.hits))).toEqual(new Set(list.map((t) => t.id)))
    w.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('commits independent IndexedDB records and warns on an approaching quota', async () => {
  const data = new Map<string, unknown>()
  const db = {
    transaction: () => {
      const tx = {
        oncomplete: () => {},
        objectStore: () => ({
          get: (key: string) => ({ result: data.get(key) }),
          put: (value: unknown, key: string) => {
            data.set(key, structuredClone(value))
            return { result: key }
          },
        }),
      }
      queueMicrotask(() => tx.oncomplete())
      return tx
    },
  }
  vi.stubGlobal('indexedDB', {
    open() {
      const req = { onsuccess: () => {}, result: db }
      queueMicrotask(() => req.onsuccess())
      return req
    },
  })
  vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 90000000, quota: 100000000 }) } })
  try {
    const warn = vi.fn(),
      writer = new Archive(warn)
    const s = make(['shortage'])
    open(s)
    await writer.save('1', s)
    await writer.photo('1', 0, new Blob(['photo']))
    await writer.save('2', make())
    expect(warn).not.toHaveBeenCalled()
    await writer.checkQuota()
    expect(warn).toHaveBeenCalledOnce()
    const reader = new Archive()
    expect(await reader.read('1')).toEqual(s)
    expect(await (await reader.image('1', 0))!.text()).toBe('photo')
    expect((await reader.read('2'))?.events).toEqual([])
  } finally {
    vi.unstubAllGlobals()
  }
})

import { FirstPerson } from '../src/controls/first-person-controller'
import { joystick } from '../src/controls/freeMovement'
import { ShiftGame } from '../src/gameplay/shiftGame'
it('keeps move and look pointer ownership independent and clears cancelled touches', () => {
  vi.stubGlobal('window', { addEventListener() {} })
  vi.stubGlobal('innerWidth', 844)
  try {
    const canvas = { setPointerCapture() {} } as unknown as HTMLCanvasElement
    const stick = {
      setPointerCapture() {},
      firstElementChild: { style: {} },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    } as unknown as HTMLElement
    const cam = new PerspectiveCamera(),
      view = new FirstPerson(cam, canvas)
    view.obstacles = () => []
    joystick(stick, view.axis)
    const event = (pointerId: number, clientX: number, clientY: number) =>
      ({ pointerId, clientX, clientY, pointerType: 'touch' }) as PointerEvent
    stick.onpointerdown!(event(1, 50, 10))
    canvas.onpointerdown!(event(2, 600, 100))
    canvas.onpointermove!(event(2, 700, 120))
    view.step(1 / 60)
    expect(cam.rotation.y).toBeCloseTo(-0.4)
    expect(cam.position.z).toBeLessThan(0)
    canvas.onpointercancel!(event(2, 700, 120))
    canvas.onpointermove!(event(2, 800, 100))
    expect(cam.rotation.y).toBeCloseTo(-0.4)
    expect(view.axis.y).toBe(-1)
    stick.onpointercancel!(event(1, 50, 10))
    expect(view.axis.y).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
it('resumes the signed truck once, then swaps in place without sharing events or photos', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  vi.stubGlobal('window', { addEventListener() {} })
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k),
    setItem: (k: string, v: string) => storage.set(k, v),
  })
  try {
    const create = () => new ShiftGame(new PerspectiveCamera(), {} as HTMLCanvasElement, () => {})
    let game = create()
    const { s, d } = documented([], true)
    open(s)
    act(s, 'unload')
    s.pallets.forEach((_, i) => complete(s, 'unload', i))
    act(s, 'pod')
    game.state = s
    game.signPod(d)
    expect(game.shift.streak).toBe(1)
    game.world.dispose()
    game = create()
    const scene = game.world.scene
    expect(game.shift.streak).toBe(1)
    expect(game.release(false)).toBe(false)
    expect(game.release(true)).toBe(true)
    expect(game.release(true)).toBe(false)
    game.stepSim(7)
    expect(game.state.incident?.seed).toBe(145)
    game.stepSim(2)
    expect(game.life.phase).toBe('arriving')
    game.stepSim(8)
    expect(game.world.scene).toBe(scene)
    expect(game.shift.index).toBe(2)
    expect(game.shift.processed).toBe(1)
    expect(game.state.photos).toEqual([])
    expect(game.state.events).toEqual([])
    expect(game.state.incident?.seed).not.toBe(145)
    for (const id of ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10'] as const) {
      const first = game.setFixedView(id)
      expect(game.setFixedView(id)).toEqual(first)
      expect(game.world.scene).toBe(scene)
    }
    game.world.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('can tally both shifted and undamaged loads from the centre lane', () => {
  const s = make(['pallet_shifted'])
  s.incident!.affected.pallet_shifted = ['P01', 'P02']
  open(s)
  act(s, 'unload')
  s.pallets.forEach((_, i) => complete(s, 'unload', i))
  const cam = new PerspectiveCamera()
  for (const p of s.pallets) {
    cam.position.set(0, 1.62, p.slot[2])
    cam.lookAt(p.slot[0], .84, p.slot[2])
    expect(context(s, cam)).toBe(p.id)
    s.tally.push(p.id)
  }
})
