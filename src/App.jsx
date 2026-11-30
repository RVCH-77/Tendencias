import { lazy, Suspense, useEffect, useState } from 'react'
import AccountMenu, { AccountCard, AccountPanel } from './components/AccountMenu.jsx'
import { Sheet } from './components/Dialog.jsx'
import Icon from './components/Icon.jsx'
import ParticleField from './components/ParticleField.jsx'
import useHashRoute, { navigate } from './hooks/useHashRoute.js'
import usePendingRequests from './hooks/usePendingRequests.js'
import { COUNTRY_NAME } from './lib/countries.js'
import { MEXICO } from './lib/regions.js'
import { LAB_EXAMPLES as EXAMPLES } from './lib/labExamples.js'

// Cada pantalla se descarga al abrirla (la librería de gráficas, el mapa… solo los bajan las que
// los usan). Después de mostrar la primera, las demás que permite el rol se bajan en segundo plano
// (prefetch), así cambiar de pantalla sigue siendo instantáneo.
const VIEWS = {
  pulso: () => import('./views/PulseView.jsx'),
  estados: () => import('./views/StatesView.jsx'),
  tema: () => import('./views/TopicView.jsx'),
  busquedas: () => import('./views/SearchesView.jsx'),
  comparar: () => import('./views/CompareView.jsx'),
  categorias: () => import('./views/CategoriesView.jsx'),
  lab: () => import('./views/LabView.jsx'),
  consultas: () => import('./views/SavedView.jsx'),
  admin: () => import('./views/AdminView.jsx'),
}
const PulseView = lazy(VIEWS.pulso)
const StatesView = lazy(VIEWS.estados)
const TopicView = lazy(VIEWS.tema)
const SearchesView = lazy(VIEWS.busquedas)
const CompareView = lazy(VIEWS.comparar)
const CategoriesView = lazy(VIEWS.categorias)
const LabView = lazy(VIEWS.lab)
const SavedView = lazy(VIEWS.consultas)
const AdminView = lazy(VIEWS.admin)

// Mientras llega el archivo de una pantalla (normalmente una fracción de segundo).
function ViewLoading() {
  return (
    <div className="page" aria-busy="true">
      <div className="view-loading" />
    </div>
  )
}

// El Laboratorio (estadística a fondo) está oculto por ahora. Para mostrarlo: true.
const SHOW_LAB = false

// Cada sección exige un permiso del rol del usuario (server/config/permissions.js); con una
// lista, basta cualquiera de ellos. `also`: además, al menos uno de estos (Mis consultas solo
// sirve si puede ver alguna pantalla que se pueda guardar). Aquí solo se oculta; lo que de verdad
// protege los datos es el servidor (datos.consultar, consultas.guardar, usuarios.*, roles.administrar).
const NAV = [
// group: bajo qué título va en el menú lateral (NAV_GROUPS). short: el nombre en la barra de abajo
// del celular, donde cabe poco.
  { id: 'pulso', group: 'explorar', label: 'Pulso', short: 'Pulso', icon: 'pulse', permission: 'pulso.ver' },
  { id: 'estados', group: 'explorar', label: 'Por estado', short: 'Estados', icon: 'pin', permission: 'estados.ver' },
  { id: 'tema', group: 'explorar', label: 'Analizar tema', short: 'Tema', icon: 'target', permission: 'tema.ver' },
  { id: 'busquedas', group: 'explorar', label: 'Qué busca la gente', short: 'Búsquedas', icon: 'search', permission: 'busquedas.ver' },
  { id: 'comparar', group: 'explorar', label: 'Comparar términos', short: 'Comparar', icon: 'compare', permission: 'comparar.ver' },
  { id: 'categorias', group: 'explorar', label: 'Categorías', short: 'Categorías', icon: 'layers', permission: 'categorias.ver' },
  SHOW_LAB && { id: 'lab', group: 'explorar', label: 'Laboratorio', short: 'Lab', icon: 'flask', permission: 'lab.ver' },
  { id: 'consultas', group: 'espacio', label: 'Mis consultas', short: 'Guardadas', icon: 'star', permission: 'consultas.guardar', also: ['tema.ver', 'busquedas.ver', 'estados.ver', 'comparar.ver'] },
  { id: 'admin', group: 'espacio', label: 'Administración', short: 'Admin', icon: 'users', permission: ['usuarios.ver', 'roles.administrar'] },
].filter(Boolean)
const NAV_GROUPS = [
  { id: 'explorar', label: 'Explorar' },
  { id: 'espacio', label: 'Tu espacio' },
]

// Pantallas con dirección propia (#/consultas, #/admin/usuarios…): sobreviven a una recarga y se
// pueden compartir. Las demás viven solo en memoria.
const HASH_VIEWS = { consultas: '/consultas', admin: '/admin' }
const viewOfPath = (path) => Object.keys(HASH_VIEWS).find((id) => path === HASH_VIEWS[id] || path.startsWith(`${HASH_VIEWS[id]}/`))

export default function App({ user, onLogout, onNewRecoveryCode }) {
  const has = (p) => user.permissions.includes(p)
  const nav = NAV.filter((n) => [n.permission].flat().some(has) && (!n.also || n.also.some(has)))
  const allowed = (id) => nav.some((n) => n.id === id)
  const { path } = useHashRoute()
  const hashView = viewOfPath(path)
  const [view, setView] = useState(hashView && allowed(hashView) ? hashView : nav[0]?.id)
  // Solicitudes de cuenta por revisar: el número junto a "Administración".
  const pending = usePendingRequests(has('usuarios.ver'))
  // Celular y tablet vertical: barra abajo con las primeras 4 secciones y "Más" con el resto, el
  // tema y la cuenta (styles.css muestra la barra o el menú lateral según el ancho).
  const [menuOpen, setMenuOpen] = useState(false)
  const primary = nav.slice(0, 4)
  const more = nav.slice(4)

  // Bajar en segundo plano las demás pantallas del rol, cuando el navegador esté desocupado.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500))
    const id = idle(() => nav.forEach((n) => VIEWS[n.id]?.().catch(() => {})))
    return () => (window.cancelIdleCallback ?? clearTimeout)(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Atrás/adelante del navegador: entrar o salir de una pantalla con dirección propia.
  useEffect(() => {
    if (hashView && allowed(hashView)) setView(hashView)
    else if (!hashView) setView((v) => (HASH_VIEWS[v] ? nav[0]?.id : v))
  }, [hashView])
  const [topic, setTopic] = useState('')
  const [period, setPeriod] = useState('dia') // Hoy / Esta semana / Último mes (compartido)
  const [country, setCountry] = useState('MX') // México por omisión; '' = todos los países; ISO-2 = país filtrado

  // Consultas guardadas: botón "Guardar" en Analizar tema, Qué busca la gente, Por estado y Comparar. Al
  // abrir una desde "Mis consultas", su pantalla arranca con lo guardado (`n` la vuelve a montar).
  const canSave = has('consultas.guardar')
  const canEditCategories = has('categorias.administrar')
  const [searchStart, setSearchStart] = useState(null) // { query, n }
  const [statesStart, setStatesStart] = useState(null) // { state, compare, n }
  const [compareStart, setCompareStart] = useState(null) // { terms, period, geo, n }

  // Estado del laboratorio (se conserva al cambiar de pantalla)
  const [labSub, setLabSub] = useState('comparar')
  const [project, setProjectState] = useState(MEXICO.wiki)
  const [selected, setSelected] = useState([{ title: EXAMPLES[MEXICO.wiki][0], slot: 0 }])
  const setProject = (p) => {
    if (p === project) return
    setProjectState(p)
    setSelected([{ title: EXAMPLES[p][0], slot: 0 }])
  }

  const go = (id) => {
    if (HASH_VIEWS[id]) {
      if (hashView !== id) navigate(HASH_VIEWS[id])
    } else if (hashView) navigate('/')
    setView(id)
    window.scrollTo({ top: 0 })
  }
  const openSaved = ({ kind, params }) => {
    const n = Date.now()
    if (kind === 'tema') {
      setTopic(params.topic)
      setPeriod(params.period)
      go('tema')
    } else if (kind === 'busqueda') {
      setSearchStart({ query: params.query, n })
      go('busquedas')
    } else if (kind === 'estado') {
      setStatesStart({ ...params, n })
      go('estados')
    } else if (kind === 'comparacion') {
      setCompareStart({ ...params, n })
      go('comparar')
    }
  }
  // Analizar tema → Comparar con ese término (interés por estado y por ciudad).
  const compareTerm = (t) => {
    setCompareStart({ terms: [t], period: '90d', geo: country, n: Date.now() })
    go('comparar')
  }
  const analyze = (t) => {
    setTopic(t)
    go('tema')
  }
  // Lleva un artículo a "Comparar temas" del laboratorio.
  const openArticle = (title, articleProject = MEXICO.wiki) => {
    setProjectState(articleProject)
    setSelected([{ title, slot: 0 }])
    setLabSub('comparar')
    go('lab')
  }

  return (
    <div className="shell">
      <ParticleField density={0.45} intensity={0.55} />
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="trending" size={18} />
          </span>
          <span className="brand-name">
            Radar <small>{country === '' ? 'tendencias mundiales' : `tendencias en ${COUNTRY_NAME[country] ?? country}`}</small>
          </span>
        </div>
        <nav className="nav" aria-label="Secciones">
          {NAV_GROUPS.map((g) => {
            const items = nav.filter((n) => n.group === g.id)
            return (
              items.length > 0 && (
                <div key={g.id} className="nav-group" role="group" aria-label={g.label}>
                  <span className="nav-group-label">{g.label}</span>
                  {items.map((n) => (
                    <button key={n.id} type="button" className="nav-item" aria-current={view === n.id ? 'page' : undefined} onClick={() => go(n.id)}>
                      <Icon name={n.icon} size={18} />
                      <span>{n.label}</span>
                      {n.id === 'admin' && pending > 0 && (
                        <span className="nav-badge" title={`${pending} solicitud(es) de cuenta por revisar`}>
                          {pending}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )
            )
          })}
        </nav>
        <AccountMenu user={user} onNewRecoveryCode={onNewRecoveryCode} onLogout={onLogout} />
      </aside>

      <main className="main">
        <Suspense fallback={<ViewLoading />}>
        {!nav.length && (
          <div className="page">
            <div className="page-head">
              <div>
                <h1>Sin secciones disponibles</h1>
                <p>Tu rol ({user.role}) no tiene permiso para ninguna pantalla. Pide al administrador que te asigne uno.</p>
              </div>
            </div>
          </div>
        )}
        {view === 'pulso' && allowed('pulso') && <PulseView period={period} setPeriod={setPeriod} country={country} setCountry={setCountry} onAnalyze={allowed('tema') ? analyze : undefined} />}
        {view === 'categorias' && allowed('categorias') && <CategoriesView period={period} setPeriod={setPeriod} canEdit={canEditCategories} onAnalyze={allowed('tema') ? analyze : undefined} />}
        {view === 'tema' && allowed('tema') && (
          <TopicView topic={topic} setTopic={setTopic} period={period} setPeriod={setPeriod} country={country} setCountry={setCountry} canSave={canSave} canEditCategories={canEditCategories} onCompare={allowed('comparar') ? compareTerm : undefined} onOpenLab={SHOW_LAB && allowed('lab') ? openArticle : undefined} />
        )}
        {view === 'estados' && allowed('estados') && <StatesView key={statesStart?.n} start={statesStart} country={country} setCountry={setCountry} canSave={canSave} canEditCategories={canEditCategories} onAnalyze={allowed('tema') ? analyze : undefined} />}
        {view === 'busquedas' && allowed('busquedas') && <SearchesView key={searchStart?.n} start={searchStart?.query} country={country} setCountry={setCountry} canSave={canSave} />}
        {view === 'comparar' && allowed('comparar') && <CompareView key={compareStart?.n} start={compareStart} country={country} setCountry={setCountry} canSave={canSave} />}
        {view === 'consultas' && allowed('consultas') && <SavedView user={user} onOpen={openSaved} />}
        {view === 'admin' && allowed('admin') && <AdminView user={user} path={path} pending={pending} />}
        {SHOW_LAB && view === 'lab' && allowed('lab') && (
          <LabView
            sub={labSub}
            setSub={setLabSub}
            project={project}
            setProject={setProject}
            selected={selected}
            setSelected={setSelected}
            openArticle={openArticle}
          />
        )}
        </Suspense>
      </main>

      <nav className="tabbar" aria-label="Secciones">
        {primary.map((n) => (
          <button key={n.id} type="button" className="tab" aria-current={view === n.id ? 'page' : undefined} onClick={() => go(n.id)}>
            <Icon name={n.icon} size={22} />
            <span>{n.short}</span>
          </button>
        ))}
        <button type="button" className="tab" aria-current={more.some((n) => n.id === view) ? 'page' : undefined} aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
          <Icon name="menu" size={22} />
          <span>Más</span>
          {pending > 0 && more.some((n) => n.id === 'admin') && <span className="tab-dot" aria-label={`${pending} solicitudes por revisar`} />}
        </button>
      </nav>
      {menuOpen && (
        <MoreMenu
          user={user}
          items={more}
          view={view}
          pending={pending}
          onGo={(id) => {
            setMenuOpen(false)
            go(id)
          }}
          onNewRecoveryCode={
            onNewRecoveryCode &&
            (() => {
              setMenuOpen(false)
              onNewRecoveryCode()
            })
          }
          onLogout={onLogout}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
  )
}

// "Más" del celular: las demás secciones y la cuenta (tema, fuentes, código, salir).
function MoreMenu({ user, items, view, pending, onGo, onNewRecoveryCode, onLogout, onClose }) {
  return (
    <Sheet title="Más" onClose={onClose}>
      {items.length > 0 && (
        <nav className="sheet-nav" aria-label="Más secciones">
          {items.map((n) => (
            <button key={n.id} type="button" className="sheet-item" aria-current={view === n.id ? 'page' : undefined} onClick={() => onGo(n.id)}>
              <Icon name={n.icon} size={20} />
              <span>{n.label}</span>
              {n.id === 'admin' && pending > 0 && <span className="nav-badge">{pending}</span>}
            </button>
          ))}
        </nav>
      )}
      <div className="sheet-account">
        <AccountCard user={user} />
      </div>
      <AccountPanel onNewRecoveryCode={onNewRecoveryCode} onLogout={onLogout} />
    </Sheet>
  )
}
