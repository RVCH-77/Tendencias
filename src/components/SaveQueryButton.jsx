import { deleteQuery, saveQuery, sameQuery, suggestName, useSavedQueries } from '../api/savedQueries.js'
import { useConfirm, usePrompt } from './Dialog.jsx'
import Icon from './Icon.jsx'

// "☆ Guardar" en el encabezado de Analizar tema, Qué busca la gente, Por estado y Comparar términos. Si esa misma
// consulta ya está guardada se ve "★ Guardada" y, al tocarlo, ofrece quitarla de Mis consultas.
export default function SaveQueryButton({ kind, params }) {
  const { items } = useSavedQueries()
  const [prompt, promptDialog] = usePrompt()
  const [confirm, confirmDialog] = useConfirm()
  const saved = items?.find((q) => sameQuery(q, kind, params))

  const onClick = async () => {
    if (saved) {
      if (await confirm({ title: `¿Quitar «${saved.name}» de Mis consultas?`, confirmLabel: 'Quitar', danger: true })) await deleteQuery(saved.id).catch(() => {})
      return
    }
    prompt({ title: 'Guardar consulta', label: 'Nombre', value: suggestName(kind, params), onSubmit: (name) => saveQuery({ name, kind, params }) })
  }

  return (
    <>
      <button type="button" className={`btn save-btn${saved ? ' is-saved' : ''}`} disabled={items === null} onClick={onClick} aria-pressed={Boolean(saved)} title={saved ? `Guardada como «${saved.name}»` : 'Guardar en Mis consultas'}>
        <Icon name={saved ? 'star-filled' : 'star'} size={16} />
        {saved ? 'Guardada' : 'Guardar'}
      </button>
      {promptDialog}
      {confirmDialog}
    </>
  )
}
