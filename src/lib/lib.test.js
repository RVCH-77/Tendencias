// Pruebas de la lógica pura: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as S from './stats.js'
import { aggregate, bucketByStarts, dateRange, periodStart } from '../utils/dates.js'
import { parseGoogleTrends } from '../features/reports/csv.js'
import { buildProbes, summarize } from './suggest.js'
import { MEXICO } from '../utils/geo/regions.js'
import { splitHeadline } from './sources/googleNews.js'
import { findOverlaps, mentions } from './crossref.js'
import { parseTraffic } from './sources/googleTrends.js'
import { rankShopping, rankStoreProducts, storeQuestions } from './shopping.js'
import { SOURCES } from './sources/index.js'
import { NETWORKS, rankViral } from './sources/socialNews.js'
import { buildSummary } from './summary.js'
import { config } from '../../server/config/index.js'
import { isConfigured as isMetaConfigured, metaLibraryUrl, searchAds as searchMetaAds } from '../../server/services/metaService.js'
import { matchesSearch, normalizeText, suggestUsername } from '../utils/names.js'
import { STATE_BY_CODE, STATES } from '../utils/geo/states.js'
import { searchesLabel, titleCase } from '../utils/format.js'
import { PATHS } from '../utils/geo/mexicoMap.js'
import { compareStates, compareTwo, searchTopics, topicKey, uniqueTopics } from './stateTrends.js'

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`)

test('medidas básicas', () => {
  const xs = [2, 4, 4, 4, 5, 5, 7, 9, null]
  assert.equal(S.mean(xs), 5)
  assert.equal(S.median(xs), 4.5)
  close(S.stdDev(xs), Math.sqrt(32 / 7))
  assert.equal(S.mad([1, 1, 2, 2, 4, 6, 9]), 1)
})

test('promedio móvil y normalización', () => {
  assert.deepEqual(S.movingAverage([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5])
  assert.deepEqual(S.normalize100([5, 10, null, 0]), [50, 100, null, 0])
})

test('detecta un pico y su línea base', () => {
  const xs = [...Array(40).fill(100), 1000, 600, 300, 150, 100, 100]
  const spikes = S.detectSpikes(xs, { window: 28, threshold: 3 })
  assert.equal(spikes.length, 1)
  const [s] = spikes
  assert.equal(s.peak, 40)
  assert.equal(s.baseline, 100)
  assert.equal(s.ratio, 10)
  // mitad entre 1000 y 100 = 550 → el día 42 (300) ya está por debajo
  assert.equal(S.halfLife(xs, s.peak, s.baseline), 2)
})

test('minRatio descarta saltos raros pero pequeños', () => {
  const xs = [...Array(30).fill(10000), 10500] // +5%: z alto por el piso de ruido, pero irrelevante
  assert.equal(S.detectSpikes(xs, { window: 28, threshold: 3 }).length, 1)
  assert.equal(S.detectSpikes(xs, { window: 28, threshold: 3, minRatio: 1.5 }).length, 0)
})

test('el piso de ruido evita z enormes en series planas', () => {
  const xs = [...Array(30).fill(4), 6]
  const z = S.rollingZ(xs, { window: 28 }).at(-1).z
  assert.ok(z < 3, `z=${z}`)
})

test('correlación y desfase', () => {
  const a = [0, 1, 0, 0, 5, 0, 0, 1, 0, 0, 3, 0]
  const b = [0, 0, 1, 0, 0, 5, 0, 0, 1, 0, 0, 3] // b = a desplazada 1 periodo
  close(S.pearson(a, a), 1)
  const best = S.crossCorrelation(a, b, 3).reduce((m, x) => (x.r > m.r ? x : m))
  assert.equal(best.lag, 1)
  assert.equal(S.recentChange([1, 1, 2, 2], 2), 1)
})

test('agrupa por semana y descarta semanas incompletas', () => {
  const dates = dateRange('2026-09-02', '2026-09-20') // mié → dom
  const { dates: weeks, seriesValues } = aggregate(dates, [dates.map(() => 1)], 'semana')
  assert.deepEqual(weeks, ['2026-09-07', '2026-09-14'])
  assert.deepEqual(seriesValues[0], [7, 7])
  assert.equal(periodStart('2026-09-20', 'mes'), '2026-09-01')
  // si a una serie le falta un día, esa semana queda sin dato (no como caída)
  const gap = dates.map((d) => (d === '2026-09-20' ? null : 1))
  assert.deepEqual(aggregate(dates, [gap], 'semana').seriesValues[0], [7, null])
})

test('suma una serie diaria en los periodos de otra fuente', () => {
  const dates = dateRange('2026-01-04', '2026-01-24')
  const out = bucketByStarts(dates, dates.map(() => 2), ['2026-01-04', '2026-01-11', '2026-01-18'])
  assert.deepEqual(out, [14, 14, 14])
})

test('lee CSV de Google Trends (tiempo y relacionadas)', () => {
  const timeline = parseGoogleTrends('Categoría: Todas las categorías\n\nSemana,gta 6: (México)\n2025-05-04,100\n2025-05-11,<1\n')
  assert.equal(timeline.kind, 'timeline')
  assert.equal(timeline.granularity, 'semana')
  assert.equal(timeline.series[0].label, 'gta 6')
  assert.equal(timeline.series[0].region, 'México')
  assert.deepEqual(timeline.series[0].values, [100, 0.5])

  const related = parseGoogleTrends('Category: All categories\n\nTOP\ngta 6 trailer,100\n\nRISING\ngta 6 map,"+1,250%"\n')
  assert.equal(related.kind, 'related')
  assert.deepEqual(related.sections.map((s) => s.title), ['TOP', 'RISING'])
  assert.equal(related.sections[1].rows[0].value, '+1,250%')
})

test('autocompletado: sondas y resumen', () => {
  const probes = buildProbes('gta 6', MEXICO)
  assert.equal(probes.length, 1 + 8 + 1 + 26)
  const { ranking, words } = summarize('gta 6', [
    { group: 'Tema', suggestions: ['gta 6 precio', 'gta 6 fecha'] },
    { group: 'A–Z', suggestions: ['gta 6 precio méxico'] },
  ])
  assert.equal(ranking[0].text, 'gta 6 precio')
  assert.deepEqual(words.slice(0, 1), [{ word: 'precio', count: 2 }])
})

test('coincidencias entre fuentes', () => {
  const overlaps = findOverlaps({
    google: ['chelsea vs brentford', 'bad bunny'],
    reddit: ['Chelsea gana otra vez', 'Memes del día'],
    news: ['Brentford sorprende al Chelsea'],
  })
  assert.equal(overlaps[0].word, 'chelsea')
  assert.equal(overlaps[0].sources.length, 3)
  // frases de dos palabras en lugar de palabras sueltas
  const pair = findOverlaps({ news: ["Cregger's Resident Evil earns praise"], wikipedia: ['Resident Evil (película de 2026)'] })
  assert.deepEqual(pair.map((o) => o.word), ['resident evil'])
  // los nombres "exactos" solo coinciden completos
  const names = findOverlaps({ apple: [{ exact: 'Peso Pluma' }], news: ['Sube el peso frente al dólar', 'Peso Pluma anuncia gira'] })
  assert.deepEqual(names.map((o) => o.word), ['peso pluma'])
  assert.ok(mentions('GTA 6', 'Nuevo tráiler de GTA 6 hoy'))
  assert.ok(mentions('gta 6', 'gta6 filtración'))
  assert.ok(!mentions('Bad Bunny', 'Bunny rabbit facts'))
})

test('tráfico aproximado de Google Trends', () => {
  assert.equal(parseTraffic('2000+'), 2000)
  assert.equal(parseTraffic('20K+'), 20000)
  assert.equal(parseTraffic('1,000+'), 1000)
  assert.equal(parseTraffic('2M+'), 2000000)
})

test('titulares de Google Noticias', () => {
  assert.deepEqual(splitHeadline('Sale el tráiler 3 de GTA 6 - Milenio', 'Milenio'), { headline: 'Sale el tráiler 3 de GTA 6', outlet: 'Milenio' })
  assert.deepEqual(splitHeadline('Precio del dólar hoy - El Financiero'), { headline: 'Precio del dólar hoy', outlet: 'El Financiero' })
})

test('compras: agrupa productos y descarta lo que no es compra', () => {
  const ranked = rankShopping([
    { probe: { query: 'cuanto cuesta el ', intent: 'Precio' }, suggestions: ['cuanto cuesta el iphone 18 pro max en mexico', 'cuanto cuesta el dolar', 'cuanto cuesta el iphone 18'] },
    { probe: { query: 'donde comprar ', intent: 'Dónde comprar' }, suggestions: ['donde comprar el album del mundial 2026', 'donde comprar zapatos baratos en león guanajuato'] },
  ])
  assert.deepEqual(ranked.map((r) => r.label), ['iphone 18', 'album del mundial', 'zapatos baratos'])
  assert.equal(ranked[0].count, 2)
  const stores = rankShopping([{ probe: { query: 'comprar en linea ', intent: 'Tienda' }, suggestions: ['comprar en linea walmart', 'comprar en linea coppel'] }], { byFullPhrase: true })
  assert.deepEqual(stores.map((s) => s.label), ['walmart', 'coppel'])
})

test('compras por tienda: categorías y dudas', () => {
  const store = { id: 'shein', label: 'Shein', query: 'shein' }
  const ranked = rankStoreProducts(
    [
      { suggestions: ['shein vestidos', 'shein vendedores', 'shein vestidos elegantes', 'shein vestidos de fiesta'] },
      { suggestions: ['shein blusas', 'shein celaya', 'shein trabajo desde casa', 'shein blusas mujer'] },
    ],
    store,
  )
  assert.deepEqual(ranked.map((r) => r.label), ['vestidos', 'blusas'])
  assert.deepEqual(storeQuestions(['comprar en shein es seguro', 'comprar en shein sin impuestos', 'otra cosa'], store), ['es seguro', 'sin impuestos'])
})

test('lo viral en redes: primero lo que nombra la red', () => {
  const tiktok = NETWORKS.find((n) => n.id === 'tiktok')
  const ranked = rankViral(
    [
      { title: 'Sube el precio del dólar', outlet: 'El Universal' },
      { title: 'Se vuelve viral un perrito bombero', outlet: 'Milenio' },
      { title: 'El trend de TikTok que todos bailan', outlet: 'Infobae' },
    ],
    tiktok,
  )
  assert.deepEqual(ranked.map((r) => r.title), ['El trend de TikTok que todos bailan', 'Se vuelve viral un perrito bombero'])
})

test('resumen: elige temas con más fuentes y señal de crecimiento', () => {
  const summary = buildSummary({
    lists: {
      google: ['pensión bienestar', 'sassuolo vs'],
      news: ['Pensión Bienestar: fecha de pago de octubre', 'Sheinbaum presenta plan'],
      wikipedia: ['Claudia Sheinbaum', 'ChatGPT'],
      social: ['Sheinbaum responde en redes'],
    },
    google: [{ title: 'pensión bienestar', traffic: 20000 }, { title: 'sassuolo vs', traffic: 200 }],
    wiki: [{ title: 'Claudia Sheinbaum', change: 0.8 }, { title: 'ChatGPT', change: 0.01 }],
    extra: ['sheinbaum'],
  })
  assert.equal(summary[0].topic, 'pensión bienestar')
  assert.deepEqual(summary[0].sources, ['google', 'news'])
  assert.ok(summary.some((s) => s.topic === 'Claudia Sheinbaum' && s.status === 'subiendo'))
  // "sheinbaum" es parte de "Claudia Sheinbaum": no se repite
  assert.equal(summary.filter((s) => /sheinbaum/i.test(s.topic)).length, 1)
})

test('fuentes meta y dataforseo: catálogo, buildSummary y servicio Meta', async () => {
  assert.equal(SOURCES.meta.short, 'Meta')
  assert.ok(SOURCES.meta.icon)
  assert.equal(SOURCES.dataforseo.short, 'DataForSEO')
  assert.ok(SOURCES.dataforseo.icon)

  const summary = buildSummary({
    lists: {
      google: ['buen fin', 'buen fin 2026'],
      meta: ['Ofertas del Buen Fin en Instagram'],
      social: ['Trend de TikTok sobre el Buen Fin'],
      news: [],
    },
    google: [
      { title: 'buen fin', traffic: 50000, statesCount: 18 },
      { title: 'buen fin 2026', traffic: 12000, statesCount: 24 },
    ],
  })
  assert.equal(summary[0].topic, 'buen fin 2026')
  assert.equal(summary[0].traffic, 50000)
  assert.equal(summary[0].statesCount, 24)
  assert.deepEqual(summary[0].sources, ['google', 'meta', 'social'])

  assert.equal(
    metaLibraryUrl('buen fin', 'mx'),
    'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=MX&q=buen%20fin',
  )

  const prevToken = config.meta.accessToken
  config.meta.accessToken = ''
  try {
    assert.equal(isMetaConfigured(), false)
    const res = await searchMetaAds({ query: 'buen fin', country: 'mx' })
    assert.equal(res.configured, false)
    assert.equal(res.country, 'MX')
    assert.deepEqual(res.items, [])
    assert.match(res.libraryUrl, /country=MX&q=buen%20fin/)
  } finally {
    config.meta.accessToken = prevToken
  }
})

test('estados: catálogo de las 32 entidades', () => {
  assert.equal(STATES.length, 32)
  assert.equal(new Set(STATES.map((s) => s.code)).size, 32, 'sin códigos repetidos')
  assert.ok(STATES.every((s) => /^MX-[A-Z]{3}$/.test(s.code)))
  assert.equal(STATE_BY_CODE['MX-DIF'].name, 'Ciudad de México', 'Google usa MX-DIF para la CDMX')
})

test('estados: el mismo tema escrito distinto cuenta como uno', () => {
  assert.equal(topicKey('Monterrey - Pachuca'), topicKey('pachuca vs. monterrey'))
  assert.equal(topicKey('Querétaro'), topicKey('queretaro'))
  assert.notEqual(topicKey('dallas cowboys'), topicKey('packers - cowboys'))
})

test('estados: comparar entidades', () => {
  const t = (title, traffic = 100) => ({ title, traffic })
  const byState = {
    'MX-JAL': { items: [t('pumas - atlas', 500), t('monterrey - pachuca', 200)] },
    'MX-NLE': { items: [t('pachuca vs monterrey', 1000), t('vix', 300)] },
    'MX-YUC': { items: [t('Monterrey - Pachuca', 100)] },
    'MX-CAM': { error: 'falló', items: [] },
  }
  const topics = compareStates(byState)
  assert.equal(topics[0].states.length, 3, 'el partido es tendencia en 3 estados')
  assert.equal(topics[0].title, 'pachuca vs monterrey', 'se muestra el nombre con más tráfico')
  assert.deepEqual(topics[0].states.map((s) => s.code), ['MX-NLE', 'MX-YUC', 'MX-JAL'], 'primero donde va más arriba; a igual lugar, más tráfico')
  assert.deepEqual(topics.find((x) => x.key === 'vix').states.map((s) => s.code), ['MX-NLE'])

  const two = compareTwo(byState['MX-JAL'].items, byState['MX-NLE'].items)
  assert.deepEqual(two.onlyA.map((i) => i.title), ['pumas - atlas'])
  assert.deepEqual(two.both.map((i) => i.title), ['monterrey - pachuca'])
  assert.deepEqual(two.onlyB.map((i) => i.title), ['vix'])
  assert.deepEqual(searchTopics(topics, 'Pachúca').map((x) => x.states.length), [3])
})

test('estados: un tema repetido dentro del mismo estado se muestra una vez', () => {
  const items = [{ title: 'real madrid - sevilla' }, { title: 'vix' }, { title: 'Real Madrid vs Sevilla' }]
  assert.deepEqual(uniqueTopics(items).map((i) => i.title), ['real madrid - sevilla', 'vix'])
  const two = compareTwo(items, [{ title: 'real madrid vs sevilla' }])
  assert.deepEqual(two.both.map((i) => i.title), ['real madrid - sevilla'], 'en ambos aparece una sola vez')
})

test('formato: temas legibles y búsquedas en palabras', () => {
  assert.equal(titleCase('monterrey - pachuca'), 'Monterrey - Pachuca')
  assert.equal(titleCase('posiciones de club león contra club américa'), 'Posiciones de Club León contra Club América')
  assert.equal(titleCase('de la torre'), 'De la Torre', 'la primera palabra siempre con mayúscula')
  assert.equal(titleCase('a que hora es el victoria secret fashion show 2026'), 'A que hora es el victoria secret fashion show 2026', 'preguntas: solo la primera')
  assert.equal(searchesLabel(200), '200+')
  assert.equal(searchesLabel(5000), '5 mil+')
  assert.equal(searchesLabel(1e6), '1 millón+')
  assert.equal(searchesLabel(2e6), '2 millones+')
})

test('estados: el mapa tiene el contorno de los 32 estados', () => {
  assert.deepEqual(Object.keys(PATHS).sort(), STATES.map((s) => s.code).sort())
  assert.ok(Object.values(PATHS).every((d) => /^M[\d.]+ [\d.]+L/.test(d)))
})

test('nombres: usuario sugerido a partir de nombres y apellidos', () => {
  assert.equal(suggestUsername('María José', 'López Hernández'), 'maria.lopez')
  assert.equal(suggestUsername('Juan Carlos', 'de la Cruz'), 'juan.cruz', 'sin partículas')
  assert.equal(suggestUsername('Begoña', 'Muñoz'), 'begona.munoz', 'ñ → n')
  assert.equal(suggestUsername('Ana', ''), 'ana', 'sin apellidos')
  assert.equal(suggestUsername('Al', ''), '', 'menos de 3 caracteres: no sugiere')
  assert.equal(suggestUsername('María', 'López', new Set(['maria.lopez', 'maria.lopez2'])), 'maria.lopez3', 'si existe, agrega número')
})

test('nombres: la búsqueda ignora acentos, mayúsculas y orden de las palabras', () => {
  const text = normalizeText('María José López Hernández mjlopez maria@empresa.mx')
  assert.ok(matchesSearch(text, 'jose'))
  assert.ok(matchesSearch(text, 'LOPEZ maría'))
  assert.ok(matchesSearch(text, 'maria@empresa'))
  assert.ok(!matchesSearch(text, 'pedro'))
})
