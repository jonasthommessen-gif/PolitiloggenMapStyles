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
  padding: { top: 48, bottom: 48, left: 48, right: 48 },
}

const styles = {
  light: lightStyle,
  dark: darkStyle,
}

const STORAGE_KEY = 'politiloggen-onboarding-selection-v1'
const VIEWPORT_KEY = 'politiloggen-preview-viewport-v1'

let mode = 'light'
/** @type {'desktop' | 'mobile'} */
let viewportMode = 'desktop'
let districts = null
let municipalities = null
let districtIndex = new Map()
let kommuneIndex = new Map()

/** @type {string | null} */
let focusedDistrictId = null
/** @type {Set<string>} */
let selectedDistricts = new Set()
/** @type {Set<string>} */
let selectedKommuner = new Set()

let hoverDistrictId = null
let hoverKommuneId = null
let layersReady = false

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
const focusBlock = document.getElementById('focus-block')
const focusName = document.getElementById('focus-name')
const panelLead = document.getElementById('panel-lead')
const btnNorway = document.getElementById('btn-norway')
const btnFollowDistrict = document.getElementById('btn-follow-district')
const btnUnfollowDistrict = document.getElementById('btn-unfollow-district')
const btnClear = document.getElementById('btn-clear')
const selectionList = document.getElementById('selection-list')
const selectionEmpty = document.getElementById('selection-empty')
const liveStatus = document.getElementById('live-status')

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
  // MapLibre needs an explicit resize after the container size changes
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

function persistSelection() {
  const payload = {
    districts: [...selectedDistricts],
    kommuner: [...selectedKommuner],
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    /* ignore quota / private mode */
  }
}

function restoreSelection() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed.districts)) selectedDistricts = new Set(parsed.districts.map(String))
    if (Array.isArray(parsed.kommuner)) selectedKommuner = new Set(parsed.kommuner.map(String))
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
  const bounds = boundsFromFeature(feature)
  const mobilePreview = viewportMode === 'mobile'
  map.fitBounds(bounds, {
    padding: {
      top: mobilePreview ? 88 : 72,
      bottom: mobilePreview ? 220 : 72,
      left: mobilePreview || window.innerWidth < 720 ? 28 : 340,
      right: 28,
    },
    duration: 1100,
    essential: true,
    maxZoom: 8.2,
  })
}

function syncLayerFilters() {
  if (!layersReady) return
  setActiveDistrictFilter(map, focusedDistrictId)
  setKommuneDistrictFilter(map, focusedDistrictId)
  setSelectedDistrictFilter(map, selectedDistricts)
  setSelectedKommuneFilter(map, selectedKommuner)
}

function renderPanel() {
  const focused = focusedDistrictId ? districtIndex.get(focusedDistrictId) : null
  if (focused) {
    focusBlock.hidden = false
    focusName.textContent = focused.properties.name
    panelLead.textContent =
      'Kommuner i dette distriktet vises nå. Trykk for å følge enkeltkommuner, eller følg hele distriktet.'
    const following = selectedDistricts.has(focusedDistrictId)
    btnFollowDistrict.hidden = following
    btnUnfollowDistrict.hidden = !following
    btnFollowDistrict.textContent = 'Følg hele distriktet'
  } else {
    focusBlock.hidden = true
    panelLead.textContent =
      'Trykk på et politidistrikt for å zoome inn. Velg kommuner, eller følg hele distriktet.'
  }

  const items = []
  for (const id of [...selectedDistricts].sort()) {
    const d = districtIndex.get(id)
    if (!d) continue
    items.push({
      kind: 'district',
      id,
      label: d.properties.name,
    })
  }
  for (const id of [...selectedKommuner].sort()) {
    const k = kommuneIndex.get(id)
    if (!k) continue
    // Hide kommuner that are already covered by a followed whole district
    if (selectedDistricts.has(k.properties.districtId)) continue
    items.push({
      kind: 'kommune',
      id,
      label: `${k.properties.name} (${k.properties.districtName || 'distrikt'})`,
    })
  }

  selectionList.innerHTML = ''
  selectionEmpty.hidden = items.length > 0
  btnClear.disabled = items.length === 0

  for (const item of items) {
    const li = document.createElement('li')
    li.className = 'selection-item'
    const label = document.createElement('span')
    label.className = 'selection-label'
    label.textContent = item.label
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'btn link'
    remove.setAttribute('aria-label', `Fjern ${item.label}`)
    remove.textContent = 'Fjern'
    remove.addEventListener('click', () => {
      if (item.kind === 'district') {
        selectedDistricts.delete(item.id)
        // keep individual kommune selections as-is
      } else {
        selectedKommuner.delete(item.id)
      }
      persistSelection()
      syncLayerFilters()
      renderPanel()
      announce(`Fjernet ${item.label}`)
    })
    li.append(label, remove)
    selectionList.append(li)
  }
}

function setFocusedDistrict(districtId, { fly = true } = {}) {
  focusedDistrictId = districtId
  syncLayerFilters()
  renderPanel()
  if (districtId) {
    if (fly) flyToDistrict(districtId)
    const name = districtIndex.get(districtId)?.properties.name || 'distrikt'
    announce(`Fokus på ${name}. Kommuner vises.`)
  } else {
    if (fly) flyToNorway()
    announce('Viser hele Norge.')
  }
}

function toggleFollowDistrict(districtId) {
  if (selectedDistricts.has(districtId)) {
    selectedDistricts.delete(districtId)
  } else {
    selectedDistricts.add(districtId)
    // Remove redundant kommune selections inside this district
    for (const [knr, feat] of kommuneIndex) {
      if (feat.properties.districtId === districtId) selectedKommuner.delete(knr)
    }
  }
  persistSelection()
  syncLayerFilters()
  renderPanel()
  const name = districtIndex.get(districtId)?.properties.name || 'distrikt'
  announce(
    selectedDistricts.has(districtId) ? `Følger ${name}` : `Fjernet ${name} fra følge-listen`,
  )
}

function toggleFollowKommune(kommuneId) {
  const feat = kommuneIndex.get(kommuneId)
  if (!feat) return
  const districtId = feat.properties.districtId
  if (selectedDistricts.has(districtId)) {
    // Expanding from whole-district to finer: drop district follow, keep other kommuner in district
    selectedDistricts.delete(districtId)
    for (const [knr, k] of kommuneIndex) {
      if (k.properties.districtId === districtId && knr !== kommuneId) {
        selectedKommuner.add(knr)
      }
    }
    selectedKommuner.delete(kommuneId)
  } else if (selectedKommuner.has(kommuneId)) {
    selectedKommuner.delete(kommuneId)
  } else {
    selectedKommuner.add(kommuneId)
  }
  const following = selectedKommuner.has(kommuneId)
  persistSelection()
  syncLayerFilters()
  renderPanel()
  announce(
    following
      ? `Følger ${feat.properties.name}`
      : `Oppdatert valg for ${feat.properties.name}`,
  )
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
  if (!dRes.ok || !kRes.ok) {
    throw new Error('Kunne ikke hente geo-data')
  }
  districts = await dRes.json()
  municipalities = await kRes.json()
  districtIndex = new Map(districts.features.map((f) => [String(f.properties.id), f]))
  kommuneIndex = new Map(municipalities.features.map((f) => [String(f.properties.id), f]))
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

    if (focusedDistrictId) {
      const kom = map.queryRenderedFeatures(e.point, {
        layers: ['kommune-fill', 'kommune-selected-fill'],
      })
      if (kom[0]) {
        toggleFollowKommune(String(kom[0].properties.id))
        return
      }
      // Click outside kommuner but on another district → switch focus
      const dist = map.queryRenderedFeatures(e.point, {
        layers: ['district-fill', 'district-active-fill', 'district-selected-fill'],
      })
      if (dist[0]) {
        const id = String(dist[0].properties.id)
        if (id !== focusedDistrictId) setFocusedDistrict(id)
        return
      }
      return
    }

    const dist = map.queryRenderedFeatures(e.point, {
      layers: ['district-fill', 'district-selected-fill'],
    })
    if (dist[0]) {
      setFocusedDistrict(String(dist[0].properties.id))
    }
  })

  // Keyboard: Escape returns to Norway overview
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focusedDistrictId) {
      setFocusedDistrict(null)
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
  if (focusedDistrictId) toggleFollowDistrict(focusedDistrictId)
})
btnClear.addEventListener('click', () => {
  selectedDistricts.clear()
  selectedKommuner.clear()
  persistSelection()
  syncLayerFilters()
  renderPanel()
  announce('Alle valg er tømt.')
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
  // Re-attach overlays after theme switch / style reload
  if (districts && municipalities) {
    mountOverlays()
  }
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
  getSelection: () => ({
    districts: [...selectedDistricts],
    kommuner: [...selectedKommuner],
  }),
}
