/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from 'react'
import { MAX_BYTES_FOTO, MUY_PESADA, NO_SE_LEEN, SIN_LAS_FOTOS, SOLO_CON_TU_SESION, esDeActa, subirSinCola } from '../../shared/sinSenalFotos.js' // NOVEDAD:sin-senal-fotos
import { Camera, ImagePlus } from 'lucide-react'
import { nombreDe, type Formulario } from '../../shared/formularios/index.js'
import { NOMBRES_MUNICIPIOS } from '../../shared/municipios.js'
import { api } from '../lib/api.ts'
import { fechaCorta, leerExif, lineasMarca, olvidarFoto, posicionActual, prepararFoto, type Evidencia, type Origen, type Posicion } from '../lib/evidencias.ts'
import { useSesion } from '../lib/sesion.tsx'
import { subirAhora } from '../lib/colaActas.ts' // NOVEDAD:sin-senal-fotos
import { comoArchivo, fotos, subirFotos, useFotosEnCola, useLecturaFotos } from '../lib/colaFotos.ts' // NOVEDAD:sin-senal-fotos
import { motor } from '../lib/sinSenal.ts' // NOVEDAD:sin-senal-fotos
import { TarjetaFoto } from './FotosEnCola.tsx' // NOVEDAD:sin-senal-fotos
import { DatosFoto, Miniatura, VisorFoto } from './Fotos.tsx'
import MarcarVisita, { type EleccionVisita } from './MarcarVisita.tsx'
import Paginado from './Paginado.tsx'

// «Evidencias de las visitas» dentro del acta: la visita en que se hizo y las fotos con la marca de agua de la georreferencia.
// Las fotos se cargan con el acta ya finalizada (así la marca lleva su número). Cada acta lleva hasta 20.

export interface VisitaActa {
  id: number
  lat: number
  lng: number
  precision: number | null
  municipio?: string | null
  at: string
}
interface ActaBase {
  id: number
  numero: string | null
  estado: 'borrador' | 'finalizada'
  datos: Record<string, any>
}

const MAX_FOTOS = 20
const municipioValido = (v: unknown) => (NOMBRES_MUNICIPIOS.includes(String(v ?? '')) ? String(v) : '')

export default function EvidenciasActa({ acta, def, propia, visita, evidencias, cambiarVisita, cambiarEvidencias, soloVer = false, porSubir }: {
  acta: ActaBase
  def: Formulario
  propia: boolean
  visita: VisitaActa | null
  evidencias: Evidencia[]
  cambiarVisita: (v: VisitaActa) => void
  cambiarEvidencias: (e: Evidencia[]) => void
  /** NOVEDAD:sin-senal-lectura — acta abierta desde la copia guardada: nada que cambie algo queda activo */
  soloVer?: boolean
  /** NOVEDAD:sin-senal-fotos — el acta está finalizada sin señal y todavía no ha subido: sus fotos solo pueden ir a la cola */
  porSubir?: { local: string; actaId: number | null; cerrada: boolean }
}) {
  const { usuario } = useSesion()
  const [marcando, setMarcando] = useState(false)
  const [errorVisita, setErrorVisita] = useState('')
  const [guardandoVisita, setGuardandoVisita] = useState(false)
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState<Evidencia | null>(null)
  const [quitar, setQuitar] = useState<number | null>(null)
  const camara = useRef<HTMLInputElement>(null)
  const galeria = useRef<HTMLInputElement>(null)

  const finalizada = acta.estado === 'finalizada'
  const establecimiento = nombreDe(def, acta.datos)
  const municipio = municipioValido(visita?.municipio) || municipioValido(acta.datos.municipio) || municipioValido(acta.datos.ciudad)
  // NOVEDAD:sin-senal-fotos — sin ella (y en la web) `conCola` es falso, `enCola` es 0 y todo sigue como siempre
  const conFotos = useFotosEnCola() && propia && Boolean(usuario)
  const { items: misFotos, fallo: sinLeer } = useLecturaFotos(conFotos ? usuario!.id : null)
  const suyas = misFotos?.filter((x) => esDeActa(x, porSubir ?? { actaId: acta.id })) ?? []
  const enCola = suyas.length
  const esperan = suyas.filter((x) => x.estado === 'cola').length
  const noSubieron = enCola - esperan
  const conCola = conFotos && finalizada && (!porSubir || porSubir.cerrada)
  const lleno = evidencias.length + enCola >= MAX_FOTOS
  const alt = (i: number) => `Evidencia ${i + 1} del acta ${acta.numero ?? ''}${establecimiento ? ` · ${establecimiento}` : ''}`

  const guardarVisita = async (e: EleccionVisita) => {
    setGuardandoVisita(true)
    setErrorVisita('')
    try {
      const { visita: v } = await api<{ visita: VisitaActa }>(`/actas/${acta.id}/visita`, { method: 'PUT', body: e })
      cambiarVisita(v)
      setMarcando(false)
    } catch (err) {
      setErrorVisita((err as Error).message)
    } finally {
      setGuardandoVisita(false)
    }
  }

  /** De dónde salen las coordenadas y la hora de una foto: las de la foto; si no trae, el GPS al tomarla; si es de la galería, el punto de la visita. */
  const ubicar = async (f: File, conCamara: boolean, gps: { actual?: Posicion | null }) => {
    const exif = await leerExif(f)
    let pos: Posicion | null = exif.pos
    let origen: Origen | undefined = pos ? 'foto' : undefined
    if (!pos && conCamara) {
      if (gps.actual === undefined) gps.actual = await posicionActual()
      if (gps.actual) [pos, origen] = [gps.actual, 'gps']
    }
    if (!pos && visita) [pos, origen] = [{ lat: visita.lat, lng: visita.lng, precision: visita.precision }, 'visita']
    if (!pos) {
      if (gps.actual === undefined) gps.actual = await posicionActual()
      if (gps.actual) [pos, origen] = [gps.actual, 'gps']
    }
    return { pos, origen, cuando: exif.fecha ?? new Date() }
  }
  const soloImagenes = (lista: FileList | null) => [...(lista ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(f.name))
  const limpiar = () => {
    setEstado('')
    if (camara.current) camara.current.value = ''
    if (galeria.current) galeria.current.value = ''
  }
  const recortar = (archivos: File[], hay: number) => {
    const libres = MAX_FOTOS - hay
    if (archivos.length <= libres) return archivos
    setError(libres > 0 ? `Cada acta lleva hasta ${MAX_FOTOS} fotos: se cargan solo ${libres}.` : `Esta acta ya tiene sus ${MAX_FOTOS} fotos.`)
    return archivos.slice(0, Math.max(0, libres))
  }

  // NOVEDAD:sin-senal-fotos — cada foto se guarda en el celular apenas está lista (con su identificador) y sube desde la cola: sin señal
  // espera; si la subida se corta, se reintenta sin repetirla
  const encolar = async (lista: FileList | null, conCamara: boolean) => {
    let archivos = soloImagenes(lista) // copia: la lista del selector se vacía al limpiar
    if (!archivos.length) return
    setError('')
    archivos = recortar(archivos, evidencias.length + enCola)
    const gps: { actual?: Posicion | null } = {}
    const numero = porSubir ? null : acta.numero
    const quien = usuario!.nombre
    let listas = 0
    const directas: Evidencia[] = []
    try {
      for (const [i, f] of archivos.entries()) {
        setEstado(`Preparando la foto ${i + 1} de ${archivos.length}…`)
        const { pos, origen, cuando } = await ubicar(f, conCamara, gps)
        // sin número todavía, la marca de agua se pone al subir
        const imagen = numero ? await prepararFoto(f, lineasMarca({ numero, establecimiento, pos, origen, municipio, cuando, quien })) : await prepararFoto(f, [], 0.92)
        const archivo = comoArchivo(imagen)
        if (archivo.size > MAX_BYTES_FOTO) throw new Error(MUY_PESADA)
        const donde = { lat: pos?.lat ?? null, lng: pos?.lng ?? null, precision: pos?.precision ?? null, municipio: municipio || null, tomada: cuando.toISOString() }
        try {
          await fotos.encolar(usuario!.id, { actaId: porSubir ? porSubir.actaId : acta.id, local: porSubir?.local ?? null, numero, tipo: def.id, marca: numero ? null : { establecimiento, origen: origen ?? null, quien }, ...donde }, archivo, evidencias.length)
          void subirFotos()
        } catch (e) {
          // sin espacio en el celular pero con señal y con el acta ya numerada: se sube directo, como siempre
          if ((e as { code?: string }).code !== 'SIN_ESPACIO' || !numero || motor.estado().sin || navigator.onLine === false) throw e
          const idFoto = crypto.randomUUID()
          const { evidencia } = await subirSinCola(() => api<{ evidencia: Evidencia | null }>('/evidencias', { method: 'POST', body: { actaId: acta.id, imagen, ...donde, idFoto, cuenta: usuario!.id } }))
          if (evidencia) directas.push(evidencia)
        }
        listas += 1
      }
    } catch (err) {
      const faltan = archivos.length - listas
      const resto = (err as { dudosa?: boolean }).dudosa
        ? faltan > 1 ? ` Las otras ${faltan - 1} que elegiste no quedaron guardadas.` : ''
        : faltan > 1 ? ` No quedaron guardadas ${faltan} de las fotos que elegiste.` : ''
      setError(`${(err as Error).message}${resto}`)
    } finally {
      if (directas.length) cambiarEvidencias([...evidencias, ...directas])
      limpiar()
      if (listas && porSubir) void subirAhora(porSubir.local) // primero sube el acta
    }
  }
  const elegidas = (lista: FileList | null, conCamara: boolean) => (conCola ? encolar(lista, conCamara) : subir(lista, conCamara))

  const subir = async (lista: FileList | null, conCamara: boolean) => {
    let archivos = soloImagenes(lista)
    if (!archivos.length) return
    setError('')
    archivos = recortar(archivos, evidencias.length)
    const gps: { actual?: Posicion | null } = {}
    const nuevas: Evidencia[] = []
    try {
      for (const [i, f] of archivos.entries()) {
        setEstado(`Preparando la foto ${i + 1} de ${archivos.length}…`)
        const { pos, origen, cuando } = await ubicar(f, conCamara, gps)
        const imagen = await prepararFoto(f, lineasMarca({ numero: acta.numero, establecimiento, pos, origen, municipio, cuando, quien: usuario?.nombre ?? '' }))
        setEstado(`Subiendo la foto ${i + 1} de ${archivos.length}…`)
        const { evidencia } = await api<{ evidencia: Evidencia }>('/evidencias', {
          method: 'POST',
          body: { actaId: acta.id, imagen, lat: pos?.lat ?? null, lng: pos?.lng ?? null, precision: pos?.precision ?? null, municipio: municipio || null, tomada: cuando.toISOString() },
        })
        nuevas.push(evidencia)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      if (nuevas.length) cambiarEvidencias([...evidencias, ...nuevas])
      limpiar()
    }
  }

  const borrar = async (id: number) => {
    setError('')
    try {
      await api(`/evidencias/${id}`, { method: 'DELETE' })
      olvidarFoto(id)
      cambiarEvidencias(evidencias.filter((e) => e.id !== id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setQuitar(null)
    }
  }

  // NOVEDAD:sin-senal-fotos: si el acta sin subir quedó rechazada, solo se muestran las fotos que ya esperan
  if (porSubir && (!conFotos || (!porSubir.cerrada && !enCola))) return null

  return (
    <section data-guia="acta-evidencias" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-bold">Evidencias de la visita</h3>
        {finalizada && (evidencias.length > 0 || (!esperan && !sinLeer)) && (
          <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${evidencias.length ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
            {evidencias.length ? `${evidencias.length} foto${evidencias.length === 1 ? '' : 's'}` : 'Faltan evidencias'}
          </span>
        )}
        {esperan > 0 && <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{esperan} en cola</span>}
        {noSubieron > 0 && <span className="rounded-md bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">{noSubieron === 1 ? '1 no subió' : `${noSubieron} no subieron`}</span>}
      </div>

      {visita ? (
        <p className="text-sm text-slate-700">
          Visita: {visita.municipio ? `${visita.municipio} · ` : ''}
          {visita.lat.toFixed(6)}, {visita.lng.toFixed(6)} · {fechaCorta(visita.at)}
        </p>
      ) : porSubir ? null : propia && !marcando ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <span className="mr-auto">Esta acta todavía no tiene la visita marcada en el mapa.</span>
          <button type="button" disabled={soloVer} onClick={() => setMarcando(true)} className="min-h-11 rounded-lg border border-amber-700 bg-white px-4 font-medium text-amber-900">Marcar la visita</button>
        </div>
      ) : (
        !propia && <p className="text-sm text-slate-600">Sin visita marcada.</p>
      )}
      {marcando && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <MarcarVisita textoListo="Guardar la visita" ocupado={guardandoVisita} error={errorVisita} alListo={guardarVisita} alCerrar={() => setMarcando(false)} />
        </div>
      )}

      {!finalizada && <p className="text-sm text-slate-600">Al finalizar el acta cargas aquí las fotos de la visita: llevan solas la marca de agua con la georreferencia y el número del acta.</p>}

      {finalizada && propia && (!porSubir || porSubir.cerrada) && (
        <div data-guia={conCola ? 'acta-fotos-cola' : undefined} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={soloVer && !conCola ? true : Boolean(estado) || lleno} onClick={() => camara.current?.click()} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">
              <Camera aria-hidden className="size-5" /> Tomar foto
            </button>
            <button type="button" disabled={soloVer && !conCola ? true : Boolean(estado) || lleno} onClick={() => galeria.current?.click()} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-700 bg-white px-4 font-semibold text-sky-800 disabled:opacity-60">
              <ImagePlus aria-hidden className="size-5" /> Cargar fotos
            </button>
          </div>
          <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => elegidas(e.target.files, true)} />
          <input ref={galeria} type="file" accept="image/*" multiple className="hidden" aria-hidden tabIndex={-1} onChange={(e) => elegidas(e.target.files, false)} />
          <p className="text-xs text-slate-500">La marca de agua lleva el número del acta, el establecimiento, las coordenadas (las de la foto; si no las trae, las del GPS al tomarla o el punto de la visita), el municipio, la fecha y la hora. Hasta {MAX_FOTOS} fotos.</p>
          {conCola && <p className="text-xs text-slate-600">Sin señal también puedes tomarlas o cargarlas: quedan en este celular y suben solas cuando vuelva. {SIN_LAS_FOTOS}</p>}
          {estado && <p role="status" className="text-sm font-medium text-sky-800">{estado}</p>}
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {/* NOVEDAD:sin-senal-fotos */}
      {sinLeer && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{NO_SE_LEEN}</p>}
      {enCola > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p className="text-sm">{SOLO_CON_TU_SESION}</p>
          <ul className="space-y-2">
            {suyas.map((x) => (
              <li key={x.clave}>
                <TarjetaFoto item={x} enActa />
              </li>
            ))}
          </ul>
        </div>
      )}

      {evidencias.length > 0 && (
        <Paginado items={evidencias} siempre etiqueta="fotos">
          {(pagina) => (
            <ul className="space-y-3">
              {pagina.map((e) => {
                const i = evidencias.indexOf(e)
                return (
                  <li key={e.id} className="space-y-1">
                    <Miniatura e={e} alt={alt(i)} onAbrir={() => setAbierta(e)} />
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="mr-auto">
                        <p className="text-sm font-medium">Foto {i + 1}</p>
                        <DatosFoto e={e} />
                      </div>
                      {propia && quitar !== e.id && (
                        <button type="button" disabled={soloVer} onClick={() => setQuitar(e.id)} className="min-h-11 px-2 text-sm text-red-800 underline">Quitar</button>
                      )}
                      {propia && quitar === e.id && (
                        <span className="flex items-center gap-2 text-sm">
                          ¿Quitar esta foto?
                          <button type="button" onClick={() => borrar(e.id)} className="min-h-11 rounded-lg bg-red-700 px-3 font-semibold text-white">Sí, quitar</button>
                          <button type="button" data-toque-no-quitar onClick={() => setQuitar(null)} className="min-h-11 rounded-lg border border-slate-300 px-3">No</button>
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Paginado>
      )}
      {abierta && <VisorFoto e={abierta} alt={alt(evidencias.indexOf(abierta))} alCerrar={() => setAbierta(null)} />}
    </section>
  )
}
