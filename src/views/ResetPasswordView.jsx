import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout, { AuthDone, PasswordInput } from '../components/AuthLayout.jsx'
import { resetPassword } from '../api/auth.js'

// Crea la contraseña nueva con el enlace del correo (#/restablecer?token=…).
export default function ResetPasswordView({ token, onDone }) {
  const navigate = useNavigate()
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
      setDone((await resetPassword(token, password)).message)
      onDone?.() // las sesiones se cerraron en el servidor
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const toLogin = () => navigate('/', { replace: true }) // también saca el token de la barra de direcciones

  if (!token) {
    return (
      <AuthLayout title="Enlace incompleto">
        <p className="error">El enlace no trae el código necesario. Ábrelo completo desde el correo o pide uno nuevo.</p>
        <a className="btn btn-primary" href="#/recuperar">
          Pedir un enlace nuevo
        </a>
      </AuthLayout>
    )
  }
  if (done) {
    return (
      <AuthLayout title="Contraseña actualizada">
        <AuthDone message={done} onAction={toLogin} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Nueva contraseña" subtitle="Elige una contraseña que no uses en otros sitios." onSubmit={submit}>
      <PasswordInput label="Contraseña nueva" autoComplete="new-password" autoFocus value={password} onChange={setPassword} hint="Mínimo 8 caracteres, sin tu usuario." />
      <PasswordInput label="Repite la contraseña" autoComplete="new-password" value={confirm} onChange={setConfirm} hint={mismatch ? 'No coinciden.' : null} />
      {error && (
        <p className="error" role="alert">
          {error} {/vencido|venció|ya se usó/.test(error) && <a href="#/recuperar">Pedir uno nuevo</a>}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || !password || !confirm || mismatch}>
        {busy ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </AuthLayout>
  )
}
