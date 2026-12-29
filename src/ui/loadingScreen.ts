import { LoadingTracker, weights, type Stage } from '../core/loadingTracker'
import type { Language } from '../contracts/types'
const labels = {
  init: ['正在初始化模擬器', 'Initializing simulator'],
  scene: ['正在建立收貨碼頭', 'Building the receiving dock'],
  materials: ['正在準備現場光影與材質', 'Preparing lighting and materials'],
  shader: ['正在預熱渲染引擎', 'Warming up the rendering engine'],
  restore: ['正在恢復當班紀錄', 'Restoring your shift'],
  ready: ['碼頭準備就緒', 'Dock ready'],
  slow: ['場景準備時間較長，請稍候。', 'Preparing the scene is taking longer than expected.'],
  timeout: ['場景準備逾時', 'Scene preparation timed out'],
  failed: ['無法建立場景，請重新載入。', 'Scene unavailable. Please reload.'],
  wait: ['繼續等待', 'Keep waiting'],
  reload: ['重新載入', 'Reload'],
  begin: ['開始作業', 'Begin operations'],
}
const tips = [
  ['剪除封條前，先確認編號並保留原始狀態照片。', 'Verify and photograph the seal before removal.'],
  [
    '卸貨前的原始裝載狀態，可能是重要的調查證據。',
    'The original loading condition may provide important evidence.',
  ],
  ['外箱完好，不代表內部貨物必然無損。', 'Intact packaging does not guarantee undamaged cargo.'],
  ['簽收時應如實記錄已發現的異常。', 'Record observed discrepancies accurately upon receipt.'],
  [
    '水濕痕跡可能提供線索，但不一定能證明肇因。',
    'Water marks may provide clues but do not necessarily establish causation.',
  ],
]
type Preview = { progress?: number; elapsedMs?: number; language?: Language; stage?: Stage; error?: string }
export function loadingScreen(tracker: LoadingTracker, language: Language) {
  const el = document.createElement('section')
  el.id = 'loading'
  el.innerHTML = `<div class="brand"><strong>BEYOND SERIES · 03</strong><h1>BEYOND THE DOCK</h1>
    <div>貨物到達後的前 30 分鐘</div><small>The first 30 minutes matter.</small></div>
    <div class="load-work"><div role="status"><span></span><b></b></div>
    <div role="progressbar" aria-label="BEYOND THE DOCK"><i></i></div><p></p>
    <div class="recovery"><div></div><button></button> <button class="primary"></button></div></div>
    <small>Designed by Gary Chen</small>`
  document.body.append(el)
  const [wait, reload] = el.querySelectorAll('button'),
    recovery = el.querySelector<HTMLElement>('.recovery')!
  const bar = el.querySelector('[role=progressbar]')!
  let preview: Preview | undefined,
    timer = 0,
    fade = 0
  function state() {
    const real = tracker.state
    if (!preview) return { ...real, visible: !el.hidden, preview: false }
    const elapsedMs = preview?.elapsedMs ?? 0,
      progress = Math.max(0, Math.min(100, preview?.progress ?? 35))
    let n = 0
    const stage =
      (Object.keys(weights) as Stage[]).find((k) => (n += weights[k]) > progress) ?? ('ready' as const)
    return {
      ...real,
      elapsedMs,
      progress,
      stage: preview.stage ?? stage,
      ready: progress === 100,
      error: preview.error ?? '',
      timeout: elapsedMs >= 60000 ? 60 : elapsedMs >= 30000 ? 30 : elapsedMs >= 10000 ? 10 : 0,
      visible: !el.hidden,
      preview: true,
      canDismiss: progress === 100,
    }
  }
  function dismiss() {
    clearInterval(timer)
    clearTimeout(fade)
    el.hidden = true
    preview = undefined
    el.classList.remove('leaving', 'preview')
  }
  function paint() {
    const s = state(),
      i = (preview?.language ?? language) === 'en' ? 1 : 0
    const put = (selector: string, value: string) => {
      const node = el.querySelector(selector)!
      if (node.textContent !== value) node.textContent = value
    }
    put('span', labels[s.stage][i])
    if (s.ready) bar.setAttribute('aria-valuetext', labels.begin[i])
    else bar.removeAttribute('aria-valuetext')
    put('b', s.progress + '%')
    bar.setAttribute('aria-valuenow', String(s.progress))
    el.style.setProperty('--progress', s.progress + '%')
    put('p', tips[Math.floor(s.elapsedMs / 5000) % tips.length][i])
    recovery.hidden = !s.timeout && !s.error
    put('.recovery div', labels[s.error ? 'failed' : s.timeout === 60 ? 'timeout' : 'slow'][i])
    wait.hidden = !!s.error || s.timeout < 30
    reload.hidden = !s.error && s.timeout < 30
    put('button', labels.wait[i])
    put('.primary', labels.reload[i])
    if (!preview && s.canDismiss && !el.classList.contains('leaving')) {
      el.classList.add('leaving')
      clearInterval(timer)
      fade = window.setTimeout(dismiss, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350)
    }
  }
  wait.onclick = () => {
    if (preview) preview.elapsedMs = 0
    else tracker.keepWaiting()
    paint()
  }
  reload.onclick = () => location.reload()
  timer = window.setInterval(paint, 100)
  paint()
  return {
    get visible() {
      return !el.hidden
    },
    paint,
    state,
    dismiss,
    preview(opts: Preview) {
      dismiss()
      preview = opts
      el.hidden = false
      el.classList.add('preview')
      paint()
    },
  }
}
