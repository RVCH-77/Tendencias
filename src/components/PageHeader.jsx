import { PERIODS } from '../utils/periods.js'
import Icon from './Icon.jsx'
import { Segmented } from './ui.jsx'

export default function PageHeader({ title, subtitle, children }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  )
}

// Filtro de tiempo: Hoy / Esta semana / Último mes.
export function PeriodSelect({ period, setPeriod }) {
  return <Segmented options={PERIODS} value={period} onChange={setPeriod} />
}

// Recordatorio visible de que todo está filtrado a México.
export function MexicoBadge() {
  return (
    <span className="region-badge">
      <Icon name="pin" size={15} /> México
    </span>
  )
}
