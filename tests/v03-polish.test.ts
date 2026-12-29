import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SiteAudio, attenuate } from '../src/audio/siteAudio'
import { ShiftManager } from '../src/core/shiftManager'
import { steps, tutorialTruck } from '../src/core/tutorial'
import { scoreCard } from '../src/export/scoreCard'
import { messages } from '../src/ui/i18n'

beforeEach(() => {
  const map = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key),
    setItem: (key: string, value: string) => map.set(key, value),
  })
})
afterEach(() => vi.unstubAllGlobals())

it('titles every tutorial node in both languages', () => {
  for (const node of steps)
    for (const language of ['zh-TW', 'en'] as const) expect(messages[language][node + '_title']).toBeTruthy()
})
it('attenuates with distance and never boosts a nearby source', () => {
  expect(attenuate(0, 5)).toBe(1)
  expect(attenuate(5, 5)).toBe(1)
  expect(attenuate(10, 5)).toBe(0.5)
  expect(attenuate(30, 5)).toBeLessThan(attenuate(20, 5))
})
it('quietens the arriving truck as the listener moves away and mutes it once docked', () => {
  const targets: number[][] = []
  const param = (record?: number[]) => ({
    value: 0,
    setTargetAtTime: (v: number) => record?.push(v),
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      currentTime = 0
      createGain() {
        const record: number[] = []
        targets.push(record)
        return { connect: vi.fn(), gain: param(record) }
      }
      createOscillator() {
        return { frequency: param(), start: vi.fn(), connect: (v: unknown) => v }
      }
      async resume() {}
      async suspend() {}
    },
  )
  const audio = new SiteAudio()
  audio.arm()
  const scene = { x: 0, wet: false, impacts: 0, fork: -1 }
  audio.update('arriving', 7, false, { ...scene, z: 2 })
  audio.update('arriving', 7, false, { ...scene, z: 25 })
  audio.update('docked', 0, false, { ...scene, z: 2 })
  // Gain 0 is the master. The diesel is the third voice.
  const [near, far, docked] = targets[3]
  expect(near).toBeGreaterThan(far)
  expect(far).toBeGreaterThan(0)
  expect(docked).toBe(0)
})
it('keeps every score card element inside the sheet, including a full score', () => {
  const h = new ShiftManager(),
    s = tutorialTruck()
  h.settle(1, 100, 0)
  const text: [string, number, number, number, string][] = [],
    rects: number[][] = []
  const ctx = {
    textAlign: 'left',
    font: '',
    fillRect(...r: number[]) {
      rects.push(r)
    },
    fillText(v: string, x: number, y: number, max: number) {
      text.push([v, x, y, max, this.textAlign])
    },
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx, toDataURL: () => '' }) })
  scoreCard(h, s)
  const copy = text.map((c) => c[0])
  for (const line of [
    'BEYOND SERIES · 03',
    'BEYOND THE DOCK',
    'SHIFT PERFORMANCE REPORT',
    '理賠準備度 / Claims Readiness',
    '100.0',
    '/ 100',
    '完成車次',
    '有效取證',
    '最佳連勝',
    'The first 30 minutes matter.',
    'Designed by Gary Chen',
    '模擬訓練成果，非專業認證或承保責任判定。',
  ])
    expect(copy).toContain(line)
  for (const [value, x, y, max, align] of text) {
    expect(y, value).toBeLessThanOrEqual(940)
    expect(align === 'right' ? x : 80, value).toBeLessThanOrEqual(1520)
    if (align === 'right') expect(x - max, value).toBeGreaterThanOrEqual(80)
  }
  // The denominator must end before the ledger panel starts at x = 900.
  const over = text.find((c) => c[0] === '/ 100')!
  expect(over[1] + over[3]).toBeLessThanOrEqual(900)
  for (const [x, y, w, h] of rects) {
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + w).toBeLessThanOrEqual(1600)
    expect(y + h).toBeLessThanOrEqual(1000)
  }
})
