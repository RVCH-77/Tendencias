// Pruebas del servidor que no necesitan base de datos: utilidades, enrutador, middlewares y
// manejo de errores. Se corren con `npm test`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { app } from '../app.js'
import { config } from '../config/index.js'
import { appLink } from '../services/mailService.js'
import { getFeed } from '../services/feedsService.js'
import { createFailureCounter, createLimiter } from '../utils/rateLimit.js'
import { emailProblem, isEmail, normalize, USERNAME_RE } from '../utils/identity.js'
import { clientIp, readCookie, readJson } from '../utils/http.js'
import { safeUrl } from '../../src/utils/safeUrl.js'
import { toCsv } from '../../src/features/reports/csv.js'
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from '../utils/password.js'
import { codeMatches, generateCode, hashCode, normalizeCode } from '../utils/recoveryCode.js'
import { checkRequestBudget, isSearchRoute, normalizeSubject } from '../services/usageService.js'
import { mxDay, mxEndOfDay, mxNextMidnight } from '../utils/mxTime.js'
import { fullName, normalizedName, splitFullName } from '../utils/names.js'
import { parseRss } from '../services/trendHistoryService.js'
import { cleanGeo, cleanPeriod, cleanTerms, compare, shapeResult } from '../services/compareService.js'

// Petición y respuesta falsas, suficientes para app()/router().
function fakeRequest(method, url, headers = {}) {
  return { method, url, headers, socket: { remoteAddress: '127.0.0.1' }, async *[Symbol.asyncIterator]() {} }
}
function call(method, url, headers) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      headersSent: false,
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v
      },
      end(body) {
        resolve({ status: this.statusCode, headers: this.headers, body: body ? JSON.parse(body) : null })
      },
    }
    app(fakeRequest(method, url, headers), res, () => resolve({ next: true }))
  })
}

test('identidad: la "@" distingue correo de usuario y se normaliza', () => {
  assert.equal(normalize('  Ana@Correo.MX '), 'ana@correo.mx')
  assert.ok(isEmail('ana@correo.mx'))
  assert.ok(!isEmail('radar.admin'))
  assert.ok(USERNAME_RE.test('radar.admin'))
  assert.ok(!USERNAME_RE.test('a@b'), 'un usuario nunca puede llevar @')
  assert.equal(emailProblem('ana@correo.mx'), null)
  assert.ok(emailProblem('no-es-correo'))
})

test('contraseñas: hash verificable, sal distinta y reglas mínimas', async () => {
  const a = await hashPassword('Clave-Segura-123')
  const b = await hashPassword('Clave-Segura-123')
  assert.notEqual(a, b, 'cada hash lleva su propia sal')
  assert.ok(await verifyPassword('Clave-Segura-123', a))
  assert.ok(!(await verifyPassword('otra-clave-123', a)))
  assert.ok(!needsRehash(a))
  assert.ok(passwordProblem('corta'))
  assert.ok(passwordProblem('Abc-123'), '7 caracteres: muy corta')
  assert.equal(passwordProblem('Abcd-123', 'ana'), null, '8 caracteres ya sirven')
  assert.ok(passwordProblem('ana-ana-ana-ana', 'ana'), 'no debe contener el usuario')
  assert.equal(passwordProblem('Radar#Mexico-2026', 'ana'), null)
})

test('http: cookies e IP real detrás del proxy local', () => {
  assert.equal(readCookie({ headers: { cookie: 'a=1; tendencias_sid=abc%3D' } }, 'tendencias_sid'), 'abc=')
  assert.equal(readCookie({ headers: {} }, 'x'), null)
  assert.equal(readCookie({ headers: { cookie: 'tendencias_sid=%E0%A4%A' } }, 'tendencias_sid'), null, 'cookie mal formada: como si no hubiera')
  const viaProxy = { socket: { remoteAddress: '::1' }, headers: { 'x-forwarded-for': '200.1.2.3' } }
  assert.equal(clientIp(viaProxy), '200.1.2.3')
  // El cliente manda su propio X-Forwarded-For y Apache agrega la IP real al final: vale la última.
  const spoofed = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '1.2.3.4, 200.1.2.3' } }
  assert.equal(clientIp(spoofed), '200.1.2.3', 'no se le cree al primer valor, que lo puede inventar el cliente')
  const direct = { socket: { remoteAddress: '8.8.8.8' }, headers: { 'x-forwarded-for': '1.1.1.1' } }
  assert.equal(clientIp(direct), '8.8.8.8', 'no se le cree X-Forwarded-For a quien no es el proxy local')
})

test('rutas: lo que no es /api pasa de largo', async () => {
  assert.deepEqual(await call('GET', '/index.html'), { next: true })
})

test('rutas: datos sin sesión → 401', async () => {
  const r = await call('GET', '/api/gtrends?geo=MX')
  assert.equal(r.status, 401)
  assert.match(r.body.error, /Inicia sesión/)
})

test('rutas: /api/auth/me sin sesión → 401', async () => {
  assert.equal((await call('GET', '/api/auth/me')).status, 401)
})

test('rutas: método equivocado → 405', async () => {
  assert.equal((await call('GET', '/api/auth/login')).status, 405)
  assert.equal((await call('POST', '/api/gtrends')).status, 405)
})

test('rutas: login sin JSON → 400', async () => {
  const r = await call('POST', '/api/auth/login', { 'content-type': 'text/plain' })
  assert.equal(r.status, 400)
})

test('rutas: cuentas desde la página', async () => {
  const expected = ['approval', 'open'].includes(config.accounts.registration)
  const recovery = config.accounts.recovery === 'email' ? 'email' : 'code'
  assert.deepEqual((await call('GET', '/api/auth/config')).body, { registration: expected, recovery, mail: config.mail.transport !== 'none' })
  for (const path of ['/api/auth/register', '/api/auth/verify', '/api/auth/forgot', '/api/auth/reset', '/api/auth/recover']) {
    assert.equal((await call('GET', path)).status, 405, `${path} solo acepta POST`)
    assert.equal((await call('POST', path, { 'content-type': 'text/plain' })).status, 400, `${path} exige JSON`)
  }
  assert.equal((await call('POST', '/api/auth/recovery-code')).status, 401, 'un código nuevo exige sesión')
})

test('rutas: el panel de administración exige sesión', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/users'],
    ['POST', '/api/admin/users/create'],
    ['POST', '/api/admin/users/update'],
    ['GET', '/api/history/states?period=semana'],
    ['GET', '/api/saved'],
    ['POST', '/api/saved'],
    ['GET', '/api/admin/requests'],
    ['POST', '/api/admin/requests/approve'],
    ['GET', '/api/admin/roles'],
    ['POST', '/api/admin/roles/update'],
  ]) {
    const r = await call(method, path, { 'content-type': 'application/json' })
    assert.equal(r.status, 401, `${method} ${path}`)
    assert.match(r.body.error, /Inicia sesión para (ver|administrar|guardar|consultar)/)
  }
  assert.equal((await call('POST', '/api/admin/users')).status, 405, 'la lista solo es GET')
})

test('licencias: fechas en hora de México (UTC−6)', () => {
  // 31 oct 23:59:59.999 en México = 1 nov 05:59:59.999 UTC
  assert.equal(mxEndOfDay('2026-10-31'), Date.UTC(2026, 10, 1, 5, 59, 59, 999))
  assert.equal(mxEndOfDay('2026-02-31'), null, 'fecha imposible')
  assert.equal(mxEndOfDay('31/10/2026'), null, 'otro formato')
  assert.equal(mxDay(Date.UTC(2026, 10, 1, 5, 0)), '2026-10-31', 'a las 23:00 de México sigue siendo 31')
  assert.equal(mxDay(Date.UTC(2026, 10, 1, 6, 0)), '2026-11-01', 'a medianoche de México ya es 1')
  assert.equal(mxNextMidnight(Date.UTC(2026, 10, 1, 5, 0)), Date.UTC(2026, 10, 1, 6, 0))
})

test('límite diario: temas iguales cuentan una vez; solo las búsquedas gastan cupo', () => {
  assert.equal(normalizeSubject('  Bad   Bunny!! '), 'bad bunny')
  assert.equal(normalizeSubject('Canción'), normalizeSubject('cancion'))
  assert.ok(isSearchRoute('/api/suggest?q=gta'))
  assert.ok(isSearchRoute('/api/gnews/search?q=gta'))
  assert.ok(isSearchRoute('/api/reddit/r/mexico+AskMexico/search.rss?q=gta'))
  assert.ok(!isSearchRoute('/api/gnews?hl=es'), 'portada de noticias (Pulso)')
  assert.ok(!isSearchRoute('/api/gtrends?geo=MX'), 'tendencias (Pulso, Por estado)')
  assert.ok(!isSearchRoute('/api/reddit/r/mexico/top/.rss?t=day'))
  // Un admin (exempt) o una cuenta sin límite nunca se frenan.
  for (let i = 0; i < 2000; i++) checkRequestBudget({ id: 'admin', exempt: true, dailyLimit: 1 })
  const tight = { id: 'prueba-tope', exempt: false, dailyLimit: 1 }
  assert.throws(() => {
    for (let i = 0; i < 1000; i++) checkRequestBudget(tight)
  }, (e) => e.status === 429 && /consultas de hoy/.test(e.message))
})

test('código de recuperación: formato, tolerancia al escribirlo y comparación', () => {
  const code = generateCode()
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/)
  assert.notEqual(generateCode(), code, 'cada código es aleatorio')
  const stored = hashCode(code)
  assert.match(stored, /^[0-9a-f]{64}$/)
  assert.ok(codeMatches(code, stored))
  assert.ok(codeMatches(` ${code.toLowerCase().replace(/-/g, ' ')} `, stored), 'ignora mayúsculas, espacios y guiones')
  assert.ok(codeMatches('ABCD-EFGH-1111-0000', hashCode('abcd efgh ilIL OoOo')), 'O se lee como 0; I y L como 1')
  assert.ok(!codeMatches(generateCode(), stored))
  assert.ok(!codeMatches(code, null), 'sin código guardado nunca coincide')
  assert.equal(normalizeCode('ABCD-EFGH-1234'), null, 'muy corto')
  assert.equal(normalizeCode('ABCD-EFGH-1234-567U'), null, 'la U no es parte del alfabeto')
})

test('límite de intentos: bloquea al pasar el máximo y libera al terminar la ventana', () => {
  const limit = createLimiter({ windowMs: 1000, max: 2, message: 'Espera' })
  limit('ip', 0)
  limit('ip', 100)
  assert.throws(() => limit('ip', 200), (e) => e.status === 429 && e.message === 'Espera')
  limit('otra-ip', 200) // cada clave lleva su cuenta
  limit('ip', 1200) // ya pasó la ventana de los dos primeros
})

test('correo: los enlaces llevan el token después de "#"', () => {
  const link = appLink('restablecer', { token: 'abc_123' })
  assert.equal(link, `${config.mail.appUrl}#/restablecer?token=abc_123`)
  assert.match(appLink(''), /\/#\/$/)
})

test('fuentes: Google Trends solo acepta un país o una región con código válido', async () => {
  for (const url of ['/api/gtrends?geo=usa', '/api/gtrends?geo=MX-JAL&x=1', '/api/gtrends?geo=MX-jal', '/api/gtrends?geo=MX-JALI']) {
    await assert.rejects(() => getFeed(url), (e) => e.status === 400, url)
  }
})

test('nombres: separar, nombre completo y texto de búsqueda', () => {
  assert.deepEqual(splitFullName('  Ana   María López '), { first: 'Ana', last: 'María López' })
  assert.deepEqual(splitFullName('Administrador'), { first: 'Administrador', last: '' })
  assert.equal(fullName('Ana', null), 'Ana')
  assert.equal(fullName('Ana', 'López'), 'Ana López')
  assert.equal(normalizedName('  María José', 'Núñez-Peña '), 'maria jose nunez pena', 'solo nombres y apellidos, sin acentos ni signos')
  assert.equal(normalizedName('Ana', null), 'ana')
})

test('historial: leer el RSS de Google Trends (entidades, orden por tráfico, sin repetidos)', () => {
  const item = (title, traffic, news = '') =>
    `<item><title>${title}</title><ht:approx_traffic>${traffic}</ht:approx_traffic><pubDate>Sat, 24 Oct 2026 10:00:00 -0700</pubDate>${news}</item>`
  const rss = `<rss><channel>${[
    item('Chivas - Tigres', '2000+'),
    item('Bad Bunny &amp; Karol G', '20K+', '<ht:news_item><ht:news_item_title><![CDATA[Concierto en CDMX]]></ht:news_item_title><ht:news_item_url>https://x.mx/a?b=1&amp;c=2</ht:news_item_url><ht:news_item_source>El Universal</ht:news_item_source></ht:news_item>'),
    item('Tigres vs. Chivas', '500+'),
  ].join('')}</channel></rss>`
  const items = parseRss(rss)
  assert.deepEqual(
    items.map((i) => [i.title, i.traffic]),
    [
      ['Bad Bunny & Karol G', 20000],
      ['Chivas - Tigres', 2000],
    ],
    'ordenados por tráfico; "Tigres vs. Chivas" es el mismo partido',
  )
  assert.deepEqual(items[0].news, { title: 'Concierto en CDMX', url: 'https://x.mx/a?b=1&c=2', source: 'El Universal' })
  assert.equal(items[1].news, null)
  assert.equal(items[1].key, 'chivas vs tigres')
})

test('comparar términos: validación de términos, periodo y estado', () => {
  assert.deepEqual(cleanTerms(['  Bad   Bunny ', 'bad bunny', 'Peso Pluma', '']), ['Bad Bunny', 'Peso Pluma'], 'sin espacios de más ni repetidos')
  assert.throws(() => cleanTerms([]), /al menos un término/)
  assert.throws(() => cleanTerms(['a', 'b', 'c', 'd', 'e', 'f']), /máximo 5/)
  assert.throws(() => cleanTerms(['x'.repeat(61)]), /muy largo/)
  assert.equal(cleanPeriod('12m').time, 'today 12-m')
  assert.throws(() => cleanPeriod('2y'), /Periodo no válido/)
  assert.equal(cleanGeo(undefined), 'MX')
  assert.equal(cleanGeo('MX-DIF'), 'MX-DIF')
  assert.throws(() => cleanGeo('MX-CMX'), /Estado no válido/, 'Google usa MX-DIF para la CDMX')
  assert.equal(cleanGeo('US'), 'US', 'cualquier país')
  assert.equal(cleanGeo('US-CA'), 'US-CA')
  assert.throws(() => cleanGeo('usa!'), /Lugar no válido/)
})

test('comparar términos: la respuesta de Google se acomoda para la página', () => {
  const r = shapeResult({
    terms: ['a', 'b'],
    period: cleanPeriod('90d'),
    geo: 'MX',
    timelineData: [
      { time: '1785283200', value: [50, 20], hasData: [true, true] },
      { time: '1785369600', value: [100, 0], hasData: [true, false] },
      { time: '1785456000', value: [10, 90], hasData: [true, true], isPartial: true },
    ],
    geoMapData: [
      { geoCode: 'MX-JAL', value: [70, 30], hasData: [true, true] },
      { geoCode: 'MX-XXX', value: [1, 1] },
    ],
  })
  assert.deepEqual(r.timeline[0], { at: 1785283200000, values: [50, 20] })
  assert.deepEqual(r.timeline[1].values, [100, 0], 'sin datos: 0, como lo dibuja Google')
  assert.equal(r.timeline[2].partial, true)
  assert.deepEqual(r.averages, [75, 10], 'el promedio no cuenta el punto parcial')
  assert.equal(r.sparse, false, '1 de 6 valores sin datos')
  assert.deepEqual(r.states, [{ code: 'MX-JAL', values: [70, 30] }], 'solo estados reconocidos')
  assert.equal(r.statesMode, 'reparto')
  assert.equal(r.step, 'dia')
  assert.equal(r.hasData, true)
  const one = shapeResult({ terms: ['a'], period: cleanPeriod('7d'), geo: 'MX-JAL', timelineData: [] })
  assert.equal(one.states, null, 'dentro de un estado no hay mapa')
  assert.equal(one.hasData, false)
})

test('comparar términos: si Google pide captcha, deja de preguntar y entrega lo guardado', async () => {
  const realFetch = globalThis.fetch
  const prevPrimary = config.dataforseo.trendsPrimaryMx
  config.dataforseo.trendsPrimaryMx = false
  let captcha = false
  let calls = 0
  const json = (body) => new Response(`)]}',\n${JSON.stringify(body)}`, { status: 200 })
  globalThis.fetch = async (url) => {
    calls++
    const u = String(url)
    if (!u.includes('/api/')) return new Response('', { status: 200, headers: { 'set-cookie': 'NID=1; path=/' } })
    if (captcha) return new Response('', { status: 302, headers: { location: 'https://www.google.com/sorry/index?continue=x' } })
    if (u.includes('/api/explore')) return json({ widgets: [{ id: 'TIMESERIES', request: {}, token: 't' }, { id: 'GEO_MAP', request: {}, token: 'g' }] })
    if (u.includes('multiline')) return json({ default: { timelineData: [{ time: '1785283200', value: [40], hasData: [true] }] } })
    return json({ default: { geoMapData: [{ geoCode: 'MX-JAL', value: [100], hasData: [true] }] } })
  }
  try {
    const fresh = await compare({ terms: ['prueba captcha'], period: '90d' })
    assert.equal(fresh.stale, undefined)
    assert.deepEqual(fresh.timeline[0].values, [40])

    captcha = true
    const later = Date.now() + 7 * 3_600_000 // pasaron más de 6 h: hay que volver a preguntar
    const old = await compare({ terms: ['prueba captcha'], period: '90d' }, later)
    assert.equal(old.stale, true, 'Google pidió captcha: se entrega el último resultado')
    assert.deepEqual(old.timeline[0].values, [40])

    await assert.rejects(compare({ terms: ['otro término'], period: '90d' }), (e) => e.status === 503 && /bloqueó/.test(e.message), 'sin nada guardado: aviso de bloqueo')
    const before = calls
    await assert.rejects(compare({ terms: ['uno más'], period: '90d' }), (e) => e.status === 503)
    assert.equal(calls, before, 'durante el bloqueo ya no se le pregunta a Google')
  } finally {
    globalThis.fetch = realFetch
    config.dataforseo.trendsPrimaryMx = prevPrimary
  }
})

test('revisión de seguridad: contador de fallos por usuario escrito', () => {
  const fails = createFailureCounter({ windowMs: 1000, max: 3 })
  for (let i = 0; i < 3; i++) {
    assert.equal(fails.wait('ana', 0), 0)
    fails.fail('ana', i)
  }
  assert.ok(fails.wait('ana', 10) > 0, 'al tercer fallo ya espera')
  assert.equal(fails.wait('beto', 10), 0, 'otra cuenta no se afecta')
  assert.equal(fails.wait('ana', 1500), 0, 'pasada la ventana vuelve a intentar')
  fails.fail('ana', 2000)
  fails.reset('ana')
  assert.equal(fails.wait('ana', 2001), 0, 'al entrar bien se limpia')
})

test('revisión de seguridad: cuerpos JSON que no son objeto se rechazan', async () => {
  const req = (text) => ({
    headers: { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(text)
    },
  })
  assert.deepEqual(await readJson(req('{"a":1}')), { a: 1 })
  for (const text of ['null', '3', '[1,2]', '"x"']) await assert.rejects(readJson(req(text)), /shape/, text)
})

test('revisión de seguridad: enlaces externos solo http(s) y CSV sin fórmulas', () => {
  assert.equal(safeUrl('https://x.mx/a'), 'https://x.mx/a')
  assert.equal(safeUrl(' http://x.mx '), 'http://x.mx')
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '//x.mx', '', null]) assert.equal(safeUrl(bad), '', String(bad))
  assert.equal(toCsv(['a', 'b'], [['=HYPERLINK("x")', 5], ['-2+3', -1], ['@SUM(A1)', 'normal']]), 'a,b\n"\'=HYPERLINK(""x"")",5\n\'-2+3,-1\n\'@SUM(A1),normal')
})

test('cookie de sesión: con COOKIE_PATH propia se borra la de "/"', async () => {
  const { setSessionCookie } = await import('../utils/http.js')
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v } }
  const before = config.session.path
  try {
    config.session.path = '/tendencias/'
    setSessionCookie(res, 'abc', 60)
    const [main, old] = res.headers['Set-Cookie']
    assert.match(main, /^tendencias_sid=abc; Path=\/tendencias\/; HttpOnly; SameSite=Strict; Max-Age=60/)
    assert.match(old, /^tendencias_sid=; Path=\/; .*Max-Age=0/)
    config.session.path = '/'
    setSessionCookie(res, 'abc', 60)
    assert.equal(res.headers['Set-Cookie'].length, 1, 'en desarrollo (/) solo una')
  } finally {
    config.session.path = before
  }
})

// ---------------------------------------------------------------- Fase 2: categorías
test('categorías: rutas nuevas exigen sesión', async () => {
  for (const [method, path] of [
    ['GET', '/api/history/categories?period=semana'],
    ['GET', '/api/history/movers?period=dia'],
    ['GET', '/api/categories/overrides'],
    ['POST', '/api/categories/set'],
  ]) {
    assert.equal((await call(method, path)).status, 401, path)
  }
})

test('comparar: categoría de Google Trends', async () => {
  const { cleanCategory } = await import('../services/compareService.js')
  assert.equal(cleanCategory(undefined), 0)
  assert.equal(cleanCategory(''), 0)
  assert.equal(cleanCategory('20'), 20)
  assert.throws(() => cleanCategory('999'), /Categoría no válida/)
  assert.throws(() => cleanCategory('abc'), /Categoría no válida/)
})

test('comparar: por ciudad (dentro de un estado)', () => {
  const r = shapeResult({
    terms: ['tacos', 'pizza'],
    period: { value: '90d', step: 'dia' },
    geo: 'MX-JAL',
    timelineData: [],
    cityMapData: [
      { geoName: 'Guadalajara', coordinates: { lat: 20.66, lng: -103.35 }, value: [70, 30], hasData: [true, true] },
      { geoName: 'Sin datos', coordinates: { lat: 20, lng: -103 }, value: [0, 0], hasData: [false, false] },
      { geoName: 'Sin coordenadas', value: [50, 50], hasData: [true, true] },
    ],
  })
  assert.equal(r.states, null)
  assert.equal(r.citiesMode, 'reparto')
  assert.deepEqual(r.cities, [{ name: 'Guadalajara', lat: 20.66, lng: -103.35, values: [70, 30] }])
  assert.equal(shapeResult({ terms: ['x'], period: { value: '90d', step: 'dia' }, geo: 'MX', timelineData: [] }).cities, null)
})

// ---------------------------------------------------------------- Fase 3: DataForSEO municipal
test('dataforseo: catálogo municipal cubre los 32 estados y sanea palabras clave para Google Ads', async () => {
  const { STATES } = await import('../../src/utils/geo/states.js')
  const { BUILTIN_MUNICIPALITIES, findCityCoords, matchStateCode, mergeMunicipalities, STATE_DFS_NAME } = await import('../../src/utils/geo/mxLocations.js')
  const { cleanAdsKeyword } = await import('../services/dataforseoService.js')

  for (const st of STATES) {
    assert.ok(STATE_DFS_NAME[st.code], `falta STATE_DFS_NAME para ${st.code}`)
    assert.equal(matchStateCode(st.name), st.code, `matchStateCode(${st.name})`)
    assert.ok((BUILTIN_MUNICIPALITIES[st.code]?.length ?? 0) >= 5, `${st.code} tiene al menos 5 municipios base`)
  }
  assert.equal(matchStateCode('Mexico City'), 'MX-DIF')
  assert.equal(matchStateCode('Distrito Federal'), 'MX-DIF')
  assert.equal(matchStateCode('State of Mexico'), 'MX-MEX')
  assert.ok(findCityCoords('Zapopan', 'MX-JAL'))
  assert.ok(findCityCoords('Monterrey', 'MX-NLE'))

  const merged = mergeMunicipalities('MX-JAL', [
    { name: 'Zapopan', locationName: 'Zapopan,Jalisco,Mexico', locationCode: 1010079, stateCode: 'MX-JAL' },
    { name: 'Tequila', locationName: 'Tequila,Jalisco,Mexico', locationCode: 1010099, stateCode: 'MX-JAL' },
  ])
  assert.equal(merged.find((m) => m.queryName === 'Zapopan')?.locationCode, 1010079)
  assert.equal(merged.find((m) => m.name === 'Tequila')?.locationCode, 1010099)

  assert.equal(cleanAdsKeyword('¿Cuánto cuesta el trámite?: "Licencia 2026"!'), 'cuánto cuesta el trámite licencia 2026')
  assert.equal(cleanAdsKeyword('uno dos tres cuatro cinco seis siete ocho nueve diez once doce'), 'uno dos tres cuatro cinco seis siete ocho nueve diez')
})

test('dataforseo: endpoints exigen sesión activa', async () => {
  for (const [method, path] of [
    ['GET', '/api/dataforseo/status'],
    ['GET', '/api/dataforseo/locations?state=MX-JAL'],
    ['GET', '/api/dataforseo/state-trends?state=MX-CHH'],
    ['POST', '/api/dataforseo/state-municipalities-volume'],
    ['POST', '/api/dataforseo/volume'],
    ['POST', '/api/dataforseo/discover'],
  ]) {
    assert.equal((await call(method, path)).status, 401, path)
  }
  assert.equal((await call('GET', '/api/dataforseo/volume')).status, 405)
})
