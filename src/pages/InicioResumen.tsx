import { useEffect, useState } from 'react'
import { ArrowRight, FilePlus2 } from 'lucide-react'
import { api } from '../lib/api.ts'
import { useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { rutaPermitida, visitasVisible } from '../lib/acceso-rutas.ts'
import { useControl } from '../lib/control.tsx'
import { useSesion } from '../lib/sesion.tsx'

interface ActaResumen {
  id: number
  formulario: string
  estado: 'borrador' | 'finalizada'
  numero: string | null
  establecimiento: string
  actualizado: string
  finalizadoEn: string | null
  evidencias?: number
}

const horaCO = () => Number(new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false }).format(new Date()))
const hoyCO = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d)
const fechaLarga = () => {
  const f = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  return f.charAt(0).toUpperCase() + f.slice(1)
}
const mesDe = (iso: string) => hoyCO(new Date(iso)).slice(0, 7)

function Cifra({ valor, titulo, href, aviso }: { valor: number | null; titulo: string; href: string; aviso?: boolean }) {
  return (
    <a href={href} className={`flex min-h-11 flex-col justify-between rounded-2xl p-4 ring-1 hover:shadow-md ${aviso && valor ? 'bg-amber-50 ring-amber-300' : 'bg-white ring-black/5'}`}>
      <span className="text-3xl font-extrabold text-escudo-verde-oscuro">{valor ?? '—'}</span>
      <span className="mt-1 text-sm text-slate-700">{titulo}</span>
    </a>
  )
}

/** «Inicio con resumen» (inicio-dashboard): la tarjeta «Nueva acta» y debajo las cifras de lo que la persona tiene. */
export default function InicioResumen({ tieneNueva, tieneActas }: { tieneNueva: boolean; tieneActas: boolean }) {
  const { usuario } = useSesion()
  const { content } = useControl()
  const h = horaCO()
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  const verActas = tieneActas
  const verVisitas = visitasVisible(content, usuario)
  const [actas, setActas] = useState<ActaResumen[] | null>(null)
  const [visitasHoy, setVisitasHoy] = useState<number | null>(null)
  const [error, setError] = useState('')
  const vuelta = useVueltaDeSenal() // NOVEDAD:sin-senal-lectura

  useEffect(() => {
    let vivo = true
    if (verActas) {
      api<{ actas: ActaResumen[] }>('/actas')
        .then((d) => {
          if (!vivo) return
          if (vuelta) setError('') // NOVEDAD:sin-senal-lectura
          setActas(d.actas)
        })
        .catch((e: Error) => vivo && setError(e.message))
    }
    if (verVisitas) {
      api<{ visitas: { at: string }[] }>('/visitas')
        .then((d) => vivo && setVisitasHoy(d.visitas.filter((v) => hoyCO(new Date(v.at)) === hoyCO()).length))
        .catch(() => {})
    }
    return () => {
      vivo = false
    }
  }, [verActas, verVisitas, vuelta])

  const mes = hoyCO().slice(0, 7)
  const finMes = actas?.filter((a) => a.estado === 'finalizada' && mesDe(a.finalizadoEn ?? a.actualizado) === mes).length ?? null
  const borradores = actas?.filter((a) => a.estado === 'borrador').length ?? null
  const conEvid = verActas && rutaPermitida(content, usuario, '/evidencias') && Boolean(actas?.some((a) => a.evidencias !== undefined))
  const sinFotos = actas?.filter((a) => a.estado === 'finalizada' && a.evidencias === 0).length ?? null
  const ultimas = [...(actas ?? [])].sort((x, y) => (y.finalizadoEn ?? y.actualizado).localeCompare(x.finalizadoEn ?? x.actualizado)).slice(0, 5)

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-slate-600">{fechaLarga()}</p>
        <h2 className="text-2xl font-extrabold tracking-tight text-escudo-verde-oscuro sm:text-3xl">
          {saludo}
          {usuario ? `, ${usuario.nombre.split(' ')[0]}` : ''}
        </h2>
      </header>

      <section data-guia="inicio-acciones" className="max-w-2xl">
        {tieneNueva && (
          <a href="#/nueva" className="flex flex-col gap-3 rounded-3xl bg-escudo-amarillo p-5 text-escudo-noche shadow-lg sm:flex-row sm:items-center sm:p-6">
            <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-escudo-noche text-escudo-amarillo">
              <FilePlus2 className="size-7" strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-extrabold">Nueva acta</span>
              <span className="block text-escudo-noche/80">Elige el formato, marca dónde es la visita y llena el acta.</span>
            </span>
            <span className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-escudo-noche px-5 font-bold text-escudo-amarillo">
              Crear acta
              <ArrowRight aria-hidden className="size-4" />
            </span>
          </a>
        )}
      </section>

      {(verActas || verVisitas) && (
        <section data-guia="inicio-resumen" data-vacio={verActas && actas && !ultimas.length ? '' : undefined} aria-labelledby="resumen-titulo" className="space-y-4">
          <h3 id="resumen-titulo" className="text-lg font-bold text-escudo-verde-oscuro">Tu resumen</h3>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div data-guia="inicio-cifras" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {verActas && <Cifra valor={finMes} titulo="Actas finalizadas este mes" href="#/actas" />}
            {verActas && <Cifra valor={borradores} titulo="Borradores" href="#/actas" />}
            {conEvid && <Cifra valor={sinFotos} titulo="Finalizadas sin fotos" href="#/actas" aviso />}
            {verVisitas && <Cifra valor={visitasHoy} titulo="Visitas de hoy" href="#/visitas" />}
          </div>
          {verActas && (
            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-700">Últimas actas</h4>
              {actas && !ultimas.length ? (
                <p className="rounded-xl bg-white p-4 text-slate-600 ring-1 ring-black/5">Todavía no hay actas. Toca «Nueva acta» para empezar.</p>
              ) : (
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white ring-1 ring-black/5">
                  {ultimas.map((a) => (
                    <li key={a.id}>
                      <a href={`#/actas/${a.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 p-3 hover:bg-slate-50">
                        <span className="font-bold">{a.numero ?? 'Sin número'}</span>
                        <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${a.estado === 'finalizada' ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>{a.estado === 'finalizada' ? 'Finalizada' : 'Borrador'}</span>
                        <span className="min-w-0 basis-full truncate text-sm text-slate-700 sm:basis-auto sm:flex-1">{a.establecimiento || a.formulario}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
