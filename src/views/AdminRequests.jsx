import { useEffect, useState } from 'react'
import { LicenseFields, dayLabel, isSystemRole, roleOptions } from '../components/AccessFields.jsx'
import { useConfirm } from '../components/Dialog.jsx'
import Icon from '../components/Icon.jsx'
import { Flash } from '../components/ui.jsx'
import * as admin from '../api/admin.js'
import { Avatar, ago } from './AdminUsers.jsx'

// Pestaña "Solicitudes": las cuentas pedidas desde "Solicitar una cuenta". Cada una se aprueba
// eligiendo rol, vigencia y consultas por día (con los valores por omisión ya puestos) o se
// rechaza. Las rechazadas no se borran: quedan en su propia lista, donde se pueden aprobar
// después o borrar del todo.

export default function AdminRequests() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [view, setView] = useState('pending') // 'pending' | 'rejected'
  const [toast, setToast] = useState(null)

  const load = () =>
    admin
      .listRequests()
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e) => setError(e.message))

  useEffect(() => {
    load()
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!data) return <div className="card table-fixed is-loading" aria-busy="true" />

  const done = (text) => {
    setToast({ type: 'ok', text })
    return load()
  }
  const list = view === 'pending' ? data.pending : data.rejected

  return (
    <section className="card admin-card">
      <div className="admin-bar">
        <div className="pills" role="group" aria-label="Solicitudes">
          <button type="button" aria-pressed={view === 'pending'} onClick={() => setView('pending')}>
            Pendientes <span className="pill-count">{data.pending.length}</span>
          </button>
          <button type="button" aria-pressed={view === 'rejected'} onClick={() => setView('rejected')}>
            Rechazadas <span className="pill-count">{data.rejected.length}</span>
          </button>
        </div>
      </div>

      {list.length ? (
        <ul className="request-list">
          {list.map((r) => (
            <RequestItem key={r.username} request={r} roles={data.roles} defaults={data.defaults} canEdit={data.canEdit} onDone={done} />
          ))}
        </ul>
      ) : (
        <div className="request-empty">
          <Icon name={view === 'pending' ? 'check' : 'users'} size={28} />
          <p>{view === 'pending' ? 'No hay solicitudes pendientes' : 'No hay solicitudes rechazadas'}</p>
        </div>
      )}
      <Flash toast flash={toast} onClose={() => setToast(null)} />
    </section>
  )
}

const toForm = (d) => ({ licenseUntil: d.licenseUntil ?? '', dailyLimit: d.dailyLimit == null ? '' : String(d.dailyLimit) })

function RequestItem({ request: r, roles, defaults, canEdit, onDone }) {
  const [role, setRole] = useState(roles.some((x) => x.name === defaults.role) ? defaults.role : (roles[0]?.name ?? ''))
  const [license, setLicense] = useState(toForm(defaults))
  const [editing, setEditing] = useState(false) // mostrar los campos de licencia
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirm, confirmDialog] = useConfirm()
  const exempt = isSystemRole(roles, role)
  const rejected = r.status === 'rechazado'

  const run = async (fn) => {
    setBusy(true)
    setNotice(null)
    try {
      await onDone((await fn()).message)
    } catch (e) {
      setNotice({ type: 'error', text: e.message })
      setBusy(false)
    }
  }
  const approve = () => run(() => admin.approveRequest({ username: r.username, role, ...(exempt ? {} : license) }))
  const reject = async () => {
    if (await confirm({ title: `¿Rechazar a ${r.displayName || r.username}?`, message: 'No podrá entrar. Podrás aprobarla después.', confirmLabel: 'Rechazar', danger: true })) {
      run(() => admin.rejectRequest(r.username))
    }
  }
  const remove = async () => {
    if (await confirm({ title: '¿Borrar la solicitud?', message: 'Se borra del todo y su usuario queda libre.', confirmLabel: 'Borrar', danger: true })) {
      run(() => admin.deleteRequest(r.username))
    }
  }

  const accessSummary = exempt
    ? 'Sin vencimiento ni límite'
    : `${license.licenseUntil ? `Vence ${dayLabel(license.licenseUntil)}` : 'Sin vencimiento'} · ${license.dailyLimit ? `${license.dailyLimit} consultas/día` : 'Sin límite de consultas'}`

  return (
    <li className="request">
      <div className="request-who">
        <Avatar user={r} />
        <span>
          <strong>{r.displayName || r.username}</strong>
          <small>
            {r.username}
            {r.email && ` · ${r.email}`}
          </small>
          <small>
            {rejected ? `Rechazada ${ago(r.rejectedAt).toLowerCase()}${r.reviewedBy ? ` por ${r.reviewedBy}` : ''}` : `Pidió acceso ${ago(r.requestedAt).toLowerCase()}`}
            {r.status === 'sin confirmar correo' && ' · aún no confirma su correo'}
          </small>
        </span>
      </div>

      {canEdit && (
        <div className="request-review">
          <label className="field">
            <span>Rol</span>
            <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
              {roleOptions(roles)}
            </select>
          </label>
          <div className="field">
            <span>Acceso</span>
            {editing ? (
              <div className="request-license">
                <LicenseFields value={license} onChange={setLicense} exempt={exempt} />
              </div>
            ) : (
              <span className="request-access">
                {accessSummary}
                {!exempt && (
                  <button type="button" className="link-btn" onClick={() => setEditing(true)}>
                    Cambiar
                  </button>
                )}
              </span>
            )}
          </div>
          <Flash flash={notice} onClose={() => setNotice(null)} />
          <div className="request-actions">
            {rejected ? (
              <button type="button" className="danger-link" disabled={busy} onClick={remove}>
                <Icon name="trash" size={15} />
                Borrar
              </button>
            ) : (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={reject}>
                Rechazar
              </button>
            )}
            <button type="button" className="btn btn-primary" disabled={busy || !role} onClick={approve}>
              <Icon name="check" size={16} />
              Aprobar
            </button>
          </div>
        </div>
      )}
      {confirmDialog}
    </li>
  )
}
