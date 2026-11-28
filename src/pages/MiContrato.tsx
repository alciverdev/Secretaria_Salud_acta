import { useEffect, useState } from 'react'
import { api, ApiError } from '../lib/api.ts'
import { abrirArchivo, traerArchivo } from '../lib/archivos.ts'
import FichaContrato from './contratos/Ficha.tsx'
import { useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { ES_COPIA_PDF } from '../../shared/sinSenal.js' // NOVEDAD:sin-senal-lectura
import { esCopia } from '../lib/sinSenal.ts' // NOVEDAD:sin-senal-lectura

// NOVEDAD:contratos-mi-ficha — «Mi contrato»: lo propio de quien entra, solo para consultar. El servidor decide qué es suyo.
interface Pdf { id: number; tipo: string; adicion: number | null; nombre: string; tamano: number; guardado: string }
interface Mio { id: number; numeroContrato: string; componente: string | null; pdfs?: Pdf[] }

const ROTULO: Record<string, string> = { contrato: 'Contrato', 'acta-inicio': 'Acta de inicio', adicion: 'Adición' }
const rotulo = (p: Pdf) => `${ROTULO[p.tipo] ?? 'Documento'}${p.adicion ? ` ${p.adicion}` : ''}`

function Documentos({ pdfs }: { pdfs: Pdf[] }) {
  const [ocupado, setOcupado] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('') // NOVEDAD:sin-senal-lectura
  const bajar = async (p: Pdf) => {
    if (ocupado !== null) return
    setOcupado(p.id)
    setError('')
    setAviso('')
    try {
      const blob = await traerArchivo(`/archivos-pdf/${p.id}`)
      if (!blob) throw new Error('No se pudo traer el documento. Revisa tu conexión e inténtalo de nuevo.')
      await abrirArchivo(blob, p.nombre, { descargar: true })
      if (esCopia(blob)) setAviso(ES_COPIA_PDF) // NOVEDAD:sin-senal-lectura
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir el documento.')
    } finally {
      setOcupado(null)
    }
  }
  return (
    <section data-guia="mi-contrato-pdfs" className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 className="font-bold">Mis documentos</h3>
      {pdfs.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {pdfs.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={ocupado !== null} onClick={() => void bajar(p)} className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-left disabled:opacity-60">
                <span className="block font-semibold text-sky-800">{ocupado === p.id ? 'Descargando…' : `Descargar: ${rotulo(p)}`}</span>
                <span className="block break-words text-xs text-slate-600">{p.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No hay documentos PDF guardados de este contrato.</p>}
      <div aria-live="polite">{aviso ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{aviso}</p> : null}{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
    </section>
  )
}

export default function MiContrato() {
  const [lista, setLista] = useState<Mio[] | null>(null)
  const [elegido, setElegido] = useState<number | null>(null)
  const [error, setError] = useState('')
  const vuelta = useVueltaDeSenal() // NOVEDAD:sin-senal-lectura
  useEffect(() => {
    api<{ contratos: Mio[] }>('/contratos/mios')
      .then((r) => {
        if (vuelta) setError('') // NOVEDAD:sin-senal-lectura
        setLista(r.contratos)
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo cargar tu contrato.'))
  }, [vuelta])
  const actual = lista?.find((c) => c.id === elegido) ?? lista?.[0]
  return (
    <div className="space-y-4">
      <div data-guia="mi-contrato-ficha" className="space-y-3">
        <h2 className="text-xl font-bold sm:text-2xl">Mi contrato</h2>
        {lista && lista.length > 1 ? (
          <div role="group" aria-label="Elige el contrato" className="flex flex-wrap gap-2">
            {lista.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === actual?.id} onClick={() => setElegido(c.id)} className={`min-h-[44px] min-w-[44px] rounded-xl border px-3 font-semibold ${c.id === actual?.id ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-900'}`}>
                Contrato {c.numeroContrato}
              </button>
            ))}
          </div>
        ) : null}
        {actual ? <p className="text-sm text-slate-600">Solo para consultar. Si ves un dato mal, avisa a tu supervisor.</p> : null}
      </div>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}
      {!lista && !error ? <p role="status" className="text-slate-600">Cargando…</p> : null}
      {lista && !lista.length ? <p className="text-slate-700">No hay un contrato a tu nombre.</p> : null}
      {actual?.pdfs ? <Documentos key={`pdf-${actual.id}`} pdfs={actual.pdfs} /> : null}
      {actual ? <FichaContrato key={actual.id} id={actual.id} propia /> : null}
    </div>
  )
}
