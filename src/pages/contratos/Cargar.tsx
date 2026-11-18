import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { FolderOpen, FileArchive, FileText } from 'lucide-react'
import { MAX_PDF_BYTES, MAX_PDF_TANDA, MAX_FILAS, aFila, editableDe, erroresDe, mensajeDeAnalisis, particionar, revisarTanda, legibilidad, quitar, puedeQuitar, reiniciar, type Advertencia, type Editable, type ResultadoAnalisis } from '../../../shared/contratos/index.js'
import { api, ApiError } from '../../lib/api.ts'
import { entradasDe, textoDePdf, type Entrada } from '../../lib/contratos/extraer.ts'
import GuardarPdf from '../../components/GuardarPdf.tsx' // NOVEDAD:pdf-guardado-cargas
import { guardarPdfDe } from '../../lib/contratos/guardarPdf.ts' // NOVEDAD:pdf-guardado-cargas
import { useNovedad } from '../../lib/novedad.ts' // NOVEDAD:pdf-guardado-cargas

// NOVEDAD:contratos-carga — cargar contratos iniciales: elegir (carpeta, ZIP o PDF) → leer de a uno → vista previa editable → guardar de a 5.
// Nada de lo leído se escribe en la consola ni se guarda en el navegador.
interface Comp { id: number; nombre: string; sigla: string }
type Analisis = ResultadoAnalisis & { componente: Comp | null; componentes: Comp[]; yaCargado: boolean; cuentaExistente: boolean }
interface Resultado { indice: number; estado: 'creado' | 'ya-existia' | 'error'; motivo?: string; mensaje?: string; contratoId?: number; cuentaNueva?: boolean }
interface Item {
  id: number
  nombre: string
  leer: Entrada['leer']
  tamano?: number // NOVEDAD:pdf-guardado-cargas: lo que pesa el PDF, para avisar del límite desde que se elige
  estado: 'espera' | 'leyendo' | 'listo' | 'rechazado'
  mensaje: string
  ed: Editable
  comp: number | ''
  adv: Advertencia[]
  yaCargado: boolean
  cuentaExistente: boolean
  incluir: boolean
  tocados: string[]
  res?: Resultado
  noGuardar?: boolean // NOVEDAD:pdf-guardado-cargas: «No guardar» viene marcado (undefined = marcado)
  pdf?: { ok: boolean; mensaje: string } // NOVEDAD:pdf-guardado-cargas: cómo salió el guardado del PDF
}

const campo = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3'
type Tipo = 'texto' | 'area' | 'num' | 'doc' | 'fecha'
const GRUPOS: { titulo: string; campos: [string, string, Tipo?][] }[] = [
  { titulo: 'Contrato', campos: [['numeroContrato', 'Número del contrato'], ['numeroProceso', 'Número del proceso'], ['vigencia', 'Vigencia (año)', 'num'], ['modalidad', 'Modalidad'], ['justificacion', 'Justificación'], ['tipo', 'Tipo de contrato'], ['entidad', 'Entidad'], ['nit', 'NIT']] },
  { titulo: 'Persona contratista', campos: [['tipoDocumento', 'Tipo de documento', 'doc'], ['numeroDocumento', 'Cédula (solo números)'], ['nombres', 'Nombres'], ['apellidos', 'Apellidos'], ['lugarExpedicion', 'Lugar de expedición'], ['direccion', 'Dirección'], ['ciudad', 'Ciudad'], ['telefono', 'Teléfono'], ['correo', 'Correo'], ['usuarioSecop', 'Usuario de SECOP']] },
  { titulo: 'Objeto y lugar', campos: [['objeto', 'Objeto del contrato', 'area'], ['areaConocimiento', 'Área del conocimiento'], ['nucleoBasico', 'Núcleo básico'], ['componenteTexto', 'Componente según el contrato'], ['lugarEjecucion', 'Lugar de ejecución']] },
  { titulo: 'Plazo y valor', campos: [['plazoMeses', 'Plazo en meses', 'num'], ['plazoDias', 'Plazo en días', 'num'], ['valorTotal', 'Valor total (pesos)', 'num'], ['mensualidad', 'Mensualidad (pesos)', 'num'], ['baseFraccion', 'Días del mes para fracciones', 'num'], ['formaPago', 'Forma de pago']] },
  { titulo: 'CDP y rubro', campos: [['cdpNumero', 'Número del CDP', 'num'], ['cdpFecha', 'Fecha del CDP', 'fecha'], ['rubro', 'Rubro'], ['concepto', 'Concepto']] },
  { titulo: 'Obligaciones', campos: [['obligaciones', 'Obligaciones (una por renglón)', 'area']] },
]
const MOSTRADOS = new Set(GRUPOS.flatMap((g) => g.campos.map((c) => c[0])))

const COLOR: Record<string, string> = { error: 'text-red-800', revisar: 'text-amber-800', info: 'text-slate-600' }
const ROTULO: Record<string, string> = { error: 'Error', revisar: 'Revisar', info: 'Aviso' }

/** Los avisos de un campo: errores de la revisión (siempre) y lo que dijo el servidor mientras la persona no lo haya tocado. */
function avisosDe(it: Item, errores: { campo: string; mensaje: string }[]): Advertencia[] {
  const delServidor = it.adv.filter((a) => !it.tocados.includes(a.campo))
  const propios: Advertencia[] = errores.map((e) => ({ campo: e.campo, nivel: 'error', mensaje: e.mensaje }))
  return [...propios, ...delServidor.filter((a) => !propios.some((p) => p.campo === a.campo && p.mensaje === a.mensaje))]
}

function Aviso({ a }: { a: Advertencia }) {
  return <p className={`text-sm ${COLOR[a.nivel] ?? ''}`}><strong className="font-semibold">{ROTULO[a.nivel] ?? 'Aviso'}:</strong> {a.mensaje}</p>
}

const BOTON_QUITAR = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium text-red-800 underline disabled:opacity-50'

function Tarjeta({ it, comps, bloqueada, cambiar, cambiarComp, incluir, quitarEste }: { it: Item; comps: Comp[]; bloqueada: boolean; cambiar: (k: string, v: string) => void; cambiarComp: (v: number | '') => void; incluir: (v: boolean) => void; quitarEste: () => void }) {
  const errores = erroresDe(it.ed)
  const avisos = avisosDe(it, errores)
  const nErr = avisos.filter((a) => a.nivel === 'error').length
  const nRev = avisos.filter((a) => a.nivel === 'revisar').length
  const sueltos = avisos.filter((a) => !MOSTRADOS.has(a.campo))
  const titulo = `${it.ed.numeroContrato || 'Sin número'} · ${`${it.ed.nombres} ${it.ed.apellidos}`.trim() || it.nombre}`
  return (
    <div>
    <details open={nErr > 0 || nRev > 0} className="rounded-2xl bg-white ring-1 ring-black/5">
      <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center gap-2 p-4 font-semibold">
        <span className="break-words">{titulo}</span>
        {it.res?.estado === 'creado' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900">Cargado</span> : null}
        {it.res?.estado === 'ya-existia' ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs">Ya existía</span> : null}
        {it.res?.estado === 'error' ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900">No se guardó</span> : null}
        {!it.res && nErr > 0 ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900">{nErr} por corregir</span> : null}
        {!it.res && nErr === 0 && nRev > 0 ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{nRev} por revisar</span> : null}
      </summary>
      <div className="space-y-4 border-t border-slate-100 p-4">
        {it.res ? (
          <div role="status" className={`rounded-lg p-3 text-sm ${it.res.estado === 'error' ? 'bg-red-50 text-red-900' : 'bg-emerald-50 text-emerald-900'}`}>
            {it.res.estado === 'error' ? it.res.motivo : it.res.mensaje}
            {it.res.contratoId ? <> <a href={`#/contratos/${it.res.contratoId}`} className="font-semibold underline">Ver la ficha</a></> : null}
          </div>
        ) : null}
        {!bloqueada ? (
          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input type="checkbox" className="size-6 shrink-0" checked={it.incluir} onChange={(e) => incluir(e.target.checked)} />
            Incluir este contrato al guardar
          </label>
        ) : null}
        {sueltos.map((a, i) => <Aviso key={i} a={a} />)}
        <div>
          <label htmlFor={`c${it.id}-comp`} className="text-sm font-medium">Componente</label>
          <select id={`c${it.id}-comp`} disabled={bloqueada} value={it.comp} onChange={(e) => cambiarComp(e.target.value === '' ? '' : Number(e.target.value))} className={campo}>
            <option value="">{comps.length ? 'Sin componente / elegir…' : 'Sin componente'}</option>
            {comps.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
        {GRUPOS.map((g) => (
          <fieldset key={g.titulo} disabled={bloqueada} className="space-y-3">
            <legend className="mb-1 text-sm font-bold text-slate-700">{g.titulo}</legend>
            {g.campos.map(([k, rotulo, tipo]) => {
              const id = `c${it.id}-${k}`
              const mios = avisos.filter((a) => a.campo === k)
              const comun = { id, value: it.ed[k] ?? '', 'aria-invalid': mios.some((a) => a.nivel === 'error') || undefined, 'aria-describedby': mios.length ? `${id}-av` : undefined }
              return (
                <div key={k}>
                  <label htmlFor={id} className="text-sm font-medium">{rotulo}</label>
                  {tipo === 'area' ? (
                    <textarea {...comun} rows={k === 'obligaciones' ? 6 : 3} onChange={(e) => cambiar(k, e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-3" />
                  ) : tipo === 'doc' ? (
                    <select {...comun} onChange={(e) => cambiar(k, e.target.value)} className={campo}>
                      {/* si el valor guardado no es uno de los cuatro, se muestra tal cual (no «CC» mientras se guarda otro) */}
                      {(['CC', 'CE', 'PA', 'TI'].includes(comun.value) ? [] : [comun.value]).map((t) => <option key={`x${t}`} value={t}>{t || 'Elegir…'}</option>)}
                      {['CC', 'CE', 'PA', 'TI'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : (
                    <input {...comun} type={tipo === 'fecha' ? 'date' : 'text'} inputMode={tipo === 'num' ? 'numeric' : undefined} onChange={(e) => cambiar(k, tipo === 'num' ? e.target.value.replace(/\D+/g, '') : e.target.value)} className={campo} />
                  )}
                  {mios.length ? <div id={`${id}-av`} className="mt-1 space-y-0.5">{mios.map((a, i) => <Aviso key={i} a={a} />)}</div> : null}
                </div>
              )
            })}
          </fieldset>
        ))}
      </div>
    </details>
    {puedeQuitar(it) && !bloqueada ? <button type="button" onClick={quitarEste} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
    </div>
  )
}

/** Diálogo propio para confirmar el guardado (no usa los avisos del navegador). */
// NOVEDAD:contratos-actas-inicio — la pantalla de actas usa este mismo diálogo con su propio texto (sin `texto`, sale el de siempre)
export function ConfirmarGuardar({ n, alSeguir, alCancelar, devolverFoco, singular = 'contrato', plural = 'contratos', texto, verbo = 'Guardar', boton = 'Sí, guardar' }: { n: number; alSeguir: () => void; alCancelar: () => void; devolverFoco: React.RefObject<HTMLButtonElement | null>; singular?: string; plural?: string; texto?: string; verbo?: string; boton?: string }) { // NOVEDAD:primer-ingreso-cedula: verbo y boton opcionales
  const ref = useRef<HTMLButtonElement>(null)
  const dialogo = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && alCancelar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [alCancelar])
  // al cerrar, el foco vuelve al botón «Guardar» que abrió el diálogo
  useEffect(() => {
    const boton = devolverFoco.current
    return () => boton?.focus()
  }, [devolverFoco])
  // Tab y Shift+Tab ciclan dentro de los dos botones
  const atrapar = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const bs = Array.from(dialogo.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    if (!bs.length) return
    const primero = bs[0]
    const ultimo = bs[bs.length - 1]
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus() }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus() }
    else if (!dialogo.current?.contains(document.activeElement)) { e.preventDefault(); primero.focus() }
  }
  return (
    <div ref={dialogo} onKeyDown={atrapar} role="dialog" aria-modal="true" aria-labelledby="cg-t" aria-describedby="cg-d" className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
        <h3 id="cg-t" className="text-lg font-bold">¿{verbo} {n} {n === 1 ? singular : plural}?</h3>
        <p id="cg-d" className="text-sm text-slate-700">{texto ?? 'Se creará la ficha de cada contrato y la cuenta pendiente de cada persona (usuario = su cédula, sin ingreso hasta que se active). Los datos que corregiste son los que se guardan.'}</p>
        <div className="grid grid-cols-2 gap-2">
          <button ref={ref} type="button" onClick={alCancelar} className="min-h-12 rounded-xl border border-slate-300 font-medium">Revisar otra vez</button>
          <button type="button" onClick={alSeguir} className="min-h-12 rounded-xl bg-sky-700 font-bold text-white">{boton}</button>
        </div>
      </div>
    </div>
  )
}

export default function Cargar() {
  const [items, setItems] = useState<Item[]>([])
  const [comps, setComps] = useState<Comp[]>([])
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
      setLimite(r.mensaje)
      return
    }
    const nuevos: Item[] = entradas.map((x) => ({ id: ++contador.current, nombre: x.nombre, tamano: x.tamano, leer: x.leer, estado: 'espera', mensaje: '', ed: {}, comp: '', adv: [], yaCargado: false, cuentaExistente: false, incluir: true, tocados: [] }))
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
      setProgreso(`Leyendo el contrato ${antes + i + 1} de ${total.current}…`)
      poner(n.id, { estado: 'leyendo' })
      try {
        const bytes = await n.leer()
        if (bytes.length > MAX_PDF_BYTES) throw new Error('El PDF es demasiado grande (máximo 30 MB).')
        const texto = await textoDePdf(bytes)
        const leg = legibilidad(texto)
        if (leg) {
          poner(n.id, { estado: 'rechazado', mensaje: mensajeDeAnalisis({ ok: false, ilegible: leg === 'ilegible', fragmentado: leg === 'fragmentado' }) })
          continue
        }
        const a = await api<Analisis>('/contratos/analizar', { method: 'POST', body: { texto } })
        if (!a.ok) {
          poner(n.id, { estado: 'rechazado', mensaje: mensajeDeAnalisis(a) })
          continue
        }
        setComps(a.componentes)
        const comp = a.componente?.id ?? (a.componentes.length === 1 ? a.componentes[0].id : '')
        const adv = [...a.advertencias]
        if (a.yaCargado) adv.unshift({ campo: 'numeroContrato', nivel: 'info', mensaje: 'Este contrato ya está cargado: si lo incluyes, no se cambia nada.' })
        if (a.cuentaExistente) adv.unshift({ campo: 'numeroDocumento', nivel: 'info', mensaje: 'Esta cédula ya tiene cuenta: el contrato se agrega a ella.' })
        poner(n.id, { estado: 'listo', ed: editableDe(a.campos), comp, adv, yaCargado: a.yaCargado, cuentaExistente: a.cuentaExistente, incluir: !a.yaCargado })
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
  const conErrores = porGuardar.filter((x) => avisosDe(x, erroresDe(x.ed)).some((a) => a.nivel === 'error'))

  async function guardar() {
    setConfirmar(false)
    setErrorGuardar('')
    setFase('guardando')
    const tandas = particionar(porGuardar, MAX_FILAS)
    let hechos = 0
    for (const t of tandas) {
      setProgreso(`Guardando ${hechos + 1}–${hechos + t.length} de ${porGuardar.length}…`)
      try {
        const r = await api<{ resultados: Resultado[] }>('/contratos/guardar', { method: 'POST', body: { filas: t.map((x) => aFila(x.ed, x.comp)) } })
        for (const res of r.resultados) {
          const it = t[res.indice]
          if (it) poner(it.id, { res, incluir: res.estado === 'error' })
          // NOVEDAD:pdf-guardado-cargas: el PDF viaja SOLO si se desmarcó «No guardar»; el contrato ya quedó guardado pase lo que pase (también si «ya existía»: el PDF distinto es su versión nueva y el idéntico no se repite)
          if (it && guardarPdfOn && it.noGuardar === false && (res.estado === 'creado' || res.estado === 'ya-existia') && res.contratoId) poner(it.id, { pdf: await guardarPdfDe({ tipoCarga: 'contrato', contratoId: res.contratoId, nombre: it.nombre, leer: it.leer }) })
        }
      } catch (err) {
        const m = err instanceof Error ? err.message : 'No se pudo guardar.'
        setErrorGuardar(`${m} Lo que ya se guardó quedó guardado; revisa cada contrato y vuelve a intentarlo.`)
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
        <h2 className="text-xl font-bold sm:text-2xl">Cargar contratos</h2>
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
        <p className="text-sm text-slate-700">Elige el anexo de cada contrato en PDF: una carpeta, un ZIP o los PDF sueltos. Máximo {MAX_PDF_TANDA} contratos por tanda. {guardarPdfOn ? 'Solo se envía el PDF si desmarcas «No guardar»; si lo dejas marcado, solo se lee su texto.' : 'El PDF no se guarda ni sale de tu equipo: solo se lee su texto.'}</p>
        {/* NOVEDAD:contratos-carga: la guía señala solo los tres botones (no toda la sección), para que el cuadro no los tape en pantallas pequeñas */}
        <div data-guia="contratos-origen" className="grid gap-2 sm:grid-cols-3">
          <button ref={botonCarpeta} type="button" disabled={ocupado} onClick={() => carpeta.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50"><FolderOpen aria-hidden className="size-5" />Carpeta</button>
          <button type="button" disabled={ocupado} onClick={() => zip.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileArchive aria-hidden className="size-5" />Archivo ZIP</button>
          <button type="button" disabled={ocupado} onClick={() => pdfs.current?.click()} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50"><FileText aria-hidden className="size-5" />PDF sueltos</button>
        </div>
        <input ref={carpeta} type="file" className="hidden" multiple onChange={elegir} aria-label="Elegir una carpeta con los PDF" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <input ref={zip} type="file" className="hidden" accept=".zip,application/zip" multiple onChange={elegir} aria-label="Elegir un archivo ZIP con los PDF" />
        <input ref={pdfs} type="file" className="hidden" accept=".pdf,application/pdf" multiple onChange={elegir} aria-label="Elegir PDF sueltos" />
        {items.length ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">En esta tanda: {items.length} de {MAX_PDF_TANDA}.</p>
            {/* NOVEDAD:contratos-carga — «Empezar otra tanda» limpia todo para cargar el resto */}
            {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold">Empezar otra tanda</button> : null}
          </div>
        ) : null}
        {limite ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{limite}</p> : null}
        {avisos.map((a, i) => <p key={i} role="status" className="text-sm text-amber-800">{a}</p>)}
      </section>

      <p role="status" aria-live="polite" className={progreso ? 'rounded-xl bg-sky-50 p-3 text-sm text-sky-900' : 'sr-only'}>{progreso}</p>

      {items.length || guardarPdfOn ? (
        <section data-guia="contratos-vista-previa" data-vacio={items.length ? undefined : ''} className="space-y-3 pb-2" aria-busy={ocupado}>
          <h3 className="text-lg font-bold">Vista previa</h3>
          {items.length ? <p className="text-sm text-slate-600">Revisa y corrige lo que haga falta. Lo marcado como «Error» hay que corregirlo para poder guardar.</p> : null}
          {items.map((it) =>
            it.estado === 'listo' ? (
              <Fragment key={it.id}>
              <Tarjeta it={it} comps={comps} bloqueada={ocupado || it.res?.estado === 'creado' || it.res?.estado === 'ya-existia'}
                cambiar={(k, v) => poner(it.id, (x) => ({ ed: { ...x.ed, [k]: v }, tocados: x.tocados.includes(k) ? x.tocados : [...x.tocados, k] }))}
                cambiarComp={(v) => poner(it.id, (x) => ({ comp: v, tocados: x.tocados.includes('componenteTexto') ? x.tocados : [...x.tocados, 'componenteTexto'] }))}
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
              {creados} cargado{creados === 1 ? '' : 's'} · {yaExistian} ya existía{yaExistian === 1 ? '' : 'n'} · {fallidos} con error.{' '}
              {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] font-semibold underline">Empezar otra tanda</button> : null}{' '}
              <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center font-semibold underline">Ver los contratos</a>
            </p>
          ) : null}
          {items.length ? <div data-guia="contratos-guardar" className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 space-y-1 rounded-2xl bg-white p-3 shadow ring-1 ring-black/10 md:bottom-2">
            {conErrores.length ? <p className="text-sm text-red-800">Corrige los errores de {conErrores.length} contrato{conErrores.length === 1 ? '' : 's'} para poder guardar.</p> : null}
            <button ref={botonGuardar} type="button" disabled={ocupado || !porGuardar.length || conErrores.length > 0} onClick={() => setConfirmar(true)} className="min-h-[44px] w-full rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50">
              Guardar {porGuardar.length} contrato{porGuardar.length === 1 ? '' : 's'}
            </button>
          </div> : null}
        </section>
      ) : null}
      {confirmar ? <ConfirmarGuardar n={porGuardar.length} alSeguir={guardar} alCancelar={cancelar} devolverFoco={botonGuardar} /> : null}
    </div>
  )
}
