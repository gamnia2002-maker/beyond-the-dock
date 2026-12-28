import type { GameState, XYZ, CollisionProxy } from '../contracts/types'
import { stages } from '../contracts/types'
export type View = [XYZ, XYZ]
export const views: Record<string, View> = {
  dock_overview: [
    [4.55, 1.83, 5.55],
    [-0.38, 1.21, -2.1],
  ],
  seal_closeup: [
    [0.52, 1.23, 0.74],
    [0.36, 1.16, 0.25],
  ],
  door_threshold: [
    [0, 1.56, 3.55],
    [0, 1.17, -1.5],
  ],
  container_mid: [
    [0, 1.66, -5.55],
    [-0.62, 1.6, -8.935],
  ],
  container_rear: [
    [0.9, 1.71, -8.935],
    [-0.68, 1.54, -8.935],
  ],
  staging_zone: [
    [0, 1.56, 1.7],
    [-3, 0.74, 3],
  ],
  safe: [
    [4.9, 1.76, 4.2],
    [0, 1, -0.2],
  ],
}
export function nodes(s: GameState) {
  if (s.pending === 'unload') return ['safe']
  const n = stages.indexOf(s.stage)
  if (n < 2)
    return s.pending === 'open' || s.events.some((e) => e.id === 'unlock')
      ? ['dock_overview', 'door_threshold']
      : ['dock_overview', 'seal_closeup', 'door_threshold']
  return [
    'dock_overview',
    'door_threshold',
    'container_mid',
    'container_rear',
    ...(n >= 4 ? ['staging_zone'] : []),
  ]
}
export function allowed(s: GameState, node: string, collision: CollisionProxy[]) {
  if (!nodes(s).includes(node)) return false
  const p = views[node][0]
  return !collision.some((b) => p.every((v, i) => v >= b.min[i] && v <= b.max[i]))
}
export function palletView(s: GameState, id: string): View {
  const [x, , z] = s.pallets.find((p) => p.id === id)!.slot
  return [
    [x * 0.43, 1.47, z + 0.22],
    [x, 0.69, z],
  ]
}
