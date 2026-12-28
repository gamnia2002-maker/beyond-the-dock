import type { GameState } from '../contracts/types'
export const has = (s: GameState, id: string) => s.events.some((e) => e.id === id)
export function log(s: GameState, id: string) {
  if (!has(s, id)) s.events.push({ id, stage: s.stage, sequence: s.events.length + 1 })
}
