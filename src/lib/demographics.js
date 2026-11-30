// Perfil demográfico ESTIMADO de quien busca un tema (alcance 2.2). Ni Google ni las demás
// fuentes dicen la edad o el sexo de quien busca; se estima con la ENDUTIH (INEGI):
//
//   perfil(edad, sexo) ∝ Σ_estados  peso(estado) × usuarios_de_internet(estado, edad, sexo) × afinidad(edad, sexo)
//
//   · peso(estado): qué tanto se busca el tema en cada estado (interés de Google Trends, o en cuántos
//     estados-hora fue tendencia). Sin datos por estado, todos pesan igual (todo el país).
//   · usuarios_de_internet: personas de 12+ que usan internet en ese estado, por edad y sexo.
//   · afinidad: qué proporción de cada grupo hace en internet la actividad ligada a la categoría del
//     tema (p. ej. Videojuegos → "jugó en línea"). Sin actividad ligada, 1 (todos igual).
//
// Es una ESTIMACIÓN: supone que dentro de un estado busca el tema la gente con el perfil de quienes
// hacen esa actividad en internet. La página siempre lo marca como "Estimado" y dice de dónde sale.

import { ACTIVITIES, AGE_GROUPS, RATES, SAMPLE, SOURCE, USERS } from './demographicsData.js'

export { AGE_GROUPS, SOURCE }
export const SEXES = ['Hombres', 'Mujeres']

// Categoría del tema (lib/categories.js) → actividad de la ENDUTIH que mejor la representa.
export const CATEGORY_ACTIVITY = {
  salud: 'salud',
  viajes: 'viajes',
  educacion: 'educacion',
  clima: 'clima',
  compras: 'compras',
  economia: 'banca',
  politica: 'noticias',
  seguridad: 'noticias',
  sociedad: 'noticias',
  entretenimiento: 'series',
  musica: 'musica',
  videojuegos: 'juegos',
  tecnologia: 'apps',
  comida: 'comida',
  autos: 'autos',
  // deportes y otros: la ENDUTIH no pregunta nada parecido → perfil de los usuarios de internet.
}
export const activityInfo = (id) => ACTIVITIES.find((a) => a.id === id) ?? null

const STATE_CODES = Object.keys(USERS)
const ones = () => AGE_GROUPS.map(() => [1, 1])

// Perfil (proporciones que suman 1) a partir de pesos por estado y una actividad.
function mix(weights, activity) {
  const rate = activity ? RATES[activity] : ones()
  const cells = AGE_GROUPS.map(() => [0, 0])
  for (const code of STATE_CODES) {
    const w = weights ? (weights[code] ?? 0) : 1
    if (!(w > 0)) continue
    USERS[code].forEach((g, a) => g.forEach((v, s) => (cells[a][s] += w * v * rate[a][s])))
  }
  const total = cells.flat().reduce((x, y) => x + y, 0)
  return total > 0 ? cells.map((g) => g.map((v) => v / total)) : null
}

// Perfil de referencia: todos los usuarios de internet de 12+ del país.
export const BASELINE = mix(null, null)

/**
 * weights: { 'MX-JAL': 80, … } (interés o presencia por estado; null = todo el país)
 * category: categoría del tema (lib/categories.js) → actividad de la ENDUTIH
 * → null si no hay con qué estimar, o
 *   { cells[edad][sexo], byAge[], bySex[2], affinity[edad][sexo] (100 = igual que los usuarios del país),
 *     top: [{ age, sex, share, index }] (grupos con más afinidad), activity, geo: 'estados' | 'pais',
 *     states: cuántos estados pesaron, weak: algún grupo con poca muestra }
 */
export function estimateProfile({ weights = null, category = null } = {}) {
  const usable = weights && Object.values(weights).some((w) => w > 0) ? weights : null
  const activity = CATEGORY_ACTIVITY[category] ?? null
  const cells = mix(usable, activity)
  if (!cells) return null
  const byAge = cells.map((g) => g[0] + g[1])
  const bySex = [0, 1].map((s) => cells.reduce((x, g) => x + g[s], 0))
  const affinity = cells.map((g, a) => g.map((v, s) => (BASELINE[a][s] > 0 ? (v / BASELINE[a][s]) * 100 : null)))
  const top = cells
    .flatMap((g, a) => g.map((share, s) => ({ age: AGE_GROUPS[a], sex: SEXES[s], share, index: affinity[a][s] })))
    // Grupos muy chicos dan índices altos poco útiles; y sin diferencia real (≈100) no hay "afinidad".
    .filter((c) => c.share >= 0.03 && c.index >= 105)
    .sort((x, y) => y.index - x.index)
    .slice(0, 3)
  return {
    cells,
    byAge,
    bySex,
    affinity,
    top,
    activity: activity ? activityInfo(activity) : null,
    geo: usable ? 'estados' : 'pais',
    states: usable ? Object.values(usable).filter((w) => w > 0).length : STATE_CODES.length,
    weak: SAMPLE.some((g) => g.some((n) => n < 300)),
  }
}

// Grupo de edad con más peso: "25-34".
export const mainAge = (p) => AGE_GROUPS[p.byAge.indexOf(Math.max(...p.byAge))]
