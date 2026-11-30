import { useCallback, useEffect, useState } from 'react'

// Ejecuta una función asíncrona cuando cambian sus dependencias.
// Conserva el último dato mientras recarga (para no "parpadear") y permite recargar a mano.
export default function useAsync(fn, deps, { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled })
  const [nonce, setNonce] = useState(0)
  const reload = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: null }))
    fn(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ data, error: null, loading: false }))
      .catch((error) => !ctrl.signal.aborted && error.name !== 'AbortError' && setState((s) => ({ ...s, error, loading: false })))
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled])

  return { ...state, reload }
}
