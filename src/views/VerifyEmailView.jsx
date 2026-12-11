import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout, { AuthDone } from '../components/AuthLayout.jsx'
import { verifyEmail } from '../api/auth.js'

// Confirma el correo en cuanto se abre el enlace (#/confirmar?token=…).
export default function VerifyEmailView({ token }) {
  const navigate = useNavigate()
  const [state, setState] = useState({ status: token ? 'loading' : 'error', message: token ? null : 'El enlace no trae el código necesario. Ábrelo completo desde el correo.' })
  const sent = useRef(false) // React en modo estricto ejecuta los efectos dos veces en desarrollo

  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    verifyEmail(token)
      .then(({ message }) => setState({ status: 'done', message }))
      .catch((err) => setState({ status: 'error', message: err.message }))
  }, [token])

  const toLogin = () => navigate('/', { replace: true })

  if (state.status === 'loading') {
    return (
      <AuthLayout title="Confirmando tu correo…">
        <p className="login-notice">Un momento.</p>
      </AuthLayout>
    )
  }
  if (state.status === 'done') {
    return (
      <AuthLayout title="Correo confirmado">
        <AuthDone message={state.message} onAction={toLogin} />
      </AuthLayout>
    )
  }
  return (
    <AuthLayout title="No se pudo confirmar">
      <p className="error">{state.message}</p>
      <p className="login-help">Si el enlace venció, intenta iniciar sesión: si tu correo aún no está confirmado, te enviaremos uno nuevo.</p>
      <button type="button" className="btn btn-primary" onClick={toLogin}>
        Ir a iniciar sesión
      </button>
    </AuthLayout>
  )
}
