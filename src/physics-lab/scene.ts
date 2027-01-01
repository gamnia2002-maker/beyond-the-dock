import * as THREE from 'three'
import { boundaries, cartonSize, holdArea, palletHeight, type CartonSnapshot, type PlayerState, type PreviewState } from './simulation'

export const scene = new THREE.Scene()
scene.background = new THREE.Color(0x63757d)
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)

function resize() {
  const top = document.querySelector('aside')!.offsetHeight
  const height = Math.max(1, innerHeight - top)
  renderer.domElement.style.marginTop = top + 'px'
  renderer.setSize(innerWidth, height)
  camera.aspect = innerWidth / height
  const k = Math.max(1, 1.25 / camera.aspect)
  camera.position.set(4.6 * k, 4.4 * k, 6.2 * k)
  camera.lookAt(0.9, 0.6, 0.2)
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(document.querySelector('aside')!)
window.addEventListener('resize', resize)
resize()

const key = new THREE.DirectionalLight(0xfff2da, 2.3)
key.position.set(3, 7, 4)
key.castShadow = true
key.shadow.mapSize.set(1024, 1024)
key.shadow.normalBias = 0.01
key.shadow.camera.left = -7
key.shadow.camera.right = 7
key.shadow.camera.top = 7
key.shadow.camera.bottom = -7
scene.add(key, new THREE.HemisphereLight(0xe4f2ff, 0xc5b49c, 1.65))

const cube = new THREE.BoxGeometry()
function box(color: number, w: number, h: number, d: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(cube, new THREE.MeshStandardMaterial({ color }))
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  mesh.receiveShadow = true
  scene.add(mesh)
  return mesh
}
// Keep the two camera-facing boundaries invisible.
boundaries.slice(0, 4).forEach(([w, h, d, x, y, z], i) => {
  box([0x626f73, 0x775638, 0x87969b, 0x87969b][i], w, h, d, x, y, z)
})
for (const side of [-1, 1]) {
  box(0xe4ac38, 0.06, 0.002, 10, side * 1.5, 0, 0)
  box(0x261e18, 0.68, 0.08, 0.005, side * 0.55, 0.075, 0.65)
}
for (let i = 0; i < 9; i++) {
  box(0xb78c59, 0.23, 0.03, 1.3, (i - 4) * 0.245, palletHeight - 0.015, 0)
}

// HOLD isolation zone: yellow border with hatched interior.
const holdW = holdArea.maxX - holdArea.minX, holdD = holdArea.maxZ - holdArea.minZ
const holdCX = (holdArea.minX + holdArea.maxX) / 2, holdCZ = (holdArea.minZ + holdArea.maxZ) / 2
const holdFill = new THREE.Mesh(new THREE.PlaneGeometry(holdW, holdD),
  new THREE.MeshStandardMaterial({ color: 0xd9a62e, transparent: true, opacity: 0.22 }))
holdFill.rotation.x = -Math.PI / 2
holdFill.position.set(holdCX, 0.003, holdCZ)
scene.add(holdFill)
for (const [w, d, x, z] of [
  [holdW, 0.07, holdCX, holdArea.minZ], [holdW, 0.07, holdCX, holdArea.maxZ],
  [0.07, holdD, holdArea.minX, holdCZ], [0.07, holdD, holdArea.maxX, holdCZ],
] as const) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xf2c230 }))
  line.rotation.x = -Math.PI / 2
  line.position.set(x, 0.005, z)
  scene.add(line)
}

const cartonGeo = new THREE.BoxGeometry(cartonSize.x, cartonSize.y, cartonSize.z)
const edgeGeo = new THREE.EdgesGeometry(cartonGeo)
const tapeGeo = new THREE.BoxGeometry(0.064, cartonSize.y + 0.002, cartonSize.z + 0.002)
const palette = [0xc88d53, 0xc28a50, 0xcd9358]
function makeCartonMesh(index: number) {
  const mesh = new THREE.Mesh(cartonGeo, new THREE.MeshStandardMaterial({ color: palette[index % 3] }))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x735233 })))
  mesh.add(new THREE.Mesh(tapeGeo, new THREE.MeshStandardMaterial({ color: 0xe3b980 })))
  scene.add(mesh)
  return mesh
}

let meshes = new Map<string, THREE.Mesh>()
export function syncCartons(cartons: CartonSnapshot[], heldId: string | null) {
  const ids = new Set(cartons.map((c) => c.id))
  for (const [id, mesh] of meshes) {
    if (!ids.has(id)) { mesh.removeFromParent(); meshes.delete(id) }
  }
  cartons.forEach((c, i) => {
    let mesh = meshes.get(c.id)
    if (!mesh) { mesh = makeCartonMesh(i); meshes.set(c.id, mesh) }
    mesh.position.set(c.position.x, c.position.y, c.position.z)
    mesh.quaternion.set(c.rotation.x, c.rotation.y, c.rotation.z, c.rotation.w)
    const mat = mesh.material as THREE.MeshStandardMaterial
    mat.emissive.setHex(c.id === heldId ? 0x5a2c08 : 0x000000)
  })
}

// Player marker: simple capsule with a facing wedge and a reach ring.
const player = new THREE.Group()
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xed9248 })
const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 4, 12), bodyMat)
torso.position.y = 0.67
torso.castShadow = true
const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf4f1e8 }))
helmet.position.y = 1.5
const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x1d2a30 }))
nose.rotation.x = -Math.PI / 2
nose.position.set(0, 1.25, -0.28)
player.add(torso, helmet, nose)
scene.add(player)

// Placement preview ghost.
const ghost = new THREE.Mesh(cartonGeo, new THREE.MeshStandardMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.45, depthWrite: false }))
const ghostEdges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x3ddc84 }))
ghost.add(ghostEdges)
ghost.visible = false
scene.add(ghost)

export function syncPlayer(p: PlayerState) {
  player.position.set(p.x, 0, p.z)
  player.rotation.y = p.yaw
}
export function syncPreview(preview: PreviewState) {
  ghost.visible = preview.visible
  ghost.position.set(preview.position.x, preview.position.y, preview.position.z)
  const color = preview.valid ? 0x3ddc84 : 0xe5484d
  ;(ghost.material as THREE.MeshStandardMaterial).color.setHex(color)
  ;(ghostEdges.material as THREE.LineBasicMaterial).color.setHex(color)
}
export function render() {
  renderer.render(scene, camera)
}
export const canvas = renderer.domElement
