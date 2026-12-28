import type { GameState, PodDecision, ClaimsReadinessReport } from '../contracts/types'
import { scenario } from '../scenarios/scenarios'
import { recorded } from '../evidence/evidence-scorer'
export const tally = (s: GameState) => s.pallets.filter((p) => s.tally.includes(p.id)).length
export function correct(s: GameState, d: PodDecision) {
  const note = d.note?.trim() || ''
  if (s.scenario === 'G01') return d.type === 'clean' && !d.wet && !note
  const affirmative = /\b(wet|wetness|water|soaked|soaking|damp)\b|濕|水漬|進水/i.test(note)
  const negative =
    /\b(no|not|without)\s+(?:signs of )?(?:wet|water|soak|damp)|(?:無|未|沒有)(?:發現)?(?:水濕|受濕|進水|水漬)/i.test(
      note,
    )
  return d.type === 'qualified' && affirmative && !negative
}
export function report(s: GameState, d: PodDecision): ClaimsReadinessReport {
  const targets = scenario(s.scenario).targets
  const points = (key: string) =>
    targets.reduce((n, t) => n + (t.category === key && recorded(s, t.id) ? t.weight : 0), 0)
  const breakdown = {
    exterior: points('exterior'),
    interior: points('interior'),
    tally: Math.round((tally(s) * 15) / 12),
    clause: correct(s, d) ? 20 : 0,
    discipline: (recorded(s, 'seal') ? 5 : 0) + (recorded(s, 'stowage') ? 5 : 0),
  }
  const missing = targets.filter((t) => !recorded(s, t.id))
  const names: Record<string, string> = {
    seal: '完整封條',
    exterior: '貨櫃外觀',
    water: '地板積水',
    hole: '櫃頂穿孔',
    stowage: '原始裝載狀態',
  }
  return {
    score: Object.values(breakdown).reduce((a, b) => a + b),
    breakdown,
    events: s.events.slice(),
    feedback: {
      en: [
        s.scenario === 'G02'
          ? 'Reserve wet damage on P09, P10 and P11 in writing before signing.'
          : 'All 12 pallets arrived dry. A clean receipt fits the facts.',
        missing.length
          ? 'Missing evidence: ' + missing.map((t) => t.id).join(', ')
          : 'Seal and stowage documented before handling.',
        tally(s) < 12 ? 'Reconcile all 12 IDs before signing.' : 'Count verified.',
      ],
      'zh-TW': [
        s.scenario === 'G02'
          ? '簽收前請註明 P09、P10、P11 水濕受損，保留求償權利。'
          : '十二板貨物均乾燥完整，適合清潔簽收。',
        missing.length
          ? '缺少佐證：' + missing.map((t) => names[t.id] || t.id).join('、')
          : '已於拆封及卸貨前保存佐證。',
        tally(s) < 12 ? '簽收前請核對十二板編號。' : '清點無誤。',
      ],
    },
  }
}
