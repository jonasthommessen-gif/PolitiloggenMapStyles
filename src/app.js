import './style.css'
import './app.css'

import {
  fetchCategories,
  fetchDistrictsExtended,
  fetchMessageThreads,
  formatOsloTime,
  threadTitle,
  updatesLabel,
} from './api.js'
import {
  isOnboardingDone,
  loadPrefs,
  markOnboardingDone,
  resetOnboardingFlag,
  savePrefs,
  shortDistrictName,
} from './prefs.js'
import { initMapSelection } from './map-selection.js'

const VIEWPORT_KEY = 'politiloggen-preview-viewport-v1'

/** @type {'welcome'|'areas-intro'|'districts'|'map'|'kommuner'|'tema'|'notifications'|'main'} */
let screen = 'welcome'
/** @type {'following'|'messages'|'settings'} */
let tab = 'following'
/** @type {'all'|'active'} */
let followSegment = 'all'

let prefs = loadPrefs()
/** @type {{ district: { id: number, name: string }, municipalities: { id: string, name: string }[] }[]} */
let districtsExtended = []
/** @type {{ id: string, name: string }[]} */
let categories = []
/** @type {string | null} */
let kommuneDistrictId = null
/** @type {ReturnType<typeof initMapSelection> | null} */
let mapApi = null
let mapBooted = false

/** @type {'desktop'|'mobile'} */
let viewportMode = 'mobile'
let themeMode = 'light'

const viewportToggle = document.getElementById('viewport-toggle')
const themeToggle = document.getElementById('theme-toggle')
const resetOnboardingBtn = document.getElementById('btn-reset-onboarding')
const mainScroll = document.getElementById('main-scroll')

function applyChrome() {
  document.documentElement.dataset.viewport = viewportMode
  document.documentElement.dataset.theme = themeMode
  viewportToggle.textContent = viewportMode === 'mobile' ? 'Desktop' : 'Mobil'
  viewportToggle.setAttribute('aria-pressed', viewportMode === 'mobile' ? 'true' : 'false')
  themeToggle.textContent = themeMode === 'light' ? 'Mørk' : 'Lys'
  themeToggle.setAttribute('aria-pressed', themeMode === 'dark' ? 'true' : 'false')
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    themeMode === 'light' ? '#FFFFFF' : '#1C1B1A',
  )
  try {
    localStorage.setItem(VIEWPORT_KEY, viewportMode)
  } catch {
    /* ignore */
  }
  mapApi?.setTheme(themeMode)
  mapApi?.setViewport(viewportMode)
  mapApi?.resize()
}

function restoreChrome() {
  try {
    const v = localStorage.getItem(VIEWPORT_KEY)
    if (v === 'mobile' || v === 'desktop') viewportMode = v
  } catch {
    /* ignore */
  }
}

function showScreen(next) {
  screen = next
  document.querySelectorAll('.screen').forEach((el) => {
    el.hidden = el.dataset.screen !== next
  })
  if (next === 'map') {
    ensureMap()
    requestAnimationFrame(() => mapApi?.resize())
    setTimeout(() => mapApi?.resize(), 250)
  }
  if (next === 'districts') renderDistrictList()
  if (next === 'kommuner') renderKommuneList()
  if (next === 'tema') renderTemaList()
  if (next === 'main') renderMain()
}

function ensureMap() {
  if (mapBooted) return
  mapBooted = true
  mapApi = initMapSelection({
    mode: themeMode,
    viewportMode,
    onSelectionChange(sel) {
      prefs.districtIds = sel.districts.map(String)
      prefs.kommuneIds = sel.kommuner.map(String)
      savePrefs(prefs)
    },
  })
  mapApi.setSelection(prefs.districtIds, prefs.kommuneIds)
}

async function loadReferenceData() {
  try {
    const [ext, cats] = await Promise.all([fetchDistrictsExtended(), fetchCategories('nb')])
    districtsExtended = Array.isArray(ext) ? ext : []
    categories = Array.isArray(cats) ? cats : []
  } catch (err) {
    console.warn('Kunne ikke hente distrikt/tema fra API, bruker lokal geo.', err)
    // Fallback: geojson districts only (names); municipalities from geo later via map
    try {
      const res = await fetch('/data/districts.geojson')
      const geo = await res.json()
      districtsExtended = geo.features.map((f) => ({
        district: { id: Number(f.properties.id), name: f.properties.name },
        municipalities: [],
      }))
    } catch {
      districtsExtended = []
    }
    try {
      const res = await fetch('/data/categories.json')
      categories = await res.json()
    } catch {
      categories = []
    }
  }
  // Enrich empty municipality lists from local geo
  const needGeo = districtsExtended.some((d) => !d.municipalities?.length)
  if (needGeo) {
    try {
      const res = await fetch('/data/municipalities.geojson')
      const geo = await res.json()
      const byDistrict = new Map()
      for (const f of geo.features) {
        const did = String(f.properties.districtId)
        if (!byDistrict.has(did)) byDistrict.set(did, [])
        byDistrict.get(did).push({ id: String(f.properties.id), name: f.properties.name })
      }
      for (const row of districtsExtended) {
        if (!row.municipalities?.length) {
          row.municipalities = byDistrict.get(String(row.district.id)) || []
        }
      }
    } catch {
      /* ignore */
    }
  }
}

function districtRows() {
  return [...districtsExtended].sort((a, b) =>
    shortDistrictName(a.district.name).localeCompare(shortDistrictName(b.district.name), 'nb'),
  )
}

function selectedKommuneCount(districtId) {
  const id = String(districtId)
  if (prefs.districtIds.includes(id)) {
    const row = districtsExtended.find((d) => String(d.district.id) === id)
    return row?.municipalities?.length || 0
  }
  const row = districtsExtended.find((d) => String(d.district.id) === id)
  if (!row) return 0
  return row.municipalities.filter((m) => prefs.kommuneIds.includes(String(m.id))).length
}

function toggleDistrict(districtId) {
  const id = String(districtId)
  const row = districtsExtended.find((d) => String(d.district.id) === id)
  const muniIds = (row?.municipalities || []).map((m) => String(m.id))
  if (prefs.districtIds.includes(id)) {
    prefs.districtIds = prefs.districtIds.filter((x) => x !== id)
  } else {
    prefs.districtIds = [...new Set([...prefs.districtIds, id])]
    prefs.kommuneIds = prefs.kommuneIds.filter((k) => !muniIds.includes(k))
  }
  savePrefs(prefs)
  mapApi?.setSelection(prefs.districtIds, prefs.kommuneIds)
  renderDistrictList()
}

function toggleAllDistricts() {
  const allIds = districtsExtended.map((d) => String(d.district.id))
  const allOn = allIds.length > 0 && allIds.every((id) => prefs.districtIds.includes(id))
  if (allOn) {
    prefs.districtIds = []
  } else {
    prefs.districtIds = allIds
    prefs.kommuneIds = []
  }
  savePrefs(prefs)
  mapApi?.setSelection(prefs.districtIds, prefs.kommuneIds)
  renderDistrictList()
}

function renderDistrictList() {
  const root = document.getElementById('district-list')
  const rows = districtRows()
  const allOn = rows.length > 0 && rows.every((r) => prefs.districtIds.includes(String(r.district.id)))
  const parts = []
  parts.push(
    `<button type="button" class="check-row" role="checkbox" aria-checked="${allOn}" data-all="1">
      <span class="box" aria-hidden="true"></span>
      <span class="label">Alle (${rows.length})</span>
    </button>`,
  )
  for (const row of rows) {
    const id = String(row.district.id)
    const checked = prefs.districtIds.includes(id) || selectedKommuneCount(id) > 0
    const name = shortDistrictName(row.district.name)
    const count = selectedKommuneCount(id)
    const chip =
      count > 0 && !prefs.districtIds.includes(id)
        ? `<span class="chip">${count} kommune${count === 1 ? '' : 'r'}</span>`
        : ''
    parts.push(
      `<div class="check-row indent" role="checkbox" aria-checked="${prefs.districtIds.includes(id)}" data-district="${id}">
        <button type="button" class="check-hit" data-toggle-district="${id}" aria-label="Velg ${name}">
          <span class="box" aria-hidden="true"></span>
        </button>
        <button type="button" class="label-hit" data-open-kommuner="${id}">
          <span class="label">${name}</span>
          ${chip}
          <img class="chev" src="/assets/icons/arrow-forward.svg" alt="" width="24" height="24" />
        </button>
      </div>`,
    )
  }
  root.innerHTML = parts.join('')
}

function renderKommuneList() {
  const title = document.getElementById('kommune-district-title')
  const root = document.getElementById('kommune-list')
  const row = districtsExtended.find((d) => String(d.district.id) === String(kommuneDistrictId))
  if (!row) {
    title.textContent = 'Distrikt'
    root.innerHTML = '<p class="feed-status">Fant ikke distriktet.</p>'
    return
  }
  title.textContent = row.district.name
  const munis = [...row.municipalities].sort((a, b) => a.name.localeCompare(b.name, 'nb'))
  const did = String(row.district.id)
  const whole = prefs.districtIds.includes(did)
  const allOn = whole || (munis.length > 0 && munis.every((m) => prefs.kommuneIds.includes(String(m.id))))
  const parts = [
    `<button type="button" class="check-row" role="checkbox" aria-checked="${allOn}" data-all-kommuner="1">
      <span class="box" aria-hidden="true"></span>
      <span class="label">Alle (${munis.length})</span>
    </button>`,
  ]
  for (const m of munis) {
    const mid = String(m.id)
    const checked = whole || prefs.kommuneIds.includes(mid)
    parts.push(
      `<button type="button" class="check-row indent" role="checkbox" aria-checked="${checked}" data-kommune="${mid}">
        <span class="box" aria-hidden="true"></span>
        <span class="label">${m.name}</span>
      </button>`,
    )
  }
  root.innerHTML = parts.join('')
}

function toggleKommune(kommuneId) {
  const mid = String(kommuneId)
  const did = String(kommuneDistrictId)
  const row = districtsExtended.find((d) => String(d.district.id) === did)
  const muniIds = (row?.municipalities || []).map((m) => String(m.id))
  if (prefs.districtIds.includes(did)) {
    prefs.districtIds = prefs.districtIds.filter((x) => x !== did)
    prefs.kommuneIds = [...new Set([...prefs.kommuneIds, ...muniIds.filter((id) => id !== mid)])]
  } else if (prefs.kommuneIds.includes(mid)) {
    prefs.kommuneIds = prefs.kommuneIds.filter((x) => x !== mid)
  } else {
    prefs.kommuneIds = [...prefs.kommuneIds, mid]
    if (muniIds.length && muniIds.every((id) => prefs.kommuneIds.includes(id))) {
      prefs.districtIds = [...prefs.districtIds, did]
      prefs.kommuneIds = prefs.kommuneIds.filter((id) => !muniIds.includes(id))
    }
  }
  savePrefs(prefs)
  mapApi?.setSelection(prefs.districtIds, prefs.kommuneIds)
  renderKommuneList()
}

function toggleAllKommuner() {
  const did = String(kommuneDistrictId)
  const row = districtsExtended.find((d) => String(d.district.id) === did)
  const muniIds = (row?.municipalities || []).map((m) => String(m.id))
  if (prefs.districtIds.includes(did)) {
    prefs.districtIds = prefs.districtIds.filter((x) => x !== did)
  } else if (muniIds.every((id) => prefs.kommuneIds.includes(id))) {
    prefs.kommuneIds = prefs.kommuneIds.filter((id) => !muniIds.includes(id))
  } else {
    prefs.districtIds = [...new Set([...prefs.districtIds, did])]
    prefs.kommuneIds = prefs.kommuneIds.filter((id) => !muniIds.includes(id))
  }
  savePrefs(prefs)
  mapApi?.setSelection(prefs.districtIds, prefs.kommuneIds)
  renderKommuneList()
}

function renderTemaList() {
  const root = document.getElementById('tema-list')
  const allOn = categories.length > 0 && categories.every((c) => prefs.categories.includes(c.name))
  const none = prefs.categories.length === 0
  const parts = [
    `<button type="button" class="check-row" role="checkbox" aria-checked="${allOn || none}" data-all-tema="1">
      <span class="box" aria-hidden="true"></span>
      <span class="label">Alle (${categories.length})</span>
    </button>`,
  ]
  for (const c of categories) {
    const checked = none || prefs.categories.includes(c.name)
    parts.push(
      `<button type="button" class="check-row indent" role="checkbox" aria-checked="${checked}" data-tema="${encodeURIComponent(c.name)}">
        <span class="box" aria-hidden="true"></span>
        <span class="label">${c.name}</span>
      </button>`,
    )
  }
  root.innerHTML = parts.join('')
}

function toggleTema(name) {
  if (prefs.categories.length === 0) {
    // Was "all" — switch to all except this one
    prefs.categories = categories.map((c) => c.name).filter((n) => n !== name)
  } else if (prefs.categories.includes(name)) {
    prefs.categories = prefs.categories.filter((n) => n !== name)
  } else {
    prefs.categories = [...prefs.categories, name]
    if (prefs.categories.length === categories.length) prefs.categories = []
  }
  savePrefs(prefs)
  renderTemaList()
}

function toggleAllTema() {
  prefs.categories = []
  savePrefs(prefs)
  renderTemaList()
}

function municipalityNamesForQuery() {
  const names = []
  for (const id of prefs.kommuneIds) {
    for (const row of districtsExtended) {
      const m = row.municipalities.find((x) => String(x.id) === String(id))
      if (m) names.push(m.name)
    }
  }
  return names
}

function categoryFilter() {
  return prefs.categories.length ? prefs.categories : undefined
}

async function loadFeed({ following }) {
  const params = {
    take: 30,
    skip: 0,
    sortByEnum: 'LastMessageOn',
    timeSpanType: 'LastQuarter',
  }
  if (following) {
    const districtIds = prefs.districtIds.map(Number).filter((n) => !Number.isNaN(n))
    const municipalities = municipalityNamesForQuery()
    if (districtIds.length) params.districtIds = districtIds
    if (municipalities.length) params.municipalities = municipalities
    const cats = categoryFilter()
    if (cats?.length) params.category = cats
    // If user follows nothing, show empty rather than everything
    if (!districtIds.length && !municipalities.length) {
      return { messageThreads: [], hasMoreResults: false, emptyFollow: true }
    }
  }
  if (followSegment === 'active' && following) {
    params.isActive = true
  }
  return fetchMessageThreads(params)
}

function renderIncidentCard(thread) {
  const status = thread.isActive ? 'Pågår' : 'Avsluttet'
  const badgeClass = thread.isActive ? 'active' : 'done'
  const msgs = Array.isArray(thread.messages) ? thread.messages : []
  const first = msgs[0]
  const rest = msgs.slice(1)
  const body = first?.text || ''
  const extra = rest
    .map(
      (m) =>
        `<div class="update-extra"><span class="incident-time">${formatOsloTime(m.createdOn)}</span><p>${escapeHtml(m.text || '')}</p></div>`,
    )
    .join('')
  return `<article class="incident-card" data-id="${escapeAttr(thread.id)}">
    <div class="incident-topline">
      <span class="incident-district">${escapeHtml(thread.district || '')}</span>
      <div class="incident-actions">
        <span class="badge ${badgeClass}">${status}</span>
        <button type="button" class="share-btn" data-share="${escapeAttr(thread.id)}" aria-label="Del">
          <img src="/assets/icons/share.svg" alt="" width="20" height="20" />
        </button>
      </div>
    </div>
    <h2 class="incident-title">${escapeHtml(threadTitle(thread))}</h2>
    <span class="incident-time">${escapeHtml(formatOsloTime(thread.createdOn || thread.lastMessageOn))}</span>
    <p class="incident-body">${escapeHtml(body)}</p>
    <div class="updates-extra" hidden>${extra}</div>
    <button type="button" class="updates-btn" data-expand="${escapeAttr(thread.id)}">${escapeHtml(updatesLabel(thread))} ▾</button>
  </article>`
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;')
}

async function renderMain() {
  if (tab === 'settings') {
    mainScroll.innerHTML = renderSettings()
    return
  }

  const title = tab === 'following' ? 'Jeg følger' : 'Alle meldinger'
  const action =
    tab === 'following'
      ? `<button type="button" class="header-action" data-action="customize"><img src="/assets/icons/tune.svg" alt="" width="18" height="18" /> Tilpass</button>`
      : `<button type="button" class="header-action" data-action="noop-filter"><img src="/assets/icons/tune.svg" alt="" width="18" height="18" /> Filter</button>`

  const segments =
    tab === 'following'
      ? `<div class="segments" role="tablist">
          <button type="button" class="${followSegment === 'all' ? 'active' : ''}" data-segment="all">Alle</button>
          <button type="button" class="${followSegment === 'active' ? 'active' : ''}" data-segment="active">Pågår</button>
        </div>`
      : ''

  mainScroll.innerHTML = `
    <div class="app-header">
      <span></span>
      <h1>${title}</h1>
      ${action}
    </div>
    ${segments}
    <div class="feed-status" id="feed-loading">Henter meldinger fra Politiloggen…</div>
    <div class="incident-list" id="incident-list" hidden></div>
  `

  try {
    const data = await loadFeed({ following: tab === 'following' })
    const loading = document.getElementById('feed-loading')
    const list = document.getElementById('incident-list')
    if (!loading || !list) return
    if (data.emptyFollow) {
      loading.textContent = 'Du følger ingen områder ennå. Trykk Tilpass for å velge.'
      loading.classList.remove('error')
      return
    }
    let threads = data.messageThreads || []
    if (tab === 'following' && followSegment === 'active') {
      threads = threads.filter((t) => t.isActive)
    }
    if (!threads.length) {
      loading.textContent =
        followSegment === 'active'
          ? 'Det er ingen pågående hendelser akkurat nå.'
          : 'Ingen meldinger å vise.'
      return
    }
    loading.hidden = true
    list.hidden = false
    list.innerHTML = threads.map(renderIncidentCard).join('')
  } catch (err) {
    console.error(err)
    const loading = document.getElementById('feed-loading')
    if (loading) {
      loading.classList.add('error')
      loading.textContent =
        err?.code === 429
          ? 'Politiloggen rate limit (120/time). Prøv igjen snart.'
          : 'Kunne ikke hente Politiloggen. Sjekk nett / proxy (/politiloggen-api).'
    }
  }
}

function renderSettings() {
  const districtSummary = prefs.districtIds
    .map((id) => {
      const row = districtsExtended.find((d) => String(d.district.id) === String(id))
      return row ? shortDistrictName(row.district.name) : id
    })
    .concat(
      prefs.kommuneIds.map((id) => {
        for (const row of districtsExtended) {
          const m = row.municipalities.find((x) => String(x.id) === String(id))
          if (m) return m.name
        }
        return null
      }).filter(Boolean),
    )
  const temaSummary = prefs.categories.length === 0 ? 'Alle tema' : prefs.categories.join(', ')

  return `
    <div class="app-header">
      <button type="button" class="btn-text back-chevron" data-action="settings-back" style="margin:0;justify-self:start">
        <img src="/assets/icons/chevron-left.svg" alt="" width="24" height="24" /> Tilbake
      </button>
      <h1>Tilpass</h1>
      <span></span>
    </div>
    <div class="settings-block">
      <h2>Varsler</h2>
      <p>${prefs.notificationsEnabled ? 'På' : 'Av'} — ${prefs.notificationsEnabled ? 'du har skrudd på varsler i forhåndsvisningen.' : 'ikke aktivert i denne forhåndsvisningen.'}</p>
    </div>
    <div class="settings-block">
      <h2>Områder du følger</h2>
      <p>${districtSummary.length ? districtSummary.join(', ') : 'Ingen områder valgt.'}</p>
    </div>
    <div class="settings-block">
      <h2>Tema du følger</h2>
      <p>${escapeHtml(temaSummary)}</p>
    </div>
    <button type="button" class="settings-link" data-action="edit-areas">Velg politidistrikt og kommuner <img src="/assets/icons/arrow-forward-blue.svg" alt="" width="24" height="24" /></button>
    <button type="button" class="settings-link" data-action="edit-tema">Velg tema <img src="/assets/icons/arrow-forward-blue.svg" alt="" width="24" height="24" /></button>
    <p class="feed-status" style="padding-top:8px">Kilde: <a href="https://www.politiet.no/politiloggen" target="_blank" rel="noopener">politiet.no/politiloggen</a></p>
  `
}

function setTab(next) {
  tab = next
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.tab === next
    btn.classList.toggle('active', active)
    const img = btn.querySelector('.nav-icon')
    if (img) img.src = active ? img.dataset.filled : img.dataset.outline
  })
  renderMain()
}

function finishOnboarding() {
  markOnboardingDone()
  showScreen('main')
  setTab('following')
}

// Events
viewportToggle.addEventListener('click', () => {
  viewportMode = viewportMode === 'mobile' ? 'desktop' : 'mobile'
  applyChrome()
})
themeToggle.addEventListener('click', () => {
  themeMode = themeMode === 'light' ? 'dark' : 'light'
  applyChrome()
})
resetOnboardingBtn.addEventListener('click', () => {
  resetOnboardingFlag()
  showScreen('welcome')
})

document.getElementById('app-root').addEventListener('click', async (e) => {
  const t = e.target.closest('[data-action], [data-tab], [data-all], [data-toggle-district], [data-open-kommuner], [data-all-kommuner], [data-kommune], [data-all-tema], [data-tema], [data-segment], [data-expand], [data-share]')
  if (!t) return

  if (t.dataset.tab) {
    setTab(t.dataset.tab)
    return
  }
  if (t.dataset.segment) {
    followSegment = t.dataset.segment
    renderMain()
    return
  }
  if (t.dataset.expand) {
    const card = t.closest('.incident-card')
    const extra = card?.querySelector('.updates-extra')
    if (extra) extra.hidden = !extra.hidden
    return
  }
  if (t.dataset.share) {
    const card = t.closest('.incident-card')
    const title = card?.querySelector('.incident-title')?.textContent || 'Politiloggen'
    const url = `https://www.politiet.no/politiloggen`
    try {
      if (navigator.share) await navigator.share({ title, url })
      else await navigator.clipboard?.writeText(`${title} — ${url}`)
    } catch {
      /* ignore cancel */
    }
    return
  }
  if (t.dataset.all) {
    toggleAllDistricts()
    return
  }
  if (t.dataset.toggleDistrict) {
    toggleDistrict(t.dataset.toggleDistrict)
    return
  }
  if (t.dataset.openKommuner) {
    kommuneDistrictId = t.dataset.openKommuner
    showScreen('kommuner')
    return
  }
  if (t.dataset.allKommuner) {
    toggleAllKommuner()
    return
  }
  if (t.dataset.kommune) {
    toggleKommune(t.dataset.kommune)
    return
  }
  if (t.dataset.allTema) {
    toggleAllTema()
    return
  }
  if (t.dataset.tema) {
    toggleTema(decodeURIComponent(t.dataset.tema))
    return
  }

  const action = t.dataset.action
  switch (action) {
    case 'next':
      if (screen === 'welcome') showScreen('areas-intro')
      else if (screen === 'areas-intro') showScreen('districts')
      else if (screen === 'kommuner') showScreen('tema')
      break
    case 'back':
      if (screen === 'districts') showScreen('areas-intro')
      else if (screen === 'map') showScreen('districts')
      else if (screen === 'kommuner') showScreen('districts')
      else if (screen === 'tema') showScreen('districts')
      break
    case 'open-map':
      showScreen('map')
      break
    case 'map-done':
      showScreen('districts')
      renderDistrictList()
      break
    case 'save-districts':
      showScreen('tema')
      break
    case 'skip-kommuner':
      showScreen('tema')
      break
    case 'save-tema':
    case 'skip-tema':
      showScreen('notifications')
      break
    case 'enable-alerts':
      prefs.notificationsEnabled = true
      savePrefs(prefs)
      finishOnboarding()
      break
    case 'skip-alerts':
      prefs.notificationsEnabled = false
      savePrefs(prefs)
      finishOnboarding()
      break
    case 'customize':
      setTab('settings')
      break
    case 'settings-back':
      setTab('following')
      break
    case 'edit-areas':
      showScreen('districts')
      break
    case 'edit-tema':
      showScreen('tema')
      break
    case 'noop-filter':
      // Filter sheet not redesigned in assigned Figma nodes — open question in report.
      break
    default:
      break
  }
})

// Extra CSS for district row layout
const styleBoost = document.createElement('style')
styleBoost.textContent = `
.check-row.indent { display: flex; align-items: center; gap: 0; padding-left: 24px; }
.check-hit { border:0; background:transparent; padding:0; cursor:pointer; display:flex; }
.label-hit { border:0; background:transparent; flex:1; display:flex; align-items:center; gap:8px; padding:0 0 0 8px; font:inherit; font-size:16px; color:inherit; cursor:pointer; text-align:left; min-width:0; }
.label-hit .label { flex:1; }
.chip { font-size:12px; color:var(--pl-action); background:var(--pl-tint); padding:2px 8px; border-radius:999px; white-space:nowrap; }
`
document.head.appendChild(styleBoost)

async function boot() {
  restoreChrome()
  applyChrome()

  await loadReferenceData()

  if (isOnboardingDone()) {
    showScreen('main')
    setTab('following')
  } else {
    showScreen('welcome')
  }

  // Live clock in fake status bars (Europe/Oslo)
  function tickClocks() {
    const t = new Intl.DateTimeFormat('nb-NO', {
      timeZone: 'Europe/Oslo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date())
    document.querySelectorAll('.sb-time').forEach((el) => {
      el.textContent = t
    })
  }
  tickClocks()
  setInterval(tickClocks, 30_000)
}

boot().catch((err) => {
  console.error(err)
})

window.__politiloggenApp = {
  showScreen,
  setTab,
  prefs: () => prefs,
  reloadFeed: () => renderMain(),
}
