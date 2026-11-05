import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { LocateFixed } from 'lucide-react'
import { novedadAprobada } from '../../shared/control.js'
import { useControl } from '../lib/control.tsx'
import { ESTABLECIMIENTOS, TIPOS_VISITA, etiqueta, fechaCO } from '../../shared/visitas.js'
import Mapa, { type Punto } from '../components/Mapa.tsx'
import { api } from '../lib/api.ts'
import { puede, useSesion } from '../lib/sesion.tsx'

interface Visita {
  id: number
  userId: number
  nombre: string
  tipo: string
  establecimiento: string | null
  nota: string
  lat: number
  lng: number
  precision: number | null
  at: string
}

type Ubicacion = { lat: number; lng: number; precision: number }
const COLORES = ['#0369a1', '#15803d', '#b45309', '#7e22ce', '#be123c', '#0f766e', '#4d7c0f', '#a21caf']
const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

/** Mi ubicación en tiempo real (mientras la pantalla está abierta). */
function useUbicacion() {
  const [yo, setYo] = useState<Ubicacion | null>(null)
  const [error, setError] = useState(() => ('geolocation' in navigator ? '' : 'Este dispositivo no da la ubicación. Toca el mapa para marcar el punto.'))
  useEffect(() => {
    if (!('geolocation' in navigator)) return
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setYo({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) })
        setError('')
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'No diste permiso de ubicación. Actívalo en el navegador o en el celular, o toca el mapa para marcar el punto.' : 'No se pudo obtener tu ubicación. Toca el mapa para marcar el punto.'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [])
  return { yo, error }
}

export default function Visitas() {
  const { usuario } = useSesion()
  // «Ajustes al diseño»: ícono de línea y textos sin «de Colombia» (la hora sigue siendo la de Colombia)
  const ajustes = novedadAprobada(useControl().content, 'diseno-ajustes')
  const registra = puede(usuario, 'visitas.registrar')
  const { yo, error: errorUbicacion } = useUbicacion()
  const [marcado, setMarcado] = useState<{ lat: number; lng: number; precision: number | null } | null>(null)
  const [tipo, setTipo] = useState('')
  const [establecimiento, setEstablecimiento] = useState('')
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  const [visitas, setVisitas] = useState<Visita[]>([])
  const [puedeTodos, setPuedeTodos] = useState(false)
  const [todos, setTodos] = useState(false)
  const [filtroPersona, setFiltroPersona] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')
  const [errorLista, setErrorLista] = useState('')

  const cargar = useCallback(async () => {
    try {
      const q = new URLSearchParams()
      if (todos) q.set('todos', '1')
      if (todos && filtroPersona) q.set('usuario', filtroPersona)
      if (filtroTipo) q.set('tipo', filtroTipo)
      const d = await api<{ visitas: Visita[]; puedeTodos: boolean }>(`/visitas?${q}`)
      setVisitas(d.visitas)
      setPuedeTodos(d.puedeTodos)
      setErrorLista('')
    } catch (e) {
      setErrorLista((e as Error).message)
    }
  }, [todos, filtroPersona, filtroTipo])

  // la lista se actualiza sola cada 20 segundos
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- trae la lista del servidor (sistema externo)
    cargar()
    const t = window.setInterval(cargar, 20000)
    return () => window.clearInterval(t)
  }, [cargar])

  const personas = useMemo(() => {
    const m = new Map<number, string>()
    for (const v of visitas) m.set(v.userId, v.nombre)
    return [...m].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [visitas])

  const puntos: Punto[] = useMemo(() => {
    const color = new Map<number, string>()
    return visitas.map((v) => {
      if (!color.has(v.userId)) color.set(v.userId, COLORES[color.size % COLORES.length])
      return { id: v.id, lat: v.lat, lng: v.lng, color: color.get(v.userId), lineas: [v.nombre, etiqueta(TIPOS_VISITA, v.tipo), v.establecimiento ? etiqueta(ESTABLECIMIENTOS, v.establecimiento) : '', fechaCO(v.at), v.nota].filter(Boolean) }
    })
  }, [visitas])

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!marcado) return setMensaje({ ok: false, texto: 'Marca el punto: toca «Usar mi ubicación» o toca el mapa.' })
    if (!tipo) return setMensaje({ ok: false, texto: 'Elige el tipo de visita.' })
    setGuardando(true)
    setMensaje(null)
    try {
      const { visita } = await api<{ visita: Visita }>('/visitas', { method: 'POST', body: { lat: marcado.lat, lng: marcado.lng, precision: marcado.precision, tipo, establecimiento: establecimiento || null, nota } })
      setMensaje({ ok: true, texto: `Visita registrada: ${visita.nombre} · ${etiqueta(TIPOS_VISITA, visita.tipo)} · ${fechaCO(visita.at)}${ajustes ? '' : ' (hora de Colombia)'}` })
      setMarcado(null)
      setNota('')
      cargar()
    } catch (err) {
      setMensaje({ ok: false, texto: (err as Error).message })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold sm:text-2xl">Visitas</h2>

      <div data-guia="visitas-mapa" className="space-y-2">
        <Mapa puntos={puntos} yo={yo} centrarEnMi={registra} marcado={marcado} onMarcar={registra ? (lat, lng) => setMarcado({ lat, lng, precision: null }) : undefined} />
        <p className="text-sm text-slate-600" aria-live="polite">
          {yo ? `Tu ubicación en tiempo real: precisión de ${yo.precision} m.` : errorUbicacion || 'Buscando tu ubicación…'}
          {registra && ' Toca el mapa para marcar otro punto.'}
        </p>
      </div>

      {registra && (
        <form onSubmit={guardar} data-guia="visitas-tipo" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold">Registrar visita</h3>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!yo} onClick={() => yo && setMarcado(yo)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-sky-700 px-4 font-medium text-sky-800 disabled:opacity-50">
              {ajustes ? <LocateFixed aria-hidden className="size-5" /> : '📍'} Usar mi ubicación
            </button>
            <span className="text-sm text-slate-600">{marcado ? `Punto: ${marcado.lat.toFixed(6)}, ${marcado.lng.toFixed(6)}` : 'Sin punto marcado'}</span>
          </div>
          <label className="block">
            <span className="text-sm font-medium">Tipo de visita</span>
            <select required value={tipo} onChange={(e) => setTipo(e.target.value)} className={campo}>
              <option value="">Elige…</option>
              {TIPOS_VISITA.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium">Establecimiento (opcional)</span>
            <select value={establecimiento} onChange={(e) => setEstablecimiento(e.target.value)} className={campo}>
              <option value="">Sin indicar</option>
              {ESTABLECIMIENTOS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium">Nota (opcional)</span>
            <input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} className={campo} />
          </label>
          <p className="text-sm text-slate-600">{ajustes ? `Quedará con tu nombre (${usuario?.nombre}), la fecha y la hora del momento en que guardes.` : `Quedará con tu nombre (${usuario?.nombre}) y la fecha y hora de Colombia del momento en que guardes.`}</p>
          <button disabled={guardando} className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white disabled:opacity-60">
            {guardando ? 'Guardando…' : 'Guardar visita'}
          </button>
          {mensaje && <p role="status" className={`text-sm ${mensaje.ok ? 'text-green-800' : 'text-red-700'}`}>{mensaje.texto}</p>}
        </form>
      )}

      <section data-guia="visitas-lista" className="space-y-3">
        <div data-guia="visitas-filtro" className="flex flex-wrap items-end gap-3">
          <h3 className="mr-auto basis-full font-semibold sm:basis-auto">{todos ? 'Visitas del equipo' : 'Mis visitas'}</h3>
          {puedeTodos && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={todos} onChange={(e) => { setTodos(e.target.checked); setFiltroPersona('') }} className="size-5" />
              Todo el equipo
            </label>
          )}
          {todos && (
            <select aria-label="Persona" value={filtroPersona} onChange={(e) => setFiltroPersona(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 sm:w-auto sm:max-w-xs">
              <option value="">Todas las personas</option>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          )}
          <select aria-label="Tipo de visita" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 sm:w-auto sm:max-w-xs">
            <option value="">Todos los tipos</option>
            {TIPOS_VISITA.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>
        {errorLista && <p className="text-sm text-red-700">{errorLista}</p>}
        {!visitas.length && !errorLista && <p className="text-slate-600">Todavía no hay visitas registradas.</p>}
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {visitas.map((v) => (
            <li key={v.id} className="p-3">
              <p className="font-medium">{v.nombre} · {etiqueta(TIPOS_VISITA, v.tipo)}</p>
              <p className="text-sm text-slate-600">{fechaCO(v.at)}{v.establecimiento ? ` · ${etiqueta(ESTABLECIMIENTOS, v.establecimiento)}` : ''}</p>
              {v.nota && <p className="text-sm">{v.nota}</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
