import { createContext, useCallback, useContext, useEffect, useState, type FormEvent } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { FORMATOS_AMBIENTAL, FORMATOS_MUESTRAS, FORMULARIOS, GRUPO_AMBIENTAL, GRUPO_MUESTRAS, GRUPOS } from '../../shared/formularios/index.js'
import Pestanas from '../components/Pestanas.tsx'
import BotonEliminar from '../components/Eliminar.tsx' // NOVEDAD:eliminar-logico
import Paginado from '../components/Paginado.tsx'
import { api } from '../lib/api.ts'
import { useNovedad } from '../lib/novedad.ts'

interface Componente {
  id: number
  nombre: string
  sigla: string
  /** «Formatos por componente»: los formatos que se le migraron */
  formatos?: string[]
  activo: boolean
}
interface Subcomponente {
  id: number
  componenteId: number
  nombre: string
  activo: boolean
  formatos?: string[]
}
interface Persona {
  id: number
  nombre: string
  usuario: string
  rol: string
  activo: boolean
  componenteId: number | null
  subcomponenteId?: number | null
  apoyo?: number[]
  lider?: boolean
}

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Texto que se cambia ahí mismo («Componentes más cómodos»): toca «Cambiar», escribe y guarda; Esc cancela. */
function EnLinea({ valor, etiqueta, max, mayusculas, alGuardar }: { valor: string; etiqueta: string; max: number; mayusculas?: boolean; alGuardar: (v: string) => Promise<void> }) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(valor)
  const [guardando, setGuardando] = useState(false)
  if (!editando)
    return (
      <button type="button" onClick={() => { setTexto(valor); setEditando(true) }} className="min-h-11 px-1 text-sm text-sky-800 underline underline-offset-2">
        Cambiar {etiqueta}
      </button>
    )
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const v = texto.trim()
    if (!v || v === valor) return setEditando(false)
    setGuardando(true)
    try {
      await alGuardar(v)
      setEditando(false)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <form onSubmit={guardar} className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`en-linea-${etiqueta}-${valor}`}>{etiqueta}</label>
      <input
        id={`en-linea-${etiqueta}-${valor}`}
        autoFocus
        maxLength={max}
        value={texto}
        onKeyDown={(e) => e.key === 'Escape' && setEditando(false)}
        onChange={(e) => setTexto(mayusculas ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : e.target.value)}
        className={`min-h-11 w-40 rounded-lg border border-slate-300 bg-white px-3 ${mayusculas ? 'uppercase' : ''}`}
      />
      <button disabled={guardando} className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white disabled:opacity-60">Guardar</button>
      <button type="button" onClick={() => setEditando(false)} className="min-h-11 px-2 text-sm underline">Cancelar</button>
    </form>
  )
}

// «Toma de muestras de alimentos» (novedad acta-toma-muestras-alimentos): con ella aprobada se ofrece el grupo «Toma de muestras»
const MuestrasContext = createContext(false)
/** Formatos que se ofrecen: los de siempre y, con cada novedad aprobada, los de Salud Ambiental y los de la toma de muestras. */
const formatosOfrecidos = (ambiental: boolean, muestras: boolean) => ({
  lista: [...FORMULARIOS, ...(ambiental ? FORMATOS_AMBIENTAL : []), ...(muestras ? FORMATOS_MUESTRAS : [])],
  grupos: [...GRUPOS, ...(ambiental ? [GRUPO_AMBIENTAL] : []), ...(muestras ? [GRUPO_MUESTRAS] : [])],
})

/** «Equipo por subcomponente»: qué formatos usa el subcomponente (salen al crear un acta de ese subcomponente). */
// «Actas de Salud Ambiental» (ambiental): además el grupo Salud ambiental; el acta general va en todos los subcomponentes
// «Formatos por componente» (delComponente): solo los formatos que tiene su componente
function Formatos({ s, guardar, ambiental, delComponente }: { s: Subcomponente; guardar: (formatos: string[]) => Promise<void>; ambiental: boolean; delComponente?: string[] }) {
  const elegidos = s.formatos ?? []
  const opcional = useNovedad('acta-general-opcional') // NOVEDAD:acta-general-opcional: con ella el acta general se puede quitar
  const ofrecidos = formatosOfrecidos(ambiental, useContext(MuestrasContext))
  const lista = ofrecidos.lista.filter((f) => !delComponente || delComponente.includes(f.id))
  if (delComponente && !delComponente.length)
    return <p className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-slate-600 ring-1 ring-black/5">Este componente todavía no tiene formatos de actas. Usa «Migrar formatos» del componente.</p>
  const grupos = ofrecidos.grupos
  const fijo = (id: string) => ambiental && !opcional && id === 'acta-general' && lista.some((f) => f.id === id)
  const poner = (id: string, si: boolean) => guardar(si ? [...elegidos, id] : elegidos.filter((x) => x !== id))
  return (
    <details className="group/f mt-2 rounded-lg bg-white ring-1 ring-black/5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open/f:rotate-90" />
        Formatos de actas · <span className="font-medium">{elegidos.length} de {lista.length}</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => guardar(lista.map((f) => f.id))} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-medium">Todos</button>
          <button type="button" onClick={() => guardar([])} className="min-h-10 rounded-lg border border-slate-300 px-3 text-xs font-medium">Ninguno</button>
        </div>
        {grupos.map((g) => (
          <fieldset key={g.id}>
            <legend className="mb-1 text-xs font-semibold text-slate-600">{g.titulo}</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {lista.filter((f) => f.grupo === g.id).map((f) => (
                <label key={f.id} className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4" disabled={fijo(f.id)} checked={fijo(f.id) || elegidos.includes(f.id)} onChange={(e) => poner(f.id, e.target.checked)} />
                  {f.corto}
                  {fijo(f.id) && <span className="text-xs text-slate-500">(va en todos)</span>}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </details>
  )
}

/** «Formatos por componente»: qué formatos tiene el componente (sus subcomponentes solo pueden usar estos). */
function MigrarFormatos({ c, ambiental, guardar }: { c: Componente; ambiental: boolean; guardar: (formatos: string[]) => Promise<void> }) {
  const [abierto, setAbierto] = useState(false)
  const [marcados, setMarcados] = useState<string[]>(c.formatos ?? [])
  const [guardando, setGuardando] = useState(false)
  const { lista, grupos } = formatosOfrecidos(ambiental, useContext(MuestrasContext))
  const tiene = c.formatos ?? []
  const listo = async () => {
    setGuardando(true)
    try {
      await guardar(marcados)
      setAbierto(false)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <div className="basis-full rounded-lg bg-white ring-1 ring-black/5" data-guia="componente-formatos" data-vacio={!tiene.length ? '' : undefined}>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <span className="flex-1 text-sm">Formatos del componente · <span className="font-medium">{tiene.length ? `${tiene.length} de ${lista.length}` : 'ninguno'}</span></span>
        <button type="button" data-guia="formatos-elegir" aria-expanded={abierto} onClick={() => { setMarcados(tiene); setAbierto(!abierto) }} className="min-h-11 rounded-lg border border-sky-700 px-4 text-sm font-semibold text-sky-800">Migrar formatos</button>
      </div>
      {abierto && (
        <div className="space-y-3 border-t border-slate-100 p-3">
          <p className="text-sm text-slate-600">Marca los formatos que tendrá {c.nombre}. Después, cada subcomponente de este componente elige entre ellos.</p>
          {grupos.map((g) => {
            const del = lista.filter((f) => f.grupo === g.id)
            if (!del.length) return null
            return (
              <fieldset key={g.id}>
                <legend className="mb-1 text-xs font-semibold text-slate-600">{g.titulo}</legend>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  {del.map((f) => (
                    <label key={f.id} className="flex min-h-10 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4" checked={marcados.includes(f.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, f.id] : marcados.filter((x) => x !== f.id))} />
                      {f.corto}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={guardando} onClick={listo} className="min-h-11 rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white disabled:opacity-60">{guardando ? 'Guardando…' : `Migrar ${marcados.length} formato${marcados.length === 1 ? '' : 's'}`}</button>
            <button type="button" onClick={() => setAbierto(false)} className="min-h-11 px-3 text-sm underline">Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Los subcomponentes de un componente (solo ordenan las evidencias y, con «Equipo por subcomponente», las actas). */
function Subcomponentes({ c, subs, personas, recargar, avisar, comodos, equipo, ambiental, abierto }: { abierto?: boolean; c: Componente; subs: Subcomponente[]; personas: Persona[]; recargar: () => void; avisar: (ok: boolean, t: string) => void; comodos: boolean; equipo: boolean; ambiental: boolean }) {
  const [nombre, setNombre] = useState('')
  const propios = subs.filter((s) => s.componenteId === c.id)
  const crear = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const { subcomponente } = await api<{ subcomponente: Subcomponente }>(`/componentes/${c.id}/subcomponentes`, { method: 'POST', body: { nombre } })
      avisar(true, `Listo: «${subcomponente.nombre}» dentro de ${c.nombre}.`)
      setNombre('')
      recargar()
    } catch (err) {
      avisar(false, (err as Error).message)
    }
  }
  const cambiar = async (s: Subcomponente, patch: Partial<Subcomponente>) => {
    try {
      await api(`/componentes/subcomponentes/${s.id}`, { method: 'PUT', body: patch })
      recargar()
    } catch (err) {
      avisar(false, (err as Error).message)
      throw err
    }
  }
  const renombrar = (s: Subcomponente) => {
    const n = window.prompt(`Nuevo nombre para «${s.nombre}»`, s.nombre)
    if (n && n.trim() !== s.nombre) void cambiar(s, { nombre: n.trim() })
  }
  const enEl = (s: Subcomponente) => personas.filter((p) => p.subcomponenteId === s.id || p.apoyo?.includes(s.id)).length
  const lista = (
    <div className="space-y-2">
      {!propios.length && <p className="text-sm text-slate-600">Sin subcomponentes todavía.</p>}
      {propios.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {propios.map((s) => (
            <li key={s.id} className={`p-2 ${s.activo ? '' : 'opacity-60'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-32 flex-1 text-sm">
                  <span className="font-medium">{s.nombre}</span>
                  <span className="text-slate-500"> · {enEl(s)} persona(s){s.activo ? '' : ' · desactivado'}</span>
                </span>
                {comodos ? (
                  <EnLinea valor={s.nombre} etiqueta="nombre" max={80} alGuardar={(v) => cambiar(s, { nombre: v })} />
                ) : (
                  <button type="button" onClick={() => renombrar(s)} className="min-h-11 px-1 text-sm text-sky-800 underline">Cambiar nombre</button>
                )}
                <button type="button" onClick={() => cambiar(s, { activo: !s.activo }).catch(() => {})} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{s.activo ? 'Desactivar' : 'Activar'}</button>
                <BotonEliminar tipo="subcomponente" id={s.id} nombre={`el subcomponente ${s.nombre}`} alHecho={recargar} />
              </div>
              {equipo && <Formatos s={s} ambiental={ambiental} delComponente={c.formatos} guardar={(f) => cambiar(s, { formatos: f })} />}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={crear} className="flex flex-wrap gap-2">
        <label className="min-w-40 flex-1">
          <span className="sr-only">Nombre del subcomponente nuevo de {c.nombre}</span>
          <input required minLength={2} maxLength={80} placeholder="Por ejemplo: Alimentos" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
        </label>
        <button className="min-h-11 rounded-lg border border-sky-700 bg-white px-4 text-sm font-medium text-sky-800">Agregar</button>
      </form>
    </div>
  )
  if (!comodos)
    return (
      <div className="basis-full space-y-2 rounded-lg bg-slate-50 p-3">
        <p className="text-xs font-semibold text-slate-600">Subcomponentes</p>
        {lista}
      </div>
    )
  return (
    <details open={abierto} className="group basis-full rounded-lg bg-slate-50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-slate-700">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        Subcomponentes · {propios.length}
      </summary>
      <div className="px-3 pb-3">{lista}</div>
    </details>
  )
}

/** Componentes (novedad «componentes»): crear, cambiar su sigla y asignar a cada persona. Con «Evidencias», también sus subcomponentes. */
export default function Componentes() {
  // «Componentes más cómodos»: cambiar sin ventanas del navegador, subcomponentes plegables y buscador de personas
  const comodos = useNovedad('componentes-ajustes')
  // «Cambiar el nombre del componente»
  const conNombre = useNovedad('componentes-cambiar-nombre')
  const sinAdmin = useNovedad('componentes-sin-admin')
  // «Componentes en pestañas»: componentes, subcomponentes con sus formatos y personas, cada uno en su pestaña
  const pest = useNovedad('componentes-pestanas')
  const [componentes, setComponentes] = useState<Componente[]>([])
  const [subs, setSubs] = useState<Subcomponente[] | null>(null)
  const [equipo, setEquipo] = useState(false)
  const [ambiental, setAmbiental] = useState(false)
  const [muestras, setMuestras] = useState(false)
  const [porComponente, setPorComponente] = useState(false)
  const [personas, setPersonas] = useState<Persona[]>([])
  const [form, setForm] = useState({ nombre: '', sigla: '' })
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [buscar, setBuscar] = useState('')

  const cargar = useCallback(() => {
    api<{ componentes: Componente[]; usuarios: Persona[]; subcomponentes?: Subcomponente[]; equipo?: boolean; ambiental?: boolean; muestras?: boolean; porComponente?: boolean }>('/componentes')
      .then((d) => {
        setComponentes(d.componentes)
        setPersonas(d.usuarios)
        setSubs(Array.isArray(d.subcomponentes) ? d.subcomponentes : null)
        setEquipo(Boolean(d.equipo))
        setAmbiental(Boolean(d.ambiental))
        setMuestras(Boolean(d.muestras))
        setPorComponente(Boolean(d.porComponente))
      })
      .catch((e) => setMsg({ ok: false, t: e.message }))
  }, [])
  useEffect(cargar, [cargar])
  const avisar = (ok: boolean, t: string) => setMsg({ ok, t })

  const crear = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    try {
      const { componente } = await api<{ componente: Componente }>('/componentes', { method: 'POST', body: form })
      setMsg({ ok: true, t: `Listo: «${componente.nombre}». Sus actas se numeran SSD-${componente.sigla}-${anio}-01, -02…` })
      setForm({ nombre: '', sigla: '' })
      cargar()
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  const cambiar = async (c: Componente, patch: Partial<Componente>) => {
    setMsg(null)
    try {
      await api(`/componentes/${c.id}`, { method: 'PUT', body: patch })
      cargar()
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
      throw err
    }
  }
  const cambiarSigla = (c: Componente) => {
    const s = window.prompt(`Nueva sigla para «${c.nombre}» (la que sale en el número del acta). Los números ya emitidos no cambian.`, c.sigla)
    if (s && s.trim().toUpperCase() !== c.sigla) void cambiar(c, { sigla: s.trim().toUpperCase() }).catch(() => {})
  }
  const asignar = async (p: Persona, cambio: { componenteId?: number | null; subcomponenteId?: number | null; apoyo?: number[] }) => {
    setMsg(null)
    const nuevo = { ...p, ...cambio }
    // al cambiar de componente, el subcomponente de otro componente se quita
    if (cambio.componenteId !== undefined && subs && p.subcomponenteId && subs.find((s) => s.id === p.subcomponenteId)?.componenteId !== cambio.componenteId) nuevo.subcomponenteId = null
    if (cambio.subcomponenteId !== undefined && nuevo.apoyo) nuevo.apoyo = nuevo.apoyo.filter((x) => x !== cambio.subcomponenteId)
    setPersonas((l) => l.map((x) => (x.id === p.id ? nuevo : x)))
    try {
      await api(`/componentes/usuario/${p.id}`, { method: 'PUT', body: cambio })
    } catch (err) {
      setPersonas((l) => l.map((x) => (x.id === p.id ? p : x)))
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  const q = sinTildes(buscar.trim())
  // «Formatos por componente»: los administradores de componente no se asignan aquí (se manejan en Usuarios)
  // «Sin administradores en Componentes»: ni el general ni los de componente salen en esta lista
  const gente = sinAdmin ? personas.filter((p) => p.rol !== 'admin' && p.rol !== 'admin-componente') : porComponente ? personas.filter((p) => p.rol !== 'admin-componente') : personas
  const visibles = comodos && q ? gente.filter((p) => sinTildes(`${p.nombre} ${p.usuario}`).includes(q)) : gente

  const cabecera = (
    <>
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Componentes</h2>
        <p className="text-sm text-slate-600">La sigla es la que sale en el número de las actas: SSD-SIGLA-{anio}-01. Cada componente lleva su propio consecutivo.{subs ? (equipo ? ' Las actas son de un subcomponente: cada uno usa sus formatos.' : ' Los subcomponentes solo ordenan las evidencias: no cambian el número del acta.') : ''}</p>
      </div>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{msg.t}</p>}
    </>
  )
  const nuevo = (
      <form onSubmit={crear} data-guia="componentes-nuevo" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <label className="block">
          <span className="text-sm font-medium">Nombre del componente</span>
          <input required minLength={3} maxLength={80} placeholder="Salud Ambiental" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Sigla</span>
          <input required maxLength={8} placeholder="SA" value={form.sigla} onChange={(e) => setForm({ ...form, sigla: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} className={`${campo} uppercase`} />
        </label>
        <button className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white">Crear</button>
      </form>
  )
  const lista = (
      <div data-guia={!pest && subs ? 'subcomponentes' : undefined} data-vacio={!subs?.length ? '' : undefined}>
        <Paginado items={componentes} etiqueta="componentes">
          {(pagina) => (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {!componentes.length && <li className="p-3 text-slate-600">Todavía no hay componentes.</li>}
              {pagina.map((c) => (
                <li key={c.id} className={`flex flex-wrap items-center gap-3 p-3 ${c.activo ? '' : 'opacity-60'}`}>
                  <span className="grid min-w-12 place-items-center rounded-lg bg-sky-100 px-2 py-1 font-bold text-sky-900">{c.sigla}</span>
                  <div className="min-w-40 flex-1">
                    <p className="font-medium">{c.nombre}</p>
                    <p className="text-sm text-slate-600">SSD-{c.sigla}-{anio}-01 · {personas.filter((p) => p.componenteId === c.id).length} persona(s)</p>
                  </div>
                  {/* «Cambiar el nombre del componente»: ahí mismo, como la sigla; el número de las actas no cambia */}
                  {conNombre && (
                    <span data-guia="componente-nombre">
                      <EnLinea valor={c.nombre} etiqueta="nombre" max={80} alGuardar={(v) => cambiar(c, { nombre: v })} />
                    </span>
                  )}
                  {comodos ? (
                    <EnLinea valor={c.sigla} etiqueta="sigla" max={8} mayusculas alGuardar={(v) => cambiar(c, { sigla: v })} />
                  ) : (
                    <button type="button" onClick={() => cambiarSigla(c)} className="min-h-11 text-sm text-sky-800 underline">Cambiar sigla</button>
                  )}
                  <button type="button" onClick={() => cambiar(c, { activo: !c.activo }).catch(() => {})} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{c.activo ? 'Desactivar' : 'Activar'}</button>
                  <BotonEliminar tipo="componente" id={c.id} nombre={`el componente ${c.nombre}`} alHecho={cargar} />
                  {porComponente && <MigrarFormatos c={c} ambiental={ambiental} guardar={(f) => cambiar(c, { formatos: f })} />}
                  {subs && !pest && <Subcomponentes c={c} subs={subs} personas={personas} recargar={cargar} avisar={avisar} comodos={comodos} equipo={equipo} ambiental={ambiental} />}
                </li>
              ))}
            </ul>
          )}
        </Paginado>
      </div>
  )
  const secSubs = (
    <div data-guia="subcomponentes" data-vacio={!subs?.length ? '' : undefined} className="space-y-3">
      {!componentes.length && <p className="text-slate-600">Todavía no hay componentes. Créalos en la pestaña «Componentes».</p>}
      {subs &&
        componentes.map((c, i) => (
          <section key={c.id} data-guia={i === 0 ? 'subcomponentes-primero' : undefined} className={`space-y-2 rounded-xl border border-slate-200 bg-white p-3 ${c.activo ? '' : 'opacity-60'}`}>
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="rounded-lg bg-sky-100 px-2 py-0.5 text-sm font-bold text-sky-900">{c.sigla}</span>
              {c.nombre}
            </h3>
            <Subcomponentes c={c} subs={subs} personas={personas} recargar={cargar} avisar={avisar} comodos={comodos} equipo={equipo} ambiental={ambiental} abierto={i === 0} />
          </section>
        ))}
    </div>
  )
  const secPersonas = (
      <section data-guia="componentes-personas" data-vacio={!personas.length ? '' : undefined} className="space-y-2">
        <h3 className="font-semibold">{equipo ? 'Subcomponente principal y de apoyo de cada persona' : subs ? 'A qué componente y subcomponente pertenece cada persona' : 'A qué componente pertenece cada persona'}</h3>
        {comodos && (
          <label className="relative block">
            <span className="sr-only">Buscar persona por nombre o cédula</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
            <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar persona por nombre o cédula" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10" />
          </label>
        )}
        {comodos && q && !visibles.length && <p className="text-sm text-slate-600">Nadie coincide con «{buscar}».</p>}
        <Paginado items={visibles} etiqueta="personas" reinicio={q}>
          {(pagina) => (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {pagina.map((p) => {
                const deSuComponente = (subs ?? []).filter((s) => s.componenteId === p.componenteId && (s.activo || s.id === p.subcomponenteId))
                const deApoyo = (subs ?? []).filter((s) => s.activo && s.id !== p.subcomponenteId)
                return (
                  <li key={p.id} data-guia="componentes-persona" className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">{p.nombre}{equipo && p.lider ? <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Líder</span> : null}</p>
                      <p className="text-sm text-slate-600">{p.usuario}{p.rol === 'admin' ? ' · Administrador' : ''}</p>
                    </div>
                    <select aria-label={`Componente de ${p.nombre}`} value={p.componenteId ?? ''} onChange={(e) => asignar(p, { componenteId: e.target.value ? Number(e.target.value) : null })} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 sm:w-56">
                      <option value="">Sin componente</option>
                      {componentes.filter((c) => c.activo || c.id === p.componenteId).map((c) => (
                        <option key={c.id} value={c.id}>{c.sigla} · {c.nombre}</option>
                      ))}
                    </select>
                    {subs && (
                      <select aria-label={`Subcomponente ${equipo ? 'principal ' : ''}de ${p.nombre}`} disabled={!p.componenteId} value={p.subcomponenteId ?? ''} onChange={(e) => asignar(p, { subcomponenteId: e.target.value ? Number(e.target.value) : null })} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:bg-slate-50 sm:w-52">
                        <option value="">{p.componenteId ? (equipo ? 'Sin principal' : 'Sin subcomponente') : 'Primero el componente'}</option>
                        {deSuComponente.map((s) => (
                          <option key={s.id} value={s.id}>{equipo ? `Principal: ${s.nombre}` : s.nombre}</option>
                        ))}
                      </select>
                    )}
                    {equipo && p.rol !== 'admin' && (
                      <details className="group/a relative w-full sm:w-52">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                          <span className="truncate">{p.apoyo?.length ? `Apoya: ${p.apoyo.map((id) => subs?.find((s) => s.id === id)?.nombre).filter(Boolean).join(', ')}` : 'Sin apoyo'}</span>
                          <ChevronRight aria-hidden className="size-4 shrink-0 transition-transform group-open/a:rotate-90" />
                        </summary>
                        <div className="z-10 mt-1 space-y-1 rounded-lg bg-white p-2 shadow-lg ring-1 ring-black/10 sm:absolute sm:inset-x-0">
                          {!deApoyo.length && <p className="px-1 text-sm text-slate-600">No hay otros subcomponentes.</p>}
                          {deApoyo.map((s) => (
                            <label key={s.id} className="flex min-h-10 items-center gap-2 px-1 text-sm">
                              <input
                                type="checkbox"
                                className="size-4"
                                checked={p.apoyo?.includes(s.id) ?? false}
                                onChange={(e) => asignar(p, { apoyo: e.target.checked ? [...(p.apoyo ?? []), s.id] : (p.apoyo ?? []).filter((x) => x !== s.id) })}
                              />
                              {s.nombre}
                            </label>
                          ))}
                        </div>
                      </details>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Paginado>
      </section>
  )

  if (pest) {
    return (
      <MuestrasContext.Provider value={muestras}>
      <div className="space-y-5">
        {cabecera}
        <Pestanas
          etiqueta="Secciones de Componentes"
          guia="componentes-pestanas"
          pestanas={[
            { id: 'componentes', titulo: 'Componentes', guias: ['componentes-nuevo', 'componente-nombre', 'componente-formatos', 'formatos-elegir'], contenido: (<>{nuevo}{lista}</>) },
            ...(subs ? [{ id: 'subs', titulo: 'Subcomponentes y formatos', guias: ['subcomponentes', 'subcomponentes-primero'], contenido: secSubs }] : []),
            { id: 'personas', titulo: 'Personas', guias: ['componentes-personas', 'componentes-persona'], contenido: secPersonas },
          ]}
        />
      </div>
      </MuestrasContext.Provider>
    )
  }
  return (
    <MuestrasContext.Provider value={muestras}>
    <div className="space-y-6">
      {cabecera}
      {nuevo}
      {lista}
      {secPersonas}
    </div>
    </MuestrasContext.Provider>
  )
}
