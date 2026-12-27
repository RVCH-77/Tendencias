// Cliente del navegador para la inteligencia municipal y de volumen de DataForSEO (/api/dataforseo/*).
import { api } from './api.js'
import { SESSION_EXPIRED } from './auth.js'
import { USAGE_CHANGED, usageStatus } from './usage.js'

async function request(path, options = {}) {
  const res = await fetch(api(path), { credentials: 'same-origin', ...options })
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error ?? `El servidor respondió ${res.status}`)
    err.code = data.code
    err.status = res.status
    throw err
  }
  return data
}

function notifyUsage() {
  usageStatus()
    .then((usage) => window.dispatchEvent(new CustomEvent(USAGE_CHANGED, { detail: usage })))
    .catch(() => {})
}

export function fetchDfsStatus(signal) {
  return request('/api/dataforseo/status', { signal })
}

export function fetchStateMunicipalities(stateCode, signal) {
  const q = stateCode ? `?state=${encodeURIComponent(stateCode)}` : ''
  return request(`/api/dataforseo/locations${q}`, { signal })
}

export async function fetchKeywordsVolume({ keywords, stateCode = null, municipalityId = null, locationName = null }, signal) {
  const data = await request('/api/dataforseo/volume', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keywords, stateCode, municipalityId, locationName }),
  })
  notifyUsage()
  return data
}

export async function fetchLocalDiscover({ seeds, stateCode = null, municipalityId = null, locationName = null, limit = 80 }, signal) {
  const data = await request('/api/dataforseo/discover', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seeds, stateCode, municipalityId, locationName, limit }),
  })
  notifyUsage()
  return data
}

export async function fetchDfsDemography({ keyword, stateCode = null }, signal) {
  const data = await request('/api/dataforseo/demography', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, stateCode }),
  })
  notifyUsage()
  return data
}

export async function fetchDfsSerp({ keyword, stateCode = null, municipalityId = null, locationName = null }, signal) {
  const data = await request('/api/dataforseo/serp', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, stateCode, municipalityId, locationName }),
  })
  notifyUsage()
  return data
}

export async function fetchDfsAutocomplete({ keyword, stateCode = null, municipalityId = null, locationName = null }, signal) {
  const data = await request('/api/dataforseo/autocomplete', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, stateCode, municipalityId, locationName }),
  })
  notifyUsage()
  return data
}

export async function fetchDfsSentiment({ keyword }, signal) {
  const data = await request('/api/dataforseo/sentiment', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword }),
  })
  notifyUsage()
  return data
}

export function fetchStateTrendsDfs(stateCode = 'MX', signal) {
  const q = stateCode ? `?state=${encodeURIComponent(stateCode)}` : ''
  return request(`/api/dataforseo/state-trends${q}`, { signal })
}

export async function fetchStateMunicipalitiesVolume({ keyword, stateCode, limit = 100 }, signal) {
  const data = await request('/api/dataforseo/state-municipalities-volume', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword, stateCode, limit }),
  })
  notifyUsage()
  return data
}

export async function fetchMunicipalityZones(
  { stateCode, municipalityName, municipalityId = null, locationName = null, topic = '', includeDfsVolume = false },
  signal,
) {
  const data = await request('/api/dataforseo/municipality-zones', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stateCode, municipalityName, municipalityId, locationName, topic, includeDfsVolume }),
  })
  if (includeDfsVolume) notifyUsage()
  return data
}
