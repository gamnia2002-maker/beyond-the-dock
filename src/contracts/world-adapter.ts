import type { Box3, Object3D, PerspectiveCamera, Scene } from 'three'
import type { CameraPresetId, CollisionProxy, GameState, Motion, QualityProfile } from './types'
export interface MotionController {
  start(action: Motion): void
  step(dt: number, done: (action: Motion, index?: number) => void): void
}
export interface WorldAdapter {
  scene: Scene
  camera: PerspectiveCamera
  motion: MotionController
  reset?(state:GameState):void
  sync(state: GameState): void
  entity(id: string): Object3D | undefined
  bounds(id: string): Box3 | undefined
  occluders(): Object3D[]
  collisions(): CollisionProxy[]
  flashlight(on: boolean): void
  quality(profile: QualityProfile): void
  preset(id: CameraPresetId): void
  dispose(): void
}
