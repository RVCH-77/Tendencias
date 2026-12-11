import { useState } from 'react'
import { useCache } from '../context/CacheContext.jsx'
import HelpFaqModal from './HelpFaqModal.jsx'

const SOCIAL_LINKS = [
  { id: 'ig', label: 'IG', title: 'Instagram', href: 'https://instagram.com' },
  { id: 'tt', label: 'TT', title: 'TikTok', href: 'https://tiktok.com' },
  { id: 'yt', label: 'YT', title: 'YouTube', href: 'https://youtube.com' },
  { id: 'fb', label: 'FB', title: 'Facebook', href: 'https://facebook.com' },
]

export default function TopUtilityBar({ onLogout }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const { isOnline, canInstall, promptInstall, updateAvailable, applyUpdate, clearCache } = useCache()

  const handleLogout = () => {
    clearCache()
    onLogout?.()
  }

  return (
    <>
      <header className="topbar" aria-label="Barra superior">
        <div className="topbar-id">
          <span
            className="topbar-dot"
            style={!isOnline ? { background: 'var(--down)' } : undefined}
            aria-hidden="true"
          />
          <span>{isOnline ? 'RADAR — MONITOREO 01' : 'RADAR — MODO SIN CONEXIÓN (CACHÉ)'}</span>
        </div>

        <span className="topbar-line" aria-hidden="true" />

        <div className="topbar-actions">
          {updateAvailable && (
            <button type="button" className="topbar-btn" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }} onClick={applyUpdate}>
              Actualizar app
            </button>
          )}

          {canInstall && (
            <button type="button" className="topbar-btn" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }} onClick={promptInstall}>
              Instalar App
            </button>
          )}

          <button type="button" className="topbar-btn" onClick={() => setHelpOpen(true)}>
            Ayuda / FAQs
          </button>

          <div className="topbar-social" aria-label="Síguenos">
            <span className="topbar-social-label">Síguenos</span>
            {SOCIAL_LINKS.map((s) => (
              <a key={s.id} href={s.href} target="_blank" rel="noreferrer" title={s.title} aria-label={s.title}>
                {s.label}
              </a>
            ))}
          </div>

          <button type="button" className="topbar-btn topbar-btn--danger" onClick={handleLogout}>
            Desconectar
          </button>
        </div>
      </header>

      {helpOpen && <HelpFaqModal onClose={() => setHelpOpen(false)} />}
    </>
  )
}
