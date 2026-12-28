import * as T from 'three'
export function lighting(scene: T.Scene, camera: T.PerspectiveCamera) {
  const sun = new T.DirectionalLight(0xffedd3, 3.25)
  sun.position.set(9, 14, 7)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 0.1, far: 45 })
  sun.shadow.normalBias = 0.014
  sun.shadow.bias = -0.00025
  const torch = new T.SpotLight(0xfff7df, 22, 12, 0.51, 0.62, 1.6)
  torch.castShadow = true
  torch.target.position.set(0, 0, -1)
  camera.add(torch, torch.target)
  scene.add(sun, new T.HemisphereLight(0xddebff, 0xc7b6a6, 1.18), camera)
  for (const z of [4, 10]) {
    const lamp = new T.PointLight(0xe5f6ff, 42, 11)
    lamp.position.set(-2, 5.7, z)
    scene.add(lamp)
  }
  return { sun, torch }
}
