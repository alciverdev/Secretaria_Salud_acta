import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Paginado from '../components/Paginado.tsx'
import { api } from '../lib/api.ts'

interface Componente {
  id: number
  nombre: string
  sigla: string
  activo: boolean
}
interface Subcomponente {
  id: number
  componenteId: number
  nombre: string
  activo: boolean
}
interface Persona {
  id: number
  nombre: string
  usuario: string
  rol: string
  activo: boolean
  componenteId: number | null
  subcomponenteId?: number | null
}

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())

/** «Evidencias de las visitas»: los subcomponentes de un componente (solo ordenan las evidencias; no tocan el número del acta). */
function Subcomponentes({ c, subs, personas, recargar, avisar }: { c: Componente; subs: Subcomponente[]; personas: Persona[]; recargar: () => void; avisar: (ok: boolean, t: string) => void }) {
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
    }
  }
  const renombrar = (s: Subcomponente) => {
    const n = window.prompt(`Nuevo nombre para «${s.nombre}»`, s.nombre)
    if (n && n.trim() !== s.nombre) void cambiar(s, { nombre: n.trim() })
  }
  return (
    <div className="basis-full space-y-2 rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-600">Subcomponentes</p>
      {!propios.length && <p className="text-sm text-slate-600">Sin subcomponentes todavía.</p>}
      {propios.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {propios.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-center gap-2 p-2 ${s.activo ? '' : 'opacity-60'}`}>
              <span className="min-w-32 flex-1 text-sm">
                <span className="font-medium">{s.nombre}</span>
                <span className="text-slate-500"> · {personas.filter((p) => p.subcomponenteId === s.id).length} persona(s){s.activo ? '' : ' · desactivado'}</span>
              </span>
              <button type="button" onClick={() => renombrar(s)} className="min-h-11 px-1 text-sm text-sky-800 underline">Cambiar nombre</button>
              <button type="button" onClick={() => cambiar(s, { activo: !s.activo })} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{s.activo ? 'Desactivar' : 'Activar'}</button>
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
}

/** Componentes (novedad «componentes»): crear, cambiar su sigla y asignar a cada persona. Con «Evidencias», también sus subcomponentes. */
export default function Componentes() {
  const [componentes, setComponentes] = useState<Componente[]>([])
  const [subs, setSubs] = useState<Subcomponente[] | null>(null)
  const [personas, setPersonas] = useState<Persona[]>([])
  const [form, setForm] = useState({ nombre: '', sigla: '' })
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)

  const cargar = useCallback(() => {
    api<{ componentes: Componente[]; usuarios: Persona[]; subcomponentes?: Subcomponente[] }>('/componentes')
      .then((d) => {
        setComponentes(d.componentes)
        setPersonas(d.usuarios)
        setSubs(Array.isArray(d.subcomponentes) ? d.subcomponentes : null)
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
    }
  }
  const cambiarSigla = (c: Componente) => {
    const s = window.prompt(`Nueva sigla para «${c.nombre}» (la que sale en el número del acta). Los números ya emitidos no cambian.`, c.sigla)
    if (s && s.trim().toUpperCase() !== c.sigla) void cambiar(c, { sigla: s.trim().toUpperCase() })
  }
  const asignar = async (p: Persona, cambio: { componenteId?: number | null; subcomponenteId?: number | null }) => {
    setMsg(null)
    const nuevo = { ...p, ...cambio }
    // al cambiar de componente, el subcomponente de otro componente se quita
    if (cambio.componenteId !== undefined && subs && p.subcomponenteId && subs.find((s) => s.id === p.subcomponenteId)?.componenteId !== cambio.componenteId) nuevo.subcomponenteId = null
    setPersonas((l) => l.map((x) => (x.id === p.id ? nuevo : x)))
    try {
      await api(`/componentes/usuario/${p.id}`, { method: 'PUT', body: cambio })
    } catch (err) {
      setPersonas((l) => l.map((x) => (x.id === p.id ? p : x)))
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Componentes</h2>
        <p className="text-sm text-slate-600">La sigla es la que sale en el número de las actas: SSD-SIGLA-{anio}-01. Cada componente lleva su propio consecutivo.{subs ? ' Los subcomponentes solo ordenan las evidencias: no cambian el número del acta.' : ''}</p>
      </div>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{msg.t}</p>}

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

      <div data-guia={subs ? 'subcomponentes' : undefined}>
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
                  <button type="button" onClick={() => cambiarSigla(c)} className="min-h-11 text-sm text-sky-800 underline">Cambiar sigla</button>
                  <button type="button" onClick={() => cambiar(c, { activo: !c.activo })} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{c.activo ? 'Desactivar' : 'Activar'}</button>
                  {subs && <Subcomponentes c={c} subs={subs} personas={personas} recargar={cargar} avisar={avisar} />}
                </li>
              ))}
            </ul>
          )}
        </Paginado>
      </div>

      <section data-guia="componentes-personas" className="space-y-2">
        <h3 className="font-semibold">{subs ? 'A qué componente y subcomponente pertenece cada persona' : 'A qué componente pertenece cada persona'}</h3>
        <Paginado items={personas} etiqueta="personas">
          {(pagina) => (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {pagina.map((p) => {
                const deSuComponente = (subs ?? []).filter((s) => s.componenteId === p.componenteId && (s.activo || s.id === p.subcomponenteId))
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">{p.nombre}</p>
                      <p className="text-sm text-slate-600">{p.usuario}{p.rol === 'admin' ? ' · Administrador' : ''}</p>
                    </div>
                    <select aria-label={`Componente de ${p.nombre}`} value={p.componenteId ?? ''} onChange={(e) => asignar(p, { componenteId: e.target.value ? Number(e.target.value) : null })} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 sm:w-64">
                      <option value="">Sin componente</option>
                      {componentes.filter((c) => c.activo || c.id === p.componenteId).map((c) => (
                        <option key={c.id} value={c.id}>{c.sigla} · {c.nombre}</option>
                      ))}
                    </select>
                    {subs && (
                      <select aria-label={`Subcomponente de ${p.nombre}`} disabled={!p.componenteId} value={p.subcomponenteId ?? ''} onChange={(e) => asignar(p, { subcomponenteId: e.target.value ? Number(e.target.value) : null })} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:bg-slate-50 sm:w-56">
                        <option value="">{p.componenteId ? 'Sin subcomponente' : 'Primero el componente'}</option>
                        {deSuComponente.map((s) => (
                          <option key={s.id} value={s.id}>{s.nombre}</option>
                        ))}
                      </select>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Paginado>
      </section>
    </div>
  )
}
