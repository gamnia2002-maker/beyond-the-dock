import { anomalies, equipment, seals, cargo, type Anomaly, type Receipt } from '../core/incidentRules'
import type { GameState, PodDecision } from '../contracts/types'

type Translate = (key: string) => string
export function receiptForm(s: GameState, t: Translate) {
  const group = (name: string, keys: readonly Anomaly[]) => `<fieldset><legend>${t(name + 'Title')}</legend>
    ${keys
      .map((k) => {
        const field = name + '-' + k
        let input = ''
        if (k === 'seal_mismatch') input = `<input name="${field}" placeholder="${t('physical')}">`
        if (k === 'water_wet' || cargo.some((a) => a === k))
          input = `<input name="${field}" placeholder="${t('affected')}">`
        if (k === 'shortage')
          input = `<span>${t('expected')} 12 / ${t('actual')} <input name="${field}" type="number" min="0" max="12"></span>`
        return `<label><input type="checkbox" name="${name}" value="${k}">${t(k)}${input}</label>`
      })
      .join('')}</fieldset>`
  return `<form>${group('pod', s.tutorial ? anomalies.map((k) => (k === 'water_ingress' ? 'water_wet' : k)) : anomalies)}${s.incident?.eirApplicable ? group('eir', [...equipment, ...seals]) : ''}
    <label><input type="radio" name="type" value="clean" required>${t('clean')}</label>
    <label><input type="radio" name="type" value="qualified" required>${t('qualified')}</label>
    <button class="primary">${t('sign')}</button></form>`
}
export function decision(form: HTMLFormElement): PodDecision {
  const data = new FormData(form)
  function read(key: string): Receipt {
    const exceptions = data.getAll(key) as Anomaly[]
    const field = (k: string) =>
      String(data.get(key + '-' + k) ?? '')
        .trim()
        .toUpperCase()
    const r: Receipt = { exceptions, affected: {} }
    for (const k of exceptions) {
      if (k === 'shortage') {
        r.expected = 12
        r.actual = Number(field(k))
      }
      if (k === 'seal_mismatch') r.seal = field(k)
      if (k === 'water_wet' || cargo.some((a) => a === k))
        r.affected![k] = field(k)
          .split(/[\s,、，]+/)
          .filter((x) => /^P\d\d$/.test(x))
    }
    return r
  }
  return {
    type: data.get('type') as PodDecision['type'],
    record: read('pod'),
    eir: form.querySelector('[name=eir]') ? read('eir') : undefined,
  }
}
