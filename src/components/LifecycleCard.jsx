import { fmtDate, fmtInt, fmtPct, fmtRatio } from '../utils/format.js'
import { STAGES } from '../lib/lifecycle.js'
import Icon from './Icon.jsx'
import { Card, Help } from './ui.jsx'

const days = (n) => (n == null ? '—' : `${fmtInt(n)} ${n === 1 ? 'día' : 'días'}`)

// Filas del ciclo de vida, en orden, como [etiqueta, valor, detalle]. También las usa el Excel.
export function lifecycleRows(lc) {
  if (!lc) return []
  const rows = [['Etapa actual', STAGES[lc.stage].label, '']]
  if (!lc.peak) {
    rows.push(['Picos detectados', '0', 'El interés se mantuvo en su nivel normal'])
    if (lc.change != null) rows.push(['Cambio en los últimos 7 días', fmtPct(lc.change), 'vs. los 7 días anteriores'])
    return rows
  }
  rows.push(
    ['Aparición', lc.appearance.beforeWindow ? 'Antes del periodo analizado' : fmtDate(lc.appearance.date), 'Primera vez que subió sobre su nivel normal'],
    ['Inicio del crecimiento', lc.growth.beforeWindow ? 'Antes del periodo analizado' : fmtDate(lc.growth.date), 'Arranque de la ola principal'],
    [
      'Velocidad de crecimiento',
      lc.speed.multiple != null ? `${fmtRatio(lc.speed.multiple)} en ${days(lc.speed.days)}` : '—',
      lc.speed.dailyPct != null ? `${fmtPct(lc.speed.dailyPct)} por día${lc.speed.accelerated ? ' · crecimiento acelerado' : ''}` : '',
    ],
    ['Punto máximo', fmtDate(lc.peak.date), `Índice ${fmtInt(lc.peak.value)} / 100${lc.peak.ratio ? ` · ${fmtRatio(lc.peak.ratio)} su nivel normal` : ''}`],
    ['Tiempo de permanencia', days(lc.duration), lc.ongoing ? 'Sigue vigente' : `Hasta el ${fmtDate(lc.end.date)}`],
    [
      'Periodo de disminución',
      lc.ongoing ? `${days(lc.decline.sinceDays)} desde el pico` : days(lc.decline.days),
      lc.decline.halfLife != null ? `Bajó a la mitad en ${days(lc.decline.halfLife)}` : lc.ongoing ? 'Aún no vuelve a su nivel normal' : '',
    ],
    ['Repuntes', fmtInt(lc.rebounds.length), lc.rebounds.map((r) => fmtDate(r.date)).join(', ') || 'Sin repuntes después del pico'],
  )
  return rows
}

const HELP =
  'Se calcula con el interés diario en Google Trends de los últimos 90 días (índice 0–100). Una "ola" es un pico: un día con interés muy por encima de su nivel normal ' +
  '(mediana de los 28 días anteriores). La tendencia está vigente mientras sigue por encima de su nivel normal más 20 % de lo que subió.'

/**
 * Ciclo de vida del interés en un tema (alcance 2.6): aparición, crecimiento, velocidad, pico,
 * permanencia, disminución y repuntes. `lc` = lifecycle() de lib/lifecycle.js.
 */
export default function LifecycleCard({ lc, subtitleLabel, loading }) {
  const stage = lc ? STAGES[lc.stage] : null
  const rows = lifecycleRows(lc).slice(1)
  return (
    <Card
      title={
        <>
          Ciclo de vida del interés{' '}
          <Help tip={HELP}>
            <Icon name="info" size={14} />
          </Help>
        </>
      }
      subtitle={subtitleLabel ?? 'Interés diario en Google Trends · últimos 90 días'}
      actions={stage && <span className={`badge stage stage-${stage.tone}`}>{stage.label}</span>}
    >
      {loading ? (
        <p className="empty">Calculando…</p>
      ) : !lc ? (
        <p className="empty">Sin datos suficientes para calcular el ciclo de vida.</p>
      ) : (
        <>
          <ol className="lifecycle">
            {rows.map(([label, value, detail]) => (
              <li key={label} className="lifecycle-step">
                <span className="lifecycle-label">{label}</span>
                <strong className="lifecycle-value">{value}</strong>
                {detail && <span className="lifecycle-detail">{detail}</span>}
              </li>
            ))}
          </ol>
          {lc.speed?.accelerated && (
            <p className="lifecycle-note">
              <Icon name="flame" size={14} /> Crecimiento acelerado: se multiplicó por {fmtRatio(lc.speed.multiple).slice(1)} en {days(lc.speed.days)}.
            </p>
          )}
        </>
      )}
    </Card>
  )
}
