import { THEMES, useTheme } from '../utils/theme.js'
import Icon from './Icon.jsx'

// Claro · Oscuro · Sistema (igual que el dispositivo). withLabels: con el nombre bajo cada ícono.
export default function ThemeSwitch({ withLabels = false }) {
  const [theme, setTheme] = useTheme()
  return (
    <div className={`theme-switch${withLabels ? ' with-labels' : ''}`} role="radiogroup" aria-label="Tema">
      {THEMES.map((t) => (
        <button key={t.value} type="button" role="radio" aria-checked={theme === t.value} title={t.label} aria-label={t.label} onClick={() => setTheme(t.value)}>
          <Icon name={t.icon} size={16} />
          {withLabels && <span>{t.value === 'sistema' ? 'Sistema' : t.label}</span>}
        </button>
      ))}
    </div>
  )
}
