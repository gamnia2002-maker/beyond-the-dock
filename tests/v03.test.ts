import { ShiftGame } from '../src/gameplay/shiftGame'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene, type WebGLRenderer } from 'three'
import { LoadingTracker, weights, type Stage } from '../src/core/loadingTracker'
import { compileScene } from '../src/rendering/renderer'
import { Tutorial, tutorialTruck, steps } from '../src/core/tutorial'
import { ShiftManager } from '../src/core/shiftManager'
import { arrival, generateIncident } from '../src/core/incidentGenerator'
import { evaluateReceipt, targets, anomalies } from '../src/core/incidentRules'
import { act, complete } from '../src/core/state-machine'
import { log, photoRecord } from '../src/core/event-log'
import { SiteAudio } from '../src/audio/siteAudio'
import { Archive } from '../src/storage/indexeddb'
import { reportData, scoreCard } from '../src/export/scoreCard'
import { report } from '../src/gameplay/scoring'

beforeEach(() => {
  const map = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key),
    setItem: (key: string, value: string) => map.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

it('counts only real stage completions, once each, in any order', () => {
  const stages = Object.keys(weights) as Stage[]
  for (const missing of stages) {
    const t = new LoadingTracker()
    for (const k of stages.filter((k) => k !== missing)) {
      t.finish(k)
      t.finish(k)
    }
    expect(t.state.progress).toBe(100 - weights[missing])
    expect(t.state.ready).toBe(false)
    t.finish(missing)
    expect(t.state.progress).toBe(100)
    expect(t.state.ready).toBe(false)
  }
})
it('waits for both the first frame and minimum display time', () => {
  let now = 0
  const t = new LoadingTracker(() => now)
  for (const k of Object.keys(weights) as Stage[]) t.finish(k)
  t.firstFrame = true
  now = 1199
  expect(t.state.canDismiss).toBe(false)
  now++
  expect(t.state.canDismiss).toBe(true)
  t.error = 'context lost'
  expect(t.state.canDismiss).toBe(false)
})
it('never completes on timeout or keep waiting', () => {
  let now = 0
  const t = new LoadingTracker(() => now)
  t.finish('init')
  for (const [time, timeout] of [
    [9999, 0],
    [10000, 10],
    [29999, 10],
    [30000, 30],
    [59999, 30],
    [60000, 60],
  ]) {
    now = time
    expect(t.state).toMatchObject({ timeout, progress: 10, canDismiss: false })
  }
  t.keepWaiting()
  expect(t.state).toMatchObject({ timeout: 0, elapsedMs: 60000, progress: 10 })
})
it('falls back on unsupported or rejected async shader compilation', async () => {
  const compileAsync = vi.fn().mockRejectedValueOnce(Error('compile')).mockResolvedValueOnce([])
  const gl = { extensions: { has: () => true }, compileAsync } as unknown as WebGLRenderer
  const compile = () => compileScene(gl, new Scene(), new PerspectiveCamera())
  expect(await compile()).toBe(false)
  expect(await compile()).toBe(true)
  gl.extensions.has = () => false
  expect(await compile()).toBe(false)
  expect(compileAsync).toHaveBeenCalledTimes(2)
})
it('uses one deterministic light wet case, including real evidence and receipt checks', () => {
  const s = tutorialTruck()
  expect(anomalies).toHaveLength(9)
  expect(s).toEqual(tutorialTruck())
  expect(s.incident).toMatchObject({ tutorial: true, anomalies: ['water_wet'] })
  expect(s.pallets.filter((p) => p.wet).map((p) => p.id)).toEqual(['P09'])
  expect(targets(s.incident).map((t) => t.id)).toEqual(
    expect.arrayContaining(['water', 'waterOverview', 'P09', 'tagP09']),
  )
  expect(
    evaluateReceipt(s, {
      type: 'qualified',
      record: { exceptions: ['water_wet'], affected: { water_wet: ['P09'] } },
      eir: { exceptions: [] },
    }),
  ).toEqual({ podOK: true, eirOK: true })
})
it('advances contextual nodes and restores progress, completion and skip', () => {
  const s = tutorialTruck(),
    guide = new Tutorial()
  const check = (step: number) => {
    guide.sync(s)
    expect(new Tutorial(s).state.node).toBe(steps[step])
  }
  check(0)
  guide.advance(1)
  check(1)
  act(s, 'inspect')
  check(2)
  s.photos.push(photoRecord(s, { stage: s.stage, hits: ['seal'], timestamp: 10, delta: 15, grade: 'A' }))
  check(3)
  for (const id of ['cut', 'unlock', 'open'] as const) {
    act(s, id)
    complete(s, id)
  }
  check(4)
  act(s, 'unload')
  s.pallets.forEach((_, i) => complete(s, 'unload', i))
  act(s, 'pod')
  check(5)
  s.report = report(s, { type: 'clean' })
  guide.sync(s)
  expect(new Tutorial().state.status).toBe('completed')
  guide.restart()
  expect(new Tutorial().state.step).toBe(0)
  guide.skip()
  expect(new Tutorial().state.status).toBe('skipped')
})
it('leaves an existing v0.2 procedural shift alone', () => {
  const s = arrival(generateIncident(192))
  expect(new Tutorial(s).state.active).toBe(false)
  expect(s.incident?.seed).toBe(192)
})
it('counts tutorial trucks once without changing either streak or the official average', () => {
  const h = new ShiftManager()
  for (const [score, practice] of [
    [94, false],
    [100, true],
    [15, true],
    [96, false],
    [60, false],
  ] as const) {
    expect(h.settle(h.index, score, 0, practice)).toBe(true)
    expect(h.settle(h.index, score, 0, practice)).toBe(false)
    if (practice) expect(h).toMatchObject({ streak: 1, bestStreak: 1, average: 94 })
    h.next()
  }
  expect(h).toMatchObject({
    processed: 5,
    officialProcessed: 3,
    officialTotal: 250,
    average: 250 / 3,
    streak: 0,
    bestStreak: 2,
  })
})
it('persists bounded audio preferences and tolerates blocked audio', () => {
  const a = new SiteAudio()
  expect(a.stats).toMatchObject({ armed: false, activeSources: 0 })
  a.configure({ volume: 4, muted: true })
  expect(new SiteAudio().stats).toMatchObject({ volume: 1, muted: true })
  a.configure({ volume: -1 })
  expect(a.stats.volume).toBe(0)
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        throw Error('unavailable')
      }
    },
  )
  expect(() => a.arm()).not.toThrow()
  expect(a.stats.armed).toBe(false)
})
it('reuses one voice bank and suspends it during pauses', () => {
  const oscillator = vi.fn()
  const param = () => ({
    value: 0,
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended'
      currentTime = 0
      createGain() {
        return { connect: vi.fn(), gain: param() }
      }
      createOscillator() {
        oscillator()
        return { frequency: param(), start: vi.fn(), connect: (v: unknown) => v }
      }
      async resume() {
        this.state = 'running'
      }
      async suspend() {
        this.state = 'suspended'
      }
    },
  )
  const a = new SiteAudio()
  a.arm()
  const n = a.stats.activeSources
  expect(n).toBeGreaterThan(0)
  for (let i = 0; i < 20; i++) {
    a.arm()
    a.update('arriving', i % 8, false, { x: 1, z: 1, wet: true, impacts: i, fork: i % 7 })
    a.play('cut')
    a.pause(true)
    expect(a.stats.activeSources).toBe(0)
    a.pause(false)
  }
  expect(a.stats.activeSources).toBe(n)
  expect(oscillator).toHaveBeenCalledTimes(n)
})
it('keeps immutable IDs, timestamps and original blobs for different trucks', async () => {
  const archive = new Archive()
  for (const truckIndex of [1, 2]) {
    const s = arrival(generateIncident(truckIndex + 10))
    Object.assign(s, { shiftId: 'abc', truckIndex })
    log(s, 'cut')
    const p = photoRecord(s, {
      timestamp: 1234567,
      stage: s.stage,
      grade: 'A',
      delta: 10,
      hits: ['exterior'],
    })
    s.photos.push(p)
    const key = 'abc/' + truckIndex
    await archive.save(key, s)
    await archive.photo(key, p.photoId, new Blob([String(truckIndex)]))
    expect(s.events[0]).toMatchObject({
      shiftId: 'abc',
      truckIndex,
      eventId: 'abc-' + truckIndex + '-e1',
      targetId: 'cut',
      result: 'recorded',
      seed: truckIndex + 10,
    })
    expect(new Date(s.events[0].capturedAt!).toISOString()).toBe(s.events[0].capturedAt)
    s.photos.length = 0
  }
  const groups = await archive.album('abc', 2)
  expect(groups).toHaveLength(2)
  for (const {
    truckIndex,
    photos: [p],
  } of groups) {
    expect(p).toMatchObject({
      truckIndex,
      targetId: 'exterior',
      seed: truckIndex + 10,
      capturedAt: new Date(1234567).toISOString(),
      result: 'saved',
      photoId: 'abc-' + truckIndex + '-p1',
    })
    expect(await (await archive.image('abc/' + truckIndex, p.photoId!))?.text()).toBe(String(truckIndex))
  }
})
it('draws actual shift numbers, misses and disclaimer into the PNG', () => {
  const h = new ShiftManager(),
    s = tutorialTruck()
  s.language = 'en'
  s.report = report(s, { type: 'clean' })
  h.settle(1, s.report.score, 2, true)
  expect(reportData(h, s).score).toBe(s.report.score)
  h.next()
  h.settle(2, 93, 0)
  h.validEvidence = 7
  h.misses.seal = 1
  const fillText = vi.fn(),
    canvas = { width: 0, height: 0, getContext: () => ({ fillRect: vi.fn(), fillText }), toDataURL: vi.fn() }
  vi.stubGlobal('document', { createElement: () => canvas })
  scoreCard(h, s)
  expect(canvas).toMatchObject({ width: 1600, height: 1000 })
  expect(canvas.toDataURL).toHaveBeenCalledWith('image/png')
  expect(fillText.mock.calls.map((c) => c[0])).toEqual(
    expect.arrayContaining([
      '93.0',
      '2',
      '7',
      '1',
      expect.stringContaining('Seal photo  1'),
      expect.stringContaining('Not a professional certification'),
    ]),
  )
})

it('keeps the active truck intact during a replay, including a reload and return to the original shift', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  vi.stubGlobal('window', { addEventListener() {} })
  const create = () =>
    new ShiftGame(new PerspectiveCamera(48, 1.6, 0.025, 125), {} as HTMLCanvasElement, () => {})
  const s = arrival(generateIncident(381))
  localStorage.setItem(
    'btdk.shift.2',
    JSON.stringify({
      state: s,
      shift: { id: 'v02', index: 3, processed: 2, total: 188, streak: 2 },
      life: { phase: 'docked', elapsed: 0 },
    }),
  )
  let game = create()
  expect(game.shift.average).toBe(94)
  expect(game.tutorial.state.active).toBe(false)
  game.restartTutorial()
  expect(game.state.tutorial).toBe(true)
  game.performAction('inspect')
  expect(game.navigate('seal_closeup')).toBe(true)
  game.stepSim(1)
  expect(game.triggerCapture().hits).toContain('seal')
  game.world.dispose()
  game = create()
  expect(game.tutorial.state.node).toBe('open_and_light')
  game.skipTutorial()
  expect(game.state.incident?.seed).toBe(381)
  expect(game.shift).toMatchObject({
    id: 'v02',
    officialProcessed: 2,
    officialTotal: 188,
    bestStreak: 2,
    average: 94,
  })
  game.world.dispose()
})
