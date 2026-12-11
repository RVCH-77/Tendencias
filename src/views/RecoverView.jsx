import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout, { AuthDone, PasswordInput } from '../components/AuthLayout.jsx'
import { recoverPassword } from '../api/auth.js'

// Recuperar la contraseña sin correo (#/recuperar con PASSWORD_RECOVERY=code): usuario o correo,
// el código de recuperación que se le dio al entrar y la contraseña nueva. El código sirve una
// vez; al volver a entrar, la página le da otro.
export default function RecoverView() {
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const mismatch = confirm && password !== confirm

  const submit = async (e) => {
    e.preventDefault()
    if (password !== confirm) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    setError(null)
    try {
      setDone((await recoverPassword(identifier, code, password)).message)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="Contraseña actualizada">
        <AuthDone message={done} onAction={() => navigate('/', { replace: true })} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Recuperar contraseña" subtitle="Usa el código que guardaste." onSubmit={submit}>
      <label className="field">
        <span>Usuario o correo</span>
        <input
          className="input"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          maxLength={254}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Código de recuperación</span>
        <input
          className="input recovery-input"
          name="recovery-code"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <PasswordInput label="Contraseña nueva" autoComplete="new-password" value={password} onChange={setPassword} hint="Mínimo 8 caracteres" />
      <PasswordInput label="Repite la contraseña" autoComplete="new-password" value={confirm} onChange={setConfirm} hint={mismatch ? 'No coinciden.' : null} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || identifier.trim().length < 3 || code.trim().length < 16 || !password || !confirm || mismatch}>
        {busy ? 'Guardando…' : 'Cambiar contraseña'}
      </button>
      <p className="login-help">
        ¿Sin código? Pídelo al administrador · <a href="#/">Volver</a>
      </p>
    </AuthLayout>
  )
}
