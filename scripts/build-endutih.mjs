// Genera src/lib/demographicsData.js a partir de los microdatos de la ENDUTIH (INEGI): usuarios de
// internet por estado, grupo de edad y sexo, y qué tanto cada grupo hace ciertas actividades en
// internet (buscar salud, comprar, ver series…). Con eso la app ESTIMA el perfil de quien busca un
// tema (src/lib/demographics.js). Sin dependencias.
//
//   node scripts/build-endutih.mjs <tr_endutih_usuarios_anual_AAAA.csv> <año>
//
// Microdatos: https://www.inegi.org.mx/programas/endutih/ → Datos abiertos (conjunto_de_datos_endutih_AAAA_csv.zip).
// Todas las cifras son sumas de FAC_PER (factor de expansión), como las publica INEGI. Solo personas de
// 12 años o más (las que razonablemente buscan en Google por su cuenta) con edad especificada.

import { readFileSync, writeFileSync } from 'node:fs'

const [input, year] = process.argv.slice(2)
if (!input || !year) throw new Error('Uso: node scripts/build-endutih.mjs <tr_endutih_usuarios_anual_AAAA.csv> <año>')

// Clave INEGI (CVE_ENT) → código de la app (ISO 3166-2, con MX-DIF para la CDMX como Google).
const ENT = {
  '01': 'MX-AGU', '02': 'MX-BCN', '03': 'MX-BCS', '04': 'MX-CAM', '05': 'MX-COA', '06': 'MX-COL', '07': 'MX-CHP', '08': 'MX-CHH',
  '09': 'MX-DIF', '10': 'MX-DUR', '11': 'MX-GUA', '12': 'MX-GRO', '13': 'MX-HID', '14': 'MX-JAL', '15': 'MX-MEX', '16': 'MX-MIC',
  '17': 'MX-MOR', '18': 'MX-NAY', '19': 'MX-NLE', '20': 'MX-OAX', '21': 'MX-PUE', '22': 'MX-QUE', '23': 'MX-ROO', '24': 'MX-SLP',
  '25': 'MX-SIN', '26': 'MX-SON', '27': 'MX-TAB', '28': 'MX-TAM', '29': 'MX-TLA', '30': 'MX-VER', '31': 'MX-YUC', '32': 'MX-ZAC',
}
export const AGE_GROUPS = [
  { label: '12-17', min: 12, max: 17 },
  { label: '18-24', min: 18, max: 24 },
  { label: '25-34', min: 25, max: 34 },
  { label: '35-44', min: 35, max: 44 },
  { label: '45-54', min: 45, max: 54 },
  { label: '55-64', min: 55, max: 64 },
  { label: '65+', min: 65, max: 97 },
]
// Actividades en internet (preguntas de la ENDUTIH). `any`: basta una de las preguntas.
const ACTIVITIES = [
  { id: 'salud', any: ['P7_10_1'], label: 'buscó información de salud' },
  { id: 'viajes', any: ['P7_10_4'], label: 'buscó viajes, hoteles o vuelos' },
  { id: 'educacion', any: ['P7_10_3'], label: 'buscó información de educación, investigación o tareas' },
  { id: 'clima', any: ['P7_10_9'], label: 'buscó el clima' },
  { id: 'compras', any: ['P7_21'], label: 'compró por internet' },
  { id: 'banca', any: ['P7_33'], label: 'usó la banca en línea' },
  { id: 'noticias', any: ['P7_13_1'], label: 'leyó periódicos, revistas o libros' },
  { id: 'series', any: ['P7_13_2', 'P7_13_3'], label: 'vio películas, series o conciertos' },
  { id: 'musica', any: ['P7_13_4'], label: 'escuchó música' },
  { id: 'juegos', any: ['P7_13_5'], label: 'jugó en línea' },
  { id: 'apps', any: ['P7_17_1'], label: 'descargó aplicaciones o software' },
  { id: 'comida', any: ['P7_24_6'], label: 'compró alimentos o bebidas' },
  { id: 'autos', any: ['P7_24_14'], label: 'compró vehículos o refacciones' },
  { id: 'redes', any: ['P7_15'], label: 'usó redes sociales' },
]

// ---------------------------------------------------------------- CSV (respeta comillas)
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

const [header, ...data] = parseCsv(readFileSync(input, 'utf8').replace(/^﻿/, ''))
const col = Object.fromEntries(header.map((h, i) => [h.trim(), i]))
for (const need of ['EDAD', 'SEXO', 'CVE_ENT', 'FAC_PER', 'P7_1', ...ACTIVITIES.flatMap((a) => a.any)]) {
  if (col[need] == null) throw new Error(`Falta la columna ${need}`)
}
const zero = () => AGE_GROUPS.map(() => [0, 0]) // [grupo][0 = hombres, 1 = mujeres]
const ageIdx = (age) => AGE_GROUPS.findIndex((g) => age >= g.min && age <= g.max)

const people = {} // estado → personas de 12+ (usen o no internet), para la tasa de uso
const users = {} // estado → usuarios de internet
const act = Object.fromEntries(ACTIVITIES.map((a) => [a.id, { num: zero(), n: zero() }]))
const sample = zero()
let rows = 0
for (const r of data) {
  if (r.length < header.length - 1) continue
  const age = Number(r[col.EDAD])
  const a = ageIdx(age)
  const s = r[col.SEXO] === '1' ? 0 : r[col.SEXO] === '2' ? 1 : -1
  const st = ENT[String(r[col.CVE_ENT]).padStart(2, '0')]
  const w = Number(r[col.FAC_PER])
  if (a < 0 || s < 0 || !st || !(w > 0) || age === 98) continue
  rows++
  people[st] ??= zero()
  people[st][a][s] += w
  if (r[col.P7_1] !== '1') continue
  users[st] ??= zero()
  users[st][a][s] += w
  sample[a][s]++
  for (const x of ACTIVITIES) {
    const answers = x.any.map((c) => r[col[c]])
    if (answers.every((v) => v === '' || v == null)) continue // no se le preguntó
    act[x.id].n[a][s]++
    if (answers.some((v) => v === '1')) act[x.id].num[a][s] += w
  }
}
if (Object.keys(users).length !== 32) throw new Error(`Se esperaban 32 estados y hay ${Object.keys(users).length}`)

// Usuarios nacionales por grupo (para convertir sumas en tasas).
const national = zero()
for (const st of Object.values(users)) st.forEach((g, a) => g.forEach((v, s) => (national[a][s] += v)))
const rate = (id) => national.map((g, a) => g.map((v, s) => (v > 0 ? Math.round((act[id].num[a][s] / v) * 1000) / 1000 : 0)))
const round = (m) => m.map((g) => g.map((v) => Math.round(v)))

const totalUsers = national.flat().reduce((x, y) => x + y, 0)
const totalPeople = Object.values(people).flat(2).reduce((x, y) => x + y, 0)
const out = `// Generado por scripts/build-endutih.mjs con los microdatos de la ENDUTIH ${year} (INEGI).
// No editar a mano: vuelve a correr el script con los microdatos nuevos.
//
// Personas de 12 años o más. Cifras expandidas con FAC_PER (como las publica INEGI).
//   USERS[estado][grupo de edad][0 = hombres, 1 = mujeres]: usuarios de internet
//   PEOPLE[estado][grupo][sexo]: población (use o no internet)
//   RATES[actividad][grupo][sexo]: proporción de los usuarios del país que hizo esa actividad
//   SAMPLE[grupo][sexo]: personas entrevistadas (usuarios) en cada grupo, para saber qué tan firme es el dato

export const SOURCE = { name: 'ENDUTIH ${year}', publisher: 'INEGI', url: 'https://www.inegi.org.mx/programas/endutih/${year}/', users: ${Math.round(totalUsers)}, people: ${Math.round(totalPeople)}, interviews: ${rows} }
export const AGE_GROUPS = ${JSON.stringify(AGE_GROUPS.map((g) => g.label))}
export const ACTIVITIES = ${JSON.stringify(ACTIVITIES.map(({ id, label, any }) => ({ id, label, questions: any })))}
export const USERS = ${JSON.stringify(Object.fromEntries(Object.entries(users).sort().map(([k, v]) => [k, round(v)])))}
export const PEOPLE = ${JSON.stringify(Object.fromEntries(Object.entries(people).sort().map(([k, v]) => [k, round(v)])))}
export const RATES = ${JSON.stringify(Object.fromEntries(ACTIVITIES.map((x) => [x.id, rate(x.id)])))}
export const SAMPLE = ${JSON.stringify(sample)}
`
writeFileSync(new URL('../src/lib/demographicsData.js', import.meta.url), out)
console.log(`✓ ${rows} entrevistas de 12+ · usuarios de internet: ${(totalUsers / 1e6).toFixed(1)} M de ${(totalPeople / 1e6).toFixed(1)} M (${((totalUsers / totalPeople) * 100).toFixed(1)} %)`)
for (const g of AGE_GROUPS.map((g, a) => [g.label, a])) {
  const [label, a] = g
  const p = Object.values(people).reduce((x, st) => x + st[a][0] + st[a][1], 0)
  console.log(`  ${label}: ${((100 * (national[a][0] + national[a][1])) / p).toFixed(1)} % usa internet · muestra ${sample[a][0]} H / ${sample[a][1]} M`)
}
const men = national.reduce((x, g) => x + g[0], 0)
console.log(`  hombres ${((100 * men) / totalUsers).toFixed(1)} % de los usuarios`)
