import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { api, ApiError } from '../lib/api.ts'
import { novedadAprobada } from '../../shared/control.js'
import { pagina } from '../../shared/contratos/index.js'
import { CUENTA, pesos } from '../lib/contratos/formato.ts'
import { useControl } from '../lib/control.tsx'
import { useRuta } from '../lib/ruta.ts'
import { puede, useSesion } from '../lib/sesion.tsx'
import Actas from './contratos/Actas.tsx'
import Cargar from './contratos/Cargar.tsx'
import Ficha from './contratos/Ficha.tsx'

// NOVEDAD:contratos-carga — «Contratos»: la lista, la carga (#/contratos/cargar) y la ficha de cada uno (#/contratos/12).
interface Fila { id: number; numeroContrato: string; nombres: string; apellidos: string; numeroDocumento: string; componente: string | null; valorTotal: number | null; cuenta: string }
interface Lista { contratos: Fila[]; puedeCargar: boolean; puedeVer: boolean }

// NOVEDAD:contratos-carga — la lista va de 10 en 10 para que nunca sea más alta que la pantalla
const POR_PAGINA = 10

function ListaContratos() {
  const { usuario } = useSesion()
  const { content } = useControl()
  // NOVEDAD:contratos-actas-inicio: el botón solo con la novedad aprobada y el permiso (el administrador general lo tiene al aprobarse)
  const puedeActas = novedadAprobada(content, 'contratos-actas-inicio') && puede(usuario, 'contratos.actas')
  const [d, setD] = useState<Lista | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [pag, setPag] = useState(1)
  useEffect(() => {
    api<Lista>('/contratos').then(setD).catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo cargar la lista.'))
  }, [])
  const t = q.trim().toLowerCase()
  const filas = (d?.contratos ?? []).filter((c) => !t || `${c.numeroContrato} ${c.nombres} ${c.apellidos} ${c.numeroDocumento} ${c.componente ?? ''}`.toLowerCase().includes(t))
  const p = pagina(filas, pag, POR_PAGINA)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold sm:text-2xl">Contratos</h2>
        <div className="flex flex-wrap items-center gap-2">
          {d?.puedeCargar ? <a data-guia="contratos-cargar" href="#/contratos/cargar" className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-xl bg-sky-700 px-4 font-semibold text-white">Cargar contratos</a> : null}
          {puedeActas ? <a data-guia="cargar-actas" href="#/contratos/actas" className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-xl border border-sky-700 px-4 font-semibold text-sky-900">Cargar actas</a> : null}
        </div>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}
      <label className="relative block">
        <span className="sr-only">Buscar por número, nombre o cédula</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500" />
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPag(1) }} placeholder="Buscar por número, nombre o cédula" className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-10" />
      </label>
      {d ? <p role="status" className="text-sm text-slate-600">{filas.length} contrato{filas.length === 1 ? '' : 's'}</p> : null}
      {/* NOVEDAD:contratos-carga: la guía señala solo la PRIMERA fila (no la lista entera, que con muchos contratos tapaba el cuadro); sin scroll dentro del scroll */}
      <ul aria-busy={!d && !error} className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-black/5">
        {!d && !error ? <li className="p-4 text-slate-500">Cargando…</li> : null}
        {d && !filas.length ? <li data-guia="contratos-lista" className="p-4 text-slate-600">{d.contratos.length ? 'Ningún contrato coincide con la búsqueda.' : 'Todavía no hay contratos cargados.'}</li> : null}
        {p.items.map((c, i) => (
          <li key={c.id} data-guia={i === 0 ? 'contratos-lista' : undefined}>
            <a href={`#/contratos/${c.id}`} className="block min-h-[44px] space-y-0.5 p-3 hover:bg-sky-50">
              <p className="font-semibold break-words">Contrato {c.numeroContrato} · {`${c.nombres} ${c.apellidos}`.trim()}</p>
              <p className="text-sm text-slate-600">{[c.componente ?? 'Sin componente', pesos(c.valorTotal), CUENTA[c.cuenta] ?? c.cuenta].join(' · ')}</p>
            </a>
          </li>
        ))}
      </ul>
      {filas.length > POR_PAGINA ? (
        <nav aria-label="Páginas de la lista de contratos" className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Página anterior de contratos" disabled={p.pagina <= 1} onClick={() => setPag(p.pagina - 1)} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-50">Anterior</button>
          <span aria-live="polite" className="text-center text-sm text-slate-600 tabular-nums">Página {p.pagina} de {p.paginas}</span>
          <button type="button" aria-label="Página siguiente de contratos" disabled={p.pagina >= p.paginas} onClick={() => setPag(p.pagina + 1)} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-50">Siguiente</button>
        </nav>
      ) : null}
    </div>
  )
}

export default function Contratos() {
  const ruta = useRuta()
  const { usuario } = useSesion()
  const { content } = useControl()
  const resto = ruta.split('/')[2]
  // quien solo puede ver no abre la pantalla de carga (el servidor ya la bloquea): vuelve a la lista
  if (resto === 'cargar') return puede(usuario, 'contratos.cargar') || puede(usuario, 'usuarios.admin') ? <Cargar /> : <ListaContratos />
  // NOVEDAD:contratos-actas-inicio: #/contratos/actas solo existe con la novedad aprobada y el permiso (el servidor lo vuelve a exigir)
  if (resto === 'actas') return novedadAprobada(content, 'contratos-actas-inicio') && puede(usuario, 'contratos.actas') ? <Actas /> : <ListaContratos />
  const id = Number(resto)
  if (Number.isInteger(id) && id > 0) return <Ficha id={id} />
  return <ListaContratos />
}
