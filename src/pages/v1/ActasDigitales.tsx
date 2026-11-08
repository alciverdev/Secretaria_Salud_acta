import { useCallback, useEffect, useState } from 'react'
import { fechaCO } from '../../../shared/visitas.js'
import { api } from '../../lib/api.ts'
import { navegar } from '../../lib/ruta.ts'

interface Resumen {
  id: number
  formulario: string
  estado: 'borrador' | 'finalizada'
  numero: string | null
  establecimiento: string
  autor: string
  actualizado: string
  finalizadoEn: string | null
  enviada: boolean
}
interface Formato {
  id: string
  titulo: string
  corto: string
  familia: string
}

/** Elegir el formato de una acta nueva (también es la página «Nueva acta»). */
export function ElegirFormato({ alCerrar }: { alCerrar?: () => void }) {
  const [formatos, setFormatos] = useState<Formato[]>([])
  const [error, setError] = useState('')
  const [creando, setCreando] = useState('')
  useEffect(() => {
    api<{ formularios: Formato[] }>('/actas/formularios')
      .then((d) => setFormatos(d.formularios))
      .catch((e) => setError(e.message))
  }, [])
  const crear = async (f: Formato) => {
    setCreando(f.id)
    setError('')
    try {
      const { acta } = await api<{ acta: { id: number } }>('/actas', { method: 'POST', body: { tipo: f.id } })
      navegar(`/actas/${acta.id}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCreando('')
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold">¿Qué acta vas a llenar?</h3>
        {alCerrar && <button type="button" onClick={alCerrar} className="min-h-11 px-2 text-sm underline">Cerrar</button>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {formatos.map((f) => (
          <li key={f.id}>
            <button type="button" disabled={Boolean(creando)} onClick={() => crear(f)} className="h-full w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-600 hover:shadow disabled:opacity-60">
              <span className="block text-xs font-semibold uppercase tracking-wider text-sky-800">{f.familia === 'inspeccion' ? 'Inspección con enfoque de riesgo' : 'Diligencia'}</span>
              <span className="mt-1 block font-bold">{f.corto}</span>
              <span className="mt-1 block text-sm text-slate-600">{f.titulo}</span>
              {creando === f.id && <span className="mt-2 block text-sm text-sky-800">Creando…</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Mis actas (el administrador ve todas): borradores y finalizadas con su número. */
export default function ActasDigitales() {
  const [actas, setActas] = useState<Resumen[]>([])
  const [error, setError] = useState('')
  const [elegir, setElegir] = useState(false)
  const [filtro, setFiltro] = useState<'todas' | 'borrador' | 'finalizada'>('todas')

  const cargar = useCallback(() => {
    api<{ actas: Resumen[] }>('/actas')
      .then((d) => setActas(d.actas))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(cargar, [cargar])

  const visibles = actas.filter((a) => filtro === 'todas' || a.estado === filtro)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-bold sm:text-2xl">Actas</h2>
        <button type="button" data-guia="actas-nueva" onClick={() => setElegir(true)} className="min-h-11 rounded-xl bg-sky-700 px-5 font-bold text-white">+ Nueva acta</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {elegir && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <ElegirFormato alCerrar={() => setElegir(false)} />
        </div>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar">
        {(['todas', 'borrador', 'finalizada'] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
            {f === 'todas' ? 'Todas' : f === 'borrador' ? 'Borradores' : 'Finalizadas'}
          </button>
        ))}
      </div>
      <ul data-guia="actas-lista" data-vacio={!actas.length ? '' : undefined} className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {!visibles.length && <li className="p-4 text-slate-600">{actas.length ? 'No hay actas con ese filtro.' : 'Todavía no hay actas. Toca «+ Nueva acta» para empezar.'}</li>}
        {visibles.map((a) => (
          <li key={a.id}>
            <a href={`#/actas/${a.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 hover:bg-slate-50">
              <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${a.estado === 'finalizada' ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>{a.estado === 'finalizada' ? 'Finalizada' : 'Borrador'}</span>
              <span className="font-bold">{a.numero ?? 'Sin número'}</span>
              <span className="min-w-0 basis-full truncate text-sm text-slate-700 sm:basis-auto sm:flex-1">
                {a.formulario}
                {a.establecimiento ? ` · ${a.establecimiento}` : ''}
              </span>
              <span className="basis-full text-xs text-slate-500 sm:basis-auto">
                {a.autor} · {fechaCO(a.finalizadoEn ?? a.actualizado)}
                {a.enviada ? ' · Enviada ✓' : ''}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
