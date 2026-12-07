/**
 * Exploration-only map: districts visible; tap a district → zoom + show its kommuner.
 * No follow/selection UI.
 */
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

import lightStyle from '../styles/light.json'
import {
  addOnboardingLayers,
  setActiveDistrictFilter,
  setKommuneDistrictFilter,
  setSelectedDistrictFilter,
  setSelectedKommuneFilter,
  DISTRICT_SRC,
  KOMMUNE_SRC,
} from './onboarding-layers.js'

const NORWAY = { center: [10.5, 64.2], zoom: 4.35 }
const SEARCH_LIMIT = 8

let map = null
let started = false
let districts = null
let municipalities = null
let districtIndex = new Map()
let kommuneIndex = new Map()
/** @type {{ kind: 'district' | 'kommune', id: string, name: string, districtId?: string, hay: string }[]} */
let searchIndex = []
/** @type {string | null} */
let focusedDistrictId = null
let hoverDistrictId = null
let hoverKommuneId = null
let layersReady = false

let searchInput
let searchResults
let btnBackNorway

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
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
  map.easeTo({ center: NORWAY.center, zoom: NORWAY.zoom, duration: 900, essential: true })
}

function flyToDistrict(districtId) {
  const feature = districtIndex.get(districtId)
  if (!feature) return
  map.fitBounds(boundsFromFeature(feature), {
    padding: { top: 120, bottom: 48, left: 28, right: 28 },
    duration: 1100,
    essential: true,
    maxZoom: 8.2,
  })
}

function flyToKommune(kommuneId) {
  const feature = kommuneIndex.get(kommuneId)
  if (!feature) return
  map.fitBounds(boundsFromFeature(feature), {
    padding: { top: 120, bottom: 48, left: 28, right: 28 },
    duration: 900,
    essential: true,
    maxZoom: 10.5,
  })
}

function syncFocus() {
  if (!layersReady) return
  setActiveDistrictFilter(map, focusedDistrictId)
  setKommuneDistrictFilter(map, focusedDistrictId)
  // Never show selection fills in exploration mode
  setSelectedDistrictFilter(map, new Set())
  setSelectedKommuneFilter(map, new Set())
  if (btnBackNorway) btnBackNorway.hidden = !focusedDistrictId
}

function setFocusedDistrict(id) {
  focusedDistrictId = id ? String(id) : null
  clearHover()
  syncFocus()
  if (focusedDistrictId) flyToDistrict(focusedDistrictId)
  else flyToNorway()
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
      hay: normalize(name),
    })
  }
  for (const f of municipalities.features) {
    const id = String(f.properties.id)
    const name = f.properties.name
    const districtId = String(f.properties.districtId)
    searchIndex.push({
      kind: 'kommune',
      id,
      name,
      districtId,
      hay: normalize(`${name} ${districtId}`),
    })
  }
}

function runSearch(q) {
  const query = normalize(q.trim())
  if (!query) {
    searchResults.hidden = true
    searchResults.innerHTML = ''
    return
  }
  const hits = searchIndex.filter((h) => h.hay.includes(query)).slice(0, SEARCH_LIMIT)
  if (!hits.length) {
    searchResults.hidden = false
    searchResults.innerHTML = `<li class="search-empty">Ingen treff</li>`
    return
  }
  searchResults.hidden = false
  searchResults.innerHTML = hits
    .map(
      (h) =>
        `<li role="option"><button type="button" data-search-kind="${h.kind}" data-search-id="${h.id}" data-district-id="${h.districtId || ''}">${escapeHtml(h.name)}${h.kind === 'kommune' ? ' <span class="search-meta">kommune</span>' : ''}</button></li>`,
    )
    .join('')
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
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

function quietBasemapLabels() {
  // Soften place labels so district/kommune overlays read as primary
  const style = map.getStyle()
  if (!style?.layers) return
  for (const layer of style.layers) {
    const id = layer.id || ''
    if (
      id.includes('place_') ||
      id.includes('airport_label') ||
      id.includes('highway_name') ||
      id.includes('highway_shield')
    ) {
      try {
        map.setPaintProperty(id, 'text-opacity', 0.35)
      } catch {
        /* layer may not support text-opacity */
      }
    }
  }
}

function mountOverlays() {
  if (!districts || !municipalities) return
  addOnboardingLayers(map, { districts, municipalities, mode: 'light' })
  layersReady = true
  syncFocus()
}

async function loadGeo() {
  const [dRes, kRes] = await Promise.all([
    fetch('/data/districts.geojson'),
    fetch('/data/municipalities.geojson'),
  ])
  if (!dRes.ok || !kRes.ok) throw new Error('Kunne ikke hente geo-data')
  districts = await dRes.json()
  municipalities = await kRes.json()
  // Hide Sysselmesteren på Svalbard from exploration (not a mainland selectable district)
  districts = {
    ...districts,
    features: districts.features.filter((f) => {
      const id = String(f.properties?.id || '')
      const name = String(f.properties?.name || '')
      return id !== '62' && !/svalbard|sysselmester/i.test(name)
    }),
  }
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
    if (!searchResults.hidden) searchResults.hidden = true

    if (focusedDistrictId) {
      const kom = map.queryRenderedFeatures(e.point, { layers: ['kommune-fill'] })
      if (kom[0]) {
        // Exploration only: zoom to kommune, do not select/follow
        flyToKommune(String(kom[0].properties.id))
        return
      }
      const dist = map.queryRenderedFeatures(e.point, {
        layers: ['district-fill', 'district-active-fill'],
      })
      if (dist[0]) {
        const id = String(dist[0].properties.id)
        if (id !== focusedDistrictId) setFocusedDistrict(id)
      }
      return
    }

    const dist = map.queryRenderedFeatures(e.point, { layers: ['district-fill'] })
    if (dist[0]) setFocusedDistrict(String(dist[0].properties.id))
  })
}

function wireUi() {
  searchInput = document.getElementById('search-input')
  searchResults = document.getElementById('search-results')
  btnBackNorway = document.getElementById('btn-map-norway')

  btnBackNorway?.addEventListener('click', () => setFocusedDistrict(null))

  let searchTimer = null
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => runSearch(searchInput.value), 120)
  })
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) runSearch(searchInput.value)
  })

  searchResults.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-search-id]')
    if (!btn) return
    const kind = btn.dataset.searchKind
    const id = btn.dataset.searchId
    searchInput.value = btn.textContent.replace(/\s*kommune\s*$/, '').trim()
    searchResults.hidden = true
    if (kind === 'district') setFocusedDistrict(id)
    else {
      setFocusedDistrict(btn.dataset.districtId)
      flyToKommune(id)
    }
  })

  document.addEventListener('click', (e) => {
    if (!searchResults.hidden && !searchResults.contains(e.target) && e.target !== searchInput) {
      searchResults.hidden = true
    }
  })
}

export function initMapExplore() {
  if (started) {
    requestAnimationFrame(() => map?.resize())
    return { map, resize: () => map?.resize(), reset: () => setFocusedDistrict(null) }
  }
  started = true
  wireUi()

  map = new maplibregl.Map({
    container: 'map',
    style: lightStyle,
    center: NORWAY.center,
    zoom: NORWAY.zoom,
    attributionControl: false,
    hash: false,
    dragRotate: false,
    pitchWithRotate: false,
  })
  // No zoom +/- or attribution chrome — exploration UI matches Figma (pinch/scroll zoom still works)

  map.on('load', async () => {
    quietBasemapLabels()
    try {
      await loadGeo()
      mountOverlays()
      wireMapInteraction()
    } catch (err) {
      console.error(err)
    }
  })

  map.on('style.load', () => {
    quietBasemapLabels()
    if (districts && municipalities) mountOverlays()
  })

  return {
    map,
    resize: () => map?.resize(),
    reset: () => setFocusedDistrict(null),
  }
}
