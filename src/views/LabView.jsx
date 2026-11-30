import PageHeader from '../components/PageHeader.jsx'
import { Segmented } from '../components/ui.jsx'
import ExploreView from './ExploreView.jsx'
import TopView from './TopView.jsx'
import TrendsView from './TrendsView.jsx'

const SUBVIEWS = [
  { value: 'comparar', label: 'Comparar temas' },
  { value: 'top', label: 'Top en México' },
  { value: 'trends', label: 'Google Trends (CSV)' },
]

// Estadística a fondo: las herramientas del primer demo, agrupadas en sub-pestañas.
// openArticle(title, project) lleva un artículo a "Comparar temas".
export default function LabView({ sub, setSub, project, setProject, selected, setSelected, openArticle }) {
  return (
    <div className="page">
      <PageHeader title="Laboratorio" subtitle="Estadística a fondo: picos, vida media, correlación y desfase.">
        <Segmented options={SUBVIEWS} value={sub} onChange={setSub} />
      </PageHeader>
      {sub === 'comparar' && <ExploreView project={project} setProject={setProject} selected={selected} setSelected={setSelected} />}
      {sub === 'top' && <TopView onExplore={openArticle} />}
      {sub === 'trends' && <TrendsView />}
    </div>
  )
}
