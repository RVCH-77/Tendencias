import { Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import AccountMenu, { AccountCard, AccountPanel } from './components/AccountMenu.jsx'
import { Sheet } from './components/Dialog.jsx'
import Icon from './components/Icon.jsx'
import ParticleField from './components/ParticleField.jsx'
import TopUtilityBar from './components/TopUtilityBar.jsx'
import './features/workspace.css'
import usePendingRequests from './hooks/usePendingRequests.js'
import { COUNTRY_NAME } from './utils/geo/countries.js'
import { MEXICO } from './utils/geo/regions.js'
import { LAB_EXAMPLES as EXAMPLES } from './lib/labExamples.js'
import {
  LAZY_VIEWS,
  NAV_GROUPS,
  PATH_BY_VIEW,
  SHOW_LAB,
  VIEWS,
  resolveAllowedNav,
  resolveViewFromPath,
} from './routes/navigation.js'
import { filtersStore, useFiltersStore } from './stores/filtersStore.js'

const {
  pulso: PulseWorkspace,
  buscar: SearchWorkspace,
  estados: StatesView,
  tema: TopicView,
  busquedas: SearchesView,
  comparar: CompareView,
  categorias: CategoriesView,
  lab: LabView,
  consultas: SavedView,
  admin: AdminView,
} = LAZY_VIEWS

// Mientras llega el archivo de una pantalla (normalmente una fracción de segundo).
function ViewLoading() {
  return (
    <div className="page" aria-busy="true">
      <div className="view-loading" />
    </div>
  )
}

export default function App({ user, onLogout, onNewRecoveryCode }) {
  const has = (p) => user.permissions.includes(p)
  const nav = resolveAllowedNav(user.permissions)
  const allowed = (id) => nav.some((n) => n.id === id)
  const location = useLocation()
  const navigate = useNavigate()

  const activeView = resolveViewFromPath(location.pathname)
  const view = activeView && allowed(activeView) ? activeView : nav[0]?.id
  const defaultPath = nav[0]?.path ?? '/'

  // Solicitudes de cuenta por revisar: el número junto a "Administración".
  const pending = usePendingRequests(has('usuarios.ver'))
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

  const topic = useFiltersStore((s) => s.topic)
  const period = useFiltersStore((s) => s.period)
  const country = useFiltersStore((s) => s.country)
  const setTopic = (value) => filtersStore.setState({ topic: value })
  const setPeriod = (value) => filtersStore.setState({ period: value })
  const setCountry = (value) => filtersStore.setState({ country: value })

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
    const target = PATH_BY_VIEW[id] ?? defaultPath
    if (location.pathname !== target) navigate(target)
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

  const compareTerm = (t) => {
    setCompareStart({ terms: [t], period: '90d', geo: country, n: Date.now() })
    go('comparar')
  }
  const analyze = (t) => {
    setTopic(t)
    go('tema')
  }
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
        <TopUtilityBar onLogout={onLogout} />
        {(allowed('pulso') || allowed('buscar')) && (
          <div className="mode-tabs" role="tablist" aria-label="Módulos principales">
            {allowed('pulso') && (
              <button
                type="button"
                role="tab"
                aria-selected={view === 'pulso'}
                className={`mode-tab mode-tab--pulse${view === 'pulso' ? ' is-active' : ''}`}
                onClick={() => go('pulso')}
              >
                <Icon name="pulse" size={18} />
                <span>PULSO</span>
              </button>
            )}
            {allowed('buscar') && (
              <button
                type="button"
                role="tab"
                aria-selected={view === 'buscar'}
                className={`mode-tab mode-tab--search${view === 'buscar' ? ' is-active' : ''}`}
                onClick={() => go('buscar')}
              >
                <Icon name="search" size={18} />
                <span>BUSCAR</span>
              </button>
            )}
          </div>
        )}
        <Suspense fallback={<ViewLoading />}>
          {!nav.length ? (
            <div className="page">
              <div className="page-head">
                <div>
                  <h1>Sin secciones disponibles</h1>
                  <p>Tu rol ({user.role}) no tiene permiso para ninguna pantalla. Pide al administrador que te asigne uno.</p>
                </div>
              </div>
            </div>
          ) : (
            <Routes>
              {allowed('pulso') && (
                <Route
                  path="/pulso"
                  element={
                    <PulseWorkspace
                      period={period}
                      setPeriod={setPeriod}
                      country={country}
                      setCountry={setCountry}
                      onAnalyze={allowed('tema') ? analyze : undefined}
                    />
                  }
                />
              )}
              {allowed('buscar') && (
                <Route
                  path="/buscar"
                  element={
                    <SearchWorkspace
                      period={period}
                      setPeriod={setPeriod}
                      country={country}
                      setCountry={setCountry}
                      canSave={canSave}
                      canEditCategories={canEditCategories}
                      canSeeStates={allowed('estados')}
                      canSeeTopic={allowed('tema')}
                      canSeeSearches={allowed('busquedas')}
                      onCompare={allowed('comparar') ? compareTerm : undefined}
                      onAnalyze={allowed('tema') ? analyze : undefined}
                    />
                  }
                />
              )}
              {allowed('categorias') && (
                <Route
                  path="/categorias"
                  element={<CategoriesView period={period} setPeriod={setPeriod} canEdit={canEditCategories} onAnalyze={allowed('tema') ? analyze : undefined} />}
                />
              )}
              {allowed('tema') && (
                <Route
                  path="/tema"
                  element={
                    <TopicView
                      topic={topic}
                      setTopic={setTopic}
                      period={period}
                      setPeriod={setPeriod}
                      country={country}
                      setCountry={setCountry}
                      canSave={canSave}
                      canEditCategories={canEditCategories}
                      onCompare={allowed('comparar') ? compareTerm : undefined}
                      onOpenLab={SHOW_LAB && allowed('lab') ? openArticle : undefined}
                    />
                  }
                />
              )}
              {allowed('estados') && (
                <Route
                  path="/estados"
                  element={
                    <StatesView
                      key={statesStart?.n}
                      start={statesStart}
                      country={country}
                      setCountry={setCountry}
                      canSave={canSave}
                      canEditCategories={canEditCategories}
                      onAnalyze={allowed('tema') ? analyze : undefined}
                    />
                  }
                />
              )}
              {allowed('busquedas') && (
                <Route
                  path="/busquedas"
                  element={<SearchesView key={searchStart?.n} start={searchStart?.query} country={country} setCountry={setCountry} canSave={canSave} />}
                />
              )}
              {allowed('comparar') && (
                <Route
                  path="/comparar"
                  element={<CompareView key={compareStart?.n} start={compareStart} country={country} setCountry={setCountry} canSave={canSave} />}
                />
              )}
              {allowed('consultas') && <Route path="/consultas" element={<SavedView user={user} onOpen={openSaved} />} />}
              {allowed('admin') && <Route path="/admin/*" element={<AdminView user={user} pending={pending} />} />}
              {SHOW_LAB && allowed('lab') && (
                <Route
                  path="/lab"
                  element={
                    <LabView
                      sub={labSub}
                      setSub={setLabSub}
                      project={project}
                      setProject={setProject}
                      selected={selected}
                      setSelected={setSelected}
                      openArticle={openArticle}
                    />
                  }
                />
              )}
              <Route path="*" element={<Navigate to={defaultPath} replace />} />
            </Routes>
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
