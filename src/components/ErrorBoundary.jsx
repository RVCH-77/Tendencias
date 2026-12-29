import { Component } from 'react'

// Captura cualquier error inesperado al dibujar una pantalla para evitar la pantalla negra/vacía
// en cualquier dispositivo o navegador, mostrando un diagnóstico claro y botones de recuperación.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    this.setState({ error, info })
    if (typeof console !== 'undefined') {
      console.error('[ErrorBoundary]', error, info?.componentStack)
    }
  }

  handleRetry = () => {
    this.setState({ error: null, info: null })
  }

  handleClearAndReload = () => {
    try {
      const keepTheme = localStorage.getItem('theme')
      localStorage.clear()
      if (keepTheme) localStorage.setItem('theme', keepTheme)
    } catch {
      // modo privado
    }
    try {
      sessionStorage.clear()
    } catch {
      // modo privado
    }
    window.location.hash = '#/pulso'
    window.location.reload()
  }

  handleGoStates = () => {
    this.setState({ error: null, info: null })
    window.location.hash = '#/estados'
  }

  render() {
    if (!this.state.error) return this.props.children
    const message = String(this.state.error?.message ?? this.state.error ?? 'Error desconocido')
    const name = String(this.state.error?.name ?? 'Error')
    const stackLine = String(this.state.info?.componentStack ?? '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' → ')

    return (
      <main
        role="alert"
        style={{
          minHeight: '60vh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px 16px',
        }}
      >
        <div
          style={{
            width: 'min(560px, 100%)',
            padding: '24px',
            borderRadius: '14px',
            border: '1px solid var(--border-strong, #334155)',
            background: 'var(--surface, #0f172a)',
            color: 'var(--text, #f1f5f9)',
            display: 'grid',
            gap: '14px',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '18px' }}>Ocurrió un error al mostrar esta sección</h2>
            <p style={{ margin: '6px 0 0', fontSize: '13.5px', color: 'var(--muted, #94a3b8)' }}>
              En lugar de dejar la pantalla en negro, capturamos el detalle para que puedas continuar o reportarlo:
            </p>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '8px',
              background: 'var(--surface-2, #1e293b)',
              border: '1px solid var(--border, #334155)',
              fontSize: '12px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: '#f87171',
            }}
          >
            {`${name}: ${message}${stackLine ? `\nEn: ${stackLine}` : ''}`}
          </pre>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" className="btn btn-primary" onClick={this.handleRetry}>
              Reintentar
            </button>
            <button type="button" className="btn" onClick={this.handleGoStates}>
              Ir a Por estado
            </button>
            <button type="button" className="btn" onClick={this.handleClearAndReload}>
              Limpiar caché y recargar
            </button>
          </div>
        </div>
      </main>
    )
  }
}
