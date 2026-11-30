import { useId } from 'react'

// Campos de acceso que comparten el panel de usuarios y el de solicitudes: rol, vencimiento de
// la licencia y consultas por día.

// Licencia: el servidor manda el día en que vence como 'AAAA-MM-DD' (hora de México).
const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const dayLabel = (s) => parseDay(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
const isoDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

// Renovar un año: desde hoy, o desde el vencimiento actual si todavía no llega.
function plusYear(current) {
  const today = new Date()
  const from = current && parseDay(current) > today ? parseDay(current) : today
  return isoDay(new Date(from.getFullYear() + 1, from.getMonth(), from.getDate()))
}

export const isSystemRole = (roles, name) => Boolean(roles.find((r) => r.name === name)?.isSystem)

export const roleOptions = (roles) =>
  roles.map((r) => (
    <option key={r.name} value={r.name}>
      {r.name}
    </option>
  ))

// Vencimiento y consultas por día. Vacío = sin vencimiento / sin límite. Los administradores no
// tienen ninguno de los dos.
export function LicenseFields({ value, onChange, exempt, usedToday }) {
  const id = useId()
  if (exempt) return <p className="drawer-note">Los administradores no tienen vencimiento ni límite.</p>
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value })
  return (
    <>
      <div className="field">
        <label htmlFor={id}>Vence</label>
        <span className="field-row">
          <input id={id} className="input" type="date" value={value.licenseUntil} onChange={set('licenseUntil')} />
          <button type="button" className="btn" onClick={() => onChange({ ...value, licenseUntil: plusYear(value.licenseUntil) })}>
            +1 año
          </button>
        </span>
        <small className="field-hint">Vacío: sin vencimiento</small>
      </div>
      <label className="field">
        <span>Consultas por día</span>
        <input className="input" type="number" min="1" step="1" inputMode="numeric" placeholder="Sin límite" value={value.dailyLimit} onChange={set('dailyLimit')} />
        {usedToday != null && <small className="field-hint">Hoy lleva {usedToday}</small>}
      </label>
    </>
  )
}
