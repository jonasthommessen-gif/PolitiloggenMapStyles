import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import './style.css'

import lightStyle from '../styles/light.json'
import darkStyle from '../styles/dark.json'
import {
  addOnboardingLayers,
  setActiveDistrictFilter,
  setKommuneDistrictFilter,
  setSelectedDistrictFilter,
  setSelectedKommuneFilter,
  DISTRICT_SRC,
  KOMMUNE_SRC,
} from './onboarding-layers.js'

const NORWAY = {
  center: [10.5, 64.2],
  zoom: 4.35,
}

const styles = {
  light: lightStyle,
  dark: darkStyle,
}

const STORAGE_KEY = 'politiloggen-onboarding-selection-v1'
const VIEWPORT_KEY = 'politiloggen-preview-viewport-v1'
const UNDO_MS = 5500
const SEARCH_LIMIT = 8

let mode = 'light'
/** @type {'desktop' | 'mobile'} */
let viewportMode = 'desktop'
let districts = null
let municipalities = null
let districtIndex = new Map()
let kommuneIndex = new Map()
/** @type {{ kind: 'district' | 'kommune', id: string, name: string, districtId?: string, districtName?: string, hay: string }[]} */
let searchIndex = []

/** @type {string | null} */
let focusedDistrictId = null
/** @type {Set<string>} */
let selectedDistricts = new Set()
/** @type {Set<string>} */
let selectedKommuner = new Set()

let hoverDistrictId = null
let hoverKommuneId = null
let layersReady = false
let helpOpen = false
let picksOpen = false
/** @type {Set<string>} */
let expandedPickGroups = new Set()
let hasInteracted = false

/** @type {{ districts: string[], kommuner: string[] } | null} */
let undoSnapshot = null
let undoTimer = null

const map = new maplibregl.Map({
  container: 'map',
  style: styles.light,
  center: NORWAY.center,
  zoom: NORWAY.zoom,
  attributionControl: false,
  hash: false,
  dragRotate: false,
  pitchWithRotate: false,
})

map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'bottom-right')
map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left')
map.addControl(
  new maplibregl.AttributionControl({
    compact: true,
    customAttribution:
      '© Politi- og lensmannsetaten / Kartverket (Geonorge) — politidistrikt & kommuner',
  }),
)

const toggle = document.getElementById('theme-toggle')
const viewportToggle = document.getElementById('viewport-toggle')
const zoomDisplay = document.getElementById('zoom-display')
const themeMeta = document.querySelector('meta[name="theme-color"]')
const sheet = document.getElementById('sheet')
const sheetHint = document.getElementById('sheet-hint')
const btnHelp = document.getElementById('btn-help')
const focusBlock = document.getElementById('focus-block')
const focusName = document.getElementById('focus-name')
const btnNorway = document.getElementById('btn-norway')
const btnFollowDistrict = document.getElementById('btn-follow-district')
const btnUnfollowDistrict = document.getElementById('btn-unfollow-district')
const btnClear = document.getElementById('btn-clear')
const picksToggle = document.getElementById('picks-toggle')
const picksBody = document.getElementById('picks-body')
const picksBadge = document.getElementById('picks-badge')
const picksSub = document.getElementById('picks-sub')
const picksGroups = document.getElementById('picks-groups')
const picksChevron = document.getElementById('picks-chevron')
const searchInput = document.getElementById('search-input')
const searchResults = document.getElementById('search-results')
const liveStatus = document.getElementById('live-status')
const toast = document.getElementById('toast')
const toastMsg = document.getElementById('toast-msg')
const toastUndo = document.getElementById('toast-undo')

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
}

function updateZoom() {
  zoomDisplay.textContent = `z ${map.getZoom().toFixed(1)}`
}

function applyThemeChrome() {
  document.documentElement.dataset.theme = mode
  toggle.textContent = mode === 'light' ? 'Mørk' : 'Lys'
  toggle.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false')
  themeMeta.setAttribute('content', mode === 'light' ? '#F3F4F5' : '#1C1B1A')
}

function applyViewportChrome() {
  const mobile = viewportMode === 'mobile'
  document.documentElement.dataset.viewport = viewportMode
  viewportToggle.textContent = mobile ? 'Desktop' : 'Mobil'
  viewportToggle.setAttribute('aria-pressed', mobile ? 'true' : 'false')
  try {
    localStorage.setItem(VIEWPORT_KEY, viewportMode)
  } catch {
    /* ignore */
  }
  requestAnimationFrame(() => {
    map.resize()
    setTimeout(() => map.resize(), 220)
  })
}

function restoreViewport() {
  try {
    const stored = localStorage.getItem(VIEWPORT_KEY)
    if (stored === 'mobile' || stored === 'desktop') viewportMode = stored
  } catch {
    /* ignore */
  }
}

function switchViewport() {
  viewportMode = viewportMode === 'mobile' ? 'desktop' : 'mobile'
  applyViewportChrome()
  announce(viewportMode === 'mobile' ? 'Mobil forhåndsvisning' : 'Skrivebordsvisning')
}

function announce(message) {
  liveStatus.textContent = message
}

function snapshotSelection() {
  return {
    districts: [...selectedDistricts],
    kommuner: [...selectedKommuner],
  }
}

function applySnapshot(snap) {
  selectedDistricts = new Set(snap.districts)
  selectedKommuner = new Set(snap.kommuner)
}

function hideToast() {
  toast.hidden = true
  if (undoTimer) {
    clearTimeout(undoTimer)
    undoTimer = null
  }
}

function showUndoToast(message, snap) {
  undoSnapshot = snap
  toastMsg.textContent = message
  toast.hidden = false
  if (undoTimer) clearTimeout(undoTimer)
  undoTimer = setTimeout(() => {
    undoSnapshot = null
    hideToast()
  }, UNDO_MS)
}

function performUndo() {
  if (!undoSnapshot) return
  applySnapshot(undoSnapshot)
  undoSnapshot = null
  hideToast()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  announce('Valg gjenopprettet')
}

function markInteracted() {
  if (hasInteracted) return
  hasInteracted = true
  if (helpOpen) return
  sheetHint.hidden = true
  btnHelp.setAttribute('aria-expanded', 'false')
}

function persistSelection() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        districts: [...selectedDistricts],
        kommuner: [...selectedKommuner],
      }),
    )
  } catch {
    /* ignore */
  }
}

function restoreSelection() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed.districts)) selectedDistricts = new Set(parsed.districts.map(String))
    if (Array.isArray(parsed.kommuner)) selectedKommuner = new Set(parsed.kommuner.map(String))
    if (selectedDistricts.size || selectedKommuner.size) hasInteracted = true
  } catch {
    /* ignore */
  }
}

function boundsFromFeature(feature) {
  const bounds = new maplibregl.LngLatBounds()
  const addCoords = (coords) => {
    if (typeof coords[0] === 'number') {
      bounds.extend(coords)
      return
    }
    for (const c of coords) addCoords(c)
  }
  addCoords(feature.geometry.coordinates)
  return bounds
}

function flyToNorway() {
  map.easeTo({
    center: NORWAY.center,
    zoom: NORWAY.zoom,
    duration: 900,
    essential: true,
  })
}

function flyToDistrict(districtId) {
  const feature = districtIndex.get(districtId)
  if (!feature) return
  const mobilePreview = viewportMode === 'mobile'
  map.fitBounds(boundsFromFeature(feature), {
    padding: {
      top: mobilePreview ? 88 : 72,
      bottom: mobilePreview ? 280 : 120,
      left: mobilePreview || window.innerWidth < 720 ? 28 : 360,
      right: 28,
    },
    duration: 1100,
    essential: true,
    maxZoom: 8.2,
  })
}

function flyToKommune(kommuneId) {
  const feature = kommuneIndex.get(kommuneId)
  if (!feature) return
  const mobilePreview = viewportMode === 'mobile'
  map.fitBounds(boundsFromFeature(feature), {
    padding: {
      top: mobilePreview ? 88 : 72,
      bottom: mobilePreview ? 280 : 120,
      left: mobilePreview || window.innerWidth < 720 ? 28 : 360,
      right: 28,
    },
    duration: 900,
    essential: true,
    maxZoom: 10.5,
  })
}

function syncLayerFilters() {
  if (!layersReady) return
  setActiveDistrictFilter(map, focusedDistrictId)
  setKommuneDistrictFilter(map, focusedDistrictId)
  setSelectedDistrictFilter(map, selectedDistricts)
  setSelectedKommuneFilter(map, selectedKommuner)
}

function selectionGroups() {
  /** @type {Map<string, { districtId: string, districtName: string, whole: boolean, kommuner: { id: string, name: string }[] }>} */
  const groups = new Map()

  for (const id of selectedDistricts) {
    const d = districtIndex.get(id)
    if (!d) continue
    groups.set(id, {
      districtId: id,
      districtName: d.properties.name,
      whole: true,
      kommuner: [],
    })
  }

  for (const id of selectedKommuner) {
    const k = kommuneIndex.get(id)
    if (!k) continue
    const districtId = k.properties.districtId
    if (selectedDistricts.has(districtId)) continue
    if (!groups.has(districtId)) {
      groups.set(districtId, {
        districtId,
        districtName: k.properties.districtName || districtIndex.get(districtId)?.properties.name || 'Distrikt',
        whole: false,
        kommuner: [],
      })
    }
    groups.get(districtId).kommuner.push({ id, name: k.properties.name })
  }

  for (const g of groups.values()) {
    g.kommuner.sort((a, b) => a.name.localeCompare(b.name, 'nb'))
  }

  return [...groups.values()].sort((a, b) => a.districtName.localeCompare(b.districtName, 'nb'))
}

function selectionCount() {
  let n = selectedDistricts.size
  for (const id of selectedKommuner) {
    const k = kommuneIndex.get(id)
    if (!k) continue
    if (!selectedDistricts.has(k.properties.districtId)) n += 1
  }
  return n
}

function renderPanel() {
  const focused = focusedDistrictId ? districtIndex.get(focusedDistrictId) : null
  if (focused) {
    focusBlock.hidden = false
    focusName.textContent = focused.properties.name
    const following = selectedDistricts.has(focusedDistrictId)
    btnFollowDistrict.hidden = following
    btnUnfollowDistrict.hidden = !following
  } else {
    focusBlock.hidden = true
  }

  sheetHint.hidden = !(helpOpen || !hasInteracted)
  btnHelp.setAttribute('aria-expanded', helpOpen || !hasInteracted ? 'true' : 'false')

  const count = selectionCount()
  const groups = selectionGroups()

  if (count === 0) {
    picksBadge.hidden = true
    picksSub.textContent = 'Ingen områder ennå'
    picksBody.hidden = true
    picksToggle.setAttribute('aria-expanded', 'false')
    picksChevron.textContent = '▾'
    btnClear.disabled = true
  } else {
    picksBadge.hidden = false
    picksBadge.textContent = String(count)
    const districtBits = groups.filter((g) => g.whole).length
    const kommuneBits = groups.reduce((sum, g) => sum + (g.whole ? 0 : g.kommuner.length), 0)
    const parts = []
    if (districtBits) parts.push(`${districtBits} distrikt`)
    if (kommuneBits) parts.push(`${kommuneBits} kommune${kommuneBits === 1 ? '' : 'r'}`)
    picksSub.textContent = parts.join(' · ')
    btnClear.disabled = false
    picksBody.hidden = !picksOpen
    picksToggle.setAttribute('aria-expanded', picksOpen ? 'true' : 'false')
    picksChevron.textContent = picksOpen ? '▴' : '▾'
  }

  picksGroups.innerHTML = ''
  if (count > 0 && picksOpen) {
    for (const group of groups) {
      const details = document.createElement('details')
      details.className = 'pick-group'
      const autoExpand =
        expandedPickGroups.has(group.districtId) ||
        groups.length <= 2 ||
        (!group.whole && group.kommuner.length <= 4)
      details.open = autoExpand

      const summary = document.createElement('summary')
      summary.className = 'pick-group-summary'
      const title = document.createElement('span')
      title.className = 'pick-group-title'
      title.textContent = group.districtName
      const meta = document.createElement('span')
      meta.className = 'pick-group-meta'
      meta.textContent = group.whole ? 'Hele distriktet' : `${group.kommuner.length} kommune${group.kommuner.length === 1 ? '' : 'r'}`
      summary.append(title, meta)

      const actions = document.createElement('div')
      actions.className = 'pick-group-actions'

      const go = document.createElement('button')
      go.type = 'button'
      go.className = 'btn link'
      go.textContent = 'Vis'
      go.addEventListener('click', (e) => {
        e.preventDefault()
        setFocusedDistrict(group.districtId)
      })

      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'btn link danger-soft'
      remove.textContent = group.whole ? 'Fjern distrikt' : 'Fjern alle'
      remove.addEventListener('click', (e) => {
        e.preventDefault()
        removeGroup(group)
      })

      actions.append(go, remove)
      details.append(summary, actions)

      if (!group.whole) {
        const list = document.createElement('ul')
        list.className = 'pick-kommune-list'
        const showAll = expandedPickGroups.has(`${group.districtId}:all`)
        const visible = showAll ? group.kommuner : group.kommuner.slice(0, 5)
        for (const k of visible) {
          const li = document.createElement('li')
          li.className = 'pick-kommune-item'
          const label = document.createElement('span')
          label.textContent = k.name
          const rm = document.createElement('button')
          rm.type = 'button'
          rm.className = 'btn link danger-soft'
          rm.setAttribute('aria-label', `Fjern ${k.name}`)
          rm.textContent = 'Fjern'
          rm.addEventListener('click', () => removeKommune(k.id, k.name))
          li.append(label, rm)
          list.append(li)
        }
        if (!showAll && group.kommuner.length > 5) {
          const more = document.createElement('li')
          more.className = 'pick-more'
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'btn link'
          btn.textContent = `+${group.kommuner.length - 5} flere`
          btn.addEventListener('click', () => {
            expandedPickGroups.add(`${group.districtId}:all`)
            expandedPickGroups.add(group.districtId)
            renderPanel()
          })
          more.append(btn)
          list.append(more)
        }
        details.append(list)
      }

      details.addEventListener('toggle', () => {
        if (details.open) expandedPickGroups.add(group.districtId)
        else expandedPickGroups.delete(group.districtId)
      })

      picksGroups.append(details)
    }
  }

  sheet.dataset.hasSelection = count > 0 ? 'true' : 'false'
  sheet.dataset.hasFocus = focused ? 'true' : 'false'
}

function removeKommune(id, name) {
  const snap = snapshotSelection()
  selectedKommuner.delete(id)
  markInteracted()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  showUndoToast(`Fjernet ${name}`, snap)
  announce(`Fjernet ${name}`)
}

function removeGroup(group) {
  const snap = snapshotSelection()
  if (group.whole) {
    selectedDistricts.delete(group.districtId)
  } else {
    for (const k of group.kommuner) selectedKommuner.delete(k.id)
  }
  markInteracted()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  showUndoToast(`Fjernet ${group.districtName}`, snap)
  announce(`Fjernet ${group.districtName}`)
}

function setFocusedDistrict(districtId, { fly = true } = {}) {
  focusedDistrictId = districtId
  markInteracted()
  syncLayerFilters()
  renderPanel()
  if (districtId) {
    if (fly) flyToDistrict(districtId)
    announce(`Fokus på ${districtIndex.get(districtId)?.properties.name || 'distrikt'}`)
  } else {
    if (fly) flyToNorway()
    announce('Viser hele Norge')
  }
}

function toggleFollowDistrict(districtId, { withUndo = false } = {}) {
  const snap = snapshotSelection()
  const wasFollowing = selectedDistricts.has(districtId)
  if (wasFollowing) {
    selectedDistricts.delete(districtId)
  } else {
    selectedDistricts.add(districtId)
    for (const [knr, feat] of kommuneIndex) {
      if (feat.properties.districtId === districtId) selectedKommuner.delete(knr)
    }
    if (!picksOpen && selectionCount() > 0) picksOpen = true
  }
  markInteracted()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  const name = districtIndex.get(districtId)?.properties.name || 'distrikt'
  if (wasFollowing) {
    showUndoToast(`Fjernet ${name}`, snap)
    announce(`Fjernet ${name}`)
  } else {
    if (withUndo) hideToast()
    announce(`Følger ${name}`)
  }
}

function toggleFollowKommune(kommuneId) {
  const feat = kommuneIndex.get(kommuneId)
  if (!feat) return
  const snap = snapshotSelection()
  const districtId = feat.properties.districtId
  let removed = false

  if (selectedDistricts.has(districtId)) {
    selectedDistricts.delete(districtId)
    for (const [knr, k] of kommuneIndex) {
      if (k.properties.districtId === districtId && knr !== kommuneId) {
        selectedKommuner.add(knr)
      }
    }
    selectedKommuner.delete(kommuneId)
    removed = true
  } else if (selectedKommuner.has(kommuneId)) {
    selectedKommuner.delete(kommuneId)
    removed = true
  } else {
    selectedKommuner.add(kommuneId)
    if (!picksOpen) picksOpen = true
  }

  markInteracted()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  if (removed) {
    showUndoToast(`Fjernet ${feat.properties.name}`, snap)
    announce(`Fjernet ${feat.properties.name}`)
  } else {
    hideToast()
    announce(`Følger ${feat.properties.name}`)
  }
}

function clearAllSelections() {
  if (!selectedDistricts.size && !selectedKommuner.size) return
  const count = selectionCount()
  const ok = window.confirm(
    count === 1
      ? 'Fjerne dette valget? Du kan angre etterpå.'
      : `Tømme alle ${count} valg? Du kan angre etterpå.`,
  )
  if (!ok) return
  const snap = snapshotSelection()
  selectedDistricts.clear()
  selectedKommuner.clear()
  picksOpen = false
  markInteracted()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  showUndoToast('Tømte alle valg', snap)
  announce('Alle valg er tømt')
}

function buildSearchIndex() {
  searchIndex = []
  for (const f of districts.features) {
    const id = String(f.properties.id)
    const name = f.properties.name
    searchIndex.push({
      kind: 'district',
      id,
      name,
      hay: normalize(`${name} ${id}`),
    })
  }
  for (const f of municipalities.features) {
    const id = String(f.properties.id)
    const name = f.properties.name
    const districtName = f.properties.districtName || ''
    searchIndex.push({
      kind: 'kommune',
      id,
      name,
      districtId: f.properties.districtId,
      districtName,
      hay: normalize(`${name} ${id} ${districtName}`),
    })
  }
  searchIndex.sort((a, b) => a.name.localeCompare(b.name, 'nb'))
}

function runSearch(query) {
  const q = normalize(query.trim())
  if (!q) {
    searchResults.hidden = true
    searchResults.innerHTML = ''
    return
  }
  const hits = []
  for (const item of searchIndex) {
    if (!item.hay.includes(q)) continue
    hits.push(item)
    if (hits.length >= SEARCH_LIMIT) break
  }
  searchResults.innerHTML = ''
  if (!hits.length) {
    const li = document.createElement('li')
    li.className = 'search-empty'
    li.textContent = 'Ingen treff'
    searchResults.append(li)
    searchResults.hidden = false
    return
  }
  for (const hit of hits) {
    const li = document.createElement('li')
    li.className = 'search-hit'
    li.setAttribute('role', 'option')
    const main = document.createElement('button')
    main.type = 'button'
    main.className = 'search-hit-main'
    const title = document.createElement('span')
    title.className = 'search-hit-title'
    title.textContent = hit.name
    const sub = document.createElement('span')
    sub.className = 'search-hit-sub'
    sub.textContent =
      hit.kind === 'district' ? 'Politidistrikt' : `Kommune · ${hit.districtName || 'distrikt'}`
    main.append(title, sub)
    main.addEventListener('click', () => applySearchHit(hit, { follow: false }))

    const follow = document.createElement('button')
    follow.type = 'button'
    follow.className = 'btn ghost search-hit-follow'
    const isFollowed =
      hit.kind === 'district'
        ? selectedDistricts.has(hit.id)
        : selectedKommuner.has(hit.id) || selectedDistricts.has(hit.districtId)
    follow.textContent = isFollowed ? 'Følger' : 'Følg'
    follow.addEventListener('click', (e) => {
      e.stopPropagation()
      applySearchHit(hit, { follow: true })
    })

    li.append(main, follow)
    searchResults.append(li)
  }
  searchResults.hidden = false
}

function applySearchHit(hit, { follow }) {
  markInteracted()
  searchInput.value = ''
  searchResults.hidden = true
  searchResults.innerHTML = ''
  if (hit.kind === 'district') {
    setFocusedDistrict(hit.id)
    if (follow && !selectedDistricts.has(hit.id)) toggleFollowDistrict(hit.id)
  } else {
    setFocusedDistrict(hit.districtId)
    flyToKommune(hit.id)
    if (follow) {
      if (selectedDistricts.has(hit.districtId)) {
        // already covered
      } else if (!selectedKommuner.has(hit.id)) {
        toggleFollowKommune(hit.id)
      }
    }
  }
}

function clearHover() {
  if (hoverDistrictId != null) {
    map.setFeatureState({ source: DISTRICT_SRC, id: hoverDistrictId }, { hover: false })
    hoverDistrictId = null
  }
  if (hoverKommuneId != null) {
    map.setFeatureState({ source: KOMMUNE_SRC, id: hoverKommuneId }, { hover: false })
    hoverKommuneId = null
  }
}

function mountOverlays() {
  if (!districts || !municipalities) return
  addOnboardingLayers(map, { districts, municipalities, mode })
  layersReady = true
  syncLayerFilters()
}

function switchTheme() {
  mode = mode === 'light' ? 'dark' : 'light'
  applyThemeChrome()
  layersReady = false
  map.setStyle(styles[mode])
}

async function loadGeo() {
  const [dRes, kRes] = await Promise.all([
    fetch('/data/districts.geojson'),
    fetch('/data/municipalities.geojson'),
  ])
  if (!dRes.ok || !kRes.ok) throw new Error('Kunne ikke hente geo-data')
  districts = await dRes.json()
  municipalities = await kRes.json()
  districtIndex = new Map(districts.features.map((f) => [String(f.properties.id), f]))
  kommuneIndex = new Map(municipalities.features.map((f) => [String(f.properties.id), f]))
  buildSearchIndex()
}

function wireMapInteraction() {
  map.on('mousemove', 'district-fill', (e) => {
    if (focusedDistrictId) return
    const id = e.features?.[0]?.properties?.id
    if (!id || id === hoverDistrictId) return
    clearHover()
    hoverDistrictId = id
    map.setFeatureState({ source: DISTRICT_SRC, id }, { hover: true })
    map.getCanvas().style.cursor = 'pointer'
  })

  map.on('mouseleave', 'district-fill', () => {
    if (focusedDistrictId) return
    clearHover()
    map.getCanvas().style.cursor = ''
  })

  map.on('mousemove', 'kommune-fill', (e) => {
    if (!focusedDistrictId) return
    const id = e.features?.[0]?.properties?.id
    if (!id || id === hoverKommuneId) return
    clearHover()
    hoverKommuneId = id
    map.setFeatureState({ source: KOMMUNE_SRC, id }, { hover: true })
    map.getCanvas().style.cursor = 'pointer'
  })

  map.on('mouseleave', 'kommune-fill', () => {
    clearHover()
    map.getCanvas().style.cursor = ''
  })

  map.on('click', (e) => {
    if (!layersReady) return
    if (!searchResults.hidden) {
      searchResults.hidden = true
    }

    if (focusedDistrictId) {
      const kom = map.queryRenderedFeatures(e.point, {
        layers: ['kommune-fill', 'kommune-selected-fill'],
      })
      if (kom[0]) {
        toggleFollowKommune(String(kom[0].properties.id))
        return
      }
      const dist = map.queryRenderedFeatures(e.point, {
        layers: ['district-fill', 'district-active-fill', 'district-selected-fill'],
      })
      if (dist[0]) {
        const id = String(dist[0].properties.id)
        if (id !== focusedDistrictId) setFocusedDistrict(id)
      }
      return
    }

    const dist = map.queryRenderedFeatures(e.point, {
      layers: ['district-fill', 'district-selected-fill'],
    })
    if (dist[0]) setFocusedDistrict(String(dist[0].properties.id))
  })

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!searchResults.hidden) {
        searchResults.hidden = true
        searchInput.blur()
        return
      }
      if (focusedDistrictId) setFocusedDistrict(null)
    }
  })
}

toggle.addEventListener('click', switchTheme)
viewportToggle.addEventListener('click', switchViewport)
btnNorway.addEventListener('click', () => setFocusedDistrict(null))
btnFollowDistrict.addEventListener('click', () => {
  if (focusedDistrictId) toggleFollowDistrict(focusedDistrictId)
})
btnUnfollowDistrict.addEventListener('click', () => {
  if (focusedDistrictId) toggleFollowDistrict(focusedDistrictId, { withUndo: true })
})
btnClear.addEventListener('click', clearAllSelections)
toastUndo.addEventListener('click', performUndo)

btnHelp.addEventListener('click', () => {
  helpOpen = !helpOpen
  if (helpOpen) sheetHint.hidden = false
  else if (hasInteracted) sheetHint.hidden = true
  btnHelp.setAttribute('aria-expanded', helpOpen ? 'true' : 'false')
})

picksToggle.addEventListener('click', () => {
  if (selectionCount() === 0) return
  picksOpen = !picksOpen
  renderPanel()
})

let searchTimer = null
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => runSearch(searchInput.value), 120)
})
searchInput.addEventListener('focus', () => {
  if (picksOpen) {
    picksOpen = false
    renderPanel()
  }
  if (searchInput.value.trim()) runSearch(searchInput.value)
})
document.addEventListener('click', (e) => {
  if (!searchResults.hidden && !searchResults.contains(e.target) && e.target !== searchInput) {
    searchResults.hidden = true
  }
})

map.on('zoom', updateZoom)
map.on('move', updateZoom)

map.on('load', async () => {
  updateZoom()
  restoreViewport()
  applyThemeChrome()
  applyViewportChrome()
  restoreSelection()
  try {
    await loadGeo()
    mountOverlays()
    wireMapInteraction()
    renderPanel()
  } catch (err) {
    console.error(err)
    announce('Kunne ikke laste kartdata.')
  }
})

map.on('style.load', () => {
  if (districts && municipalities) mountOverlays()
})

map.on('error', (e) => {
  console.error('[map]', e.error || e)
})

window.__map = map
window.__setTheme = (next) => {
  if (next !== 'light' && next !== 'dark') return
  if (next === mode) return
  switchTheme()
}
window.__setViewport = (next) => {
  if (next !== 'mobile' && next !== 'desktop') return
  if (next === viewportMode) {
    applyViewportChrome()
    return
  }
  viewportMode = next
  applyViewportChrome()
}
window.__onboarding = {
  focusDistrict: (id) => setFocusedDistrict(String(id)),
  clearFocus: () => setFocusedDistrict(null),
  openPicks: () => {
    picksOpen = true
    renderPanel()
  },
  getSelection: () => ({
    districts: [...selectedDistricts],
    kommuner: [...selectedKommuner],
  }),
  setSelection: (districtsIds = [], kommuneIds = []) => {
    hideToast()
    selectedDistricts = new Set(districtsIds.map(String))
    selectedKommuner = new Set(kommuneIds.map(String))
    hasInteracted = selectedDistricts.size > 0 || selectedKommuner.size > 0
    picksOpen = hasInteracted
    persistSelection()
    syncLayerFilters()
    renderPanel()
  },
}
