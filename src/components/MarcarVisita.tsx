import { useEffect, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import { NOMBRES_MUNICIPIOS, municipioCercano } from '../../shared/municipios.js'
import { useNovedad } from '../lib/novedad.ts'
import { TIPOS_VISITA, etiqueta } from '../../shared/visitas.js'
import { api } from '../lib/api.ts'
import { fechaCorta } from '../lib/evidencias.ts'
import { hoyCO, useUbicacion } from '../lib/ubicacion.ts'
import Mapa from './Mapa.tsx'

// «Evidencias de las visitas»: la visita del acta. Se marca el punto (mi ubicación o tocando el mapa) y el municipio del Cesar,
// o se elige una visita que la persona ya marcó hoy en Visitas. Así el acta queda en el mapa y sus fotos llevan la georreferencia.

export interface VisitaNueva {
  lat: number
  lng: number
  precision: number | null
  municipio: string
}
export type EleccionVisita = { visita: VisitaNueva } | { visitaId: number }
interface VisitaHoy {
  id: number
  tipo: string
  municipio?: string | null
  nota: string
  at: string
}

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

export default function MarcarVisita({
  titulo = '¿Dónde es la visita?',
  textoListo = 'Crear el acta',
  ocupado = false,
  error = '',
  alListo,
  alOmitir,
  alCerrar,
}: {
  titulo?: string
  textoListo?: string
  ocupado?: boolean
  error?: string
  alListo: (e: EleccionVisita) => void
  alOmitir?: () => void
  alCerrar?: () => void
}) {
  const { yo, error: errorUbicacion } = useUbicacion()
  const [marcado, setMarcado] = useState<{ lat: number; lng: number; precision: number | null } | null>(null)
  const [municipio, setMunicipio] = useState('')
  const [hoy, setHoy] = useState<VisitaHoy[]>([])
  const [elegida, setElegida] = useState<number | null>(null)
  const [aviso, setAviso] = useState('')
  // «Visita más rápida»: siempre se marca una visita nueva y el municipio sale solo del punto (se puede cambiar en la lista)
  const rapida = useNovedad('visita-rapida')
  const [municipioElegido, setMunicipioElegido] = useState(false)
  const sugerido = rapida && marcado ? municipioCercano(marcado.lat, marcado.lng) : null
  const municipioVisto = municipioElegido || !rapida ? municipio : municipio || sugerido || ''

  // las visitas que ya marcó hoy (si tiene Visitas); si no las puede ver, simplemente no salen
  useEffect(() => {
    api<{ visitas: VisitaHoy[] }>(`/visitas?desde=${encodeURIComponent(hoyCO())}`)
      .then((d) => setHoy(d.visitas.slice(0, 10)))
      .catch(() => {})
  }, [])

  // la primera vez que llega el GPS, el punto queda marcado solo (se puede mover tocando el mapa)
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- toma la primera ubicación del GPS (sistema externo)
    if (yo && !marcado) setMarcado(yo)
  }, [yo, marcado])

  const listo = () => {
    setAviso('')
    if (elegida) return alListo({ visitaId: elegida })
    if (!marcado) return setAviso('Marca el punto: toca «Usar mi ubicación» o toca el mapa.')
    if (!municipioVisto) return setAviso('Elige el municipio de la visita.')
    alListo({ visita: { lat: marcado.lat, lng: marcado.lng, precision: marcado.precision, municipio: municipioVisto } })
  }

  return (
    <div className="space-y-4" data-guia="actas-visita">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">{titulo}</h3>
          <p className="text-sm text-slate-600">Marca tu ubicación y el municipio. El acta queda en el mapa de visitas y sus fotos llevan la georreferencia.</p>
        </div>
        {alCerrar && <button type="button" onClick={alCerrar} className="min-h-11 shrink-0 px-2 text-sm underline">Cancelar</button>}
      </div>

      {!rapida && hoy.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Usar una visita que marcaste hoy</legend>
          <ul className="space-y-2">
            {hoy.map((v) => (
              <li key={v.id}>
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <input type="radio" name="visita-hoy" className="size-5 shrink-0" checked={elegida === v.id} onChange={() => setElegida(v.id)} />
                  <span>
                    <span className="block font-medium">{etiqueta(TIPOS_VISITA, v.tipo)}{v.municipio ? ` · ${v.municipio}` : ''}</span>
                    <span className="block text-xs text-slate-600">{fechaCorta(v.at)}{v.nota ? ` · ${v.nota}` : ''}</span>
                  </span>
                </label>
              </li>
            ))}
            <li>
              <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                <input type="radio" name="visita-hoy" className="size-5 shrink-0" checked={elegida === null} onChange={() => setElegida(null)} />
                <span className="font-medium">Marcar una visita nueva</span>
              </label>
            </li>
          </ul>
        </fieldset>
      )}

      {elegida === null && (
        <div className="space-y-3">
          <Mapa
            puntos={[]}
            yo={yo}
            centrarEnMi
            marcado={marcado}
            alfiler
            onMarcar={(lat, lng) => {
              setMarcado({ lat, lng, precision: null })
              setAviso('')
            }}
            className="h-64! md:h-72!"
          />
          <p className="text-sm text-slate-600" aria-live="polite">
            {yo ? `Tu ubicación: precisión de ${yo.precision} m. Toca el mapa para mover el punto.` : errorUbicacion || 'Buscando tu ubicación…'}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!yo} onClick={() => yo && setMarcado(yo)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-sky-700 px-4 font-medium text-sky-800 disabled:opacity-50">
              <LocateFixed aria-hidden className="size-5" /> Usar mi ubicación
            </button>
            <span className="text-sm text-slate-600">{marcado ? `Punto: ${marcado.lat.toFixed(6)}, ${marcado.lng.toFixed(6)}` : 'Sin punto marcado'}</span>
          </div>
          <label className="block">
            <span className="text-sm font-medium">Municipio <span className="text-red-700">*</span></span>
            <select
              required
              value={municipioVisto}
              onChange={(e) => {
                setMunicipio(e.target.value)
                setMunicipioElegido(true)
                setAviso('')
              }}
              className={campo}
            >
              <option value="">Elige el municipio del Cesar…</option>
              {NOMBRES_MUNICIPIOS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            {rapida && !municipioElegido && sugerido && <span className="mt-1 block text-xs text-slate-600">Puesto según tu ubicación. Si no es, cámbialo aquí.</span>}
          </label>
        </div>
      )}

      {(aviso || error) && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{aviso || error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={listo} className="min-h-11 rounded-xl bg-sky-700 px-5 font-bold text-white disabled:opacity-60">
          {ocupado ? 'Un momento…' : textoListo}
        </button>
        {alOmitir && (
          <button type="button" disabled={ocupado} onClick={alOmitir} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 font-medium disabled:opacity-60">
            Ahora no (la marco después)
          </button>
        )}
      </div>
    </div>
  )
}
