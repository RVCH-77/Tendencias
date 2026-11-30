import { useState } from 'react'
import Icon from './Icon.jsx'
import ParticleField from './ParticleField.jsx'
import ThemeSwitch from './ThemeSwitch.jsx'

// Marco común de las pantallas de cuenta (iniciar sesión, registro, recuperar…): fondo de
// partículas, tarjeta translúcida, marca, título y subtítulo.
export default function AuthLayout({ title, subtitle, children, onSubmit, wide = false }) {
  const Card = onSubmit ? 'form' : 'div'
  return (
    <main className="login">
      <ParticleField density={1.1} />
      <div className="login-theme">
        <ThemeSwitch />
      </div>
      <Card className={`login-card${wide ? ' login-card-wide' : ''}`} onSubmit={onSubmit} noValidate={onSubmit ? true : undefined}>
        <div className="brand">
          <span className="brand-mark">
            <Icon name="trending" size={18} />
          </span>
          <span className="brand-name">
            Radar <small>tendencias en México</small>
          </span>
        </div>
        <div>
          <h1 className="gradient-text">{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </Card>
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
          autoComplete={autoComplete}
          required
          maxLength={200}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="icon-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>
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
