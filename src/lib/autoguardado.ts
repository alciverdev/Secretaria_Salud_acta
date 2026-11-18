import { useEffect, useRef } from 'react'
import { esperaReintento } from '../../shared/autoguardado.js'

/** NOVEDAD:autoguardado-reintento: mientras el guardado está «sin conexión», reintenta solo con espera creciente y de inmediato al volver la red o la pestaña. `reintentar` marca los cambios como pendientes (siempre se envía la última versión escrita). */
export function useReintentoAutoguardado(activa: boolean, estado: string, reintentar: () => void) {
  const intentos = useRef(0)
  const cb = useRef(reintentar)
  useEffect(() => {
    cb.current = reintentar
  })
  useEffect(() => {
    if (!activa) return
    if (estado === 'guardado') intentos.current = 0
    if (estado !== 'sinconexion') return
    const t = window.setTimeout(() => {
      intentos.current += 1
      cb.current()
    }, esperaReintento(intentos.current))
    const ya = () => cb.current()
    const visible = () => {
      if (document.visibilityState === 'visible') cb.current()
    }
    window.addEventListener('online', ya)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('online', ya)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [activa, estado])
}
