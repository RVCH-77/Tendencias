import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import ThemeSwitch from './ThemeSwitch.jsx'
import './authEditorial.css'

const METRICS = [
  { target: 32, prefix: '', label: 'Entidades MX', delay: 0 },
  { target: 240, prefix: '+', label: 'Municipios', delay: 90 },
  { target: 174, prefix: '', label: 'Países', delay: 180 },
]

function AnimatedMetric({ target, prefix = '', label, delay = 0 }) {
  const [value, setValue] = useState(0)

  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setValue(target)
      return
    }
    let raf = 0
    const duration = 900
    const timer = setTimeout(() => {
      const start = performance.now()
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration)
        const eased = 1 - Math.pow(1 - t, 3)
        setValue(Math.round(eased * target))
        if (t < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }, delay)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [delay, target])

  return (
    <div className="auth-metric">
      <span className="auth-metric-val">
        {prefix}
        {value}
      </span>
      <span className="auth-metric-label">{label}</span>
    </div>
  )
}

// Marco editorial split-screen para las pantallas de cuenta (login, registro, recuperación…).
export default function AuthLayout({ title, subtitle, children, onSubmit, wide = false }) {
  const Panel = onSubmit ? 'form' : 'div'
  return (
    <main className="auth-split">
      <section className="auth-brand-pane" aria-label="Información de Radar de Tendencias">
        <header className="auth-nav">
          <span className="auth-nav-id">
            <span className="auth-status-dot" aria-hidden="true" />
            RADAR — MONITOREO 01
          </span>
          <span className="auth-nav-line" aria-hidden="true" />
          <span className="auth-nav-status">ACCESO PRIVADO</span>
        </header>

        <div className="auth-hero-body">
          <div className="auth-eyebrow">
            <span className="auth-eyebrow-rule" aria-hidden="true" />
            <span>Inteligencia de tendencias · México &amp; Global</span>
          </div>

          <div className="auth-headline-wrap">
            <span className="auth-headline-back" aria-hidden="true">
              RADAR
              <span className="auth-headline-sub">TENDENCIAS</span>
            </span>
            <h1 className="auth-headline-front">
              RADAR
              <span className="auth-headline-sub">TENDENCIAS</span>
            </h1>
          </div>

          <p className="auth-lead">
            Monitoreo territorial en tiempo real, clasificación de categorías y reportes ejecutivos para equipos que
            deciden con datos.
          </p>

          <div className="auth-signal-card" aria-hidden="true">
            <div className="auth-signal-top">
              <span>PULSO DE SEÑAL · 24H</span>
              <span className="auth-signal-live">
                <span className="auth-status-dot auth-status-dot--pulse" />
                ACTIVO
              </span>
            </div>
            <svg className="auth-signal-svg" viewBox="0 0 440 96" preserveAspectRatio="xMidYMid meet">
              <line x1="0" y1="20" x2="440" y2="20" stroke="#1e2433" strokeWidth="1" />
              <line x1="0" y1="48" x2="440" y2="48" stroke="#1e2433" strokeWidth="1" />
              <line x1="0" y1="76" x2="440" y2="76" stroke="#1e2433" strokeWidth="1" />
              <polyline
                className="auth-signal-base"
                fill="none"
                stroke="#334155"
                strokeWidth="1.5"
                strokeLinejoin="round"
                points="6,74 52,66 98,70 144,56 190,61 236,52 282,58 328,46 374,50 426,40"
              />
              <polyline
                className="auth-signal-line"
                fill="none"
                stroke="#3b82f6"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="6,76 52,62 98,68 144,42 190,48 236,28 282,36 328,20 374,26 426,14"
              />
              <polyline
                className="auth-signal-sweep"
                fill="none"
                stroke="#93c5fd"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="6,76 52,62 98,68 144,42 190,48 236,28 282,36 328,20 374,26 426,14"
              />
              <circle className="auth-signal-ring" cx="426" cy="14" r="7" fill="none" stroke="#3b82f6" strokeWidth="1.4" />
              <circle cx="426" cy="14" r="4" fill="#3b82f6" />
            </svg>
          </div>

          <div className="auth-metrics">
            {METRICS.map((m) => (
              <AnimatedMetric key={m.label} {...m} />
            ))}
          </div>
        </div>

        <footer className="auth-foot">
          <span>Sesión cifrada · RBAC granular</span>
          <span>Google · YouTube · Noticias · INEGI</span>
        </footer>
      </section>

      <section className="auth-form-pane">
        <div className="auth-form-top">
          <ThemeSwitch />
        </div>

        <div className="auth-form-center">
          <Panel
            className={`auth-panel${wide ? ' auth-panel--wide' : ''}`}
            onSubmit={onSubmit}
            noValidate={onSubmit ? true : undefined}
          >
            <div className="auth-panel-head">
              <h2>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {children}
          </Panel>
        </div>

        <div className="auth-form-foot">Acceso controlado por licencia y cuota diaria.</div>
      </section>
    </main>
  )
}

// Campo de contraseña con botón para mostrarla.
export function PasswordInput({ label, autoComplete = 'current-password', value, onChange, hint, autoFocus }) {
  const [show, setShow] = useState(false)
  return (
    <label className="field">
      <span>{label}</span>
      <span className="password-field">
        <input
          className="input"
          type={show ? 'text' : 'password'}
          placeholder="••••••••"
          autoComplete={autoComplete}
          required
          maxLength={200}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={show}
        >
          <Icon name="eye" size={16} />
        </button>
      </span>
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  )
}

// Mensaje de resultado (éxito) con un botón para volver al inicio de sesión.
export function AuthDone({ message, action = 'Ir a iniciar sesión', onAction }) {
  return (
    <>
      <p className="login-success" role="status">
        <Icon name="check" size={18} />
        <span>{message}</span>
      </p>
      <button type="button" className="btn btn-primary" onClick={onAction}>
        {action}
      </button>
    </>
  )
}
