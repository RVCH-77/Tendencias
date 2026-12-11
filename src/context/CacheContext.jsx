import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createClientCache } from './cacheStorage.js'

const CacheContext = createContext(null)

export function CacheProvider({ children }) {
  const cacheRef = useRef(null)
  if (!cacheRef.current) cacheRef.current = createClientCache()

  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia?.('(display-mode: standalone)').matches : false,
  )
  const [swReady, setSwReady] = useState(false)
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const waitingWorkerRef = useRef(null)

  // Conectividad en vivo (online / offline)
  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Captura del evento nativo de instalación PWA
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    const onInstalled = () => {
      setDeferredPrompt(null)
      setIsInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  // Registro del Service Worker en producción (compatible con subrutas IIS/Apache)
  useEffect(() => {
    if (!import.meta.env?.PROD || !('serviceWorker' in navigator)) return
    const swUrl = `${import.meta.env.BASE_URL ?? './'}sw.js`
    navigator.serviceWorker
      .register(swUrl)
      .then((reg) => {
        setSwReady(true)
        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting
          setUpdateAvailable(true)
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing
          if (!worker) return
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = worker
              setUpdateAvailable(true)
            }
          })
        })
      })
      .catch(() => {})
  }, [])

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    setDeferredPrompt(null)
    return outcome === 'accepted'
  }, [deferredPrompt])

  const applyUpdate = useCallback(() => {
    if (waitingWorkerRef.current) {
      waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' })
    }
    window.location.reload()
  }, [])

  const clearCache = useCallback(() => {
    cacheRef.current.clear()
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_API_CACHE' })
  }, [])

  const value = useMemo(
    () => ({
      isOnline,
      isInstalled,
      canInstall: Boolean(deferredPrompt) && !isInstalled,
      swReady,
      updateAvailable,
      promptInstall,
      applyUpdate,
      getCached: (key) => cacheRef.current.get(key),
      setCached: (key, data, ttlMs) => cacheRef.current.set(key, data, ttlMs),
      removeCached: (key) => cacheRef.current.remove(key),
      clearCache,
    }),
    [applyUpdate, clearCache, deferredPrompt, isInstalled, isOnline, promptInstall, swReady, updateAvailable],
  )

  return <CacheContext.Provider value={value}>{children}</CacheContext.Provider>
}

export function useCache() {
  const ctx = useContext(CacheContext)
  if (!ctx) throw new Error('useCache debe usarse dentro de <CacheProvider>')
  return ctx
}
