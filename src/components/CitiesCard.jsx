import { useState } from 'react'
import { fmtInt } from '../utils/format.js'
import { project, stateBox } from '../utils/geo/mexicoGeo.js'
import { STATE_BY_CODE } from '../utils/geo/states.js'
import MexicoMap from './MexicoMap.jsx'
import { Card, Help } from './ui.jsx'

const SHOW = 25 // ciudades en la lista antes de "Ver todas"

// Término que gana en una ciudad (índice) y con cuánto; -1 si no hay datos.
export function cityWinner(values) {
  const vals = values.map((v) => v ?? 0)
  const best = Math.max(...vals)
  return best > 0 ? { index: vals.indexOf(best), value: best } : { index: -1, value: 0 }
}

/**
 * Por ciudad (alcance 2.1): dentro de un estado, el interés de cada término en sus ciudades y
 * localidades, según Google Trends. Con un término: dónde se busca más (100 = la ciudad con más
 * interés). Con varios: cuál gana en cada ciudad y cómo se reparten las búsquedas.
 *   data: resultado de la comparación (data.cities, data.citiesMode, data.geo) · colors: por término.
 */
export default function CitiesCard({ data, colors, onAllMexico }) {
  const [all, setAll] = useState(false)
  const { terms, cities, citiesMode, geo } = data
  const single = citiesMode === 'interes'
  const state = STATE_BY_CODE[geo]
  const sorted = [...cities].sort((a, b) => (single ? (b.values[0] ?? 0) - (a.values[0] ?? 0) : cityWinner(b.values).value - cityWinner(a.values).value))
  const shown = all ? sorted : sorted.slice(0, SHOW)
  const box = stateBox(geo)
  const describe = (c) =>
    single ? `${c.name}: interés ${fmtInt(c.values[0])} de 100` : `${c.name}: ${terms.map((t, i) => `${t} ${fmtInt(c.values[i] ?? 0)} %`).join(' · ')}`

  // Puntos: tamaño según el interés (un término) o cuánto gana (varios); color del que gana.
  const unit = (box?.w ?? 1000) / 110
  const dots = sorted
    .map((c) => {
      const win = cityWinner(c.values)
      if (win.index < 0) return null
      const [x, y] = project(c.lat, c.lng)
      return { key: `${c.name}|${c.lat}|${c.lng}`, x, y, r: unit * (0.45 + win.value / 100), color: colors[win.index], label: describe(c) }
    })
    .filter(Boolean)
    .reverse() // los más grandes al final: quedan encima

  return (
    <Card
      title={`Por ciudad · ${state?.name ?? ''}`}
      subtitle={
        <Help tip="Google Trends agrupa las búsquedas por ciudad o localidad (la zona urbana desde donde se busca), no por municipio exacto. Solo aparecen los lugares con búsquedas suficientes; los valores son relativos (0 a 100), no número de búsquedas.">
          {single ? 'Interés por ciudad' : 'Quién gana en cada ciudad'}
        </Help>
      }
      actions={
        onAllMexico && (
          <button type="button" className="btn btn-sm no-print" onClick={onAllMexico}>
            Ver todo México
          </button>
        )
      }
    >
      {!cities.length ? (
        <p className="empty">Sin datos por ciudad para este periodo. Prueba con 12 meses o 5 años.</p>
      ) : (
        <div className="compare-geo">
          <MexicoMap box={box} focus={geo} dots={dots} label={`Ciudades de ${state?.name}`} describe={(code) => STATE_BY_CODE[code]?.name ?? code} />
          <div>
            <ol className="compare-states" aria-label="Ciudades">
              {shown.map((c) => (
                <li key={`${c.name}|${c.lat}|${c.lng}`}>
                  <div className="city-row" title={describe(c)}>
                    <span className="compare-state-name">{c.name}</span>
                    <span className="share-bar" aria-label={describe(c)}>
                      {single ? (
                        <span style={{ width: `${c.values[0] ?? 0}%`, background: colors[0] }} />
                      ) : (
                        c.values.map((v, i) => (v ? <span key={i} style={{ width: `${v}%`, background: colors[i] }} /> : null))
                      )}
                    </span>
                    <span className="compare-state-value">{single ? fmtInt(c.values[0]) : `${fmtInt(cityWinner(c.values).value)} %`}</span>
                  </div>
                </li>
              ))}
            </ol>
            {sorted.length > SHOW && (
              <button type="button" className="btn-link no-print" onClick={() => setAll((a) => !a)}>
                {all ? 'Ver menos' : `Ver las ${sorted.length} ciudades`}
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}
