import type { ShiftGame } from '../gameplay/shiftGame'
import type { QualityLevel } from '../contracts/types'
import type { LightingPreset } from '../world/lighting/indirectMixer'
import { messages } from './i18n'
import { joystick } from '../controls/freeMovement'
import { next } from '../core/state-machine'
import { decision, receiptForm } from './receipts'
import { photoAlbum } from './photoAlbum'
import { scoreCard, offerShare } from '../export/scoreCard'
import { releaseMessages, renderEirWorkbench } from './eirPanel'
const paths: Record<string, string> = {
  album: 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h1',
  mute: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  unmute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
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
paths.pause = 'M7 4h3v16H7z M14 4h3v16h-3z'
paths.rotate = 'M8 5h13v9H8z M4 6a10 10 0 0 0 12 14 M12 17l4 3-3 3'
paths.streak = 'M12 3l2.6 5.6 6 .7-4.4 4.1 1.2 6L12 16.4 6.6 19.4l1.2-6L3.4 9.3l6-.7z'
paths.eir = 'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h6 M9 16h4'
export function hud(game: ShiftGame) {
  const root = document.querySelector('main')!,
    dialog = document.querySelector('dialog')!,
    toast = document.querySelector('output')!
  const t = (k: string) => {
    const m = messages[game.state.language]
    if (k.endsWith('Overview')) return m[k.slice(0, -8)] + ' / ' + m.dock_overview
    if (k.startsWith('tag')) return k.slice(3)
    return m[k] ?? k
  }
  const button = (id: string, label = t(id), style = '') =>
    `<button type="button" data-id="${id}" class="${style}" aria-label="${t(id)}" title="${t(id)}">${label}</button>`
  root.innerHTML = `<header></header><div id="safety-stop-banner" hidden></div><div id="shot-judge-pill" role="status" hidden></div><section id="stick"><i></i></section><i id="aim"></i><div id="v04-carry-bar"></div><aside></aside><section id="tutorial" hidden></section><div id="warning"></div>`
  const rotate = document.createElement('section')
  document.body.append(root.querySelector('#warning')!)
  rotate.id = 'rotate'
  document.body.append(rotate)
  const reset = joystick(root.querySelector('#stick')!, game.view.axis)
  let mode = '',
    timer = 0,
    photoUrl = '',
    previous = false
  const clear = () => {
    game.view.cancel()
    reset()
  }
  let background = false,
    home = true
  try {
    home = !localStorage.getItem('btdk.home.1')
  } catch {}
  rotate.onclick = (e) => {
    if (!(e.target as Element).closest('button')) return
    home = false
    rotate.querySelector('p')?.remove()
    try {
      localStorage.setItem('btdk.home.1', '1')
    } catch {}
  }
  const pause = () => {
    const portrait = innerHeight > innerWidth
    rotate.hidden = !portrait
    game.paused = portrait || document.hidden || background || !!mode
    game.audio.pause(game.paused || !!game.preview || game.shift.ended)
    game.view.disabled = game.paused || !!game.preview
    if (game.paused) clear()
    if (portrait || document.hidden || background) game.audio.stopConfirmation()
  }
  window.addEventListener('resize', pause)
  for (const event of ['blur', 'pagehide'])
    window.addEventListener(event, () => {
      background = true
      pause()
    })
  for (const event of ['focus', 'pageshow'])
    window.addEventListener(event, () => {
      background = false
      pause()
    })
  window.addEventListener('touchcancel', (e) => {
    if (!e.touches.length) clear()
  })
  document.addEventListener('visibilitychange', pause)
  const urls = new Set<string>()
  const cleanup = () => {
    urls.forEach((url) => URL.revokeObjectURL(url))
    urls.clear()
  }
  const close = () => {
    cleanup()
    dialog.replaceChildren()
    mode = ''
    dialog.close()
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    photoUrl = ''
    pause()
  }
  function modal(id: string, html: string, locked = false) {
    cleanup()
    mode = id
    dialog.innerHTML = `<div class="cap"><strong>BEYOND THE DOCK / SHIFT 01</strong>${locked ? '' : button('close', icon('close'))}</div>${html}`
    if (!dialog.open) dialog.show()
    dialog.querySelector('button')?.focus({ preventScroll: true })
    dialog.scrollTop = 0
    pause()
  }
  const number = () => String(game.shift.index).padStart(3, '0')
  function debrief() {
    const s = game.state,
      r = s.report,
      h = game.shift
    const metrics = [
      [t('streak'), h.streak],
      [t('processed'), h.processed],
      [t('average'), h.average.toFixed(1)],
      [t('critical'), h.ended ? h.criticalMisses : (r?.criticalMisses ?? 0)],
    ]
    modal(
      'summary',
      `<div class="result"><div><h2>${h.ended ? t('ended') : t('truck') + ' ' + number()}</h2>
      ${r ? `<b>${r.score}</b> / 100<br>${t('total')}` : ''}</div>
      <dl>${metrics.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>
      ${(() => {
        const v4 = game.v04?.settlement
        if (!v4) return r?.feedback[s.language].map((x) => '<p>' + x + '</p>').join('') ?? ''
        const cats: Array<[string, number, number]> = [
          ['cat_exterior_seal', v4.breakdown.exterior_seal, 15],
          ['cat_original_photos', v4.breakdown.original_photos, 25],
          ['cat_causal_link', v4.breakdown.causal_link, 10],
          ['cat_tally', v4.breakdown.tally, 10],
          ['cat_carton_handling', v4.breakdown.carton_handling, 15],
          ['cat_pod', v4.breakdown.pod, 10],
          ['cat_eir', v4.breakdown.eir, 10],
          ['cat_reporting', v4.breakdown.reporting, 5],
        ]
        const score = (n: number) => String(Math.round(n * 10) / 10)
        // Findings first. The standing disclaimer closes the list as a note.
        const note = (c: { id: string }) => Number(c.id === 'spatial_disclaimer')
        const cards = [...v4.debriefCards].sort((a, b) => note(a) - note(b))
        return `<section class="v04-settlement">
          <h3><span>${t('v04_score_title')}</span><strong>${score(v4.score)} <small>/ 100</small></strong></h3>
          <div class="v04-score-grid">${cats.map(([k, val, max]) => `<div class="${val < max / 2 ? 'low' : ''}"><span>${t(k)}</span><b>${score(val)} <small>/ ${max}</small></b><i aria-hidden="true" style="--fill:${val / max}"></i></div>`).join('')}</div>
          <div class="v04-debrief-cards">${cards.map((c) => `<p class="debrief-${c.id}">${c[s.language]}</p>`).join('')}</div>
        </section>`
      })()}
      ${s.tutorial ? '<p>' + t('practice') + '</p>' : ''}
      <footer>${button('album')}${button('card')}${h.ended ? button('start', t('start'), 'primary') : button('release', t('release'), 'primary') + button('review') + button('end')}</footer><small>Gary Chen</small>`,
      true,
    )
  }
  function settings() {
    modal(
      'pause',
      `<h2>${t('pause')}</h2><p>WASD / ${t('move')} · ${t('drag')} · E / ${t('interact')}</p>
      <label>${t('quality')} <select id="quality">${['low', 'medium', 'high'].map((q) => `<option value="${q}" ${game.state.quality === q ? 'selected' : ''}>${t(q)}</option>`).join('')}</select></label>
      <label>${t('lighting')} <select id="lighting">${['day', 'overcast', 'night'].map((p) => `<option value="${p}" ${game.world.lightingPreset === p ? 'selected' : ''}>${t(p)}</option>`).join('')}</select></label>
      <label><input id="sound" type="checkbox" ${!game.audio.stats.muted ? 'checked' : ''}>${t('sound')}</label>
      <label>${t('volume')}<input type="range" id="volume" min="0" max="1" step="0.01" value="${game.audio.stats.volume}"></label>
      <footer>${button('restartTutorial')}${button('language')}${button('back', t('back'), 'primary')}${game.moving ? '' : button('end')}</footer>`,
    )
  }
  async function board(prior = false) {
    previous = prior
    const s = prior ? await game.archive.read(game.shift.id + '/' + (game.shift.index - 1)) : game.state
    if (!s) return
    const c = s.incident,
      m = c?.manifest
    const signing = !prior && !game.moving && !s.report && s.stage === 'pod_and_debrief'
    const tally = s.tally.join(' · ') || t('empty')
    const review =
      s.report && c
        ? `<p>${c.anomalies.map(t).join(' · ') || t('normal')} / ${c.seal}</p>
      ${Object.entries(c.affected)
        .map(([k, v]) => '<p>' + t(k) + ' · ' + v.join(', ') + '</p>')
        .join('')}
      <p>POD / ${s.pod?.record?.exceptions.map(t).join(', ') || t('none')}${c.eirApplicable ? ' · EIR / ' + (s.pod?.eir?.exceptions.map(t).join(', ') || t('none')) : ''}</p>
      <p>${s.report.score} / 100 · ${s.report.feedback[s.language].join(' · ')}</p>`
        : ''
    modal(
      'board',
      `<h2>${prior ? t('prior') : t('board')}</h2>
      ${m ? `<p>${t('manifest')} / ${m.reference} · ${m.number} · ${m.seal} · ${t('expected')} 12 · POD ${c?.eirApplicable ? '/ EIR' : ''}</p>` : ''}
      <p>${t('tally')} (${s.tally.length}) / ${tally}</p>${review || '<p>' + t('evidenceGuide') + '</p>'}
      ${!prior && !game.moving && s.stage === 'tally_and_inspection' ? button('pod', t('pod'), 'primary') : ''}
      ${!prior && game.shift.index > 1 ? button('prior') : ''}
      ${button('album')}
      <details><summary>${t('photos')} / ${s.photos.length}</summary><div id="photos">${s.photos.map((p, i) => button('photo' + i, i + 1 + ' · ' + p.hits.map(t).join(', ') + ' / ' + p.grade)).join('')}</div><img hidden alt="${t('photos')}"></details>
      <details><summary>${t('events')}</summary>${s.events.map((e) => t(e.id)).join(' · ')}</details>
      ${signing ? receiptForm(s, t) : ''}`,
    )
    const form = dialog.querySelector('form')
    if (form)
      form.onsubmit = (e) => {
        e.preventDefault()
        const d = decision(form)
        close()
        game.signPod(d)
      }
  }
  async function showPhoto(index: number) {
    const key = game.shift.id + '/' + (game.shift.index - Number(previous))
    const s = previous ? await game.archive.read(key) : game.state
    const img = dialog.querySelector('img')
    const photo = s?.photos[index]
    const blob = await game.archive.image(key, photo?.legacyIndex ?? photo?.photoId ?? index)
    if (!blob || !img?.isConnected) return
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    img.src = photoUrl = URL.createObjectURL(blob)
    img.hidden = false
  }
  function openEir() {
    modal('eir', '<section id="eir-workbench"></section>')
    renderEirWorkbench(dialog.querySelector('#eir-workbench')!, game, t, () => {
      update()
    })
  }
  async function album() {
    modal('album', '<h2>' + t('album') + '</h2><section id="album"></section>')
    await photoAlbum(dialog.querySelector('#album')!, game, t, urls)
  }
  function card() {
    const url = scoreCard(game.shift, game.state)
    modal(
      'card',
      `<img id="score-card" alt="${t('card')}" src="${url}"><footer>${button('share')}<a download="beyond-the-dock.png" href="${url}">${t('download')}</a></footer>`,
    )
    offerShare(dialog.querySelector('[data-id=share]')!, url)
  }
  function restart() {
    close()
    game.restartTutorial()
    start.copy(game.world.camera.position)
    facing.copy(game.world.camera.quaternion)
    update()
  }
  function skip() {
    game.skipTutorial()
    update()
  }
  function audioSettings(opts: { muted?: boolean; volume?: number }) {
    const stats = game.audio.configure(opts)
    const id = stats.muted ? 'unmute' : 'mute'
    root.querySelector('[data-id=mute],[data-id=unmute]')!.outerHTML = button(id, icon(id))
    return stats
  }
  const summary = () => game.shift.ended || (!!game.state.report && !game.moving)
  function run(id: string) {
    if (innerHeight > innerWidth || document.hidden) return
    if (id === 'close' || id === 'back') {
      close()
      if (summary()) debrief()
      return
    }
    if (id === 'album') {
      void album()
      return
    }
    if (id === 'eir') {
      openEir()
      return
    }
    if (id === 'safety-confirm') {
      game.v04?.confirmSafetyStop()
      update()
      return
    }
    if (id === 'card') return card()
    if (id === 'restartTutorial') return restart()
    if (id === 'skip') return skip()
    if (id === 'mute' || id === 'unmute') {
      audioSettings({ muted: id === 'mute' })
      return
    }
    if (id === 'pause') {
      settings()
      return
    }
    if (id === 'language') {
      game.setLanguage(game.state.language === 'en' ? 'zh-TW' : 'en')
      if (mode === 'pause') settings()
      return
    }
    if (id === 'board' || id === 'review' || id === 'prior') {
      void board(id === 'prior')
      return
    }
    if (id.startsWith('photo')) {
      void showPhoto(Number(id.slice(5)))
      return
    }
    if (game.preview) return
    if (id === 'end') {
      close()
      game.end()
      return
    }
    if (id === 'start') {
      close()
      game.start()
      return
    }
    if (id === 'release') {
      const rel = game.v04?.checkRelease()
      if (rel?.hardBlocked) {
        modal(
          'safety',
          `<h2>${t('release_blocked_title')}</h2>${releaseMessages(rel.blockReasons, t).map((m) => '<p>' + m + '</p>').join('')}<footer>${button('back')}${button('eir', t('eir'), 'primary')}</footer>`,
        )
        return
      }
      const warnHtml = rel && !rel.eirComplete ? `<p class="eir-warn-text">${t('release_eir_warn')}</p>` : ''
      modal(
        'safety',
        `<h2>${t('safety')}</h2>${warnHtml}<footer>${button('back')}${button('eir')}${button('safe', t('release'), 'primary')}</footer>`,
      )
      return
    }
    if (id === 'safe' && mode === 'safety') {
      close()
      game.release(true)
      return
    }
    if (id === 'pod') {
      game.performAction('pod')
      void board()
      return
    }
    if (game.paused) return
    if (id === 'camera' && !game.moving) {
      if (game.v04?.heldCartonId) {
        toast.textContent = t('carry_no_camera')
        toast.className = 'show'
        clearTimeout(timer)
        timer = window.setTimeout(() => (toast.className = ''), 1650)
        return
      }
      const p = game.triggerCapture()
      toast.textContent =
        t(p.delta ? 'saved' : p.hits.length ? 'repeat' : 'miss') + ' · ' + p.hits.map(t).join(' / ')
      toast.className = 'show'
      clearTimeout(timer)
      timer = window.setTimeout(() => (toast.className = ''), 1650)
    }
    if (id === 'flashlight') game.performAction(id)
    if (id === 'interact' && game.action) game.performAction(game.action)
  }
  dialog.onchange = (e) => {
    const el = e.target as HTMLInputElement
    if (el.id === 'quality') game.setQuality(el.value as QualityLevel)
    if (el.id === 'lighting') {
      game.world.setLightingPreset(el.value as LightingPreset)
      // The loop rests while settings are open, so draw the new light once.
      game.frame(0)
    }
    if (el.id === 'sound') audioSettings({ muted: !el.checked })
  }
  dialog.oninput = (e) => {
    const el = e.target as HTMLInputElement
    if (el.id === 'volume') audioSettings({ volume: el.valueAsNumber })
  }
  root.onclick = dialog.onclick = (e) => {
    const id = (e.target as HTMLElement).closest('button')?.dataset.id
    if (id) run(id)
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (innerHeight > innerWidth || document.hidden) return
    if (mode) {
      if (
        (e.key === 'Escape' || (e.key === 'Tab' && mode === 'board' && !dialog.querySelector('form'))) &&
        mode !== 'summary'
      ) {
        e.preventDefault()
        run('close')
      }
      return
    }
    const id = (
      { e: 'interact', c: 'camera', f: 'flashlight', tab: 'board', escape: 'pause' } as Record<string, string>
    )[e.key.toLowerCase()]
    if (id) {
      e.preventDefault()
      run(id)
    }
  })
  game.subscribe(() => {
    const s = game.state
    document.documentElement.lang = s.language
    rotate.innerHTML =
      '<div class="turn" aria-hidden="true"><i></i>' +
      icon('rotate') +
      '</div><strong>' +
      t('rotateTitle') +
      '</strong><span>' +
      t('rotate') +
      '</span><small>BEYOND THE DOCK / Gary Chen</small>' +
      (home ? '<p><span>' + t('home') + '</span>' + button('close', icon('close'), 'dismiss') + '</p>' : '')
    const hint = game.moving
      ? game.life.phase
      : s.pending === 'unload'
        ? 'danger'
        : s.pending
          ? 'waiting'
          : (
              {
                inspect: 'hint',
                cut: 'check',
                unlock: 'rods',
                open: 'stand',
                unload: 'inside',
                pod: 'count',
                sign: 'ready',
              } as Record<string, string>
            )[next(s)]
    root.querySelector('header')!.innerHTML =
      `<div><strong>BEYOND THE DOCK</strong> / ${t('truck')} ${number()} · ${t(game.moving ? game.life.phase : s.stage)}<p>${t(hint || 'waiting')}</p></div><section class="tools"><span class="pill" title="${t('streak')}" aria-label="${t('streak')} ${game.shift.streak}">${icon('streak')}<b>${game.shift.streak}</b></span>${button('eir', icon('eir'))}${button('album', icon('album'))}${button(game.audio.stats.muted ? 'unmute' : 'mute', icon(game.audio.stats.muted ? 'unmute' : 'mute'))}${button('language')}</section>`
    root.querySelector('aside')!.innerHTML =
      button('interact', t('interact'), 'primary') +
      '<nav>' +
      [
        ['flashlight', 'F'],
        ['camera', 'C'],
        ['board', 'Tab'],
        ['pause', 'Esc'],
      ]
        .map(([id, key]) =>
          button(
            id,
            icon(id) + '<kbd>' + key + '</kbd>',
            id === 'camera' ? 'shutter' : id === 'flashlight' && s.flashlight ? 'active' : '',
          ),
        )
        .join('') +
      '</nav>'
    if (summary()) debrief()
    else if (mode === 'summary' || game.preview) close()
    pause()
  })
  // v0.4 Carry controls: 0.4s hold-to-grab ring, place, suspected mark
  const carryBar = root.querySelector<HTMLElement>('#v04-carry-bar')!
  let holdTimer = 0
  let holdTargetId: string | null = null
  const marks: Array<'suspected_wet' | 'suspected_crushed' | 'needs_check' | undefined> = ['suspected_wet', 'suspected_crushed', 'needs_check', undefined]
  function showToast(msg: string) {
    toast.textContent = msg
    toast.className = 'show'
    clearTimeout(timer)
    timer = window.setTimeout(() => (toast.className = ''), 1850)
  }
  function paintCarryBar() {
    const v04 = game.v04
    if (!v04 || game.moving || game.preview) {
      carryBar.innerHTML = ''
      return
    }
    const held = v04.heldCartonId
    const target = v04.targetedCartonId
    if (held) {
      const valid = v04.preview?.valid ?? false
      carryBar.innerHTML = `<span class="carry-badge">${t('carrying_badge')} · ${held}</span>
        <button type="button" id="place-carton-btn" class="${valid ? 'valid' : 'blocked'}">${icon(valid ? 'check' : 'close')}${valid ? t('place_carton') : t('place_blocked')}</button>`
      carryBar.querySelector<HTMLButtonElement>('#place-carton-btn')!.onclick = () => {
        const res = v04.placeCarton()
        game.persistProgress()
        if (!res.ok) showToast(t('place_blocked'))
        else if (res.inHold) showToast(t('placed_hold'))
        else if (res.inAccepted) showToast(t('placed_accepted'))
        else showToast(t('placed_staged'))
        paintCarryBar()
      }
      return
    }
    if (target) {
      const rec = v04.log.cartons.find((c) => c.cartonId === target)
      carryBar.innerHTML = `<button type="button" id="hold-grab-btn" class="hold-btn" aria-label="${t('hold_grab')}">
          <svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-bg" cx="18" cy="18" r="15"/><circle class="ring-fill" cx="18" cy="18" r="15"/></svg>
          <span>${t('hold_grab')} · ${target}</span>
        </button>
        <button type="button" id="mark-carton-btn" class="mark-btn ${rec?.playerMark ? 'marked' : ''}">${t('mark_carton')}${rec?.playerMark ? ' · ' + t('mark_' + rec.playerMark) : ''}</button>`
      const grabBtn = carryBar.querySelector<HTMLButtonElement>('#hold-grab-btn')!
      const cancelHold = () => {
        clearTimeout(holdTimer)
        holdTimer = 0
        holdTargetId = null
        grabBtn.classList.remove('holding')
      }
      grabBtn.onpointerdown = () => {
        cancelHold()
        holdTargetId = target
        grabBtn.classList.add('holding')
        holdTimer = window.setTimeout(() => {
          grabBtn.classList.remove('holding')
          if (!holdTargetId) return
          const res = v04.grabCarton(holdTargetId)
          game.persistProgress()
          if (!res.ok) {
            showToast(res.reason === 'heavy' ? t('grab_heavy') : t('grab_unstable'))
          }
          paintCarryBar()
        }, 400)
      }
      grabBtn.onpointerup = grabBtn.onpointercancel = grabBtn.onpointerleave = cancelHold
      carryBar.querySelector<HTMLButtonElement>('#mark-carton-btn')!.onclick = () => {
        const curIdx = marks.indexOf(rec?.playerMark)
        const nextMark = marks[(curIdx + 1) % marks.length]
        v04.markCarton(target, nextMark)
        game.persistProgress()
        paintCarryBar()
      }
    } else {
      carryBar.innerHTML = ''
    }
  }
  const guide = root.querySelector<HTMLElement>('#tutorial')!
  const start = game.world.camera.position.clone()
  const facing = game.world.camera.quaternion.clone()
  let guideKey = ''
  const shotPill = root.querySelector<HTMLElement>('#shot-judge-pill')!
  let shownShot: typeof game.v04.lastShot,
    shotUntil = 0
  function update() {
    const tutorial = game.tutorial
    if (
      game.state.tutorial &&
      !game.paused &&
      (game.world.camera.position.distanceTo(start) > 0.18 ||
        game.world.camera.quaternion.angleTo(facing) > 0.1)
    )
      tutorial.advance(1)
    const { node, step, active } = tutorial.state
    const visible = active && !!game.state.tutorial && !game.preview && !game.moving
    const key = [visible, step, game.state.language].join('/')
    if (key !== guideKey || (visible && !root.querySelector('.spot'))) {
      guideKey = key
      guide.hidden = !visible
      root.querySelector('.spot')?.classList.remove('spot')
      if (visible) {
        const track = Array.from(
          { length: 6 },
          (_, i) => `<i class="${i < step ? 'done' : i === step ? 'now' : ''}"></i>`,
        )
        guide.innerHTML = `<b>0${step + 1} / 06</b><strong>${t(node + '_title')}</strong>${button('skip')}<p>${t(node)}</p><div aria-hidden="true">${track.join('')}</div>`
        const selector = [
          '#stick',
          '[data-id=interact]',
          '[data-id=camera]',
          '[data-id=flashlight]',
          '[data-id=interact]',
          '[data-id=board]',
        ][step]
        root.querySelector(selector)?.classList.add('spot')
      }
    }
    const el = root.querySelector<HTMLButtonElement>('[data-id=interact]')!,
      id = game.action
    el.disabled = !id
    const label = (id.startsWith('P') ? t('tally') + ' ' : '') + t(id || 'interact') + ' · E'
    if (el.textContent !== label) {
      el.textContent = label
      el.setAttribute('aria-label', label)
    }
    // Safety-stop banner & carry bar sync
    const safetyBanner = root.querySelector<HTMLElement>('#safety-stop-banner')!
    if (game.v04?.safetyStopActive && !game.preview) {
      safetyBanner.hidden = false
      const html = `<strong>${t('safety_stop_title')}</strong><span>${t('safety_stop_body')}</span>${button('safety-confirm', t('safety_stop_confirm'), 'primary')}`
      if (safetyBanner.innerHTML !== html) safetyBanner.innerHTML = html
    } else {
      safetyBanner.hidden = true
    }
    // Each shot is judged once on screen, then the pill clears the view again.
    const shot = game.v04?.lastShot
    if (shot !== shownShot) {
      shownShot = shot
      shotUntil = performance.now() + 4500
    }
    shotPill.hidden = !shot || performance.now() > shotUntil || !!game.preview || game.moving
    if (shot && !shotPill.hidden) {
      const reason = game.state.language === 'zh-TW' ? shot.reasonZh : shot.reasonEn
      shotPill.className = shot.valid ? 'valid' : 'invalid'
      if (shotPill.textContent !== reason) shotPill.textContent = reason
    }
    const carryKey = [game.v04?.heldCartonId ?? '', game.v04?.targetedCartonId ?? '', String(game.v04?.preview?.valid ?? ''), game.state.language].join('|')
    if (carryBar.dataset.key !== carryKey) {
      carryBar.dataset.key = carryKey
      paintCarryBar()
    }
    const warning = document.querySelector('#warning')!
    if (game.warning && warning.textContent !== t('storage')) warning.textContent = t('storage')
  }
  update()
  return { update, close, restart, skip, settings, audioSettings, album, card, openEir, debrief }
}
