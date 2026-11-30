import { useEffect, useState } from 'react'
import { useConfirm } from '../components/Dialog.jsx'
import Icon from '../components/Icon.jsx'
import { Flash } from '../components/ui.jsx'
import * as admin from '../lib/admin.js'

// Pestaña "Roles": a la izquierda los roles, a la derecha el elegido con sus permisos. El rol de
// sistema (admin) siempre tiene todos: solo se le cambia la descripción.

export default function AdminRoles() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null) // nombre del rol | 'new'
  const [toast, setToast] = useState(null)

  const load = () =>
    admin
      .listRoles()
      .then((d) => {
        setData(d)
        setError(null)
        return d
      })
      .catch((e) => setError(e.message))

  useEffect(() => {
    load().then((d) => d && setSelected((s) => s ?? d.roles[0]?.name ?? null))
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!data) return <div className="card table-fixed is-loading" aria-busy="true" />

  const role = data.roles.find((r) => r.name === selected)
  const done = async (text, next) => {
    setToast({ type: 'ok', text })
    await load()
    setSelected(next)
  }

  return (
    <div className="admin-roles">
      <section className="card role-panel">
        <ul className="role-list">
          {data.roles.map((r) => (
            <li key={r.name}>
              <button type="button" aria-pressed={r.name === selected} onClick={() => setSelected(r.name)}>
                <strong>{r.name}</strong>
                <small>
                  {r.users} {r.users === 1 ? 'usuario' : 'usuarios'}
                </small>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-block" onClick={() => setSelected('new')}>
          <Icon name="plus" size={16} />
          Nuevo rol
        </button>
      </section>

      {selected === 'new' && <RoleForm key="new" permissions={data.permissions} onDone={done} onCancel={() => setSelected(data.roles[0]?.name ?? null)} />}
      {role && <RoleForm key={role.name} role={role} permissions={data.permissions} onDone={done} />}
      <Flash toast flash={toast} onClose={() => setToast(null)} />
    </div>
  )
}

function RoleForm({ role, permissions, onDone, onCancel }) {
  const isNew = !role
  const [name, setName] = useState('')
  const [description, setDescription] = useState(role?.description ?? '')
  const [granted, setGranted] = useState(() => new Set(role ? (role.isSystem ? permissions.map((p) => p.code) : role.permissions) : ['datos.consultar']))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirm, confirmDialog] = useConfirm()

  const toggle = (code) => {
    const next = new Set(granted)
    next.has(code) ? next.delete(code) : next.add(code)
    setGranted(next)
  }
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

  const roleName = isNew ? name.trim().toLowerCase() : role.name
  const save = (e) => {
    e.preventDefault()
    const payload = { name: roleName, description, permissions: [...granted] }
    run(async () => onDone((isNew ? await admin.createRole(payload) : await admin.updateRole(payload)).message, roleName))
  }
  const remove = async () => {
    if (await confirm({ title: `¿Borrar el rol «${role.name}»?`, confirmLabel: 'Borrar', danger: true })) run(async () => onDone((await admin.deleteRole(role.name)).message, null))
  }

  // Sin "datos.consultar" las pantallas cargan, pero vacías.
  const noData = !granted.has('datos.consultar') && [...granted].some((c) => c.endsWith('.ver') && !c.startsWith('usuarios'))

  return (
    <section className="card role-editor">
      <form className="drawer-form" onSubmit={save}>
        <header className="role-head">
          {isNew ? (
            <label className="field">
              <span>Nombre del rol</span>
              <input className="input" required autoFocus autoCapitalize="none" spellCheck={false} maxLength={30} placeholder="p. ej. soporte" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          ) : (
            <h2>
              {role.name}
              {role.isSystem && <span className="badge">sistema</span>}
            </h2>
          )}
          <label className="field">
            <span>Descripción</span>
            <input className="input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </header>

        <Flash flash={notice} onClose={() => setNotice(null)} />

        <fieldset className="perm-list" disabled={role?.isSystem}>
          <legend>Permisos{role?.isSystem && ' · siempre todos'}</legend>
          {permissions.map((p) => (
            <label key={p.code} className="switch-field">
              <span>{p.description}</span>
              <input type="checkbox" role="switch" className="switch" checked={granted.has(p.code)} onChange={() => toggle(p.code)} />
            </label>
          ))}
        </fieldset>
        {noData && <p className="field-hint warn">Activa «Consultar las fuentes de datos» o sus pantallas se verán vacías.</p>}

        <div className="admin-actions role-actions">
          {!isNew && !role.isSystem && (
            <button
              type="button"
              className="danger-link"
              disabled={busy || role.users > 0}
              title={role.users > 0 ? 'Tiene usuarios: asígnales otro rol primero' : undefined}
              onClick={remove}
            >
              <Icon name="trash" size={15} />
              Borrar rol
            </button>
          )}
          <span className="spacer" />
          {isNew && (
            <button type="button" className="btn" onClick={onCancel}>
              Cancelar
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy || !granted.size || (isNew && !name.trim())}>
            {isNew ? 'Crear rol' : 'Guardar'}
          </button>
        </div>
      </form>
      {confirmDialog}
    </section>
  )
}
