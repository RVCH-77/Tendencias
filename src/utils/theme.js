// Tema de la interfaz: 'sistema' (el del dispositivo), 'claro' u 'oscuro'. Se guarda en este
// navegador y se aplica con data-theme en <html> (styles.css: :root[data-theme='dark'|'light']).
// Sin data-theme manda el dispositivo (prefers-color-scheme). index.html lo aplica antes de pintar
// la página para que no parpadee; aquí se cambia y se avisa (THEME_CHANGED).
import { useEffect, useState } from 'react'

const KEY = 'radar:tema' // el mismo nombre que usa index.html
export const THEMES = [
  { value: 'claro', label: 'Claro', icon: 'sun' },
  { value: 'oscuro', label: 'Oscuro', icon: 'moon' },
  { value: 'sistema', label: 'Igual que el dispositivo', icon: 'monitor' },
]
export const THEME_CHANGED = 'theme:changed'

const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function storedTheme() {
  try {
    const value = localStorage.getItem(KEY)
    return THEMES.some((t) => t.value === value) ? value : 'sistema'
  } catch {
    return 'sistema' // navegación privada o almacenamiento bloqueado
  }
}

const isDark = (theme) => theme === 'oscuro' || (theme === 'sistema' && Boolean(darkQuery?.matches))

export function applyTheme(theme = storedTheme()) {
  const root = document.documentElement
  if (theme === 'sistema') delete root.dataset.theme
  else root.dataset.theme = theme === 'oscuro' ? 'dark' : 'light'
  // Color de la barra del navegador en el celular (Android, Safari).
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark(theme) ? '#0b0d12' : '#f8fafc')
  window.dispatchEvent(new Event(THEME_CHANGED))
}

export function setTheme(theme) {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // sin almacenamiento: se aplica solo en esta visita
  }
  applyTheme(theme)
}

// Si el dispositivo cambia de claro a oscuro (p. ej. al anochecer) y el tema es "sistema".
darkQuery?.addEventListener('change', () => storedTheme() === 'sistema' && applyTheme('sistema'))

// → [tema, cambiar]
export function useTheme() {
  const [theme, setState] = useState(storedTheme)
  useEffect(() => {
    const update = () => setState(storedTheme())
    window.addEventListener(THEME_CHANGED, update)
    return () => window.removeEventListener(THEME_CHANGED, update)
  }, [])
  return [theme, setTheme]
}
