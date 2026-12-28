import { stages, type ScenarioConfig, type ScenarioId, type EvidenceTarget } from '../contracts/types'
function target(id: string, stage: number, max: number, weight: number, min = 0.1): EvidenceTarget {
  return {
    id,
    stages: stage === 0 ? [stages[0], stages[1]] : [stages[stage]],
    min,
    max,
    weight,
    angle: 45,
    category: stage === 0 ? 'exterior' : 'interior',
  }
}
export function scenario(id: ScenarioId): ScenarioConfig {
  const wet = id === 'G02'
  return {
    id,
    name: wet
      ? { 'zh-TW': '看不見的破洞：穿孔漏光與水濕', en: 'Invisible Pinhole & Water Ingress' }
      : { 'zh-TW': '平安到貨', en: 'Normal Arrival' },
    dimensions: [12.192, 2.438, 2.896],
    number: 'BTDK 409281 7',
    seal: 'SL-884210',
    pallets: Array.from({ length: 12 }, (_, i) => ({
      id: 'P' + String(i + 1).padStart(2, '0'),
      origin: [i % 2 ? 0.55 : -0.55, 0, -1.6 - 1.63 * Math.floor(i / 2)],
      slot: [i % 2 ? 3 : -3, 0, 3 + 1.65 * Math.floor(i / 2)],
      wet: wet && [8, 9, 10].includes(i),
      unloaded: false,
    })),
    targets: [
      target('exterior', 0, 15, 10, 2),
      target('seal', 0, 1.35, 15),
      target('stowage', 2, 6, wet ? 8 : 20, 1),
      ...(wet
        ? [
            target('hole', 2, 4, 5),
            target('water', 2, 4, 5),
            ...['P09', 'P10', 'P11'].map((p) => target(p, 4, 3, 4)),
          ]
        : [target('P01', 4, 3, 10)]),
    ],
  }
}
