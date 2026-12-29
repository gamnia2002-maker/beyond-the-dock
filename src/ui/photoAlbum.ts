import type { ShiftGame } from '../gameplay/shiftGame'

export async function photoAlbum(
  root: HTMLElement,
  game: ShiftGame,
  t: (k: string) => string,
  urls: Set<string>,
) {
  const shift = game.shift.id,
    groups = await game.album()
  if (!root.isConnected) return
  if (!groups.length) {
    root.textContent = t('noPhotos')
    return
  }
  const full = document.createElement('img')
  full.hidden = true
  full.onclick = () => (full.hidden = true)
  root.append(full)
  for (const { truckIndex, photos } of groups) {
    const title = document.createElement('h3'),
      list = document.createElement('div')
    title.textContent = t('truck') + ' ' + String(truckIndex).padStart(3, '0')
    list.className = 'album-grid'
    const group = document.createElement('section')
    group.append(title, list)
    root.append(group)
    for (const [i, p] of photos.entries()) {
      const btn = document.createElement('button'),
        img = document.createElement('img')
      const label = i + 1 + ' · ' + (p.hits.map(t).join(', ') || t('miss')) + ' / ' + p.grade + ' +' + p.delta
      btn.textContent = label
      btn.dataset.photoId = p.photoId ?? String(i)
      list.append(btn)
      const blob = await game.archive.image(shift + '/' + truckIndex, p.legacyIndex ?? p.photoId ?? i)
      if (!root.isConnected) return
      if (!blob) {
        btn.disabled = true
        btn.append(' · ' + t('unavailable'))
        continue
      }
      img.loading = 'lazy'
      img.alt = label
      img.src = URL.createObjectURL(blob)
      urls.add(img.src)
      btn.prepend(img)
      btn.onclick = () => {
        full.src = img.src
        full.alt = label
        full.hidden = false
        full.scrollIntoView({ block: 'nearest' })
      }
    }
  }
}
