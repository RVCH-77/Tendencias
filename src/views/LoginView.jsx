import { useEffect, useState } from 'react'
import AuthLayout, { PasswordInput } from '../components/AuthLayout.jsx'
import { authConfig, login } from '../api/auth.js'

export default function LoginView({ onLogin, notice }) {
  const [identifier, setIdentifier] = useState('') // usuario o correo
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [canRegister, setCanRegister] = useState(false)

  useEffect(() => {
    authConfig().then((c) => setCanRegister(c.registration))
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onLogin(await login(identifier, password))
    } catch (err) {
      setError(err.message)
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Iniciar sesión" subtitle="Ingresa tus credenciales para acceder al panel." onSubmit={submit}>
      {notice && !error && <p className="login-notice">{notice}</p>}

      <label className="field">
        <span>Usuario o correo</span>
        <input
          className="input"
          name="username"
          placeholder="usuario@empresa.com"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
          maxLength={254}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </label>
      <div className="field-with-link">
        <PasswordInput label="Contraseña" value={password} onChange={setPassword} />
        <a className="auth-link" href="#/recuperar">
          ¿Olvidaste tu contraseña?
        </a>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn-primary" disabled={busy || !identifier || !password}>
        {busy ? 'Verificando…' : 'Entrar'}
      </button>
      <p className="login-help">
        {canRegister ? (
          <>
            ¿No tienes cuenta? <a href="#/registro">Solicita una</a>
          </>
        ) : (
          '¿Sin cuenta? Pídela al administrador.'
        )}
      </p>
    </AuthLayout>
  )
}
