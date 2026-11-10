import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../lib/api.ts'
import { useNovedad } from '../lib/novedad.ts'

// «Historial»: todos los movimientos en una sola columna, por páginas de 50 (las trae el servidor) y con filtros.
interface Movimiento { id: number; en: string; nombre: string; rol: string | null; objetivo: string | null; modulo: string; accion: string; detalle: Record<string, unknown>; ip: string | null }
interface Respuesta { total: number; pagina: number; porPagina: number; movimientos: Movimiento[]; personas: { id: number; nombre: string }[]; modulos: string[] }

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'
const cuando = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
const ROL: Record<string, string> = { admin: 'Administrador', 'admin-componente': 'Admin. de componente' }

export default function Historial() {
  // «Historial: quién lo hizo y a quién»: cada movimiento en dos líneas claras
  const quienAQuien = useNovedad('historial-quien-a-quien')
  // «Historial por páginas de 10»: botones con nombre claro, avisos de página y paso de guía (sin aprobarla, todo como antes)
  // (el objetivo de la guía es data-guia="historial-paginas", en la barra de páginas; solo se pone con la novedad)
  const paginado = useNovedad('historial-paginado')
  const [f, setF] = useState({ usuario: '', modulo: '', desde: '', hasta: '', q: '' })
  const [q, setQ] = useState('')
  const [pagina, setPagina] = useState(1)
  const [d, setD] = useState<Respuesta | null>(null)
  const [error, setError] = useState('')
  // lo que ya llegó del servidor (si no coincide con los filtros y la página de ahora, está cargando)
  const [listo, setListo] = useState('')
  const clave = JSON.stringify([f, pagina])
  const cargando = listo !== clave

  // el texto se busca un momento después de dejar de escribir
  useEffect(() => {
    const t = window.setTimeout(() => {
      setF((x) => (x.q === q ? x : { ...x, q }))
      setPagina(1)
    }, 350)
    return () => window.clearTimeout(t)
  }, [q])
  useEffect(() => {
    let vivo = true
    const qs = new URLSearchParams({ pagina: String(pagina), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) })
    api<Respuesta>(`/historial?${qs}`)
      .then((r) => {
        if (!vivo) return
        setD(r)
        setError('')
        if (paginado && r.pagina !== pagina) setPagina(r.pagina) // la página se ajusta al total (solo con la novedad)
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setListo(JSON.stringify([f, pagina])))
    return () => {
      vivo = false
    }
  }, [f, pagina, paginado])

  const paginas = d ? Math.max(1, Math.ceil(d.total / d.porPagina)) : 1
  const poner = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setPagina(1)
  }
  const hayFiltros = Object.values(f).some(Boolean)

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Historial</h2>
        <p className="text-sm text-slate-600">Todo lo que se hace en la app: quién, cuándo, qué y sobre quién.{d ? ` ${d.total} movimiento${d.total === 1 ? '' : 's'}${hayFiltros ? ' con estos filtros' : ''}.` : ''}</p>
      </div>

      <div data-guia="historial-filtros" className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative block sm:col-span-2 lg:col-span-4">
          <span className="sr-only">Buscar en el historial</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: una acción, una persona, un número de acta…" className={`${campo} pl-10`} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Persona</span>
          <select value={f.usuario} onChange={(e) => poner('usuario', e.target.value)} className={campo}>
            <option value="">Todas</option>
            {d?.personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Módulo</span>
          <select value={f.modulo} onChange={(e) => poner('modulo', e.target.value)} className={campo}>
            <option value="">Todos</option>
            {d?.modulos.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Desde</span>
          <input type="date" value={f.desde} onChange={(e) => poner('desde', e.target.value)} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Hasta</span>
          <input type="date" value={f.hasta} onChange={(e) => poner('hasta', e.target.value)} className={campo} />
        </label>
        {hayFiltros && (
          <button type="button" onClick={() => { setQ(''); setF({ usuario: '', modulo: '', desde: '', hasta: '', q: '' }); setPagina(1) }} className="min-h-11 justify-self-start px-1 text-sm text-sky-800 underline sm:col-span-2 lg:col-span-4">
            Quitar filtros
          </button>
        )}
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {d && !d.movimientos.length && !cargando && <p className="rounded-xl bg-white p-4 text-slate-600 ring-1 ring-black/5">{hayFiltros ? 'No hay movimientos con esos filtros.' : 'Todavía no hay movimientos.'}</p>}

      <ol data-guia="historial-lista" data-vacio={d !== null && !d.movimientos.length && !cargando ? '' : undefined} aria-busy={cargando} className={`divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-black/5 ${cargando ? 'opacity-60' : ''}`}>
        {d?.movimientos.map((m) => (
          <li key={m.id} data-guia="historial-fila" className="space-y-1 p-4">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{m.modulo}</span>
              <time dateTime={m.en} className="text-xs text-slate-600 tabular-nums">{cuando(m.en)}</time>
            </div>
            <p className="font-medium">
              {m.accion}
              {m.objetivo && !quienAQuien ? <span className="font-normal text-slate-700"> · {m.objetivo}</span> : null}
            </p>
            {quienAQuien ? (
              <div data-guia="historial-quien" className="space-y-0.5 text-sm text-slate-700">
                <p>Lo hizo: <strong className="font-semibold">{m.nombre}</strong>{m.rol ? ` (${ROL[m.rol] ?? 'Persona'})` : ''}</p>
                {m.objetivo ? <p>A quién: <strong className="font-semibold">{m.objetivo}</strong></p> : null}
                <p className="text-slate-600">
                  {m.ip ? `IP ${m.ip}` : 'Sin IP'}
                  {m.detalle?.fallido ? <span className="ml-1 font-semibold text-red-700">· fallido</span> : null}
                </p>
              </div>
            ) : (
            <p className="text-sm text-slate-600">
              {m.nombre}
              {m.rol && ROL[m.rol] ? ` · ${ROL[m.rol]}` : ''}
              {m.ip ? ` · IP ${m.ip}` : ''}
              {m.detalle?.fallido ? <span className="ml-1 font-semibold text-red-700">· fallido</span> : null}
            </p>
            )}
          </li>
        ))}
      </ol>

      {d && d.total > d.porPagina && (
        <nav data-guia={paginado ? 'historial-paginas' : undefined} aria-label="Páginas del historial" className={`flex items-center justify-between ${paginado ? 'gap-2' : 'gap-3'}`}>
          <button type="button" aria-label={paginado ? 'Página anterior del historial' : undefined} disabled={pagina <= 1 || cargando} onClick={() => setPagina(pagina - 1)} className={`rounded-lg border border-slate-300 bg-white ${paginado ? 'min-h-[44px] min-w-[44px] px-3' : 'min-h-11 px-4'} disabled:opacity-50`}>Anterior</button>
          <span aria-live={paginado ? 'polite' : undefined} className={`text-sm text-slate-600 tabular-nums ${paginado ? 'text-center' : ''}`}>Página {pagina} de {paginas}</span>
          <button type="button" aria-label={paginado ? 'Página siguiente del historial' : undefined} disabled={pagina >= paginas || cargando} onClick={() => setPagina(pagina + 1)} className={`rounded-lg border border-slate-300 bg-white ${paginado ? 'min-h-[44px] min-w-[44px] px-3' : 'min-h-11 px-4'} disabled:opacity-50`}>Siguiente</button>
        </nav>
      )}
    </div>
  )
}
