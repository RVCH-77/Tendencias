import { useEffect, useState } from 'react'
import { SOURCES } from '../lib/sources/index.js'
import { timeAgo } from '../utils/time.js'
import Icon, { SourceIcon } from './Icon.jsx'
import { Tip } from './ui.jsx'

// Cuenta regresiva cuando una fuente limita consultas; al llegar a 0 reintenta sola.
function RateLimitCountdown({ seconds, onDone }) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    if (left <= 0) {
      onDone?.()
      return
    }
    const t = setTimeout(() => setLeft((l) => l - 1), 1000)
    return () => clearTimeout(t)
  }, [left, onDone])
  return (
    <div className="state">
      <Icon name="clock" size={22} />
      <strong>Reintento en {left} s</strong>
    </div>
  )
}

function Skeleton({ rows = 5 }) {
  return (
    <div className="skeleton" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span style={{ width: `${70 - i * 8}%` }} />
          <span style={{ width: `${40 - i * 4}%` }} />
        </div>
      ))}
    </div>
  )
}

/**
 * Tarjeta de una fuente: encabezado con ícono, estados de carga/error y pie con la hora
 * del dato. `state` es lo que devuelve useAsync: { data, error, loading, reload }.
 * `note` es una etiqueta corta junto al subtítulo (p. ej. "Solo actual" cuando la fuente
 * no permite filtrar por periodo) y `noteTip` su explicación (globo al tocarla o pasar el mouse).
 * `icon` y `href` cambian el logo y el enlace de la tarjeta (p. ej. cada red social).
 * Sin `state`, la tarjeta solo muestra `children` (que manejan su propia carga) y el pie
 * usa `updated` y `reload`.
 */
export default function SourceCard({
  id,
  title,
  subtitle,
  note,
  noteTip = 'Esta fuente no permite elegir periodo: muestra lo más reciente.',
  icon,
  href,
  state,
  updated,
  reload: reloadProp,
  actions,
  span = 1,
  children,
}) {
  const s = SOURCES[id]
  const { data, error, loading } = state ?? {}
  const reload = state?.reload ?? reloadProp
  let body
  if (error && !data) {
    body =
      error.name === 'RateLimitError' ? (
        <RateLimitCountdown seconds={error.retryAfter} onDone={reload} />
      ) : (
        <div className="state">
          <Icon name="info" size={22} />
          <strong>No se pudo cargar</strong>
          <span>{error.message}</span>
          {reload && (
            <button className="btn btn-sm" type="button" onClick={reload}>
              Reintentar
            </button>
          )}
        </div>
      )
  } else if (!data && state) body = <Skeleton />
  else body = children

  return (
    <section className={`src-card span-${span}${error && !data ? ' is-error' : ''}`} style={{ '--src': s.color }}>
      <header className="src-head">
        <SourceIcon id={id} path={icon} />
        <div className="src-title">
          <h3>{title ?? s.name}</h3>
          {(subtitle || note) && (
            <p>
              {subtitle}
              {note && (
                <Tip tip={noteTip} className="badge badge-note">
                  {note}
                </Tip>
              )}
            </p>
          )}
        </div>
        <div className="src-actions">
          {actions}
          <a className="icon-btn" href={href ?? s.home} target="_blank" rel="noreferrer" aria-label={`Abrir ${s.name}`} title={`Abrir ${s.name}`}>
            <Icon name="external" size={16} />
          </a>
        </div>
      </header>
      <div className={`src-body${loading && data ? ' is-loading' : ''}`}>{body}</div>
      {(updated || reload) && (state ? data : true) && (
        <footer className="src-foot">
          {updated && (
            <span>
              <Icon name="clock" size={13} /> Actualizado {timeAgo(updated)}
            </span>
          )}
          {reload && (
            <button className="icon-btn" type="button" onClick={reload} aria-label="Actualizar" title="Actualizar">
              <Icon name="refresh" size={14} />
            </button>
          )}
        </footer>
      )}
    </section>
  )
}
