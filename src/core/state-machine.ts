import { stages, type GameState, type Motion, type ScenarioId } from '../contracts/types'
import { scenario } from '../scenarios/scenarios'
import { has, log } from './event-log'
export function initial(id: ScenarioId): GameState {
  return {
    scenario: id,
    stage: stages[0],
    pallets: scenario(id).pallets,
    events: [],
    photos: [],
    tally: [],
    quality: 'medium',
    language: 'zh-TW',
    flashlight: false,
  }
}
export function next(s: GameState) {
  if (s.pending || s.pod) return ''
  return [
    'inspect',
    !has(s, 'cut') ? 'cut' : !has(s, 'unlock') ? 'unlock' : 'open',
    'unload',
    '',
    'pod',
    'sign',
  ][stages.indexOf(s.stage)]
}
export function act(s: GameState, id: string) {
  if (!id || next(s) !== id) return false
  if (id === 'inspect') s.stage = stages[1]
  else if (id === 'pod') s.stage = stages[5]
  else if (id === 'sign') return false
  else {
    log(s, id)
    s.pending = id as Motion
    if (id === 'unload') s.stage = stages[3]
  }
  return true
}
export function complete(s: GameState, id: Motion, index?: number) {
  if (s.pending !== id) return
  if (id === 'unload') {
    if (index === undefined || !s.pallets[index]) return
    s.pallets[index].unloaded = true
    log(s, s.pallets[index].id)
    if (!s.pallets.every((p) => p.unloaded)) return
    s.stage = stages[4]
  }
  if (id === 'open') s.stage = stages[2]
  delete s.pending
}
