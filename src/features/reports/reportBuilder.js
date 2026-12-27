// Constructor centralizado de reportes ejecutivos (Excel, PDF y CSV).
// Toma datos reales del workspace activo (KPIs, categorías, temas, demografía estimada,
// alertas y zonas municipales) y arma una estructura normalizada que los tres exportadores
// renderizan de forma personalizada según las secciones activadas por el usuario.

import { estimateProfile } from '../../lib/demographics.js'
import { categoryLabel } from '../../lib/categories.js'
import { MOMENTUM } from '../../lib/momentum.js'
import { STATUS } from '../../lib/summary.js'
import { formatGeoPath } from '../../utils/geo/geoHierarchy.js'
import { STATE_BY_CODE } from '../../utils/geo/states.js'

const PERIOD_LABELS = {
  dia: 'Hoy (últimas 24 h)',
  semana: 'Últimos 7 días',
  mes: 'Últimos 30 días',
}

export function fmtDateMx(date = new Date()) {
  try {
    return date.toLocaleString('es-MX', {
      dateStyle: 'long',
      timeStyle: 'short',
    })
  } catch {
    return date.toISOString()
  }
}

export function periodText(filters = {}) {
  if (filters.dateFrom || filters.dateTo) {
    return `${filters.dateFrom || 'Inicio'} a ${filters.dateTo || 'Hoy'}`
  }
  return PERIOD_LABELS[filters.period] ?? String(filters.period ?? 'Actual')
}

export function textBar(pct = 0, width = 12) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0))
  const filled = Math.round((clamped / 100) * width)
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled))
}

// Genera una descripción legible y útil sobre por qué un tema es relevante.
export function buildTopicDescription(t) {
  const parts = []
  if (t.status && t.status !== 'Activa') {
    parts.push(`Tendencia en estado «${t.status}»`)
  } else {
    parts.push(`Tema activo en categoría ${t.category}`)
  }
  if (t.category && parts[0].startsWith('Tendencia')) {
    parts[0] += ` (${t.category})`
  }
  if (t.traffic) {
    parts.push(`aprox. ${t.traffic.toLocaleString('es-MX')} búsquedas`)
  }
  if (t.changePct != null && t.changePct !== 0) {
    parts.push(`variación de ${t.changePct > 0 ? '+' : ''}${t.changePct}% respecto al periodo previo`)
  }
  if (t.statesCount) {
    const sample = t.statesText ? ` (${t.statesText})` : ''
    parts.push(`presencia en ${t.statesCount} de 32 estados${sample}`)
  }
  if (t.sourcesCount > 1) {
    parts.push(`detectado en ${t.sourcesCount} fuentes${t.sources ? ` (${t.sources})` : ''}`)
  }
  if (t.headline) {
    const src = t.outlet ? ` [${t.outlet}]` : ''
    parts.push(`Cobertura destacada: «${t.headline}»${src}`)
  }
  return parts.join('. ') + '.'
}

// Arma un párrafo ejecutivo automático resumiendo los hallazgos del reporte.
export function buildExecutiveSummary({ geoLabel, periodLabel, topics, categories, alerts, zones, zonesMunicipality }) {
  const bits = []
  bits.push(`Análisis correspondiente a ${geoLabel} para el periodo «${periodLabel}».`)
  if (topics.length) {
    const lead = topics[0]
    const extra = lead.traffic ? ` con aprox. ${lead.traffic.toLocaleString('es-MX')} búsquedas` : ''
    bits.push(
      `Se identificaron ${topics.length} temas relevantes; el principal es «${lead.topic}» (${lead.category}${extra}).`,
    )
  }
  if (categories.length) {
    const topCat = categories[0]
    bits.push(
      `La categoría con mayor peso es ${topCat.label} con ${topCat.sharePct.toFixed(1)}% de participación${
        categories.length > 1 ? `, seguida de ${categories[1].label} (${categories[1].sharePct.toFixed(1)}%)` : ''
      }.`,
    )
  }
  if (zones.length) {
    const hottest = [...zones].sort((a, b) => (b.activityScore ?? 0) - (a.activityScore ?? 0))[0]
    if (hottest) {
      bits.push(
        `A nivel municipal (${zonesMunicipality || geoLabel}), la mayor actividad se concentra en ${hottest.label} (${hottest.activityScore}%).`,
      )
    }
  }
  if (alerts.length) {
    bits.push(`Se registran ${alerts.length} alerta(s) activa(s): ${alerts[0].title}.`)
  }
  return bits.join(' ')
}

/**
 * Normaliza los datos reales de la vista activa en un objeto de reporte único.
 */
export function buildReportPayload({
  contextLabel = 'Pulso',
  filters = {},
  config = {},
  liveData = {},
  now = new Date(),
} = {}) {
  const sections = config.sections ?? {}
  const geoLabel = formatGeoPath(filters)
  const pLabel = periodText(filters)
  const title = (config.customTitle || '').trim() || `Reporte Ejecutivo de ${contextLabel} — ${geoLabel}`
  const subtitle =
    (config.customSubtitle || '').trim() ||
    `Periodo: ${pLabel} · Zona: ${geoLabel} · Plataforma: ${filters.platform || 'Todas'}`
  const notes = (config.customNotes || '').trim()

  // Categorías reales (desde PulseCategoriesPanel / fetchCategoriesHistory)
  const rawCats = Array.isArray(liveData.categories) ? liveData.categories : []
  const categories = rawCats
    .map((c, idx) => ({
      rank: idx + 1,
      id: c.id,
      label: c.label || categoryLabel(c.id),
      sharePct: Number(c.sharePct ?? 0),
      prevSharePct: c.prevSharePct != null ? Number(c.prevSharePct) : null,
      changePct: c.changePct != null ? Number(c.changePct) : null,
      recent: Number(c.recent ?? 0),
      prev: Number(c.prev ?? 0),
    }))
    .sort((a, b) => b.sharePct - a.sharePct || b.recent - a.recent)
    .map((c, i) => ({ ...c, rank: i + 1 }))

  // Temas / tendencias reales (desde PulseView summary + movers)
  const rawSummary = Array.isArray(liveData.summary) ? liveData.summary : []
  const rawMovers = Array.isArray(liveData.movers) ? liveData.movers : []
  const headlines = liveData.headlines ?? {}
  const maxTopics = Math.max(5, Math.min(Number(config.maxTopics) || 30, 100))

  const moverByKey = new Map(rawMovers.map((m) => [String(m.title ?? '').toLowerCase(), m]))

  const topics = rawSummary.slice(0, maxTopics).map((t, idx) => {
    const h = headlines[t.topic] ?? null
    const mv = moverByKey.get(String(t.topic ?? '').toLowerCase()) ?? null
    const statusLabel = STATUS[t.status]?.label ?? (mv?.status ? MOMENTUM[mv.status]?.label : 'Activa')
    const statesList = mv?.states ?? []
    const statesText = statesList
      .slice(0, 8)
      .map((s) => STATE_BY_CODE[s.code]?.name ?? s.code)
      .join(', ')
    return {
      rank: idx + 1,
      topic: t.topic,
      category: t.categoryLabel || categoryLabel(t.category || mv?.category || 'otros'),
      status: statusLabel,
      statusCode: mv?.status || t.status || 'activa',
      sourcesCount: Array.isArray(t.sources) ? t.sources.length : 0,
      sources: Array.isArray(t.sources) ? t.sources.join(', ') : '',
      traffic: Number(t.traffic ?? mv?.traffic ?? 0) || null,
      changePct: mv?.change != null ? Math.round(mv.change * 100) : null,
      statesCount: statesList.length || Number(t.statesCount ?? 0) || null,
      statesText,
      headline: h?.title || mv?.news?.title || '',
      outlet: h?.outlet || mv?.news?.source || '',
      url: h?.url || mv?.news?.url || '',
    }
  })

  // Si no vino summary pero sí movers, usar movers como respaldo de temas.
  if (!topics.length && rawMovers.length) {
    for (const [idx, mv] of rawMovers.slice(0, maxTopics).entries()) {
      const statesList = mv.states ?? []
      topics.push({
        rank: idx + 1,
        topic: mv.title,
        category: categoryLabel(mv.category || 'otros'),
        status: MOMENTUM[mv.status]?.label ?? 'Activa',
        statusCode: mv.status || 'activa',
        sourcesCount: 1,
        sources: 'Google Trends (historial)',
        traffic: mv.traffic > 0 ? Number(mv.traffic) : null,
        changePct: mv.change != null ? Math.round(mv.change * 100) : null,
        statesCount: statesList.length || null,
        statesText: statesList.slice(0, 8).map((s) => STATE_BY_CODE[s.code]?.name ?? s.code).join(', '),
        headline: mv.news?.title || '',
        outlet: mv.news?.source || '',
        url: mv.news?.url || '',
      })
    }
  }

  // Añadir descripción rica sobre cada tema
  for (const t of topics) {
    t.description = t.customDescription || buildTopicDescription(t)
  }

  // Perfil demográfico estimado (ENDUTIH / INEGI)
  const topCatId = categories[0]?.id || 'noticias'
  const demoWeights = {}
  for (const mv of rawMovers.slice(0, 20)) {
    for (const s of mv.states ?? []) {
      demoWeights[s.code] = (demoWeights[s.code] ?? 0) + (s.hours ?? 1)
    }
  }
  const hasGeoWeights = Object.keys(demoWeights).length > 0
  const rawDemo = liveData.demographics || estimateProfile({ weights: hasGeoWeights ? demoWeights : undefined, category: topCatId })
  const demographics = {
    category: categoryLabel(rawDemo.category || topCatId),
    menPct: Math.round(Number(rawDemo.sex?.hombres ?? rawDemo.menPct ?? 50)),
    womenPct: Math.round(Number(rawDemo.sex?.mujeres ?? rawDemo.womenPct ?? 50)),
    topAge: rawDemo.topAge ?? null,
    topAffinity: rawDemo.topAffinity ?? null,
    ages: Object.entries(rawDemo.age ?? {}).map(([bracket, pct]) => ({
      bracket,
      pct: Math.round(Number(pct ?? 0) * 10) / 10,
    })),
    disclaimer: 'Perfil estadístico estimado con base en la encuesta ENDUTIH / INEGI y la distribución geográfica y temática observada.',
  }

  // Zonas municipales (cuando hay un municipio seleccionado)
  const zonesPayload = liveData.zones ?? null
  const zones = Array.isArray(zonesPayload?.zones)
    ? zonesPayload.zones.map((z) => ({
        id: z.id,
        label: z.label,
        activityScore: Number(z.activityScore ?? 0),
        newsCount: Number(z.newsCount ?? 0),
        searchVolume: z.searchVolume != null ? Number(z.searchVolume) : null,
        topTopics: (z.topics ?? []).slice(0, 5).map((t) => t.term).join(', '),
      }))
    : []

  // Alertas activas
  const alerts = Array.isArray(liveData.alerts)
    ? liveData.alerts.map((a) => ({
        title: a.title || 'Alerta de categoría',
        detail: a.detail || '',
        severity: a.severity || 'media',
      }))
    : []

  // KPIs ejecutivos
  const topTopic = topics[0] ?? null
  const topCat = categories[0] ?? null
  const totalStatesHour = categories.reduce((s, c) => s + c.recent, 0)
  const kpis = [
    {
      label: 'Temas analizados',
      value: String(topics.length),
      sub: topTopic ? `Líder: ${topTopic.topic}` : 'Sin temas activos',
    },
    {
      label: 'Categoría dominante',
      value: topCat ? topCat.label : '—',
      sub: topCat ? `${topCat.sharePct.toFixed(1)}% de participación` : 'Sin datos de categorías',
    },
    {
      label: 'Cobertura geográfica',
      value: geoLabel,
      sub: filters.city && zones.length ? `${zones.length} zonas analizadas` : `${categories.length} categorías activas`,
    },
    {
      label: 'Alertas activas',
      value: String(alerts.length),
      sub: totalStatesHour > 0 ? `${Math.round(totalStatesHour)} estados-hora` : `Periodo: ${pLabel}`,
    },
  ]

  const metaRows = [
    ['Módulo', contextLabel],
    ['Zona geográfica', geoLabel],
    ['Periodo', pLabel],
    ['Tema / consulta', filters.topic || '(General)'],
    ['Modo de frase', filters.phraseMode || 'all'],
    ['Red social / Fuente', filters.platform || 'Todas'],
    ['Grupo de edad (filtro)', filters.ageGroup || 'Todas'],
    ['Sexo (filtro)', filters.sex || 'Todos'],
    ['Orientación PDF', config.orientation === 'portrait' ? 'Vertical' : 'Horizontal'],
    ['Tamaño de hoja', config.paperSize === 'a4' ? 'A4' : 'Carta (Letter)'],
    ['Generado el', fmtDateMx(now)],
  ]

  const executiveSummary = buildExecutiveSummary({
    geoLabel,
    periodLabel: pLabel,
    topics,
    categories,
    alerts,
    zones,
    zonesMunicipality: zonesPayload?.municipalityName || filters.city || '',
  })

  return {
    title,
    subtitle,
    notes,
    executiveSummary,
    contextLabel,
    geoLabel,
    periodLabel: pLabel,
    generatedAt: fmtDateMx(now),
    dateSlug: now.toISOString().slice(0, 10),
    orientation: config.orientation === 'portrait' ? 'portrait' : 'landscape',
    paperSize: config.paperSize === 'a4' ? 'a4' : 'letter',
    includeLinks: config.includeLinks !== false,
    sections: {
      summaryKpis: sections.summaryKpis !== false,
      categoryChart: sections.categoryChart !== false,
      topicsTable: sections.topicsTable !== false,
      demographicsEstimated: sections.demographicsEstimated !== false,
      zonesBreakdown: sections.zonesBreakdown !== false,
      alertsAndMeta: sections.alertsAndMeta !== false,
    },
    kpis,
    categories,
    topics,
    demographics,
    zones,
    zonesMunicipality: zonesPayload?.municipalityName || filters.city || '',
    alerts,
    metaRows,
  }
}
