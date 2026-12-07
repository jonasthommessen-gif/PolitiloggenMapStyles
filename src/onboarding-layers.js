import { overlayColors } from './overlay-colors.js'

const DISTRICT_SRC = 'onboarding-districts'
const KOMMUNE_SRC = 'onboarding-kommuner'
const DISTRICT_LABEL_SRC = 'onboarding-district-labels'
const KOMMUNE_LABEL_SRC = 'onboarding-kommune-labels'

const LAYER_IDS = [
  'district-fill',
  'district-selected-fill',
  'district-active-fill',
  'district-border',
  'district-active-border',
  'district-selected-border',
  'kommune-fill',
  'kommune-selected-fill',
  'kommune-border',
  'kommune-selected-border',
  'district-labels',
  'kommune-labels',
]

function ringCentroid(ring) {
  let x = 0
  let y = 0
  let n = 0
  for (const c of ring) {
    x += c[0]
    y += c[1]
    n += 1
  }
  return n ? [x / n, y / n] : [0, 0]
}

function featureCentroid(feature) {
  const g = feature.geometry
  if (!g) return [0, 0]
  if (g.type === 'Point') return g.coordinates
  if (g.type === 'Polygon') return ringCentroid(g.coordinates[0])
  if (g.type === 'MultiPolygon') {
    // Prefer the largest outer ring by vertex count as a stable label anchor
    let best = g.coordinates[0][0]
    let bestN = best.length
    for (const poly of g.coordinates) {
      if (poly[0].length > bestN) {
        best = poly[0]
        bestN = poly[0].length
      }
    }
    return ringCentroid(best)
  }
  return [0, 0]
}

function labelCollection(fc, nameKey = 'name') {
  return {
    type: 'FeatureCollection',
    features: fc.features.map((f) => ({
      type: 'Feature',
      properties: { ...f.properties, label: f.properties[nameKey] || f.properties.label },
      geometry: { type: 'Point', coordinates: featureCentroid(f) },
    })),
  }
}

function ensureSource(map, id, data) {
  if (map.getSource(id)) {
    map.getSource(id).setData(data)
  } else {
    map.addSource(id, { type: 'geojson', data, promoteId: 'id' })
  }
}

function removeLayerIfExists(map, id) {
  if (map.getLayer(id)) map.removeLayer(id)
}

export function removeOnboardingLayers(map) {
  for (const id of [...LAYER_IDS].reverse()) removeLayerIfExists(map, id)
}

/**
 * (Re)add onboarding overlay layers for the current theme.
 * Filters and feature-state are applied by the controller after this.
 */
export function addOnboardingLayers(map, { districts, municipalities, mode }) {
  const c = overlayColors[mode] || overlayColors.light

  ensureSource(map, DISTRICT_SRC, districts)
  ensureSource(map, KOMMUNE_SRC, municipalities)
  ensureSource(map, DISTRICT_LABEL_SRC, labelCollection(districts))
  ensureSource(map, KOMMUNE_LABEL_SRC, labelCollection(municipalities))

  removeOnboardingLayers(map)

  map.addLayer({
    id: 'district-fill',
    type: 'fill',
    source: DISTRICT_SRC,
    paint: {
      'fill-color': [
        'case',
        ['boolean', ['feature-state', 'hover'], false],
        c.districtFillHover,
        c.districtFill,
      ],
      'fill-opacity': 1,
    },
  })

  map.addLayer({
    id: 'district-selected-fill',
    type: 'fill',
    source: DISTRICT_SRC,
    paint: {
      'fill-color': c.selectedDistrictFill,
      'fill-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'district-active-fill',
    type: 'fill',
    source: DISTRICT_SRC,
    paint: {
      'fill-color': c.activeFill,
      'fill-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'district-border',
    type: 'line',
    source: DISTRICT_SRC,
    paint: {
      'line-color': c.districtBorder,
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.2, 6, 2.2, 9, 2.8],
      'line-opacity': 0.95,
    },
  })

  map.addLayer({
    id: 'district-selected-border',
    type: 'line',
    source: DISTRICT_SRC,
    paint: {
      'line-color': c.selectedDistrictBorder,
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.8, 7, 2.8],
      'line-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'district-active-border',
    type: 'line',
    source: DISTRICT_SRC,
    paint: {
      // Thicker than selected so focus stays readable within the same blue family
      'line-color': c.activeBorder,
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 2.8, 7, 4.4],
      'line-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'kommune-fill',
    type: 'fill',
    source: KOMMUNE_SRC,
    layout: { visibility: 'none' },
    paint: {
      'fill-color': [
        'case',
        ['boolean', ['feature-state', 'hover'], false],
        c.kommuneFillHover,
        c.kommuneFill,
      ],
      'fill-opacity': 1,
    },
    filter: ['==', ['get', 'districtId'], ''],
  })

  map.addLayer({
    id: 'kommune-selected-fill',
    type: 'fill',
    source: KOMMUNE_SRC,
    layout: { visibility: 'none' },
    paint: {
      'fill-color': c.kommuneSelectedFill,
      'fill-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'kommune-border',
    type: 'line',
    source: KOMMUNE_SRC,
    layout: { visibility: 'none' },
    paint: {
      'line-color': c.kommuneBorder,
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 8, 1.2, 11, 1.6],
      'line-opacity': 0.9,
    },
    filter: ['==', ['get', 'districtId'], ''],
  })

  map.addLayer({
    id: 'kommune-selected-border',
    type: 'line',
    source: KOMMUNE_SRC,
    layout: { visibility: 'none' },
    paint: {
      'line-color': c.kommuneSelectedBorder,
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 9, 2.4],
      'line-opacity': 1,
    },
    filter: ['==', ['get', 'id'], ''],
  })

  map.addLayer({
    id: 'district-labels',
    type: 'symbol',
    source: DISTRICT_LABEL_SRC,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 5.5, 13, 8, 15],
      'text-max-width': 10,
      'text-padding': 4,
      'text-allow-overlap': false,
      'text-ignore-placement': false,
      'text-optional': true,
      'symbol-sort-key': ['to-number', ['get', 'id']],
    },
    paint: {
      'text-color': c.districtLabel,
      'text-halo-color': c.districtLabelHalo,
      'text-halo-width': 1.4,
      'text-opacity': ['interpolate', ['linear'], ['zoom'], 3, 1, 7.2, 1, 8.2, 0],
    },
  })

  map.addLayer({
    id: 'kommune-labels',
    type: 'symbol',
    source: KOMMUNE_LABEL_SRC,
    layout: {
      visibility: 'none',
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10, 9, 12, 12, 14],
      'text-max-width': 8,
      'text-padding': 4,
      'text-allow-overlap': false,
      'text-optional': true,
    },
    paint: {
      'text-color': c.kommuneLabel,
      'text-halo-color': c.kommuneLabelHalo,
      'text-halo-width': 1.2,
    },
    filter: ['==', ['get', 'districtId'], ''],
  })
}

export function setKommuneDistrictFilter(map, districtId) {
  const show = Boolean(districtId)
  const filter = districtId
    ? ['==', ['get', 'districtId'], districtId]
    : ['==', ['get', 'districtId'], '']

  for (const id of ['kommune-fill', 'kommune-border', 'kommune-labels']) {
    if (!map.getLayer(id)) continue
    map.setFilter(id, filter)
    map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none')
  }
  // Selected overlays only when a non-empty selection filter is applied elsewhere
  for (const id of ['kommune-selected-fill', 'kommune-selected-border']) {
    if (!map.getLayer(id)) continue
    map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none')
  }
}

export function setActiveDistrictFilter(map, districtId) {
  const filter = districtId
    ? ['==', ['get', 'id'], districtId]
    : ['==', ['get', 'id'], '']
  if (map.getLayer('district-active-fill')) map.setFilter('district-active-fill', filter)
  if (map.getLayer('district-active-border')) map.setFilter('district-active-border', filter)
}

export function setSelectedDistrictFilter(map, selectedDistrictIds) {
  const ids = [...selectedDistrictIds]
  const filter = ids.length
    ? ['in', ['get', 'id'], ['literal', ids]]
    : ['==', ['get', 'id'], '']
  if (map.getLayer('district-selected-fill')) map.setFilter('district-selected-fill', filter)
  if (map.getLayer('district-selected-border')) map.setFilter('district-selected-border', filter)
}

export function setSelectedKommuneFilter(map, selectedKommuneIds) {
  const ids = [...selectedKommuneIds]
  const filter = ids.length
    ? ['in', ['get', 'id'], ['literal', ids]]
    : ['==', ['get', 'id'], '']
  if (map.getLayer('kommune-selected-fill')) map.setFilter('kommune-selected-fill', filter)
  if (map.getLayer('kommune-selected-border')) map.setFilter('kommune-selected-border', filter)
}

export { DISTRICT_SRC, KOMMUNE_SRC }
