import { useEffect, useRef, useState } from 'react'
import { downloadXlsx, fileSlug } from '../features/reports/xlsx.js'
import Icon from './Icon.jsx'

// Reporte en PDF (alcance 2.9): se imprime la pantalla tal como se ve, con un encabezado de
// reporte (título, filtros, fecha) y sin menú ni botones (estilos @media print en styles.css).
// En el diálogo de impresión se elige "Guardar como PDF". Las gráficas y el mapa son SVG, así
// que salen nítidos. El título de la pestaña se usa como nombre sugerido del archivo.
export function printReport({ title, subtitle }) {
  const head = document.createElement('header')
  head.className = 'print-head'
  const now = new Date()
  const stamp = now.toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })
  head.innerHTML = '<div class="print-brand">Radar de tendencias · México</div><h1></h1><p class="print-sub"></p><p class="print-meta"></p>'
  head.querySelector('h1').textContent = title
  head.querySelector('.print-sub').textContent = subtitle ?? ''
  head.querySelector('.print-meta').textContent = `Generado el ${stamp}. Información estadística y agregada; las cifras son aproximadas y dependen de cada fuente.`
  const main = document.querySelector('.main') ?? document.body
  main.prepend(head)
  const before = document.title
  document.title = `reporte-${fileSlug(title)}-${now.toLocaleDateString('en-CA')}`
  const cleanup = () => {
    head.remove()
    document.title = before
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup)
  // Un cuadro para que el navegador acomode el encabezado antes de abrir el diálogo.
  requestAnimationFrame(() => {
    window.print()
    // Safari en iPhone no siempre lanza afterprint.
    setTimeout(() => head.isConnected && document.visibilityState === 'visible' && cleanup(), 60_000)
  })
}

/**
 * Botones "Excel" y "PDF" para el encabezado de una pantalla.
 *   excel(): { filename, sheets: [{ name, header, rows }] } — se arma al tocar el botón.
 *   report: { title, subtitle } del encabezado del PDF.
 */
export default function ExportButtons({ excel, report, disabled }) {
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  // El menú se cierra al tocar fuera o con Esc.
  useEffect(() => {
    if (!open) return
    const outside = (e) => !box.current?.contains(e.target) && setOpen(false)
    const key = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const toExcel = () => {
    setOpen(false)
    try {
      const { filename, sheets } = excel()
      downloadXlsx(filename, sheets)
      setError(null)
    } catch (e) {
      setError(e.message)
    }
  }
  const toPdf = () => {
    setOpen(false)
    printReport(report)
  }

  return (
    <span className="export-menu no-print" ref={box}>
      <button type="button" className="btn btn-sm" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-haspopup="menu" aria-expanded={open} title="Descargar">
        <Icon name="download" size={14} /> <span className="hide-sm">Descargar</span>
      </button>
      {open && (
        <span className="export-list" role="menu">
          {excel && (
            <button type="button" role="menuitem" onClick={toExcel}>
              <Icon name="download" size={15} /> Excel
            </button>
          )}
          {report && (
            <button type="button" role="menuitem" onClick={toPdf}>
              <Icon name="file" size={15} /> PDF
            </button>
          )}
        </span>
      )}
      {error && (
        <span className="export-error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
