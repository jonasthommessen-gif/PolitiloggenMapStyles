const PREFS_KEY = 'politiloggen-app-prefs-v1'
const ONBOARDING_KEY = 'politiloggen-onboarding-done-v1'

/** @typedef {{
 *   districtIds: string[],
 *   kommuneIds: string[],
 *   categories: string[],
 *   notificationsEnabled: boolean,
 * }} Prefs */

/** @returns {Prefs} */
export function defaultPrefs() {
  return {
    districtIds: [],
    kommuneIds: [],
    categories: [],
    notificationsEnabled: false,
  }
}

/** @returns {Prefs} */
export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return defaultPrefs()
    const parsed = JSON.parse(raw)
    return {
      districtIds: Array.isArray(parsed.districtIds) ? parsed.districtIds.map(String) : [],
      kommuneIds: Array.isArray(parsed.kommuneIds) ? parsed.kommuneIds.map(String) : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories.map(String) : [],
      notificationsEnabled: Boolean(parsed.notificationsEnabled),
    }
  } catch {
    return defaultPrefs()
  }
}

/** @param {Prefs} prefs */
export function savePrefs(prefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
}

export function isOnboardingDone() {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === '1'
  } catch {
    return false
  }
}

export function markOnboardingDone() {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function resetOnboardingFlag() {
  try {
    localStorage.removeItem(ONBOARDING_KEY)
  } catch {
    /* ignore */
  }
}

/** Short display name: "Oslo politidistrikt" → "Oslo" */
export function shortDistrictName(name) {
  return String(name || '')
    .replace(/\s+politidistrikt$/i, '')
    .trim()
}
