const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
import type { ShiftGame } from '../gameplay/shiftGame'
import { EIR_PRESET_PHRASES, type ManagedEirDocument } from '../core/eirManager'
import type {
  DriverConfirmation, EirDamageLocation, EirDamageType, PlayerLinkJudgement,
} from '../contracts/v04EventLog'

const LOCATIONS: EirDamageLocation[] = [
  'left_side', 'right_side', 'roof', 'door_frame_or_seal', 'bottom_rail', 'corner_post',
]
const TYPES: EirDamageType[] = [
  'dent_or_impact', 'structural_deformation', 'puncture_or_rust_through', 'seal_damage', 'other_unconfirmed',
]
const PALLETS = Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'))

/** Turns eirManager release codes into one line per kind. Damage ids after the colon stay internal. */
export function releaseMessages(codes: string[], t: (k: string) => string) {
  const counts = new Map<string, number>()
  for (const code of codes) {
    const key = code.split(':')[0]
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].map(([key, n]) => t('release_code_' + key) + (n > 1 ? ` (${n})` : ''))
}

const photoNumber = (photoId: string) => 'P' + (photoId.match(/-p(\d+)$/)?.[1] ?? '').padStart(2, '0')

export function renderEirWorkbench(
  container: HTMLElement,
  game: ShiftGame,
  t: (k: string) => string,
  onChanged: () => void,
) {
  const v04 = game.v04
  const lang = game.state.language
  let selectedId: string | null = v04.log.eir.notations[0]?.eirNotationId ?? null
  let selectedLocation: EirDamageLocation = 'left_side'
  let activeMobileCol: 'list' | 'diagram' | 'editor' = 'editor'
  const recorded = (v04.log.eir as ManagedEirDocument).driverConfirmation
  let driverMode: Exclude<DriverConfirmation, 'pending'> = recorded && recorded !== 'pending' ? recorded : 'confirmed'

  function paint() {
    const doc = v04.log.eir as ManagedEirDocument
    const sel = doc.notations.find((n) => n.eirNotationId === selectedId) ?? null
    if (sel) selectedLocation = sel.location
    const photos = v04.log.evidence
    const latestAssess = v04.log.playerAssessments[v04.log.playerAssessments.length - 1]
    const statusKey = doc.driverConfirmation ?? 'pending'
    const rel = v04.checkRelease()

    const locBadges = new Set(doc.notations.map((n) => n.location))
    const affectedPallets = new Set(v04.log.cartons.filter((c) => c.appearance !== 'normal' || c.playerMark).map((c) => c.palletId))

    container.innerHTML = `
      <div class="eir-shell" data-mobile-col="${activeMobileCol}">
        <div class="eir-topbar">
          <div>
            <span class="eir-kicker">EIR · ${doc.containerNumber} · ${doc.truckId}</span>
            <span class="eir-ver">v${doc.documentVersion}</span>
          </div>
          <div class="eir-status-pill status-${statusKey}">${t('eir_status_' + statusKey)}</div>
        </div>

        <div class="eir-mobile-tabs" role="tablist">
          <button type="button" data-col="list" class="${activeMobileCol === 'list' ? 'active' : ''}">${t('eir_col_list')} (${doc.notations.length})</button>
          <button type="button" data-col="diagram" class="${activeMobileCol === 'diagram' ? 'active' : ''}">${t('eir_col_diagram')}</button>
          <button type="button" data-col="editor" class="${activeMobileCol === 'editor' ? 'active' : ''}">${t('eir_col_editor')}</button>
        </div>

        <div class="eir-grid">
          <section class="eir-col eir-col-list">
            <div class="eir-col-head">
              <h3>${t('eir_col_list')}</h3>
              <button type="button" class="eir-mini-btn" data-eir-act="new">+ ${t('eir_add')}</button>
            </div>
            <div class="eir-list-items">
              ${doc.notations.length === 0
                ? `<p class="eir-empty">${t('eir_no_notations')}</p>`
                : doc.notations.map((n, idx) => `
                  <button type="button" class="eir-item ${n.eirNotationId === selectedId ? 'selected' : ''}" data-select="${n.eirNotationId}">
                    <strong>#${idx + 1} ${t('eir_loc_' + n.location)}</strong>
                    <span>${t('eir_type_' + n.damageType)} · ${n.photoIds.length} ${t('eir_photos_unit')}</span>
                    ${n.signatureInvalidated ? `<em>${t('eir_sig_invalidated')}</em>` : ''}
                  </button>
                `).join('')}
            </div>

            <div class="eir-link-box">
              <h4>${t('eir_causal_title')}</h4>
              <p class="eir-disclaimer">${t('eir_spatial_disclaimer')}</p>
              <div class="eir-link-btns">
                ${(['possibly_related', 'insufficient_evidence', 'no_clear_relation'] as PlayerLinkJudgement[]).map((j) => `
                  <button type="button" class="eir-chip ${latestAssess?.judgement === j ? 'active' : ''}" data-judge="${j}">${t('eir_judge_' + j)}</button>
                `).join('')}
              </div>
            </div>
          </section>

          <section class="eir-col eir-col-diagram">
            <div class="eir-col-head"><h3>${t('eir_col_diagram')}</h3></div>
            <div class="eir-faces">
              ${LOCATIONS.map((loc) => `
                <button type="button" class="eir-face ${selectedLocation === loc ? 'active' : ''} ${locBadges.has(loc) ? 'noted' : ''}" data-face="${loc}">
                  ${t('eir_loc_' + loc)}
                </button>
              `).join('')}
            </div>
            <div class="eir-pallets-wrap">
              <span class="eir-pallets-label">${t('eir_pallets_grid')}</span>
              <div class="eir-pallets-grid">
                ${PALLETS.map((pid) => `
                  <div class="eir-pallet ${affectedPallets.has(pid) ? 'flagged' : ''}">${pid}</div>
                `).join('')}
              </div>
            </div>
            ${rel.warnings.length || rel.blockReasons.length ? `
              <div class="eir-release-note ${rel.hardBlocked ? 'blocked' : 'warn'}">
                ${releaseMessages(rel.hardBlocked ? rel.blockReasons : rel.warnings, t).map((m) => '<p>' + m + '</p>').join('')}
              </div>
            ` : ''}
          </section>

          <section class="eir-col eir-col-editor">
            <div class="eir-col-head">
              <h3>${sel ? t('eir_edit_record') : t('eir_new_record')}</h3>
              ${sel ? `<button type="button" class="eir-mini-btn danger" data-eir-act="delete">${t('eir_delete')}</button>` : ''}
            </div>
            <form id="eir-form" class="eir-form">
              <div class="eir-row-2">
                <label>${t('eir_location')}
                  <select name="location">
                    ${LOCATIONS.map((loc) => `<option value="${loc}" ${(sel?.location ?? selectedLocation) === loc ? 'selected' : ''}>${t('eir_loc_' + loc)}</option>`).join('')}
                  </select>
                </label>
                <label>${t('eir_damage_type')}
                  <select name="damageType">
                    ${TYPES.map((tp) => `<option value="${tp}" ${(sel?.damageType ?? 'dent_or_impact') === tp ? 'selected' : ''}>${t('eir_type_' + tp)}</option>`).join('')}
                  </select>
                </label>
              </div>
              <div class="eir-row-2">
                <label>${t('eir_zone')}
                  <select name="zone">
                    ${(['front', 'middle', 'rear'] as const).map((z) => `<option value="${z}" ${(sel?.zone ?? 'middle') === z ? 'selected' : ''}>${t('eir_zone_' + z)}</option>`).join('')}
                  </select>
                </label>
                <label>${t('eir_height')}
                  <select name="heightBand">
                    ${(['low', 'middle', 'high'] as const).map((h) => `<option value="${h}" ${(sel?.heightBand ?? 'middle') === h ? 'selected' : ''}>${t('eir_height_' + h)}</option>`).join('')}
                  </select>
                </label>
              </div>

              <div class="eir-presets">
                ${Object.entries(EIR_PRESET_PHRASES).map(([k, val]) => `
                  <button type="button" class="eir-chip" data-preset="${val[lang]}">${t('eir_preset_' + k)}</button>
                `).join('')}
              </div>

              <label class="eir-obs">${t('eir_observation')}
                <textarea name="observation" rows="2" placeholder="${t('eir_obs_placeholder')}">${escHtml(sel?.observation ?? '')}</textarea>
              </label>

              <fieldset class="eir-photos-field">
                <legend>${t('eir_attach_photos')} (${photos.length})</legend>
                ${photos.length === 0
                  ? `<span class="eir-empty">${t('eir_no_photos')}</span>`
                  : photos.map((p) => `
                    <label class="eir-photo-opt">
                      <input type="checkbox" name="photoIds" value="${p.photoId}" ${sel?.photoIds.includes(p.photoId) ? 'checked' : ''}>
                      <span><b>${photoNumber(p.photoId)}</b> · ${t('eir_photo_' + p.kind)}</span>
                    </label>
                  `).join('')}
              </fieldset>

              <button type="submit" class="primary">${sel ? t('eir_save_update') : t('eir_save_add')}</button>
            </form>

            <div class="eir-driver-box">
              <h4>${t('eir_driver_section')}</h4>
              <p class="eir-disclaimer">${t('eir_driver_disclaimer')}</p>
              <div class="eir-driver-modes">
                ${(['confirmed', 'refused', 'unavailable'] as const).map((m) => `
                  <button type="button" class="eir-chip ${driverMode === m ? 'active' : ''}" data-dmode="${m}">${t('eir_status_' + m)}</button>
                `).join('')}
              </div>
              ${driverMode !== 'confirmed' ? `
                <input type="text" id="eir-driver-reason" placeholder="${t('eir_refusal_reason_ph')}" value="${escHtml(doc.refusalReason ?? '')}">
                ${driverMode === 'unavailable' ? `<input type="text" id="eir-unavail-time" placeholder="${t('eir_unavail_time_ph')}" value="${doc.unavailableTime ?? new Date().toLocaleTimeString('en-GB', { hour12: false })}">` : ''}
                <label class="eir-check-inline">
                  <input type="checkbox" id="eir-sup-notify" ${doc.supervisorNotified ? 'checked' : ''}>
                  <span>${t('eir_notify_supervisor')}</span>
                </label>
              ` : ''}
              <button type="button" class="primary" data-eir-act="driver-submit">${t('eir_driver_submit')}</button>
              ${doc.driverConfirmation && doc.driverConfirmation !== 'pending' ? `
                <div class="eir-driver-summary status-${doc.driverConfirmation}">
                  <strong>${t('eir_status_' + doc.driverConfirmation)}</strong>
                  ${doc.refusalReason ? `<span>${escHtml(doc.refusalReason)}</span>` : ''}
                  ${doc.unavailableTime ? `<span>${doc.unavailableTime}</span>` : ''}
                  ${doc.supervisorNotified ? `<span>${t('eir_supervisor_logged')}</span>` : ''}
                </div>
              ` : ''}
            </div>
          </section>
        </div>
      </div>
    `

    container.querySelectorAll<HTMLButtonElement>('[data-col]').forEach((btn) => {
      btn.onclick = () => {
        activeMobileCol = btn.dataset.col as typeof activeMobileCol
        paint()
      }
    })
    container.querySelectorAll<HTMLButtonElement>('[data-select]').forEach((btn) => {
      btn.onclick = () => {
        selectedId = btn.dataset.select!
        activeMobileCol = 'editor'
        paint()
      }
    })
    container.querySelectorAll<HTMLButtonElement>('[data-face]').forEach((btn) => {
      btn.onclick = () => {
        const nextLoc = btn.dataset.face as EirDamageLocation
        selectedLocation = nextLoc
        const curSel = v04.log.eir.notations.find((n) => n.eirNotationId === selectedId)
        if (curSel) {
          const ta = container.querySelector<HTMLTextAreaElement>('textarea[name=observation]')
          const curObs = ta ? ta.value.trim() : curSel.observation
          v04.updateNotation(curSel.eirNotationId, {
            location: nextLoc,
            observation: curObs || curSel.observation,
          })
          onChanged()
        }
        paint()
      }
    })
    container.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.onclick = () => {
        const ta = container.querySelector<HTMLTextAreaElement>('textarea[name=observation]')
        if (ta) ta.value = (ta.value ? ta.value + ' ' : '') + btn.dataset.preset!
      }
    })
    container.querySelectorAll<HTMLButtonElement>('[data-judge]').forEach((btn) => {
      btn.onclick = () => {
        const j = btn.dataset.judge as PlayerLinkJudgement
        v04.submitLinkAssessment(j, photos.map((p) => p.photoId))
        onChanged()
        paint()
      }
    })
    container.querySelectorAll<HTMLButtonElement>('[data-dmode]').forEach((btn) => {
      btn.onclick = () => {
        driverMode = btn.dataset.dmode as typeof driverMode
        paint()
      }
    })
    container.querySelector<HTMLButtonElement>('[data-eir-act=new]')?.addEventListener('click', () => {
      selectedId = null
      activeMobileCol = 'editor'
      paint()
    })
    container.querySelector<HTMLButtonElement>('[data-eir-act=delete]')?.addEventListener('click', () => {
      if (!selectedId) return
      v04.removeNotation(selectedId)
      selectedId = v04.log.eir.notations[0]?.eirNotationId ?? null
      onChanged()
      paint()
    })
    container.querySelector<HTMLButtonElement>('[data-eir-act=driver-submit]')?.addEventListener('click', () => {
      const reason = container.querySelector<HTMLInputElement>('#eir-driver-reason')?.value.trim()
      const unavailableTime = container.querySelector<HTMLInputElement>('#eir-unavail-time')?.value.trim()
      const supervisorNotified = !!container.querySelector<HTMLInputElement>('#eir-sup-notify')?.checked
      v04.confirmDriver(driverMode, {
        reason: reason || (driverMode === 'refused' ? t('eir_default_refusal') : t('eir_default_unavail')),
        unavailableTime: unavailableTime || new Date().toISOString(),
        supervisorNotified: driverMode === 'confirmed' ? false : supervisorNotified,
        substituteEvidenceIds: photos.map((p) => p.photoId),
      })
      onChanged()
      paint()
    })
    const form = container.querySelector<HTMLFormElement>('#eir-form')
    if (form) {
      form.onsubmit = (e) => {
        e.preventDefault()
        const fd = new FormData(form)
        const location = fd.get('location') as EirDamageLocation
        const damageType = fd.get('damageType') as EirDamageType
        const zone = fd.get('zone') as 'front' | 'middle' | 'rear'
        const heightBand = fd.get('heightBand') as 'low' | 'middle' | 'high'
        const observation = String(fd.get('observation') || '').trim() || EIR_PRESET_PHRASES.dent_or_impact[lang]
        const photoIds = fd.getAll('photoIds').map(String)
        if (sel) {
          v04.updateNotation(sel.eirNotationId, { location, zone, heightBand, damageType, observation, photoIds })
        } else {
          const matchingDmg = v04.log.containerDamages.find((d) =>
            (location === 'door_frame_or_seal' && (d.face === 'door_frame' || d.face === 'door_seal')) || d.face === location
          )
          v04.addNotation({
            location,
            zone,
            heightBand,
            damageType,
            observation,
            containerDamageId: matchingDmg?.containerDamageId ?? null,
            photoIds,
          })
          selectedId = v04.log.eir.notations[v04.log.eir.notations.length - 1]?.eirNotationId ?? null
        }
        onChanged()
        paint()
      }
    }
  }

  paint()
}
