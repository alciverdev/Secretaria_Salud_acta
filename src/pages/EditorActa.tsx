/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { calificar, camposIdentificacion, firmasDe, formulario, visible, type Campo, type Formulario, type GrupoFirmas, type Item } from '../../shared/formularios/index.js'
import { CONCEPTOS_ULTIMA, MOTIVOS, REQUERIMIENTO_FIJO } from '../../shared/formularios/inspeccion-comun.js'
import { NOMBRES_MUNICIPIOS, esCesar, municipioCesar } from '../../shared/municipios.js'
import { fechaCO } from '../../shared/visitas.js'
import { separarDirecciones } from '../../shared/destinatarios.js'
import CampoDestinatarios from '../components/CampoDestinatarios.tsx'
import ConfirmarBorrar from '../components/ConfirmarBorrar.tsx'
import EvidenciasActa, { type VisitaActa } from '../components/EvidenciasActa.tsx'
import PanelFirma from '../components/PanelFirma.tsx'
import { API, api, leerToken } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import type { Evidencia } from '../lib/evidencias.ts'
import { navegar } from '../lib/ruta.ts'
import { puede, useSesion } from '../lib/sesion.tsx'
import { useEscape } from '../lib/teclado.ts'
import { abrirArchivo, traerArchivo } from '../lib/archivos.ts'
import { useSucio } from '../lib/consolaLimpia.tsx'
import { esCopia, motor, sinSenalActivo } from '../lib/sinSenal.ts' // NOVEDAD:sin-senal-lectura
import { useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { clasificarFallo, motivoRechazo, textoGuardado } from '../../shared/autoguardado.js'
import { ES_COPIA_PDF } from '../../shared/sinSenal.js' // NOVEDAD:sin-senal-lectura
import { useReintentoAutoguardado } from '../lib/autoguardado.ts'
import { useNovedad } from '../lib/novedad.ts'
import { actaPractica, anotarPractica } from '../lib/actaPractica.ts' // NOVEDAD:guia-acta-practica
import { useActaEnTelefono } from '../lib/actaEnTelefono.ts' // NOVEDAD:sin-senal-actas
import { NECESITA_INTERNET, PENDIENTE_NUMERO, SOLO_APARTE, SOLO_EN_ESTE_CELULAR, claseDeFallo } from '../../shared/sinSenalActas.js' // NOVEDAD:sin-senal-actas
import { BOTON_PDF, NECESITA_INTERNET_CON_PDF } from '../../shared/sinSenalPdf.js' // NOVEDAD:sin-senal-pdf
import { usePdfSinSenal, verPdfEnTelefono } from '../lib/pdfTelefono.ts' // NOVEDAD:sin-senal-pdf
import { revisarEnvio, textoNecesitaInternet } from '../../shared/sinSenalCorreo.js' // NOVEDAD:sin-senal-correo
import { correos, enviarCola, useCorreoEnCola, useCorreos } from '../lib/colaCorreo.ts' // NOVEDAD:sin-senal-correo
import { cola as colaDeActas } from '../lib/colaActas.ts' // NOVEDAD:sin-senal-correo
import { TarjetaCorreo } from '../components/CorreoEnCola.tsx' // NOVEDAD:sin-senal-correo
import { textoNecesitaInternet as textoConFotos } from '../../shared/sinSenalFotos.js' // NOVEDAD:sin-senal-fotos
import { fotos, useFotosEnCola } from '../lib/colaFotos.ts' // NOVEDAD:sin-senal-fotos
import CampoFechaFija from '../components/CampoFechaFija.tsx' // NOVEDAD:acta-fecha-del-dia
import ConflictoActa from '../components/ConflictoActa.tsx' // NOVEDAD:guardado-sin-pisar
import { guardadoActa } from '../lib/guardadoActa.ts' // NOVEDAD:guardado-sin-pisar
import { useConflictoActa } from '../lib/conflictoActa.ts' // NOVEDAD:guardado-sin-pisar
import { useAvisoAlSalir } from '../lib/salidaActa.ts' // NOVEDAD:guardado-sin-pisar
import SalirSinGuardar from '../components/SalirSinGuardar.tsx' // NOVEDAD:guardado-sin-pisar
import { ACTA_CAMBIO, ID_GUARDADO, SIN_GUARDAR_CAMBIO } from '../../shared/guardadoSeguro.js' // NOVEDAD:guardado-sin-pisar
import { ID_FECHA, diaCO, tieneFecha } from '../../shared/fechaActa.js' // NOVEDAD:acta-fecha-del-dia

// Editor de un documento: se llena en la visita, se guarda solo mientras se escribe, calcula la calificación en vivo (inspección),
// recoge las firmas de cada formato y, al finalizar, recibe el número SSD-SIGLA-AÑO-#. Después: PDF igual al formato oficial y envío por correo.

type Datos = { [k: string]: any }
interface Acta {
  id: number
  tipo: string
  estado: 'borrador' | 'finalizada'
  numero: string | null
  datos: Datos
  finalizadoEn: string | null
  envios: { para: string; en: string; sinEnviar?: { para: string; estado: string; motivo?: string }[] }[]
  creado?: string
  visitaId?: number | null
  componenteId?: number | null
  subcomponenteId?: number | null
}

const inp = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:bg-slate-50 disabled:text-slate-700'
const COLOR_CONCEPTO: Record<string, string> = {
  FAVORABLE: 'bg-green-100 text-green-900',
  'FAVORABLE CON REQUERIMIENTOS': 'bg-amber-100 text-amber-900',
  PENDIENTE: 'bg-amber-100 text-amber-900',
  DESFAVORABLE: 'bg-red-100 text-red-900',
}
const oracion = (t: string) => (t ? t.charAt(0) + t.slice(1).toLowerCase() : t)

function Tarjeta({ titulo, children, guia }: { titulo: string; children: ReactNode; guia?: string }) {
  return (
    <section data-guia={guia} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h3 className="font-bold">{titulo}</h3>
      {children}
    </section>
  )
}

/** Una tabla del formato (productos, proveedores, intervinientes, temas…): filas que se agregan y se quitan. */
function TablaForm({ c, valor, cambiar }: { c: Campo; valor: any; cambiar: (v: any) => void }) {
  const filas: Datos[] = Array.isArray(valor) && valor.length ? valor : [{}]
  const poner = (i: number, k: string, v: string) => cambiar(filas.map((f, j) => (j === i ? { ...f, [k]: v } : f)))
  const cols = c.columnas ?? []
  const una = cols.length === 1
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">
        {c.etiqueta}
        {c.obligatorio && <span className="text-red-700"> *</span>}
      </legend>
      {c.ayuda && <p className="text-xs text-slate-500">{c.ayuda}</p>}
      <ol className="space-y-2">
        {filas.map((f, i) => (
          <li key={i} className={una ? 'flex items-center gap-2' : 'space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3'}>
            {!una && <p className="text-xs font-semibold text-slate-600">{c.etiqueta.replace(/s$/, '')} {i + 1}</p>}
            <div className={una ? 'flex-1' : 'grid gap-2 sm:grid-cols-2'}>
              {cols.map((col) => (
                <label key={col.id} className={`block space-y-1 ${col.ancho === 'completo' ? 'sm:col-span-2' : ''}`}>
                  {!una && <span className="text-xs">{col.etiqueta}</span>}
                  {col.opciones ? (
                    <select value={f[col.id] ?? ''} onChange={(e) => poner(i, col.id, e.target.value)} className={inp} aria-label={`${col.etiqueta} ${i + 1}`}>
                      <option value="">Elige…</option>
                      {col.opciones.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : (
                    <input
                      type={col.tipo === 'fecha' ? 'date' : 'text'}
                      inputMode={col.tipo === 'numero' ? 'decimal' : undefined}
                      value={f[col.id] ?? ''}
                      onChange={(e) => poner(i, col.id, e.target.value)}
                      aria-label={`${col.etiqueta} ${i + 1}`}
                      className={inp}
                    />
                  )}
                </label>
              ))}
            </div>
            {filas.length > 1 && (
              <button type="button" onClick={() => cambiar(filas.filter((_, j) => j !== i))} className="min-h-11 shrink-0 px-2 text-sm text-red-800 underline">
                Quitar
              </button>
            )}
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => cambiar([...filas, {}])} className="min-h-11 rounded-lg border border-sky-700 px-4 text-sm font-medium text-sky-800">
        + Agregar {una ? 'renglón' : 'otro'}
      </button>
    </fieldset>
  )
}

/** «Ajustes a las actas»: el municipio se elige de la lista de los 25 del Cesar (si el departamento es otro, se escribe). */
function CampoMunicipio({ c, valor, cambiar }: { c: Campo; valor: any; cambiar: (v: string) => void }) {
  const actual = String(valor ?? '')
  const canonico = municipioCesar(actual)?.nombre
  // lo que se escribió antes y no está en la lista se sigue viendo
  const extra = actual && !canonico ? actual : ''
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">
        {c.etiqueta}
        {c.obligatorio && <span className="text-red-700"> *</span>}
      </span>
      <select value={canonico ?? actual} onChange={(e) => cambiar(e.target.value)} className={inp}>
        <option value="">Elige el municipio del Cesar…</option>
        {extra && <option value={extra}>{extra}</option>}
        {NOMBRES_MUNICIPIOS.map((m) => <option key={m}>{m}</option>)}
      </select>
      {c.ayuda && <span className="block text-xs text-slate-500">{c.ayuda}</span>}
    </label>
  )
}

function CampoForm({ c, valor, cambiar, sugerencias }: { c: Campo; valor: any; cambiar: (v: any) => void; sugerencias?: string[] }) {
  const etiqueta = (
    <span className="text-sm font-medium">
      {c.etiqueta}
      {c.obligatorio && <span className="text-red-700"> *</span>}
    </span>
  )
  const ayuda = c.ayuda && <span className="block text-xs text-slate-500">{c.ayuda}</span>
  if (c.tipo === 'tabla') return <TablaForm c={c} valor={valor} cambiar={cambiar} />
  if (c.tipo === 'parrafo')
    return (
      <label className="block space-y-1 sm:col-span-2">
        {etiqueta}
        <textarea rows={4} value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} className={`${inp} py-2`} />
        {ayuda}
      </label>
    )
  if (c.tipo === 'sino')
    return (
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{c.etiqueta}{c.obligatorio && <span className="text-red-700"> *</span>}</legend>
        <div className="flex gap-2">
          {['SI', 'NO'].map((o) => (
            <button key={o} type="button" aria-pressed={valor === o} onClick={() => cambiar(o)} className="min-h-11 min-w-20 rounded-lg border border-slate-300 px-4 font-semibold aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
              {o === 'SI' ? 'Sí' : 'No'}
            </button>
          ))}
        </div>
      </fieldset>
    )
  if (c.tipo === 'casillas') {
    const lista: string[] = Array.isArray(valor) ? valor : []
    const alternar = (o: string) => cambiar(lista.includes(o) ? lista.filter((x) => x !== o) : [...lista, o])
    const caja = (o: string) => (
      <label key={o} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-sm">
        <input type="checkbox" className="size-5 shrink-0" checked={lista.includes(o)} onChange={() => alternar(o)} />
        {o}
      </label>
    )
    return (
      <fieldset className="space-y-2 sm:col-span-2">
        <legend className="text-sm font-medium">{c.etiqueta}{c.obligatorio && <span className="text-red-700"> *</span>}</legend>
        {c.grupos ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {c.grupos.map(([g, ops]) => (
              <div key={g} className="space-y-1">
                <p className="text-xs font-semibold text-slate-600">{g}</p>
                <div className="grid gap-1">{ops.map(caja)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">{c.opciones?.map(caja)}</div>
        )}
        {ayuda}
      </fieldset>
    )
  }
  if (c.tipo === 'opcion')
    return (
      <label className="block space-y-1">
        {etiqueta}
        <select value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} className={inp}>
          <option value="">Elige…</option>
          {c.opciones?.map((o) => <option key={o}>{o}</option>)}
        </select>
        {ayuda}
      </label>
    )
  const lista = sugerencias?.length ? `sug-${c.id}` : undefined
  return (
    <label className="block space-y-1">
      {etiqueta}
      <input
        type={c.tipo === 'fecha' ? 'date' : c.tipo === 'hora' ? 'time' : c.tipo === 'correo' ? 'email' : c.tipo === 'telefono' ? 'tel' : 'text'}
        inputMode={c.tipo === 'numero' ? 'decimal' : c.tipo === 'correo' ? 'email' : c.tipo === 'telefono' ? 'tel' : undefined}
        value={valor ?? ''}
        list={lista}
        onChange={(e) => cambiar(e.target.value)}
        className={inp}
      />
      {lista && (
        <datalist id={lista}>
          {sugerencias!.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
      {ayuda}
    </label>
  )
}

/** Un aspecto a evaluar: A / AR / I (y NA donde el formato trae la casilla), crítico y hallazgos. */
function Aspecto({ it, r, cambiar, ajustes, escala, sinNotas, guia }: { guia?: boolean; it: Item; r: Datos; cambiar: (r: Datos) => void; ajustes: boolean; escala?: [string, string, string]; sinNotas?: boolean }) {
  // «Ajustes a las actas»: obligatorios si es Inaceptable o Aceptable con requerimiento; opcionales si es Aceptable (vacíos, se rayan en el PDF final)
  const exigido = ajustes && (r.cal === 'I' || r.cal === 'AR')
  // «Actas de Salud Ambiental»: la escala del formato (C / CP / NC); por dentro se guarda igual (A / AR / I)
  const [eA, eAR, eI] = escala ?? ['A', 'AR', 'I']
  const opciones: [string, string, number | null, string][] = escala
    ? [['A', 'Cumple', it.puntos.A, eA], ['AR', 'Cumple parcial', it.puntos.AR, eAR], ['I', 'No cumple', 0, eI]]
    : [['A', 'Aceptable', it.puntos.A, 'A'], ['AR', 'Acept. con requerim.', it.puntos.AR, 'AR'], ['I', 'Inaceptable', it.puntos.I, 'I']]
  if (it.na) opciones.push(['NA', 'No aplica', null, 'NA'])
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      {it.subtitulo && <p className="text-xs font-bold uppercase tracking-wide text-sky-900">{it.subtitulo}</p>}
      <p className="font-semibold">
        <span className="text-sky-800">{it.codigo}</span> {it.texto}
      </p>
      {it.norma && <p className="text-xs italic text-slate-500">({it.norma})</p>}
      {it.ayuda && (
        <details className="text-sm text-slate-700">
          <summary className="min-h-11 cursor-pointer py-2 text-sky-800">¿Qué revisar?</summary>
          <p className="whitespace-pre-line pb-2">{it.ayuda}</p>
        </details>
      )}
      <div className={`grid grid-cols-2 gap-2 ${it.na ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`} role="group" aria-label={`Calificación ${it.codigo}`}>
        {opciones.map(([k, nombre, pts, sigla]) => {
          const noPermite = k === 'AR' && pts == null
          return (
            <button
              key={k}
              type="button"
              disabled={noPermite}
              aria-pressed={r.cal === k}
              onClick={() => cambiar({ ...r, cal: k })}
              className="min-h-12 rounded-xl border border-slate-300 px-2 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white disabled:cursor-not-allowed disabled:bg-slate-900 disabled:text-slate-500"
            >
              <span className="block font-bold">{sigla}{pts != null ? ` · ${String(pts).replace('.', ',')}` : ''}</span>
              <span className="block text-[0.7rem] leading-tight">{noPermite ? 'No aplica en este aspecto' : nombre}</span>
            </button>
          )
        })}
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={Boolean(r.critico)} onChange={(e) => cambiar({ ...r, critico: e.target.checked })} />
        {escala ? 'Crítico (CR): el incumplimiento es un riesgo inminente para la salud pública y obliga a medida sanitaria' : 'Crítico (C): el incumplimiento afecta la inocuidad y obliga a medida sanitaria'}
      </label>
      <label className="block space-y-1" data-guia={guia ? 'acta-hallazgos' : undefined}>
        <span className="text-sm font-medium">
          Hallazgos
          {r.cal === 'NA' && <span className="text-red-700"> * (justifica el no aplica)</span>}
          {exigido && <span className="text-red-700"> * (obligatorio: no {escala ? 'cumple del todo' : 'es Aceptable'})</span>}
          {ajustes && r.cal === 'A' && <span className="font-normal text-slate-500"> (opcional)</span>}
        </span>
        <textarea
          rows={2}
          value={r.hallazgos ?? ''}
          onChange={(e) => cambiar({ ...r, hallazgos: e.target.value })}
          placeholder={ajustes && r.cal === 'A' && !sinNotas ? 'Opcional. Si queda vacío, en el PDF final se anula con una raya.' : undefined}
          aria-required={exigido || r.cal === 'NA' ? true : undefined}
          className={`${inp} py-2`}
        />
      </label>
    </li>
  )
}

const DATO_FIRMANTE: Record<string, string> = { nombre: 'Nombre', documento: 'Documento de identidad', cargo: 'Cargo', institucion: 'Institución', correo: 'Correo electrónico', telefono: 'Teléfono', calidad: 'En calidad de' }

/** Quien firma: sus datos (los que pide el formato) y la firma (dibujada o cargada). */
function Firmante({ titulo, p, campos, cambiar, nota, alFirmar, soloImagen }: { titulo: string; p: Datos; campos: string[]; cambiar: (p: Datos) => void; nota?: string; alFirmar: () => void; soloImagen?: boolean }) {
  // NOVEDAD:actas-datos-validados — con la novedad solo se pinta una firma que sea una imagen hecha en la app (nunca una dirección externa: el navegador la pediría)
  const firmaVisible = soloImagen ? typeof p.firma === 'string' && /^data:image\/(png|jpeg);base64,/.test(p.firma) : Boolean(p.firma)
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <p className="font-semibold">{titulo}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {campos.map((k) => (
          <label key={k} className="block space-y-1">
            <span className="text-sm">{DATO_FIRMANTE[k] ?? k}</span>
            <input type={k === 'correo' ? 'email' : k === 'telefono' ? 'tel' : 'text'} value={p[k] ?? ''} onChange={(e) => cambiar({ ...p, [k]: e.target.value })} className={inp} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-20 w-48 place-items-center rounded-lg border border-slate-200 bg-white">
          {firmaVisible ? <img src={p.firma} alt={`Firma de ${p.nombre || titulo}`} className="max-h-16 max-w-44 object-contain" /> : <span className="px-2 text-center text-xs text-slate-500">{nota ?? 'Sin firma'}</span>}
        </div>
        <button type="button" onClick={alFirmar} className="min-h-11 rounded-lg border border-sky-700 px-4 font-medium text-sky-800">{p.firma ? 'Firmar de nuevo' : 'Firmar'}</button>
        {p.firma && <button type="button" onClick={() => cambiar({ ...p, firma: undefined })} className="min-h-11 px-2 text-sm underline">Quitar firma</button>}
      </div>
    </div>
  )
}

async function abrirPdf(id: number, numero: string | null, nativo = false, alterna?: () => Promise<unknown>) {
  // NOVEDAD:sin-senal-lectura: el PDF descargado queda en el teléfono para verlo sin señal
  if (sinSenalActivo()) {
    const blob = await traerArchivo(`/actas/${id}/pdf`)
    // NOVEDAD:sin-senal-pdf: si resultó que no hay señal, un borrador se arma aquí con lo que está en pantalla (no se abre una copia vieja)
    if (alterna && motor.estado().sin) {
      await alterna()
      return false
    }
    if (!blob) throw new Error('No se pudo traer el PDF. Necesita conexión si no lo habías descargado en este teléfono.')
    await abrirArchivo(blob, `${numero ?? `borrador-${id}`}.pdf`, { descargar: true, nativo })
    return esCopia(blob) // para avisar que se abrió la copia guardada
  }
  const r = await fetch(`${API}/api/actas/${id}/pdf`, { headers: { authorization: `Bearer ${leerToken()}` } })
  if (!r.ok) throw new Error('No se pudo generar el PDF.')
  // «Ver y descargar archivos en la app del celular»: en el celular se guarda y se abre con su lector de PDF
  if (nativo) return abrirArchivo(await r.blob(), `${numero ?? `borrador-${id}`}.pdf`, { descargar: true })
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `${numero ?? `borrador-${id}`}.pdf`
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// NOVEDAD:guia-acta-practica — `practica`: el acta de práctica de la guía (ver lib/actaPractica.ts). Con ella NINGUNA acción llega al servidor.
// NOVEDAD:sin-senal-actas — `local`: un acta que solo está en este celular (id 0 en el servidor)
export default function EditorActa({ id, practica, local }: { id: number; practica?: 'borrador' | 'finalizada'; local?: string }) {
  const [acta, setActa] = useState<Acta | null>(() => (practica ? (actaPractica(practica === 'finalizada') as Acta) : null))
  const [propia, setPropia] = useState(Boolean(practica))
  const [datos, setDatos] = useState<Datos>(() => (practica ? actaPractica(false).datos : {}))
  const [guardado, setGuardado] = useState<'listo' | 'pendiente' | 'guardando' | 'guardado' | 'error' | 'sinconexion' | 'rechazado' | 'telefono'>(practica ? 'guardado' : 'listo')
  const [error, setError] = useState('')
  useSucio('acta', !practica && (guardado === 'pendiente' || guardado === 'guardando' || guardado === 'error' || guardado === 'sinconexion' || guardado === 'rechazado')) // NOVEDAD:consola-limpia (y autoguardado-reintento)
  const [firmando, setFirmando] = useState<null | { grupo: string; i: number }>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [paraActual, setPara] = useState('')
  const para = paraActual
  const confirmarRef = useRef<(() => { valor: string; error: string }) | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null)
  const [otras, setOtras] = useState<{ tipo: string; numero: string | null; estado: string }[]>([])
  // «Evidencias de las visitas»: la visita del acta y sus fotos (null: la novedad no está aprobada)
  const [visita, setVisita] = useState<VisitaActa | null>(null)
  const [evidencias, setEvidencias] = useState<Evidencia[] | null>(null)
  const [borrar, setBorrar] = useState<0 | 1 | 2>(0)
  const ultimo = useRef<Datos | null>(null)
  const { content } = useControl()
  const { usuario } = useSesion()
  // «Ajustes a las actas»: municipios del Cesar, hallazgos obligatorios cuando no es Aceptable, «Cuál» de la medida y textos de las firmas
  const ajustes = novedadAprobada(content, 'actas-ajustes')
  // «Sin notas sobre la raya del PDF»: no se explica en pantalla que lo vacío se anula con una raya (el PDF lo sigue haciendo)
  const sinNotas = novedadAprobada(content, 'actas-sin-nota-raya')
  // «Eliminar borradores»: con el permiso, y confirmando dos veces
  const puedeBorrar = !practica && novedadAprobada(content, 'actas-borrar-borradores') && puede(usuario, 'actas.borrar')
  // «Política de tratamiento de datos»: aviso de privacidad antes de que firme quien atiende la visita
  const conPrivacidad = novedadAprobada(content, 'legal-privacidad')
  const conEnlaceGuiado = novedadAprobada(content, 'toque-44px-acta') // NOVEDAD:toque-44px-acta — la guía señala el enlace de datos personales
  // «Correo del acta: aceptación y baja»: el correo solo sale si quien atiende aceptó recibirlo
  const conAceptacion = novedadAprobada(content, 'correo-acepta-baja')
  const [acepta, setAcepta] = useState(false)
  const [faltaAcepta, setFaltaAcepta] = useState(false) // NOVEDAD:acta-correo-varios
  const casillaAcepta = useRef<HTMLInputElement>(null)
  const [yaEnviado, setYaEnviado] = useState('') // NOVEDAD:acta-correo-varios
  // NOVEDAD:acta-correo-varios — varios destinatarios en etiquetas, como el «Para» de Gmail
  const variosCorreos = novedadAprobada(content, 'acta-correo-varios')
  const datosValidados = novedadAprobada(content, 'actas-datos-validados') // NOVEDAD:actas-datos-validados

  // NOVEDAD:sin-senal-lectura: un acta abierta desde lo guardado es solo para ver (así nunca pisa lo del servidor); se refresca al volver la señal
  const [copia, setCopia] = useState(false)
  const [otraVez, setOtraVez] = useState(0)
  // NOVEDAD:sin-senal-actas — lo que se escribe sin señal queda en este celular (sin la novedad `tel.activa` es falso y nada cambia)
  const confirmado = useRef<Datos | null>(null) // lo último que se sabe que el servidor tiene
  const [fechaDelServidor, setFechaDelServidor] = useState('') // NOVEDAD:acta-fecha-del-dia (y lo nacido en el celular)
  const conFechaDelDia = useNovedad(ID_FECHA) // NOVEDAD:acta-fecha-del-dia
  const conPdfAqui = usePdfSinSenal() // NOVEDAD:sin-senal-pdf
  const tel = useActaEnTelefono({
    id,
    local,
    practica: Boolean(practica),
    alCargarLocal: (p) => {
      setActa({ id: 0, tipo: p.tipo, estado: 'borrador', numero: null, datos: p.datos, finalizadoEn: p.finalizadoEn, envios: [] })
      setDatos(p.datos)
      setPropia(true)
    },
    alSubir: (a) => {
      const subida = a as Acta
      setActa(subida)
      setDatos(subida.datos)
      setPara(subida.datos.correo ?? '')
      setCopia(false)
      setError('')
      setGuardado('listo')
      confirmado.current = subida.datos
      void guardadoActa.cargada(id, subida.datos) // NOVEDAD:guardado-sin-pisar
      setAviso({ ok: true, t: subida.numero ? `Subida. Quedó con el número ${subida.numero}.` : 'Subida al servidor.' })
    },
  })
  const vuelta = useVueltaDeSenal((copia && !tel.pendiente) || Boolean(error && !acta))
  // NOVEDAD:sin-senal-correo — el correo en cola de esta acta (sin la novedad, en la web y en la práctica, `conCola` es falso y nada cambia)
  const enColaAprobada = useCorreoEnCola()
  const conCola = enColaAprobada && !practica && Boolean(usuario)
  const misCorreos = useCorreos(conCola ? usuario!.id : null)
  const porSubir = conCola && tel.pendiente?.finalizar && tel.cerrada ? tel.pendiente : null
  const correoDelActa = misCorreos?.find((x) => Boolean((id && x.actaId === id) || (tel.pendiente && x.local === tel.pendiente.id) || (local && x.local === local))) ?? null
  const idPorSubir = porSubir?.id
  const correoEscrito = String(porSubir?.datos.correo ?? '')
  useEffect(() => {
    if (idPorSubir) setPara(correoEscrito)
  }, [idPorSubir, correoEscrito])
  // si sale con el acta abierta, se ve su «Enviado a»
  useEffect(() => {
    if (!conCola || !id) return
    return correos.alSalir((s) => {
      if (s.actaId !== id) return
      void api<{ acta: Acta }>(`/actas/${id}`)
        .then((d) => !esCopia(d) && setActa(d.acta))
        .catch(() => {})
    })
  }, [conCola, id])
  // NOVEDAD:sin-senal-fotos — sin la novedad, en la web y en la práctica `conFotos` es falso y nada cambia
  const fotosAprobadas = useFotosEnCola()
  const conFotos = fotosAprobadas && !practica && Boolean(usuario)
  // si una foto sube con el acta abierta, se ve entre sus evidencias
  useEffect(() => {
    if (!conFotos || !id) return
    return fotos.alSubir((s) => {
      const e = s.evidencia as Evidencia | null
      if (s.actaId === id && e) setEvidencias((l) => (l ? [...l.filter((x) => x.id !== e.id), e] : l))
    })
  }, [conFotos, id])
  // NOVEDAD:guardado-sin-pisar — sin ella (y en la práctica) se guarda como siempre
  const SEGURO = useNovedad(ID_GUARDADO) && !practica
  const leerActa = () => api<{ acta: Acta; propia: boolean; visita?: VisitaActa | null; evidencias?: Evidencia[]; fechaFija?: string }>(`/actas/${id}`)
  /** Pone en pantalla lo que se acaba de leer del servidor. */
  const ponerLeida = (d: Awaited<ReturnType<typeof leerActa>>) => {
    setFechaDelServidor(d.fechaFija ?? '') // NOVEDAD:acta-fecha-del-dia
    setCopia(esCopia(d))
    setActa(d.acta)
    setPropia(d.propia)
    setDatos(d.acta.datos)
    setPara(d.acta.datos.correo ?? '')
    setVisita(d.visita ?? null)
    setEvidencias(Array.isArray(d.evidencias) ? d.evidencias : null)
    // NOVEDAD:sin-senal-actas: si hay cambios de este borrador sin subir, se ven esos
    confirmado.current = d.acta.datos
  }
  // NOVEDAD:guardado-sin-pisar
  const conf = useConflictoActa({
    id,
    activo: SEGURO,
    leer: leerActa,
    vale: (d) => !esCopia(d),
    aplicar: (d) => {
      ultimo.current = null
      setFirmando(null)
      setConfirmar(false)
      setGuardado('listo')
      setError('')
      ponerLeida(d)
    },
  })
  const { conflicto, setConflicto } = conf

  useEffect(() => {
    if (local) return // NOVEDAD:sin-senal-actas: un acta que solo está en el celular no se pide al servidor
    if (practica) return
    // NOVEDAD:guardado-sin-pisar: si quedó un guardado en camino de esta acta, se espera antes de leerla
    ;(SEGURO ? guardadoActa.reposo(id).then(leerActa) : leerActa())
      .then((d) => {
        if (conf.hay.current) return // NOVEDAD:guardado-sin-pisar: con el aviso en pantalla solo «Recargar» cambia lo escrito
        if (!esCopia(d)) void guardadoActa.cargada(id, d.acta.datos) // NOVEDAD:guardado-sin-pisar (solo memoria; sirve si se enciende con el acta abierta)
        if (vuelta || otraVez) setError('')
        ponerLeida(d)
        if (d.acta.estado === 'borrador') void tel.buscar().then((p) => p && setDatos(p.datos))
      })
      .catch(async (e) => {
        // NOVEDAD:sin-senal-actas: sin copia para ver (o ya no está en el servidor), pero con lo escrito en este celular
        const p = await tel.buscar()
        if (conf.hay.current) return // NOVEDAD:guardado-sin-pisar
        if (!p) return setError(e.message)
        setActa({ id, tipo: p.tipo, estado: 'borrador', numero: null, datos: p.datos, finalizadoEn: p.finalizadoEn, envios: [] })
        setDatos(p.datos)
        setPropia(true)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tel.buscar` solo cambia con la sesión
  }, [id, practica, local, vuelta, otraVez, tel.activa])

  const def: Formulario | null = acta ? formulario(acta.tipo) : null
  // NOVEDAD:acta-fecha-del-dia (y NOVEDAD:sin-senal-actas) — la fecha principal es el día en que se creó el acta: no se puede cambiar
  const fechaFija = def && acta?.estado === 'borrador' && tieneFecha(def)
    ? fechaDelServidor ||
      (local && tel.pendiente ? (tel.pendiente.copiaDe || tel.pendiente.actaId ? String(datos.fecha ?? '') : diaCO(tel.pendiente.creado)) : conFechaDelDia ? diaCO(acta.creado || Date.now()) : '')
    : ''
  useEffect(() => {
    if (fechaFija && datos.fecha !== fechaFija && Object.keys(datos).length) setDatos((d) => ({ ...d, fecha: fechaFija }))
  }, [fechaFija, datos])
  const editableConSenal = Boolean(acta && acta.estado === 'borrador' && propia && !copia)
  // NOVEDAD:sin-senal-actas — en el celular: el borrador propio, también desde la copia; ya finalizado y esperando número, o subiendo, no se toca
  const enTelefono = tel.activa && Boolean(local || tel.pendiente || copia)
  const editable = enTelefono ? Boolean(acta && acta.estado === 'borrador' && propia && !tel.cerrada && !tel.subiendo) : editableConSenal
  /** Guarda en el celular lo escrito (crea el pendiente si aún no estaba). */
  const contexto = (intentado?: Datos) => ({ tipo: acta!.tipo, formulario: def?.corto ?? acta!.tipo, visitaId: acta!.visitaId ?? null, componenteId: acta!.componenteId ?? null, subcomponenteId: acta!.subcomponenteId ?? null, conocidos: [confirmado.current, intentado] })
  const alTelefono = (lo: Datos, intentado?: Datos) => tel.guardar(lo, contexto(intentado))
  // números de otras actas para sugerir (p. ej. el acta de aplicación de medida en el levantamiento o el anexo de congelamiento)
  const pideSugerencias = Boolean(def?.secciones?.some((s) => s.campos.some((c) => c.sugerir)))
  useEffect(() => {
    if (!pideSugerencias || practica) return
    api<{ actas: { tipo: string; numero: string | null; estado: string }[] }>('/actas')
      .then((d) => setOtras(d.actas))
      .catch(() => {})
  }, [pideSugerencias, practica])
  const sugerenciasDe = (c: Campo) => (c.sugerir ? otras.filter((a) => a.tipo === c.sugerir && a.numero).map((a) => a.numero as string) : undefined)

  const [motivoGuardado, setMotivoGuardado] = useState('')
  const enCelular = useRef<Datos | null>(null) // NOVEDAD:sin-senal-actas: lo último entregado para guardar en el celular
  const AUTO = useNovedad('autoguardado-reintento') // NOVEDAD:autoguardado-reintento: sin ella, el guardado se queda como hoy
  const reintentoYa = useRef(false) // NOVEDAD:autoguardado-reintento: el guardado que nace de un reintento sale al instante, sin sumar la espera de 1,5 s
  const cambiar = useCallback((k: string, v: any) => {
    if (conf.quieto.current) return // NOVEDAD:guardado-sin-pisar: recargando
    setDatos((d) => {
      const n = { ...d, [k]: v }
      ultimo.current = n
      return n
    })
    setGuardado('pendiente')
  }, [conf.quieto])

  // guardado automático (1,5 s después del último cambio)
  useEffect(() => {
    if (!editable || guardado !== 'pendiente' || conf.quieto.current) return
    // NOVEDAD:sin-senal-actas: en el celular (o ya sin señal) se escribe de inmediato, sin esperas
    if (enTelefono || tel.sinSenal()) {
      const lo = ultimo.current
      if (!lo) return
      enCelular.current = lo
      alTelefono(lo).then(
        () => setGuardado(ultimo.current === lo ? 'telefono' : 'pendiente'),
        () => {
          setMotivoGuardado('el celular no pudo guardar; no cierres esta pantalla')
          setGuardado('rechazado')
        },
      )
      return
    }
    if (conflicto) return // NOVEDAD:guardado-sin-pisar: no se insiste contra una versión que cambió; lo escrito sigue en pantalla
    const inmediato = AUTO && reintentoYa.current
    const t = window.setTimeout(async () => {
      reintentoYa.current = false
      const enviar = ultimo.current
      if (!enviar) return
      if (practica) {
        anotarPractica(enviar)
        return setGuardado('guardado')
      }
      setGuardado('guardando')
      try {
        // NOVEDAD:guardado-sin-pisar: de a uno y diciendo sobre qué versión; el servidor no guarda si cambió
        if (SEGURO) {
          const lo = fechaFija ? { ...enviar, fecha: fechaFija } : enviar
          const poner = () => guardadoActa.guardar(id, lo, (bases) => api<{ acta: Acta }>(`/actas/${id}`, { method: 'PUT', body: { datos: lo, ...(bases ? { bases } : {}) } }))
          if (tel.activa) await tel.enSerie(lo, poner)
          else await poner()
        }
        // NOVEDAD:sin-senal-actas: los guardados de un acta van de a uno (uno atrasado no pisa a uno más nuevo)
        else {
          // NOVEDAD:guardado-sin-pisar: el envío es el de siempre; solo se anota en memoria qué se mandó
          const poner = () => guardadoActa.anotar(id, fechaFija ? { ...enviar, fecha: fechaFija } : enviar, (async () => await api(`/actas/${id}`, { method: 'PUT', body: { datos: enviar } }))())
          if (tel.activa) await tel.enSerie(enviar, poner)
          else await poner()
        }
        confirmado.current = enviar // NOVEDAD:sin-senal-actas
        setGuardado(ultimo.current === enviar ? 'guardado' : 'pendiente')
      } catch (e) {
        // NOVEDAD:sin-senal-actas: si cae la señal, lo escrito pasa al celular (no solo a la memoria)
        if (tel.activa && claseDeFallo(e) === 'conexion') {
          const lo = ultimo.current ?? enviar
          return void alTelefono(lo, enviar).then(() => setGuardado(ultimo.current === lo ? 'telefono' : 'pendiente'), () => setGuardado('sinconexion'))
        }
        // NOVEDAD:guardado-sin-pisar
        if ((e as { code?: string }).code === ACTA_CAMBIO) {
          setConflicto(true)
          return setGuardado('rechazado')
        }
        if (!AUTO) return setGuardado('error')
        // NOVEDAD:autoguardado-reintento: sin respuesta o servidor caído → reintenta solo; el servidor dijo que no → motivo real, sin reintento a ciegas
        if (ultimo.current !== enviar) return setGuardado('pendiente') // se siguió escribiendo: se guarda la última versión
        if (clasificarFallo(e) === 'conexion') return setGuardado('sinconexion')
        setMotivoGuardado(motivoRechazo(e))
        setGuardado('rechazado')
      }
    }, inmediato ? 0 : 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- las funciones del celular se leen al momento de guardar
  }, [datos, guardado, editable, id, AUTO, practica, enTelefono, conflicto, SEGURO])
  useReintentoAutoguardado(AUTO, guardado, () => { reintentoYa.current = true; setGuardado('pendiente') }) // NOVEDAD:autoguardado-reintento
  // NOVEDAD:guardado-sin-pisar — en el celular no se pregunta: lo escrito queda en el teléfono
  const salida = useAvisoAlSalir({ conflicto: SEGURO && conflicto, enTelefono, guardado })

  // NOVEDAD:sin-senal-actas — salir del acta antes del guardado (1,5 s) o con el guardado fallido no pierde lo escrito: queda en el celular
  const alSalir = useRef<() => void>(() => {})
  useEffect(() => {
    alSalir.current = () => {
      const lo = ultimo.current
      if (!tel.activa || practica || !acta || !lo) return
      // trabajando ya en el celular: lo que aún no se entregó para guardar, se entrega ahora
      if (enTelefono) {
        if (editable && lo !== enCelular.current) void alTelefono(lo).catch(() => {})
        return
      }
      // con señal: lo que el servidor no ha confirmado queda en el celular, aunque haya otro guardado en camino (que puede ser de algo anterior)
      if (!editable || lo === confirmado.current) return
      void tel.alSalir(lo, contexto())
    }
  })
  useEffect(() => () => alSalir.current(), [])

  // NOVEDAD:guia-acta-practica — la práctica se anota en memoria en cada cambio: la guía puede pasar de vista antes del guardado
  useEffect(() => {
    if (practica) anotarPractica(datos)
  }, [datos, practica])
  // NOVEDAD:guia-acta-practica — el aviso de la práctica sale flotando (se ve desde donde se tocó) y se quita solo
  useEffect(() => {
    if (!practica || !aviso) return
    const t = window.setTimeout(() => setAviso(null), 6000)
    return () => window.clearTimeout(t)
  }, [practica, aviso])

  // «App accesible»: la confirmación de finalizar se cierra con Esc
  useEscape(confirmar, () => setConfirmar(false))

  const cal = useMemo(() => (def?.familia === 'inspeccion' ? calificar(def, datos.respuestas) : null), [def, datos.respuestas])
  const identificacion = useMemo(() => (def?.familia === 'inspeccion' ? camposIdentificacion(def) : []), [def])

  if (local && tel.noEsta) return <p role="status" className="rounded-lg bg-slate-100 p-3">Esa acta ya no está pendiente en este celular. <a href="#/actas" className="inline-flex min-h-[44px] items-center font-semibold text-sky-800 underline">Ver mis actas</a></p> // NOVEDAD:sin-senal-actas
  if (error && !acta) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>
  if (!acta || !def) return <p className="text-slate-500">Cargando el acta…</p>

  const firmas: Record<string, Datos[]> = datos.firmas ?? {}
  const ponerFirmante = (grupo: string, i: number, p: Datos) => {
    const lista = [...(firmas[grupo] ?? [])]
    lista[i] = p
    cambiar('firmas', { ...firmas, [grupo]: lista })
  }
  const respuesta = (codigo: string) => datos.respuestas?.[codigo] ?? {}
  const ponerRespuesta = (codigo: string, r: Datos) => cambiar('respuestas', { ...(datos.respuestas ?? {}), [codigo]: r })
  const grupos: GrupoFirmas[] = firmasDe(def)
  const tituloFirmante = (g: GrupoFirmas, i: number) => {
    if (g.grupo === 'funcionarios') return i === 0 ? 'Funcionario (tú)' : `Funcionario ${i + 1} (opcional)`
    // «Ajustes a las actas»: quienes atienden la visita, numerados
    if (ajustes && g.grupo === 'establecimiento' && g.cantidad > 1) return `Quien atiende la visita ${i + 1}${i === 0 && g.requerida ? ' *' : ' (opcional)'}`
    if (g.requerida) return i === 0 ? 'Quien firma *' : `Persona ${i + 1} (opcional)`
    return g.cantidad > 1 ? `Persona ${i + 1} (opcional)` : 'Opcional'
  }
  /** Un campo del formato. Con «Ajustes a las actas», el municipio sale como lista del Cesar y llena solo el código DIVIPOLA. */
  const campoDe = (c: Campo, sugerencias?: string[]) =>
    c.id === 'fecha' && fechaFija ? ( // NOVEDAD:acta-fecha-del-dia
      <CampoFechaFija key={c.id} guia="acta-fecha" etiqueta={c.etiqueta} valor={fechaFija} />
    ) : ajustes && c.tipo === 'municipio' && esCesar(c.depto ? datos[c.depto] : '') ? (
      <CampoMunicipio
        key={c.id}
        c={c}
        valor={datos[c.id]}
        cambiar={(v) => {
          cambiar(c.id, v)
          if (c.divipola) cambiar(c.divipola, municipioCesar(v)?.codigo ?? '')
        }}
      />
    ) : (
      <CampoForm key={c.id} c={c} valor={datos[c.id]} cambiar={(v) => cambiar(c.id, v)} sugerencias={sugerencias} />
    )
  const tipoOpciones = def.tipo && !def.tipo.libre ? [...(def.tipo.filas ?? []).flat(), ...(def.tipo.cual ? ['Otro'] : [])] : []
  const [obsAut, obsEst] = def.observaciones ?? ['Por parte de la autoridad sanitaria:', 'Por parte del establecimiento:']

  // NOVEDAD:sin-senal-actas — finalizar sin señal: se revisa lo obligatorio aquí; el número lo pone el servidor al subir
  const finalizarEnTelefono = async (envioId?: string) => {
    setError('')
    const faltan = tel.faltan(def, datos, ajustes)
    if (faltan.length) return setError(`Falta: ${faltan.join(', ')}.`)
    try {
      const momento = await tel.momento()
      if (!momento.iso) return setError(`${momento.motivo} Lo escrito sigue guardado.`)
      await tel.guardar(datos, { ...contexto(), envioId })
      await tel.finalizar(datos, momento)
      setGuardado('listo')
      setAviso({ ok: true, t: `Quedó guardada como «${PENDIENTE_NUMERO}». Se sube sola cuando haya señal.` })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setError('El celular no pudo guardar el acta. No cierres esta pantalla e inténtalo de nuevo.')
    }
  }
  const finalizar = async () => {
    setConfirmar(false)
    if (conf.quieto.current || (conflicto && !enTelefono)) return // NOVEDAD:guardado-sin-pisar
    if (!practica && (enTelefono || tel.sinSenal())) return finalizarEnTelefono() // NOVEDAD:sin-senal-actas (sin identificador de un envío anterior)
    if (practica) {
      anotarPractica(datos)
      navegar('/actas/practica/final')
      window.scrollTo({ top: 0 })
      return
    }
    setOcupado('Finalizando…')
    setError('')
    const envioId = tel.activa ? crypto.randomUUID() : undefined // NOVEDAD:sin-senal-actas
    try {
      const sobre = (bases: string[] | null) => api<{ acta: Acta }>(`/actas/${id}/finalizar`, { method: 'POST', body: { datos, ...(envioId ? { envioId } : {}), ...(bases ? { bases } : {}) } })
      const pedir = () => (SEGURO ? guardadoActa.guardar(id, datos, sobre) : sobre(null)) // NOVEDAD:guardado-sin-pisar
      const { acta: final } = await (tel.activa ? tel.enSerie(datos, pedir) : pedir()) // NOVEDAD:sin-senal-actas: espera a los guardados en camino
      setActa(final)
      setDatos(final.datos)
      setPara(final.datos.correo ?? '')
      setGuardado('listo')
      setAviso({ ok: true, t: evidencias ? `Documento finalizado con el número ${final.numero}. Ahora carga las evidencias (fotos) de la visita.` : `Documento finalizado con el número ${final.numero}.` })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      if (tel.activa && claseDeFallo(e) === 'conexion') return await finalizarEnTelefono(envioId) // NOVEDAD:sin-senal-actas: si ya había quedado en el servidor, no se repite
      if ((e as { code?: string }).code === ACTA_CAMBIO) return setConflicto(true) // NOVEDAD:guardado-sin-pisar
      setError((e as Error).message)
    } finally {
      setOcupado('')
    }
  }
  // NOVEDAD:sin-senal-correo — el correo se anota en el celular ANTES de pedirlo: sin señal (o si se corta) queda en cola con el mismo
  // identificador, así el servidor nunca lo manda dos veces
  const enviarPorCola = async (escrito: string) => {
    const r = revisarEnvio({ para: escrito, varios: variosCorreos, conAceptacion, acepta, respaldo: String(datos.correo ?? '') })
    if (!r.lista) {
      if (r.falta) casillaAcepta.current?.focus()
      return setAviso({ ok: false, t: r.error! })
    }
    const cuenta = usuario!.id
    setAviso(null)
    try {
      if (porSubir && !(await colaDeActas.leer(cuenta, porSubir.id))) return setAviso({ ok: false, t: 'El acta acaba de subir. Revisa y vuelve a tocar «Enviar con el PDF».' })
      const { item, nuevo } = await correos.encolar(cuenta, porSubir ? { local: porSubir.id, actaId: porSubir.actaId ?? null, tipo: acta!.tipo, para: r.lista, acepta } : { actaId: id, numero: acta!.numero, tipo: acta!.tipo, para: r.lista, acepta })
      if (!nuevo) return setAviso({ ok: false, t: 'Esta acta ya tiene un correo en cola: cancélalo antes de dejar otro.' })
      setAcepta(false)
      const conSenal = !porSubir && !copia && !tel.sinSenal() && !motor.estado().sin
      if (porSubir) void tel.subir()
      if (!conSenal) return // el estado lo dice la tarjeta del correo, que cambia sola: un mensaje fijo quedaría viejo
      setOcupado('Enviando…')
      await enviarCola(item.clave)
      const queda = await correos.leer(cuenta, item.clave)
      const salio = correos.salido(item.clave)?.para ?? []
      correos.entendido(item.clave) // aquí mismo se dice: no hace falta además el aviso flotante
      if (salio.length) {
        const d = await api<{ acta: Acta }>(`/actas/${id}`).catch(() => null)
        if (d && !esCopia(d)) setActa(d.acta)
      }
      const enviado = salio.length ? `Enviado a ${salio.join(', ')}.` : ''
      if (!queda) return setAviso({ ok: true, t: enviado || 'Enviado.' })
      if (queda.estado === 'fallido') {
        // el servidor dijo que no: como siempre, se muestra y no queda nada en cola
        await correos.cancelar(cuenta, item.clave)
        setPara(queda.destinos.filter((x) => x.estado !== 'enviado').map((x) => x.para).join(', '))
        return setAviso({ ok: false, t: salio.length ? `${enviado} No se envió a: ${queda.motivo}.` : queda.destinos.length === 1 ? queda.destinos[0].motivo || queda.motivo : queda.motivo })
      }
      // lo que sigue en cola o en duda (y a quién ya salió) lo dice la tarjeta
    } catch {
      setAviso({ ok: false, t: 'El celular no pudo dejar el correo en cola. Inténtalo de nuevo.' })
    } finally {
      setOcupado('')
    }
  }
  const enviarCorreo = async () => {
    if (practica) return setAviso({ ok: true, t: 'Es una práctica: no se envió ningún correo.' })
    if (variosCorreos && conAceptacion && !acepta) {
      // NOVEDAD:acta-correo-varios — el botón no queda apagado: se dice por qué no se envía y se lleva el foco a la casilla
      setFaltaAcepta(true)
      casillaAcepta.current?.focus()
      return
    }
    let para = paraActual
    if (variosCorreos) {
      // el texto a medio escribir se vuelve etiqueta en este mismo clic; si algo falla, no se envía
      const c = confirmarRef.current?.()
      if (c) {
        if (c.error) return setAviso({ ok: false, t: c.error })
        para = c.valor
        setPara(c.valor)
      }
    }
    if (conCola) return enviarPorCola(para) // NOVEDAD:sin-senal-correo
    setOcupado('Enviando…')
    setAviso(null)
    try {
      const r = await api<{ resultados?: { para: string; estado: string; motivo?: string }[] }>(`/actas/${id}/enviar`, { method: 'POST', body: conAceptacion ? { para, acepta } : { para } })
      const d = await api<{ acta: Acta }>(`/actas/${id}`)
      setActa(d.acta)
      // NOVEDAD:acta-correo-varios — se dice a quién salió y, si algo falló o se omitió, a quién no y por qué
      const bien = variosCorreos ? (r.resultados ?? []).filter((x) => x.estado === 'enviado').map((x) => x.para) : []
      const mal = variosCorreos ? (r.resultados ?? []).filter((x) => x.estado !== 'enviado' && x.estado !== 'ya-enviado') : []
      // tras un envío parcial, en el campo quedan SOLO las que fallaron (reintentar no repite a quien ya recibió)
      const fallidas = variosCorreos ? (r.resultados ?? []).filter((x) => x.estado === 'fallo').map((x) => x.para) : []
      if (fallidas.length) {
        setPara(fallidas.join(', '))
        setYaEnviado((r.resultados ?? []).filter((x) => x.estado === 'enviado' || x.estado === 'ya-enviado').map((x) => x.para).join(', '))
      } else setYaEnviado('')
      if (variosCorreos && mal.length) setAviso({ ok: false, t: `Enviado a ${bien.join(', ')}. No se envió a: ${mal.map((x) => `${x.para} (${x.estado === 'omitido' ? 'pidió la baja' : x.motivo ?? 'falló'})`).join('; ')}.` })
      else setAviso({ ok: true, t: variosCorreos ? (bien.length ? `Enviado a ${bien.join(', ')}.` : 'Ya se había enviado el acta a esas direcciones hoy; no se repitió.') : `Enviado a ${para}.` })
    } catch (e) {
      setAviso({ ok: false, t: (e as Error).message })
    } finally {
      setOcupado('')
    }
  }
  const eliminar = async () => {
    setBorrar(0)
    setOcupado('Eliminando…')
    setError('')
    try {
      await api(`/actas/${id}`, { method: 'DELETE' })
      ultimo.current = null // NOVEDAD:sin-senal-actas: lo eliminado no se guarda al salir
      salida.soltar() // NOVEDAD:guardado-sin-pisar: ya no hay acta que cuidar
      navegar('/actas')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado('')
    }
  }
  // NOVEDAD:sin-senal-pdf — el PDF armado en el celular: lo que está solo aquí, o un borrador sin señal. Con señal y en el servidor, como siempre.
  const pdfAqui = conPdfAqui && !practica && acta.estado === 'borrador' && !acta.numero
  const armarPdf = async () => {
    setOcupado('Preparando el PDF…')
    try {
      const finalizada = Boolean(tel.pendiente?.finalizar && tel.cerrada)
      // lo finalizado sin señal sale tal como quedó guardado; y un borrador del servidor sin su fecha confirmada conserva la guardada, nunca la de hoy
      const guardado = tel.pendiente && (finalizada || (tel.pendiente.actaId && !fechaDelServidor)) ? tel.pendiente.datos : null
      const fechaPdf = fechaFija && guardado?.fecha ? String(guardado.fecha) : fechaFija
      const datosPdf = finalizada && guardado ? guardado : fechaPdf ? { ...datos, fecha: fechaPdf } : datos
      await verPdfEnTelefono({ def, datos: datosPdf, finalizada, finalizadoEn: tel.pendiente?.finalizadoEn ?? null, nacidaAqui: Boolean(tel.pendiente && !tel.pendiente.actaId), fechaFija: fechaPdf, usuario: usuario!, content, nombre: `${finalizada ? 'pendiente-de-numero' : 'borrador'}-${def.id}` })
    } finally {
      setOcupado('')
    }
  }
  const verPdf = async () => {
    if (practica) return setAviso({ ok: true, t: 'Es una práctica: no se genera el PDF. En un acta real, aquí se descarga.' })
    setAviso(null)
    try {
      if (pdfAqui && (local || tel.pendiente || tel.sinSenal())) return await armarPdf() // NOVEDAD:sin-senal-pdf
      if (await abrirPdf(id, acta.numero, novedadAprobada(content, 'app-abrir-archivos'), pdfAqui ? armarPdf : undefined)) setAviso({ ok: true, t: ES_COPIA_PDF }) // NOVEDAD:sin-senal-lectura
    } catch (e) {
      setAviso({ ok: false, t: (e as Error).message })
      if (pdfAqui) window.scrollTo({ top: 0, behavior: 'smooth' }) // NOVEDAD:sin-senal-pdf: el motivo sale arriba
    }
  }

  // NOVEDAD:sin-senal-lectura: en un acta abierta desde la copia, el envío por correo queda apagado (un fieldset apaga todo lo de dentro)
  const apagado = copia && !conCola // NOVEDAD:sin-senal-correo: desde la copia el correo se puede dejar en cola
  const Envio = apagado ? 'fieldset' : 'div'

  // NOVEDAD:sin-senal-fotos: con las fotos en cola, la copia ya no dice que subir fotos necesita conexión
  const textoDeCopia = (t: string) => (conFotos && propia ? `${t.replace(', subir fotos', '')}${acta.estado === 'finalizada' ? ' Las fotos que tomes quedan en cola.' : ''}` : t)

  const formularioEnvio = (
    <Envio className={apagado ? 'min-w-0 space-y-2' : 'space-y-2'} data-guia={variosCorreos ? 'acta-enviar' : undefined} {...(apagado ? { disabled: true } : {})}>
      {correoDelActa ? <TarjetaCorreo item={correoDelActa} enActa /> : (<>{/* NOVEDAD:sin-senal-correo */}
      {variosCorreos ? (
        <CampoDestinatarios valor={para} cambiar={setPara} confirmarRef={confirmarRef} />
      ) : (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Enviar al correo</span>
          <input type="email" value={para} onChange={(e) => setPara(e.target.value)} className={inp} />
        </label>
      )}
      {variosCorreos && yaEnviado && <p className="text-sm text-green-900">Ya enviado a {yaEnviado}.</p>}
      {conAceptacion && (
        <label className="flex items-start gap-3 rounded-xl bg-white p-3 text-sm">
          <input ref={casillaAcepta} type="checkbox" className="mt-0.5 size-5 shrink-0" checked={acepta} onChange={(e) => { setAcepta(e.target.checked); if (e.target.checked) setFaltaAcepta(false) }} />
          <span>Quien atiende la visita aceptó recibir el acta en {variosCorreos && separarDirecciones(para).length > 1 ? 'estos correos' : 'este correo'}.</span>
        </label>
      )}
      <button type="button" data-guia={conCola || (practica && enColaAprobada) ? 'acta-enviar-cola' : undefined} disabled={Boolean(ocupado) || (!variosCorreos && conAceptacion && !acepta)} aria-describedby={variosCorreos && faltaAcepta && !acepta ? 'acepta-falta' : undefined} onPointerDown={variosCorreos ? (e) => e.preventDefault() : undefined} onMouseDown={variosCorreos ? (e) => e.preventDefault() : undefined} onClick={enviarCorreo} className="min-h-11 rounded-xl border border-sky-700 bg-white px-4 font-semibold text-sky-800 disabled:opacity-60">Enviar con el PDF</button>
      {variosCorreos && conAceptacion && faltaAcepta && !acepta && <p id="acepta-falta" role="alert" className="text-sm font-medium text-red-800">Marca que quien atiende la visita aceptó recibir el acta.</p>}
      </>)}
      {acta.envios.length > 0 && (
        <ul className="text-sm text-slate-700">
          {acta.envios.map((e, i) => (
            <li key={i}>
              Enviado a {e.para} · {fechaCO(e.en)}
              {e.sinEnviar?.length ? <span className="block text-red-800">No se envió a: {e.sinEnviar.map((x) => `${x.para} (${x.estado === 'omitido' ? 'pidió la baja' : x.motivo ?? 'falló'})`).join('; ')}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </Envio>
  )

  return (
    <div ref={conf.raiz} data-acta-id={id} className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center gap-3">
        <a href="#/actas" className="min-h-11 py-2 text-sm text-sky-800 underline">← Actas</a>
        {editable && <span data-guia={AUTO ? 'acta-autoguardado' : undefined} className={`ml-auto text-xs ${guardado === 'rechazado' ? 'font-semibold text-red-700' : 'text-slate-500'}`} aria-live="polite">{conflicto && !enTelefono ? SIN_GUARDAR_CAMBIO : AUTO && (guardado === 'sinconexion' || guardado === 'rechazado') ? textoGuardado(guardado, motivoGuardado) : guardado === 'guardando' ? 'Guardando…' : guardado === 'guardado' ? 'Guardado ✓' : guardado === 'error' ? 'Sin conexión: se guardará al volver' : guardado === 'pendiente' ? 'Cambios sin guardar…' : guardado === 'telefono' ? 'Guardado en este celular ✓' : ''}</span>}
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-800">{acta.estado === 'finalizada' ? 'Finalizado' : tel.pendiente?.finalizar ? PENDIENTE_NUMERO : 'Borrador'}</p>
        <h2 className="text-xl font-bold sm:text-2xl">{acta.numero ?? def.corto}</h2>
        <p className="text-sm text-slate-600">{def.titulo}</p>
      </div>

      {conflicto && <ConflictoActa estado={conf.recarga} alRecargar={conf.recargar} alSeguir={conf.seguir} />}
      {salida.destino !== null && <SalirSinGuardar alSeguir={salida.seguir} alSalir={salida.salir} />}

      {/* NOVEDAD:sin-senal-actas */}
      {tel.activa && (local || tel.pendiente) && (
        <div data-guia="acta-pendiente" role="note" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {tel.pendiente?.estado === 'rechazada' ? (
            <p role="alert" className="break-words text-red-800"><strong>No se pudo subir:</strong> {tel.pendiente.motivo} Lo escrito sigue guardado en este celular: corrígelo y toca «Reintentar».</p>
          ) : (
            <p><strong>{tel.subiendo ? 'Subiendo…' : tel.pendiente?.finalizar ? `${PENDIENTE_NUMERO}.` : 'Guardada en este celular.'}</strong> {tel.pendiente?.finalizar ? `El número lo pone el servidor al subir; se conserva la fecha en que la finalizaste (${fechaCO(tel.pendiente.finalizadoEn ?? tel.pendiente.creado)}).` : 'Se sube al salir del acta, o con «Subir ahora», cuando haya señal.'}</p>
          )}
          {tel.pendiente && <p className="rounded-lg border border-amber-500 bg-amber-100 p-2 font-semibold">{SOLO_EN_ESTE_CELULAR}</p>}
          {conFotos && propia ? <p>{textoConFotos({ pdf: pdfAqui, correo: conCola })}</p> /* NOVEDAD:sin-senal-fotos */ : conCola ? <p>{textoNecesitaInternet(pdfAqui)}</p> /* NOVEDAD:sin-senal-correo */ : <p>{pdfAqui ? NECESITA_INTERNET_CON_PDF : NECESITA_INTERNET}</p>}{/* NOVEDAD:sin-senal-pdf */}
          {tel.aviso && <p role="status">{tel.aviso}</p>}
          <div className="flex flex-wrap gap-2">
            {/* NOVEDAD:sin-senal-pdf: finalizada y esperando número ya no tiene la barra de abajo */}
            {pdfAqui && !editable && <button type="button" disabled={Boolean(ocupado)} onClick={() => void verPdf()} className="min-h-[44px] min-w-[44px] rounded-lg border border-sky-700 bg-white px-4 font-semibold text-sky-800 disabled:opacity-60">{BOTON_PDF}</button>}
            <button type="button" disabled={tel.subiendo || !tel.pendiente} onClick={() => void tel.subir()} className="min-h-[44px] min-w-[44px] rounded-lg bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">{tel.pendiente?.estado === 'rechazada' ? 'Reintentar' : 'Subir ahora'}</button>
            {tel.pendiente?.estado === 'rechazada' && SOLO_APARTE.includes(tel.pendiente.code) && (
              <button type="button" onClick={() => void tel.aparte()} className="min-h-[44px] min-w-[44px] rounded-lg border border-sky-700 bg-white px-4 font-semibold text-sky-800">Subir como acta aparte</button>
            )}
          </div>
        </div>
      )}

      {/* NOVEDAD:sin-senal-correo: finalizada sin señal y todavía sin subir: el correo se deja en cola desde aquí */}
      {conCola && acta.estado !== 'finalizada' && (porSubir || correoDelActa) && (
        <section data-guia="acta-correo-cola" aria-label="Correo del acta" className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <p className="font-semibold">Correo del acta</p>
          {formularioEnvio}
        </section>
      )}

      {copia && !tel.pendiente && (
        <div role="note" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="mr-auto min-w-0 basis-full sm:basis-0 sm:grow"><strong>Copia guardada en este teléfono.</strong> {textoDeCopia(conCola && acta.estado === 'finalizada' ? 'Puedes dejar su correo en cola. Para escribir, subir fotos o eliminar necesita conexión.' /* NOVEDAD:sin-senal-correo */ : editable ? 'Puedes llenarla, firmar y finalizar: queda aquí hasta que suba. Para enviar, subir fotos o eliminar necesita conexión.' : 'Solo para ver: para escribir, finalizar, enviar, subir fotos o eliminar necesita conexión.')}</p>
          <button type="button" onClick={() => setOtraVez((n) => n + 1)} className="min-h-[44px] min-w-[44px] rounded-lg border border-amber-700 bg-white px-3 font-semibold">Actualizar</button>
        </div>
      )}

      {practica && (
        <p data-guia="acta-practica" role="note" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="mr-auto"><strong>Acta de práctica.</strong> No se guarda ni se envía nada.</span>
          <a href="#/actas" className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-lg border border-amber-700 bg-white px-3 font-semibold">Salir de la práctica</a>
        </p>
      )}
      {aviso && <p role="status" className={`${practica ? `fixed inset-x-3 bottom-40 z-[1200] mx-auto max-w-md shadow-xl ${editable ? 'md:bottom-24' : 'md:bottom-auto md:top-20'} ` : ''}rounded-xl p-3 text-sm ${aviso.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{aviso.t}</p>}

      {acta.estado === 'finalizada' && (
        <section data-guia="acta-ver-pdf" className="space-y-3 rounded-2xl border border-green-200 bg-green-50 p-4">
          <p className="font-semibold text-green-900">Número {acta.numero} · {acta.finalizadoEn ? fechaCO(acta.finalizadoEn) : ''}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={verPdf} className="min-h-11 rounded-xl bg-sky-700 px-4 font-semibold text-white">Descargar PDF</button>
          </div>
          {formularioEnvio}
        </section>
      )}

      {evidencias && !tel.pendiente && (
        <EvidenciasActa soloVer={copia} acta={acta} def={def} propia={propia} visita={visita} evidencias={evidencias} cambiarVisita={setVisita} cambiarEvidencias={setEvidencias} />
      )}

      {/* NOVEDAD:sin-senal-fotos: finalizada sin señal y todavía sin subir: sus fotos se pueden tomar ya y esperan en cola */}
      {conFotos && propia && tel.pendiente?.finalizar && (
        <EvidenciasActa
          soloVer
          porSubir={{ local: tel.pendiente.id, actaId: tel.pendiente.actaId ?? null, cerrada: tel.cerrada }}
          acta={{ ...acta, datos, estado: 'finalizada', numero: null }}
          def={def}
          propia
          visita={visita ?? (tel.pendiente.visita ? { id: 0, ...tel.pendiente.visita, at: tel.pendiente.creado } : null)}
          evidencias={evidencias ?? []}
          cambiarVisita={setVisita}
          cambiarEvidencias={setEvidencias}
        />
      )}

      {practica && novedadAprobada(content, 'evidencias') && (
        <section data-guia="acta-evidencias" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h3 className="font-bold">Evidencias de la visita</h3>
          <p data-guia={fotosAprobadas ? 'acta-fotos-cola' : undefined} className="text-sm text-slate-600">En un acta real, al finalizarla cargas aquí las fotos de la visita: llevan solas la marca de agua. En la práctica no se suben fotos.</p>
        </section>
      )}

      <fieldset disabled={!editable} className="space-y-4">
        {def.familia !== 'inspeccion' &&
          def.secciones!.map((s) => {
            const campos = s.campos.filter((c) => visible(c, datos))
            return (
              <Tarjeta key={s.titulo} titulo={s.titulo} guia={s === def.secciones![0] ? 'acta-datos' : undefined}>
                <div className="grid gap-3 sm:grid-cols-2">
                  {campos.map((c) => campoDe(c, sugerenciasDe(c)))}
                </div>
              </Tarjeta>
            )
          })}

        {def.familia === 'inspeccion' && (
          <>
            <Tarjeta titulo="Datos de la visita" guia="acta-datos">
              <div className="grid gap-3 sm:grid-cols-2">
                {campoDe({ id: 'ciudad', etiqueta: 'Ciudad', tipo: ajustes ? 'municipio' : 'texto', obligatorio: true })}
                {fechaFija ? <CampoFechaFija guia="acta-fecha" etiqueta="Fecha" valor={fechaFija} /> : <CampoForm c={{ id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true }} valor={datos.fecha} cambiar={(v) => cambiar('fecha', v)} />}
                <CampoForm c={{ id: 'entidad', etiqueta: 'Entidad territorial de salud', tipo: 'texto' }} valor={datos.entidad} cambiar={(v) => cambiar('entidad', v)} />
                {def.tipo?.libre && <CampoForm c={{ id: 'tipo', etiqueta: 'Tipo de establecimiento', tipo: 'texto' }} valor={datos.tipo} cambiar={(v) => cambiar('tipo', v)} />}
                {tipoOpciones.length > 0 && <CampoForm c={{ id: 'tipo', etiqueta: 'Tipo de establecimiento', tipo: 'opcion', opciones: tipoOpciones, obligatorio: true }} valor={datos.tipo} cambiar={(v) => cambiar('tipo', v)} />}
                {datos.tipo === 'Otro' && def.tipo?.cual && <CampoForm c={{ id: 'tipoCual', etiqueta: 'Cuál', tipo: 'texto', obligatorio: true }} valor={datos.tipoCual} cambiar={(v) => cambiar('tipoCual', v)} />}
              </div>
            </Tarjeta>
            <Tarjeta titulo={oracion(def.identificacion?.titulo ?? 'IDENTIFICACIÓN DEL ESTABLECIMIENTO')}>
              <div className="grid gap-3 sm:grid-cols-2">
                {identificacion.filter((c) => visible(c, datos)).map((c) => campoDe(c))}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Concepto sanitario de la última visita">
              <div className="grid gap-3 sm:grid-cols-3">
                <CampoForm c={{ id: 'ultimaFecha', etiqueta: 'Fecha de la última inspección', tipo: 'fecha' }} valor={datos.ultimaFecha} cambiar={(v) => cambiar('ultimaFecha', v)} />
                <CampoForm c={{ id: 'ultimoConcepto', etiqueta: 'Concepto', tipo: 'opcion', opciones: def.ultimaConceptos ?? CONCEPTOS_ULTIMA }} valor={datos.ultimoConcepto} cambiar={(v) => cambiar('ultimoConcepto', v)} />
                <CampoForm c={{ id: 'ultimoPorcentaje', etiqueta: '% de cumplimiento', tipo: 'numero' }} valor={datos.ultimoPorcentaje} cambiar={(v) => cambiar('ultimoPorcentaje', v)} />
                {def.ultimaActa && <CampoForm c={{ id: 'ultimaActa', etiqueta: 'N° del acta de la última visita', tipo: 'texto' }} valor={datos.ultimaActa} cambiar={(v) => cambiar('ultimaActa', v)} />}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Motivo de la visita *">
              <div className="grid gap-2 sm:grid-cols-2">
                {MOTIVOS.map((m) => (
                  <label key={m} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-sm">
                    <input type="radio" name="motivo" className="size-5" checked={datos.motivo === m} onChange={() => cambiar('motivo', m)} />
                    {m}
                  </label>
                ))}
              </div>
              {datos.motivo === 'OTRO' && <CampoForm c={{ id: 'motivoOtro', etiqueta: 'Especifique', tipo: 'texto' }} valor={datos.motivoOtro} cambiar={(v) => cambiar('motivoOtro', v)} />}
              {def.radicado && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <CampoForm c={{ id: 'radicado', etiqueta: 'N° de radicado (solicitud del interesado o PQR)', tipo: 'texto' }} valor={datos.radicado} cambiar={(v) => cambiar('radicado', v)} />
                  <CampoForm c={{ id: 'radicadoFecha', etiqueta: 'Fecha del radicado', tipo: 'fecha' }} valor={datos.radicadoFecha} cambiar={(v) => cambiar('radicadoFecha', v)} />
                </div>
              )}
            </Tarjeta>
            {def.revision && (
              <Tarjeta titulo={oracion(def.revision.titulo)}>
                <ul className="divide-y divide-slate-100">
                  {def.revision.docs.map((t, i) => {
                    const r = (datos.revision ?? {})[i] ?? {}
                    const poner = (x: Datos) => cambiar('revision', { ...(datos.revision ?? {}), [i]: { ...r, ...x } })
                    return (
                      <li key={i} className="space-y-2 py-3 first:pt-0 last:pb-0">
                        <p className="text-sm">{t}</p>
                        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Documentado: ${t}`}>
                          <span className="text-sm text-slate-600">Documentado</span>
                          {['SI', 'NO'].map((k) => (
                            <button key={k} type="button" aria-pressed={r.v === k} onClick={() => poner({ v: r.v === k ? '' : k })} className="min-h-11 min-w-16 rounded-xl border border-slate-300 px-3 text-sm font-semibold aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
                              {k === 'SI' ? 'Sí' : 'No'}
                            </button>
                          ))}
                        </div>
                        <label className="block space-y-1">
                          <span className="text-sm font-medium">Observaciones</span>
                          <input value={r.obs ?? ''} onChange={(e) => poner({ obs: e.target.value })} className={inp} />
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </Tarjeta>
            )}

            {cal && (
              <div className="sticky top-16 z-[900] flex flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-3 shadow-md ring-1 ring-black/5 backdrop-blur md:top-4">
                <span className="text-sm">Cumplimiento</span>
                <span className="text-xl font-extrabold">{String(cal.porcentaje).replace('.', ',')} %</span>
                <span className={`rounded-md px-2 py-1 text-xs font-bold ${COLOR_CONCEPTO[cal.concepto] ?? ''}`}>{cal.concepto}</span>
                {cal.sinCalificar > 0 && <span className="text-xs text-slate-600">{cal.sinCalificar} sin calificar</span>}
                {cal.criticoInaceptable && <span className="basis-full text-xs text-red-800">Hay un aspecto crítico inaceptable: el concepto es {cal.concepto} y corresponde aplicar medida sanitaria.</span>}
              </div>
            )}
            {def.notaEvaluacion && <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">{def.notaEvaluacion}</p>}
            {def.bloques.map((b, bi) => (
              <Tarjeta key={b.codigo} titulo={`${b.codigo}. ${b.titulo} · ${String(cal?.bloques[bi]?.obtenido ?? 0).replace('.', ',')} de ${b.peso}`} guia={bi === 0 ? 'acta-aspectos' : undefined}>
                <ul className="divide-y divide-slate-100">
                  {b.items.map((it, ii) => <Aspecto key={it.codigo} guia={bi === 0 && ii === 0} it={it} r={respuesta(it.codigo)} cambiar={(r) => ponerRespuesta(it.codigo, r)} ajustes={ajustes} escala={def.escala} sinNotas={sinNotas} />)}
                </ul>
              </Tarjeta>
            ))}
            <Tarjeta titulo="Muestras tomadas">
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoForm c={{ id: 'muestrasTotal', etiqueta: def.muestrasEtiqueta ? oracion(def.muestrasEtiqueta) : 'Número total de muestras tomadas', tipo: 'numero' }} valor={datos.muestrasTotal} cambiar={(v) => cambiar('muestrasTotal', v)} />
                <CampoForm c={{ id: 'muestrasActa', etiqueta: 'Número del acta de toma de muestras', tipo: 'texto' }} valor={datos.muestrasActa} cambiar={(v) => cambiar('muestrasActa', v)} />
              </div>
            </Tarjeta>
            <Tarjeta titulo="Requerimientos sanitarios">
              <p className="text-sm text-slate-700">{def.requerimientoFijo ?? REQUERIMIENTO_FIJO}</p>
              <CampoForm c={{ id: 'requerimientos', etiqueta: 'Requerimientos adicionales', tipo: 'parrafo' }} valor={datos.requerimientos} cambiar={(v) => cambiar('requerimientos', v)} />
            </Tarjeta>
            {def.observacionesPrimero && (
              <Tarjeta titulo="Observaciones">
                <div className="grid gap-3">
                  <CampoForm c={{ id: 'observacionesAutoridad', etiqueta: obsAut.replace(/:$/, ''), tipo: 'parrafo' }} valor={datos.observacionesAutoridad} cambiar={(v) => cambiar('observacionesAutoridad', v)} />
                  <CampoForm c={{ id: 'observacionesEstablecimiento', etiqueta: obsEst.replace(/:$/, ''), tipo: 'parrafo' }} valor={datos.observacionesEstablecimiento} cambiar={(v) => cambiar('observacionesEstablecimiento', v)} />
                </div>
              </Tarjeta>
            )}
            <Tarjeta titulo={def.medidaTipos ? 'Medida sanitaria de seguridad / preventiva' : 'Aplicación de medida sanitaria de seguridad'} guia="acta-medida">
              <CampoForm c={{ id: 'medida', etiqueta: '¿Se aplica medida sanitaria?', tipo: 'sino', obligatorio: true }} valor={datos.medida} cambiar={(v) => cambiar('medida', v)} />
              {def.medidaTipos ? (
                datos.medida === 'SI' && (
                  <>
                    <CampoForm c={{ id: 'medidaTipos', etiqueta: 'Tipo de medida', tipo: 'casillas', opciones: def.medidaTipos }} valor={datos.medidaTipos} cambiar={(v) => cambiar('medidaTipos', v)} />
                    <CampoForm c={{ id: 'medidaActa', etiqueta: 'N° del acta de la medida sanitaria', tipo: 'texto' }} valor={datos.medidaActa} cambiar={(v) => cambiar('medidaActa', v)} />
                  </>
                )
              ) : ajustes ? (
                <CampoForm c={{ id: 'medidaCual', etiqueta: 'Cuál (opcional)', tipo: 'texto', ...(sinNotas ? {} : { ayuda: 'Si se llena, sale en el PDF; si queda vacío, en el PDF final se anula con una raya.' }) }} valor={datos.medidaCual} cambiar={(v) => cambiar('medidaCual', v)} />
              ) : (
                datos.medida === 'SI' && <CampoForm c={{ id: 'medidaCual', etiqueta: 'Cuál', tipo: 'texto' }} valor={datos.medidaCual} cambiar={(v) => cambiar('medidaCual', v)} />
              )}
            </Tarjeta>
            {!def.observacionesPrimero && (
              <Tarjeta titulo="Observaciones">
                <div className="grid gap-3">
                  <CampoForm c={{ id: 'observacionesAutoridad', etiqueta: obsAut.replace(/:$/, ''), tipo: 'parrafo' }} valor={datos.observacionesAutoridad} cambiar={(v) => cambiar('observacionesAutoridad', v)} />
                  <CampoForm c={{ id: 'observacionesEstablecimiento', etiqueta: obsEst.replace(/:$/, ''), tipo: 'parrafo' }} valor={datos.observacionesEstablecimiento} cambiar={(v) => cambiar('observacionesEstablecimiento', v)} />
                </div>
              </Tarjeta>
            )}
            {def.plazoTitulo && (
              <Tarjeta titulo="Plazo para cumplir los hallazgos">
                <div className="grid gap-3 sm:grid-cols-3">
                  <CampoForm c={{ id: 'plazoDias', etiqueta: 'Días hábiles de plazo', tipo: 'numero' }} valor={datos.plazoDias} cambiar={(v) => cambiar('plazoDias', v)} />
                  <CampoForm c={{ id: 'plazoInicio', etiqueta: 'Fecha de inicio del plazo', tipo: 'fecha' }} valor={datos.plazoInicio} cambiar={(v) => cambiar('plazoInicio', v)} />
                  <CampoForm c={{ id: 'plazoFin', etiqueta: 'Fecha límite del plazo', tipo: 'fecha' }} valor={datos.plazoFin} cambiar={(v) => cambiar('plazoFin', v)} />
                </div>
              </Tarjeta>
            )}
          </>
        )}

        {grupos.length > 0 && (
          <Tarjeta titulo="Firmas" guia="acta-firmas">
            {grupos.map((g) => (
              <div key={g.grupo} className="space-y-3">
                <p className="pt-1 text-sm font-semibold text-slate-700">{g.titulo}</p>
                {conPrivacidad && g.grupo === 'establecimiento' && (
                  <p className="rounded-xl bg-sky-50 p-3 text-xs text-slate-700">
                    <strong>Aviso de privacidad para quien atiende la visita:</strong> la Secretaría de Salud Departamental del Cesar trata los datos de este documento para ejercer sus funciones de inspección, vigilancia y control sanitario (Ley 1581 de 2012). Puede conocerlos, actualizarlos y rectificarlos; la política está en{' '}
                    <a href="#/privacidad" data-guia={conEnlaceGuiado ? 'acta-privacidad' : undefined} target="_blank" rel="noopener" className="font-medium text-sky-800 underline">la página de datos personales</a>.
                  </p>
                )}
                {Array.from({ length: g.cantidad }, (_, i) => (
                  <Firmante
                    key={`${g.grupo}${i}`}
                    titulo={tituloFirmante(g, i)}
                    p={firmas[g.grupo]?.[i] ?? {}}
                    campos={g.campos}
                    nota={g.grupo === 'funcionarios' && i === 0 ? (ajustes ? 'Al finalizar se colocará tu firma guardada (Ajustes → Mi firma)' : 'Al finalizar se pone tu firma guardada (Ajustes → Mi firma)') : undefined}
                    cambiar={(p) => ponerFirmante(g.grupo, i, p)}
                    alFirmar={() => setFirmando({ grupo: g.grupo, i })}
                    soloImagen={datosValidados}
                  />
                ))}
              </div>
            ))}
          </Tarjeta>
        )}
      </fieldset>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {editable && (
        <div data-barra-fija={practica ? '' : undefined} className="pb-safe fixed inset-x-0 bottom-[4.5rem] z-[950] border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:bottom-0 md:left-72">
          <div className="mx-auto flex max-w-6xl flex-wrap justify-end gap-2">
            {puedeBorrar && !enTelefono && (
              <button type="button" disabled={Boolean(ocupado)} onClick={() => setBorrar(1)} className="mr-auto min-h-12 rounded-xl border border-red-300 px-4 font-medium text-red-800 disabled:opacity-60">Eliminar</button>
            )}
            {(conPdfAqui || (!local && !tel.pendiente)) && <button type="button" onClick={verPdf} className="min-h-12 rounded-xl border border-slate-300 px-4 font-medium">Ver PDF</button>}
            <button type="button" data-guia="acta-finalizar" disabled={Boolean(ocupado) || (conflicto && !enTelefono)} onClick={() => setConfirmar(true)} className="min-h-12 rounded-xl bg-sky-700 px-5 font-bold text-white disabled:opacity-60">Finalizar</button>
          </div>
        </div>
      )}

      {confirmar && (
        <div role="dialog" aria-modal="true" aria-label="Finalizar" className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold">¿Finalizar el documento?</h3>
            <p className="text-sm text-slate-700">{enTelefono || tel.sinSenal() ? `Queda como «${PENDIENTE_NUMERO}»: el número lo pone el servidor cuando suba y ya no se podrá cambiar. Revisa que todo esté bien.` : 'Se le asigna el siguiente número de tu componente y ya no se podrá cambiar. Revisa que todo esté bien.'}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmar(false)} className="min-h-12 rounded-xl border border-slate-300">Revisar</button>
              <button type="button" onClick={finalizar} className="min-h-12 rounded-xl bg-sky-700 font-bold text-white">Finalizar</button>
            </div>
          </div>
        </div>
      )}
      {borrar !== 0 && <ConfirmarBorrar paso={borrar} nombre={def.corto} alSeguir={() => (borrar === 1 ? setBorrar(2) : eliminar())} alCancelar={() => setBorrar(0)} />}
      {ocupado && (
        <div role="status" className="fixed inset-0 z-[1300] grid place-items-center bg-black/30">
          <p className="rounded-xl bg-white px-5 py-3 font-semibold shadow-xl">{ocupado}</p>
        </div>
      )}
      {firmando && (
        <PanelFirma
          titulo="Firma"
          alCerrar={() => setFirmando(null)}
          alGuardar={(png) => {
            const lista = firmas[firmando.grupo] ?? []
            ponerFirmante(firmando.grupo, firmando.i, { ...(lista[firmando.i] ?? {}), firma: png })
            setFirmando(null)
          }}
        />
      )}
    </div>
  )
}
