import { useEffect, useId, useRef, useState } from 'react'
import { SOURCE_IDS, SOURCES } from '../lib/sources/index.js'
import { USAGE_CHANGED, usageStatus } from '../api/usage.js'
import Icon, { SourceIcon } from './Icon.jsx'
import ThemeSwitch from './ThemeSwitch.jsx'

// La cuenta, abajo del menú lateral: una tarjeta (iniciales, nombre, rol y consultas de hoy) que
// abre un menú con el tema, las fuentes de datos, el código de recuperación y "Salir". En el
// celular el mismo contenido (AccountPanel) va dentro de "Más" (App.jsx).

// "Ana López" → "AL"
const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?'

// Consultas de hoy ("12 de 100 consultas hoy") y aviso si la licencia vence en los próximos 7 días.
export function AccountMeter({ user }) {
  const [usage, setUsage] = useState(null)
  useEffect(() => {
    if (user.dailyLimit == null) return
    usageStatus()
      .then(setUsage)
      .catch(() => {})
    const update = (e) => setUsage(e.detail)
    window.addEventListener(USAGE_CHANGED, update)
    return () => window.removeEventListener(USAGE_CHANGED, update)
  }, [user.dailyLimit])

  const daysLeft = user.licenseUntil == null ? null : Math.ceil((user.licenseUntil - Date.now()) / 86_400_000)
  return (
    <>
      {usage?.limit != null && (
        <small className={usage.used >= usage.limit ? 'meter-warn' : undefined}>
          {usage.used} de {usage.limit} consultas hoy
        </small>
      )}
      {daysLeft != null && daysLeft <= 7 && <small className="meter-warn">Licencia: vence en {daysLeft} {daysLeft === 1 ? 'día' : 'días'}</small>}
    </>
  )
}

// Tema, fuentes y acciones de la cuenta.
export function AccountPanel({ onNewRecoveryCode, onLogout }) {
  return (
    <>
      <section className="account-section">
        <h3>Tema</h3>
        <ThemeSwitch withLabels />
      </section>
      <section className="account-section">
        <h3>Fuentes de datos</h3>
        <ul className="account-sources">
          {SOURCE_IDS.map((id) => (
            <li key={id}>
              <a href={SOURCES[id].home} target="_blank" rel="noreferrer">
                <SourceIcon id={id} size={24} />
                <span>{SOURCES[id].short}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <div className="account-actions">
        {onNewRecoveryCode && (
          <button type="button" className="account-action" onClick={onNewRecoveryCode}>
            <Icon name="key" size={18} />
            <span>Nuevo código de recuperación</span>
          </button>
        )}
        <button type="button" className="account-action is-danger" onClick={onLogout}>
          <Icon name="logout" size={18} />
          <span>Salir</span>
        </button>
      </div>
    </>
  )
}

// Iniciales, nombre y rol.
export function AccountCard({ user }) {
  return (
    <>
      <span className="account-avatar" aria-hidden="true">
        {initials(user.displayName)}
      </span>
      <span className="account-text">
        <strong>{user.displayName}</strong>
        <small>
          {user.username} · {user.role}
        </small>
        <AccountMeter user={user} />
      </span>
    </>
  )
}

export default function AccountMenu({ user, onNewRecoveryCode, onLogout }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const id = useId()

  // Se cierra al tocar fuera o con Esc.
  useEffect(() => {
    if (!open) return
    const outside = (e) => !box.current?.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const close = (fn) => fn && (() => (setOpen(false), fn()))

  return (
    <div className="account" ref={box}>
      {open && (
        <div className="account-pop" id={id} role="dialog" aria-label="Tu cuenta">
          <AccountPanel onNewRecoveryCode={close(onNewRecoveryCode)} onLogout={onLogout} />
        </div>
      )}
      <button type="button" className="account-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <AccountCard user={user} />
        <Icon name="chevron-up" size={16} className="account-chevron" />
      </button>
    </div>
  )
}
