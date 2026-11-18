import { Fragment, useCallback, useRef, useState, type ChangeEvent } from 'react'
import { FolderOpen, FileArchive, FileText } from 'lucide-react'
import { MAX_PDF_BYTES, MAX_PDF_TANDA, MAX_FILAS_ACTAS, MAX_CRONOGRAMA, MAX_GARANTIAS, MAX_IMPUESTOS, MAX_SUPERVISORES, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO, MENSAJE_NO_ES_ACTA, legibilidadActa, particionar, puedeQuitar, quitar, reiniciar, revisarTanda, validarActa, type Advertencia, type CamposActa, type ResultadoActa } from '../../../shared/contratos/index.js'
import { api, ApiError } from '../../lib/api.ts'
import { entradasDe, textoDePdf, type Entrada } from '../../lib/contratos/extraer.ts'
import GuardarPdf from '../../components/GuardarPdf.tsx' // NOVEDAD:pdf-guardado-cargas
import { guardarPdfDe } from '../../lib/contratos/guardarPdf.ts' // NOVEDAD:pdf-guardado-cargas
import { useNovedad } from '../../lib/novedad.ts' // NOVEDAD:pdf-guardado-cargas
import { ConfirmarGuardar } from './Cargar.tsx'
import { pesos } from '../../lib/contratos/formato.ts'

// NOVEDAD:contratos-actas-inicio — cargar las actas de inicio de contratos YA cargados: elegir (carpeta, ZIP o PDF) → leer de a uno → vista previa editable → guardar de a 5.
// Nada de lo leído se escribe en la consola ni se guarda en el navegador; el PDF nunca sale del equipo (solo su texto).
interface ContratoRef { id: number; numeroContrato: string; componenteId: number | null; componente: string | null; nombreContratista: string; tieneActa: boolean }
// NOVEDAD:contratos-ficha-unica — con la novedad el servidor dice, de cada dato que el acta comparte con el contrato, si coincide, difiere o el acta no lo trae; sin ella estos campos no llegan y todo se edita como siempre
interface Comun { campo: string; etiqueta: string; estado: 'coincide' | 'difiere' | 'sin-dato'; contrato: string; acta: string; monto: boolean }
type Analisis = ResultadoActa & { contrato: ContratoRef | null; yaCargada: boolean; comunes?: Comun[]; relleno?: Record<string, string | number>; elegir?: boolean }
interface Resultado { indice: number; numeroContrato: string; estado: 'creado' | 'ya-existia' | 'error'; motivo?: string; errores?: { campo: string; mensaje: string }[]; contratoId?: number; cuentaCompleta?: boolean; mensaje?: string }
type Fila = Record<string, string>
/** Lo editable de un acta: cada dato suelto como texto (la ruta de CDP y RP lleva punto: «cdp.numero») y cuatro listas. */
interface Ed { s: Record<string, string>; l: Record<LISTA, Fila[]> }
type LISTA = 'supervisores' | 'impuestos' | 'garantias' | 'cronograma'
interface Item {
  id: number
  nombre: string
  leer: Entrada['leer']
  tamano?: number // NOVEDAD:pdf-guardado-cargas: lo que pesa el PDF, para avisar del límite desde que se elige
  estado: 'espera' | 'leyendo' | 'listo' | 'rechazado'
  mensaje: string
  ed: Ed
  adv: Advertencia[]
  contrato: ContratoRef | null
  yaCargada: boolean
  comunes?: Comun[]
  elegir?: boolean // NOVEDAD:contratos-elegir-dato
  incluir: boolean
  noGuardar?: boolean // NOVEDAD:pdf-guardado-cargas: «No guardar» viene marcado (undefined = marcado)
  pdf?: { ok: boolean; mensaje: string } // NOVEDAD:pdf-guardado-cargas: cómo salió el guardado del PDF
  tocados: string[]
  res?: Resultado
}

const campo = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3'
type Tipo = 'texto' | 'area' | 'num' | 'fecha'
const GRUPOS: { titulo: string; campos: [string, string, Tipo?][] }[] = [
  { titulo: 'El acta', campos: [['numeroActa', 'Número del acta'], ['formato', 'Formato'], ['fechaSuscripcion', 'Fecha de suscripción del contrato', 'fecha'], ['fechaInicio', 'Fecha de inicio', 'fecha'], ['fechaFin', 'Fecha de finalización', 'fecha']] },
  { titulo: 'El contrato', campos: [['numeroContrato', 'Número del contrato'], ['numeroContratoSecop', 'Número en SECOP II'], ['numeroProceso', 'Número del proceso'], ['modalidad', 'Modalidad'], ['tipoContratacion', 'Tipo de contratación'], ['justificacion', 'Justificación'], ['objeto', 'Objeto del contrato', 'area']] },
  { titulo: 'Persona contratista', campos: [['contratista', 'Nombre'], ['identificacionContratista', 'Cédula (solo números)', 'num'], ['representanteLegal', 'Representante legal'], ['interventor', 'Interventor']] },
  { titulo: 'Plazo y valor', campos: [['plazoMeses', 'Plazo en meses', 'num'], ['plazoDias', 'Plazo en días', 'num'], ['valorContrato', 'Valor del contrato (pesos)', 'num'], ['anticipo', 'Anticipo (pesos)', 'num'], ['totalCronograma', 'Total que dice el acta (pesos)', 'num'], ['formaPago', 'Forma de pago', 'area']] },
  { titulo: 'CDP, RP y rubro', campos: [['cdp.numero', 'Número del CDP', 'num'], ['cdp.fecha', 'Fecha del CDP', 'fecha'], ['cdp.valor', 'Valor del CDP (pesos)', 'num'], ['rp.numero', 'Número del RP', 'num'], ['rp.fecha', 'Fecha del RP', 'fecha'], ['rp.valor', 'Valor del RP (pesos)', 'num'], ['rubro', 'Rubro'], ['concepto', 'Concepto']] },
  { titulo: 'Firma', campos: [['supervisorFirma', 'Supervisor que firma']] },
]
const ESCALARES = ['numeroActa', 'formato', 'modalidad', 'tipoContratacion', 'justificacion', 'numeroProceso', 'numeroContrato', 'numeroContratoSecop', 'fechaSuscripcion', 'objeto', 'contratista', 'identificacionContratista', 'representanteLegal', 'valorContrato', 'anticipo', 'formaPago', 'plazoMeses', 'plazoDias', 'interventor', 'rubro', 'concepto', 'fechaInicio', 'fechaFin', 'supervisorFirma', 'numeroFirmaContratista', 'numeroFirmaSupervisor', 'totalCronograma']
const NUMERICOS = new Set(['valorContrato', 'anticipo', 'plazoMeses', 'plazoDias', 'totalCronograma', 'cdp.valor', 'rp.valor'])
const SUB = ['numero', 'valor', 'fecha']
/** NOVEDAD:contratos-ficha-unica — lo que el acta comparte con el contrato: no se edita aquí (vive una vez, en el contrato); se muestra una línea de comparación. */
const COMUNES_ACTA = new Set(['numeroContrato', 'numeroProceso', 'modalidad', 'tipoContratacion', 'justificacion', 'objeto', 'contratista', 'identificacionContratista', 'plazoMeses', 'plazoDias', 'valorContrato', 'formaPago', 'cdp.numero', 'cdp.fecha', 'rubro', 'concepto'])

interface Col { k: string; rotulo: string; tipo?: Tipo }
const LISTAS: Record<LISTA, { titulo: string; uno: string; max: number; cols: Col[]; numericos: string[]; nota?: string }> = {
  cronograma: { titulo: 'Cronograma de pagos', uno: 'pago', max: MAX_CRONOGRAMA, numericos: ['item', 'valor'], cols: [{ k: 'item', rotulo: 'Pago n.º', tipo: 'num' }, { k: 'fecha', rotulo: 'Fecha del pago', tipo: 'fecha' }, { k: 'desde', rotulo: 'Periodo desde', tipo: 'fecha' }, { k: 'hasta', rotulo: 'Periodo hasta', tipo: 'fecha' }, { k: 'valor', rotulo: 'Valor (pesos)', tipo: 'num' }, { k: 'descripcion', rotulo: 'Descripción', tipo: 'area' }] },
  supervisores: { titulo: 'Supervisores', uno: 'supervisor', max: MAX_SUPERVISORES, numericos: [], cols: [{ k: 'nombre', rotulo: 'Nombre' }, { k: 'identificacion', rotulo: 'Cédula', tipo: 'num' }, { k: 'fechaDesignacion', rotulo: 'Fecha de designación', tipo: 'fecha' }] },
  garantias: { titulo: 'Garantías', uno: 'garantía', max: MAX_GARANTIAS, numericos: ['valorAsegurado'], nota: 'El valor asegurado va en centavos, como viene en el acta.', cols: [{ k: 'aseguradora', rotulo: 'Aseguradora' }, { k: 'numeroPoliza', rotulo: 'Número de póliza' }, { k: 'amparo', rotulo: 'Amparo' }, { k: 'valorAsegurado', rotulo: 'Valor asegurado (centavos)', tipo: 'num' }, { k: 'vigenciaDesde', rotulo: 'Vigente desde', tipo: 'fecha' }, { k: 'vigenciaHasta', rotulo: 'Vigente hasta', tipo: 'fecha' }, { k: 'numeroDocumentoSoporte', rotulo: 'Documento soporte' }, { k: 'aprobacion', rotulo: 'Resolución de aprobación' }, { k: 'fechaAprobacion', rotulo: 'Fecha de aprobación', tipo: 'fecha' }] },
  impuestos: { titulo: 'Impuestos', uno: 'impuesto', max: MAX_IMPUESTOS, numericos: ['valorBase', 'valor'], cols: [{ k: 'nombre', rotulo: 'Impuesto' }, { k: 'valorBase', rotulo: 'Base (pesos)', tipo: 'num' }, { k: 'tarifa', rotulo: 'Tarifa (%)' }, { k: 'valor', rotulo: 'Valor (pesos)', tipo: 'num' }, { k: 'numeroLiquidacion', rotulo: 'Número de liquidación' }, { k: 'fechaPago', rotulo: 'Fecha de pago', tipo: 'fecha' }] },
}
const ORDEN: LISTA[] = ['supervisores', 'cronograma', 'garantias', 'impuestos']
const CONOCIDOS = new Set([...ESCALARES, 'cdp', 'rp', ...ORDEN])

const COLOR: Record<string, string> = { error: 'text-red-800', revisar: 'text-amber-800', info: 'text-slate-600' }
const ROTULO: Record<string, string> = { error: 'Error', revisar: 'Revisar', info: 'Aviso' }
const BOTON_QUITAR = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium text-red-800 underline disabled:opacity-50'
const BOTON_SEC = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50'

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const filaTxt = (o: unknown): Fila => Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).map(([k, v]) => [k, txt(v)]))

/** El acta leída → lo editable (todo texto). */
function editableDeActa(c: CamposActa, relleno?: Record<string, string | number>): Ed {
  const s: Record<string, string> = {}
  for (const k of ESCALARES) s[k] = txt((c as unknown as Record<string, unknown>)[k])
  for (const [g, o] of [['cdp', c.cdp], ['rp', c.rp]] as const) for (const k of SUB) s[`${g}.${k}`] = txt((o as unknown as Record<string, unknown> | null)?.[k])
  // NOVEDAD:contratos-ficha-unica: lo que el acta no trae se toma del contrato (así la revisión no pide escribirlo otra vez)
  for (const [k, v] of Object.entries(relleno ?? {})) if ((s[k] ?? '') === '' || (/^plazo/.test(k) && s[k] === '0')) s[k] = txt(v)
  return { s, l: { supervisores: (c.supervisores ?? []).map(filaTxt), impuestos: (c.impuestos ?? []).map(filaTxt), garantias: (c.garantias ?? []).map(filaTxt), cronograma: (c.cronograma ?? []).map(filaTxt) } }
}

const aNum = (t: string): number | null | string => {
  const v = t.trim()
  return v === '' ? null : /^\d{1,15}$/.test(v) ? Number(v) : v
}

/** Lo editado → la fila que valida y guarda el servidor (números como números; contratoId solo si el número sigue siendo el del contrato leído). */
function aFilaActa(ed: Ed, contrato: ContratoRef | null): Record<string, unknown> {
  const f: Record<string, unknown> = {}
  for (const k of ESCALARES) f[k] = NUMERICOS.has(k) ? aNum(ed.s[k] ?? '') : ed.s[k] ?? ''
  for (const g of ['cdp', 'rp']) f[g] = { numero: ed.s[`${g}.numero`] ?? '', valor: aNum(ed.s[`${g}.valor`] ?? ''), fecha: ed.s[`${g}.fecha`] ?? '' }
  for (const n of ORDEN) {
    f[n] = ed.l[n].map((x) => {
      const o: Record<string, unknown> = { ...x }
      for (const k of LISTAS[n].numericos) o[k] = aNum(x[k] ?? '')
      if (n === 'impuestos') {
        const t = (x.tarifa ?? '').trim().replace(',', '.')
        o.tarifa = t === '' ? null : Number.isFinite(Number(t)) ? Number(t) : t
        o.fechaPago = (x.fechaPago ?? '') === '' ? null : x.fechaPago
      }
      return o
    })
  }
  const n = (ed.s.numeroContrato ?? '').replace(/\D+/g, '')
  if (contrato && n === contrato.numeroContrato) f.contratoId = contrato.id
  return f
}

const erroresDeActa = (ed: Ed, contrato: ContratoRef | null) => validarActa(aFilaActa(ed, contrato)).errores

const cabeza = (campoDe: string) => campoDe.split('.')[0]

/** Los avisos de un acta: errores de la revisión (siempre) y lo que dijo el servidor mientras la persona no haya tocado ese dato. */
function avisosDe(it: Item): Advertencia[] {
  const propios: Advertencia[] = erroresDeActa(it.ed, it.contrato).map((e) => ({ campo: e.campo, nivel: 'error', mensaje: e.mensaje }))
  const delServidor = it.adv.filter((a) => !it.tocados.includes(a.campo) && !it.tocados.includes(cabeza(a.campo)))
  return [...propios, ...delServidor.filter((a) => !propios.some((p) => p.campo === a.campo && p.mensaje === a.mensaje))]
}

function Aviso({ a }: { a: Advertencia }) {
  return <p className={`text-sm ${COLOR[a.nivel] ?? ''}`}><strong className="font-semibold">{ROTULO[a.nivel] ?? 'Aviso'}:</strong> {a.mensaje}</p>
}

function Dato({ id, rotulo, tipo, valor, avisos, onChange }: { id: string; rotulo: string; tipo?: Tipo; valor: string; avisos: Advertencia[]; onChange: (v: string) => void }) {
  const comun = { id, value: valor, 'aria-invalid': avisos.some((a) => a.nivel === 'error') || undefined, 'aria-describedby': avisos.length ? `${id}-av` : undefined }
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{rotulo}</label>
      {tipo === 'area' ? (
        <textarea {...comun} rows={3} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-3" />
      ) : (
        <input {...comun} type={tipo === 'fecha' ? 'date' : 'text'} inputMode={tipo === 'num' ? 'numeric' : undefined} onChange={(e) => onChange(tipo === 'num' ? e.target.value.replace(/\D+/g, '') : e.target.value)} className={campo} />
      )}
      {avisos.length ? <div id={`${id}-av`} className="mt-1 space-y-0.5">{avisos.map((a, i) => <Aviso key={i} a={a} />)}</div> : null}
    </div>
  )
}

/** NOVEDAD:contratos-ficha-unica — una línea compacta por cada dato que el acta comparte con el contrato (el del acta es el vigente). */
function LineasComunes({ lista, avisos, elegir }: { lista: Comun[]; avisos: Advertencia[]; elegir?: boolean }) {
  const ver = (c: Comun, v: string) => (c.monto && /^\d+$/.test(v) ? pesos(Number(v)) : v)
  const bien = lista.filter((c) => c.estado === 'coincide')
  const otros = lista.filter((c) => c.estado !== 'coincide')
  return (
    <section aria-label="Datos que el acta comparte con el contrato" className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
      <h4 className="font-bold text-slate-700">Datos que también trae el contrato</h4>
      {bien.length ? <p className="break-words text-emerald-900">Coincide con el contrato ✓ ({bien.map((c) => c.etiqueta.toLowerCase()).join(', ')}).</p> : null}
      {otros.map((c) => (
        <p key={c.campo} className="break-words text-amber-900">
          <strong>{c.etiqueta}:</strong> {c.estado === 'difiere' ? <>Difiere: el contrato dice «{ver(c, c.contrato)}», el acta dice «{ver(c, c.acta)}». Vale el del acta{elegir ? ' (podrás elegir en la ficha)' : ''}.</> : <>El acta no trae este dato: vale el del contrato («{ver(c, c.contrato)}»).</>}
        </p>
      ))}
      {avisos.map((a, i) => <Aviso key={i} a={a} />)}
    </section>
  )
}

function Tarjeta({ it, bloqueada, cambiarS, cambiarL, quitarEn, ponerEn, incluir, quitarEste }: {
  it: Item; bloqueada: boolean
  cambiarS: (k: string, v: string) => void
  cambiarL: (n: LISTA, i: number, k: string, v: string) => void
  quitarEn: (n: LISTA, i: number) => void
  ponerEn: (n: LISTA) => void
  incluir: (v: boolean) => void
  quitarEste: () => void
}) {
  const avisos = avisosDe(it)
  const nErr = avisos.filter((a) => a.nivel === 'error').length
  const nRev = avisos.filter((a) => a.nivel === 'revisar').length
  const sueltos = avisos.filter((a) => !CONOCIDOS.has(cabeza(a.campo)))
  const numeroEditado = (it.ed.s.numeroContrato ?? '').replace(/\D+/g, '')
  const titulo = `Acta ${it.ed.s.numeroActa || 'sin número'} · contrato ${it.ed.s.numeroContrato || 'sin número'}`
  const de = (campoDe: string) => avisos.filter((a) => a.campo === campoDe)
  const unica = Boolean(it.comunes) // NOVEDAD:contratos-ficha-unica
  const deComunes = unica ? avisos.filter((a) => COMUNES_ACTA.has(a.campo)) : []
  return (
    <div>
      <details open={nErr > 0 || nRev > 0} className="rounded-2xl bg-white ring-1 ring-black/5">
        <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center gap-2 p-4 font-semibold">
          <span className="break-words">{titulo}</span>
          {it.res?.estado === 'creado' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900">Cargada</span> : null}
          {it.res?.estado === 'ya-existia' ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs">Ya existía</span> : null}
          {it.res?.estado === 'error' ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900">No se guardó</span> : null}
          {!it.res && nErr > 0 ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900">{nErr} por corregir</span> : null}
          {!it.res && nErr === 0 && nRev > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{nRev} por revisar</span> : null}
        </summary>
        <div className="space-y-4 border-t border-slate-100 p-4">
          {it.res ? (
            <div role="status" className={`rounded-lg p-3 text-sm ${it.res.estado === 'error' ? 'bg-red-50 text-red-900' : 'bg-emerald-50 text-emerald-900'}`}>
              {it.res.estado === 'error' ? it.res.motivo : it.res.mensaje}
              {it.res.estado === 'creado' && it.res.cuentaCompleta ? ' La cuenta quedó completa: lista para activar.' : ''}
              {it.res.contratoId ? <> <a href={`#/contratos/${it.res.contratoId}`} className="font-semibold underline">Ver la ficha</a></> : null}
            </div>
          ) : null}
          {/* el contrato al que pertenece el acta: número y contratista, o el aviso de que hay que cargarlo primero */}
          <div className={`rounded-lg p-3 text-sm ${it.contrato ? 'bg-sky-50 text-sky-900' : 'bg-red-50 text-red-900'}`}>
            {it.contrato ? <>Contrato <strong>{it.contrato.numeroContrato}</strong> · {it.contrato.nombreContratista || 'sin nombre'}{it.contrato.componente ? ` · ${it.contrato.componente}` : ''}</> : <>Carga primero el contrato {numeroEditado || it.ed.s.numeroContrato || ''}.</>}
            {it.contrato && numeroEditado !== it.contrato.numeroContrato ? <p className="mt-1">Cambiaste el número del contrato: al guardar se buscará el contrato {numeroEditado || 'indicado'}.</p> : null}
          </div>
          {!bloqueada ? (
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="size-6 shrink-0" checked={it.incluir} onChange={(e) => incluir(e.target.checked)} />
              Incluir esta acta al guardar
            </label>
          ) : null}
          {sueltos.map((a, i) => <Aviso key={i} a={a} />)}
          {it.comunes?.length ? <LineasComunes lista={it.comunes} avisos={deComunes} elegir={it.elegir} /> : null}
          {GRUPOS.map((g) => ({ ...g, campos: unica ? g.campos.filter(([k]) => !COMUNES_ACTA.has(k)) : g.campos })).filter((g) => g.campos.length).map((g) => (
            <fieldset key={g.titulo} disabled={bloqueada} className="space-y-3">
              <legend className="mb-1 text-sm font-bold text-slate-700">{g.titulo}</legend>
              {g.titulo === 'CDP, RP y rubro' ? [...de('cdp'), ...de('rp')].map((a, i) => <Aviso key={`s${i}`} a={a} />) : null}
              {g.campos.map(([k, rotulo, tipo]) => <Dato key={k} id={`a${it.id}-${k}`} rotulo={rotulo} tipo={tipo} valor={it.ed.s[k] ?? ''} avisos={de(k)} onChange={(v) => cambiarS(k, v)} />)}
            </fieldset>
          ))}
          {ORDEN.map((n) => {
            const L = LISTAS[n]
            const filas = it.ed.l[n]
            return (
              <fieldset key={n} disabled={bloqueada} className="space-y-3">
                <legend className="mb-1 text-sm font-bold text-slate-700">{L.titulo} ({filas.length})</legend>
                {L.nota ? <p className="text-sm text-slate-600">{L.nota}</p> : null}
                {de(n).map((a, i) => <Aviso key={i} a={a} />)}
                {filas.map((x, i) => (
                  <div key={i} className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <p className="text-sm font-semibold">{L.uno.charAt(0).toUpperCase() + L.uno.slice(1)} {i + 1}</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {L.cols.map((c) => <Dato key={c.k} id={`a${it.id}-${n}-${i}-${c.k}`} rotulo={c.rotulo} tipo={c.tipo} valor={x[c.k] ?? ''} avisos={de(`${n}.${i}.${c.k}`)} onChange={(v) => cambiarL(n, i, c.k, v)} />)}
                    </div>
                    {!bloqueada ? <button type="button" onClick={() => quitarEn(n, i)} className={BOTON_QUITAR}>Quitar este {L.uno}</button> : null}
                  </div>
                ))}
                {!filas.length ? <p className="text-sm text-slate-600">No hay {L.titulo.toLowerCase()} en esta acta.</p> : null}
                {!bloqueada && filas.length < L.max ? <button type="button" onClick={() => ponerEn(n)} className={BOTON_SEC}>Agregar {L.uno}</button> : null}
              </fieldset>
            )
          })}
        </div>
      </details>
      {puedeQuitar(it) && !bloqueada ? <button type="button" onClick={quitarEste} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
    </div>
  )
}

const VACIA: Record<LISTA, () => Fila> = {
  cronograma: () => ({ item: '', fecha: '', descripcion: '', desde: '', hasta: '', valor: '' }),
  supervisores: () => ({ identificacion: '', nombre: '', fechaDesignacion: '' }),
  garantias: () => ({ aseguradora: '', numeroPoliza: '', amparo: '', valorAsegurado: '', vigenciaDesde: '', vigenciaHasta: '', numeroDocumentoSoporte: '', aprobacion: '', fechaAprobacion: '' }),
  impuestos: () => ({ nombre: '', valorBase: '', tarifa: '', valor: '', numeroLiquidacion: '', fechaPago: '' }),
}

export default function Actas() {
  const [items, setItems] = useState<Item[]>([])
  const [avisos, setAvisos] = useState<string[]>([])
  const [limite, setLimite] = useState('')
  const [fase, setFase] = useState<'libre' | 'leyendo' | 'guardando'>('libre')
  const [progreso, setProgreso] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState('')
  const contador = useRef(0)
  const total = useRef(0)
  const carpeta = useRef<HTMLInputElement>(null)
  const zip = useRef<HTMLInputElement>(null)
  const pdfs = useRef<HTMLInputElement>(null)
  const botonCarpeta = useRef<HTMLButtonElement>(null)
  const botonGuardar = useRef<HTMLButtonElement>(null)
  const cancelar = useCallback(() => setConfirmar(false), [])
  const ocupado = fase !== 'libre'
  const guardarPdfOn = useNovedad('pdf-guardado-cargas') // NOVEDAD:pdf-guardado-cargas

  const poner = (id: number, cambio: Partial<Item> | ((it: Item) => Partial<Item>)) =>
    setItems((l) => l.map((x) => (x.id === id ? { ...x, ...(typeof cambio === 'function' ? cambio(x) : cambio) } : x)))
  // al corregir una acta que el servidor rechazó se limpia su resultado: vuelve a ser guardable (las cargadas o ya existentes no cambian)
  const editar = (x: Item) => (x.res?.estado === 'error' ? { res: undefined, incluir: true } : {})
  const tocar = (x: Item, k: string) => (x.tocados.includes(cabeza(k)) ? x.tocados : [...x.tocados, cabeza(k), k])

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!archivos.length || ocupado) return
    setLimite('')
    const { entradas, avisos: av } = await entradasDe(archivos)
    setAvisos(av)
    if (!entradas.length) {
      setAvisos([...av, 'No se encontró ningún PDF en lo que elegiste.'])
      return
    }
    // máximo por tanda: si se pasa, no se agrega ninguno y lo ya elegido queda como estaba
    const r = revisarTanda(items.length, entradas.length)
    if (!r.ok) {
      const eleg = items.length ? `Ya tienes ${items.length} y elegiste ${entradas.length} más (${r.total} en total)` : `Elegiste ${entradas.length} PDF`
      setLimite(`${eleg}, y el máximo por tanda es ${r.max}. No se agregó ninguno. Carga las actas en tandas: primero hasta ${r.max}, y cuando termines elige el resto.`)
      return
    }
    const vacio: Ed = { s: {}, l: { supervisores: [], impuestos: [], garantias: [], cronograma: [] } }
    const nuevos: Item[] = entradas.map((x) => ({ id: ++contador.current, nombre: x.nombre, tamano: x.tamano, leer: x.leer, estado: 'espera', mensaje: '', ed: vacio, adv: [], contrato: null, yaCargada: false, incluir: true, tocados: [] }))
    setItems((l) => [...l, ...nuevos])
    void leerTodos(nuevos, items.length)
  }

  // «Empezar otra tanda»: deja la carga como al entrar (sin PDF, avisos ni aviso de límite)
  function otraTanda() {
    const e = reiniciar()
    setItems(e.items)
    setAvisos(e.avisos)
    setLimite(e.limite)
    setErrorGuardar(e.errorGuardar)
    setProgreso(e.progreso)
    setConfirmar(false)
    botonCarpeta.current?.focus()
  }

  async function leerTodos(nuevos: Item[], antes: number) {
    setFase('leyendo')
    total.current = antes + nuevos.length
    for (const [i, n] of nuevos.entries()) {
      setProgreso(`Leyendo el acta ${antes + i + 1} de ${total.current}…`)
      poner(n.id, { estado: 'leyendo' })
      try {
        const bytes = await n.leer()
        if (bytes.length > MAX_PDF_BYTES) throw new Error('El PDF es demasiado grande (máximo 30 MB).')
        const texto = await textoDePdf(bytes)
        const leg = legibilidadActa(texto)
        if (leg) {
          poner(n.id, { estado: 'rechazado', mensaje: leg === 'ilegible' ? MENSAJE_ILEGIBLE : MENSAJE_FRAGMENTADO })
          continue
        }
        const a = await api<Analisis>('/contratos/actas/analizar', { method: 'POST', body: { texto } })
        if (!a.ok) {
          poner(n.id, { estado: 'rechazado', mensaje: a.motivo || (a.ilegible ? MENSAJE_ILEGIBLE : a.fragmentado ? MENSAJE_FRAGMENTADO : MENSAJE_NO_ES_ACTA) })
          continue
        }
        const adv = [...a.advertencias]
        if (a.yaCargada) adv.unshift({ campo: 'numeroActa', nivel: 'info', mensaje: 'Esta acta ya está cargada: si la incluyes, no se cambia nada.' })
        poner(n.id, { estado: 'listo', ed: editableDeActa(a.campos, a.relleno), adv, comunes: a.comunes, elegir: a.elegir, contrato: a.contrato, yaCargada: a.yaCargada, incluir: !a.yaCargada })
      } catch (err) {
        poner(n.id, { estado: 'rechazado', mensaje: err instanceof ApiError || err instanceof Error ? err.message : 'No se pudo leer este PDF.' })
        if (err instanceof ApiError && (err.status === 403 || err.status === 429)) break
      }
    }
    setProgreso('')
    setFase('libre')
  }

  const listos = items.filter((x) => x.estado === 'listo')
  const porGuardar = listos.filter((x) => x.incluir && !x.res)
  const conErrores = porGuardar.filter((x) => avisosDe(x).some((a) => a.nivel === 'error'))

  async function guardar() {
    setConfirmar(false)
    setErrorGuardar('')
    setFase('guardando')
    const tandas = particionar(porGuardar, MAX_FILAS_ACTAS)
    let hechos = 0
    for (const t of tandas) {
      setProgreso(`Guardando ${hechos + 1}–${hechos + t.length} de ${porGuardar.length}…`)
      try {
        const r = await api<{ resultados: Resultado[] }>('/contratos/actas/guardar', { method: 'POST', body: { filas: t.map((x) => aFilaActa(x.ed, x.contrato)) } })
        for (const res of r.resultados) {
          const it = t[res.indice]
          if (it) poner(it.id, { res, incluir: res.estado === 'error' })
          // NOVEDAD:pdf-guardado-cargas: el PDF viaja SOLO si se desmarcó «No guardar»; el acta ya quedó guardada pase lo que pase (también si «ya existía»: el PDF distinto es su versión nueva y el idéntico no se repite)
          if (it && guardarPdfOn && it.noGuardar === false && (res.estado === 'creado' || res.estado === 'ya-existia') && res.contratoId) poner(it.id, { pdf: await guardarPdfDe({ tipoCarga: 'acta-inicio', contratoId: res.contratoId, nombre: it.nombre, leer: it.leer }) })
        }
      } catch (err) {
        const m = err instanceof Error ? err.message : 'No se pudo guardar.'
        setErrorGuardar(`${m} Lo que ya se guardó quedó guardado; revisa cada acta y vuelve a intentarlo.`)
        break
      }
      hechos += t.length
    }
    setProgreso('')
    setFase('libre')
  }

  const creados = items.filter((x) => x.res?.estado === 'creado').length
  const yaExistian = items.filter((x) => x.res?.estado === 'ya-existia').length
  const fallidos = items.filter((x) => x.res?.estado === 'error').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center text-sky-800 underline">← Contratos</a>
        <h2 className="text-xl font-bold sm:text-2xl">Cargar actas de inicio</h2>
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
        <p className="text-sm text-slate-700">Elige el acta de inicio de cada contrato en PDF: una carpeta, un ZIP o los PDF sueltos. El contrato ya tiene que estar cargado. Máximo {MAX_PDF_TANDA} actas por tanda. {guardarPdfOn ? 'Solo se envía el PDF si desmarcas «No guardar»; si lo dejas marcado, solo se lee su texto.' : 'El PDF no se guarda ni sale de tu equipo: solo se lee su texto.'}</p>
        {/* NOVEDAD:contratos-actas-inicio: la guía señala solo el botón «Carpeta» (el primero), no el bloque, para que el cuadro no tape los demás en pantallas pequeñas */}
        <div className="grid gap-2 sm:grid-cols-3">
          <button ref={botonCarpeta} data-guia="actas-origen" type="button" disabled={ocupado} onClick={() => carpeta.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50"><FolderOpen aria-hidden className="size-5" />Carpeta</button>
          <button type="button" disabled={ocupado} onClick={() => zip.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileArchive aria-hidden className="size-5" />Archivo ZIP</button>
          <button type="button" disabled={ocupado} onClick={() => pdfs.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileText aria-hidden className="size-5" />PDF sueltos</button>
        </div>
        <input ref={carpeta} type="file" className="hidden" multiple onChange={elegir} aria-label="Elegir una carpeta con las actas en PDF" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <input ref={zip} type="file" className="hidden" accept=".zip,application/zip" multiple onChange={elegir} aria-label="Elegir un archivo ZIP con las actas" />
        <input ref={pdfs} type="file" className="hidden" accept=".pdf,application/pdf" multiple onChange={elegir} aria-label="Elegir actas en PDF sueltas" />
        {items.length ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">En esta tanda: {items.length} de {MAX_PDF_TANDA}.</p>
            {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold">Empezar otra tanda</button> : null}
          </div>
        ) : null}
        {limite ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{limite}</p> : null}
        {avisos.map((a, i) => <p key={i} role="status" className="text-sm text-amber-800">{a}</p>)}
      </section>

      <p role="status" aria-live="polite" className={progreso ? 'rounded-xl bg-sky-50 p-3 text-sm text-sky-900' : 'sr-only'}>{progreso}</p>

      {/* NOVEDAD:contratos-actas-inicio: el encabezado siempre está en pantalla (la guía lo señala, no toda la sección); sin actas elegidas es solo un recordatorio y se marca como vacío */}
      <section className="space-y-3 pb-2" aria-busy={ocupado}>
        <h3 data-guia="actas-vista-previa" data-vacio={items.length ? undefined : ''} className="text-lg font-bold">Vista previa</h3>
        {!items.length ? <p className="rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-black/5">Aquí aparece cada acta leída, con sus datos separados para corregirlos. Elige arriba las actas para verlas.</p> : <p className="text-sm text-slate-600">Revisa y corrige lo que haga falta. Lo marcado como «Error» hay que corregirlo para poder guardar.</p>}
        {items.map((it) =>
          it.estado === 'listo' ? (
            <Fragment key={it.id}>
            <Tarjeta it={it} bloqueada={ocupado || it.res?.estado === 'creado' || it.res?.estado === 'ya-existia'}
              cambiarS={(k, v) => poner(it.id, (x) => ({ ed: { ...x.ed, s: { ...x.ed.s, [k]: v } }, tocados: tocar(x, k), ...editar(x) }))}
              cambiarL={(n, i, k, v) => poner(it.id, (x) => ({ ed: { ...x.ed, l: { ...x.ed.l, [n]: x.ed.l[n].map((f, j) => (j === i ? { ...f, [k]: v } : f)) } }, tocados: tocar(x, n), ...editar(x) }))}
              quitarEn={(n, i) => poner(it.id, (x) => ({ ed: { ...x.ed, l: { ...x.ed.l, [n]: x.ed.l[n].filter((_, j) => j !== i) } }, tocados: tocar(x, n), ...editar(x) }))}
              ponerEn={(n) => poner(it.id, (x) => ({ ed: { ...x.ed, l: { ...x.ed.l, [n]: [...x.ed.l[n], VACIA[n]()] } }, tocados: tocar(x, n), ...editar(x) }))}
              incluir={(v) => poner(it.id, { incluir: v })} quitarEste={() => setItems((l) => quitar(l, it.id))} />
            {!it.res && it.incluir ? <GuardarPdf tamano={it.tamano} noGuardar={it.noGuardar !== false} cambiar={(v) => poner(it.id, { noGuardar: v })} bloqueada={ocupado} /> : null}
            {it.pdf ? <p role="status" className={`rounded-lg p-3 text-sm ${it.pdf.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>{it.pdf.ok ? it.pdf.mensaje : `El PDF no se guardó (${it.pdf.mensaje}) pero lo demás quedó guardado.`}</p> : null}
            </Fragment>
            ) : (
            <div key={it.id} className={`rounded-2xl p-4 text-sm ring-1 ${it.estado === 'rechazado' ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-white text-slate-700 ring-black/5'}`}>
              <p className="break-words font-semibold">{it.nombre}</p>
              <p>{it.estado === 'rechazado' ? it.mensaje : it.estado === 'leyendo' ? 'Leyendo…' : 'En espera.'}</p>
              {puedeQuitar(it) && !ocupado ? <button type="button" onClick={() => setItems((l) => quitar(l, it.id))} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
            </div>
          ),
        )}
        {errorGuardar ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{errorGuardar}</p> : null}
        {creados + yaExistian + fallidos > 0 ? (
          <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            {creados} cargada{creados === 1 ? '' : 's'} · {yaExistian} ya existía{yaExistian === 1 ? '' : 'n'} · {fallidos} con error.{' '}
            {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] font-semibold underline">Empezar otra tanda</button> : null}{' '}
            <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center font-semibold underline">Ver los contratos</a>
          </p>
        ) : null}
        {items.length ? (
          <div data-guia="actas-guardar" className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 space-y-1 rounded-2xl bg-white p-3 shadow ring-1 ring-black/10 md:bottom-2">
            {conErrores.length ? <p className="text-sm text-red-800">Corrige los errores de {conErrores.length} acta{conErrores.length === 1 ? '' : 's'} para poder guardar.</p> : null}
            <button ref={botonGuardar} type="button" disabled={ocupado || !porGuardar.length || conErrores.length > 0} onClick={() => setConfirmar(true)} className="min-h-[44px] w-full rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50">
              Guardar {porGuardar.length} acta{porGuardar.length === 1 ? '' : 's'}
            </button>
          </div>
        ) : null}
      </section>
      {confirmar ? <ConfirmarGuardar n={porGuardar.length} singular="acta" plural="actas" texto="Se guardarán las fechas de inicio y fin, el cronograma de pagos, el supervisor y las garantías de cada contrato, y la cuenta de la persona pasará a «completa: lista para activar» (sigue sin ingreso y sin correo). Los datos que corregiste son los que se guardan." alSeguir={guardar} alCancelar={cancelar} devolverFoco={botonGuardar} /> : null}
    </div>
  )
}
