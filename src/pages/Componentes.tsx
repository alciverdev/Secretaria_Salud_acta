import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api } from '../lib/api.ts'

interface Componente {
  id: number
  nombre: string
  sigla: string
  activo: boolean
}
interface Persona {
  id: number
  nombre: string
  usuario: string
  rol: string
  activo: boolean
  componenteId: number | null
}

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'
const anio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())

/** Componentes (novedad «componentes»): crear, cambiar su sigla y asignar a cada persona. */
export default function Componentes() {
  const [componentes, setComponentes] = useState<Componente[]>([])
  const [personas, setPersonas] = useState<Persona[]>([])
  const [form, setForm] = useState({ nombre: '', sigla: '' })
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)

  const cargar = useCallback(() => {
    api<{ componentes: Componente[]; usuarios: Persona[] }>('/componentes')
      .then((d) => {
        setComponentes(d.componentes)
        setPersonas(d.usuarios)
      })
      .catch((e) => setMsg({ ok: false, t: e.message }))
  }, [])
  useEffect(cargar, [cargar])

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
  const asignar = async (p: Persona, componenteId: number | null) => {
    setMsg(null)
    setPersonas((l) => l.map((x) => (x.id === p.id ? { ...x, componenteId } : x)))
    try {
      await api(`/componentes/usuario/${p.id}`, { method: 'PUT', body: { componenteId } })
    } catch (err) {
      setPersonas((l) => l.map((x) => (x.id === p.id ? p : x)))
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Componentes</h2>
        <p className="text-sm text-slate-600">La sigla es la que sale en el número de las actas: SSD-SIGLA-{anio}-01. Cada componente lleva su propio consecutivo.</p>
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

      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {!componentes.length && <li className="p-3 text-slate-600">Todavía no hay componentes.</li>}
        {componentes.map((c) => (
          <li key={c.id} className={`flex flex-wrap items-center gap-3 p-3 ${c.activo ? '' : 'opacity-60'}`}>
            <span className="grid min-w-12 place-items-center rounded-lg bg-sky-100 px-2 py-1 font-bold text-sky-900">{c.sigla}</span>
            <div className="min-w-40 flex-1">
              <p className="font-medium">{c.nombre}</p>
              <p className="text-sm text-slate-600">SSD-{c.sigla}-{anio}-01 · {personas.filter((p) => p.componenteId === c.id).length} persona(s)</p>
            </div>
            <button type="button" onClick={() => cambiarSigla(c)} className="min-h-11 text-sm text-sky-800 underline">Cambiar sigla</button>
            <button type="button" onClick={() => cambiar(c, { activo: !c.activo })} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{c.activo ? 'Desactivar' : 'Activar'}</button>
          </li>
        ))}
      </ul>

      <section data-guia="componentes-personas" className="space-y-2">
        <h3 className="font-semibold">A qué componente pertenece cada persona</h3>
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {personas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-40 flex-1">
                <p className="font-medium">{p.nombre}</p>
                <p className="text-sm text-slate-600">{p.usuario}{p.rol === 'admin' ? ' · Administrador' : ''}</p>
              </div>
              <select aria-label={`Componente de ${p.nombre}`} value={p.componenteId ?? ''} onChange={(e) => asignar(p, e.target.value ? Number(e.target.value) : null)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 sm:w-64">
                <option value="">Sin componente</option>
                {componentes.filter((c) => c.activo || c.id === p.componenteId).map((c) => (
                  <option key={c.id} value={c.id}>{c.sigla} · {c.nombre}</option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
