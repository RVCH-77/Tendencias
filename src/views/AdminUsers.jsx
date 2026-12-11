import { useEffect, useLayoutEffect, useState } from 'react'
import { LicenseFields, dayLabel, isSystemRole, roleOptions } from '../components/AccessFields.jsx'
import { PasswordInput } from '../components/AuthLayout.jsx'
import { Drawer, useConfirm } from '../components/Dialog.jsx'
import Icon from '../components/Icon.jsx'
import { Flash } from '../components/ui.jsx'
import * as admin from '../api/admin.js'
import { matchesSearch, normalizeText, suggestUsername } from '../utils/names.js'

// Pestaña "Usuarios": barra (buscador, filtros por estado, nuevo), tabla de alto fijo con
// páginas y un panel lateral para crear o editar (se abre al tocar la fila).

// Cuántas filas caben: el espacio desde donde empieza la tabla hasta el borde inferior de la
// ventana. El alto depende de la pantalla, nunca de cuántos usuarios haya. Medidas en px,
// iguales a las de styles.css (.table-fixed).
const ROW_H = 56
const HEAD_H = 40
const BELOW = 50 + 24 // pie con las flechas + un respiro antes del borde
const MIN_ROWS = 4
const MAX_ROWS = 15

function useFitRows(el) {
  const [rows, setRows] = useState(8)
  useLayoutEffect(() => {
    if (!el) return
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      // En el celular, la barra de secciones de abajo también ocupa pantalla.
      const tabbar = document.querySelector('.tabbar')?.offsetHeight ?? 0
      const free = window.innerHeight - top - HEAD_H - BELOW - tabbar
      setRows(Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.floor(free / ROW_H))))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [el])
  return rows
}

// Estados (server/services/userService.js → accountStatus). "Todos" deja fuera a los eliminados.
const FILTERS = [
  { value: 'todos', label: 'Todos', test: (u) => u.status !== 'eliminado' },
  { value: 'activo', label: 'Activos', test: (u) => u.status === 'activo' },
  { value: 'bloqueado', label: 'Bloqueados', test: (u) => u.status === 'bloqueado' },
  { value: 'vencida', label: 'Vencidas', test: (u) => u.status === 'licencia vencida' },
  { value: 'deshabilitado', label: 'Deshabilitados', test: (u) => u.status === 'deshabilitado' },
  { value: 'eliminado', label: 'Eliminados', test: (u) => u.status === 'eliminado' },
]

const STATUS = {
  activo: { label: 'Activo', tone: 'ok' },
  bloqueado: { label: 'Bloqueado', tone: 'warn' },
  'licencia vencida': { label: 'Vencida', tone: 'off' },
  deshabilitado: { label: 'Deshabilitado', tone: 'off' },
  eliminado: { label: 'Eliminado', tone: 'gone' },
}

function Status({ status }) {
  const s = STATUS[status] ?? { label: status, tone: '' }
  return <span className={`status-dot is-${s.tone}`}>{s.label}</span>
}

const byName = new Intl.Collator('es', { sensitivity: 'base' })

// "hace 5 min", "ayer", "12 oct 2026"…
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
export function ago(ms) {
  if (!ms) return 'Nunca'
  const min = Math.round((Date.now() - ms) / 60_000)
  if (min < 1) return 'Ahora'
  if (min < 60) return rtf.format(-min, 'minute')
  if (min < 24 * 60) return rtf.format(-Math.round(min / 60), 'hour')
  if (min < 7 * 24 * 60) return rtf.format(-Math.round(min / 1440), 'day')
  return new Date(ms).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}
const fullDate = (ms) => (ms ? new Date(ms).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' }) : 'Nunca')

function License({ user }) {
  if (user.exempt) return <span className="muted">Sin límite</span>
  return (
    <span className="license-cell">
      <span>{user.licenseUntil ? `Vence ${dayLabel(user.licenseUntil)}` : 'Sin vencimiento'}</span>
      <small>{user.dailyLimit == null ? 'Consultas sin límite' : `${user.usedToday} de ${user.dailyLimit} hoy`}</small>
    </span>
  )
}

// Círculo con iniciales; el color sale del nombre, así cada persona conserva el suyo.
export function Avatar({ user }) {
  // Inicial del nombre + inicial del apellido ("María José López" → ML).
  const initials = user.firstName ? ((user.firstName[0] ?? '') + (user.lastName?.[0] ?? '')).toUpperCase() : user.username.slice(0, 2).toUpperCase()
  const hue = [...user.username].reduce((h, c) => h + c.charCodeAt(0), 0) % 5
  return (
    <span className={`avatar avatar-${hue + 1}`} aria-hidden="true">
      {initials}
    </span>
  )
}

export default function AdminUsers() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('todos')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState(null) // null | 'new' | username
  const [toast, setToast] = useState(null)
  const [tableEl, setTableEl] = useState(null)
  const pageSize = useFitRows(tableEl)

  const load = () =>
    admin
      .listUsers()
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e) => setError(e.message))

  useEffect(() => {
    load()
  }, [])
  useEffect(() => setPage(0), [search, filter])

  // Tras una acción: aviso, recarga y (si se pide) cierra el panel.
  const done = (text, close = true) => {
    if (close) {
      setEditing(null)
      setToast({ type: 'ok', text })
    }
    return load()
  }

  if (error) return <p className="error">{error}</p>
  if (!data) return <div className="card table-fixed is-loading" aria-busy="true" />

  const q = search.trim().toLowerCase()
  const active = FILTERS.find((f) => f.value === filter)
  // Busca en el nombre normalizado (nombres y apellidos) y además en usuario, correo y rol, sin
  // importar acentos ni el orden de las palabras; ordena por apellido.
  const users = data.users
    .filter(active.test)
    .filter((u) => !q || matchesSearch(normalizeText(`${u.normalizedName} ${u.username} ${u.email ?? ''} ${u.role}`), q))
    .sort((a, b) => byName.compare(a.lastName || a.firstName || a.username, b.lastName || b.firstName || b.username) || byName.compare(a.firstName ?? '', b.firstName ?? ''))
  const pages = Math.max(1, Math.ceil(users.length / pageSize))
  const at = Math.min(page, pages - 1) // si la ventana creció y sobran páginas
  const shown = users.slice(at * pageSize, (at + 1) * pageSize)
  const current = data.users.find((u) => u.username === editing)

  return (
    <section className="card admin-card">
      <div className="admin-bar">
        <label className="search-field">
          <Icon name="search" size={16} />
          <input className="input" type="search" placeholder="Buscar" aria-label="Buscar usuarios" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {data.canEdit && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            <Icon name="plus" size={16} />
            Nuevo
          </button>
        )}
        <div className="pills" role="group" aria-label="Filtrar por estado">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={f.value === filter} onClick={() => setFilter(f.value)}>
              {f.label}
              <span className="pill-count">{data.users.filter(f.test).length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="table-fixed" ref={setTableEl} style={{ '--rows': pageSize, '--row-h': `${ROW_H}px`, '--head-h': `${HEAD_H}px` }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Usuario</th>
              <th className="hide-sm">Rol</th>
              <th>Estado</th>
              <th className="hide-sm">Licencia</th>
              <th className="hide-md">Último acceso</th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.username} className={data.canEdit ? 'is-clickable' : undefined} onClick={data.canEdit ? () => setEditing(u.username) : undefined}>
                <td>
                  <span className="user-cell">
                    <Avatar user={u} />
                    <span>
                      {data.canEdit ? (
                        <button type="button" className="row-link" onClick={() => setEditing(u.username)}>
                          {u.displayName || u.username}
                        </button>
                      ) : (
                        <strong>{u.displayName || u.username}</strong>
                      )}
                      <small>
                        {u.username}
                        <span className="show-sm"> · {u.role}</span>
                        {u.isSelf && ' · tú'}
                      </small>
                    </span>
                  </span>
                </td>
                <td className="hide-sm">{u.role}</td>
                <td>
                  <Status status={u.status} />
                </td>
                <td className="hide-sm">
                  <License user={u} />
                </td>
                <td className="hide-md muted" title={fullDate(u.lastLoginAt)}>
                  {ago(u.lastLoginAt)}
                </td>
                <td className="row-chevron">{data.canEdit && <Icon name="chevron-right" size={16} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <div className="table-empty">
            <Icon name={q ? 'search' : 'users'} size={28} />
            <p>{q ? 'Sin resultados' : 'No hay usuarios aquí'}</p>
          </div>
        )}
      </div>

      <footer className="table-foot">
        <span className="muted">{users.length ? `${at * pageSize + 1}–${at * pageSize + shown.length} de ${users.length}` : '0 usuarios'}</span>
        <div className="pager">
          <button type="button" className="icon-btn" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="Página anterior">
            <Icon name="chevron-left" size={18} />
          </button>
          <button type="button" className="icon-btn" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="Página siguiente">
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      </footer>

      {editing === 'new' && <NewUser roles={data.roles} defaults={data.defaults} taken={new Set(data.users.map((u) => u.username))} onDone={done} onClose={() => setEditing(null)} />}
      {current && <EditUser key={current.username} user={current} roles={data.roles} onDone={done} onClose={() => setEditing(null)} />}
      <Flash toast flash={toast} onClose={() => setToast(null)} />
    </section>
  )
}

// Nombres (obligatorio) y apellidos (ambos en un campo, opcional).
function NameFields({ form, onChange, autoFocus }) {
  return (
    <div className="form-pair">
      <label className="field">
        <span>Nombres</span>
        <input className="input" required autoFocus={autoFocus} autoComplete="off" maxLength={100} value={form.firstName} onChange={onChange('firstName')} />
      </label>
      <label className="field">
        <span>
          Apellidos <em>opcional</em>
        </span>
        <input className="input" autoComplete="off" maxLength={100} value={form.lastName} onChange={onChange('lastName')} />
      </label>
    </div>
  )
}

// Envía y marca "ocupado" mientras espera; el error se muestra dentro del panel.
function useAction() {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const run = async (fn) => {
    setBusy(true)
    setNotice(null)
    try {
      await fn()
    } catch (e) {
      setNotice({ type: 'error', text: e.message })
    } finally {
      setBusy(false)
    }
  }
  return { busy, run, notice, setNotice }
}

// `taken`: usuarios que ya existen (también eliminados), para que la sugerencia no se repita.
function NewUser({ roles, defaults, taken, onDone, onClose }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', username: '', email: '', role: roles.find((r) => r.name === 'lector')?.name ?? roles[0]?.name ?? '', password: '' })
  const [license, setLicense] = useState({ licenseUntil: defaults.licenseUntil ?? '', dailyLimit: defaults.dailyLimit == null ? '' : String(defaults.dailyLimit) })
  const [typedUsername, setTypedUsername] = useState(false) // el admin lo escribió: ya no se sugiere
  const { busy, run, notice, setNotice } = useAction()
  const set = (k) => (e) => setForm({ ...form, [k]: typeof e === 'string' ? e : e.target.value })
  const exempt = isSystemRole(roles, form.role)

  // Mientras el admin no escriba el usuario, se sugiere a partir de nombres y apellidos.
  const setName = (k) => (e) => {
    const next = { ...form, [k]: e.target.value }
    if (!typedUsername) next.username = suggestUsername(next.firstName, next.lastName, taken)
    setForm(next)
  }
  const setUsername = (e) => {
    setTypedUsername(e.target.value !== '') // si lo borra, se vuelve a sugerir
    setForm({ ...form, username: e.target.value || suggestUsername(form.firstName, form.lastName, taken) })
  }

  const submit = (e) => {
    e.preventDefault()
    run(async () => onDone((await admin.createUser({ ...form, ...(exempt ? {} : license) })).message))
  }

  return (
    <Drawer
      title="Nuevo usuario"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="new-user" className="btn btn-primary" disabled={busy || !form.firstName.trim() || !form.username || !form.password}>
            {busy ? 'Creando…' : 'Crear'}
          </button>
        </>
      }
    >
      <Flash flash={notice} onClose={() => setNotice(null)} />
      <form id="new-user" className="drawer-form" onSubmit={submit}>
        <NameFields form={form} onChange={setName} autoFocus />
        <label className="field">
          <span>Usuario</span>
          <input className="input" required autoCapitalize="none" spellCheck={false} maxLength={50} value={form.username} onChange={setUsername} />
          {!typedUsername && form.username && <small className="field-hint">Sugerido a partir del nombre; puedes cambiarlo</small>}
        </label>
        <label className="field">
          <span>
            Correo <em>opcional</em>
          </span>
          <input className="input" type="email" autoCapitalize="none" spellCheck={false} maxLength={254} value={form.email} onChange={set('email')} />
        </label>
        <label className="field">
          <span>Rol</span>
          <select className="select" value={form.role} onChange={set('role')}>
            {roleOptions(roles)}
          </select>
        </label>
        <PasswordInput label="Contraseña" autoComplete="new-password" value={form.password} onChange={set('password')} hint="Mínimo 8 caracteres" />
        <h3 className="form-section">Licencia</h3>
        <LicenseFields value={license} onChange={setLicense} exempt={exempt} />
      </form>
    </Drawer>
  )
}

function EditUser({ user, roles, onDone, onClose }) {
  const [form, setForm] = useState({
    username: user.username,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    email: user.email ?? '',
    role: user.role,
    active: user.status !== 'deshabilitado',
  })
  const initialLicense = { licenseUntil: user.licenseUntil ?? '', dailyLimit: user.dailyLimit == null ? '' : String(user.dailyLimit) }
  const [license, setLicense] = useState(initialLicense)
  const exempt = isSystemRole(roles, form.role)
  const [password, setPassword] = useState(null) // null = campo cerrado
  const [code, setCode] = useState(null)
  const { busy, run, notice, setNotice } = useAction()
  const [confirm, confirmDialog] = useConfirm()
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const deleted = user.status === 'eliminado'

  // Solo se manda lo que cambió.
  const changes = {}
  if (form.username.trim().toLowerCase() !== user.username) changes.newUsername = form.username
  if (form.firstName !== (user.firstName ?? '')) changes.firstName = form.firstName
  if (form.lastName !== (user.lastName ?? '')) changes.lastName = form.lastName
  if (form.email !== (user.email ?? '')) changes.email = form.email
  if (form.role !== user.role) changes.role = form.role
  if (form.active !== (user.status !== 'deshabilitado')) changes.active = form.active
  if (!exempt && license.licenseUntil !== initialLicense.licenseUntil) changes.licenseUntil = license.licenseUntil
  if (!exempt && license.dailyLimit !== initialLicense.dailyLimit) changes.dailyLimit = license.dailyLimit
  const dirty = Object.keys(changes).length > 0

  const act = (fn) => run(async () => onDone((await fn(user.username)).message))
  const save = (e) => {
    e.preventDefault()
    run(async () => onDone((await admin.updateUser({ username: user.username, ...changes })).message))
  }
  const savePassword = () =>
    run(async () => {
      await admin.setUserPassword(user.username, password)
      setPassword(null)
      setNotice({ type: 'ok', text: 'Contraseña cambiada' })
      await onDone(null, false)
    })
  const newCode = async () => {
    if (user.hasRecoveryCode && !(await confirm({ title: '¿Generar otro código?', message: 'El actual dejará de servir.', confirmLabel: 'Generar' }))) return
    run(async () => {
      setCode((await admin.userRecoveryCode(user.username)).code)
      await onDone(null, false)
    })
  }
  const remove = async () => {
    if (await confirm({ title: `¿Eliminar a ${user.displayName || user.username}?`, message: 'No podrá entrar. Podrás restaurarla.', confirmLabel: 'Eliminar', danger: true })) act(admin.deleteUser)
  }

  const head = (
    <div className="drawer-user">
      <Avatar user={user} />
      <span>
        {user.username}
        {user.isSelf && ' · tú'}
      </span>
      <Status status={user.status} />
    </div>
  )

  if (deleted) {
    return (
      <Drawer
        title={user.displayName || user.username}
        subtitle={head}
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(admin.restoreUser)}>
            <Icon name="undo" size={16} />
            Restaurar
          </button>
        }
      >
        <Flash flash={notice} onClose={() => setNotice(null)} />
        <p className="drawer-note">Eliminada el {fullDate(user.deletedAt)}. Al restaurarla vuelve con su rol y contraseña.</p>
      </Drawer>
    )
  }

  return (
    <Drawer
      title={user.displayName || user.username}
      subtitle={head}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="edit-user" className="btn btn-primary" disabled={busy || !dirty || !form.username.trim() || !form.firstName.trim()}>
            Guardar
          </button>
        </>
      }
    >
      <Flash flash={notice} onClose={() => setNotice(null)} />

      <form id="edit-user" className="drawer-form" onSubmit={save}>
        <NameFields form={form} onChange={set} />
        <label className="field">
          <span>Usuario</span>
          <input className="input" required autoCapitalize="none" spellCheck={false} maxLength={50} value={form.username} onChange={set('username')} />
          {changes.newUsername && <small className="field-hint">Entrará con «{form.username.trim().toLowerCase()}» en lugar de «{user.username}»</small>}
        </label>
        <label className="field">
          <span>
            Correo <em>opcional</em>
          </span>
          <input className="input" type="email" autoCapitalize="none" spellCheck={false} maxLength={254} value={form.email} onChange={set('email')} />
        </label>
        <label className="field">
          <span>Rol</span>
          <select className="select" value={form.role} onChange={set('role')} disabled={user.isSelf} title={user.isSelf ? 'No puedes cambiar tu propio rol' : undefined}>
            {roleOptions(roles)}
          </select>
        </label>
        <label className="switch-field">
          <span>
            Puede entrar
            <small>{form.active ? 'Cuenta habilitada' : 'Cuenta deshabilitada'}</small>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={form.active} onChange={set('active')} disabled={user.isSelf} />
        </label>
        <h3 className="form-section">Licencia</h3>
        <LicenseFields value={license} onChange={setLicense} exempt={exempt} usedToday={user.dailyLimit == null ? null : user.usedToday} />
      </form>

      <div className="drawer-section">
        <h3>Acceso</h3>
        <div className="setting-row">
          <span>
            Contraseña
            <small>Cierra sus sesiones abiertas</small>
          </span>
          {password === null && (
            <button type="button" className="btn btn-sm" onClick={() => setPassword('')}>
              Cambiar
            </button>
          )}
        </div>
        {password !== null && (
          <div className="setting-expand">
            <PasswordInput label="Nueva contraseña" autoComplete="new-password" autoFocus value={password} onChange={setPassword} hint="Mínimo 8 caracteres" />
            <div className="admin-actions">
              <button type="button" className="btn btn-sm" onClick={() => setPassword(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-sm btn-primary" disabled={busy || !password} onClick={savePassword}>
                Guardar contraseña
              </button>
            </div>
          </div>
        )}

        <div className="setting-row">
          <span>
            Código de recuperación
            <small>{user.hasRecoveryCode ? 'Ya tiene uno' : 'Aún no tiene'}</small>
          </span>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={newCode}>
            <Icon name="key" size={14} />
            Generar
          </button>
        </div>
        {code && (
          <output className="recovery-code" aria-label="Código de recuperación">
            {code}
          </output>
        )}

        {user.status === 'bloqueado' && (
          <div className="setting-row">
            <span>
              Bloqueada
              <small>Por intentos fallidos</small>
            </span>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(admin.unlockUser)}>
              <Icon name="lock" size={14} />
              Desbloquear
            </button>
          </div>
        )}

        <p className="muted drawer-meta">Último acceso: {fullDate(user.lastLoginAt)}</p>
      </div>

      {!user.isSelf && (
        <button type="button" className="danger-link" disabled={busy} onClick={remove}>
          <Icon name="trash" size={15} />
          Eliminar usuario
        </button>
      )}
      {confirmDialog}
    </Drawer>
  )
}
