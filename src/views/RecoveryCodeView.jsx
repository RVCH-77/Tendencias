import { useState } from 'react'
import AuthLayout, { PasswordInput } from '../components/AuthLayout.jsx'
import Icon from '../components/Icon.jsx'
import { newRecoveryCode } from '../api/auth.js'

// Muestra un código de recuperación para que el usuario lo guarde. Casos:
//   · Recién inició sesión y no tenía código: llega ya generado (initialCode); no se puede saltar.
//   · Su cuenta sigue sin código (sesión de antes) o pide uno nuevo desde la app (onCancel):
//     primero confirma su contraseña. Sin onCancel, este paso tampoco se puede saltar.
// El código se ve solo aquí: el servidor guarda su hash y no lo puede volver a mostrar.
export default function RecoveryCodeView({ user, initialCode, onDone, onCancel }) {
  const replacing = Boolean(onCancel)
  const [code, setCode] = useState(initialCode ?? null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)

  const generate = async (pass) => {
    setBusy(true)
    setError(null)
    try {
      setCode((await newRecoveryCode(pass)).code)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setError('No se pudo copiar; selecciónalo y cópialo a mano.')
    }
  }

  const download = () => {
    const text =
      `Radar de tendencias · código de recuperación\n\n` +
      `Usuario: ${user.username}\nCódigo:  ${code}\nCreado:  ${new Date().toLocaleString('es-MX')}\n\n` +
      `Si olvidas tu contraseña, entra a "¿Olvidaste tu contraseña?" y escribe tu usuario, este código\n` +
      `y tu contraseña nueva. Sirve una sola vez. Guárdalo en un lugar seguro y no lo compartas.\n`
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    a.download = `codigo-recuperacion-${user.username}.txt`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // Sin código todavía: confirmar la contraseña antes de generarlo (y de reemplazar el actual).
  if (!code) {
    return (
      <AuthLayout
        title={replacing ? 'Código de recuperación nuevo' : 'Crea tu código de recuperación'}
        subtitle={replacing ? 'El código actual dejará de servir.' : 'Te servirá si olvidas tu contraseña. Confirma tu contraseña para generarlo.'}
        onSubmit={(e) => {
          e.preventDefault()
          generate(password)
        }}
      >
        <PasswordInput label="Contraseña actual" autoFocus value={password} onChange={setPassword} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary" disabled={busy || !password}>
          {busy ? 'Generando…' : 'Generar código nuevo'}
        </button>
        {onCancel && (
          <p className="login-help">
            <button type="button" className="link-btn" onClick={onCancel}>
              Cancelar
            </button>
          </p>
        )}
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Guarda tu código de recuperación"
      subtitle="Te servirá si olvidas tu contraseña. Solo se muestra esta vez."
    >
      {code ? (
        <>
          <output className="recovery-code" aria-label="Código de recuperación">
            {code}
          </output>
          <div className="recovery-actions">
            <button type="button" className="btn" onClick={copy}>
              <Icon name={copied ? 'check' : 'layers'} size={16} />
              {copied ? 'Copiado' : 'Copiar'}
            </button>
            <button type="button" className="btn" onClick={download}>
              <Icon name="arrow" size={16} />
              Descargar .txt
            </button>
          </div>
          <label className="check-field">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            <span>Ya lo guardé</span>
          </label>
        </>
      ) : (
        <p className="login-notice">{busy ? 'Generando tu código…' : 'No se pudo generar el código.'}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}{' '}
          {!code && !busy && (
            <button type="button" className="link-btn" onClick={() => generate(password)}>
              Reintentar
            </button>
          )}
        </p>
      )}
      <button type="button" className="btn btn-primary" disabled={!code || !saved} onClick={onDone}>
        Continuar
      </button>
    </AuthLayout>
  )
}
