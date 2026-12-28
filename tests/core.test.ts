import { describe, it, expect } from 'vitest'
import { act, complete, initial, next } from '../src/core/state-machine'
import { log } from '../src/core/event-log'
import { stages } from '../src/contracts/types'
import { tally, report } from '../src/gameplay/scoring'
import { scenario } from '../src/scenarios/scenarios'
import { profiles } from '../src/rendering/quality'
describe.each(['G01', 'G02'] as const)('%s', (id) => {
  it('initializes twelve unique pallets with factual damage', () => {
    const s = initial(id)
    expect(new Set(s.pallets.map((p) => p.id)).size).toBe(12)
    expect(s.pallets.filter((p) => p.wet).map((p) => p.id)).toEqual(
      id === 'G02' ? ['P09', 'P10', 'P11'] : [],
    )
    s.tally = ['P01', 'P01', 'P99']
    expect(tally(s)).toBe(1)
  })
  it('advances only through ordered requests and callbacks', () => {
    const s = initial(id)
    expect(act(s, 'open')).toBe(false)
    const seen = new Set([s.stage])
    for (const action of ['inspect', 'cut', 'unlock', 'open', 'unload', 'pod']) {
      expect(next(s)).toBe(action)
      expect(act(s, action)).toBe(true)
      expect(act(s, action)).toBe(false)
      seen.add(s.stage)
      if (s.pending === 'unload') for (let i = 0; i < 12; i++) complete(s, 'unload', i)
      else if (s.pending) complete(s, s.pending)
      seen.add(s.stage)
    }
    log(s, 'cut')
    expect(s.events.filter((e) => e.id === 'cut')).toHaveLength(1)
    expect([...seen]).toEqual(stages)
  })
  it('scores documented receipt consistently at all quality levels', () => {
    const s = initial(id)
    s.tally = s.pallets.map((p) => p.id)
    for (const t of scenario(id).targets)
      s.photos.push({ stage: t.stages[0], timestamp: 0, hits: [t.id], grade: 'A', delta: t.weight })
    log(s, 'sign')
    for (const quality of Object.keys(profiles)) {
      s.quality = quality as typeof s.quality
      const r = report(s, id === 'G01' ? { type: 'clean' } : { type: 'qualified', note: '水濕' })
      expect(r.score).toBe(100)
      expect(r.events).toEqual(s.events)
    }
  })
})
