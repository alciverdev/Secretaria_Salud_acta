import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { DatosFoto, Miniatura, VisorFoto } from '../components/Fotos.tsx'
import Paginado from '../components/Paginado.tsx'
import FiltroConcepto, { type Concepto } from '../components/FiltroConcepto.tsx' // NOVEDAD:filtro-por-concepto
import BotonEliminar from '../components/Eliminar.tsx' // NOVEDAD:eliminar-logico
import { api } from '../lib/api.ts'
import { useNovedad } from '../lib/novedad.ts'
import { fechaCorta, type Evidencia } from '../lib/evidencias.ts'

// Módulo «Evidencias» (novedad «evidencias»): componente › subcomponente › persona › municipio › tipo de acta › actas con sus fotos.
// Buscador por número de acta, nombre del establecimiento o NIT/CC. Todo de 10 en 10 y en una sola columna; las fotos se bajan
// solo cuando se abren las de un acta.

interface ActaEvidencias {
  id: number
  numero: string | null
  tipo: string
  formulario: string
  finalizadoEn: string | null
  autor: { id: number; nombre: string }
  componente: { id: number; nombre: string; sigla: string }
  subcomponente: { id: number; nombre: string }
  municipio: string
  establecimiento: string
  documentos: string[]
  evidencias: Evidencia[]
  concepto?: Concepto | null // NOVEDAD:filtro-por-concepto
}
interface Nivel {
  titulo: string
  plural: string
  clave: (a: ActaEvidencias) => string
  nombre: (a: ActaEvidencias) => string
}

const NIVELES: Nivel[] = [
  { titulo: 'Componente', plural: 'Componentes', clave: (a) => String(a.componente.id), nombre: (a) => (a.componente.sigla ? `${a.componente.nombre} (${a.componente.sigla})` : a.componente.nombre) },
  { titulo: 'Subcomponente', plural: 'Subcomponentes', clave: (a) => String(a.subcomponente.id), nombre: (a) => a.subcomponente.nombre },
  { titulo: 'Persona', plural: 'Personas', clave: (a) => String(a.autor.id), nombre: (a) => a.autor.nombre || 'Sin nombre' },
  { titulo: 'Municipio', plural: 'Municipios', clave: (a) => a.municipio, nombre: (a) => a.municipio },
  { titulo: 'Tipo de acta', plural: 'Tipos de acta', clave: (a) => a.tipo, nombre: (a) => a.formulario },
]

// «Evidencias por año»: entre el componente y el subcomponente va la carpeta del año (en que se finalizó el acta); la búsqueda de
// arriba solo mira dentro de la carpeta donde estás (todo, un componente, un año, un subcomponente…).
const anioDe = (a: ActaEvidencias) => (a.finalizadoEn ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date(a.finalizadoEn)) : 'Sin año')
const NIVELES_ANIO: Nivel[] = [NIVELES[0], { titulo: 'Año', plural: 'Años', clave: anioDe, nombre: anioDe }, ...NIVELES.slice(1)]

const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const digitos = (s: string) => s.replace(/\D/g, '')
/** «Sin componente», «Sin municipio»… van al final */
const orden = (a: string, b: string) => Number(a.startsWith('Sin ')) - Number(b.startsWith('Sin ')) || a.localeCompare(b, 'es')

function coincide(a: ActaEvidencias, q: string) {
  const t = normal(q)
  if (!t) return true
  const d = digitos(q)
  return (
    normal(a.numero ?? '').includes(t) ||
    normal(a.establecimiento).includes(t) ||
    a.documentos.some((x) => normal(x).includes(t) || (d.length >= 3 && digitos(x).includes(d)))
  )
}

const contar = (lista: ActaEvidencias[]) => {
  const fotos = lista.reduce((n, a) => n + a.evidencias.length, 0)
  return `${lista.length} acta${lista.length === 1 ? '' : 's'} · ${fotos} foto${fotos === 1 ? '' : 's'}`
}

/** Un acta con sus fotos (se abren al tocar «Ver fotos»). */
function TarjetaActa({ a, recargar }: { a: ActaEvidencias; recargar: () => void }) {
  const [ver, setVer] = useState(false)
  const [abierta, setAbierta] = useState<Evidencia | null>(null)
  const alt = (e: Evidencia) => `Evidencia ${a.evidencias.indexOf(e) + 1} del acta ${a.numero ?? ''} · ${a.establecimiento}`
  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-bold">{a.numero ?? 'Sin número'}</span>
        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${a.evidencias.length ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
          {a.evidencias.length ? `${a.evidencias.length} foto${a.evidencias.length === 1 ? '' : 's'}` : 'Faltan evidencias'}
        </span>
      </div>
      <p className="text-sm text-slate-700">{a.formulario} · {a.establecimiento}</p>
      <p className="text-xs text-slate-500">
        {a.municipio} · {a.autor.nombre}{a.finalizadoEn ? ` · ${fechaCorta(a.finalizadoEn)}` : ''}{a.documentos.length ? ` · NIT/CC ${a.documentos.join(', ')}` : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        {a.evidencias.length > 0 && (
          <button type="button" data-evid-ver-fotos aria-expanded={ver} onClick={() => setVer(!ver)} className="min-h-11 rounded-lg border border-sky-700 px-4 text-sm font-medium text-sky-800">
            {ver ? 'Ocultar fotos' : `Ver fotos (${a.evidencias.length})`}
          </button>
        )}
        <a href={`#/actas/${a.id}`} className="grid min-h-11 place-items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Abrir el acta</a>
        <BotonEliminar tipo="acta" id={a.id} nombre={`el acta ${a.numero ?? 'en borrador'}`} alHecho={recargar} />
      </div>
      {ver && (
        <Paginado items={a.evidencias} siempre etiqueta="fotos">
          {(pagina) => (
            <ul data-guia="evid-fotos" className="space-y-3 pt-1">
              {pagina.map((e) => (
                <li key={e.id} className="space-y-1">
                  <Miniatura e={e} alt={alt(e)} onAbrir={() => setAbierta(e)} className="sm:max-w-md" />
                  <DatosFoto e={e} />
                  <BotonEliminar tipo="evidencia" id={e.id} nombre={`la foto ${a.evidencias.indexOf(e) + 1} del acta ${a.numero ?? ''}`} alHecho={recargar} />
                </li>
              ))}
            </ul>
          )}
        </Paginado>
      )}
      {abierta && <VisorFoto e={abierta} alt={alt(abierta)} alCerrar={() => setAbierta(null)} />}
    </li>
  )
}

export default function Evidencias() {
  const [actas, setActas] = useState<ActaEvidencias[] | null>(null)
  const [error, setError] = useState('')
  const [camino, setCamino] = useState<string[]>([])
  const [buscar, setBuscar] = useState('')
  const conFiltroConcepto = useNovedad('filtro-por-concepto') // NOVEDAD:filtro-por-concepto
  const [concepto, setConcepto] = useState<Concepto>('')
  const porAnio = useNovedad('evidencias-por-anio')
  const conFiltroPersona = useNovedad('evidencias-filtro-persona') // NOVEDAD:evidencias-filtro-persona
  const [persona, setPersona] = useState('')
  const cargaron = useMemo(() => [...new Map((actas ?? []).filter((a) => a.evidencias.length).map((a) => [String(a.autor.id), a.autor.nombre || 'Sin nombre']))].sort((x, y) => orden(x[1], y[1])), [actas])
  const quien = conFiltroPersona && cargaron.some(([id]) => id === persona) ? persona : ''
  const NIVELES_USO = porAnio ? NIVELES_ANIO : NIVELES

  const recargar = useCallback(() => {
    api<{ actas: ActaEvidencias[] }>('/evidencias')
      .then((d) => setActas(d.actas))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(recargar, [recargar])

  // las actas del nivel donde se está (lo elegido en cada nivel anterior)
  const base = useMemo(() => (actas ?? []).filter((a) => (!conFiltroConcepto || !concepto || a.concepto === concepto) && (!quien || (String(a.autor.id) === quien && a.evidencias.length > 0))), [actas, conFiltroConcepto, concepto, quien] /* NOVEDAD:evidencias-filtro-persona */) // NOVEDAD:filtro-por-concepto
  const enCamino = useMemo(() => base.filter((a) => camino.every((k, i) => NIVELES_USO[i].clave(a) === k)), [base, camino])
  const nivel = camino.length < NIVELES_USO.length ? NIVELES_USO[camino.length] : null
  const opciones = useMemo(() => {
    if (!nivel) return []
    const m = new Map<string, { clave: string; nombre: string; actas: ActaEvidencias[] }>()
    for (const a of enCamino) {
      const k = nivel.clave(a)
      const o = m.get(k) ?? { clave: k, nombre: nivel.nombre(a), actas: [] }
      o.actas.push(a)
      m.set(k, o)
    }
    return [...m.values()].sort((x, y) => (nivel.titulo === 'Año' ? orden(y.nombre, x.nombre) : orden(x.nombre, y.nombre)))
  }, [enCamino, nivel])
  const resultados = useMemo(() => (buscar.trim() || !nivel ? enCamino.filter((a) => coincide(a, buscar)).sort((x, y) => String(y.finalizadoEn).localeCompare(String(x.finalizadoEn))) : []), [enCamino, buscar, nivel])
  const nombreDe = (i: number) => {
    const a = (actas ?? []).find((x) => camino.slice(0, i + 1).every((k, j) => NIVELES_USO[j].clave(x) === k))
    return a ? NIVELES_USO[i].nombre(a) : camino[i]
  }
  const viendoActas = Boolean(buscar.trim()) || !nivel

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Evidencias</h2>
        <p className="text-sm text-slate-600">Las actas finalizadas con sus fotos. Entra por componente hasta el tipo de acta, o busca directo{porAnio ? ': la búsqueda solo mira dentro de la carpeta donde estás' : ''}.</p>
      </div>

      <div data-guia="evidencias-filtro" data-vacio={actas !== null && !actas.length ? '' : undefined} className="space-y-3">
        <label data-guia="evid-buscar" className="relative block">
          <span className="sr-only">Buscar por número de acta, establecimiento o NIT/CC</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
          <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Número de acta, establecimiento o NIT/CC" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10" />
        </label>
        <nav aria-label="Dónde estás" className="flex flex-wrap items-center gap-1 text-sm">
          <button type="button" data-evid-todas onClick={() => setCamino([])} className={`min-h-11 rounded-lg px-2 ${camino.length ? 'text-sky-800 underline' : 'font-semibold'}`} aria-current={camino.length ? undefined : 'page'}>
            Todas
          </button>
          {camino.map((_, i) => (
            <span key={i} className="flex items-center gap-1">
              <ChevronRight aria-hidden className="size-4 text-slate-400" />
              <button type="button" onClick={() => setCamino(camino.slice(0, i + 1))} className={`min-h-11 rounded-lg px-2 text-left ${i < camino.length - 1 ? 'text-sky-800 underline' : 'font-semibold'}`} aria-current={i === camino.length - 1 ? 'page' : undefined}>
                <span className="block text-[0.7rem] font-normal text-slate-500">{NIVELES_USO[i].titulo}</span>
                {nombreDe(i)}
              </button>
            </span>
          ))}
        </nav>
        {conFiltroConcepto && <FiltroConcepto valor={concepto} alCambiar={setConcepto} />}
        {conFiltroPersona && (
          <label data-guia="evid-persona" data-vacio={actas !== null && !cargaron.length ? '' : undefined} className="block space-y-1 text-sm">
            <span className="font-semibold">Quién cargó evidencias</span>
            <select value={quien} onChange={(e) => { setPersona(e.target.value); setCamino([]) }} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 sm:max-w-md">
              <option value="">Todas las personas</option>
              {cargaron.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select>
          </label>
        )}
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!actas && !error && <p className="text-slate-500">Cargando las evidencias…</p>}
      {actas && !actas.length && <p className="text-slate-600">Todavía no hay actas finalizadas. Al finalizar un acta, carga sus fotos desde el acta.</p>}

      {actas && actas.length > 0 && conFiltroConcepto && concepto && !base.length && <p className="text-slate-600">{quien ? 'Esa persona no tiene actas con ese concepto.' : 'Ninguna acta tiene ese concepto.'}</p>}
      {actas && actas.length > 0 && !viendoActas && nivel && (
        <section data-evid-nivel={nivel.titulo} data-guia="evid-carpetas" className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-sky-800 uppercase">{nivel.plural}</h3>
          <Paginado items={opciones} siempre reinicio={`${camino.join('/')}|${concepto}|${quien}`} etiqueta={nivel.plural.toLowerCase()}>
            {(pagina) => (
              <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {pagina.map((o) => (
                  <li key={o.clave}>
                    <button type="button" data-evid-entrar data-evid-fotos={o.actas.some((a) => a.evidencias.length) ? '1' : undefined} onClick={() => setCamino([...camino, o.clave])} className="flex min-h-14 w-full items-center gap-3 p-3 text-left hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{o.nombre}</span>
                        <span className="block text-xs text-slate-500">
                          {contar(o.actas)}
                          {o.actas.some((a) => !a.evidencias.length) ? ` · ${o.actas.filter((a) => !a.evidencias.length).length} sin fotos` : ''}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-5 shrink-0 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Paginado>
        </section>
      )}

      {actas && actas.length > 0 && viendoActas && (
        <section data-evid-nivel="actas" className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-sky-800 uppercase">{buscar.trim() ? `Resultados · ${contar(resultados)}` : `Actas · ${contar(resultados)}`}</h3>
          {!resultados.length && <p className="text-sm text-slate-600">Ningún acta coincide con «{buscar}»{camino.length ? ' aquí. Prueba desde «Todas».' : '.'}</p>}
          <Paginado items={resultados} siempre reinicio={`${camino.join('/')}|${buscar}|${concepto}|${quien}`} etiqueta="actas">
            {(pagina) => <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">{pagina.map((a) => <TarjetaActa key={a.id} a={a} recargar={recargar} />)}</ul>}
          </Paginado>
        </section>
      )}
    </div>
  )
}
