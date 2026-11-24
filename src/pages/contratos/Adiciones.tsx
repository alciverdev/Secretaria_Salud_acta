import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { FolderOpen, FileArchive, FileText } from 'lucide-react'
import { MAX_PDF_BYTES, MAX_PDF_TANDA, MAX_FILAS_ADICIONES, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO, MENSAJE_NO_ES_ADICION, acompanaRp2, avisoRp2Valor, avisosServidorVigentes, calcularAdicion, MENSAJE_DOS_ADICIONES, legibilidadAdicion, pagoMezclaDosAdiciones, resolverCdpAdicion, particionar, puedeQuitar, quitar, reiniciar, revisarTanda, validarAdicion, type Advertencia, type CamposAdicion, type CalculoAdicion, type RepartoRp, type ResolucionCdp, type ResultadoAdicion, type SaldoCdp } from '../../../shared/contratos/index.js'
import { api, ApiError } from '../../lib/api.ts'
import { entradasDe, textoDePdf, type Entrada } from '../../lib/contratos/extraer.ts'
import GuardarPdf from '../../components/GuardarPdf.tsx' // NOVEDAD:pdf-guardado-cargas
import { guardarPdfDe } from '../../lib/contratos/guardarPdf.ts' // NOVEDAD:pdf-guardado-cargas
import { useNovedad } from '../../lib/novedad.ts' // NOVEDAD:pdf-guardado-cargas
import { ConfirmarGuardar } from './Cargar.tsx'
import { pesos } from '../../lib/contratos/formato.ts'

// NOVEDAD:contratos-adiciones — cargar las adiciones y prórrogas de contratos YA cargados y con acta: elegir (carpeta, ZIP o PDF) → leer de a uno → vista previa → guardar de a 5.
// Se edita solo lo propio de la adición (número, plazo, valor, RP 2, CDP, fecha de suscripción); el nuevo fin y los pagos nuevos se RECALCULAN al editar, no se editan a mano.
// Nada de lo leído se escribe en la consola ni se guarda en el navegador; el PDF nunca sale del equipo (solo su texto).
interface ContratoRef { id: number; numeroContrato: string; componenteId: number | null; componente: string | null; nombreContratista: string; tieneActa: boolean; finActual: string | null; adiciones: number }
interface Comun { campo: string; etiqueta: string; estado: 'coincide' | 'difiere' | 'sin-dato'; contrato: string; adicion: string; monto?: boolean }
// NOVEDAD:contratos-adiciones-pago-unico: con ella el servidor manda `pagoUnico` y el último pago del cronograma (ya unido) para unir el mes donde cambia el RP; NOVEDAD:contratos-adiciones-rp2-valor: `rp2ValorAuto`
interface Calculo extends CalculoAdicion { finAnterior: string; mensualidad: number | null; rp1: string; pagoUnico?: boolean; saldos?: boolean; ultimoPago?: { item: number; desde: string; hasta: string; fecha?: string; descripcion?: string; valor: number; partes?: number } | null }
type Analisis = ResultadoAdicion & { contrato: ContratoRef | null; yaCargada: boolean; comunes?: Comun[]; calculo: Calculo | null; rp2ValorAuto?: boolean; rp2NumeroDespues?: boolean; rp2ValorNovedad?: boolean; saldos?: { cdps: SaldoCdp[]; cdpVigente?: string }; saldosNovedad?: boolean; valorContrato?: ValorPrevio | null } // NOVEDAD:contratos-cronograma-saldos: los saldos de los CDP del contrato («según los RP cargados») y si la novedad está aprobada
// NOVEDAD:contratos-cronograma-saldos — el valor del contrato antes de esta adición (inicial + adiciones anteriores); el «después» se calcula con el valor que se esté escribiendo
interface ValorPrevio { inicial: number; adicionesPrevias: number; antes: number }
interface Pregunta { contratoId: number; numeroContrato: string; nuevoFin: string }
interface Resultado { indice: number; numeroContrato: string; estado: 'creado' | 'ya-existia' | 'error'; motivo?: string; errores?: { campo: string; mensaje: string }[]; contratoId?: number; nuevoFin?: string; reactivada?: boolean; aviso?: string; preguntarActivar?: Pregunta; mensaje?: string }
type Ed = Record<string, string>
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
  comunes?: Comun[]
  calculo: Calculo | null
  yaCargada: boolean
  rp2Auto?: boolean // NOVEDAD:contratos-adiciones-rp2-valor: el valor del RP 2 se llenó solo (no lo trajo el anexo)
  rp2On?: boolean // NOVEDAD:contratos-adiciones-rp2-valor: la novedad está aprobada
  numDespues?: boolean // NOVEDAD:adiciones-rp2-numero-despues: el número del RP 2 se puede escribir después
  saldosCdp?: SaldoCdp[] // NOVEDAD:contratos-cronograma-saldos: los CDP del contrato con lo comprometido y lo disponible (solo para quien ve montos)
  saldosOn?: boolean // NOVEDAD:contratos-cronograma-saldos: la novedad está aprobada
  cdpVigente?: string // NOVEDAD:contratos-cronograma-saldos: el CDP del RP más reciente: el «CDP existente» al dividir los gastos
  valorPrevio?: ValorPrevio | null // NOVEDAD:contratos-cronograma-saldos: valor del contrato antes de esta adición (solo para quien ve montos)
  incluir: boolean
  noGuardar?: boolean // NOVEDAD:pdf-guardado-cargas: «No guardar» viene marcado (undefined = marcado)
  pdf?: { ok: boolean; mensaje: string } // NOVEDAD:pdf-guardado-cargas: cómo salió el guardado del PDF
  tocados: string[]
  res?: Resultado
  pregunta?: 'abierta' | 'activando' | 'activada' | 'dejada' | 'error'
  preguntaMensaje?: string
}

const campo = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3'
type Tipo = 'texto' | 'num' | 'fecha'
const GRUPOS: { titulo: string; campos: [string, string, Tipo?][] }[] = [
  { titulo: 'La adición', campos: [['numeroAdicion', 'Número de la adición', 'num'], ['fechaSuscripcion', 'Fecha de suscripción de la adición', 'fecha'], ['plazoMeses', 'Plazo adicional en meses', 'num'], ['plazoDias', 'Plazo adicional en días', 'num'], ['valorAdicion', 'Valor de la adición (pesos)', 'num']] },
  { titulo: 'CDP de la adición', campos: [['cdp.numero', 'Número del CDP', 'num'], ['cdp.fecha', 'Fecha del CDP', 'fecha'], ['cdp.valor', 'Valor del CDP (pesos)', 'num']] },
  { titulo: 'RP 2 de la adición', campos: [['rp2.numero', 'Número del RP 2', 'num'], ['rp2.valor', 'Valor del RP 2 (pesos)', 'num']] },
]
// lo que se lee pero no se edita aquí (se manda tal cual al servidor, que lo vuelve a revisar)
const FIJOS = ['numeroContrato', 'numeroProceso', 'contratista', 'identificacion', 'objeto', 'valorInicial', 'valorTotal', 'mensualidad', 'plazoInicialMeses', 'plazoInicialDias', 'plazoTotalMeses', 'plazoTotalDias', 'rubro', 'supervisor']
const NUMERICOS = new Set(['valorInicial', 'valorTotal', 'mensualidad', 'plazoInicialMeses', 'plazoInicialDias', 'plazoTotalMeses', 'plazoTotalDias', 'plazoMeses', 'plazoDias', 'valorAdicion', 'cdp.valor', 'rp2.valor', 'numeroAdicion'])
const CONOCIDOS = new Set(['numeroAdicion', 'fechaSuscripcion', 'plazoMeses', 'plazoDias', 'valorAdicion', 'cdp', 'rp2', 'cronograma', 'fechaFin', 'numeroContrato', 'identificacion', 'valorTotal', 'valorInicial', 'plazoTotalMeses', 'mensualidad'])

const COLOR: Record<string, string> = { error: 'text-red-800', revisar: 'text-amber-800', info: 'text-slate-600' }
const ROTULO: Record<string, string> = { error: 'Error', revisar: 'Revisar', info: 'Aviso' }
const BOTON_QUITAR = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium text-red-800 underline disabled:opacity-50'
const BOTON_SEC = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50'

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const fecha = (f: string | null | undefined) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—')
const aNum = (t: string): number | null | string => {
  const v = t.trim()
  return v === '' ? null : /^\d{1,15}$/.test(v) ? Number(v) : v
}
const cabeza = (c: string) => c.split('.')[0]

function editableDe(c: CamposAdicion): Ed {
  const e: Ed = {}
  for (const k of [...FIJOS, 'numeroAdicion', 'fechaSuscripcion', 'plazoMeses', 'plazoDias', 'valorAdicion']) e[k] = txt((c as unknown as Record<string, unknown>)[k])
  for (const g of ['cdp', 'rp2'] as const) for (const k of ['numero', 'valor', 'fecha']) if (g === 'cdp' || k !== 'fecha') e[`${g}.${k}`] = txt((c[g] as unknown as Record<string, unknown>)[k])
  e.cdpModo = '' // NOVEDAD:contratos-cronograma-saldos: '' | 'cubre-todo' | 'dividir'
  e['cdpExistente.parte'] = ''
  return e
}

/** Lo editado → la fila que valida y guarda el servidor (números como números; contratoId solo si el número sigue siendo el del contrato leído). */
function aFila(ed: Ed, contrato: ContratoRef | null): Record<string, unknown> {
  const f: Record<string, unknown> = {}
  for (const k of [...FIJOS, 'numeroAdicion', 'fechaSuscripcion', 'plazoMeses', 'plazoDias', 'valorAdicion']) f[k] = NUMERICOS.has(k) ? aNum(ed[k] ?? '') : ed[k] ?? ''
  f.cdp = { numero: ed['cdp.numero'] ?? '', valor: aNum(ed['cdp.valor'] ?? ''), fecha: ed['cdp.fecha'] ?? '' }
  f.rp2 = { numero: ed['rp2.numero'] ?? '', valor: aNum(ed['rp2.valor'] ?? '') }
  // NOVEDAD:contratos-cronograma-saldos: solo si la persona eligió cómo se respalda el RP nuevo (el servidor decide si hace falta y arma el reparto por CDP)
  if (ed.cdpModo) f.cdpModo = ed.cdpModo
  if (ed.cdpModo === 'dividir' && (ed['cdpExistente.parte'] ?? '') !== '') f.cdpExistente = { parte: aNum(ed['cdpExistente.parte'] ?? '') }
  if (contrato && (ed.numeroContrato ?? '').replace(/\D+/g, '') === contrato.numeroContrato) f.contratoId = contrato.id
  return f
}

/** El cálculo en vivo con lo que hay en pantalla (sin pedir nada al servidor). */
function calculoDe(it: Item): CalculoAdicion | null {
  const k = it.calculo
  if (!k) return null
  const v = aFila(it.ed, it.contrato) as { plazoMeses: number | string | null; plazoDias: number | string | null; valorAdicion: number | string | null; numeroAdicion: number | string | null }
  const n = (x: unknown) => (typeof x === 'number' ? x : 0)
  const r = calcularAdicion({ finOriginal: k.finAnterior, meses: n(v.plazoMeses), dias: n(v.plazoDias), valorAdicion: n(v.valorAdicion), mensualidad: k.mensualidad, rp1: k.rp1, rp2: it.ed['rp2.numero'] ?? '', numeroAdicion: txt(v.numeroAdicion), ...(k.pagoUnico ? { pagoUnico: true, ultimoPago: k.ultimoPago ?? null, ...(k.saldos ? { saldos: true } : {}) } : {}) }) // NOVEDAD:contratos-adiciones-pago-unico; NOVEDAD:contratos-cronograma-saldos
  return r.ok ? r : null
}

/** NOVEDAD:contratos-cronograma-saldos — con qué CDP se respalda el RP nuevo, con lo que hay en pantalla (el CDP existente es el del RP más reciente). null si no hay saldos. */
function resolucionDe(it: Item): ResolucionCdp | null {
  if (!it.saldosOn || !it.saldosCdp?.length) return null
  const vc = aNum(it.ed['cdp.valor'] ?? '')
  const vr = aNum(it.ed['rp2.valor'] ?? '')
  const va = aNum(it.ed.valorAdicion ?? '')
  const parte = aNum(it.ed['cdpExistente.parte'] ?? '')
  return resolverCdpAdicion({ cdps: it.saldosCdp, cdpVigente: it.cdpVigente, cdp: { numero: it.ed['cdp.numero'] ?? '', valor: typeof vc === 'number' ? vc : null, fecha: it.ed['cdp.fecha'] ?? '' }, valorRp: typeof vr === 'number' ? vr : typeof va === 'number' ? va : null, modo: it.ed.cdpModo ?? '', existente: { numero: it.cdpVigente, parte: typeof parte === 'number' ? parte : null } })
}

/** Los avisos: errores de la revisión (siempre) y lo que dijo el servidor mientras la persona no haya tocado ese dato. */
function avisosDe(it: Item, calc: CalculoAdicion | null): Advertencia[] {
  const propios: Advertencia[] = validarAdicion(aFila(it.ed, it.contrato)).errores.map((e) => ({ campo: e.campo, nivel: 'error', mensaje: e.mensaje }))
  const v = aFila(it.ed, it.contrato) as { valorAdicion: number | string | null }
  if (calc && typeof v.valorAdicion === 'number' && calc.suma !== v.valorAdicion) propios.push({ campo: 'cronograma', nivel: 'error', mensaje: `La suma de los pagos nuevos (${pesos(calc.suma)}) no es el valor de la adición (${pesos(v.valorAdicion)}). Corrige el plazo o el valor.` })
  // NOVEDAD:contratos-adiciones-rp2-valor: si el valor del RP 2 queda distinto del de la adición, sale «Revisar» (también al editarlo)
  const r2 = aNum(it.ed['rp2.valor'] ?? '')
  const avisoR2 = avisoRp2Valor({ rp2On: it.rp2On, valorAdicion: typeof v.valorAdicion === 'number' ? v.valorAdicion : null, valorRp2: typeof r2 === 'number' ? r2 : null })
  if (avisoR2) propios.push(avisoR2)
  // NOVEDAD:contratos-cronograma-saldos: (1) la adición exige su RP 2 con número y valor; (2) un pago no puede tener dos adiciones; (3) el RP nuevo se respalda con un CDP que alcanza: si no cabe en el disponible del
  // existente se pregunta si el CDP nuevo cubre todo o se dividen los gastos, y sin completarlo no se guarda. Todo se recalcula al editar.
  if (it.saldosOn) {
    if (!(it.ed['rp2.numero'] ?? '').trim()) propios.push(it.numDespues ? { campo: 'rp2.numero', nivel: 'revisar', mensaje: 'Falta el número del RP 2: puedes guardar sin él.' } : { campo: 'rp2.numero', nivel: 'error', mensaje: 'Escribe el número del RP 2: cada adición lleva su RP 2 con número y valor, y el anexo no lo trae.' }) // NOVEDAD:adiciones-rp2-numero-despues
    if (typeof r2 !== 'number' || r2 < 1) propios.push({ campo: 'rp2.valor', nivel: 'error', mensaje: 'Escribe el valor del RP 2: cada adición lleva su RP 2 con número y valor.' })
    const partes = it.calculo?.ultimoPago?.partes ?? 0
    const mezcla = calc && it.calculo?.ultimoPago ? pagoMezclaDosAdiciones({ item: it.calculo.ultimoPago.item, reparto: Array.from({ length: partes }, () => ({}) as RepartoRp) }, calc.filas) : null
    if (mezcla) propios.push({ campo: 'cronograma', nivel: 'error', mensaje: MENSAJE_DOS_ADICIONES(mezcla.item) })
    const res = resolucionDe(it)
    if (res) {
      for (const e of res.errores) propios.push({ campo: e.campo, nivel: 'error', mensaje: e.mensaje })
      for (const x of res.avisos) propios.push({ campo: x.campo, nivel: x.nivel, mensaje: x.mensaje })
      if (res.mensaje) propios.push({ campo: 'cdp', nivel: 'info', mensaje: res.mensaje })
    }
  }
  // lo que el servidor dijo del cálculo ya no vale en cuanto se edita el plazo o el valor
  const delServidor = avisosServidorVigentes(it.adv, { tocados: it.tocados, rp2On: it.rp2On })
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
      <input {...comun} type={tipo === 'fecha' ? 'date' : 'text'} inputMode={tipo === 'num' ? 'numeric' : undefined} onChange={(e) => onChange(tipo === 'num' ? e.target.value.replace(/\D+/g, '') : e.target.value)} className={campo} />
      {avisos.length ? <div id={`${id}-av`} className="mt-1 space-y-0.5">{avisos.map((a, i) => <Aviso key={i} a={a} />)}</div> : null}
    </div>
  )
}

function LineasComunes({ lista }: { lista: Comun[] }) {
  const ver = (c: Comun, v: string) => (c.monto && /^\d+$/.test(v) ? pesos(Number(v)) : v)
  const bien = lista.filter((c) => c.estado === 'coincide')
  const otros = lista.filter((c) => c.estado !== 'coincide')
  return (
    <section aria-label="Datos que la adición comparte con el contrato" className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
      <h4 className="font-bold text-slate-700">Datos que también trae el contrato</h4>
      {bien.length ? <p className="break-words text-emerald-900">Coincide con el contrato ✓ ({bien.map((c) => c.etiqueta.toLowerCase()).join(', ')}).</p> : null}
      {otros.map((c) => (
        <p key={c.campo} className="break-words text-amber-900">
          <strong>{c.etiqueta}:</strong> {c.estado === 'difiere' ? <>Difiere: el contrato dice «{ver(c, c.contrato)}», la adición dice «{ver(c, c.adicion)}».</> : <>La adición no trae este dato.</>}
        </p>
      ))}
    </section>
  )
}

/** NOVEDAD:contratos-adiciones-pago-unico — un pago del cronograma: sale de un RP; si el RP cambia a mitad de mes es UN solo pago (se paga todo junto) y el reparto solo dice de qué RP sale cada parte. */
function PagoUnico({ p, saldos }: { p: CalculoAdicion['filas'][number]; saldos: boolean }) {
  const u = p.pago
  return (
    <li className="rounded-lg bg-white p-2 ring-1 ring-black/5">
      <p className="font-semibold">Pago {p.item} · {pesos(u ? u.valor : p.valor)} <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-normal">{u ? 'un solo pago' : 'calculado'}</span></p>
      <p className="text-slate-700">Periodo {fecha(u ? u.desde : p.desde)} al {fecha(p.hasta)}{u ? ` · fecha de pago ${fecha(u.fecha)}` : ` · ${p.dias} días`}</p>
      {u?.descripcion ? <p className="break-words text-slate-700">{u.descripcion}</p> : null}
      <p className="text-slate-700">Sale del {p.rp}</p>
      {p.reparto.length > 1 ? (
        <>
          {/* NOVEDAD:contratos-cronograma-saldos: «Se paga todo junto» solo si de verdad se unió; sin número de RP 2 sale «RP 2 (sin número)» */}
          <p className="mt-1 text-slate-700">{!saldos || u ? 'Se paga todo junto; el reparto solo dice de qué RP sale cada parte:' : 'Reparto por RP:'}</p>
          <ul className="list-disc pl-5 text-slate-700">{p.reparto.map((r, i) => <li key={i}>{r.adicion ? 'RP 2' : 'RP 1'}{r.rp ? ` (${r.rp})` : saldos && r.adicion ? ' (sin número)' : ''}: {r.dias} días · {pesos(r.valor)}</li>)}</ul>
        </>
      ) : null}
    </li>
  )
}

/** NOVEDAD:contratos-cronograma-saldos — lo que ya tiene el contrato en cada CDP, «según los RP cargados» (no es la disponibilidad verificada de la entidad). */
function SaldoCdpPrevio({ cdps }: { cdps: SaldoCdp[] }) {
  const sv = (n: number | null) => (typeof n === 'number' ? pesos(n) : 'sin valor')
  return (
    <section aria-label="Saldo del CDP del contrato" className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
      <h4 className="font-bold text-slate-700">Saldo del CDP del contrato (según los RP cargados)</h4>
      {cdps.map((c) => <p key={c.numero || 'sin'} className="break-words text-slate-700">CDP {c.numero || 'sin número'}: valor {sv(c.valor)} · comprometido {pesos(c.comprometido)} ({c.rps.join(' + ')}) · disponible {sv(c.disponible)}</p>)}
    </section>
  )
}

/** NOVEDAD:contratos-cronograma-saldos — el valor del RP va aparte; lo que cambia con la adición es el valor del CONTRATO: antes → después. */
function ValorContrato({ v, valorAdicion, valorRp }: { v: ValorPrevio; valorAdicion: number | null; valorRp: number | null }) {
  const despues = valorAdicion === null ? null : v.antes + valorAdicion
  return (
    <section data-guia="adiciones-valor-contrato" data-vacio={valorAdicion === null ? '' : undefined} aria-label="Valor del contrato" className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
      <h4 className="font-bold text-slate-700">Valor del contrato</h4>
      <p className="break-words text-slate-800">Antes: <strong>{pesos(v.antes)}</strong> → Después: <strong>{despues === null ? 'escribe el valor de la adición' : pesos(despues)}</strong></p>
      <p className="break-words text-slate-600">Valor inicial {pesos(v.inicial)}{v.adicionesPrevias ? ` + adiciones anteriores ${pesos(v.adicionesPrevias)}` : ''}{valorAdicion === null ? '' : ` + esta adición ${pesos(valorAdicion)}`}. El valor del RP 2{valorRp === null ? '' : ` (${pesos(valorRp)})`} va aparte: no cambia el valor del contrato.</p>
    </section>
  )
}

/** NOVEDAD:contratos-cronograma-saldos — ¿alcanza el CDP? Si el RP nuevo no cabe en lo disponible del CDP existente, se pregunta si el CDP nuevo cubrirá todo el RP o se dividen los gastos. */
function PreguntaCdp({ it, res, avisos, cambiar, bloqueada }: { it: Item; res: ResolucionCdp | null; avisos: Advertencia[]; cambiar: (k: string, v: string) => void; bloqueada: boolean }) {
  const modo = it.ed.cdpModo ?? ''
  const pregunta = Boolean(res?.pregunta)
  const radio = 'flex min-h-[44px] items-center gap-3 text-sm'
  const delModo = avisos.filter((a) => a.campo === 'cdpModo')
  return (
    <div data-guia="adiciones-cdp-alcanza" data-vacio={pregunta ? undefined : ''} className="space-y-3">
      {it.saldosCdp?.length ? <SaldoCdpPrevio cdps={it.saldosCdp} /> : null}
      {res?.mensaje ? <p className="break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-800">{res.mensaje}</p> : null}
      {pregunta ? (
        <fieldset disabled={bloqueada} className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <legend className="text-sm font-bold">¿El CDP nuevo cubrirá todo el RP o se dividen los gastos?</legend>
          <p className="text-sm">El RP nuevo no cabe en lo disponible del CDP {res?.existente?.numero || 'existente'}. Escribe arriba, en «CDP de la adición», el número, la fecha y el valor del CDP nuevo.</p>
          <label className={radio}><input type="radio" name={`cdp-modo-${it.id}`} className="size-6 shrink-0" checked={modo === 'cubre-todo'} onChange={() => cambiar('cdpModo', 'cubre-todo')} />El CDP nuevo cubre todo el RP (el existente no se toca)</label>
          <label className={radio}><input type="radio" name={`cdp-modo-${it.id}`} className="size-6 shrink-0" checked={modo === 'dividir'} onChange={() => cambiar('cdpModo', 'dividir')} />Se dividen los gastos: una parte del CDP existente y el resto del CDP nuevo</label>
          {modo === 'dividir' ? (
            <div className="space-y-1">
              <Dato id={`d${it.id}-cdpExistente-parte`} rotulo={`Parte que sale del CDP ${res?.existente?.numero || 'existente'} (pesos; por defecto todo lo disponible)`} tipo="num" valor={it.ed['cdpExistente.parte'] ?? ''} avisos={avisos.filter((a) => a.campo === 'cdpExistente.parte')} onChange={(v) => cambiar('cdpExistente.parte', v)} />
              {typeof res?.restoSugerido === 'number' ? <p className="text-sm">El resto, <strong>{pesos(res.restoSugerido)}</strong>, sale del CDP nuevo.</p> : null}
            </div>
          ) : null}
          {delModo.map((a, i) => <Aviso key={i} a={a} />)}
        </fieldset>
      ) : null}
    </div>
  )
}

/** El nuevo fin y los pagos nuevos con su reparto por RP (se recalcula al editar). */
function Calculo({ calc, k, rp2 }: { calc: CalculoAdicion | null; k: Calculo | null; rp2: string }) {
  if (!k) return <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">No se pudo calcular el nuevo fin: el contrato necesita su acta de inicio.</p>
  if (!calc) return <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Con esos datos no se puede calcular el nuevo fin ni los pagos. Revisa el plazo y el valor.</p>
  return (
    <section data-guia="adiciones-pagos" aria-label="Cálculo de la adición" className="space-y-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
      <h4 className="font-bold">Nuevo fin y pagos nuevos</h4>
      <p>Fin original: <strong>{fecha(k.finAnterior)}</strong> · Nuevo fin: <strong>{fecha(calc.finNuevo)}</strong> · {calc.totalDias} días de adición.</p>
      <ul className="space-y-2">
        {calc.filas.map((p) => k.pagoUnico ? <PagoUnico key={p.item} p={p} saldos={k.saldos === true} /> : (
          <li key={p.item} className="rounded-lg bg-white p-2 ring-1 ring-black/5">
            <p className="font-semibold">Pago nuevo {p.item} · {pesos(p.valor)} <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-normal">calculado</span></p>
            <p className="text-slate-700">Periodo {fecha(p.desde)} al {fecha(p.hasta)} · {p.dias} días</p>
            {p.reparto.length > 1 || p.reparto.some((r) => !r.adicion) ? (
              <ul className="mt-1 list-disc pl-5 text-slate-700">
                {p.reparto.map((r, i) => <li key={i}>{r.adicion ? `RP 2${rp2 ? ` (${rp2})` : ''}` : `RP 1${r.rp ? ` (${r.rp})` : ''}`}: {r.dias} días · {pesos(r.valor)}{r.adicion ? '' : ' (ya está en el pago anterior)'}</li>)}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      <p>Los pagos nuevos suman <strong>{pesos(calc.suma)}</strong>.</p>
    </section>
  )
}

function Tarjeta({ it, bloqueada, cambiar, incluir, quitarEste, preguntar }: { it: Item; bloqueada: boolean; cambiar: (k: string, v: string) => void; incluir: (v: boolean) => void; quitarEste: () => void; preguntar: (si: boolean) => void }) {
  const calc = useMemo(() => calculoDe(it), [it])
  const avisos = avisosDe(it, calc)
  const nErr = avisos.filter((a) => a.nivel === 'error').length
  const nRev = avisos.filter((a) => a.nivel === 'revisar').length
  const sueltos = avisos.filter((a) => (!CONOCIDOS.has(cabeza(a.campo)) && !a.campo.startsWith('rp2') && !a.campo.startsWith('cdp')) || (a.campo === 'identificacion' && a.nivel === 'error'))
  const numeroEditado = (it.ed.numeroContrato ?? '').replace(/\D+/g, '')
  const titulo = `Adición ${it.ed.numeroAdicion || 'sin número'} · contrato ${it.ed.numeroContrato || 'sin número'}`
  const de = (c: string) => avisos.filter((a) => a.campo === c || (c === 'valorAdicion' && a.campo === 'cronograma') || (c === 'cdp.numero' && a.campo === 'cdp') || (c === 'plazoMeses' && a.campo === 'plazoTotalMeses'))
  const q = it.res?.preguntarActivar
  // Se abre sola cuando hay algo que atender, pero nunca se cierra sola (al teclear se ocultaba todo).
  const debeAbrir = nErr > 0 || nRev > 0 || Boolean(q) || Boolean(it.res)
  const [abierta, setAbierta] = useState(debeAbrir)
  useEffect(() => { if (debeAbrir) setAbierta(true) }, [debeAbrir])
  return (
    <div>
      <details open={abierta} onToggle={(e) => setAbierta((e.currentTarget as HTMLDetailsElement).open)} className="rounded-2xl bg-white ring-1 ring-black/5">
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
              {it.res.estado === 'creado' && it.res.nuevoFin ? ` El contrato llega hasta el ${fecha(it.res.nuevoFin)}.` : ''}
              {it.res.estado === 'creado' && it.res.reactivada ? ' La cuenta estaba desactivada por vencimiento y se reactivó.' : ''}
              {it.res.estado === 'creado' && it.res.aviso ? ` ${it.res.aviso}` : ''}{/* NOVEDAD:contratos-cronograma-saldos */}
              {it.res.contratoId ? <> <a href={`#/contratos/${it.res.contratoId}`} className="font-semibold underline">Ver la ficha</a></> : null}
            </div>
          ) : null}
          {q ? (
            <div role="group" aria-label="¿Activar la cuenta?" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              {!it.pregunta || it.pregunta === 'abierta' || it.pregunta === 'activando' || it.pregunta === 'error' ? (
                <>
                  <p>Esta cuenta estaba desactivada a mano. ¿Quieres activarla ahora que el contrato llega hasta el {fecha(q.nuevoFin)}?</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={it.pregunta === 'activando'} onClick={() => preguntar(true)} className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">Sí, activar</button>
                    <button type="button" disabled={it.pregunta === 'activando'} onClick={() => preguntar(false)} className={BOTON_SEC}>No, dejarla inactiva</button>
                  </div>
                </>
              ) : null}
              <div aria-live="polite">{it.preguntaMensaje ? <p role={it.pregunta === 'error' ? 'alert' : 'status'} className={it.pregunta === 'error' ? 'text-red-900' : ''}>{it.preguntaMensaje}</p> : null}</div>
            </div>
          ) : null}
          <div className={`rounded-lg p-3 text-sm ${it.contrato ? 'bg-sky-50 text-sky-900' : 'bg-red-50 text-red-900'}`}>
            {it.contrato ? <>Contrato <strong>{it.contrato.numeroContrato}</strong> · {it.contrato.nombreContratista || 'sin nombre'}{it.contrato.componente ? ` · ${it.contrato.componente}` : ''}{it.contrato.tieneActa ? '' : ' · sin acta de inicio'}</> : <>Carga primero el contrato {numeroEditado || it.ed.numeroContrato || ''}.</>}
          </div>
          {!bloqueada ? (
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="size-6 shrink-0" checked={it.incluir} onChange={(e) => incluir(e.target.checked)} />
              Incluir esta adición al guardar
            </label>
          ) : null}
          {sueltos.map((a, i) => <Aviso key={i} a={a} />)}
          {it.comunes?.length ? <LineasComunes lista={it.comunes} /> : null}
          {GRUPOS.map((g) => {
            const grupo = (
              <fieldset key={g.titulo} disabled={bloqueada} className="space-y-3">
                <legend className="mb-1 text-sm font-bold text-slate-700">{g.titulo}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {g.campos.map(([k, rotulo, tipo]) => <Dato key={k} id={`d${it.id}-${k}`} rotulo={rotulo} tipo={tipo} valor={it.ed[k] ?? ''} avisos={de(k)} onChange={(v) => cambiar(k, v)} />)}
                </div>
              </fieldset>
            )
            // NOVEDAD:contratos-adiciones-fechas: la guía señala el bloque «CDP de la adición» (con su ejemplo si todavía no trae número)
            // NOVEDAD:contratos-adiciones-rp2-valor: la guía señala el bloque «RP 2 de la adición» (con su ejemplo si todavía no trae número)
            if (g.titulo === 'RP 2 de la adición') return <div key={g.titulo} data-guia="adiciones-rp2" data-vacio={!it.ed['rp2.numero'] ? '' : undefined}>{grupo}</div>
            return g.titulo === 'CDP de la adición' ? <div key={g.titulo} data-guia="adiciones-cdp" data-vacio={!it.ed['cdp.numero'] ? '' : undefined}>{grupo}</div> : grupo
          })}
          {it.saldosOn && it.valorPrevio ? <ValorContrato v={it.valorPrevio} valorAdicion={typeof aNum(it.ed.valorAdicion ?? '') === 'number' ? (aNum(it.ed.valorAdicion ?? '') as number) : null} valorRp={typeof aNum(it.ed['rp2.valor'] ?? '') === 'number' ? (aNum(it.ed['rp2.valor'] ?? '') as number) : null} /> : null}
          {it.saldosOn && it.saldosCdp?.length ? <PreguntaCdp it={it} res={resolucionDe(it)} avisos={avisos} cambiar={cambiar} bloqueada={bloqueada} /> : null}
          <Calculo calc={calc} k={it.calculo} rp2={it.ed['rp2.numero'] ?? ''} />
          {de('cronograma').filter((a) => a.nivel !== 'error').map((a, i) => <Aviso key={`c${i}`} a={a} />)}
        </div>
      </details>
      {puedeQuitar(it) && !bloqueada ? <button type="button" onClick={quitarEste} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
    </div>
  )
}

export default function Adiciones() {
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
    const r = revisarTanda(items.length, entradas.length)
    if (!r.ok) {
      const eleg = items.length ? `Ya tienes ${items.length} y elegiste ${entradas.length} más (${r.total} en total)` : `Elegiste ${entradas.length} PDF`
      setLimite(`${eleg}, y el máximo por tanda es ${r.max}. No se agregó ninguno. Carga las adiciones en tandas: primero hasta ${r.max}, y cuando termines elige el resto.`)
      return
    }
    const nuevos: Item[] = entradas.map((x) => ({ id: ++contador.current, nombre: x.nombre, tamano: x.tamano, leer: x.leer, estado: 'espera', mensaje: '', ed: {}, adv: [], contrato: null, calculo: null, yaCargada: false, incluir: true, tocados: [] }))
    setItems((l) => [...l, ...nuevos])
    void leerTodos(nuevos, items.length)
  }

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
      setProgreso(`Leyendo la adición ${antes + i + 1} de ${total.current}…`)
      poner(n.id, { estado: 'leyendo' })
      try {
        const bytes = await n.leer()
        if (bytes.length > MAX_PDF_BYTES) throw new Error('El PDF es demasiado grande (máximo 30 MB).')
        const texto = await textoDePdf(bytes)
        const leg = legibilidadAdicion(texto)
        if (leg) {
          poner(n.id, { estado: 'rechazado', mensaje: leg === 'ilegible' ? MENSAJE_ILEGIBLE : MENSAJE_FRAGMENTADO })
          continue
        }
        const a = await api<Analisis>('/contratos/adiciones/analizar', { method: 'POST', body: { texto } })
        if (!a.ok) {
          poner(n.id, { estado: 'rechazado', mensaje: a.motivo || (a.ilegible ? MENSAJE_ILEGIBLE : a.fragmentado ? MENSAJE_FRAGMENTADO : MENSAJE_NO_ES_ADICION) })
          continue
        }
        const adv = [...a.advertencias]
        if (a.yaCargada) adv.unshift({ campo: 'numeroAdicion', nivel: 'info', mensaje: 'Esta adición ya está cargada: si la incluyes, no se cambia nada.' })
        poner(n.id, { estado: 'listo', ed: editableDe(a.campos), adv, comunes: a.comunes, calculo: a.calculo, contrato: a.contrato, yaCargada: a.yaCargada, saldosCdp: a.saldos?.cdps, cdpVigente: a.saldos?.cdpVigente, valorPrevio: a.valorContrato ?? null, saldosOn: a.saldosNovedad === true, rp2Auto: a.rp2ValorAuto === true, rp2On: a.rp2ValorNovedad === true, numDespues: a.rp2NumeroDespues === true, incluir: !a.yaCargada })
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
  const conErrores = porGuardar.filter((x) => avisosDe(x, calculoDe(x)).some((a) => a.nivel === 'error'))

  async function guardar() {
    setConfirmar(false)
    setErrorGuardar('')
    setFase('guardando')
    const tandas = particionar(porGuardar, MAX_FILAS_ADICIONES)
    let hechos = 0
    for (const t of tandas) {
      setProgreso(`Guardando ${hechos + 1}–${hechos + t.length} de ${porGuardar.length}…`)
      try {
        const r = await api<{ resultados: Resultado[] }>('/contratos/adiciones/guardar', { method: 'POST', body: { filas: t.map((x) => aFila(x.ed, x.contrato)) } })
        for (const res of r.resultados) {
          const it = t[res.indice]
          if (it) poner(it.id, { res, incluir: res.estado === 'error', pregunta: res.preguntarActivar ? 'abierta' : undefined })
          // NOVEDAD:pdf-guardado-cargas: el PDF viaja SOLO si se desmarcó «No guardar»; la adición ya quedó guardada pase lo que pase (también si «ya existía»: el PDF distinto es su versión nueva y el idéntico no se repite)
          if (it && guardarPdfOn && it.noGuardar === false && (res.estado === 'creado' || res.estado === 'ya-existia') && res.contratoId) poner(it.id, { pdf: await guardarPdfDe({ tipoCarga: 'adicion', contratoId: res.contratoId, numero: Number(it.ed.numeroAdicion), nombre: it.nombre, leer: it.leer }) })
        }
      } catch (err) {
        const m = err instanceof Error ? err.message : 'No se pudo guardar.'
        setErrorGuardar(`${m} Lo que ya se guardó quedó guardado; revisa cada adición y vuelve a intentarlo.`)
        break
      }
      hechos += t.length
    }
    setProgreso('')
    setFase('libre')
  }

  // la pregunta de la cuenta desactivada a mano: «Sí» la activa (nunca es automático); «No» la deja inactiva
  async function preguntar(it: Item, si: boolean) {
    const q = it.res?.preguntarActivar
    if (!q) return
    if (!si) {
      poner(it.id, { pregunta: 'dejada', preguntaMensaje: 'Listo: la cuenta sigue inactiva. Puedes activarla después desde la ficha del contrato.' })
      return
    }
    poner(it.id, { pregunta: 'activando', preguntaMensaje: 'Activando la cuenta…' })
    try {
      await api(`/contratos/${q.contratoId}/activar-cuenta`, { method: 'POST', body: {} })
      poner(it.id, { pregunta: 'activada', preguntaMensaje: 'La cuenta quedó activa.' })
    } catch (err) {
      poner(it.id, { pregunta: 'error', preguntaMensaje: err instanceof ApiError ? err.message : 'No se pudo activar la cuenta. Inténtalo de nuevo.' })
    }
  }

  const creados = items.filter((x) => x.res?.estado === 'creado').length
  const yaExistian = items.filter((x) => x.res?.estado === 'ya-existia').length
  const fallidos = items.filter((x) => x.res?.estado === 'error').length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center text-sky-800 underline">← Contratos</a>
        <h2 className="text-xl font-bold sm:text-2xl">Cargar adiciones</h2>
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
        <p className="text-sm text-slate-700">Elige el anexo de adición y prórroga de cada contrato en PDF: una carpeta, un ZIP o los PDF sueltos. El contrato ya tiene que estar cargado y con su acta de inicio. Máximo {MAX_PDF_TANDA} adiciones por tanda. {guardarPdfOn ? 'Solo se envía el PDF si desmarcas «No guardar»; si lo dejas marcado, solo se lee su texto.' : 'El PDF no se guarda ni sale de tu equipo: solo se lee su texto.'}</p>
        {/* NOVEDAD:contratos-adiciones: la guía señala solo el botón «Carpeta» (el primero) */}
        <div className="grid gap-2 sm:grid-cols-3">
          <button ref={botonCarpeta} data-guia="adiciones-origen" type="button" disabled={ocupado} onClick={() => carpeta.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50"><FolderOpen aria-hidden className="size-5" />Carpeta</button>
          <button type="button" disabled={ocupado} onClick={() => zip.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileArchive aria-hidden className="size-5" />Archivo ZIP</button>
          <button type="button" disabled={ocupado} onClick={() => pdfs.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileText aria-hidden className="size-5" />PDF sueltos</button>
        </div>
        <input ref={carpeta} type="file" className="hidden" multiple onChange={elegir} aria-label="Elegir una carpeta con las adiciones en PDF" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <input ref={zip} type="file" className="hidden" accept=".zip,application/zip" multiple onChange={elegir} aria-label="Elegir un archivo ZIP con las adiciones" />
        <input ref={pdfs} type="file" className="hidden" accept=".pdf,application/pdf" multiple onChange={elegir} aria-label="Elegir adiciones en PDF sueltas" />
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

      <section className="space-y-3 pb-2" aria-busy={ocupado}>
        <h3 data-guia="adiciones-vista-previa" data-vacio={items.length ? undefined : ''} className="text-lg font-bold">Vista previa</h3>
        {!items.length ? <p className="rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-black/5">Aquí aparece cada adición leída, con su nuevo fin y sus pagos nuevos. Elige arriba las adiciones para verlas.</p> : <p className="text-sm text-slate-600">Revisa y corrige lo que haga falta: el nuevo fin y los pagos se recalculan al cambiar el plazo o el valor. Lo marcado como «Error» hay que corregirlo para poder guardar.</p>}
        {items.map((it) =>
          it.estado === 'listo' ? (
            <Fragment key={it.id}>
            <Tarjeta it={it} bloqueada={ocupado || it.res?.estado === 'creado' || it.res?.estado === 'ya-existia'}
              cambiar={(k, v) => poner(it.id, (x) => ({ ed: { ...x.ed, [k]: v, ...(acompanaRp2(x, k) ? { 'rp2.valor': v } : {}) }, tocados: tocar(x, k), ...editar(x) }))} /* NOVEDAD:contratos-adiciones-rp2-valor: mientras no se toque, el valor del RP 2 acompaña al de la adición */
              incluir={(v) => poner(it.id, { incluir: v })} quitarEste={() => setItems((l) => quitar(l, it.id))} preguntar={(si) => void preguntar(it, si)} />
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
          <div data-guia="adiciones-guardar" className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 space-y-1 rounded-2xl bg-white p-3 shadow ring-1 ring-black/10 md:bottom-2">
            {conErrores.length ? <p className="text-sm text-red-800">Corrige los errores de {conErrores.length} {conErrores.length === 1 ? 'adición' : 'adiciones'} para poder guardar.</p> : null}
            <button ref={botonGuardar} type="button" disabled={ocupado || !porGuardar.length || conErrores.length > 0} onClick={() => setConfirmar(true)} className="min-h-[44px] w-full rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50">
              Guardar {porGuardar.length} {porGuardar.length === 1 ? 'adición' : 'adiciones'}
            </button>
          </div>
        ) : null}
      </section>
      {confirmar ? <ConfirmarGuardar n={porGuardar.length} singular="adición" plural="adiciones" texto="Cada contrato pasará a terminar en su nuevo fin, sumará el valor de la adición y recibirá los pagos nuevos (con su RP 2). Los datos que corregiste son los que se guardan." alSeguir={guardar} alCancelar={cancelar} devolverFoco={botonGuardar} /> : null}
    </div>
  )
}
