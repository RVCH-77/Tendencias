import { lazy, Suspense, useEffect, useState } from 'react'
import useHashRoute from './hooks/useHashRoute.js'
import { SESSION_EXPIRED, authConfig, currentUser, logout } from './lib/auth.js'
import { clearSavedQueries } from './lib/savedQueries.js'
import ForgotPasswordView from './views/ForgotPasswordView.jsx'
import LoginView from './views/LoginView.jsx'
import RecoverView from './views/RecoverView.jsx'
import RecoveryCodeView from './views/RecoveryCodeView.jsx'
import RegisterView from './views/RegisterView.jsx'
import ResetPasswordView from './views/ResetPasswordView.jsx'
import VerifyEmailView from './views/VerifyEmailView.jsx'

// La app (menú y pantallas) se descarga solo con sesión: la pantalla de inicio de sesión es ligera.
const App = lazy(() => import('./App.jsx'))

// Decide qué mostrar: las pantallas de cuenta (según el hash de la URL) o la app. Al abrir la
// página pregunta al servidor si ya hay una sesión (la cookie la recuerda aunque se recargue).
//
//   #/confirmar?token=…    confirmar el correo (desde el enlace del correo; con o sin sesión)
//   #/restablecer?token=…  contraseña nueva (desde el enlace del correo; con o sin sesión)
//   #/registro             solicitar una cuenta (sin sesión)
//   #/recuperar            recuperar la contraseña (sin sesión): con el código de recuperación,
//                          o pidiendo el enlace por correo si PASSWORD_RECOVERY=email
//   (cualquier otra)       iniciar sesión, o la app si ya hay sesión
//
// Con sesión, si la cuenta aún no tiene código de recuperación, primero se le da uno.
export default function Root() {
  const { path, params } = useHashRoute()
  const [user, setUser] = useState(undefined) // undefined = revisando, null = sin sesión
  const [recovery, setRecovery] = useState('code') // 'code' | 'email' (server/config: PASSWORD_RECOVERY)
  const [newCode, setNewCode] = useState(false) // pidió un código nuevo desde la app
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    currentUser()
      .then(setUser)
      .catch((e) => setError(e.message))
    authConfig()
      .then((c) => setRecovery(c.recovery))
      .catch(() => {})
  }, [])

  // Si alguna consulta responde 401, la sesión ya no vale: de vuelta al login.
  useEffect(() => {
    const expired = () => {
      clearSavedQueries()
      setUser(null)
      setNotice('Tu sesión terminó. Vuelve a iniciar sesión.')
    }
    window.addEventListener(SESSION_EXPIRED, expired)
    return () => window.removeEventListener(SESSION_EXPIRED, expired)
  }, [])

  const signOut = async () => {
    await logout().catch(() => {})
    clearSavedQueries() // lo que se guardó en memoria de esta cuenta (sus consultas)
    setNotice(null)
    setUser(null)
  }

  // Enlaces de los correos: funcionan aunque haya una sesión abierta en este navegador.
  if (path === '/confirmar') return <VerifyEmailView token={params.token} />
  if (path === '/restablecer') return <ResetPasswordView token={params.token} onDone={() => setUser(null)} />

  if (error) {
    return (
      <main className="login">
        <div className="login-card">
          <h1>No se pudo conectar</h1>
          <p className="error">{error}</p>
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reintentar
          </button>
        </div>
      </main>
    )
  }
  if (user === undefined) return <main className="login" aria-busy="true" />
  if (!user) {
    if (path === '/registro') return <RegisterView />
    if (path === '/recuperar') return recovery === 'email' ? <ForgotPasswordView /> : <RecoverView />
    return (
      <LoginView
        notice={notice}
        onLogin={(u) => {
          clearSavedQueries()
          setNotice(null)
          setUser(u)
        }}
      />
    )
  }
  // Código de recuperación: el primero llega al iniciar sesión (firstRecoveryCode); si la cuenta
  // sigue sin uno (sesión de antes) o pide otro, se genera confirmando la contraseña.
  if (user.firstRecoveryCode || user.needsRecoveryCode || newCode) {
    const done = () => {
      setNewCode(false)
      setUser({ ...user, needsRecoveryCode: false, firstRecoveryCode: undefined })
    }
    const required = Boolean(user.firstRecoveryCode || user.needsRecoveryCode)
    return <RecoveryCodeView user={user} initialCode={user.firstRecoveryCode} onDone={done} onCancel={required ? undefined : () => setNewCode(false)} />
  }
  return (
    <Suspense fallback={<main className="login" aria-busy="true" />}>
      <App user={user} onLogout={signOut} onNewRecoveryCode={recovery === 'code' ? () => setNewCode(true) : undefined} />
    </Suspense>
  )
}
