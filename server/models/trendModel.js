// Modelo de las tablas trend_samples (qué temas eran tendencia en cada estado, hora por hora) y
// trend_topics (nombre y última nota de cada tema). Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { num } from './helpers.js'

// ¿Ya se guardó esa hora de ese estado? (para no repetir al reiniciar el servidor)
export async function hasSample(geo, sampledAt) {
  const [row] = await query('SELECT 1 AS x FROM trend_samples WHERE geo = ? AND sampled_at = ?', [geo, sampledAt])
  return Boolean(row)
}

// rows: [{ geo, sampledAt, topicKey, position, traffic }] de un mismo estado y hora (sin repetidos).
export async function addSamples(rows) {
  if (!rows.length) return
  const values = rows.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')
  await query(
    `INSERT INTO trend_samples (id, geo, sampled_at, topic_key, position, traffic) VALUES ${values}`,
    rows.flatMap((r) => [randomUUID(), r.geo, r.sampledAt, r.topicKey, r.position, r.traffic]),
  )
}

// Nombre y nota más recientes de un tema. Si dos estados lo guardan a la vez, gana cualquiera.
export async function upsertTopic({ topicKey, title, newsTitle = null, newsUrl = null, newsSource = null, at }) {
  const params = [title, newsTitle, newsUrl, newsSource, at, topicKey]
  const { affected } = await query('UPDATE trend_topics SET title = ?, news_title = ?, news_url = ?, news_source = ?, last_seen = ? WHERE topic_key = ?', params)
  if (affected) return
  try {
    await query('INSERT INTO trend_topics (id, title, news_title, news_url, news_source, last_seen, topic_key) VALUES (?, ?, ?, ?, ?, ?, ?)', [randomUUID(), ...params])
  } catch (e) {
    if (!/duplicate|unique|primary|pk_trend_topics/i.test(e.message)) throw e
  }
}

// Desde cuándo y hasta cuándo hay historial (ms), o null si aún no hay nada.
export async function coverage() {
  const [row] = await query('SELECT MIN(sampled_at) AS first, MAX(sampled_at) AS last, COUNT(DISTINCT sampled_at) AS hours FROM trend_samples')
  return row?.first == null ? null : { first: num(row.first), last: num(row.last), hours: Number(row.hours) }
}

// Por estado y tema desde `since`: cuántas horas fue tendencia, cuándo se vio primero y último,
// su mejor lugar y su mayor tráfico. Sin el país (geo 'MX').
export async function statesSummary(since) {
  const rows = await query(
    `SELECT geo, topic_key, COUNT(*) AS hours, MIN(sampled_at) AS first_seen, MAX(sampled_at) AS last_seen, MIN(position) AS best, MAX(traffic) AS peak
       FROM trend_samples WHERE sampled_at >= ? AND geo <> 'MX'
      GROUP BY geo, topic_key`,
    [since],
  )
  return rows.map((r) => ({ geo: r.geo, topicKey: r.topic_key, hours: Number(r.hours), firstSeen: num(r.first_seen), lastSeen: num(r.last_seen), best: Number(r.best), peak: Number(r.peak) }))
}

// En qué estados y a qué horas fue tendencia un tema desde `since`.
export async function topicSamples(topicKey, since) {
  const rows = await query("SELECT geo, sampled_at FROM trend_samples WHERE topic_key = ? AND sampled_at >= ? AND geo <> 'MX' ORDER BY sampled_at", [topicKey, since])
  return rows.map((r) => ({ geo: r.geo, sampledAt: num(r.sampled_at) }))
}

// Cuántas horas distintas se guardaron entre `from` y `until` (para saber si hay huecos).
export async function hoursBetween(from, until) {
  const [row] = await query('SELECT COUNT(DISTINCT sampled_at) AS hours FROM trend_samples WHERE sampled_at >= ? AND sampled_at < ?', [from, until])
  return Number(row?.hours ?? 0)
}

// Movimiento (Pulso): por tema, estados-hora en el periodo anterior [prevSince, recentSince) y en el
// actual [recentSince, until). Sin el país (geo 'MX').
export async function momentumTotals(prevSince, recentSince, until) {
  const rows = await query(
    `SELECT topic_key,
            SUM(CASE WHEN sampled_at >= ? THEN 1 ELSE 0 END) AS recent,
            SUM(CASE WHEN sampled_at < ? THEN 1 ELSE 0 END) AS prev
       FROM trend_samples WHERE sampled_at >= ? AND sampled_at < ? AND geo <> 'MX'
      GROUP BY topic_key`,
    [recentSince, recentSince, prevSince, until],
  )
  return rows.map((r) => ({ topicKey: r.topic_key, recent: Number(r.recent), prev: Number(r.prev) }))
}

// De varios temas: en cuántos estados fue tendencia cada hora desde `since`.
export async function hourlyStates(keys, since, until) {
  const out = []
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500)
    const rows = await query(
      `SELECT topic_key, sampled_at, COUNT(*) AS geos FROM trend_samples
        WHERE sampled_at >= ? AND sampled_at < ? AND geo <> 'MX' AND topic_key IN (${chunk.map(() => '?').join(', ')})
        GROUP BY topic_key, sampled_at`,
      [since, until, ...chunk],
    )
    for (const r of rows) out.push({ topicKey: r.topic_key, sampledAt: num(r.sampled_at), geos: Number(r.geos) })
  }
  return out
}

// Todos los temas: estados-hora por tramo de `step` ms desde `since` (bucket 0 = [since, since+step)).
// La subconsulta deja que SQL Server agrupe por la expresión del tramo.
export async function bucketCounts(since, until, step) {
  const rows = await query(
    `SELECT topic_key, bucket, COUNT(*) AS n FROM (
        SELECT topic_key, FLOOR((sampled_at - ?) / ?) AS bucket FROM trend_samples
         WHERE sampled_at >= ? AND sampled_at < ? AND geo <> 'MX'
      ) s GROUP BY topic_key, bucket`,
    [since, step, since, until],
  )
  return rows.map((r) => ({ topicKey: r.topic_key, bucket: Number(r.bucket), count: Number(r.n) }))
}

// De varios temas (o de todos, con keys = null): cuántas horas fue tendencia en cada estado desde `since`.
export async function statesHours(keys, since, until) {
  if (keys == null) {
    const rows = await query(
      `SELECT topic_key, geo, COUNT(*) AS hours, MAX(traffic) AS peak FROM trend_samples WHERE sampled_at >= ? AND sampled_at < ? AND geo <> 'MX' GROUP BY topic_key, geo`,
      [since, until],
    )
    return rows.map((r) => ({ topicKey: r.topic_key, geo: r.geo, hours: Number(r.hours), peak: Number(r.peak ?? 0) }))
  }
  const out = []
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500)
    const rows = await query(
      `SELECT topic_key, geo, COUNT(*) AS hours, MAX(traffic) AS peak FROM trend_samples
        WHERE sampled_at >= ? AND sampled_at < ? AND geo <> 'MX' AND topic_key IN (${chunk.map(() => '?').join(', ')})
        GROUP BY topic_key, geo`,
      [since, until, ...chunk],
    )
    for (const r of rows) out.push({ topicKey: r.topic_key, geo: r.geo, hours: Number(r.hours), peak: Number(r.peak ?? 0) })
  }
  return out
}

// Nombre y nota de varios temas: Map(topicKey → { title, news }). En tandas, porque SQL Server
// acepta como máximo ~2100 parámetros por consulta.
export async function topicsInfo(keys) {
  const info = new Map()
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500)
    const rows = await query(`SELECT topic_key, title, news_title, news_url, news_source FROM trend_topics WHERE topic_key IN (${chunk.map(() => '?').join(', ')})`, chunk)
    for (const r of rows) info.set(r.topic_key, { title: r.title, news: r.news_title ? { title: r.news_title, url: r.news_url, source: r.news_source } : null })
  }
  return info
}

// Limpieza: lo anterior a `before` (ms) ya no se guarda.
export const removeBefore = (before) => query('DELETE FROM trend_samples WHERE sampled_at < ?', [before])
export const removeTopicsBefore = (before) => query('DELETE FROM trend_topics WHERE last_seen < ?', [before])
