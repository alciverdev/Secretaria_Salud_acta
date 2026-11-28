import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Info, LocateFixed } from 'lucide-react'
import { novedadAprobada } from '../../shared/control.js'
import { NOMBRES_MUNICIPIOS } from '../../shared/municipios.js'
import { useControl } from '../lib/control.tsx'
import { ESTABLECIMIENTOS, TIPOS_VISITA, etiqueta, fechaCO } from '../../shared/visitas.js'
import { DatosFoto, Miniatura, VisorFoto } from '../components/Fotos.tsx'
import Mapa, { type Punto } from '../components/Mapa.tsx'
import Paginado from '../components/Paginado.tsx'
import { api } from '../lib/api.ts'
import type { Evidencia } from '../lib/evidencias.ts'
import { puede, useSesion } from '../lib/sesion.tsx'
import { useUbicacion } from '../lib/ubicacion.ts'
import { useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura

interface Visita {
  id: number
  userId: number
  nombre: string
  tipo: string
  establecimiento: string | null
  nota: string
  /** «Visitas con el establecimiento»: el nombre del establecimiento visitado (de sus actas) */
  lugar?: string | null
  lat: number
  lng: number
  precision: number | null
  at: string
  municipio?: string | null
}
interface InfoActa {
  id: number
  numero: string | null
  estado: string
  formulario: string
  establecimiento: string
  evidencias: Evidencia[]
}

const COLORES = ['#0369a1', '#15803d', '#b45309', '#7e22ce', '#be123c', '#0f766e', '#4d7c0f', '#a21caf']
const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

/** «Evidencias de las visitas»: las actas hechas en esa visita y sus fotos. */
function InfoVisita({ v, alCerrar }: { v: Visita; alCerrar: () => void }) {
  const [actas, setActas] = useState<InfoActa[] | null>(null)
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState<{ e: Evidencia; alt: string } | null>(null)
  const cerrar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    api<{ actas: InfoActa[] }>(`/visitas/${v.id}/info`)
      .then((d) => setActas(d.actas))
      .catch((e) => setError(e.message))
    cerrar.current?.focus()
  }, [v.id])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !abierta && alCerrar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [abierta, alCerrar])
  return (
    <div role="dialog" aria-modal="true" aria-label="Información de la visita" className="fixed inset-0 z-[1300] grid place-items-end bg-black/50 sm:place-items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">{etiqueta(TIPOS_VISITA, v.tipo)}</h3>
            <p className="text-sm text-slate-600">{v.nombre} · {fechaCO(v.at)}</p>
            <p className="text-sm text-slate-600">{v.municipio ? `${v.municipio} · ` : ''}{v.lat.toFixed(6)}, {v.lng.toFixed(6)}</p>
          </div>
          <button ref={cerrar} type="button" onClick={alCerrar} className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-4">Cerrar</button>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {!actas && !error && <p className="text-slate-500">Cargando…</p>}
        {actas && !actas.length && <p className="text-sm text-slate-600">Esta visita no tiene actas{v.nota ? ` · ${v.nota}` : ''}.</p>}
        {actas && actas.length > 0 && (
          <Paginado items={actas} siempre etiqueta="actas">
            {(pagina) => (
              <ul className="space-y-4">
                {pagina.map((a) => (
                  <li key={a.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                    <p className="font-semibold">{a.numero ?? 'Borrador'} · {a.formulario}</p>
                    {a.establecimiento && <p className="text-sm text-slate-700">{a.establecimiento}</p>}
                    <a href={`#/actas/${a.id}`} onClick={alCerrar} className="inline-grid min-h-11 place-items-center rounded-lg border border-sky-700 px-4 text-sm font-medium text-sky-800">Abrir el acta</a>
                    {!a.evidencias.length && <p className="text-sm text-amber-800">{a.estado === 'finalizada' ? 'Faltan evidencias.' : 'Sin fotos todavía.'}</p>}
                    {a.evidencias.length > 0 && (
                      <Paginado items={a.evidencias} siempre etiqueta="fotos">
                        {(fotos) => (
                          <ul className="space-y-3">
                            {fotos.map((e) => {
                              const alt = `Evidencia ${a.evidencias.indexOf(e) + 1} del acta ${a.numero ?? ''}`
                              return (
                                <li key={e.id} className="space-y-1">
                                  <Miniatura e={e} alt={alt} onAbrir={() => setAbierta({ e, alt })} />
                                  <DatosFoto e={e} />
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </Paginado>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Paginado>
        )}
      </div>
      {abierta && <VisorFoto e={abierta.e} alt={abierta.alt} alCerrar={() => setAbierta(null)} />}
    </div>
  )
}

export default function Visitas() {
  const { usuario } = useSesion()
  // «Ajustes al diseño»: ícono de línea y textos sin «de Colombia» (la hora sigue siendo la de Colombia)
  const { content } = useControl()
  const ajustes = novedadAprobada(content, 'diseno-ajustes')
  // «Mapa de visitas: alfileres, municipio y ubicar cada visita»
  const mejoras = novedadAprobada(content, 'visitas-mejoras')
  // «Evidencias de las visitas»: botón «Info» con las actas y fotos de cada visita
  const conInfo = novedadAprobada(content, 'evidencias')
  // «Visitas solo para consultar»: las visitas se marcan al crear el acta; aquí solo se consultan
  const consulta = novedadAprobada(content, 'visitas-solo-consulta')
  const registra = puede(usuario, 'visitas.registrar') && !consulta
  const { yo, error: errorUbicacion } = useUbicacion()
  const [marcado, setMarcado] = useState<{ lat: number; lng: number; precision: number | null } | null>(null)
  const [tipo, setTipo] = useState('')
  const [establecimiento, setEstablecimiento] = useState('')
  const [nota, setNota] = useState('')
  const [municipio, setMunicipio] = useState('')
  const [foco, setFoco] = useState<{ id: number; n: number } | null>(null)
  const [info, setInfo] = useState<Visita | null>(null)
  const mapa = useRef<HTMLDivElement>(null)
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

  const vuelta = useVueltaDeSenal() // NOVEDAD:sin-senal-lectura
  // la lista se actualiza sola cada 20 segundos
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- trae la lista del servidor (sistema externo)
    cargar()
    const t = window.setInterval(cargar, 20000)
    return () => window.clearInterval(t)
  }, [cargar, vuelta])

  const personas = useMemo(() => {
    const m = new Map<number, string>()
    for (const v of visitas) m.set(v.userId, v.nombre)
    return [...m].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [visitas])

  const puntos: Punto[] = useMemo(() => {
    const color = new Map<number, string>()
    return visitas.map((v) => {
      if (!color.has(v.userId)) color.set(v.userId, COLORES[color.size % COLORES.length])
      return { id: v.id, lat: v.lat, lng: v.lng, color: color.get(v.userId), lineas: [v.nombre, etiqueta(TIPOS_VISITA, v.tipo), v.establecimiento ? etiqueta(ESTABLECIMIENTOS, v.establecimiento) : '', mejoras && v.municipio ? v.municipio : '', fechaCO(v.at), v.nota].filter(Boolean) }
    })
  }, [visitas, mejoras])
  const ubicar = (v: Visita) => {
    setFoco((f) => ({ id: v.id, n: (f?.n ?? 0) + 1 }))
    mapa.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!marcado) return setMensaje({ ok: false, texto: 'Marca el punto: toca «Usar mi ubicación» o toca el mapa.' })
    if (!tipo) return setMensaje({ ok: false, texto: 'Elige el tipo de visita.' })
    if (mejoras && !municipio) return setMensaje({ ok: false, texto: 'Elige el municipio de la visita.' })
    setGuardando(true)
    setMensaje(null)
    try {
      const { visita } = await api<{ visita: Visita }>('/visitas', { method: 'POST', body: { lat: marcado.lat, lng: marcado.lng, precision: marcado.precision, tipo, establecimiento: establecimiento || null, nota, ...(mejoras ? { municipio } : {}) } })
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

      <div ref={mapa} data-guia="visitas-mapa" className="space-y-2">
        <Mapa puntos={puntos} yo={yo} centrarEnMi={registra} marcado={marcado} alfiler={mejoras} foco={mejoras ? foco : null} onMarcar={registra ? (lat, lng) => setMarcado({ lat, lng, precision: null }) : undefined} />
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
          {mejoras && (
            <label className="block">
              <span className="text-sm font-medium">Municipio <span className="text-red-700">*</span></span>
              <select required value={municipio} onChange={(e) => setMunicipio(e.target.value)} className={campo}>
                <option value="">Elige el municipio del Cesar…</option>
                {NOMBRES_MUNICIPIOS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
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

      <section data-guia="visitas-lista" data-vacio={!visitas.length && !errorLista ? '' : undefined} className="space-y-3">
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
        <Paginado items={visitas} reinicio={`${todos}|${filtroPersona}|${filtroTipo}`} etiqueta="visitas">
          {(pagina) => (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {pagina.map((v) => {
                const datos = (
                  <>
                    <p className="font-medium">{v.nombre} · {etiqueta(TIPOS_VISITA, v.tipo)}</p>
                    {v.lugar && <p className="text-sm font-semibold text-slate-800">{v.lugar}</p>}
                    <p className="text-sm text-slate-600">{fechaCO(v.at)}{v.establecimiento ? ` · ${etiqueta(ESTABLECIMIENTOS, v.establecimiento)}` : ''}{mejoras && v.municipio ? ` · ${v.municipio}` : ''}</p>
                    {v.nota && <p className="text-sm">{v.nota}</p>}
                  </>
                )
                return (
                  <li key={v.id} data-guia="visitas-fila" className={mejoras || conInfo ? 'flex items-stretch' : 'p-3'}>
                    {mejoras ? (
                      <button type="button" onClick={() => ubicar(v)} aria-current={foco?.id === v.id ? 'true' : undefined} className="min-w-0 flex-1 p-3 text-left hover:bg-slate-50 aria-[current]:bg-sky-50" aria-label={`Ver en el mapa: ${v.nombre}, ${etiqueta(TIPOS_VISITA, v.tipo)}, ${fechaCO(v.at)}`}>
                        {datos}
                      </button>
                    ) : conInfo ? (
                      <div className="min-w-0 flex-1 p-3">{datos}</div>
                    ) : (
                      datos
                    )}
                    {conInfo && (
                      <button type="button" onClick={() => setInfo(v)} className="m-2 inline-flex min-h-11 shrink-0 items-center gap-1 self-center rounded-lg border border-sky-700 px-3 text-sm font-medium text-sky-800" aria-label={`Info de la visita: actas y evidencias (${etiqueta(TIPOS_VISITA, v.tipo)}, ${fechaCO(v.at)})`}>
                        <Info aria-hidden className="size-4" /> Info
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Paginado>
      </section>
      {info && <InfoVisita v={info} alCerrar={() => setInfo(null)} />}
    </div>
  )
}
