import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout, { AuthDone, PasswordInput } from '../components/AuthLayout.jsx'
import { authConfig, register } from '../api/auth.js'
import { suggestUsername } from '../utils/names.js'

// Solicitud de cuenta. Las reglas reales las aplica el servidor (services/accountService.js);
// aquí solo se revisa lo obvio para avisar antes de enviar.
const USERNAME_RE = /^[a-z0-9._-]{3,50}$/

// Título de la pantalla final según en qué quedó la solicitud (server: accountService.register).
const DONE_TITLES = { pending: 'Solicitud enviada', verify: 'Revisa tu correo', approved: 'Cuenta lista' }

export default function RegisterView() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ firstName: '', lastName: '', username: '', email: '', password: '', confirm: '', website: '' })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null) // { status, message }
  const [mail, setMail] = useState(false) // ¿hay correo? (con correo se pide y se confirma)

  useEffect(() => {
    authConfig().then((c) => setMail(Boolean(c.mail)))
  }, [])
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: typeof value === 'string' ? value : value.target.value }))

  // Mientras no escriba su usuario, se sugiere a partir de nombres y apellidos (maria.lopez). Si
  // al enviar ya está ocupado, el servidor propone uno libre y se pone aquí.
  const [typedUsername, setTypedUsername] = useState(false)
  const setName = (key) => (e) =>
    setForm((f) => {
      const next = { ...f, [key]: e.target.value }
      return typedUsername ? next : { ...next, username: suggestUsername(next.firstName, next.lastName) }
    })
  const setUsername = (e) => {
    const value = e.target.value
    setTypedUsername(value !== '') // si lo borra, se vuelve a sugerir
    setForm((f) => ({ ...f, username: value || suggestUsername(f.firstName, f.lastName) }))
  }

  const username = form.username.trim().toLowerCase()
  const usernameHint = form.username && !USERNAME_RE.test(username) ? 'De 3 a 50 caracteres: letras, números, punto, guion y guion bajo (sin espacios ni "@").' : null
  const mismatch = form.confirm && form.password !== form.confirm

  const submit = async (e) => {
    e.preventDefault()
    if (form.password !== form.confirm) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    setError(null)
    try {
      setDone(await register({ username, email: form.email, firstName: form.firstName, lastName: form.lastName, password: form.password, website: form.website }))
    } catch (err) {
      setError(err.message)
      if (err.data?.suggestion) {
        setForm((f) => ({ ...f, username: err.data.suggestion }))
        setTypedUsername(true)
      }
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title={DONE_TITLES[done.status] ?? 'Listo'}>
        <AuthDone message={done.message} onAction={() => navigate('/', { replace: true })} />
      </AuthLayout>
    )
  }

  // Con correo se pide (se confirma con un enlace); sin él es opcional, solo de contacto.
  const ready = form.firstName.trim() && username && (form.email || !mail) && form.password && form.confirm && !usernameHint && !mismatch

  return (
    <AuthLayout title="Solicitar una cuenta" subtitle={mail ? 'Confirma tu correo y un administrador revisará tu solicitud.' : 'Un administrador revisará tu solicitud.'} onSubmit={submit} wide>
      <div className="form-grid">
        <label className="field">
          <span>Nombres</span>
          <input className="input" autoComplete="given-name" autoFocus maxLength={100} value={form.firstName} onChange={setName('firstName')} />
        </label>
        <label className="field">
          <span>
            Apellidos <em>(opcional)</em>
          </span>
          <input className="input" autoComplete="family-name" maxLength={100} value={form.lastName} onChange={setName('lastName')} />
        </label>
      </div>
      <label className="field">
        <span>Usuario</span>
        <input className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50} value={form.username} onChange={setUsername} />
        {usernameHint ? <small className="field-hint warn">{usernameHint}</small> : !typedUsername && form.username && <small className="field-hint">Sugerido a partir de tu nombre; puedes cambiarlo</small>}
      </label>
      <label className="field">
        <span>
          Correo {!mail && <em>(opcional)</em>}
        </span>
        <input className="input" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} value={form.email} onChange={set('email')} />
      </label>
      <div className="form-grid">
        <PasswordInput label="Contraseña" autoComplete="new-password" value={form.password} onChange={set('password')} hint="Mínimo 8 caracteres, sin tu usuario." />
        <PasswordInput label="Repite la contraseña" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} hint={mismatch ? 'No coinciden.' : null} />
      </div>

      {/* Campo trampa: invisible para personas; si un bot lo llena, el servidor ignora el registro. */}
      <label className="hp" aria-hidden="true">
        Sitio web
        <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
      </label>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || !ready}>
        {busy ? 'Enviando…' : 'Solicitar cuenta'}
      </button>
      <p className="login-help">
        ¿Ya tienes cuenta? <a href="#/">Inicia sesión</a>
      </p>
    </AuthLayout>
  )
}
