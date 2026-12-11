import { CATEGORIES } from '../lib/categories.js'
import { fmtInt } from '../utils/format.js'
import Icon from './Icon.jsx'

// Agrupa una lista de temas/búsquedas en TODAS las categorías del catálogo (incluidas las que
// tienen 0 elementos), ordenadas de mayor a menor peso.
export function summarizeByCategory(items, getCatId, getWeight = () => 1) {
  const counts = new Map(CATEGORIES.map((c) => [c.id, { id: c.id, label: c.label, icon: c.icon, count: 0, weight: 0 }]))
  let totalWeight = 0
  for (const item of items ?? []) {
    const id = counts.has(getCatId(item)) ? getCatId(item) : 'otros'
    const w = Math.max(0, Number(getWeight(item)) || 0)
    const entry = counts.get(id)
    entry.count += 1
    entry.weight += w
    totalWeight += w
  }
  return [...counts.values()]
    .map((c) => ({ ...c, pct: totalWeight > 0 ? Math.round((c.weight / totalWeight) * 100) : 0 }))
    .sort((a, b) => b.weight - a.weight || b.count - a.count)
}

/**
 * Muestra todas las categorías en tendencia de un estado o municipio y permite filtrar por
 * ninguna ("Todas", muestra todo sin importar la categoría), una sola o varias categorías a la vez.
 */
export default function CategoryFilterPanel({
  title = 'Categorías en tendencia',
  summary,
  selected = [],
  onToggle,
  onClear,
  totalCount = 0,
  formatMetric = (c) => `${fmtInt(c.count)}`,
}) {
  const activeSet = new Set(selected)
  const hasSelection = activeSet.size > 0

  return (
    <div className="cat-filter-panel">
      <div className="cat-filter-head">
        <div>
          <span className="cat-filter-title">{title}</span>
          <span className="cat-filter-sub">
            {hasSelection
              ? `${activeSet.size} ${activeSet.size === 1 ? 'categoría seleccionada' : 'categorías seleccionadas'} (clic para sumar o quitar)`
              : `Mostrando todas las categorías (${fmtInt(totalCount)}) · toca una o varias para filtrar`}
          </span>
        </div>
        <button
          type="button"
          className={`chip${!hasSelection ? ' is-active' : ''}`}
          onClick={onClear}
          aria-pressed={!hasSelection}
        >
          Todas ({fmtInt(totalCount)})
        </button>
      </div>

      <div className="cat-filter-grid" role="group" aria-label={title}>
        {summary.map((c) => {
          const isSelected = activeSet.has(c.id)
          const empty = c.count === 0
          return (
            <button
              key={c.id}
              type="button"
              className={`cat-filter-card${isSelected ? ' is-active' : ''}${empty ? ' is-empty' : ''}`}
              onClick={() => onToggle(c.id)}
              aria-pressed={isSelected}
              title={`${c.label}: ${fmtInt(c.count)} ${c.count === 1 ? 'tema' : 'temas'}${c.pct ? ` (${c.pct}%)` : ''}`}
            >
              <span className="cat-filter-row">
                <span className="cat-filter-name">
                  <Icon name={c.icon} size={13} /> {c.label}
                </span>
                <span className="cat-filter-val">
                  {formatMetric(c)}
                  {c.pct > 0 && <small> · {c.pct}%</small>}
                </span>
              </span>
              <span className="cat-filter-bar">
                <span style={{ width: `${c.pct}%` }} />
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
