// Motor inicial de alertas por influencia de categoría (PULSO).
// Evalúa cambios de liderazgo o picos de crecimiento/participación para destacar qué categoría
// está influyendo más en la conversación actual.
export const DEFAULT_ALERT_THRESHOLDS = Object.freeze({
  minGrowthPct: 50,
  minSharePct: 15,
})

/**
 * @param {Array<{ id: string, label: string, sharePct: number, growthPct?: number }>} currentCategories
 * @param {Array<{ id: string, label: string, sharePct: number }>} [previousCategories]
 * @param {{ minGrowthPct?: number, minSharePct?: number }} [thresholds]
 */
export function evaluateCategoryInfluenceAlerts(
  currentCategories = [],
  previousCategories = [],
  thresholds = DEFAULT_ALERT_THRESHOLDS,
) {
  if (!currentCategories.length) return []
  const alerts = []
  const sortedNow = [...currentCategories].sort((a, b) => (b.sharePct ?? 0) - (a.sharePct ?? 0))
  const sortedPrev = [...previousCategories].sort((a, b) => (b.sharePct ?? 0) - (a.sharePct ?? 0))

  const leaderNow = sortedNow[0]
  const leaderPrev = sortedPrev[0]
  if (leaderNow && leaderPrev && leaderNow.id !== leaderPrev.id) {
    alerts.push({
      type: 'leader_change',
      severity: 'high',
      categoryId: leaderNow.id,
      title: `Cambio de categoría líder: ${leaderNow.label}`,
      detail: `Superó a ${leaderPrev.label} con ${Math.round(leaderNow.sharePct)}% de participación.`,
    })
  }

  const minGrowth = thresholds.minGrowthPct ?? DEFAULT_ALERT_THRESHOLDS.minGrowthPct
  const minShare = thresholds.minSharePct ?? DEFAULT_ALERT_THRESHOLDS.minSharePct

  for (const cat of sortedNow) {
    if ((cat.growthPct ?? 0) >= minGrowth && (cat.sharePct ?? 0) >= minShare) {
      alerts.push({
        type: 'growth_spike',
        severity: 'medium',
        categoryId: cat.id,
        title: `Aceleración en ${cat.label}`,
        detail: `Creció ${Math.round(cat.growthPct)}% y concentra ${Math.round(cat.sharePct)}% de presencia.`,
      })
    }
  }

  return alerts
}
