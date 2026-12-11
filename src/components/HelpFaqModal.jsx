import { Sheet } from './Dialog.jsx'

const FAQS = [
  {
    q: '¿Cuál es la diferencia entre PULSO y BUSCAR?',
    a: 'PULSO muestra el monitoreo general de lo que está dominando la conversación y las categorías en crecimiento. BUSCAR permite consultar un tema puntual o explorar qué busca la gente en una zona geográfica.',
  },
  {
    q: '¿Hasta qué nivel geográfico llegan los datos?',
    a: 'Actualmente puedes filtrar por País, Estado y Ciudad / Municipio (más de 240 localidades en México). El selector de Colonia ya está preparado en la arquitectura para futuras fuentes hiperlocales.',
  },
  {
    q: '¿De dónde salen los filtros de Edades y Sexo?',
    a: 'Los buscadores públicos no entregan demografía individual; el sistema usa un perfil estimado con microdatos de la ENDUTIH (INEGI) por entidad y categoría.',
  },
  {
    q: '¿Qué redes sociales están disponibles?',
    a: 'Google (Trends / Búsquedas) y YouTube están activos hoy. Instagram, Facebook (Meta) y TikTok están preparados en el catálogo para integrarse en cuanto se conecten sus APIs comerciales.',
  },
  {
    q: '¿Cómo funcionan los reportes?',
    a: 'Puedes exportar en Excel (.xlsx), CSV o imprimir en PDF eligiendo orientación, tamaño de hoja y los bloques a incluir.',
  },
]

export default function HelpFaqModal({ onClose }) {
  return (
    <Sheet title="Ayuda y Preguntas Frecuentes (FAQs)" onClose={onClose}>
      <div className="ws-modal-grid">
        {FAQS.map((item) => (
          <div key={item.q} className="ws-faq-item">
            <h4>{item.q}</h4>
            <p>{item.a}</p>
          </div>
        ))}
      </div>
    </Sheet>
  )
}
