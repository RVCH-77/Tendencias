import { useMemo, useState } from 'react'
import useAsync from '../hooks/useAsync.js'
import useKeywordVolumes from '../hooks/useKeywordVolumes.js'
import { fetchStoreTrends, storesFor } from '../lib/shopping.js'
import RankList from './RankList.jsx'
import SourceCard from './SourceCard.jsx'

const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1)

function Loading() {
  return (
    <div className="skeleton" aria-label="Cargando">
      {[70, 62, 54, 46, 38].map((w) => (
        <div key={w} className="skeleton-row">
          <span style={{ width: `${w}%` }} />
          <span style={{ width: `${w / 2}%` }} />
        </div>
      ))}
    </div>
  )
}

/**
 * "Lo que se busca comprar": General (intención de compra), Tiendas (las más buscadas) y
 * una pestaña por tienda en línea con sus categorías más buscadas y lo que la gente pregunta.
 * `shopping` es el estado de fetchShopping (General y Tiendas), que comparte con el Pulso.
 */
export default function ShoppingCard({ shopping, note, onAnalyze, region }) {
  const stores = storesFor(region)
  const TABS = [{ id: 'products', label: 'General' }, { id: 'stores', label: 'Tiendas' }, ...stores.map((s) => ({ id: s.id, label: s.label }))]
  const [pickedTab, setTab] = useState('products')
  const tab = TABS.some((t) => t.id === pickedTab) ? pickedTab : 'products'
  const store = stores.find((s) => s.id === tab)
  // Cada tienda hace 27 consultas: se piden solo al abrir su pestaña (el servidor las guarda 1 h).
  const storeState = useAsync((signal) => fetchStoreTrends(store, signal, region), [tab, region?.id], { enabled: Boolean(store) })
  // Mientras llega la nueva tienda no se muestran los datos de la anterior.
  const storeData = storeState.data?.store === tab ? storeState.data : null
  const state = store ? { ...storeState, data: storeData } : shopping
  const groups = store ? storeData?.products : shopping.data?.[tab]
  const topicOf = (g) => (store ? `${g.label} ${store.label}` : g.label)
  const shown = useMemo(() => (groups ?? []).slice(0, 30), [groups])
  const shownTexts = useMemo(() => shown.map(topicOf), [shown, store?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const vols = useKeywordVolumes(shownTexts, { enabled: region?.id === 'MX' })

  let body
  if (state.error && !state.data) body = <p className="empty">No se pudo cargar: {state.error.message}</p>
  else if (!groups) body = <Loading />
  else
    body = (
      <>
        <RankList
          limit={10}
          onAnalyze={tab === 'stores' ? undefined : onAnalyze}
          barHint={vols.ready ? 'Volumen mensual de búsquedas (Google Ads)' : 'Qué tan arriba y qué tan seguido aparece en las sugerencias de Google (no son ventas ni número de búsquedas)'}
          items={shown.map((g) => ({
            key: g.key,
            title: tab === 'stores' ? capitalize(g.label) : g.label,
            topic: topicOf(g),
            value: vols.ready && (vols.get(topicOf(g)) ?? 0) > 0 ? vols.get(topicOf(g)) : g.score,
            valueLabel: vols.label(topicOf(g)),
            meta: (g.intents ?? []).map((intent) => (
              <span key={intent} className="badge">
                {intent}
              </span>
            )),
          }))}
        />
        {store && storeData?.questions.length > 0 && (
          <div className="questions">
            <span>La gente pregunta si comprar en {store.label}…</span>
            <div className="chips">
              {storeData.questions.map((q) => (
                <span key={q} className="chip chip-static">
                  {q}
                </span>
              ))}
            </div>
          </div>
        )}
      </>
    )

  return (
    <SourceCard
      id="suggest"
      title="Lo que se busca comprar"
      subtitle={
        store
          ? `Google · ${region?.label ?? 'México'} · lo más buscado en ${store.label}`
          : tab === 'stores'
            ? `Google · ${region?.label ?? 'México'} · tiendas más buscadas`
            : `Google · ${region?.label ?? 'México'} · intención de compra`
      }
      note={note}
      updated={state.data?.updated}
      reload={state.reload}
    >
      <div className="tab-chips" role="tablist" aria-label="Qué ver">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} className="tab-chip" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className={state.loading && groups ? 'is-loading' : undefined}>{body}</div>
    </SourceCard>
  )
}
