import { useMemo, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import { fmtInt } from '../../utils/format.js'
import { timeAgo } from '../../utils/time.js'

const normalizeText = (str = '') =>
  String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const STATE_NAME_ALIASES = {
  'ciudad de mexico': ['cdmx', 'ciudad de mexico', 'df', 'distrito federal', 'valle de mexico', 'alcaldia'],
  'estado de mexico': ['edomex', 'estado de mexico', 'toluca', 'ecatepec', 'naucalpan', 'nezahualcoyotl', 'tlalnepantla'],
  jalisco: ['jalisco', 'guadalajara', 'gdl', 'zapopan', 'tlaquepaque', 'puerto vallarta'],
  'nuevo leon': ['nuevo leon', 'monterrey', 'mty', 'san pedro', 'apodaca'],
  puebla: ['puebla', 'cholula', 'tehuacan'],
  veracruz: ['veracruz', 'xalapa', 'coatzacoalcos', 'boca del rio', 'poza rica'],
  guanajuato: ['guanajuato', 'leon', 'irapuato', 'celaya', 'salamanca', 'san miguel de allende', 'silao', 'dolores hidalgo'],
  'baja california': ['baja california', 'tijuana', 'mexicali', 'ensenada'],
  'baja california sur': ['baja california sur', 'la paz', 'los cabos', 'cabo san lucas'],
  chihuahua: ['chihuahua', 'ciudad juarez', 'juarez'],
  chiapas: ['chiapas', 'tuxtla', 'tapachula', 'san cristobal'],
  coahuila: ['coahuila', 'saltillo', 'torreon', 'monclova'],
  colima: ['colima', 'manzanillo', 'tecoman'],
  durango: ['durango', 'gomez palacio'],
  guerrero: ['guerrero', 'acapulco', 'chilpancingo', 'zihuatanejo', 'taxco'],
  hidalgo: ['hidalgo', 'pachuca', 'tula', 'tulancingo'],
  michoacan: ['michoacan', 'morelia', 'uruapan', 'zamora'],
  morelos: ['morelos', 'cuernavaca', 'cuautla'],
  nayarit: ['nayarit', 'tepic', 'bahia de banderas'],
  oaxaca: ['oaxaca', 'huatulco', 'puerto escondido'],
  queretaro: ['queretaro', 'san juan del rio'],
  'quintana roo': ['quintana roo', 'cancun', 'playa del carmen', 'tulum', 'chetumal', 'cozumel'],
  'san luis potosi': ['san luis potosi', 'slp'],
  sinaloa: ['sinaloa', 'culiacan', 'mazatlan', 'los mochis'],
  sonora: ['sonora', 'hermosillo', 'ciudad obregon', 'nogales'],
  tabasco: ['tabasco', 'villahermosa'],
  tamaulipas: ['tamaulipas', 'tampico', 'reynosa', 'matamoros', 'nuevo laredo'],
  tlaxcala: ['tlaxcala', 'apizaco'],
  yucatan: ['yucatan', 'merida', 'valladolid'],
  zacatecas: ['zacatecas', 'fresnillo'],
  aguascalientes: ['aguascalientes'],
  campeche: ['campeche', 'ciudad del carmen'],
}

function matchesStateName(item, stateName) {
  const key = normalizeText(stateName).trim()
  if (!key) return true
  const aliases = STATE_NAME_ALIASES[key] ?? [key]
  const hay = normalizeText(`${item.title ?? ''} ${item.outlet ?? ''}`)
  return aliases.some((a) => hay.includes(a))
}

function isToday(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return false
  const now = new Date()
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  )
}

// Intenta detectar si un titular RSS incluye firma explícita ("Por Nombre Apellido"),
// sin inventar periodistas cuando el feed no provee el dato.
function extractAuthor(item) {
  if (item.author) return String(item.author).trim()
  const title = String(item.title ?? '')
  const m = title.match(/\b(?:por|by)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,2})$/)
  return m ? m[1] : null
}

function classifyChannel(item) {
  const txt = `${item.title ?? ''} ${item.outlet ?? ''} ${item.url ?? ''}`.toLowerCase()
  if (txt.includes('youtube') || txt.includes('youtu.be')) return 'youtube'
  if (
    txt.includes('tiktok') ||
    txt.includes('instagram') ||
    txt.includes('facebook') ||
    txt.includes('x.com') ||
    txt.includes('twitter') ||
    txt.includes('viral') ||
    txt.includes('tendencia en redes')
  ) {
    return 'redes'
  }
  if (txt.includes('google') || txt.includes('chrome') || txt.includes('navegador') || txt.includes('búsquedas')) {
    return 'navegadores'
  }
  return 'medios'
}

const CHANNEL_TABS = [
  { id: 'todos', label: 'Todos' },
  { id: 'medios', label: 'Medios de comunicación' },
  { id: 'redes', label: 'Redes sociales' },
  { id: 'navegadores', label: 'Navegadores' },
  { id: 'youtube', label: 'YouTube' },
]

export default function MediaCoveragePanel({
  topic,
  newsItems = [],
  socialItems = [],
  selectedStateName = '',
  selectedOutlet: controlledOutlet,
  onSelectOutlet,
  onClearState,
  loading = false,
  error = null,
}) {
  const [channel, setChannel] = useState('todos')
  const [localOutlet, setLocalOutlet] = useState('')
  const selectedOutlet = controlledOutlet !== undefined ? controlledOutlet : localOutlet
  const setSelectedOutlet = (val) => {
    setLocalOutlet(val)
    onSelectOutlet?.(val)
  }
  const [onlyToday, setOnlyToday] = useState(false)
  const [headlineQuery, setHeadlineQuery] = useState('')

  // Combina noticias y menciones sociales sin duplicar URL
  const allItems = useMemo(() => {
    const seen = new Set()
    const merged = []
    for (const raw of [...newsItems, ...socialItems]) {
      const key = raw.url || `${raw.title}-${raw.outlet}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push({
        ...raw,
        outlet: raw.outlet?.trim() || 'Medio sin identificar',
        author: extractAuthor(raw),
        today: isToday(raw.published),
        channel: classifyChannel(raw),
      })
    }
    return merged.sort((a, b) => (b.published?.getTime?.() || 0) - (a.published?.getTime?.() || 0))
  }, [newsItems, socialItems])

  // Conteo por canal para los tabs (Hoja2: Medios, Redes, Navegadores, YouTube)
  const channelCounts = useMemo(() => {
    const counts = { todos: allItems.length, medios: 0, redes: 0, navegadores: 0, youtube: 0 }
    for (const it of allItems) {
      counts[it.channel] = (counts[it.channel] ?? 0) + 1
    }
    return counts
  }, [allItems])

  // Filtrado por estado (con alias de ciudades sin acentos), canal y "solo hoy"
  const scopedItems = useMemo(() => {
    return allItems.filter((it) => {
      if (channel !== 'todos' && it.channel !== channel) return false
      if (onlyToday && !it.today) return false
      if (selectedStateName && !matchesStateName(it, selectedStateName)) return false
      return true
    })
  }, [allItems, channel, onlyToday, selectedStateName])

  // Estadísticas por medio (cuántas notas lleva en el periodo, cuántas hoy y autores detectados)
  const outletStats = useMemo(() => {
    const map = new Map()
    for (const it of scopedItems) {
      const prev = map.get(it.outlet) ?? {
        outlet: it.outlet,
        total: 0,
        todayCount: 0,
        authors: new Set(),
        latest: it.published,
        channels: new Set(),
      }
      prev.total += 1
      if (it.today) prev.todayCount += 1
      if (it.author) prev.authors.add(it.author)
      if (it.channel) prev.channels.add(it.channel)
      if (it.published && (!prev.latest || it.published > prev.latest)) prev.latest = it.published
      map.set(it.outlet, prev)
    }
    return [...map.values()]
      .map((entry) => ({
        ...entry,
        authorList: [...entry.authors],
        share: scopedItems.length ? (entry.total / scopedItems.length) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total || b.todayCount - a.todayCount)
  }, [scopedItems])

  // Notas visibles según el medio seleccionado + búsqueda interna
  const visibleArticles = useMemo(() => {
    const q = headlineQuery.trim().toLowerCase()
    return scopedItems.filter((it) => {
      if (selectedOutlet && it.outlet !== selectedOutlet) return false
      if (q && !`${it.title} ${it.outlet} ${it.author ?? ''}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [scopedItems, selectedOutlet, headlineQuery])

  const totalToday = useMemo(() => scopedItems.filter((i) => i.today).length, [scopedItems])
  const topOutlet = outletStats[0]

  return (
    <section className="td-card td-section" aria-label="Cobertura por medios y origen de la información">
      <div className="td-card-head">
        <div>
          <h3>¿De dónde está saliendo la información sobre “{topic}”?</h3>
          <p>
            Análisis general y filtrado por medio: cuántas notas llevan hoy y en el periodo, y qué titulares pertenecen a cada fuente.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {selectedStateName && (
            <button type="button" className="td-chip is-active" onClick={onClearState} title="Quitar filtro de estado">
              <Icon name="pin" size={13} />
              <span>Estado: {selectedStateName}</span>
              <Icon name="close" size={12} />
            </button>
          )}
          <button
            type="button"
            className={`td-chip${onlyToday ? ' is-active' : ''}`}
            onClick={() => setOnlyToday((v) => !v)}
          >
            <Icon name="clock" size={13} />
            <span>Solo hoy</span>
          </button>
        </div>
      </div>

      {/* Cobertura por canal (Hoja2) */}
      <div className="td-channel-tabs" role="tablist" aria-label="Canales de cobertura">
        {CHANNEL_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={channel === t.id}
            className={`td-channel-tab${channel === t.id ? ' is-active' : ''}`}
            onClick={() => {
              setChannel(t.id)
              setSelectedOutlet('')
            }}
          >
            <span>{t.label}</span>
            <span className="td-channel-count">{fmtInt(channelCounts[t.id] ?? 0)}</span>
          </button>
        ))}
      </div>

      {/* Resumen general estadístico */}
      <div className="td-media-stats">
        <div className="td-media-stat">
          <span>Medios distintos</span>
          <strong>{fmtInt(outletStats.length)}</strong>
        </div>
        <div className="td-media-stat">
          <span>Notas publicadas hoy</span>
          <strong style={{ color: 'var(--td-up)' }}>{fmtInt(totalToday)}</strong>
        </div>
        <div className="td-media-stat">
          <span>Notas mostradas ({channel === 'todos' ? 'total' : channel})</span>
          <strong>{fmtInt(scopedItems.length)}</strong>
        </div>
        <div className="td-media-stat">
          <span>Medio con más notas</span>
          <strong title={topOutlet?.outlet ?? '—'}>
            {topOutlet ? `${topOutlet.outlet} (${topOutlet.total})` : '—'}
          </strong>
        </div>
      </div>

      {loading && !allItems.length ? (
        <div className="td-empty">Consultando medios y titulares en tiempo real…</div>
      ) : error && !allItems.length ? (
        <div className="td-empty">No se pudieron obtener noticias en este momento: {error.message}</div>
      ) : !scopedItems.length ? (
        <div className="td-empty">
          {selectedStateName ? (
            <>
              <strong>Sin menciones locales explícitas de {selectedStateName} en los titulares actuales.</strong>
              <p style={{ margin: '6px auto 12px', maxWidth: 520, fontSize: 12.5 }}>
                Las notas obtenidas para “{topic}” tienen cobertura nacional o no nombran a {selectedStateName} ni sus ciudades principales en el titular. Esto evita confundir notas nacionales con noticias locales.
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="td-btn-primary" onClick={onClearState}>
                  Ver todas las notas nacionales ({fmtInt(allItems.length)})
                </button>
                <a
                  href={`https://news.google.com/search?q=${encodeURIComponent(`${topic} ${selectedStateName}`)}&hl=es-419&gl=MX&ceid=MX:es-419`}
                  target="_blank"
                  rel="noreferrer"
                  className="td-btn-ghost"
                  style={{ textDecoration: 'none' }}
                >
                  Buscar “{topic} {selectedStateName}” en Google Noticias ↗
                </a>
              </div>
            </>
          ) : (
            <>No hay notas que coincidan con este filtro.</>
          )}
        </div>
      ) : (
        <div className="td-media-grid">
          {/* Izquierda: tabla estadística de medios */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Medios y volumen de publicación</strong>
              {selectedOutlet && (
                <button type="button" className="td-btn-ghost" onClick={() => setSelectedOutlet('')}>
                  Ver todos
                </button>
              )}
            </div>
            <div className="td-outlet-table">
              {outletStats.map((o) => {
                const active = selectedOutlet === o.outlet
                return (
                  <button
                    key={o.outlet}
                    type="button"
                    className={`td-outlet-row${active ? ' is-selected' : ''}`}
                    onClick={() => setSelectedOutlet(active ? '' : o.outlet)}
                    aria-pressed={active}
                  >
                    <div className="td-outlet-row-top">
                      <span className="td-outlet-name">{o.outlet}</span>
                      <span className="td-outlet-nums">
                        {o.todayCount > 0 && <span className="td-pill-today">{o.todayCount} hoy</span>}
                        <span className="td-pill-total">
                          {o.total} {o.total === 1 ? 'nota' : 'notas'}
                        </span>
                      </span>
                    </div>
                    <div className="td-outlet-bar">
                      <i style={{ width: `${Math.max(4, o.share)}%` }} />
                    </div>
                    <div className="td-outlet-meta">
                      <span>
                        {o.authorList.length > 0
                          ? `Firmas detectadas: ${o.authorList.length} (${o.authorList.slice(0, 2).join(', ')})`
                          : 'Por redacción (RSS sin firma individual)'}
                      </span>
                      <span>{o.share.toFixed(1)}% · {o.latest ? timeAgo(o.latest) : ''}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Derecha: noticias filtradas del medio elegido o todas */}
          <div>
            <div className="td-articles-toolbar">
              <strong style={{ fontSize: 13, marginRight: 'auto' }}>
                {selectedOutlet ? `Noticias de ${selectedOutlet}` : 'Todas las noticias'} ({fmtInt(visibleArticles.length)})
              </strong>
              <input
                type="search"
                className="td-articles-search"
                value={headlineQuery}
                onChange={(e) => setHeadlineQuery(e.target.value)}
                placeholder="Filtrar titular o medio…"
                aria-label="Filtrar titular o medio"
              />
            </div>
            <div className="td-article-list">
              {visibleArticles.map((it) => (
                <a
                  key={it.url || `${it.outlet}-${it.title}`}
                  className="td-article"
                  href={it.url || '#'}
                  target="_blank"
                  rel="noreferrer"
                >
                  <div className="td-article-title">{it.title}</div>
                  <div className="td-article-meta">
                    <span className="td-article-outlet">{it.outlet}</span>
                    {it.today && <span className="td-pill-today">Hoy</span>}
                    <span className="td-article-author">
                      {it.author ? `Por ${it.author}` : 'Redacción'}
                    </span>
                    <span>{it.published ? timeAgo(it.published) : ''}</span>
                  </div>
                </a>
              ))}
              {!visibleArticles.length && (
                <div className="td-empty">Sin titulares que coincidan con “{headlineQuery}”.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
