import { useRef, useState } from 'react'
import { COUNTRIES, PATHS, VIEWBOX } from '../utils/geo/worldMap.js'

export const COUNTRY_BY_CODE = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]))

/**
 * Mapa mundial interactivo con siluetas reales SVG (Natural Earth 110m).
 *   levels:   { 'US': 2, 'MX': 1 } -> niveles de intensidad (1 tenue, 2 fuerte)
 *   fills:    { 'US': '#hex' }     -> color específico por país
 *   selected: código del país resaltado
 *   describe: (code) => texto del tooltip flotante
 *   onSelect: (code) => callback al hacer clic
 */
export default function WorldMap({ levels = {}, fills, selected, describe, onSelect, label = 'Mapa Mundial' }) {
  const [tip, setTip] = useState(null)
  const ref = useRef(null)

  const show = (text, e) => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  return (
    <div className="mx-map world-map" ref={ref} onPointerLeave={() => setTip(null)} style={{ position: 'relative' }}>
      <svg viewBox={VIEWBOX} role="group" aria-label={label} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {COUNTRIES.map((c) => {
          const path = PATHS[c.code]
          if (!path) return null
          const level = levels[c.code] ?? 0
          const isSelected = c.code === selected
          const customFill = fills?.[c.code]
          const desc = describe?.(c.code) ?? c.name

          return (
            <path
              key={c.code}
              d={path}
              className={`mx-state mx-l${customFill ? 0 : level}${isSelected ? ' mx-selected' : ''}`}
              style={{
                fill: customFill ?? undefined,
                transition: 'fill 0.2s, stroke 0.2s',
                cursor: onSelect ? 'pointer' : 'default',
              }}
              role="button"
              tabIndex={0}
              aria-label={desc}
              aria-pressed={isSelected}
              onPointerMove={(e) => e.pointerType === 'mouse' && show(desc, e)}
              onClick={() => onSelect?.(c.code)}
            />
          )
        })}
      </svg>
      {tip && (
        <div
          className="mx-tooltip"
          role="tooltip"
          style={{
            position: 'absolute',
            left: tip.x,
            top: tip.y,
            transform: 'translate(-50%, -120%)',
            pointerEvents: 'none',
            zIndex: 10,
            whiteSpace: 'nowrap',
          }}
        >
          {tip.text}
        </div>
      )}
    </div>
  )
}
