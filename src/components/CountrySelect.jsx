import { COUNTRIES } from '../utils/geo/worldMap.js'

const OTHER_COUNTRIES = COUNTRIES.filter((c) => c.code !== 'MX')

// Selector compacto de país compartido por las vistas: México, Todos los países o un país concreto.
export default function CountrySelect({ value = 'MX', onChange, allowWorld = true, onlyInternational = false, label = 'País' }) {
  return (
    <label className="field field-inline" style={{ margin: 0 }}>
      {label && <span style={{ fontSize: '0.85rem' }}>{label}</span>}
      <select
        className="select select-sm"
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        aria-label="Filtrar por país"
      >
        {allowWorld && <option value="">🌐 Todos los países</option>}
        {!onlyInternational && <option value="MX">🇲🇽 México</option>}
        {(onlyInternational ? COUNTRIES : OTHER_COUNTRIES).map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  )
}
