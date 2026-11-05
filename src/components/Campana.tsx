import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { fechaCO } from '../../shared/visitas.js'
import { api } from '../lib/api.ts'
import Paginado from './Paginado.tsx'
import { useNovedad } from '../lib/novedad.ts'
import { navegar } from '../lib/ruta.ts'
import { useSesion } from '../lib/sesion.tsx'

interface Aviso {
  id: number
  titulo: string
  texto: string
  ruta: string | null
  leido: boolean
  creado: string
}

/** Campana de notificaciones (novedad «notificaciones»): número rojo con los no leídos y la lista al tocarla. Se revisa cada minuto. */
export default function Campana({ className = '' }: { className?: string }) {
  const activa = useNovedad('notificaciones')
  // «Mejoras a la validación»: en el celular la lista se abre de lado a lado, dentro de la pantalla
  const completa = useNovedad('identidad-mejoras')
  const { usuario } = useSesion()
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const [sinLeer, setSinLeer] = useState(0)
  const [abierta, setAbierta] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  const cargar = useCallback(() => {
    api<{ avisos: Aviso[]; sinLeer: number }>('/avisos')
      .then((d) => {
        setAvisos(d.avisos)
        setSinLeer(d.sinLeer)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!activa || !usuario) return
    // oxlint-disable-next-line react/set-state-in-effect -- trae los avisos del servidor (sistema externo)
    cargar()
    const t = window.setInterval(cargar, 60000)
    return () => window.clearInterval(t)
  }, [activa, usuario, cargar])

  useEffect(() => {
    if (!abierta) return
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierta(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierta(false)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', esc)
    }
  }, [abierta])

  if (!activa || !usuario) return null

  const abrir = () => {
    setAbierta((v) => !v)
    if (!abierta && sinLeer) {
      setSinLeer(0)
      api('/avisos/leidos', { method: 'PUT' }).catch(() => {})
    }
  }

  return (
    <div ref={caja} className={`relative ${className}`}>
      <button
        type="button"
        data-guia="campana"
        onClick={abrir}
        aria-expanded={abierta}
        aria-label={sinLeer ? `Notificaciones: ${sinLeer} sin leer` : 'Notificaciones'}
        className="relative grid size-11 place-items-center rounded-full border-2 border-current transition hover:bg-black/5"
      >
        <Bell aria-hidden className="size-5" strokeWidth={2.2} />
        {sinLeer > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-xs font-bold text-white ring-2 ring-white">{sinLeer > 9 ? '9+' : sinLeer}</span>}
      </button>
      {abierta && (
        <div className={`z-[1100] rounded-2xl bg-white p-2 text-slate-900 shadow-2xl ring-1 ring-black/10 ${completa ? 'fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.5rem)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-13 sm:w-[22rem]' : 'absolute right-0 top-13 w-[min(22rem,calc(100vw-2rem))]'}`}>
          <p className="px-2 py-1 font-semibold">Notificaciones</p>
          {!avisos.length && <p className="px-2 py-4 text-sm text-slate-500">No tienes notificaciones.</p>}
          <Paginado items={avisos} etiqueta="avisos">
            {(pagina) => (
          <ul className="max-h-[60vh] overflow-y-auto">
            {pagina.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => {
                    setAbierta(false)
                    if (a.ruta) navegar(a.ruta)
                  }}
                  className={`block w-full rounded-xl px-3 py-2 text-left hover:bg-slate-50 ${a.leido ? '' : 'bg-sky-50'}`}
                >
                  <span className="block text-sm font-semibold">{a.titulo}</span>
                  {a.texto && <span className="block text-sm text-slate-600">{a.texto}</span>}
                  <span className="block text-xs text-slate-500">{fechaCO(a.creado)}</span>
                </button>
              </li>
            ))}
          </ul>
            )}
          </Paginado>
        </div>
      )}
    </div>
  )
}
