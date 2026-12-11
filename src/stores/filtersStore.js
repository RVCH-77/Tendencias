import { useSyncExternalStore } from 'react'

// Store reactivo ligero (sin dependencias externas, patrón tipo Zustand) para compartir los
// filtros globales entre PULSO, BUSCAR, Reportes y las vistas heredadas.
export const INITIAL_FILTERS = Object.freeze({
  // Jerarquía geográfica extensible hasta colonia
  country: 'MX',
  state: '',
  city: '',
  neighborhood: '', // Colonia (preparado para fuentes hiperlocales futuras)

  // Ventana temporal
  period: 'dia', // 'dia' | 'semana' | 'mes'
  dateFrom: '',
  dateTo: '',

  // Búsqueda y contenido
  searchMode: 'topic', // 'zone' | 'topic'
  topic: '',
  phraseMode: 'all', // 'all' | 'exact' | 'words'

  // Fuentes prioritarias (Google, Meta, TikTok)
  platform: 'all', // 'all' | 'google' | 'youtube' | 'meta' | 'tiktok'

  // Demografía (Fase 1: Estimado INEGI / ENDUTIH; Fase 2: híbrido con APIs de audiencia)
  ageGroup: '',
  sex: '',
})

let state = { ...INITIAL_FILTERS }
const listeners = new Set()

const emit = () => {
  for (const listener of listeners) listener()
}

export const filtersStore = {
  getState: () => state,
  subscribe: (listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  setState: (partial) => {
    const patch = typeof partial === 'function' ? partial(state) : partial
    if (!patch) return
    const next = { ...state, ...patch }

    // Al cambiar un nivel geográfico superior, limpia los niveles inferiores que no vengan en el mismo patch.
    if ('country' in patch && patch.country !== state.country) {
      if (!('state' in patch)) next.state = ''
      if (!('city' in patch)) next.city = ''
      if (!('neighborhood' in patch)) next.neighborhood = ''
    } else if ('state' in patch && patch.state !== state.state) {
      if (!('city' in patch)) next.city = ''
      if (!('neighborhood' in patch)) next.neighborhood = ''
    } else if ('city' in patch && patch.city !== state.city) {
      if (!('neighborhood' in patch)) next.neighborhood = ''
    }

    state = next
    emit()
  },
  reset: () => {
    state = { ...INITIAL_FILTERS }
    emit()
  },
}

export function useFiltersStore(selector = (s) => s) {
  return useSyncExternalStore(
    filtersStore.subscribe,
    () => selector(filtersStore.getState()),
    () => selector(INITIAL_FILTERS),
  )
}
