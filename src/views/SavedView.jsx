import { useState } from 'react'
import { useConfirm, usePrompt } from '../components/Dialog.jsx'
import Icon from '../components/Icon.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { matchesSearch, normalizeText } from '../utils/names.js'
import { KINDS, deleteQuery, describe, markOpened, renameQuery, useSavedQueries } from '../api/savedQueries.js'
import { timeAgo } from '../utils/time.js'

// "Mis consultas": los análisis que la persona guardó con "☆ Guardar". Al tocar uno se abre en su
// pantalla con todo ya elegido y datos frescos (onOpen). Solo se muestran los tipos cuya pantalla
// puede ver su rol.
export default function SavedView({ user, onOpen }) {
  const { items, error } = useSavedQueries()
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('todas')
  const [prompt, promptDialog] = usePrompt()
  const [confirm, confirmDialog] = useConfirm()

  const kinds = Object.entries(KINDS).filter(([, k]) => user.permissions.includes(k.permission))
  const visible = (items ?? []).filter((q) => kinds.some(([id]) => id === q.kind))
  const shown = visible.filter((q) => (kind === 'todas' || q.kind === kind) && (!search.trim() || matchesSearch(normalizeText(`${q.name} ${describe(q)}`), search)))

  const open = (q) => {
    markOpened(q.id)
    onOpen(q)
  }
  const rename = (q) => prompt({ title: 'Cambiar nombre', label: 'Nombre', value: q.name, onSubmit: (name) => renameQuery(q.id, name) })
  const remove = async (q) => {
    if (await confirm({ title: `¿Borrar «${q.name}»?`, confirmLabel: 'Borrar', danger: true })) await deleteQuery(q.id).catch(() => {})
  }

  return (
    <div className="page">
      <PageHeader title="Mis consultas" />
      {error && <p className="error">{error}</p>}

      <section className="card admin-card">
        <div className="admin-bar">
          <label className="search-field">
            <Icon name="search" size={16} />
            <input className="input" type="search" placeholder="Buscar" aria-label="Buscar en mis consultas" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <span />
          {kinds.length > 1 && (
            <div className="pills" role="group" aria-label="Filtrar por tipo">
              <button type="button" aria-pressed={kind === 'todas'} onClick={() => setKind('todas')}>
                Todas <span className="pill-count">{visible.length}</span>
              </button>
              {kinds.map(([id, k]) => (
                <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
                  {k.label} <span className="pill-count">{visible.filter((q) => q.kind === id).length}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {items === null ? (
          <div className="request-empty" aria-busy="true" />
        ) : shown.length ? (
          <ul className="saved-list">
            {shown.map((q) => (
              <li key={q.id} className="saved-item">
                <button type="button" className="saved-open" onClick={() => open(q)}>
                  <span className="saved-icon" aria-hidden="true">
                    <Icon name={KINDS[q.kind].icon} size={18} />
                  </span>
                  <span className="saved-text">
                    <strong>{q.name}</strong>
                    <small>
                      {KINDS[q.kind].label} · {describe(q)}
                    </small>
                  </span>
                  <small className="saved-when">{q.openedAt ? `Abierta ${timeAgo(new Date(q.openedAt))}` : `Guardada ${timeAgo(new Date(q.createdAt))}`}</small>
                </button>
                <button type="button" className="icon-btn" onClick={() => rename(q)} aria-label={`Cambiar nombre de ${q.name}`} title="Cambiar nombre">
                  <Icon name="edit" size={16} />
                </button>
                <button type="button" className="icon-btn" onClick={() => remove(q)} aria-label={`Borrar ${q.name}`} title="Borrar">
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="request-empty">
            <Icon name={visible.length ? 'search' : 'star'} size={28} />
            <p>{visible.length ? 'Sin resultados' : 'Aún no guardas consultas'}</p>
            {!visible.length && <small>Usa ☆ Guardar en Analizar tema, Qué busca la gente, Por estado o Comparar términos.</small>}
          </div>
        )}
      </section>
      {promptDialog}
      {confirmDialog}
    </div>
  )
}
