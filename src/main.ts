import './styles.css'
import { PerspectiveCamera } from 'three'
import { renderer } from './rendering/renderer'
import { DockWorld } from './world/world-adapter-impl'
import { FirstPerson } from './controls/first-person-controller'
import { GameController } from './gameplay/game-controller'
import { hud } from './ui/hud'
import { profiles } from './rendering/quality'
const canvas = document.querySelector('canvas')!
const camera = new PerspectiveCamera(48, 1, 0.025, 125)
let wide = false
function fit() {
  camera.fov = wide ? 92 : innerWidth < innerHeight ? 76 : 48
  camera.updateProjectionMatrix()
}
fit()
window.addEventListener('resize', fit)
const display = renderer(canvas, camera)
const game = new GameController(
  (s) => new DockWorld(camera, s),
  new FirstPerson(camera, canvas),
  (w) => display.draw(w.scene),
)
let quality = ''
game.subscribe(() => {
  wide = game.node === 'container_rear'
  fit()
  if (quality !== game.state.quality) {
    quality = game.state.quality
    display.quality(profiles[game.state.quality])
  }
})
hud(game)
const debug = {
  getState: () => structuredClone({ ...game.state, node: game.node, viewfinder: game.finder }),
  loadScenario: game.loadScenario.bind(game),
  setLanguage: game.setLanguage.bind(game),
  setQuality: game.setQuality.bind(game),
  performAction: game.performAction.bind(game),
  stepSim: game.stepSim.bind(game),
  triggerCapture: game.triggerCapture.bind(game),
  signPod: game.signPod.bind(game),
  resetGame: game.resetGame.bind(game),
  setPreset: game.setPreset.bind(game),
  navigate: game.navigate.bind(game),
}
declare global {
  interface Window {
    __dockDebug: typeof debug
  }
}
window.__dockDebug = debug
let last = performance.now()
function loop(now: number) {
  game.frame((now - last) / 1000)
  last = now
  requestAnimationFrame(loop)
}
loop(last)
