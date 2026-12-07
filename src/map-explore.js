/**
 * Exploration-only map: districts visible; tap a district → zoom + show its kommuner.
 * No follow/selection UI, no search chrome, no zoom controls.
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

let map = null
let started = false
let districts = null
let municipalities = null
let districtIndex = new Map()
let kommuneIndex = new Map()
/** @type {string | null} */
let focusedDistrictId = null
let hoverDistrictId = null
let hoverKommuneId = null
let layersReady = false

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
    padding: { top: 48, bottom: 48, left: 28, right: 28 },
    duration: 1100,
    essential: true,
    maxZoom: 8.2,
  })
}

function flyToKommune(kommuneId) {
  const feature = kommuneIndex.get(kommuneId)
  if (!feature) return
  map.fitBounds(boundsFromFeature(feature), {
    padding: { top: 48, bottom: 48, left: 28, right: 28 },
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
}

function setFocusedDistrict(id) {
  focusedDistrictId = id ? String(id) : null
  clearHover()
  syncFocus()
  if (focusedDistrictId) flyToDistrict(focusedDistrictId)
  else flyToNorway()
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
      const kom = map.queryRenderedFeatures(e.point, { layers: ['kommune-fill'] })
      if (kom[0]) {
        flyToKommune(String(kom[0].properties.id))
        return
      }
      const dist = map.queryRenderedFeatures(e.point, {
        layers: ['district-fill', 'district-active-fill'],
      })
      if (dist[0]) {
        const id = String(dist[0].properties.id)
        if (id !== focusedDistrictId) setFocusedDistrict(id)
        return
      }
      // Tap empty map → back to Norway overview
      setFocusedDistrict(null)
      return
    }

    const dist = map.queryRenderedFeatures(e.point, { layers: ['district-fill'] })
    if (dist[0]) setFocusedDistrict(String(dist[0].properties.id))
  })
}

export function initMapExplore() {
  if (started) {
    requestAnimationFrame(() => map?.resize())
    return { map, resize: () => map?.resize(), reset: () => setFocusedDistrict(null) }
  }
  started = true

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

  map.addControl(
    new maplibregl.AttributionControl({
      compact: true,
      customAttribution: '© Politiet / Kartverket · OSM',
    }),
    'bottom-left',
  )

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

  window.addEventListener('resize', () => map?.resize())

  return {
    map,
    resize: () => map?.resize(),
    reset: () => setFocusedDistrict(null),
  }
}
