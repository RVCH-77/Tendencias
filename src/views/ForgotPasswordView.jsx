import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout, { AuthDone } from '../components/AuthLayout.jsx'
import { forgotPassword } from '../api/auth.js'

// Pide el enlace para restablecer la contraseña, con el usuario o el correo. El enlace siempre
// llega al correo confirmado de la cuenta, y la respuesta es la misma exista o no, para no
// revelar quién tiene cuenta.
export default function ForgotPasswordView() {
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setDone((await forgotPassword(identifier)).message)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="Revisa tu correo">
        <AuthDone message={done} onAction={() => navigate('/', { replace: true })} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Recuperar contraseña" subtitle="Escribe tu usuario o tu correo. Te enviaremos al correo de tu cuenta un enlace para crear una contraseña nueva." onSubmit={submit}>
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
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || identifier.trim().length < 3}>
        {busy ? 'Enviando…' : 'Enviar enlace'}
      </button>
      <p className="login-help">
        ¿Tu cuenta no tiene correo? Pide al administrador que cambie tu contraseña. · <a href="#/">Volver</a>
      </p>
    </AuthLayout>
  )
}
