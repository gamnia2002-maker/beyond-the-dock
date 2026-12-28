import * as T from 'three'
import type { DockMotion } from '../motion/motion-controller'
export const leak = [-0.68, 2.79, -8.935] as const
export function effects(scene: T.Scene) {
  const g = new T.Group()
  g.position.set(leak[0], 0, leak[2])
  scene.add(g)
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.045, 0.22, 2.8, 32, 1, true),
    new T.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.19,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  beam.position.y = 1.4
  const disc = (size: number, mat: T.Material, y: number) => {
    const m = new T.Mesh(new T.CircleGeometry(size, 48), mat)
    m.rotation.x = -Math.PI / 2
    m.position.y = y
    g.add(m)
    return m
  }
  const water = disc(
    0.55,
    new T.MeshPhysicalMaterial({
      color: 0x5996b2,
      roughness: 0.09,
      metalness: 0.28,
      clearcoat: 1,
      transparent: true,
      opacity: 0.78,
    }),
    0.009,
  )
  water.scale.y = 0.35
  const patch = disc(0.105, new T.MeshBasicMaterial({ color: 0xfff4ce }), 0.012)
  const glow = new T.PointLight(0xffecd0, 2, 2)
  glow.position.y = 0.45
  g.add(beam, glow)
  // Rippling reflections above the wooden deck.
  const highlights = [-0.23, 0.16, 0.27].map((x, i) => {
    const shine = disc(
      0.045,
      new T.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.65 }),
      0.013,
    )
    shine.position.x = x
    shine.scale.x = 1.8 - i * 0.28
    shine.scale.y = 0.33
    return shine
  })
  const drops = Array.from({ length: 4 }, () => {
    const m = new T.Mesh(new T.SphereGeometry(0.014, 8, 6), new T.MeshBasicMaterial({ color: 0xc5efff }))
    const ring = new T.Mesh(
      new T.RingGeometry(0.93, 1, 32),
      new T.MeshBasicMaterial({ color: 0xe6faff, transparent: true }),
    )
    ring.rotation.x = -Math.PI / 2
    m.scale.y = 2
    g.add(m, ring)
    return { m, ring }
  })
  return {
    water,
    patch,
    update(a: DockMotion, ratio: number) {
      highlights.forEach((h, i) => (h.position.z = 0.03 * Math.sin(a.time * 4 + i) + 0.022 * i))
      drops.forEach(({ m, ring }, i) => {
        m.visible = ring.visible = i === 0 || i < ratio * 4
        const x = (i % 2 ? 1 : -1) * 0.085 * i
        m.position.set(x, a.dripY, 0)
        ring.position.set(x, 0.016, 0)
        ring.scale.setScalar(0.02 + 0.18 * a.ripple)
        ring.material.opacity = 1 - a.ripple
      })
    },
  }
}
