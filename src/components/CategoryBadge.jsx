import { useState } from 'react'
import { CATEGORIES, categoryLabel, classifyTopic } from '../lib/categories.js'
import { setTopicCategory } from '../api/categoryApi.js'
import Icon from './Icon.jsx'

/**
 * Etiqueta con la categoría de un tema. Con `canEdit` (permiso categorias.administrar) se puede
 * corregir: un selector que guarda la corrección para todos ("Automática" vuelve a la regla).
 *   info: { category, matched, manual } (lib/categoryApi.js → topicCategory, o lo que manda el servidor)
 */
// iconOnly: solo el lápiz (en listas donde la categoría ya se sabe, p. ej. dentro de una categoría).
export default function CategoryBadge({ title, info, canEdit, onChanged, iconOnly = false }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!info) return null
  const why = info.manual ? 'Corregida a mano' : info.matched?.length ? `Por: ${info.matched.join(', ')}` : 'Sin palabras clave: "Otros"'

  if (editing) {
    return (
      <span className="cat-edit">
        <select
          className="select select-sm"
          autoFocus
          disabled={busy}
          aria-label={`Categoría de ${title}`}
          defaultValue={info.manual ? info.category : ''}
          onChange={async (e) => {
            setBusy(true)
            setError(null)
            try {
              await setTopicCategory(title, e.target.value || null)
              setEditing(false)
              onChanged?.()
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }}
          onBlur={() => !busy && setEditing(false)}
          onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        >
          <option value="">Automática ({categoryLabel(info.manual ? classifyTopic(title).category : info.category)})</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        {error && <span className="export-error">{error}</span>}
      </span>
    )
  }

  const body = (
    <>
      {categoryLabel(info.category)}
      {info.manual && <Icon name="check" size={11} />}
      {canEdit && <Icon name="edit" size={11} />}
    </>
  )
  if (iconOnly && canEdit) {
    return (
      <button type="button" className="icon-btn cat-edit-btn" title={`Cambiar categoría · ${why}`} aria-label={`Cambiar la categoría de ${title}`} onClick={() => setEditing(true)}>
        <Icon name="edit" size={13} />
      </button>
    )
  }
  return canEdit ? (
    <button type="button" className={`badge cat cat-${info.category}`} title={`${why} · Toca para corregir`} onClick={() => setEditing(true)}>
      {body}
    </button>
  ) : (
    <span className={`badge cat cat-${info.category}`} title={why}>
      {body}
    </span>
  )
}
