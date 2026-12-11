import { lazy, Suspense, useEffect, useState } from 'react'
import { Route, Routes, useSearchParams } from 'react-router-dom'
import { SESSION_EXPIRED, authConfig, currentUser, logout } from './api/auth.js'
import { clearSavedQueries } from './api/savedQueries.js'
import ForgotPasswordView from './views/ForgotPasswordView.jsx'
import LoginView from './views/LoginView.jsx'
import RecoverView from './views/RecoverView.jsx'
import RecoveryCodeView from './views/RecoveryCodeView.jsx'
import RegisterView from './views/RegisterView.jsx'
import ResetPasswordView from './views/ResetPasswordView.jsx'
import VerifyEmailView from './views/VerifyEmailView.jsx'

// La app (menú y pantallas) se descarga solo con sesión: la pantalla de inicio de sesión es ligera.
const App = lazy(() => import('./App.jsx'))

function VerifyEmailRoute() {
  const [searchParams] = useSearchParams()
  return <VerifyEmailView token={searchParams.get('token')} />
}

function ResetPasswordRoute({ onDone }) {
  const [searchParams] = useSearchParams()
  return <ResetPasswordView token={searchParams.get('token')} onDone={onDone} />
}

// Decide qué mostrar usando React Router (HashRouter):
//   #/confirmar?token=…    confirmar el correo (desde el enlace del correo; con o sin sesión)
//   #/restablecer?token=…  contraseña nueva (desde el enlace del correo; con o sin sesión)
//   #/registro             solicitar una cuenta (sin sesión)
//   #/recuperar            recuperar la contraseña (sin sesión)
//   /*                     iniciar sesión, o la app si ya hay sesión
export default function Root() {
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
    clearSavedQueries()
    setNotice(null)
    setUser(null)
  }

  const renderMain = () => {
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
      return (
        <Routes>
          <Route path="/registro" element={<RegisterView />} />
          <Route path="/recuperar" element={recovery === 'email' ? <ForgotPasswordView /> : <RecoverView />} />
          <Route
            path="*"
            element={
              <LoginView
                notice={notice}
                onLogin={(u) => {
                  clearSavedQueries()
                  setNotice(null)
                  setUser(u)
                }}
              />
            }
          />
        </Routes>
      )
    }
    if (user.firstRecoveryCode || user.needsRecoveryCode || newCode) {
      const done = () => {
        setNewCode(false)
        setUser({ ...user, needsRecoveryCode: false, firstRecoveryCode: undefined })
      }
      const required = Boolean(user.firstRecoveryCode || user.needsRecoveryCode)
      return (
        <RecoveryCodeView
          user={user}
          initialCode={user.firstRecoveryCode}
          onDone={done}
          onCancel={required ? undefined : () => setNewCode(false)}
        />
      )
    }
    return (
      <Suspense fallback={<main className="login" aria-busy="true" />}>
        <App user={user} onLogout={signOut} onNewRecoveryCode={recovery === 'code' ? () => setNewCode(true) : undefined} />
      </Suspense>
    )
  }

  return (
    <Routes>
      {/* Enlaces de los correos: funcionan aunque haya una sesión abierta en este navegador. */}
      <Route path="/confirmar" element={<VerifyEmailRoute />} />
      <Route path="/restablecer" element={<ResetPasswordRoute onDone={() => setUser(null)} />} />
      <Route path="*" element={renderMain()} />
    </Routes>
  )
}
