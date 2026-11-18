import { useEffect, useState } from 'react'
import { useEscape } from '../lib/teclado.ts'
import { ESTADOS } from '../../shared/identidad.js'
import { api, archivoLocal } from '../lib/api.ts'
import { abrirArchivo, traerArchivo } from '../lib/archivos.ts'
import { useControl } from '../lib/control.tsx'
import { novedadAprobada } from '../../shared/control.js'

interface Detalle {
  id: number
  nombre: string
  usuario: string
  email: string | null
  estado: string
  correoVerificado: string | null
  numeroCoincide: boolean | null
  metodoLectura: string | null
  caraEnCedula: boolean | null
  distancia: number | null
  umbral: number
  revision: string[]
  motivo: string | null
  version?: string
}

const COLOR: Record<string, string> = { verificada: 'bg-green-100 text-green-900', en_revision: 'bg-amber-100 text-amber-900', rechazada: 'bg-red-100 text-red-900' }

/** Etiqueta del estado de identidad de una persona. */
export function EstadoIdentidad({ estado }: { estado?: string }) {
  const e = estado || 'pendiente'
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${COLOR[e] ?? 'bg-slate-100 text-slate-700'}`}>{ESTADOS[e] ?? e}</span>
}

/** Qué tan parecida es la foto a la cara de la cédula, en palabras (la distancia se muestra para quien quiera el detalle). */
const parecido = (d: number | null, umbral: number) => (d == null ? 'Sin comparar' : d <= umbral * 0.8 ? 'Muy parecida' : d <= umbral ? 'Parecida' : d <= umbral * 1.25 ? 'Dudosa' : 'Poco parecida')

/** Revisión del administrador: cara de la cédula y foto lado a lado, el PDF, y aprobar o rechazar con motivo. */
export default function RevisionIdentidad({ id, alCerrar }: { id: number; alCerrar: (cambio: boolean) => void }) {
  // «App accesible»: se cierra con Esc
  useEscape(true, () => alCerrar(false))
  const { content } = useControl()
  const [d, setD] = useState<Detalle | null>(null)
  const [imgs, setImgs] = useState<{ cara: string | null; foto: string | null }>({ cara: null, foto: null })
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let vivo = true
    const urls: string[] = []
    // NOVEDAD:seguridad-ronda-1: primero la revisión (con su versión) y después los archivos PIDIENDO esa versión: si la persona subió otros, el servidor responde 409 y no se mezclan fotos de una revisión con la versión de otra
    api<Detalle>(`/identidad/${id}`)
      .then(async (x) => {
        if (!vivo) return
        setD(x)
        const q = x.version ? `?v=${encodeURIComponent(x.version)}` : ''
        const [cara, foto] = await Promise.all([archivoLocal(`/identidad/${id}/archivo/cara_cedula${q}`), archivoLocal(`/identidad/${id}/archivo/foto${q}`)])
        for (const u of [cara, foto]) if (u) urls.push(u)
        if (vivo) setImgs({ cara, foto })
        else urls.forEach((u) => URL.revokeObjectURL(u))
      })
      .catch((e) => setError(e.message))
    return () => {
      vivo = false
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [id])

  const verPdf = async () => {
    // «Ver y descargar archivos en la app del celular»: la cédula se abre con el lector de PDF del celular
    if (novedadAprobada(content, 'app-abrir-archivos')) {
      const b = await traerArchivo(`/identidad/${id}/archivo/cedula_pdf${d?.version ? `?v=${encodeURIComponent(d.version)}` : ''}`)
      if (!b) return setError('No hay cédula cargada.')
      try {
        await abrirArchivo(b, `cedula-${d?.usuario ?? id}.pdf`)
      } catch (e) {
        setError((e as Error).message)
      }
      return
    }
    const u = await archivoLocal(`/identidad/${id}/archivo/cedula_pdf${d?.version ? `?v=${encodeURIComponent(d.version)}` : ''}`)
    if (u) window.open(u, '_blank', 'noopener')
    else setError('No hay cédula cargada.')
  }

  const decidir = async (aprobar: boolean) => {
    setError('')
    try {
      await api(`/identidad/${id}/decision`, { method: 'PUT', body: { aprobar, motivo, version: d?.version } })
      alCerrar(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Revisar identidad" className="fixed inset-0 z-[1200] overflow-y-auto bg-black/50 p-3 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">{d?.nombre ?? 'Identidad'}</h3>
            {d && <p className="text-sm text-slate-600">Cédula {d.usuario} · {d.email ?? 'sin correo'} <EstadoIdentidad estado={d.estado} /></p>}
          </div>
          <button type="button" onClick={() => alCerrar(false)} className="min-h-11 px-2 text-sm underline">Cerrar</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <figure className="space-y-1 text-center">
            {imgs.cara ? <img src={imgs.cara} alt="Cara en la cédula" className="mx-auto aspect-square w-full max-w-60 rounded-xl object-cover ring-1 ring-black/10" /> : <div className="grid aspect-square place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">Sin cara en la cédula</div>}
            <figcaption className="text-sm text-slate-600">Cédula</figcaption>
          </figure>
          <figure className="space-y-1 text-center">
            {imgs.foto ? <img src={imgs.foto} alt="Foto de perfil" className="mx-auto aspect-square w-full max-w-60 rounded-xl object-cover ring-1 ring-black/10" /> : <div className="grid aspect-square place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">Sin foto</div>}
            <figcaption className="text-sm text-slate-600">Foto</figcaption>
          </figure>
        </div>
        {d && (
          <ul className="space-y-1 text-sm">
            <li>{d.correoVerificado ? '✓ Correo confirmado' : '○ Correo sin confirmar'}</li>
            <li>{d.numeroCoincide ? `✓ El número coincide con el PDF (${d.metodoLectura === 'ocr' ? 'leído de la imagen' : 'texto del PDF'})` : '✗ No se pudo confirmar el número en el PDF'}</li>
            <li>
              Rostro: <strong>{parecido(d.distancia, d.umbral)}</strong>
              {d.distancia != null && <span className="text-slate-500"> (distancia {d.distancia.toFixed(2)}; se acepta solo hasta {d.umbral})</span>}
            </li>
            {d.revision.length > 0 && <li className="text-amber-800">Por qué pasó a revisión: {d.revision.join('; ')}.</li>}
          </ul>
        )}
        <button type="button" onClick={verPdf} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm">Ver la cédula en PDF</button>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Motivo (si la rechazas, la persona lo verá)</span>
          <input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 px-3" />
        </label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => decidir(true)} className="min-h-12 rounded-xl bg-green-700 font-bold text-white">Aprobar identidad</button>
          <button type="button" onClick={() => decidir(false)} className="min-h-12 rounded-xl bg-red-700 font-bold text-white">Rechazar</button>
        </div>
      </div>
    </div>
  )
}
