// Modelo de topic_categories: categoría de un tema corregida a mano. Solo acceso a datos.

import { randomUUID } from 'node:crypto'
import { query } from '../db/connection.js'
import { guid, num } from './helpers.js'

export async function list() {
  const rows = await query('SELECT topic_key, category, updated_by, updated_at FROM topic_categories')
  return rows.map((r) => ({ topicKey: r.topic_key, category: r.category, updatedBy: guid(r.updated_by), updatedAt: num(r.updated_at) }))
}

export async function upsert({ topicKey, category, userId, at }) {
  const { affected } = await query('UPDATE topic_categories SET category = ?, updated_by = ?, updated_at = ? WHERE topic_key = ?', [category, userId, at, topicKey])
  if (affected) return
  try {
    await query('INSERT INTO topic_categories (id, topic_key, category, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)', [randomUUID(), topicKey, category, userId, at])
  } catch (e) {
    // Dos correcciones a la vez del mismo tema: gana la última.
    if (!/duplicate|unique|primary|pk_topic_categories/i.test(e.message)) throw e
    await query('UPDATE topic_categories SET category = ?, updated_by = ?, updated_at = ? WHERE topic_key = ?', [category, userId, at, topicKey])
  }
}

export const remove = (topicKey) => query('DELETE FROM topic_categories WHERE topic_key = ?', [topicKey])
