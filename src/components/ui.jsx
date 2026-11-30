import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'

export function Segmented({ label, options, value, onChange }) {
  return (
    <div className="field">
      {label && <span>{label}</span>}
      <div className="segmented" role="group" aria-label={label || undefined}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function SelectField({ label, value, onChange, options }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

// Globo de ayuda que funciona con mouse, dedo y teclado (el atributo `title` no se ve en
// pantallas táctiles):
//   · mouse: aparece al pasar el cursor; dedo o teclado: al tocar/Enter, y se cierra al tocar
//     fuera, con Esc o al hacer scroll.
//   · Se posiciona con coordenadas de pantalla y se recorta a sus bordes: nunca se sale de la
//     pantalla ni provoca scroll horizontal en el celular.
//   · `children` es lo que se toca (un término o un ícono); `label` lo que lee un lector de
//     pantalla si `children` no tiene texto (un ícono).
export function Tip({ tip, children, label, className = '' }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const trigger = useRef(null)
  const bubble = useRef(null)
  const hovering = useRef(false)
  const id = useId()

  // Coloca el globo debajo del disparador (o arriba si no cabe), dentro de la pantalla.
  useLayoutEffect(() => {
    if (!open) return setPos(null)
    const t = trigger.current.getBoundingClientRect()
    const b = bubble.current.getBoundingClientRect()
    const margin = 12
    const left = Math.min(Math.max(t.left + t.width / 2 - b.width / 2, margin), window.innerWidth - b.width - margin)
    const below = t.bottom + 8
    const top = below + b.height > window.innerHeight - margin ? Math.max(margin, t.top - b.height - 8) : below
    setPos({ left, top })
  }, [open])

  useEffect(() => {
    if (!open) return
    const outside = (e) => !trigger.current?.contains(e.target) && !bubble.current?.contains(e.target) && setOpen(false)
    const key = (e) => e.key === 'Escape' && setOpen(false)
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <span className={`tip ${className}`}>
      <button
        ref={trigger}
        type="button"
        className="tip-trigger"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => (hovering.current ? true : !o))}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return
          hovering.current = true
          setOpen(true)
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'mouse') return
          hovering.current = false
          setOpen(false)
        }}
      >
        {children}
      </button>
      {open && (
        <span ref={bubble} id={id} role="tooltip" className="tip-bubble" style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}>
          {tip}
        </span>
      )}
    </span>
  )
}

// Término con explicación (subrayado punteado): toca o pasa el mouse para leerla.
export function Help({ children, tip }) {
  return (
    <Tip tip={tip} className="help">
      {children}
    </Tip>
  )
}

export function Card({ title, subtitle, actions, children }) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-header">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

// Aviso del resultado de una acción: { type: 'ok' | 'error', text }. Se cierra con la ✕.
// `toast`: flota abajo de la pantalla y, si salió bien, se cierra solo a los 4 s.
export function Flash({ flash, onClose, toast = false }) {
  useEffect(() => {
    if (!toast || !flash || flash.type === 'error') return
    const t = setTimeout(onClose, 4000)
    return () => clearTimeout(t)
  }, [toast, flash])
  if (!flash) return null
  return (
    <p className={`flash ${flash.type === 'error' ? 'is-error' : 'is-ok'}${toast ? ' is-toast' : ''}`} role={flash.type === 'error' ? 'alert' : 'status'}>
      <Icon name={flash.type === 'error' ? 'info' : 'check'} size={16} />
      <span>{flash.text}</span>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar aviso">
        <Icon name="close" size={14} />
      </button>
    </p>
  )
}

export function Delta({ value, format }) {
  if (value == null || !Number.isFinite(value)) return <span>—</span>
  // Cambios que se redondean a 0% no llevan flecha.
  const dir = Math.round(value * 100) === 0 ? 0 : Math.sign(value)
  const cls = dir > 0 ? 'up' : dir < 0 ? 'down' : ''
  const arrow = dir > 0 ? '↑' : dir < 0 ? '↓' : ''
  return (
    <span className={cls}>
      {arrow} {format(value)}
    </span>
  )
}
