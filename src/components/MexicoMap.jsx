import { useRef, useState } from 'react'
import { PATHS, VIEWBOX } from '../utils/geo/mexicoMap.js'
import { STATES } from '../utils/geo/states.js'

// Mapa de México con la silueta real de los 32 estados (Natural Earth, lib/mexicoMap.js).
// Codifica UNA cosa con énfasis: dónde es tendencia el tema elegido.
//
//   levels:   { 'MX-JAL': 2, 'MX-NLE': 1 } → 2 = entre sus 3 más buscados (tono fuerte),
//             1 = entre sus 10 (tono tenue), sin valor = no es tendencia (gris).
//   fills:    { 'MX-JAL': 'color CSS' } → en lugar de los niveles, cada estado con su color (Comparar
//             términos: el color del término que gana ahí). Sin valor = gris.
//   selected: estado que se está explorando (contorno marcado).
//   describe(code): texto del globo y de lectores de pantalla.
//   onSelect(code): al tocar o pulsar Enter sobre un estado.
//   box:      { viewBox, w } de lib/mexicoGeo.js → stateBox(): acerca el mapa a un estado; los
//             demás se ven atenuados alrededor (`focus` = el estado al que se acercó).
//   dots:     [{ key, x, y, r, color, label }] → puntos (ciudades) encima del mapa, en unidades del
//             viewBox (lib/mexicoGeo.js → project). `label` es el texto del globo.
//
// Los estados chicos (CDMX, Tlaxcala, Morelos) son difíciles de tocar en un mapa real; por eso
// la pantalla siempre ofrece también la lista y el selector.
export default function MexicoMap({ levels = {}, fills, selected, describe, onSelect, label = 'Mapa de México', box, focus, dots }) {
  const [tip, setTip] = useState(null) // { text, x, y }
  const ref = useRef(null)

  const show = (text, e) => {
    const r = ref.current.getBoundingClientRect()
    setTip({ text, x: e.clientX - r.left, y: e.clientY - r.top })
  }
  // Grosor de los contornos proporcional al acercamiento (si no, al acercar se ven gruesos).
  const zoom = box ? Math.max(1, 1000 / box.w) : 1

  return (
    <div className={`mx-map${box ? ' is-zoomed' : ''}`} ref={ref} onPointerLeave={() => setTip(null)}>
      <svg viewBox={box?.viewBox ?? VIEWBOX} role="group" aria-label={label} style={{ '--zoom': zoom }}>
        {STATES.map((s) => {
          const level = levels[s.code] ?? 0
          const dim = focus && s.code !== focus
          return (
            <path
              key={s.code}
              d={PATHS[s.code]}
              className={`mx-state mx-l${fills ? 0 : level}${s.code === selected ? ' mx-selected' : ''}${dim ? ' mx-dim' : ''}`}
              style={fills?.[s.code] ? { fill: fills[s.code] } : undefined}
              role="button"
              tabIndex={dim ? -1 : 0}
              aria-label={describe?.(s.code) ?? s.name}
              aria-pressed={s.code === selected}
              onPointerMove={(e) => e.pointerType === 'mouse' && show(describe?.(s.code) ?? s.name, e)}
              onClick={() => onSelect?.(s.code)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect?.(s.code)
                }
              }}
            />
          )
        })}
        {/* El estado elegido se dibuja de nuevo encima para que su contorno no quede tapado por sus vecinos. */}
        {selected && PATHS[selected] && <path d={PATHS[selected]} className="mx-selected-ring" aria-hidden="true" />}
        {dots?.map((d) => (
          <circle
            key={d.key}
            cx={d.x}
            cy={d.y}
            r={d.r}
            className="mx-dot"
            style={{ fill: d.color }}
            aria-label={d.label}
            onPointerMove={(e) => {
              e.stopPropagation()
              if (e.pointerType === 'mouse') show(d.label, e)
            }}
            onClick={(e) => {
              e.stopPropagation()
              show(d.label, e)
            }}
          />
        ))}
      </svg>
      {tip && (
        <div className="mx-tip" style={{ left: tip.x, top: tip.y }} role="presentation">
          {tip.text}
        </div>
      )}
    </div>
  )
}
