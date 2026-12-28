import { stages, type GameState } from '../contracts/types'
const key = 'btdk.v1'
export function save(state: GameState) {
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, state }))
  } catch {}
}
export function load(): GameState | undefined {
  try {
    const { version, state: s } = JSON.parse(localStorage.getItem(key) || '{}')
    if (
      version === 1 &&
      stages.includes(s.stage) &&
      s.pallets.length === 12 &&
      ['G01', 'G02'].includes(s.scenario)
    )
      return s
  } catch {}
}
export function clear() {
  try {
    localStorage.removeItem(key)
  } catch {}
}
