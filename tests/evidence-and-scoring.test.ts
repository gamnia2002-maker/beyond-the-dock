import { it, expect, vi } from 'vitest'
import * as T from 'three'
import { capture } from '../src/evidence/evidence-scorer'
import { initial, act, complete } from '../src/core/state-machine'
import { scenario } from '../src/scenarios/scenarios'
import { correct } from '../src/gameplay/scoring'
import { DockWorld } from '../src/world/world-adapter-impl'
import { views, palletView, type View } from '../src/controls/navigation'
it('rejects targets outside the frustum, out of range or behind a wall', () => {
  const camera = new T.PerspectiveCamera(55, 1, 0.01, 100),
    obj = new T.Mesh(new T.BoxGeometry(0.2, 0.2, 0.2)),
    wall = obj.clone()
  const blockers = [obj],
    s = initial('G01')
  const shot = () => {
    obj.updateMatrixWorld()
    wall.updateMatrixWorld()
    return capture(s, [scenario('G01').targets[1]], {
      camera,
      entity: () => obj,
      bounds: () => new T.Box3().setFromObject(obj),
      occluders: () => blockers,
    })
  }
  obj.position.z = 1
  expect(shot().delta).toBe(0)
  obj.position.z = -5
  expect(shot().delta).toBe(0)
  obj.position.z = -1
  wall.position.z = -0.5
  blockers.push(wall)
  expect(shot().delta).toBe(0)
  blockers.pop()
  expect(shot().delta).toBe(15)
  s.photos.push(shot())
  expect(shot().delta).toBe(0)
  s.photos = []
  act(s, 'inspect')
  act(s, 'cut')
  expect(shot().hits).toEqual([])
})
it('requires a reservation matching the damage', () => {
  expect(correct(initial('G02'), { type: 'clean' })).toBe(false)
  expect(correct(initial('G02'), { type: 'qualified', note: 'late' })).toBe(false)
  expect(correct(initial('G02'), { type: 'qualified', note: 'wet cartons' })).toBe(true)
  expect(correct(initial('G01'), { type: 'qualified', note: 'wet cartons' })).toBe(false)
})
// Geometry tests exercise the real scene with a no-op paint surface.
it.each([1.6, 390 / 844])('can document the complete real scene at aspect %s', (aspect) => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const s = initial('G02'),
      camera = new T.PerspectiveCamera(aspect < 1 ? 76 : 48, aspect, 0.025, 125)
    let w = new DockWorld(camera, s)
    const shot = (v: View) => {
      const [p, t] = v
      camera.fov = v === views.container_rear ? 92 : aspect < 1 ? 76 : 48
      camera.updateProjectionMatrix()
      camera.position.set(...p)
      camera.lookAt(...t)
      w.sync(s)
      return capture(s, scenario(s.scenario).targets, w).hits
    }
    expect(shot(views.dock_overview)).toContain('exterior')
    expect(shot(views.seal_closeup)).toContain('seal')
    act(s, 'inspect')
    for (const m of ['cut', 'unlock', 'open'] as const) {
      act(s, m)
      complete(s, m)
    }
    expect(shot(views.door_threshold)).not.toContain('stowage')
    w.dispose()
    w = new DockWorld(camera, s)
    expect(shot(views.door_threshold)).toContain('stowage')
    expect(shot(views.container_rear)).toEqual(expect.arrayContaining(['hole', 'water']))
    act(s, 'unload')
    expect(shot(views.door_threshold)).not.toContain('stowage')
    for (let i = 0; i < 12; i++) complete(s, 'unload', i)
    for (const id of ['P09', 'P10', 'P11']) expect(shot(palletView(s, id))).toContain(id)
    w.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})

import { GameController } from '../src/gameplay/game-controller'
import { FirstPerson } from '../src/controls/first-person-controller'
import { load } from '../src/storage/persistence'
it.each(['G01', 'G02'] as const)(
  'completes %s through the controller and resumes a pending cycle',
  (id) => {
    const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
    vi.stubGlobal('window', { addEventListener() {} })
    const storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k),
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    })
    try {
      function create() {
        const camera = new T.PerspectiveCamera(48, 1.6, 0.025, 125)
        const game = new GameController(
          (s) => new DockWorld(camera, s),
          new FirstPerson(camera, {} as HTMLCanvasElement),
          () => {},
        )
        game.subscribe(() => {
          camera.fov = game.node === 'container_rear' ? 92 : 48
          camera.updateProjectionMatrix()
        })
        return game
      }
      let game = create()
      game.loadScenario(id)
      expect(game.navigate('container_rear')).toBe(false)
      expect(game.triggerCapture().delta).toBe(10)
      game.performAction('inspect')
      game.navigate('seal_closeup')
      game.stepSim(1)
      expect(game.triggerCapture().delta).toBe(15)
      game.setLanguage('en')
      game.setQuality('low')
      for (const m of ['cut', 'unlock', 'open']) {
        game.performAction(m)
        game.stepSim(2)
      }
      expect(game.triggerCapture().hits).toContain('stowage')
      if (id === 'G02') {
        game.navigate('container_rear')
        expect(game.triggerCapture().delta).toBe(10)
      }
      game.performAction('unload')
      game.stepSim(5)
      expect(game.navigate('door_threshold')).toBe(false)
      expect(load()?.pallets[0].unloaded).toBe(true)
      game.world.dispose()
      game = create()
      expect(game.state.language).toBe('en')
      expect(game.state.quality).toBe('low')
      game.stepSim(50)
      for (const p of game.state.pallets) {
        game.count(p.id)
        if (p.wet || (id === 'G01' && p.id === 'P01')) expect(game.triggerCapture().hits).toContain(p.id)
      }
      game.performAction('pod')
      const result = game.signPod(
        id === 'G01' ? { type: 'clean' } : { type: 'qualified', note: 'wet damage' },
      )
      expect(result?.score).toBe(100)
      expect(result?.events).toEqual(game.state.events)
      expect(load()?.report?.score).toBe(100)
      game.world.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  },
)
