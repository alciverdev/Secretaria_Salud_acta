import { useCallback, useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { fechaCO } from '../../shared/visitas.js'
import ConfirmarBorrar from '../components/ConfirmarBorrar.tsx'
import FiltroConcepto, { type Concepto } from '../components/FiltroConcepto.tsx' // NOVEDAD:filtro-por-concepto
import BotonEliminar from '../components/Eliminar.tsx' // NOVEDAD:eliminar-logico
import MarcarVisita, { type EleccionVisita } from '../components/MarcarVisita.tsx'
import Paginado, { usePaginadas } from '../components/Paginado.tsx'
import { api } from '../lib/api.ts'
import { useNovedad } from '../lib/novedad.ts'
import { useSinSenalActivo, useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { navegar } from '../lib/ruta.ts'
import { puede, useSesion } from '../lib/sesion.tsx'
// NOVEDAD:sin-senal-actas
import PendientesActas from '../components/PendientesActas.tsx'
import { CorreosEnCola } from '../components/CorreoEnCola.tsx' // NOVEDAD:sin-senal-correo
import { useCorreoEnCola } from '../lib/colaCorreo.ts' // NOVEDAD:sin-senal-correo
import { FotosPendientes } from '../components/FotosEnCola.tsx' // NOVEDAD:sin-senal-fotos
import { fotos, useFotos, useFotosEnCola } from '../lib/colaFotos.ts' // NOVEDAD:sin-senal-fotos
import { cola, momentoParaCrear, useSinSenalActas } from '../lib/colaActas.ts'
import { motor } from '../lib/sinSenal.ts'
import { datosIniciales, ponerMunicipio } from '../../shared/actaInicial.js'
import { formulario } from '../../shared/formularios/index.js'
import { diaCO, tieneFecha } from '../../shared/fechaActa.js'
import { claseDeFallo } from '../../shared/sinSenalActas.js'

interface Resumen {
  id: number
  formulario: string
  estado: 'borrador' | 'finalizada'
  numero: string | null
  establecimiento: string
  autor: string
  actualizado: string
  /** NOVEDAD:sin-senal-actas: borrador recién subido: la fila muestra el día en que se creó */
  fechaFila?: string
  finalizadoEn: string | null
  enviada: boolean
  /** la hizo quien está viendo la lista */
  propia?: boolean
  /** «Evidencias de las visitas»: cuántas fotos tiene */
  evidencias?: number
  /** NOVEDAD:filtro-por-concepto: solo en actas finalizadas de inspección (null si el formato no califica) */
  concepto?: Concepto | null
}
interface Formato {
  id: string
  titulo: string
  corto: string
  familia: string
  grupo: string
  orden: number
}
interface Grupo {
  id: string
  titulo: string
}
/** «Equipo por subcomponente»: los subcomponentes de quien crea el acta, con sus formatos */
interface MiSub {
  id: number
  nombre: string
  principal: boolean
  formatos: string[]
}
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Elegir el formato de un documento nuevo (también es la página «Nueva acta»): los 22 formatos por grupo, con buscador. */
export function ElegirFormato({ alCerrar, intento = 0 }: { alCerrar?: () => void; intento?: number }) {
  // «Evidencias de las visitas»: después del formato se marca la visita (ubicación y municipio)
  const conVisita = useNovedad('evidencias')
  // «La visita del acta es obligatoria»: sin «Ahora no (la marco después)»
  const obligatoria = useNovedad('visita-obligatoria')
  // «Listas paginadas en una sola columna»
  const paginadas = usePaginadas()
  const [formatos, setFormatos] = useState<Formato[]>([])
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [buscar, setBuscar] = useState('')
  const [error, setError] = useState('')
  const [creando, setCreando] = useState('')
  const [elegido, setElegido] = useState<Formato | null>(null)
  const [subs, setSubs] = useState<MiSub[] | null>(null)
  const [sub, setSub] = useState<MiSub | null>(null)
  // «Perfil completo»: lo que le falta de Mi firma para poder crear actas
  const [falta, setFalta] = useState<string[]>([])
  const sinSenalActas = useSinSenalActas() // NOVEDAD:sin-senal-actas
  const { usuario } = useSesion()
  // NOVEDAD:sin-senal-formatos — si la lista no llegó, se vuelve a pedir al volver la señal o la red y al tocar «+ Nueva acta» otra vez
  const formatosVuelven = useSinSenalActivo()
  const conReintento = useNovedad('sin-senal-formatos') && formatosVuelven
  const vuelta = useVueltaDeSenal(conReintento)
  const [red, setRed] = useState(0)
  useEffect(() => {
    if (!conReintento) return
    const ya = () => setRed((n) => n + 1)
    window.addEventListener('online', ya)
    return () => window.removeEventListener('online', ya)
  }, [conReintento])
  const reintento = conReintento ? `${vuelta}|${red}|${intento}` : ''
  const cargados = useRef(false)
  useEffect(() => {
    if (cargados.current) return
    api<{ formularios: Formato[]; grupos?: Grupo[]; subcomponentes?: MiSub[]; perfilFalta?: string[] }>('/actas/formularios')
      .then((d) => {
        cargados.current = true
        if (reintento) setError('')
        setFormatos(d.formularios)
        setFalta(d.perfilFalta ?? [])
        setGrupos(d.grupos ?? [{ id: 'inspeccion', titulo: 'Actas de inspección' }])
        if (d.subcomponentes) {
          setSubs(d.subcomponentes)
          if (d.subcomponentes.length === 1) setSub(d.subcomponentes[0])
        }
      })
      .catch((e) => {
        if (!cargados.current) setError(e.message)
      })
  }, [reintento])
  const q = sinTildes(buscar.trim())
  const coincide = (f: Formato) => (!subs || (sub?.formatos.includes(f.id) ?? false)) && (!q || sinTildes(`${f.corto} ${f.titulo}`).includes(q))
  // NOVEDAD:sin-senal-actas — con señal se crea en el servidor (con un identificador, para no duplicar si se pierde la respuesta); sin ella, en este celular
  const crearConOSinSenal = async (f: Formato, visita?: EleccionVisita) => {
    const origenId = crypto.randomUUID()
    if (!motor.estado().sin) {
      const ac = new AbortController()
      const t = window.setTimeout(() => ac.abort(), 12000)
      try {
        const { acta } = await api<{ acta: { id: number } }>('/actas', { method: 'POST', body: { tipo: f.id, ...(visita ?? {}), ...(sub ? { subcomponenteId: sub.id } : {}), origenId }, signal: ac.signal })
        return navegar(`/actas/${acta.id}`)
      } catch (e) {
        if (claseDeFallo(e) !== 'conexion') throw e
      } finally {
        window.clearTimeout(t)
      }
    }
    const def = formulario(f.id)
    if (!def || !usuario) throw new Error('Ese formato necesita conexión.')
    if (falta.length) throw new Error(`Antes de crear actas completa «Mi firma» en Ajustes (necesita conexión): falta ${falta.join(', ')}.`)
    const nueva = visita && 'visita' in visita ? visita.visita : null
    // lo demás de «Mi firma» lo pone el servidor al subir: el celular no lo guarda
    const datos = ponerMunicipio(def, datosIniciales(def, { nombre: usuario.nombre, documento: '', cargo: '', institucion: '', correo: usuario.email ?? '', calidad: '' }), nueva?.municipio)
    if (!usuario.componenteId) throw new Error('Todavía no tienes un componente asignado. Pídele al administrador que te asigne uno.')
    // la fecha del acta es la de HOY, contada desde la hora del servidor (no la que diga el reloj del celular)
    const momento = await momentoParaCrear(usuario.id)
    if (!momento.iso) throw new Error(momento.motivo)
    // lo de «Mi firma» no se manda mientras nadie lo escriba: el servidor lo completa (y si la persona lo vacía, queda vacío)
    const yo = datos.firmas?.funcionarios?.[0]
    if (yo) for (const k of ['documento', 'cargo', 'institucion', 'calidad']) if (!yo[k]) delete yo[k]
    if (tieneFecha(def)) datos.fecha = diaCO(momento.iso)
    const p = await cola.crear(usuario.id, {
      id: origenId,
      creado: momento.iso,
      sello: momento.sello,
      tipo: f.id,
      formulario: f.corto,
      datos,
      componenteId: usuario.componenteId,
      subcomponenteId: sub?.id ?? momento.asignacion!.subcomponenteId,
      visita: nueva,
      visitaId: visita && 'visitaId' in visita ? visita.visitaId : null,
    })
    navegar(`/actas/local-${p.id}`)
  }
  const crear = async (f: Formato, visita?: EleccionVisita) => {
    setCreando(f.id)
    setError('')
    try {
      if (sinSenalActas) return await crearConOSinSenal(f, visita) // NOVEDAD:sin-senal-actas
      const { acta } = await api<{ acta: { id: number } }>('/actas', { method: 'POST', body: { tipo: f.id, ...(visita ?? {}), ...(sub ? { subcomponenteId: sub.id } : {}) } })
      navegar(`/actas/${acta.id}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCreando('')
    }
  }

  if (conVisita && elegido)
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Formato: <strong>{elegido.corto}</strong> ·{' '}
          <button type="button" onClick={() => setElegido(null)} className="min-h-11 text-sky-800 underline">cambiar</button>
        </p>
        <MarcarVisita ocupado={Boolean(creando)} error={error} alListo={(v) => crear(elegido, v)} alOmitir={obligatoria ? undefined : () => crear(elegido)} alCerrar={alCerrar} />
      </div>
    )

  return (
    <div data-guia="elegir-formato" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold">¿Qué documento vas a llenar?</h3>
        {alCerrar && <button type="button" onClick={alCerrar} className="min-h-11 px-2 text-sm underline">Cerrar</button>}
      </div>
      {falta.length > 0 && (
        <div role="alert" className="space-y-3 rounded-xl bg-amber-50 p-4 text-amber-950">
          <p className="font-semibold">Antes de crear actas completa «Mi firma»</p>
          <p className="text-sm">Falta {falta.join(', ')}. Se ponen solos en las actas que firmes.</p>
          <a href="#/ajustes" onClick={alCerrar} className="inline-flex min-h-11 items-center rounded-lg bg-sky-700 px-4 font-semibold text-white">Ir a Mi firma</a>
        </div>
      )}
      {subs && !subs.length && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Todavía no tienes un subcomponente. Pídele al administrador que te asigne uno en Componentes.</p>}
      {subs && subs.length > 1 && (
        <div role="radiogroup" aria-label="Subcomponente del acta" className="space-y-2">
          <p className="text-sm font-medium">¿De qué subcomponente es el acta?</p>
          <div className="flex flex-wrap gap-2">
            {subs.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={sub?.id === x.id} onClick={() => setSub(x)} className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-sm font-medium aria-checked:border-sky-700 aria-checked:bg-sky-700 aria-checked:text-white">
                {x.nombre}{x.principal ? '' : ' · apoyo'}
              </button>
            ))}
          </div>
        </div>
      )}
      {subs && subs.length > 0 && !sub && <p className="text-sm text-slate-600">Elige el subcomponente para ver sus formatos.</p>}
      {sub && !sub.formatos.length && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{sub.nombre} todavía no tiene formatos. El administrador los elige en Componentes.</p>}
      <label className="block">
        <span className="sr-only">Buscar formato</span>
        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar: carne, vehículos, medida, ficha…" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {grupos.map((g) => {
        const lista = formatos.filter((f) => (f.grupo ?? 'inspeccion') === g.id && coincide(f)).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
        if (!lista.length) return null
        return (
          <section key={g.id} className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-sky-800">{g.titulo}</h4>
            <Paginado items={lista} reinicio={q} etiqueta="formatos">
              {(pagina) => (
                <ul className={paginadas ? 'grid gap-2' : 'grid gap-2 sm:grid-cols-2 lg:grid-cols-3'}>
                  {pagina.map((f) => (
                    <li key={f.id}>
                      <button type="button" disabled={Boolean(creando)} onClick={() => (conVisita ? setElegido(f) : crear(f))} className="h-full w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-sky-600 hover:shadow disabled:opacity-60">
                        <span className="block font-bold">{f.corto}</span>
                        <span className="mt-1 line-clamp-2 block text-xs text-slate-600">{f.titulo}</span>
                        {creando === f.id && <span className="mt-1 block text-sm text-sky-800">Creando…</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Paginado>
          </section>
        )
      })}
      {formatos.length > 0 && q && !formatos.some(coincide) && <p className="text-sm text-slate-600">Ningún formato coincide con «{buscar}».</p>}
    </div>
  )
}

/** Mis actas (el administrador ve todas): borradores y finalizadas con su número. */
export default function ActasDigitales() {
  const { usuario } = useSesion()
  // «Eliminar borradores»: con el permiso, y confirmando dos veces
  const puedeBorrar = useNovedad('actas-borrar-borradores') && puede(usuario, 'actas.borrar')
  // «Ver las actas de todo el equipo»: quien las ve todas filtra por persona
  const veTodas = useNovedad('actas-ver-todas') && puede(usuario, 'actas.todas')
  const [persona, setPersona] = useState('')
  // «Buscadores»: por número, establecimiento, formato o persona
  const conBuscador = useNovedad('buscadores-usuarios')
  const [buscarActa, setBuscarActa] = useState('')
  const qa = sinTildes(buscarActa.trim())
  const [actas, setActas] = useState<Resumen[]>([])
  const [error, setError] = useState('')
  const [elegir, setElegir] = useState(false)
  const [toques, setToques] = useState(0) // NOVEDAD:sin-senal-formatos
  const [filtro, setFiltro] = useState<'todas' | 'borrador' | 'finalizada'>('todas')
  const conFiltroConcepto = useNovedad('filtro-por-concepto') // NOVEDAD:filtro-por-concepto
  const [concepto, setConcepto] = useState<Concepto>('')
  const [borrar, setBorrar] = useState<{ a: Resumen; paso: 1 | 2 } | null>(null)
  const [aviso, setAviso] = useState('')

  const vuelta = useVueltaDeSenal() // NOVEDAD:sin-senal-lectura
  const sinSenalActas = useSinSenalActas() // NOVEDAD:sin-senal-actas
  const conCorreo = useCorreoEnCola() // NOVEDAD:sin-senal-correo
  const conFotos = useFotosEnCola() // NOVEDAD:sin-senal-fotos
  const misFotos = useFotos(conFotos && usuario ? usuario.id : null)
  // NOVEDAD:sin-senal-lectura: mientras llega la lista no se marca vacía (la guía mostraría el ejemplo aunque haya actas)
  const [cargada, setCargada] = useState(false)
  const sinSenal = useSinSenalActivo()
  const cargando = sinSenal && !cargada
  const cargar = useCallback(() => {
    api<{ actas: Resumen[] }>('/actas')
      .then((d) => {
        if (vuelta) setError('') // NOVEDAD:sin-senal-lectura
        setActas(d.actas)
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargada(true))
  }, [vuelta])
  useEffect(cargar, [cargar])
  // NOVEDAD:sin-senal-actas: cuando algo sube, la lista del servidor se vuelve a pedir
  useEffect(() => (sinSenalActas ? cola.alSubida(() => cargar()) : undefined), [sinSenalActas, cargar])
  useEffect(() => (conFotos ? fotos.alSubir(() => cargar()) : undefined), [conFotos, cargar]) // NOVEDAD:sin-senal-fotos

  const eliminar = async (a: Resumen) => {
    setBorrar(null)
    setError('')
    try {
      await api(`/actas/${a.id}`, { method: 'DELETE' })
      setActas((l) => l.filter((x) => x.id !== a.id))
      setAviso(`Borrador de ${a.formulario} eliminado.`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const personas = veTodas ? [...new Set(actas.map((a) => a.autor).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'es')) : []
  const visibles = actas.filter((a) => (filtro === 'todas' || a.estado === filtro) && (!conFiltroConcepto || !concepto || a.concepto === concepto) && (!persona || a.autor === persona) && (!qa || sinTildes(`${a.numero ?? ''} ${a.establecimiento} ${a.formulario} ${a.autor}`).includes(qa)))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-bold sm:text-2xl">Actas</h2>
        <button type="button" data-guia="actas-nueva" onClick={() => { setElegir(true); setToques((n) => n + 1) }} className="min-h-11 rounded-xl bg-sky-700 px-5 font-bold text-white">+ Nueva acta</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {aviso && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{aviso}</p>}
      {elegir && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <ElegirFormato alCerrar={() => setElegir(false)} intento={toques} />
        </div>
      )}
      {sinSenalActas && usuario && <PendientesActas cuenta={usuario.id} />}
      {conCorreo && usuario && <CorreosEnCola cuenta={usuario.id} />}{/* NOVEDAD:sin-senal-correo */}
      {conFotos && usuario && <FotosPendientes cuenta={usuario.id} />}{/* NOVEDAD:sin-senal-fotos */}
      {conBuscador && (
        <label className="relative block">
          <span className="sr-only">Buscar acta</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
          <input type="search" value={buscarActa} onChange={(e) => setBuscarActa(e.target.value)} placeholder="Número, establecimiento, formato o persona" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10" />
        </label>
      )}
      <div data-guia="actas-filtro" className="flex flex-wrap gap-2" role="group" aria-label="Filtrar">
        {(['todas', 'borrador', 'finalizada'] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
            {f === 'todas' ? 'Todas' : f === 'borrador' ? 'Borradores' : 'Finalizadas'}
          </button>
        ))}
        {veTodas && personas.length > 1 && (
          <select aria-label="Persona" value={persona} onChange={(e) => setPersona(e.target.value)} className="min-h-11 w-full min-w-0 rounded-full border border-slate-300 bg-white px-4 text-sm sm:w-auto sm:max-w-xs">
            <option value="">Todas las personas</option>
            {personas.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
      </div>
      {conFiltroConcepto && <FiltroConcepto valor={concepto} alCambiar={setConcepto} />}
      <div data-guia="actas-lista" data-vacio={!actas.length && !cargando ? '' : undefined} data-cargando={cargando ? '' : undefined}>
        <Paginado items={visibles} reinicio={`${filtro}|${persona}|${qa}|${concepto}`} etiqueta="actas">
          {(pagina) => (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {!visibles.length && <li className="p-4 text-slate-600">{actas.length ? (qa ? `Ninguna acta coincide con «${buscarActa}».` : 'No hay actas con ese filtro.') : 'Todavía no hay actas. Toca «+ Nueva acta» para empezar.'}</li>}
              {pagina.map((a) => (
                <li key={a.id} data-guia="actas-fila" className="flex items-stretch">
                  <a href={`#/actas/${a.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 p-3 hover:bg-slate-50">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${a.estado === 'finalizada' ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>{a.estado === 'finalizada' ? 'Finalizada' : 'Borrador'}</span>
                    <span className="font-bold">{a.numero ?? 'Sin número'}</span>
                    {(['cola', 'fallido'] as const).map((estado) => {
                      const n = misFotos?.filter((x) => x.actaId === a.id && !x.local && x.estado === estado).length
                      return n ? <span key={estado} className={`rounded-md px-2 py-0.5 text-xs font-semibold ${estado === 'cola' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-900'}`}>{estado === 'cola' ? `${n} en cola` : n === 1 ? '1 no subió' : `${n} no subieron`}</span> : null
                    })}{/* NOVEDAD:sin-senal-fotos */}
                    {a.estado === 'finalizada' && a.evidencias === 0 && !misFotos?.some((x) => x.actaId === a.id && x.estado === 'cola') && <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Faltan evidencias</span>}
                    {a.estado === 'finalizada' && Boolean(a.evidencias) && <span className="text-xs text-slate-600">{a.evidencias} foto{a.evidencias === 1 ? '' : 's'}</span>}
                    <span className="min-w-0 basis-full truncate text-sm text-slate-700 sm:basis-auto sm:flex-1">
                      {a.formulario}
                      {a.establecimiento ? ` · ${a.establecimiento}` : ''}
                    </span>
                    <span className="basis-full text-xs text-slate-500 sm:basis-auto">
                      {a.autor} · {fechaCO(a.finalizadoEn ?? a.fechaFila ?? a.actualizado)}
                      {a.enviada ? ' · Enviada ✓' : ''}
                    </span>
                  </a>
                  {puedeBorrar && a.estado === 'borrador' && a.propia && (
                    <button type="button" onClick={() => setBorrar({ a, paso: 1 })} className="m-2 min-h-11 shrink-0 self-center rounded-lg border border-red-300 px-3 text-sm font-medium text-red-800" aria-label={`Eliminar el borrador de ${a.formulario}${a.establecimiento ? ` · ${a.establecimiento}` : ''}`}>
                      Eliminar
                    </button>
                  )}
                  <BotonEliminar tipo="acta" id={a.id} nombre={`el acta ${a.numero ?? 'en borrador'}`} alHecho={cargar} className="m-2 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center self-center rounded-lg border border-red-300 px-3 text-sm font-medium text-red-800" />
                </li>
              ))}
            </ul>
          )}
        </Paginado>
      </div>
      {borrar && (
        <ConfirmarBorrar
          paso={borrar.paso}
          nombre={borrar.a.formulario}
          detalle={borrar.a.establecimiento || undefined}
          alSeguir={() => (borrar.paso === 1 ? setBorrar({ ...borrar, paso: 2 }) : eliminar(borrar.a))}
          alCancelar={() => setBorrar(null)}
        />
      )}
    </div>
  )
}
