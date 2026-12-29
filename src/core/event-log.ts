import type { GameState, CapturedPhoto } from '../contracts/types'
export const has = (s: GameState, id: string) => s.events.some((e) => e.id === id)
function metadata(s: GameState, targetId: string, result: string, time: number) {
  const shiftId = s.shiftId ?? 'practice',
    truckIndex = s.truckIndex ?? 1
  return {
    shiftId,
    truckIndex,
    seed: s.incident?.seed ?? Number(s.scenario.slice(1)),
    targetId,
    result,
    capturedAt: new Date(time).toISOString(),
  }
}
export function photoRecord(s: GameState, p: CapturedPhoto, index = s.photos.length) {
  const data = metadata(
    s,
    p.hits[0] ?? 'none',
    p.delta ? 'saved' : p.hits.length ? 'repeat' : 'miss',
    p.timestamp,
  )
  return { ...p, ...data, photoId: data.shiftId + '-' + data.truckIndex + '-p' + (index + 1) }
}
// Legacy JPEGs keep their original numeric key. Their timestamp was already recorded.
export function upgradePhotos(s: GameState, shiftId: string, truckIndex: number) {
  s.shiftId = shiftId
  s.truckIndex = truckIndex
  s.photos.forEach((photo, i) => {
    if (!photo.photoId) s.photos[i] = { ...photoRecord(s, photo, i), legacyIndex: i }
  })
}
export function log(s: GameState, id: string) {
  if (has(s, id)) return
  const data = metadata(s, id, 'recorded', Date.now()),
    sequence = s.events.length + 1
  s.events.push({
    id,
    stage: s.stage,
    sequence,
    ...data,
    eventId: data.shiftId + '-' + data.truckIndex + '-e' + sequence,
  })
}
