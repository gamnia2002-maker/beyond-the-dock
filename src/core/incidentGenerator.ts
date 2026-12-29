import { anomalies, cargo, type Anomaly } from './incidentRules'
import { initial } from './state-machine'
import type { GameState } from '../contracts/types'

export interface Incident {
  tutorial?: boolean
  seed: number
  generatorVersion: number
  color: number
  number: string
  seal: string
  manifest: { number: string; seal: string; pallets: 12; reference: string }
  eirApplicable: boolean
  anomalies: Anomaly[]
  affected: Partial<Record<Anomaly, string[]>>
  count: number
  severity: number
}
function containerId(serial: number) {
  const digits = String(serial).padStart(6, '0')
  const sum = [12, 31, 14, 32, ...digits.split('').map(Number)].reduce((n, v, i) => n + v * 2 ** i, 0)
  return 'BTDU ' + digits + ' ' + ((sum % 11) % 10)
}
export function generateIncident(seed: number, generatorVersion = 1, fixture?: Anomaly[]): Incident {
  let x = (seed ^ Math.imul(generatorVersion, 0x9e3779b9)) >>> 0
  const random = (limit: number) => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * limit)
  }
  // Permute each hundred-seed block so consecutive training cohorts have exact weights.
  const bucket = ((seed % 100) * 37 + randomOffset(Math.floor(seed / 100), generatorVersion)) % 100
  const n = bucket < 18 ? 0 : bucket < 63 ? 1 : bucket < 90 ? 2 : 3 + random(2)
  const pool = [...anomalies]
  const list = fixture?.slice() ?? Array.from({ length: n }, () => pool.splice(random(pool.length), 1)[0])
  const count = list.includes('shortage') ? 10 + random(2) : 12
  const number = containerId(random(1000000)),
    serial = random(900000) + 100000
  const seal = 'SL-' + serial,
    affected: Incident['affected'] = {}
  for (const k of cargo)
    if (list.includes(k))
      affected[k] =
        k === 'water_ingress'
          ? ['P09', 'P10', 'P11'].slice(0, Math.min(count - 8, 1 + random(3)))
          : ['P' + String(1 + random(count)).padStart(2, '0')]
  return {
    seed,
    generatorVersion,
    number,
    seal,
    count,
    affected,
    anomalies: list,
    severity: 0.7 + random(31) / 100,
    color: [0x2c6473, 0xa6422e, 0x36765a, 0x395786, 0xbe7829][random(5)],
    eirApplicable: !!random(2),
    manifest: {
      number,
      pallets: 12,
      seal: list.includes('seal_mismatch') ? 'SL-' + (serial === 999999 ? 100000 : serial + 1) : seal,
      reference: 'DO-' + seed,
    },
  }
}
function randomOffset(block: number, version: number) {
  return (Math.imul(block ^ version, 2654435761) >>> 0) % 100
}
export function arrival(c: Incident): GameState {
  const s = initial('G01')
  s.incident = c
  s.pallets = s.pallets.slice(0, c.count)
  for (const p of s.pallets) {
    p.origin[0] = Math.sign(p.origin[0]) * 0.715
    p.wet = !!(c.affected.water_ingress ?? c.affected.water_wet)?.includes(p.id)
  }
  return s
}
