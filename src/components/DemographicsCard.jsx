import { AGE_GROUPS, SEXES, SOURCE } from '../lib/demographics.js'
import { fmtInt, fmtPct } from '../utils/format.js'
import Icon from './Icon.jsx'
import { Card, Help } from './ui.jsx'

// Filas para el Excel: grupo de edad, hombres, mujeres, total y afinidad.
export function profileRows(p) {
  if (!p) return []
  return AGE_GROUPS.map((age, a) => [age, p.cells[a][0], p.cells[a][1], p.byAge[a], p.affinity[a][0] != null ? Math.round(p.affinity[a][0]) : null, p.affinity[a][1] != null ? Math.round(p.affinity[a][1]) : null])
}
export const PROFILE_HEADER = ['Edad', 'Hombres (proporción)', 'Mujeres (proporción)', 'Total', 'Afinidad hombres (100 = promedio)', 'Afinidad mujeres (100 = promedio)']

export function methodText(p) {
  const geo = p.geo === 'estados' ? `los usuarios de internet de los ${p.states} estados donde se busca (según cuánto se busca en cada uno)` : 'los usuarios de internet de todo el país'
  const act = p.activity ? `, y qué tanto cada grupo ${p.activity.label}` : ''
  return `Estimado con la ${SOURCE.name} (${SOURCE.publisher}): ${geo}${act}. No son datos de Google ni de las redes; es una aproximación estadística.`
}

function Pyramid({ p }) {
  const max = Math.max(...p.cells.flat(), 0.0001)
  return (
    <div className="pyramid" role="table" aria-label="Perfil por edad y sexo">
      <div className="pyramid-head" role="row">
        <span role="columnheader">{SEXES[0]}</span>
        <span role="columnheader">Edad</span>
        <span role="columnheader">{SEXES[1]}</span>
      </div>
      {AGE_GROUPS.map((age, a) => (
        <div key={age} className="pyramid-row" role="row">
          <span className="pyramid-side is-left" role="cell" aria-label={`${SEXES[0]} ${age}: ${fmtPct(p.cells[a][0])}`}>
            <small>{fmtPct(p.cells[a][0])}</small>
            <i style={{ width: `${(p.cells[a][0] / max) * 100}%` }} />
          </span>
          <span className="pyramid-age" role="cell">
            {age}
          </span>
          <span className="pyramid-side" role="cell" aria-label={`${SEXES[1]} ${age}: ${fmtPct(p.cells[a][1])}`}>
            <i style={{ width: `${(p.cells[a][1] / max) * 100}%` }} />
            <small>{fmtPct(p.cells[a][1])}</small>
          </span>
        </div>
      ))}
    </div>
  )
}

export const EstimateBadge = () => (
  <span className="badge estimate" title="Estimación estadística con datos de INEGI, no medición directa">
    Estimado
  </span>
)

/**
 * Perfil demográfico estimado (alcance 2.2): pirámide por edad y sexo, reparto por sexo y los
 * grupos con más afinidad. `profile` = estimateProfile() de lib/demographics.js.
 * compact: versión corta (sexo, edad principal y afinidad), para tarjetas con poco espacio.
 */
export default function DemographicsCard({ profile: p, title = 'Perfil estimado de quien busca', subtitle, actions, compact }) {
  if (!p) return null
  const help = (
    <Help tip={`${methodText(p)} Afinidad: 100 = igual que el promedio; 150 = 50 % más representado.`}>
      <Icon name="info" size={13} /> ¿Cómo se estima?
    </Help>
  )
  const affinity = p.top.length > 0 && (
    <p className="profile-affinity" title="Índice 100 = igual que el promedio de los usuarios de internet del país">
      Más afinidad:{' '}
      {p.top.map((t, i) => (
        <span key={i} className="chip chip-static">
          {t.sex} {t.age} · {fmtInt(t.index)}
        </span>
      ))}
    </p>
  )
  const sexSplit = (
    <div className="profile-sex" aria-label={`${SEXES[0]} ${fmtPct(p.bySex[0])}, ${SEXES[1]} ${fmtPct(p.bySex[1])}`}>
      <span style={{ flexBasis: `${p.bySex[0] * 100}%` }}>
        {SEXES[0]} {fmtPct(p.bySex[0])}
      </span>
      <span style={{ flexBasis: `${p.bySex[1] * 100}%` }}>
        {SEXES[1]} {fmtPct(p.bySex[1])}
      </span>
    </div>
  )

  if (compact) {
    const a = p.byAge.indexOf(Math.max(...p.byAge))
    return (
      <div className="profile-compact">
        <div className="profile-compact-head">
          <strong>Perfil estimado</strong> <EstimateBadge /> {help}
        </div>
        {sexSplit}
        <p className="muted small">
          Edad con más peso: {AGE_GROUPS[a]} ({fmtPct(p.byAge[a])})
        </p>
        {affinity}
      </div>
    )
  }

  return (
    <Card
      title={
        <>
          {title} <EstimateBadge />
        </>
      }
      subtitle={subtitle ?? help}
      actions={actions}
    >
      <div className="profile-grid">
        <Pyramid p={p} />
        <div className="profile-side">
          {sexSplit}
          {affinity}
          {subtitle && help}
        </div>
      </div>
    </Card>
  )
}
