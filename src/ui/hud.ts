import type { GameController } from '../gameplay/game-controller'
import { messages } from './i18n'
import { stages, type ScenarioId, type QualityLevel } from '../contracts/types'
import { scenario } from '../scenarios/scenarios'
import { nodes } from '../controls/navigation'
import { next } from '../core/state-machine'
import { recorded } from '../evidence/evidence-scorer'
const paths: Record<string, string> = {
  camera: 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  flashlight: 'M5 3h14v4l-4 5v9H9v-9L5 7z M5 7h14 M12 14v2',
  board: 'M9 5H5v16h14V5h-4 M9 3h6v4H9z M9 12h6M9 16h4',
  reset: 'M4 11a8 8 0 1 1 2 6M4 4v7h7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0 M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  drag: 'M5 10v5a7 7 0 0 0 14 0v-5a7 7 0 0 0-14 0 M12 3v6',
  quality: 'M3 4h18v13H3z M8 21h8 M12 17v4',
  close: 'M5 5l14 14M5 19 19 5',
  check: 'M4 12l5 5L20 6',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 4l9 5',
}
const icon = (id: string) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[id]}"/></svg>`
export function hud(game: GameController) {
  const root = document.querySelector('main')!,
    dialog = document.querySelector('dialog')!,
    toast = document.querySelector('output')!
  let timer = 0,
    change: ScenarioId | undefined
  const tr = (id: string) => messages[game.state.language][id] || id
  const button = (id: string, content: string, cls = '', disabled = false) =>
    `<button data-id="${id}" class="${cls}" aria-label="${tr(id)}" title="${tr(id)}" ${disabled ? 'disabled' : ''}>${content}</button>`
  const tool = (id: string, cls = '') => button(id, icon(id), cls)
  function flash(text: string) {
    clearTimeout(timer)
    toast.textContent = text
    toast.className = 'show'
    timer = window.setTimeout(() => (toast.className = ''), 1800)
  }
  function modal(title: string, body: string) {
    dialog.innerHTML = `<div class="cap"><h2>${tr(title)}</h2>${tool('close')}</div>${body}`
    if (!dialog.open) dialog.showModal()
  }
  const entry = (id: string) =>
    `<div class="item ${recorded(game.state, id) ? 'done' : ''}"><i>${recorded(game.state, id) ? icon('check') : ''}</i>${tr(id)}</div>`
  function pallets() {
    const s = game.state
    return `<h3>${tr('tally')} · ${s.tally.length} / 12</h3><div class="grid">${s.pallets.map((p) => button(p.id, p.id, s.tally.includes(p.id) ? 'on' : '', s.stage !== 'tally_and_inspection')).join('')}</div>`
  }
  function board() {
    const s = game.state
    modal(
      'board',
      `${pallets()}<h3>${tr('targets')}</h3>${scenario(s.scenario)
        .targets.map((t) => entry(t.id))
        .join('')}
  <h3>${tr('photos')} · ${s.photos.length}</h3>${s.photos.map((p) => `<p>${new Date(p.timestamp).toLocaleTimeString(s.language)} · ${p.grade} · ${p.hits.map(tr).join(' / ') || tr('miss')} +${p.delta}</p>`).join('') || tr('empty')}
  <h3>${tr('events')}</h3>${s.events.map((e) => `<p>${e.sequence}. ${tr(e.stage)} / ${tr(e.id)}</p>`).join('') || tr('empty')}`,
    )
  }
  function pod() {
    modal(
      'pod',
      `<p>${tr('tally')} · ${game.state.tally.length} / 12</p><form>
  <label><input type="radio" name="pod" value="clean" checked> ${tr('clean')}</label>
  <label><input type="radio" name="pod" value="qualified"> ${tr('qualified')}</label>
  <fieldset disabled><label><input type="checkbox" id="wet"> ${tr('wet')}</label>
  <textarea maxlength="500" placeholder="${tr('note')}" aria-label="${tr('note')}"></textarea></fieldset>
  <button class="primary">${tr('sign')}${icon('arrow')}</button></form>`,
    )
    const form = dialog.querySelector('form')!,
      area = form.querySelector('textarea')!,
      wet = form.querySelector<HTMLInputElement>('#wet')!
    form.onchange = (e) => {
      form.querySelector('fieldset')!.disabled = form.pod.value === 'clean'
      if (e.target === wet)
        area.value = wet.checked
          ? [area.value, tr('reservation')].filter(Boolean).join(' ')
          : area.value.replace(tr('reservation'), '').trim()
    }
    form.onsubmit = (e) => {
      e.preventDefault()
      game.performAction('pod')
      game.signPod(
        form.pod.value === 'clean'
          ? { type: 'clean' }
          : { type: 'qualified', wet: wet.checked, note: area.value },
      )
      debrief()
    }
  }
  function debrief() {
    const r = game.state.report!
    modal(
      'total',
      `<strong>${r.score} <small>/ 100</small></strong>
  ${Object.entries(r.breakdown)
    .map(([k, n]) => `<p class="row">${tr('score_' + k)}<b>${n}</b></p>`)
    .join('')}
  ${r.feedback[game.state.language].map((v) => `<p>${v}</p>`).join('')}
  <p>Gary Chen</p>${button('again', tr('again'), 'primary')}`,
    )
  }
  function handle(e: Event) {
    const id = (e.target as HTMLElement).closest('button')?.dataset.id
    if (!id) return
    if (id === 'close' || id === 'cancel') {
      dialog.close()
      return
    }
    if (id === 'reset') {
      change = undefined
      modal('reset', `<p>${tr('confirm')}</p>${button('again', tr('reset'), 'primary')}`)
      return
    }
    if (id === 'again') {
      dialog.close()
      change ? game.loadScenario(change) : game.resetGame()
      change = undefined
      return
    }
    if (id === 'language') {
      game.setLanguage(game.state.language === 'en' ? 'zh-TW' : 'en')
      return
    }
    if (id === 'board') {
      board()
      return
    }
    if (id === 'report') {
      debrief()
      return
    }
    if (id === 'camera') {
      if (!game.finder) game.performAction('camera')
      const p = game.triggerCapture()
      flash(
        p.delta
          ? tr('saved') + ' · ' + p.hits.map(tr).join(' / ') + ' +' + p.delta
          : tr(p.hits.length ? 'repeat' : 'miss'),
      )
      return
    }
    if (id === 'exit') {
      game.performAction('camera')
      return
    }
    if (id.startsWith('P')) {
      game.count(id)
      dialog.close()
      return
    }
    if (id === 'pod' || id === 'sign') {
      pod()
      return
    }
    if (nodes(game.state).includes(id)) {
      game.navigate(id)
      return
    }
    game.performAction(id)
    if (id === 'inspect') game.navigate('seal_closeup')
  }
  root.onclick = dialog.onclick = handle
  root.onchange = (e) => {
    const el = e.target as HTMLSelectElement
    if (el.id === 'quality') game.setQuality(el.value as QualityLevel)
    else {
      const id = el.value as ScenarioId
      if (game.state.events.length || game.state.photos.length) {
        el.value = game.state.scenario
        change = id
        modal(
          'scenario',
          `<p>${tr('switch')}</p>${button('again', tr('scenario') + ' ' + id, 'primary')}`,
        )
        dialog.onclose = () => {
          change = undefined
        }
      } else game.loadScenario(id)
    }
  }
  game.subscribe(() => {
    const s = game.state,
      cfg = scenario(s.scenario),
      i = stages.indexOf(s.stage),
      a = s.report ? 'report' : next(s) || s.pending || ''
    if (game.preview) {
      dialog.close()
      toast.className = ''
    }
    document.documentElement.lang = s.language
    const hint = [
      'hint',
      s.events.some((e) => e.id === 'cut') ? 'rods' : 'check',
      s.scenario === 'G02' ? 'warning' : 'inside',
      'danger',
      'count',
      'ready',
    ][i]
    const selection = (id: string, values: string[], active: string) =>
      `<select id="${id}" aria-label="${tr(id)}">${values.map((v) => `<option value="${v}" ${active === v ? 'selected' : ''}>${tr(v)}</option>`).join('')}</select>`
    root.innerHTML = `<header>
   <div class="brand"><svg viewBox="0 0 36 32"><path d="M1 8 17 0l17 8-17 8zM1 12l14 7v12L1 24zM20 19l14-7v12l-14 7z"/></svg>BEYOND THE DOCK</div>
   <div class="scenario">${selection('scenario', ['G01', 'G02'], s.scenario)}<span>${cfg.name[s.language]}</span></div>
   <div class="badge">${tr('stage')} 0${i + 1} / 06</div><div class="settings">${button('language', s.language === 'en' ? '繁中' : 'EN')}<div>${icon('quality')}${selection('quality', ['low', 'medium', 'high'], s.quality)}</div>${tool('reset')}</div>
  </header>
  <section class="mission">
  <div class="step">${tr('stage')} 0${i + 1} <span>/ 06</span><div class="progress">${stages.map((_, n) => `<b class="${n <= i ? 'lit' : ''}"></b>`).join('')}</div></div>
  <h1>${tr(s.stage)}</h1>
  <p>${tr(hint)}</p>
  ${
    i === 1 && s.events.some((e) => e.id === 'cut')
      ? ''
      : i < 3
        ? cfg.targets
            .filter((t) => t.stages.includes(s.stage))
            .map((t) => entry(t.id))
            .join('')
        : i === 3
          ? `<progress max="12" value="${s.pallets.filter((p) => p.unloaded).length}"></progress> ${s.pallets.filter((p) => p.unloaded).length}/12`
          : i === 4
            ? pallets()
            : ''
  }
  </section>
  <div class="reticle ${game.finder ? 'finder' : ''}">${game.finder ? `<b></b><b></b><b></b><b></b>${button('exit', icon('close'))}` : ''}</div>
  <footer>
  <div class="info">${icon('box')} ${cfg.number} <span>/</span> ${cfg.seal}</div>
  <nav>${icon('pin')}${nodes(s)
    .map((n) => button(n, tr(n), game.node === n ? 'active' : ''))
    .join('')}</nav>
  <div class="actions">${button('board', icon('board') + '<span>' + tr('board') + '</span><em>' + s.photos.length + '</em>')}
  ${tool('flashlight', s.flashlight ? 'on' : '')}
  ${button('camera', icon('camera'), 'shutter', !!s.pod)}
  ${button(a, tr(a) + (s.pending ? ' ...' : icon('arrow')), 'primary', !!s.pending)}</div>
  </footer>
  <aside>${icon('drag')} ${tr('drag')} <kbd>W A S D</kbd></aside>`
  })
}
