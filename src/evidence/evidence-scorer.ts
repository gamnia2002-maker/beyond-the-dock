import { Frustum, Matrix4, Raycaster, Vector3, type Object3D } from 'three'
import type { WorldAdapter } from '../contracts/world-adapter'
import type { GameState, EvidenceTarget, CapturedPhoto } from '../contracts/types'
import { has, photoRecord } from '../core/event-log'
export const recorded = (s: GameState, id: string) => s.photos.some((p) => p.hits.includes(id))
export function capture(
  s: GameState,
  targets: EvidenceTarget[],
  w: Pick<WorldAdapter, 'camera' | 'entity' | 'bounds' | 'occluders'>,
  timestamp = Date.now(),
): CapturedPhoto {
  const c = w.camera
  c.updateMatrixWorld()
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
  )
  const eye = c.getWorldPosition(new Vector3()),
    forward = c.getWorldDirection(new Vector3())
  const hits: string[] = []
  let delta = 0
  for (const t of targets) {
    if (
      !t.stages.includes(s.stage) ||
      (has(s, 'cut') && t.category === 'exterior') ||
      (has(s, 'unload') && t.id === 'stowage')
    )
      continue
    const obj = w.entity(t.id),
      box = w.bounds(t.id)
    if (!obj || !obj.visible || !box || !frustum.intersectsBox(box)) continue
    const point = box.getCenter(new Vector3()),
      dir = point.clone().sub(eye),
      distance = dir.length()
    if (
      !frustum.containsPoint(point) ||
      distance < t.min ||
      distance > t.max ||
      dir.angleTo(forward) > (t.angle * Math.PI) / 180
    )
      continue
    const ray = new Raycaster(eye, dir.normalize(), 0.01, distance)
    const own = (o: Object3D | null): boolean => !!o && (o === obj || own(o.parent))
    const visible = (o: Object3D | null): boolean => !o || (o.visible && visible(o.parent))
    const first = ray.intersectObjects(w.occluders(), true).find((h) => visible(h.object))
    if (first && !own(first.object)) continue
    hits.push(t.id)
    if (!recorded(s, t.id)) delta += t.weight
  }
  return photoRecord(s, {
    timestamp,
    stage: s.stage,
    hits,
    delta,
    grade: delta ? 'A' : hits.length ? 'B' : 'C',
  })
}
