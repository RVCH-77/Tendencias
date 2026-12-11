// Pruebas de la Fase 1: ciclo de vida, movimiento de tendencias y archivos de Excel.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lifecycle } from './lifecycle.js'
import { classifyMomentum } from './momentum.js'
import { buildXlsx, colName, crc32, fileSlug, sheetNames } from '../features/reports/xlsx.js'

const dates = (n) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10))
// Serie con ruido leve alrededor de 100 (determinista).
const flat = (n, base = 100) => Array.from({ length: n }, (_, i) => base + ((i * 7) % 5) - 2)

test('ciclo de vida: ola que sube, llega al pico y vuelve a la normalidad', () => {
  const xs = flat(60)
  // del día 40 al 47: 400, 900, 1200 (pico), 700, 400, 200, 120, 100
  ;[400, 900, 1200, 700, 400, 200, 120, 100].forEach((v, i) => (xs[40 + i] = v))
  const lc = lifecycle(dates(60), xs)
  assert.equal(lc.waves, 1)
  assert.equal(lc.peak.date, dates(60)[42])
  assert.equal(lc.growth.date, dates(60)[40])
  assert.equal(lc.appearance.date, dates(60)[40])
  assert.equal(lc.speed.days, 3) // del día 39 (normal) al 42 (pico)
  assert.ok(lc.speed.multiple > 10)
  assert.equal(lc.speed.accelerated, true)
  assert.equal(lc.ongoing, false)
  assert.equal(lc.stage, 'terminada')
  assert.ok(lc.duration >= 4 && lc.duration <= 6)
  assert.ok(lc.decline.days >= 2)
  assert.equal(lc.decline.halfLife, 2) // 1200 → 400 (debajo de la mitad ≈ 650) en 2 días
  assert.deepEqual(lc.rebounds, [])
})

test('ciclo de vida: repunte después de la ola principal y etapa actual', () => {
  const xs = flat(80)
  ;[900, 1500, 600, 150].forEach((v, i) => (xs[35 + i] = v))
  ;[500, 700].forEach((v, i) => (xs[78 + i] = v)) // repunte en los últimos días
  const lc = lifecycle(dates(80), xs)
  assert.equal(lc.rebounds.length, 1)
  assert.equal(lc.stage, 'repunte')
})

test('ciclo de vida: tema en su pico hoy y tema sin picos', () => {
  const xs = flat(50)
  xs[48] = 600
  xs[49] = 1500
  assert.equal(lifecycle(dates(50), xs).stage, 'pico')
  assert.equal(lifecycle(dates(50), xs).ongoing, true)
  const calm = lifecycle(dates(50), flat(50))
  assert.equal(calm.stage, 'estable')
  assert.equal(calm.peak, null)
  assert.equal(lifecycle([], []), null)
})

test('movimiento: clasifica nuevo, subiendo, estable, pico, perdiendo y en disminución', () => {
  const s = (prev, recent) => [...prev, ...recent]
  assert.equal(classifyMomentum(s([0, 0, 0, 0], [0, 2, 5, 6])).status, 'nuevo')
  assert.equal(classifyMomentum(s([1, 1, 1, 1], [2, 3, 4, 5])).status, 'subiendo')
  assert.equal(classifyMomentum(s([4, 4, 4, 4], [4, 4, 4, 4])).status, 'estable')
  assert.equal(classifyMomentum(s([2, 2, 2, 2], [2, 6, 8, 5])).status, 'pico')
  assert.equal(classifyMomentum(s([2, 2, 2, 2], [4, 9, 3, 1])).status, 'perdiendo')
  assert.equal(classifyMomentum(s([8, 8, 8, 8], [3, 2, 2, 1])).status, 'disminuyendo')
  const m = classifyMomentum(s([1, 1, 1, 1], [2, 3, 4, 5]))
  assert.equal(m.recent, 14)
  assert.equal(m.prev, 4)
  assert.equal(m.change, 2.5)
  // Sin historial del periodo anterior no puede ser "nuevo" ni "en disminución".
  const unknown = classifyMomentum(s([0, 0, 0, 0], [5, 5, 5, 5]), { prevKnown: false })
  assert.equal(unknown.status, 'estable')
  assert.equal(unknown.prev, null)
  assert.equal(unknown.change, null)
})

test('excel: columnas, nombres de hoja y ZIP válido', () => {
  assert.equal(colName(0), 'A')
  assert.equal(colName(25), 'Z')
  assert.equal(colName(26), 'AA')
  assert.equal(colName(701), 'ZZ')
  assert.deepEqual(sheetNames(['Resumen', 'resumen', 'a/b:c', '', 'x'.repeat(40)]), ['Resumen', 'resumen 2', 'a b c', 'Hoja 4', 'x'.repeat(31)])
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  assert.equal(fileSlug('Bad Bunny vs. Peso Pluma ñ'), 'bad-bunny-vs-peso-pluma-n')

  const bytes = buildXlsx([{ name: 'Datos', header: ['Tema', 'Valor'], rows: [['=1+1 <b>&', 12.5], [null, 3]] }])
  const view = new DataView(bytes.buffer)
  assert.equal(view.getUint32(0, true), 0x04034b50) // empieza con un archivo del ZIP
  const endAt = bytes.length - 22
  assert.equal(view.getUint32(endAt, true), 0x06054b50) // y termina con el directorio central
  assert.equal(view.getUint16(endAt + 10, true), 6) // 5 archivos fijos + 1 hoja
  // Recorre el ZIP y comprueba el CRC de cada archivo.
  const dec = new TextDecoder()
  const files = {}
  for (let p = 0; view.getUint32(p, true) === 0x04034b50; ) {
    const size = view.getUint32(p + 18, true)
    const nameLen = view.getUint16(p + 26, true)
    const name = dec.decode(bytes.subarray(p + 30, p + 30 + nameLen))
    const data = bytes.subarray(p + 30 + nameLen, p + 30 + nameLen + size)
    assert.equal(crc32(data), view.getUint32(p + 14, true), name)
    files[name] = dec.decode(data)
    p += 30 + nameLen + size
  }
  const sheet = files['xl/worksheets/sheet1.xml']
  assert.match(sheet, /<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Tema<\/t>/)
  assert.match(sheet, /=1\+1 &lt;b&gt;&amp;/) // texto escapado, nunca fórmula
  assert.match(sheet, /<c r="B2"><v>12.5<\/v><\/c>/)
  assert.doesNotMatch(sheet, /r="A3"/) // celda vacía se omite
  assert.match(files['xl/workbook.xml'], /<sheet name="Datos"/)
})

test('movimiento: un tema que apareció en la última hora no va "de bajada"', () => {
  const prev = new Array(24).fill(0)
  const recent = [...new Array(23).fill(0), 9]
  assert.equal(classifyMomentum([...prev, ...recent], { prevKnown: false }).status, 'estable')
  assert.equal(classifyMomentum([...prev, ...recent]).status, 'nuevo')
  // Subió a media jornada y ya se apagó: perdiendo relevancia.
  const faded = [...new Array(8).fill(0), 2, 6, 9, 9, 8, 6, 3, 1, ...new Array(8).fill(0)]
  assert.equal(classifyMomentum([...new Array(24).fill(1), ...faded]).status, 'perdiendo')
})

// ---------------------------------------------------------------- Fase 2
import { CATEGORIES, categoryOf, classifyTopic, GT_CATEGORIES, isCategory, isGtCategory } from './categories.js'
import { extractHashtags, hashtagLinks, toHashtag } from './hashtags.js'

test('categorías: reglas, partidos, fechas y correcciones', () => {
  const cat = (t, c) => classifyTopic(t, c).category
  assert.equal(cat('Monterrey - Pachuca'), 'deportes')
  assert.equal(cat('dodgers vs yankees'), 'deportes')
  assert.equal(cat('posiciones de ssc napoli contra a.s. roma'), 'deportes')
  assert.equal(cat('Bad Bunny'), 'musica')
  assert.equal(cat('Claudia Sheinbaum'), 'politica')
  assert.equal(cat('precio del dólar hoy'), 'economia')
  assert.equal(cat('Buen Fin 2026'), 'compras')
  assert.equal(cat('temblor hoy'), 'clima')
  assert.equal(cat('GTA 6'), 'videojuegos')
  assert.equal(cat('pan de muerto'), 'comida')
  assert.equal(cat('13 de noviembre'), 'sociedad')
  assert.equal(cat('Juan Pérez'), 'otros')
  // La nota que explica el tema ayuda cuando el nombre no dice nada.
  assert.equal(cat('Juan Pérez', 'Detienen a Juan Pérez tras balacera en Culiacán'), 'seguridad')
  assert.deepEqual(classifyTopic('Checo Pérez').matched.includes('checo perez'), true)
  // La corrección manual manda.
  const ov = { 'juan perez': 'deportes' }
  assert.deepEqual(categoryOf({ key: 'juan perez', title: 'Juan Pérez' }, ov), { category: 'deportes', score: null, matched: [], manual: true })
  assert.equal(categoryOf({ key: 'x', title: 'GTA 6' }, new Map([['x', 'no-existe']])).category, 'videojuegos')
  assert.ok(CATEGORIES.every((c) => isCategory(c.id)))
  assert.equal(isCategory('constructor'), false) // nada heredado de Object
  assert.ok(isGtCategory(0) && isGtCategory(20) && !isGtCategory(999))
  assert.equal(GT_CATEGORIES[0].value, 0)
})

test('hashtags: forma de hashtag, extracción y enlaces', () => {
  assert.equal(toHashtag('Día de Muertos 2026'), '#DiaDeMuertos2026')
  assert.equal(toHashtag('Peña Nieto'), '#PeñaNieto')
  assert.equal(toHashtag('¡¿?!'), '')
  const tags = extractHashtags([
    { text: 'Así se vivió el #DíaDeMuertos en CDMX #shorts #2026', source: 'youtube' },
    { text: 'Fotos del #diademuertos', source: 'news' },
    { text: 'correo@#no y C#', source: 'social' },
    { text: 'Ganó #BuenFin', source: 'youtube' },
  ])
  assert.equal(tags[0].tag, '#DíaDeMuertos')
  assert.equal(tags[0].count, 2)
  assert.deepEqual(tags[0].sources, ['youtube', 'news'])
  assert.ok(!tags.some((t) => t.tag === '#2026'))
  assert.ok(tags.some((t) => t.tag === '#shorts'))
  assert.equal(tags.length, 3)
  assert.match(hashtagLinks('#BadBunny')[0].url, /x\.com\/search\?q=%23BadBunny/)
  assert.match(hashtagLinks('#BadBunny')[2].url, /instagram\.com\/explore\/tags\/badbunny\//)
})

// ---------------------------------------------------------------- Fase 3: por ciudad
import { project, stateAt, stateBox } from '../utils/geo/mexicoGeo.js'

test('mapa: las ciudades caen en su estado y el recuadro encuadra al estado', () => {
  const CITIES = [
    ['CDMX', 19.4326, -99.1332, 'MX-DIF'], ['Guadalajara', 20.6597, -103.3496, 'MX-JAL'], ['Monterrey', 25.6866, -100.3161, 'MX-NLE'],
    ['Mérida', 20.9674, -89.5926, 'MX-YUC'], ['Tijuana', 32.5149, -117.0382, 'MX-BCN'], ['Cancún', 21.1619, -86.8515, 'MX-ROO'],
    ['Puebla', 19.0414, -98.2063, 'MX-PUE'], ['Tlaxcala', 19.3139, -98.2404, 'MX-TLA'], ['Cuernavaca', 18.9242, -99.2216, 'MX-MOR'],
    ['Toluca', 19.2826, -99.6557, 'MX-MEX'], ['Hermosillo', 29.0729, -110.9559, 'MX-SON'], ['La Paz', 24.1426, -110.3128, 'MX-BCS'],
    ['Tapachula', 14.9056, -92.2633, 'MX-CHP'], ['Ciudad Juárez', 31.6904, -106.4245, 'MX-CHH'], ['Aguascalientes', 21.8853, -102.2916, 'MX-AGU'],
    ['Querétaro', 20.5888, -100.3899, 'MX-QUE'], ['León', 21.125, -101.686, 'MX-GUA'], ['Colima', 19.2433, -103.725, 'MX-COL'],
  ]
  for (const [name, lat, lng, code] of CITIES) assert.equal(stateAt(lat, lng), code, name)
  assert.equal(stateAt(25, -95), null) // Golfo de México
  const [x, y] = project(20.6597, -103.3496)
  const box = stateBox('MX-JAL')
  assert.ok(x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h)
  assert.ok(stateBox('MX-DIF').w >= 60) // los estados chicos no se acercan de más
  assert.equal(stateBox('MX-XXX'), null)
})

// ---------------------------------------------------------------- Fase 4: perfil estimado (ENDUTIH)
import { AGE_GROUPS, BASELINE, CATEGORY_ACTIVITY, estimateProfile } from './demographics.js'
import { ACTIVITIES, RATES, SOURCE, USERS } from './demographicsData.js'
import { STATES } from '../utils/geo/states.js'

test('perfil estimado: datos de la ENDUTIH completos y coherentes', () => {
  assert.deepEqual(Object.keys(USERS).sort(), STATES.map((s) => s.code).sort())
  assert.ok(SOURCE.users > 80e6 && SOURCE.users < SOURCE.people)
  for (const st of Object.values(USERS)) assert.equal(st.length, AGE_GROUPS.length)
  for (const id of Object.values(CATEGORY_ACTIVITY)) assert.ok(ACTIVITIES.some((a) => a.id === id), id)
  for (const r of Object.values(RATES)) for (const g of r) for (const v of g) assert.ok(v >= 0 && v <= 1)
  const sum = BASELINE.flat().reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 1) < 1e-9)
})

test('perfil estimado: categoría y estados cambian el perfil', () => {
  const base = estimateProfile()
  assert.equal(base.geo, 'pais')
  assert.equal(base.activity, null)
  assert.deepEqual(base.top, []) // sin diferencias no hay "afinidad"
  assert.ok(Math.abs(base.bySex[0] + base.bySex[1] - 1) < 1e-9)
  // Videojuegos: más jóvenes y más hombres que el promedio (jugó en línea, ENDUTIH).
  const games = estimateProfile({ category: 'videojuegos' })
  assert.ok(games.byAge[0] > base.byAge[0] && games.byAge[6] < base.byAge[6])
  assert.ok(games.bySex[0] > base.bySex[0])
  assert.equal(games.top[0].age, '12-17')
  // Solo un estado: el perfil es el de sus usuarios.
  const one = estimateProfile({ weights: { 'MX-CHP': 1 } })
  assert.equal(one.geo, 'estados')
  assert.equal(one.states, 1)
  assert.notDeepEqual(one.byAge, base.byAge)
  // Pesos en cero = todo el país.
  assert.equal(estimateProfile({ weights: { 'MX-CHP': 0 } }).geo, 'pais')
})

// ---------------------------------------------------------------- Fase 5: submapa municipal
import { readFileSync } from 'node:fs'
import { citiesByMunicipality } from '../utils/geo/munGeo.js'

test('submapa municipal: 32 archivos generados y las ciudades caen en su municipio', () => {
  for (const s of STATES) {
    const data = JSON.parse(readFileSync(`public/geo/mx-mun/${s.code}.json`, 'utf8'))
    assert.equal(data.code, s.code)
    assert.ok(data.viewBox)
    assert.ok(data.municipios.length >= 5, `${s.code} debe tener municipios`)
  }
  const jal = JSON.parse(readFileSync('public/geo/mx-mun/MX-JAL.json', 'utf8'))
  const map = citiesByMunicipality(jal.municipios, [
    { name: 'Guadalajara', lat: 20.6597, lng: -103.3496, values: [100] },
    { name: 'Zapopan', lat: 20.7214, lng: -103.3918, values: [82] },
    { name: 'Juanacatlán', lat: 20.6, lng: -103.3, approx: true, values: [64] },
  ])
  const names = [...map.keys()].map((id) => jal.municipios.find((m) => m.id === id)?.name)
  assert.ok(names.includes('Guadalajara'), `esperaba Guadalajara en ${names.join(', ')}`)
  assert.ok(names.includes('Zapopan'), `esperaba Zapopan en ${names.join(', ')}`)
  assert.ok(names.includes('Juanacatlán'), `esperaba Juanacatlán por nombre en ${names.join(', ')}`)
})
