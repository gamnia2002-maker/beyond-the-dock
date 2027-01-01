import * as THREE from 'three'

const poolSize = 360
const ambientMotes = 72
const door = new THREE.Vector3(0, 1, 0)
const floor = new THREE.Vector3(0, 0.08, 0)

export class FactoryDust {
  private readonly positions = new THREE.BufferAttribute(new Float32Array(poolSize * 3), 3)
  private readonly colors = new THREE.BufferAttribute(new Float32Array(poolSize * 3), 3)
  private readonly velocity = new Float32Array(poolSize * 3)
  private readonly life = new Float32Array(poolSize)
  private readonly duration = new Float32Array(poolSize)
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private ambient = 0
  private count = 0
  private limit = poolSize
  private doors = 0
  private forklifts = 0
  private disposed = false

  constructor(parent?: THREE.Object3D) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.PointsMaterial({
      size: 0.026, transparent: true, opacity: 0.34, depthWrite: false,
      vertexColors: true, blending: THREE.AdditiveBlending,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
    parent?.add(this.points)
    this.update(0, 1)
  }

  triggerDoorBurst(origin = door) {
    if (this.disposed) return
    this.doors++
    this.burst(origin, 64, true)
  }

  triggerForkliftBurst(origin = floor) {
    if (this.disposed) return
    this.forklifts++
    this.burst(origin, 24, false)
  }

  private burst(origin: THREE.Vector3, amount: number, puff: boolean) {
    const end = Math.min(this.limit, this.count + Math.round(amount * this.limit / poolSize))
    while (this.count < end) {
      const i = this.count++
      const x = Math.random() - 0.5
      const z = Math.random() - 0.5
      this.positions.setXYZ(i, origin.x + x * 1.6, origin.y + Math.random() * (puff ? 1.2 : 0.1), origin.z + z)
      this.velocity[i * 3] = x * (puff ? 1.4 : 0.6)
      this.velocity[i * 3 + 1] = (0.3 + Math.random()) * (puff ? 0.38 : 0.14)
      this.velocity[i * 3 + 2] = puff ? z + 0.55 : z * 0.4
      this.life[i] = this.duration[i] = (puff ? 1.6 : 0.7) + Math.random()
      this.colors.setXYZ(i, 0.8, 0.72, 0.55)
    }
    this.upload()
  }

  private copyParticle(to: number, from: number) {
    this.positions.copyAt(to, this.positions, from)
    this.colors.copyAt(to, this.colors, from)
    this.life[to] = this.life[from]
    this.duration[to] = this.duration[from]
    for (let c = 0; c < 3; c++) this.velocity[to * 3 + c] = this.velocity[from * 3 + c]
  }

  // Keep ambient particles at the front and live bursts packed immediately after them.
  private resizeAmbient(target: number) {
    while (this.ambient > target) this.copyParticle(--this.ambient, --this.count)
    while (this.ambient < target) {
      const i = this.ambient++
      if (i < this.count) this.copyParticle(this.count, i)
      this.count++
      const beam = i % 2
      this.positions.setXYZ(i, (Math.random() - 0.5) * 2.6 - beam * 1.5,
        Math.random() * 4.8, beam * 8.4 + Math.random() * 2)
      this.colors.setXYZ(i, 0.4, 0.36, 0.3)
    }
  }

  /** dt is elapsed time in seconds. */
  update(dt: number, particleRatio: number) {
    if (this.disposed) return
    const ratio = Number.isFinite(particleRatio) ? THREE.MathUtils.clamp(particleRatio, 0.25, 1) : 1
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
    this.limit = Math.floor(poolSize * ratio)
    this.resizeAmbient(Math.floor(ambientMotes * ratio))
    this.count = Math.min(this.count, this.limit)
    const p = this.positions
    for (let i = 0; i < this.ambient; i++) {
      const y = (p.getY(i) + step * (0.04 + (i % 5) * 0.012)) % 4.8
      p.setXYZ(i, p.getX(i) + 0.06 * (Math.sin(y * 3 + i) - Math.sin(p.getY(i) * 3 + i)), y, p.getZ(i))
    }
    for (let i = this.count - 1; i >= this.ambient; i--) {
      this.life[i] -= step
      if (this.life[i] <= 0) {
        this.copyParticle(i, --this.count)
        continue
      }
      const k = i * 3
      p.setXYZ(i, p.getX(i) + this.velocity[k] * step, p.getY(i) + this.velocity[k + 1] * step,
        p.getZ(i) + this.velocity[k + 2] * step)
      const fade = this.life[i] / this.duration[i]
      this.colors.setXYZ(i, 0.8 * fade, 0.72 * fade, 0.55 * fade)
    }
    this.upload()
  }

  private upload() {
    this.points.geometry.setDrawRange(0, this.count)
    this.positions.needsUpdate = true
    this.colors.needsUpdate = true
  }

  stats() {
    return { poolSize, activeCount: this.count, doorBursts: this.doors, forkliftBursts: this.forklifts }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.count = this.ambient = 0
    this.points.removeFromParent()
    this.points.geometry.setDrawRange(0, 0)
    this.points.geometry.dispose()
    this.points.material.dispose()
  }
}
