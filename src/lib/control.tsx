import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { enPausa, novedadAprobada, type Content } from '../../shared/control.js'
import { APP_EN_PAUSA } from './api.ts'
import { esAndroid, fijarAprobacion, motor, sinSenalActivo } from './sinSenal.ts' // NOVEDAD:sin-senal-lectura

// Estado del Centro de control para la pantalla: se pide a /api/config al abrir y se guarda la última respuesta para cuando no hay red.
// Sin respuesta (ni guardada) la app se muestra completa: el servidor es quien manda de verdad, la pantalla solo refleja.
const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const CACHE = 'control-estado'

interface Estado {
  name: string
  content: Content
  listo: boolean
  /** App móvil publicada en el servidor (para el botón «Descargar app»), o null si no hay. */
  apk: { file: string; size: number } | null
}

const VACIO: Estado = { name: '', content: {}, listo: false, apk: null }
const Ctx = createContext<Estado>(VACIO)

function guardado(): Estado {
  try {
    const raw = localStorage.getItem(CACHE)
    return raw ? { ...(JSON.parse(raw) as Estado), listo: false } : VACIO
  } catch {
    return VACIO
  }
}

export function ControlProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>(guardado)

  const pedir = useCallback((signal?: AbortSignal) => {
    // NOVEDAD:sin-senal-lectura: con señal débil no se queda esperando; sigue con lo último recibido
    let limite = signal
    if (sinSenalActivo()) {
      const ac = new AbortController()
      signal?.addEventListener('abort', () => ac.abort())
      window.setTimeout(() => ac.abort(), 10000)
      limite = ac.signal
    }
    fetch(`${API}/api/config`, { signal: limite, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { name: string; content: Content; apk?: Estado['apk'] }) => {
        const nuevo = { name: d.name, content: d.content ?? {}, listo: true, apk: d.apk ?? null }
        fijarAprobacion(nuevo.content) // NOVEDAD:sin-senal-lectura: antes de pintar; si se desaprobó, se borra lo guardado
        setEstado(nuevo)
        try {
          localStorage.setItem(CACHE, JSON.stringify(nuevo))
        } catch {
          /* sin almacenamiento: no pasa nada */
        }
      })
      .catch(() => setEstado((e) => ({ ...e, listo: true })))
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    pedir(ac.signal)
    return () => ac.abort()
  }, [pedir])

  // «Estado de la app en el Centro y pausa en la web y el celular» (interna): la pausa (y la reactivación) se ve aunque la app ya
  // estuviera abierta: se revisa al volver a la pantalla, cada 3 minutos y en cuanto el servidor contesta que está en pausa
  const vigilar = novedadAprobada(estado.content, 'centro-estado-app')
  useEffect(() => {
    if (!vigilar) return
    const revisar = () => document.visibilityState === 'visible' && pedir()
    const t = window.setInterval(revisar, 180000)
    document.addEventListener('visibilitychange', revisar)
    window.addEventListener('focus', revisar)
    window.addEventListener(APP_EN_PAUSA, revisar)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', revisar)
      window.removeEventListener('focus', revisar)
      window.removeEventListener(APP_EN_PAUSA, revisar)
    }
  }, [vigilar, pedir])

  // NOVEDAD:sin-senal-lectura: al volver la señal se vuelve a pedir lo del Centro
  const sinSenal = esAndroid() && novedadAprobada(estado.content, 'sin-senal-lectura')
  useEffect(() => {
    if (!sinSenal) return
    const otra = () => pedir()
    const quitar = motor.alVolver(otra)
    window.addEventListener('online', otra)
    return () => {
      quitar()
      window.removeEventListener('online', otra)
    }
  }, [sinSenal, pedir])

  return <Ctx.Provider value={estado}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useControl = () => useContext(Ctx)

/** Con la app en pausa se ve como una página caída: sin logo, nombre ni colores. */
export function Pausada() {
  const { content } = useControl()
  const mensaje = (content.devService as { message?: string } | undefined)?.message
  return (
    <main className="grid min-h-dvh place-items-center bg-white p-6 text-center text-slate-800">
      <div>
        <h1 className="text-2xl font-semibold">503 · Servicio no disponible</h1>
        <p className="mt-2 text-slate-600">{mensaje || 'El servicio no está disponible por el momento. Inténtalo más tarde.'}</p>
      </div>
    </main>
  )
}

export function PorPausa({ children }: { children: ReactNode }) {
  const { content } = useControl()
  return enPausa(content) ? <Pausada /> : children
}
