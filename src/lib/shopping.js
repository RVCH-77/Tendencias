// "Lo que México busca comprar": se pregunta al autocompletado de Google México por frases
// con intención de compra ("cuánto cuesta el…", "dónde comprar…") y se agrupan los productos
// que aparecen. No da volúmenes: el puntaje refleja qué tan arriba sale cada sugerencia.
import { MEXICO } from '../utils/geo/regions.js'
import { normalize, suggest } from './suggest.js'

export const PRODUCT_PROBES = [
  { query: 'comprar ', intent: 'Comprar' },
  { query: 'donde comprar ', intent: 'Dónde comprar' },
  { query: 'cuanto cuesta el ', intent: 'Precio' },
  { query: 'cuanto cuesta la ', intent: 'Precio' },
  { query: 'cuanto cuesta un ', intent: 'Precio' },
  { query: 'cuanto cuestan los ', intent: 'Precio' },
  { query: 'precio del ', intent: 'Precio' },
  { query: 'precio de la ', intent: 'Precio' },
  { query: 'ofertas de ', intent: 'Ofertas' },
  { query: 'cual es el mejor ', intent: 'Comparar' },
]
export const STORE_PROBES = [
  { query: 'comprar en linea ', intent: 'Tienda' },
  { query: 'tienda en linea ', intent: 'Tienda' },
]

// Las mismas sondas en el idioma de cada país (México usa las de arriba).
const probes = (list) => list.map(([query, intent]) => ({ query, intent }))
const PROBES_BY_LANG = {
  es: { products: PRODUCT_PROBES, stores: STORE_PROBES },
  en: {
    products: probes([['buy ', 'Comprar'], ['where to buy ', 'Dónde comprar'], ['how much is the ', 'Precio'], ['how much does a ', 'Precio'], ['price of ', 'Precio'], ['best price ', 'Precio'], ['deals on ', 'Ofertas'], ['best ', 'Comparar']]),
    stores: probes([['online store ', 'Tienda'], ['shop online ', 'Tienda']]),
  },
  pt: {
    products: probes([['comprar ', 'Comprar'], ['onde comprar ', 'Dónde comprar'], ['quanto custa o ', 'Precio'], ['quanto custa a ', 'Precio'], ['preço do ', 'Precio'], ['preço da ', 'Precio'], ['ofertas de ', 'Ofertas'], ['qual o melhor ', 'Comparar']]),
    stores: probes([['comprar online ', 'Tienda'], ['loja online ', 'Tienda']]),
  },
  fr: {
    products: probes([['acheter ', 'Comprar'], ['où acheter ', 'Dónde comprar'], ['combien coûte le ', 'Precio'], ['combien coûte la ', 'Precio'], ['prix du ', 'Precio'], ['prix de la ', 'Precio'], ['promotion ', 'Ofertas'], ['quel est le meilleur ', 'Comparar']]),
    stores: probes([['boutique en ligne ', 'Tienda'], ['acheter en ligne ', 'Tienda']]),
  },
  de: {
    products: probes([['kaufen ', 'Comprar'], ['wo kaufen ', 'Dónde comprar'], ['wie viel kostet ein ', 'Precio'], ['wie viel kostet die ', 'Precio'], ['preis von ', 'Precio'], ['angebote ', 'Ofertas'], ['was ist der beste ', 'Comparar']]),
    stores: probes([['online shop ', 'Tienda'], ['online kaufen ', 'Tienda']]),
  },
  it: {
    products: probes([['comprare ', 'Comprar'], ['dove comprare ', 'Dónde comprar'], ['quanto costa il ', 'Precio'], ['quanto costa la ', 'Precio'], ['prezzo del ', 'Precio'], ['offerte ', 'Ofertas'], ['qual è il migliore ', 'Comparar']]),
    stores: probes([['negozio online ', 'Tienda'], ['comprare online ', 'Tienda']]),
  },
}

// Palabras que no ayudan a identificar el producto.
const FILLER = new Set(
  ('de del la el los las para un una unos unas y con sin mi tu nuevo nueva nuevos nuevas hoy precio precios mexico original originales barato baratos ' +
      'the a an of for and or with my your new today price prices cheap best original ' +
      'o os as um uma do da dos das com sem preço melhor le les des du de la un une pour avec prix ' +
      'der die das ein eine für und mit preis il lo gli i per prezzo').split(' '),
)
// Búsquedas de precio que no son compras (tipo de cambio, trámites, empleo…).
const NOT_SHOPPING = new Set(
  'dolar euro pasaporte trabajo empleo visa licencia tramite facturacion predial gasolina afore himno jugador permiso plata onza dollar passport job jobs license gas exchange rate stock stocks bitcoin gold silver'.split(' '),
)

// "el iPhone 18 Pro Max en México 2026" → "iphone 18 pro max"
function clean(rest) {
  return rest
    .replace(/\s+(en|in|em|near|dans|bei|nel)\s+.*$/, '') // "… en león gto", "… en méxico", "… in usa"
    .replace(/^(el|la|los|las|un|una|unos|unas|the|an|o|os|um|uma|le|les|une|der|die|das|il|lo)\s+/, '')
    .split(/\s+/)
    .filter((w) => w && !/^(19|20)\d\d$/.test(w) && w !== 'hoy')
    .join(' ')
}

/**
 * results: [{ probe: { query, intent }, suggestions: [texto, …] }]
 * Devuelve los grupos ordenados por puntaje: [{ label, score, count, intents }]
 */
export function rankShopping(results, { byFullPhrase = false } = {}) {
  const groups = new Map()
  for (const { probe, suggestions } of results) {
    const prefix = normalize(probe.query)
    suggestions.forEach((s, pos) => {
      const text = normalize(s)
      if (!text.startsWith(prefix)) return
      const phrase = clean(text.slice(prefix.length).trim())
      const shown = clean(s.normalize('NFC').toLowerCase().slice(prefix.length).trim()) // con acentos
      const words = phrase.split(' ').filter((w) => w && !FILLER.has(w))
      if (!words.length || words.some((w) => NOT_SHOPPING.has(w))) return
      // Agrupa variantes: "iphone 18 pro max" e "iphone 18" cuentan como "iphone 18".
      const key = byFullPhrase ? words.join(' ') : words.slice(0, 2).join(' ')
      const g = groups.get(key) ?? { key, label: shown, score: 0, count: 0, intents: new Set() }
      if (shown.length < g.label.length) g.label = shown
      g.score += 10 - pos
      g.count += 1
      g.intents.add(probe.intent)
      groups.set(key, g)
    })
  }
  return [...groups.values()].sort((a, b) => b.score - a.score).map((g) => ({ ...g, intents: [...g.intents] }))
}

// Tiendas en línea con su propio top: "shein b…", "temu v…" sugieren categorías de producto.
export const STORES = [
  { id: 'mercadolibre', label: 'Mercado Libre', query: 'mercado libre' },
  { id: 'amazon', label: 'Amazon', query: 'amazon' },
  { id: 'shein', label: 'Shein', query: 'shein' },
  { id: 'temu', label: 'Temu', query: 'temu' },
  { id: 'tiktokshop', label: 'TikTok Shop', query: 'tiktok shop' },
]

// Lo que no es un producto: empleo, atención a clientes, la propia app, pagos, países,
// ciudades (Google ajusta las sugerencias a la ciudad desde la que se consulta)…
const NOT_PRODUCT = new Set(
  ('trabajo vacantes empleo telefono cuenta cupones cupon codigo code coupon tarjeta app mexico mx com colombia brasil ' +
    'venezuela bolivia espana usa canada japon chile peru argentina linea online compras compra comprar tienda tiendas ' +
    'vendedor vendedores vender ventas seller center business buyer creator finder confiable seguro como cerca atencion ' +
    'cliente clientes servicio prime video music catalogo envio envios rastreo devoluciones entrega balance impuestos ' +
    'meses intereses aplazo vs validacion vine telcel gratis regalos regalo cdmx gto leon celaya irapuato guanajuato ' +
    'salamanca silao queretaro monterrey guadalajara puebla tijuana merida sucursal sucursales ubicacion horario ' +
    'factura facturacion login iniciar sesion registro pedido pedidos pago pagos devolucion reembolso que es ' +
    // otras tiendas ("shein y temu") y promociones que no son un producto
    'temu shein amazon mercado libre aliexpress tiktok walmart liverpool coppel sears disney ofertas oferta descuento ' +
    'descuentos promociones rebajas ' +
    // eventos de la tienda (no son productos)
    'experience hot sale buen fin black friday cyber monday day ' +
    // servicios y dudas sobre la plataforma
    'hub kdp jobs job web warehouse aws locker afiliados afiliado affiliate influencer influencers local logo registrarse ' +
    'descargar funciona ganar dinero hace entregas live lives vivo seller inc now quejas queja creadores acepta desktop imagen').split(' '),
)
// Frases que empiezan como lugar o como comparación ("san luis de la paz", "y disney").
const NOT_PRODUCT_START = /^(y|o|vs|para|san|santa|santo|ciudad|colonia|col|plaza|cerca|en|de)\s/

/**
 * Top de categorías de producto de una tienda.
 * results: [{ probe: { query }, suggestions }] de las sondas "tienda a", "tienda b"…
 * Agrupa por la primera palabra del producto ("vestidos elegantes" y "vestidos de fiesta"
 * cuentan como "vestidos") y descarta lo que no es producto.
 */
export function rankStoreProducts(results, store) {
  const prefix = normalize(store.query)
  const groups = new Map()
  for (const { suggestions } of results) {
    suggestions.forEach((s, pos) => {
      const text = normalize(s)
      if (!text.startsWith(`${prefix} `)) return
      const phrase = clean(text.slice(prefix.length).trim())
      const shown = clean(s.normalize('NFC').toLowerCase().slice(prefix.length).trim()) // con acentos
      const words = phrase.split(' ').filter((w) => w && !FILLER.has(w))
      if (!words.length || NOT_PRODUCT_START.test(phrase) || words.some((w) => NOT_PRODUCT.has(w))) return
      if (/^\d/.test(words[0]) || words[0].length < 3) return
      const key = words[0]
      const g = groups.get(key) ?? { key, label: shown, score: 0, count: 0 }
      if (shown.length < g.label.length) g.label = shown
      g.score += 10 - pos
      g.count += 1
      groups.set(key, g)
    })
  }
  return [...groups.values()].sort((a, b) => b.score - a.score)
}

// Lo que la gente pregunta sobre comprar en la tienda: "comprar en temu es seguro" → "es seguro".
export function storeQuestions(suggestions, store) {
  const prefix = normalize(`comprar en ${store.query}`)
  return [
    ...new Set(
      suggestions
        .filter((s) => normalize(s).startsWith(`${prefix} `))
        .map((s) => s.normalize('NFC').toLowerCase().slice(prefix.length).trim()), // con acentos
    ),
  ].slice(0, 6)
}

// Las sondas van de PARALLEL en PARALLEL (con una pausa corta en cada una, para no saturar a
// Google); los resultados quedan en el mismo orden que las sondas.
const PARALLEL = 3
async function runProbes(probes, signal, region = MEXICO) {
  const results = new Array(probes.length)
  let next = 0
  const worker = async () => {
    while (next < probes.length) {
      const i = next++
      signal?.throwIfAborted()
      results[i] = { probe: probes[i], suggestions: await suggest(probes[i].query, region, signal) }
      await new Promise((r) => setTimeout(r, 120))
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, probes.length) }, worker))
  return results
}

// Top de una tienda: 26 sondas ("shein a"… "shein z") y una de dudas ("comprar en shein").
export async function fetchStoreTrends(store, signal, region = MEXICO) {
  const letters = 'abcdefghijklmnopqrstuvwxyz'.split('').map((l) => ({ query: `${store.query} ${l}` }))
  const results = await runProbes(letters, signal, region)
  // Las preguntas "comprar en X…" solo se sondean en español.
  const spanish = (region.shopLang ?? 'es') === 'es'
  const [questions] = spanish ? await runProbes([{ query: `comprar en ${store.query} ` }], signal, region) : [{ suggestions: [] }]
  return { store: store.id, products: rankStoreProducts(results, store), questions: storeQuestions(questions.suggestions, store), updated: new Date() }
}

// Tiendas que operan en el país (Mercado Libre solo en Latinoamérica).
export const storesFor = (region) => (!region || region.id === 'MX' || region.isLatam || region.id === 'BR' ? STORES : STORES.filter((s) => s.id !== 'mercadolibre'))

export async function fetchShopping(signal, region = MEXICO) {
  const set = PROBES_BY_LANG[region.shopLang ?? 'es'] ?? PROBES_BY_LANG.en
  const products = rankShopping(await runProbes(set.products, signal, region))
  const stores = rankShopping(await runProbes(set.stores, signal, region), { byFullPhrase: true })
  return { products, stores, updated: new Date() }
}
