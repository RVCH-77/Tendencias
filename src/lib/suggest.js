// Autocompletado de Google: lo que Google sugiere mientras la gente escribe.
// Refleja búsquedas reales y populares, pero NO trae volúmenes (para eso: Google Trends).
// Es un endpoint no oficial: úsalo con pocas consultas y solo para aprender.
// Pasa por el proxy de Vite (/api/suggest) porque Google no permite CORS.

import { api } from '../api/api.js'
import { fetchOk } from '../api/http.js'

const QUESTIONS = {
  es: ['qué', 'cuándo', 'cómo', 'cuánto', 'dónde', 'por qué', 'cuál', 'quién'],
  en: ['what', 'when', 'how', 'how much', 'where', 'why', 'which', 'who'],
  pt: ['o que', 'quando', 'como', 'quanto', 'onde', 'por que', 'qual', 'quem'],
  fr: ['quoi', 'quand', 'comment', 'combien', 'où', 'pourquoi', 'quel', 'qui'],
  de: ['was', 'wann', 'wie', 'wie viel', 'wo', 'warum', 'welche', 'wer'],
  it: ['cosa', 'quando', 'come', 'quanto', 'dove', 'perché', 'quale', 'chi'],
}

const STOPWORDS = new Set(
  (
    'a al con de del el en es la las lo los para por que qué se sin su un una y o ' +
    'va ya le les mi tu me te mas más hay son fue ser si no ' +
    'the of to in for on and or is a an at by with vs ' +
    'um uma os as do da dos das com sem em no na nos nas ' +
    'des du une au aux dans par sur est sont ' +
    'der die das ein eine und mit von zu im am ist ' +
    'il gli dei nel nella per sono'
  ).split(' '),
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim()

export async function suggest(query, region, signal) {
  const params = new URLSearchParams({ client: 'firefox', hl: region.hl, gl: region.gl, ie: 'UTF-8', oe: 'UTF-8', q: query })
  const res = await fetchOk(api(`/api/suggest?${params}`), { signal, source: 'Google' })
  const [, suggestions] = await res.json()
  return suggestions
}

// Lista de consultas "sonda": el tema solo, con preguntas antes y con cada letra después.
// Es la técnica que usan herramientas tipo AnswerThePublic.
export function buildProbes(base, region) {
  const q = base.trim()
  return [
    { query: q, group: 'Tema' },
    ...(QUESTIONS[region.hl] ?? QUESTIONS.en).map((w) => ({ query: `${w} ${q}`, group: 'Preguntas' })),
    { query: `${q} vs`, group: 'Comparaciones' },
    ...'abcdefghijklmnopqrstuvwxyz'.split('').map((l) => ({ query: `${q} ${l}`, group: 'A–Z' })),
  ]
}

export async function expandQuery(base, region, { signal, onProgress, delayMs = 120 } = {}) {
  const probes = buildProbes(base, region)
  const results = []
  for (const [i, probe] of probes.entries()) {
    signal?.throwIfAborted()
    const suggestions = await suggest(probe.query, region, signal)
    results.push({ ...probe, suggestions })
    onProgress?.(i + 1, probes.length)
    await sleep(delayMs) // pausa corta para no parecer un bot
  }
  return results
}

// Resume los resultados:
//  - ranking: cada sugerencia suma puntos por aparecer (más si sale arriba: 10 en 1º, 1 en 10º)
//  - words: palabras que más acompañan al tema, contando cada sugerencia una vez
export function summarize(base, results) {
  // Las palabras de pregunta las pusimos nosotros en las sondas: no cuentan.
  const probeWords = Object.values(QUESTIONS).flat().flatMap((q) => normalize(q).split(' '))
  const baseWords = new Set([...normalize(base).split(/\s+/), ...probeWords])
  const scores = new Map()
  for (const r of results) {
    r.suggestions.forEach((s, pos) => {
      const key = normalize(s)
      const prev = scores.get(key) ?? { text: s, score: 0, hits: 0, groups: new Set() }
      prev.score += 10 - pos
      prev.hits += 1
      prev.groups.add(r.group)
      scores.set(key, prev)
    })
  }
  const ranking = [...scores.values()].sort((a, b) => b.score - a.score)

  const wordCounts = new Map()
  for (const { text } of ranking) {
    const words = new Set(normalize(text).split(/[^\p{L}\p{N}]+/u))
    for (const w of words) {
      if (w.length < 2 || baseWords.has(w) || STOPWORDS.has(w)) continue
      wordCounts.set(w, (wordCounts.get(w) ?? 0) + 1)
    }
  }
  const words = [...wordCounts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))

  return { ranking, words }
}
