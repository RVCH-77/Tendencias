import { useState } from 'react'
import HelpFaqModal from './HelpFaqModal.jsx'

const SOCIAL_LINKS = [
  { id: 'ig', label: 'IG', title: 'Instagram', href: 'https://instagram.com' },
  { id: 'tt', label: 'TT', title: 'TikTok', href: 'https://tiktok.com' },
  { id: 'yt', label: 'YT', title: 'YouTube', href: 'https://youtube.com' },
  { id: 'fb', label: 'FB', title: 'Facebook', href: 'https://facebook.com' },
]

export default function TopUtilityBar({ onLogout }) {
  const [helpOpen, setHelpOpen] = useState(false)

  return (
    <>
      <header className="topbar" aria-label="Barra superior">
        <div className="topbar-id">
          <span className="topbar-dot" aria-hidden="true" />
          <span>RADAR — MONITOREO 01</span>
        </div>

        <span className="topbar-line" aria-hidden="true" />

        <div className="topbar-actions">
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

          <button type="button" className="topbar-btn topbar-btn--danger" onClick={onLogout}>
            Desconectar
          </button>
        </div>
      </header>

      {helpOpen && <HelpFaqModal onClose={() => setHelpOpen(false)} />}
    </>
  )
}
