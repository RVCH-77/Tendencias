import assert from 'node:assert/strict'
import test from 'node:test'
import { regionFor, wikiLangLabel } from './countries.js'
import { storesFor } from '../../lib/shopping.js'
import { subredditsFor } from '../../lib/sources/reddit.js'
import { buildProbes } from '../../lib/suggest.js'
import { fetchTopMovers } from '../../lib/wikipedia.js'

test('países: perfil de fuentes por país y ámbito mundial', () => {
  const mx = regionFor('MX')
  assert.equal(mx.edition, 'hl=es-419&gl=MX&ceid=MX:es-419')
  assert.equal(mx.apple, 'mx')
  assert.equal(mx.wiki, 'es.wikipedia')
  assert.equal(mx.podcastCountry, 'mx')
  assert.equal(mx.isLatam, true)

  const br = regionFor('BR')
  assert.equal(br.edition, 'hl=pt-BR&gl=BR&ceid=BR:pt-BR')
  assert.equal(br.shopLang, 'pt')
  assert.equal(br.wiki, 'pt.wikipedia')
  assert.equal(br.apple, 'br')

  const jp = regionFor('JP')
  assert.equal(jp.wiki, 'ja.wikipedia')
  assert.equal(jp.shopLang, 'en', 'japonés usa sondas en inglés como respaldo')
  assert.equal(wikiLangLabel(jp.wiki), 'japonés')
  // buildProbes no falla aunque el idioma no tenga lista propia de preguntas
  assert.equal(buildProbes('nintendo', jp).length, 1 + 8 + 1 + 26)

  const il = regionFor('IL')
  assert.equal(il.wiki, 'he.wikipedia', 'Google usa iw; Wikipedia usa he')

  const world = regionFor('')
  assert.equal(world.world, true)
  assert.equal(world.wikiCountry, null)
  assert.equal(world.redditGeo, null)
})

test('países: tiendas y comunidades de Reddit se adaptan al país', () => {
  assert.ok(storesFor(regionFor('AR')).some((s) => s.id === 'mercadolibre'), 'Mercado Libre en Latinoamérica')
  assert.ok(storesFor(regionFor('BR')).some((s) => s.id === 'mercadolibre'), 'Mercado Libre en Brasil')
  assert.ok(!storesFor(regionFor('ES')).some((s) => s.id === 'mercadolibre'), 'sin Mercado Libre en España')

  const esSubs = subredditsFor(regionFor('ES'))
  assert.equal(esSubs[0].label, 'Popular en España')
  assert.ok(esSubs.some((s) => s.id === 'spain'))
})

test('países: Wikipedia usa edición del idioma cuando un país no publica top-per-country', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (url.includes('/top-per-country/CN/')) return { status: 404, ok: false }
    if (url.includes('/top/en.wikipedia/') && url.endsWith('2026/10/15')) {
      return { status: 200, ok: true, json: async () => ({ items: [{ articles: [{ article: 'Global_Topic', views: 500 }] }] }) }
    }
    return { status: 404, ok: false }
  }
  try {
    const r = await fetchTopMovers('2026-10-16', undefined, 'CN', 'China', 'en.wikipedia')
    assert.equal(r.fallbackProject, 'en.wikipedia')
    assert.equal(r.items[0].title, 'Global Topic')
  } finally {
    globalThis.fetch = realFetch
  }
})
