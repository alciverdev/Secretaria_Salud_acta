import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { enPausa, type Content } from '../../shared/control.js'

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

  useEffect(() => {
    const ac = new AbortController()
    fetch(`${API}/api/config`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { name: string; content: Content; apk?: Estado['apk'] }) => {
        const nuevo = { name: d.name, content: d.content ?? {}, listo: true, apk: d.apk ?? null }
        setEstado(nuevo)
        try {
          localStorage.setItem(CACHE, JSON.stringify(nuevo))
        } catch {
          /* sin almacenamiento: no pasa nada */
        }
      })
      .catch(() => setEstado((e) => ({ ...e, listo: true })))
    return () => ac.abort()
  }, [])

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
