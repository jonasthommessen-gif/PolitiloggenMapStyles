/**
 * Politiloggen public API client.
 * Official docs: https://api.politiloggen.politiet.no
 * Source (Politiet.no): https://www.politiet.no/siste-nytt/rss
 * License: NLOD 2.0 — attribute Politiet + link www.politiet.no/politiloggen
 *
 * Browser calls go through same-origin `/api/politiloggen` (Vite + server.mjs +
 * optional `/api/politiloggen` serverless handler) because
 * api.politiloggen.politiet.no does not send Access-Control-Allow-Origin.
 */

/** Same-origin proxy path used by Express `server.mjs` and `api/politiloggen`. */
const API_BASE = '/api/politiloggen'

/** @param {Record<string, string | number | boolean | Array<string|number> | undefined>} params */
function buildUrl(path, params = {}) {
  const url = new URL(path, window.location.origin)
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, String(item))
    } else {
      url.searchParams.set(key, String(value))
    }
  }
  return url
}

async function getJson(path, params) {
  const url = buildUrl(`${API_BASE}${path}`, params)
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  })
  if (res.status === 429) {
    const err = new Error('Politiloggen rate limit (429). Prøv igjen om litt.')
    err.code = 429
    throw err
  }
  if (!res.ok) {
    throw new Error(`Politiloggen HTTP ${res.status}`)
  }
  return res.json()
}

export async function fetchCategories(language = 'nb') {
  return getJson('/categories', { language })
}

export async function fetchDistricts() {
  return getJson('/districts')
}

export async function fetchDistrictsExtended() {
  return getJson('/districts/extended')
}

/**
 * @param {{
 *   take?: number,
 *   skip?: number,
 *   districts?: string[],
 *   districtIds?: number[],
 *   municipalities?: string[],
 *   category?: string[],
 *   isActive?: boolean | null,
 *   sortByEnum?: string,
 *   timeSpanType?: string,
 * }} [opts]
 */
export async function fetchMessageThreads(opts = {}) {
  const {
    take = 25,
    skip = 0,
    districts,
    districtIds,
    municipalities,
    category,
    isActive = null,
    sortByEnum = 'LastMessageOn',
    timeSpanType = 'LastQuarter',
  } = opts

  /** @type {Record<string, string | number | boolean | Array<string|number> | undefined>} */
  const params = {
    Take: take,
    Skip: skip,
    SortByEnum: sortByEnum,
    TimeSpanType: timeSpanType,
  }

  if (districts?.length) params.Districts = districts
  if (districtIds?.length) params.DistrictIds = districtIds
  if (municipalities?.length) params.Municipalities = municipalities
  if (category?.length) params.Category = category
  if (isActive === true) params.IsActiveEnum = 'True'
  if (isActive === false) params.IsActiveEnum = 'False'

  const data = await getJson('/messagethreads', params)
  if (!data || !Array.isArray(data.messageThreads)) {
    throw new Error('Uventet svarformat fra Politiloggen')
  }
  return data
}

/** Format HH:mm in Europe/Oslo from API ISO timestamp */
export function formatOsloTime(iso) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('nb-NO', {
      timeZone: 'Europe/Oslo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

export function threadTitle(thread) {
  const cat = thread.category || 'Hendelse'
  const place = [thread.municipality, thread.area].filter(Boolean).join(', ')
  return place ? `${cat}: ${place}` : cat
}

export function updatesLabel(thread) {
  const n = Array.isArray(thread.messages) ? thread.messages.length : 0
  const word = n === 1 ? 'oppdatering' : 'oppdateringer'
  const last = formatOsloTime(thread.lastMessageOn)
  return last ? `${n} ${word}, siste ${last}` : `${n} ${word}`
}
