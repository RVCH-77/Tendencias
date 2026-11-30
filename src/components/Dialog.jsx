import { useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon.jsx'

// Ventanas sobre la página con <dialog> nativo: atrapa el foco, Esc cierra y el resto de la
// página queda inactiva. Se montan solo mientras están abiertas (así su estado empieza limpio).

function useModal(onClose) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => dialog.open && dialog.close()
  }, [])
  return {
    ref,
    onCancel: (e) => {
      e.preventDefault() // Esc: lo cierra React, no el navegador
      onClose()
    },
    // Clic en el fondo oscuro (fuera del contenido) = cerrar.
    onClick: (e) => e.target === ref.current && onClose(),
  }
}

// Panel lateral (a pantalla completa en el celular) con encabezado, contenido y pie fijo.
export function Drawer({ title, subtitle, onClose, children, footer }) {
  const modal = useModal(onClose)
  const id = useId()
  return (
    <dialog {...modal} className="drawer" aria-labelledby={id}>
      <div className="drawer-inner">
        <header className="drawer-head">
          <div>
            <h2 id={id}>{title}</h2>
            {subtitle}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </div>
    </dialog>
  )
}

// Panel que sube desde abajo (menú "Más" en el celular). Toca fuera, Esc o la ✕ para cerrar.
export function Sheet({ title, onClose, children }) {
  const modal = useModal(onClose)
  const id = useId()
  return (
    <dialog {...modal} className="sheet" aria-labelledby={id}>
      <div className="sheet-inner">
        <header className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <Icon name="close" size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

function ConfirmDialog({ title, message, confirmLabel = 'Confirmar', danger = false, onClose }) {
  const modal = useModal(() => onClose(false))
  const id = useId()
  return (
    <dialog {...modal} className="confirm" aria-labelledby={id}>
      <div className="confirm-inner">
        <h2 id={id}>{title}</h2>
        {message && <p>{message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={() => onClose(false)}>
            Cancelar
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={() => onClose(true)} autoFocus>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}

// Pide un texto (p. ej. el nombre al guardar una consulta). `onSubmit(valor)` puede fallar: el
// mensaje se muestra dentro del diálogo y no se cierra.
function PromptDialog({ title, label, value: initial = '', confirmLabel = 'Guardar', maxLength = 100, onSubmit, onClose }) {
  const modal = useModal(onClose)
  const id = useId()
  const [value, setValue] = useState(initial)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit(value)
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <dialog {...modal} className="confirm" aria-labelledby={id}>
      <form className="confirm-inner" onSubmit={submit}>
        <h2 id={id}>{title}</h2>
        <label className="field">
          <span>{label}</span>
          <input className="input" autoFocus required maxLength={maxLength} value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !value.trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}

// const [prompt, promptDialog] = usePrompt()
// prompt({ title: 'Guardar consulta', label: 'Nombre', value: 'Bad Bunny', onSubmit: async (v) => … })
// y en el JSX: {promptDialog}
export function usePrompt() {
  const [ask, setAsk] = useState(null)
  const dialog = ask && <PromptDialog {...ask} onClose={() => setAsk(null)} />
  return [setAsk, dialog]
}

// const [confirm, confirmDialog] = useConfirm()
// if (await confirm({ title: '¿Eliminar?', confirmLabel: 'Eliminar', danger: true })) …
// y en el JSX: {confirmDialog}
export function useConfirm() {
  const [ask, setAsk] = useState(null)
  const confirm = (options) => new Promise((resolve) => setAsk({ ...options, resolve }))
  const dialog = ask && (
    <ConfirmDialog
      {...ask}
      onClose={(ok) => {
        ask.resolve(ok)
        setAsk(null)
      }}
    />
  )
  return [confirm, dialog]
}
