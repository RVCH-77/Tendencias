import { useState } from 'react'
import { NETWORK_ICONS } from '../lib/sources/index.js'
import { NETWORKS } from '../lib/sources/socialNews.js'
import { timeAgo } from '../utils/time.js'
import RankList from './RankList.jsx'
import SourceCard from './SourceCard.jsx'

const TOP = 10

function NetworkTag({ id }) {
  const n = NETWORKS.find((x) => x.id === id)
  return (
    <span className="net-tag">
      <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
        <path d={NETWORK_ICONS[id]} fill="currentColor" />
      </svg>
      {n.name.replace(' (Twitter)', '')}
    </span>
  )
}

// Mezcla las listas de cada red por turnos (1ª de TikTok, 1ª de Instagram…) sin repetir notas.
function interleave(lists) {
  const seen = new Set()
  const out = []
  for (let i = 0; out.length < TOP * lists.length && lists.some((l) => l.items[i]); i++) {
    for (const { network, items } of lists) {
      const it = items[i]
      if (it && !seen.has(it.url)) {
        seen.add(it.url)
        out.push({ ...it, network })
      }
    }
  }
  return out
}

/**
 * Lo viral en TikTok, Instagram, X y Facebook en una sola tarjeta, con filtro por red.
 * state: useAsync con un arreglo [{ items, updated }] en el orden de NETWORKS.
 */
export default function ViralCard({ state, periodText, region }) {
  const [net, setNet] = useState('all')
  const lists = (state.data ?? []).map((d, i) => ({ network: NETWORKS[i].id, items: d.items }))
  const items = net === 'all' ? interleave(lists) : lists.find((l) => l.network === net)?.items.map((it) => ({ ...it, network: net })) ?? []
  const place = region?.world ? 'internacionales' : region?.label ? `de ${region.label}` : 'mexicanos'

  return (
    <SourceCard
      id="social"
      title="Lo viral en redes"
      subtitle={`TikTok, Instagram, X y Facebook · ${region?.label ?? 'México'} · ${periodText}`}
      note="Vía medios"
      noteTip={`Estas redes no publican sus tendencias de forma abierta. Mostramos lo que los medios ${place} reportan como viral o tendencia en cada una (Google Noticias).`}
      state={state}
      updated={state.data?.[0]?.updated}
    >
      <div className="tab-chips" role="tablist" aria-label="Red social">
        {[{ id: 'all', name: 'Todas' }, ...NETWORKS].map((n) => (
          <button key={n.id} type="button" role="tab" aria-selected={n.id === net} className="tab-chip" onClick={() => setNet(n.id)}>
            {n.name.replace(' (Twitter)', '')}
          </button>
        ))}
      </div>
      <RankList
        limit={10}
        showBars={false}
        items={items.slice(0, 30).map((it) => ({
          key: it.url,
          title: it.title,
          href: it.url,
          meta: (
            <>
              <NetworkTag id={it.network} />
              <span className="meta-item">{it.outlet}</span>
              <span className="meta-item meta-fixed">{timeAgo(it.published)}</span>
            </>
          ),
        }))}
      />
    </SourceCard>
  )
}
