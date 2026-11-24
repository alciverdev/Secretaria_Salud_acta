import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { FolderOpen, FileArchive, FileText, PencilLine } from 'lucide-react'
import { MAX_PDF_BYTES, MAX_PDF_TANDA, MAX_FILAS_CDP_RP, MENSAJE_SIN_TEXTO_A_MANO, analizarCdp, analizarRp, aplicarCatalogo, combinarConConocido, crucesRpCdp, dudososPorCatalogo, evidenciaPorCampo, esDudoso, mensajeDeAviso, normNumero, particionar, puedeQuitar, quitar, reconciliarZonas, reiniciar, revisarTanda, type Advertencia, type CajaOcr, type CatalogoConocido } from '../../../shared/contratos/index.js'
import { api, ApiError } from '../../lib/api.ts'
import { entradasDe, textoDePdf, type Entrada } from '../../lib/contratos/extraer.ts'
import { leerConOcr, recorteDe } from '../../lib/contratos/ocr.ts'
import GuardarPdf from '../../components/GuardarPdf.tsx'
import { guardarPdfDe } from '../../lib/contratos/guardarPdf.ts'
import { useNovedad } from '../../lib/novedad.ts'
import { ConfirmarGuardar } from './Cargar.tsx'
import { pesos } from '../../lib/contratos/formato.ts'

// NOVEDAD:cdp-carga / rp-carga — cargar certificados de disponibilidad (CDP) o registros presupuestales (RP): elegir (carpeta, ZIP, PDF sueltos o uno a mano) → leer de a uno → vista previa OBLIGATORIA con la confirmación de la persona → guardar de a 5.
// La carga solo COMPLETA lo que falta: lo que ya traen el contrato, el acta y la adición sale de solo lectura con su origen; lo que falta se llena aquí. La lectura es EN TU EQUIPO y de dos formas que alimentan lo mismo:
// el texto normal del PDF y (NOVEDAD:cdp-rp-ocr) la lectura del escaneado de los escaneos; «Automático» usa el texto si es limpio y, si no, la lectura del escaneado. La lectura del escaneado solo SUGIERE: nada se guarda sin que la persona confirme el conjunto.
type Tipo = 'cdp' | 'rp'
type Modo = 'auto' | 'texto' | 'ocr'
interface Conocido { origen: string; rotulo: string; valor?: unknown; oculto?: boolean }
interface Prog { mes: string; anio: string; valor: string }
interface Evid { caja: CajaOcr; recorte: string | null }
/** Lo que el servidor sabe de un NÚMERO (no recibe nada de lo leído del documento). */
interface Consulta { yaCargado: boolean; vacios: string[]; contratosQueLoCitan: number; conocido: Record<string, Conocido>; cdpRespaldo?: { numero: string; bpin: string; mga: string; cuipo: string; vigencia: string } | null }
const CONSULTA_VACIA: Consulta = { yaCargado: false, vacios: [], contratosQueLoCitan: 0, conocido: {}, cdpRespaldo: null }
interface FilaSinAsignar { id: number; numero: string; fecha: string; vigencia?: string; valor?: number | null; cdpNumero?: string; tipo?: string; aviso?: string; diceSerDelContrato?: string }
interface Resultado { indice: number; numero: string; estado: 'creado' | 'ya-existia' | 'error'; motivo?: string; mensaje?: string; revisar?: string[]; asignados?: number; sinAsignar?: boolean; pendienteAsignar?: boolean; completados?: string[] }
interface Item {
  id: number
  nombre: string
  leer: Entrada['leer'] | null
  tamano?: number
  estado: 'espera' | 'leyendo' | 'listo' | 'rechazado'
  mensaje: string
  modo: Modo
  origen: 'texto' | 'ocr' | 'manual'
  confianza?: number
  ed: Record<string, string>
  prog: Prog[]
  adv: Advertencia[]
  conocido: Record<string, Conocido>
  revisar: string[]
  corregidos: { campo: string; leido: string; conocido: string }[]
  dudosos: string[]
  evid: Record<string, Evid>
  yaCargado: boolean
  /** Los datos que el registro ya guardado tiene vacíos (una recarga solo completa esos). */
  vacios: string[]
  citan: number
  incluir: boolean
  confirmado: boolean
  noGuardar?: boolean
  res?: Resultado
  pdf?: { ok: boolean; mensaje: string }
}
type Def = [clave: string, rotulo: string, tipo: 'text' | 'date' | 'num']
const CDP_DEF: Def[] = [['numero', 'Número del CDP', 'num'], ['fecha', 'Fecha del CDP', 'date'], ['valor', 'Valor del CDP (pesos)', 'num'], ['vigencia', 'Vigencia (año)', 'text'], ['rubro', 'Rubro', 'text'], ['bpin', 'BPIN', 'text'], ['mga', 'Producto MGA', 'text'], ['cuipo', 'CUIPO', 'text'], ['proyecto', 'Proyecto', 'text'], ['concepto', 'Concepto', 'text']]
const RP_DEF: Def[] = [['numero', 'Número del RP', 'num'], ['fecha', 'Fecha del RP', 'date'], ['valor', 'Valor del RP (pesos)', 'num'], ['cdpNumero', 'Número del CDP que lo respalda', 'num']]
const RP_EXTRA: Def[] = [['vigencia', 'Vigencia (año)', 'text'], ['rubro', 'Rubro', 'text'], ['bpin', 'BPIN', 'text'], ['mga', 'Producto MGA', 'text'], ['cuipo', 'CUIPO', 'text'], ['contratoNumero', 'Número del contrato (si el RP lo trae)', 'num'], ['adicionNumero', 'Número de la adición (si la trae)', 'num'], ['nit', 'Nit del beneficiario (la cédula)', 'num']]
const REQUERIDOS: Record<Tipo, string[]> = { cdp: ['numero', 'fecha', 'valor'], rp: ['numero', 'fecha', 'valor', 'cdpNumero', 'tipo'] }
const campoCss = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3'
const BOTON_QUITAR = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium text-red-800 underline disabled:opacity-50'
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const TEXTO_MODO: Record<Modo, string> = { auto: 'Automático', texto: 'Texto del PDF', ocr: 'Escaneado (imagen)' }
const COMO_SE_LEYO = { texto: 'Leído del texto del PDF', ocr: 'Leído como escaneado', manual: 'Escrito a mano' } as const

const aTexto = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const edDe = (c: Record<string, unknown>): Record<string, string> => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'programacion' && k !== 'beneficiario').map(([k, v]) => [k, aTexto(v)]))
const progDe = (c: Record<string, unknown>): Prog[] => (Array.isArray(c.programacion) ? (c.programacion as { mes: string; anio: number | null; valor: number }[]).map((p) => ({ mes: p.mes, anio: aTexto(p.anio), valor: aTexto(p.valor) })) : [])
const aFila = (ed: Record<string, string>, prog: Prog[], tipo: Tipo) => ({
  ...ed,
  valor: ed.valor ? Number(ed.valor) : null,
  ...(tipo === 'rp' ? { programacion: prog.filter((p) => p.mes && p.valor).map((p) => ({ mes: p.mes, anio: p.anio ? Number(p.anio) : null, valor: Number(p.valor) })) } : {}),
})
const rotuloDe = (k: string) => [...CDP_DEF, ...RP_DEF, ...RP_EXTRA].find((d) => d[0] === k)?.[1] ?? k
/** Lo que se compara con lo ya cargado, EN LA PANTALLA: los datos de la fila contra lo conocido por número (un monto oculto no se compara aquí; el servidor lo vuelve a comparar al guardar) y, en un RP, contra el CDP que lo respalda. */
function avisosLocales(tipo: Tipo, ed: Record<string, string>, prog: Prog[], conocido: Record<string, Conocido>, respaldo: Consulta['cdpRespaldo']): string[] {
  const fila = aFila(ed, prog, tipo)
  const visibles = Object.fromEntries(Object.entries(conocido).filter(([, c]) => !c.oculto).map(([k, c]) => [k, { valor: c.valor, origen: c.origen }]))
  const mensajes = combinarConConocido(tipo, fila, { campos: visibles, contratos: [] }).avisos.map((a) => mensajeDeAviso(a, true))
  if (tipo === 'rp' && (ed.cdpNumero ?? '').trim()) {
    if (!respaldo) mensajes.push(`El CDP ${ed.cdpNumero} que respalda este RP todavía no está cargado: cárgalo para poder cruzar sus datos.`)
    else mensajes.push(...crucesRpCdp(fila, respaldo).map((a) => a.mensaje))
  }
  return mensajes
}
const faltantesDe = (it: Item, tipo: Tipo) => REQUERIDOS[tipo].filter((k) => !it.conocido[k] && !(it.ed[k] ?? '').trim())
const numeroMalo = (it: Item) => !/^\d{1,12}$/.test((it.ed.numero ?? '').trim())

function Cuadro({ it, k, rotulo, tipoCampo, tipo, cambiar, bloqueada, alSalir }: { it: Item; k: string; rotulo: string; tipoCampo: 'text' | 'date' | 'num'; tipo: Tipo; cambiar: (k: string, v: string) => void; bloqueada: boolean; alSalir?: () => void }) {
  const id = `d${it.id}-${k}`
  const c = it.conocido[k]
  const ev = it.evid[k]
  const vacio = !(it.ed[k] ?? '').trim()
  const falta = REQUERIDOS[tipo].includes(k) && vacio
  const dudoso = !c && !vacio && it.origen === 'ocr' && (it.dudosos.includes(k) || esDudoso(ev?.caja))
  const corr = it.corregidos.find((x) => x.campo === k)
  if (c) {
    const mismo = c.oculto ? false : !vacio && aTexto(c.valor) === it.ed[k]
    return (
      <div className="rounded-lg bg-slate-50 p-2 text-sm">
        <p className="font-medium">{rotulo}</p>
        <p className="break-words">{c.oculto ? 'Ya cargado (el monto solo lo ve quien tiene permiso de montos)' : k === 'valor' ? pesos(Number(c.valor)) : aTexto(c.valor)} <span className="text-slate-600">· {c.rotulo} · solo lectura</span> {mismo ? <span className="font-semibold text-emerald-800">· cuadra con el documento ✓</span> : null}</p>
      </div>
    )
  }
  return (
    <div className={`rounded-lg p-2 ${falta || dudoso ? 'bg-amber-50 ring-2 ring-amber-400' : ''}`}>
      <label htmlFor={id} className="text-sm font-medium">{rotulo}{falta ? ' — falta' : ''}{dudoso ? ' — dudoso, confírmalo' : ''}</label>
      <input id={id} type={tipoCampo === 'date' ? 'date' : 'text'} inputMode={tipoCampo === 'num' ? 'numeric' : undefined} value={it.ed[k] ?? ''} disabled={bloqueada} aria-invalid={falta || undefined}
        onChange={(e) => cambiar(k, tipoCampo === 'num' ? e.target.value.replace(/\D+/g, '') : e.target.value)} onBlur={k === 'numero' || k === 'cdpNumero' ? alSalir : undefined} className={campoCss} />
      {k === 'valor' && it.ed.valor ? <p className="text-sm text-slate-600">{pesos(Number(it.ed.valor))}</p> : null}
      {corr ? <p className="text-sm font-semibold text-amber-900">Corregido por valor conocido: la lectura del escaneado leyó «{corr.leido}»; confirma que «{corr.conocido}» es el correcto.</p> : null}
      {ev?.recorte ? (
        <div className="mt-1 space-y-0.5">
          <img src={ev.recorte} alt={`Recorte de la imagen de donde se leyó: ${rotulo}`} className="max-h-16 max-w-full rounded border border-slate-300 bg-white" />
          <p className="text-xs text-slate-600">Confianza de la lectura: {ev.caja.conf} %{ev.caja.conf < 75 ? ' (baja)' : ''}</p>
        </div>
      ) : it.origen === 'ocr' && !vacio ? <p className="text-xs text-slate-600">Sin recorte de imagen para este dato.</p> : null}
    </div>
  )
}

/** NOVEDAD:cdp-rp-sin-asignar — los CDP o RP cargados cuyo número todavía no trae ningún contrato, acta o adición. Se asignan solos cuando llegue; aquí solo se ven. */
function SinAsignar({ tipo, recarga }: { tipo: Tipo; recarga: number }) {
  const nombre = tipo === 'cdp' ? 'CDP' : 'RP'
  const [lista, setLista] = useState<FilaSinAsignar[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    api<Record<string, (FilaSinAsignar & { sinAsignar: boolean })[]>>(`/contratos/${tipo}`)
      .then((r) => {
        if (!vivo) return
        setLista((r[tipo] ?? []).filter((x) => x.sinAsignar))
        setError('')
      })
      .catch(() => {
        if (vivo) setError(`No se pudo traer la lista de ${nombre} sin asignar. Vuelve a intentarlo más tarde.`)
      })
    return () => {
      vivo = false
    }
  }, [tipo, nombre, recarga])
  return (
    <section data-guia="sin-asignar" aria-labelledby={`sin-asignar-${tipo}`} className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 id={`sin-asignar-${tipo}`} className="text-lg font-bold">{nombre} sin asignar</h3>
      <p className="text-sm text-slate-600">Son los {nombre} cargados cuyo número todavía no trae ningún contrato, acta o adición. Se asignan solos cuando llegue el que lo cite; aquí solo se ven.</p>
      {error ? <p role="alert" className="text-sm text-red-800">{error}</p> : lista === null ? <p role="status" className="text-sm text-slate-600">Cargando…</p> : !lista.length ? <p className="text-sm text-slate-700">No hay {nombre} sin asignar.</p> : (
        <ul className="space-y-2">
          {lista.map((x) => (
            <li key={x.id} className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="break-words font-semibold">{nombre} {x.numero}{x.fecha ? ` · ${x.fecha}` : ''}{x.valor !== undefined && x.valor !== null ? ` · ${pesos(Number(x.valor))}` : ''}</p>
              {x.cdpNumero ? <p className="text-slate-700">Lo respalda el CDP {x.cdpNumero}.</p> : null}
              {x.diceSerDelContrato ? <p className="text-slate-700">El documento dice ser del contrato {x.diceSerDelContrato}, pero ese contrato todavía no cita este número: sigue sin asignar.</p> : null}
              {x.aviso ? <p className="font-semibold text-amber-900">{x.aviso}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default function CargarCdpRp({ tipo }: { tipo: Tipo }) {
  const CDP = tipo === 'cdp'
  const nombre = CDP ? 'CDP' : 'RP'
  const ocrOn = useNovedad('cdp-rp-ocr')
  const guardarPdfOn = useNovedad('pdf-guardado-cargas')
  const [items, setItems] = useState<Item[]>([])
  const [avisos, setAvisos] = useState<string[]>([])
  const [limite, setLimite] = useState('')
  const [fase, setFase] = useState<'libre' | 'leyendo' | 'guardando'>('libre')
  const [progreso, setProgreso] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState('')
  const contador = useRef(0)
  const carpeta = useRef<HTMLInputElement>(null)
  const zip = useRef<HTMLInputElement>(null)
  const pdfs = useRef<HTMLInputElement>(null)
  const botonCarpeta = useRef<HTMLButtonElement>(null)
  const botonGuardar = useRef<HTMLButtonElement>(null)
  const catalogo = useRef<CatalogoConocido | null>(null)
  const pedidos = useRef(new Map<number, number>())
  const lectura = useRef<AbortController | null>(null)
  const sinAsignarOn = useNovedad('cdp-rp-sin-asignar')
  const [recarga, setRecarga] = useState(0)
  const cancelar = useCallback(() => setConfirmar(false), [])
  const ocupado = fase !== 'libre'
  const poner = (id: number, cambio: Partial<Item> | ((it: Item) => Partial<Item>)) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...(typeof cambio === 'function' ? cambio(x) : cambio) } : x)))
  const nuevo = (n: string, leer: Item['leer'], tamano?: number): Item => ({ id: ++contador.current, nombre: n, leer, tamano, estado: 'espera', mensaje: '', modo: 'auto', origen: 'texto', ed: {}, prog: [], adv: [], conocido: {}, revisar: [], corregidos: [], dudosos: [], evid: {}, yaCargado: false, vacios: [], citan: 0, incluir: true, confirmado: false })

  /** Lo que se sabe de un número: SOLO el número (y el del CDP que respalda un RP) viaja al servidor; nada de lo leído del documento sale del equipo hasta que se confirme y se guarde. */
  async function consultar(numero: string, cdpNumero: string): Promise<Consulta & { fallo?: boolean }> {
    try {
      return await api<Consulta>(`/contratos/${tipo}/revisar`, { method: 'POST', body: { numero, ...(cdpNumero ? { cdpNumero } : {}) } })
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 429)) throw err
      return { ...CONSULTA_VACIA, fallo: true }
    }
  }
  /** Valores ya confirmados (BPIN, MGA, CUIPO, rubro, vigencia; sin montos) para corregir por cercanía; se piden una sola vez por tanda. */
  async function catalogoDeTanda(): Promise<CatalogoConocido> {
    if (catalogo.current) return catalogo.current
    try {
      catalogo.current = (await api<{ catalogo: CatalogoConocido }>(`/contratos/${tipo}/catalogo`)).catalogo
    } catch {
      return {}
    }
    return catalogo.current
  }

  /** Una lectura (de cualquiera de las dos fuentes) termina SIEMPRE aquí: el mismo analizador (EN EL NAVEGADOR), el mismo catálogo, los mismos cruces y la misma vista previa. */
  async function recibirTexto(it: Item, texto: string, origen: 'texto' | 'ocr', extra?: { zonas?: Record<string, unknown>; palabras?: Parameters<typeof evidenciaPorCampo>[0]; imagen?: HTMLCanvasElement; confianza?: number }): Promise<void> {
    const a = CDP ? analizarCdp(texto) : analizarRp(texto)
    const cat = await catalogoDeTanda()
    const cc = aplicarCatalogo(a.campos as unknown as Record<string, unknown>, cat)
    let campos = cc.campos
    const dudosos: string[] = []
    if (origen === 'ocr' && extra?.zonas) {
      const r = reconciliarZonas(campos, extra.zonas)
      campos = r.campos
      dudosos.push(...r.dudosos.map((d) => d.campo))
    }
    const adv: Advertencia[] = [...a.advertencias]
    for (const d of dudosos) adv.push({ campo: d, nivel: 'revisar', mensaje: `La zona leída aparte no coincide con el texto completo en «${rotuloDe(d)}»: confírmalo.` })
    // lo leído por la imagen que no está entre los valores ya confirmados (o si todavía no hay ninguno con qué compararlo) queda dudoso: nunca pasa sin aviso
    if (origen === 'ocr') {
      for (const k of dudososPorCatalogo(campos, cat)) {
        if (!dudosos.includes(k)) dudosos.push(k)
        adv.push({ campo: k, nivel: 'revisar', mensaje: `«${rotuloDe(k)}» no está entre los valores ya confirmados: la lectura del escaneado se equivoca a veces en los dígitos; compáralo con el documento.` })
      }
    }
    const evid: Record<string, Evid> = {}
    if (origen === 'ocr' && extra?.palabras && extra.imagen) for (const [k, caja] of Object.entries(evidenciaPorCampo(extra.palabras, campos))) evid[k] = { caja, recorte: recorteDe(extra.imagen, caja) }
    const ed = edDe(campos)
    const prog = progDe(campos)
    const numero = normNumero(ed.numero)
    const c = numero ? await consultar(numero, CDP ? '' : (ed.cdpNumero ?? '')) : { ...CONSULTA_VACIA, fallo: false }
    const conDato = (k: string) => !(ed[k] === undefined || ed[k] === '')
    poner(it.id, {
      estado: 'listo', origen, confianza: extra?.confianza, ed, prog, adv, conocido: c.conocido, revisar: avisosLocales(tipo, ed, prog, c.conocido, c.cdpRespaldo ?? null), corregidos: (cc.corregidos as { campo: string; leido: string; conocido: string }[]) ?? [], dudosos, evid,
      yaCargado: c.yaCargado, vacios: c.vacios, citan: c.contratosQueLoCitan,
      // un número que ya existe solo se incluye de entrada si esta carga le completaría algo que tiene vacío
      incluir: !c.yaCargado || c.vacios.some(conDato),
      mensaje: c.fallo ? 'No se pudo consultar lo ya cargado de este número; se vuelve a revisar al guardar.' : a.sinTexto ? MENSAJE_SIN_TEXTO_A_MANO : '',
    })
  }

  async function leerUno(it: Item, modo: Modo, signal?: AbortSignal) {
    poner(it.id, { estado: 'leyendo', modo, mensaje: '', confirmado: false })
    const analizar = CDP ? analizarCdp : analizarRp
    try {
      const bytes = await it.leer!()
      if (bytes.length > MAX_PDF_BYTES) throw new Error('El PDF es demasiado grande (máximo 30 MB).')
      let texto = ''
      if (modo !== 'ocr') {
        try {
          texto = await textoDePdf(bytes)
        } catch {
          texto = ''
        }
        if (modo === 'texto' || !ocrOn) {
          await recibirTexto(it, texto, 'texto')
          return
        }
        // Automático: si el texto del PDF es limpio (etiqueta clave y número válido) se usa y NO corre la lectura del escaneado; si no, se lee la imagen
        if (analizar(texto).util) {
          await recibirTexto(it, texto, 'texto')
          return
        }
      }
      if (!ocrOn) {
        await recibirTexto(it, texto, 'texto')
        return
      }
      const l = await leerConOcr(bytes, tipo, (t) => setProgreso(`${t} (${it.nombre})`), signal)
      if (modo === 'ocr' && !analizar(l.texto).campos.numero) {
        // «Escaneado» forzado sobre un PDF que ya trae texto limpio: la lectura de la imagen no encontró el número; se usa el texto del PDF en vez de dejar todo vacío
        if (!texto) {
          try {
            texto = await textoDePdf(bytes)
          } catch {
            texto = ''
          }
        }
        if (analizar(texto).util) {
          await recibirTexto(it, texto, 'texto')
          poner(it.id, { mensaje: 'La lectura como escaneado no encontró el número; se usó el texto del PDF, que sí lo trae. Compara con el documento.' })
          return
        }
      }
      await recibirTexto(it, l.texto, 'ocr', { zonas: l.zonas, palabras: l.palabras, imagen: l.imagen, confianza: l.confianza })
      if (!analizar(l.texto).campos.numero && l.confianza < 20) poner(it.id, { mensaje: 'La lectura como escaneado no encontró texto en esta página: llena los datos a mano.' })
    } catch (err) {
      // la lectura falló (o se canceló o pasó el plazo): la captura a mano sigue disponible (no se pierde el documento)
      poner(it.id, { estado: 'listo', origen: 'manual', mensaje: `${err instanceof ApiError || err instanceof Error ? err.message : 'No se pudo leer este PDF.'} ${MENSAJE_SIN_TEXTO_A_MANO}` })
      if (err instanceof ApiError && (err.status === 403 || err.status === 429)) throw err
    }
  }

  async function leerTodos(nuevos: Item[], antes: number) {
    setFase('leyendo')
    const control = new AbortController()
    lectura.current = control
    try {
      for (const [i, n] of nuevos.entries()) {
        if (control.signal.aborted) {
          // lo que no alcanzó a leerse queda para releer o llenar a mano
          for (const resto of nuevos.slice(i)) poner(resto.id, { estado: 'listo', origen: 'manual', mensaje: 'No se leyó porque cancelaste la lectura. Puedes releerlo con «Leer con» o escribirlo a mano.' })
          break
        }
        setProgreso(`Leyendo el ${nombre} ${antes + i + 1} de ${antes + nuevos.length}…`)
        await leerUno(n, 'auto', control.signal)
      }
    } catch {
      /* 403 o 429: se detiene la tanda */
    }
    lectura.current = null
    setProgreso('')
    setFase('libre')
  }

  async function releer(it: Item, modo: Modo) {
    if (!it.leer || ocupado) return
    setFase('leyendo')
    const control = new AbortController()
    lectura.current = control
    try {
      await leerUno(it, modo, control.signal) // al releer la confirmación se quita: hay que volver a revisar lo nuevo
    } catch {
      /* ya quedó el mensaje en el documento */
    }
    lectura.current = null
    setProgreso('')
    setFase('libre')
  }

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!archivos.length || ocupado) return
    setLimite('')
    if (items.length >= MAX_PDF_TANDA) {
      setLimite(`La tanda ya tiene ${items.length} y el máximo es ${MAX_PDF_TANDA}. Carga los ${nombre} en tandas.`)
      return
    }
    // con el tope, los ZIP y archivos que sobran ni se abren
    const { entradas, avisos: av } = await entradasDe(archivos, MAX_PDF_TANDA - items.length)
    setAvisos(av)
    if (!entradas.length) {
      setAvisos([...av, 'No se encontró ningún PDF en lo que elegiste.'])
      return
    }
    const r = revisarTanda(items.length, entradas.length)
    if (!r.ok) {
      setLimite(`Ya tienes ${items.length} y elegiste ${entradas.length} más (${r.total} en total), y el máximo por tanda es ${r.max}. No se agregó ninguno. Carga los ${nombre} en tandas.`)
      return
    }
    const nuevos = entradas.map((x) => nuevo(x.nombre, x.leer, x.tamano))
    setItems((l) => [...l, ...nuevos])
    void leerTodos(nuevos, items.length)
  }

  function aMano() {
    const it = { ...nuevo('Escrito a mano', null), estado: 'listo' as const, origen: 'manual' as const }
    setItems((l) => (l.length >= MAX_PDF_TANDA ? l : [...l, it]))
  }

  function otraTanda() {
    const e = reiniciar()
    setItems(e.items as Item[])
    setAvisos(e.avisos)
    setLimite(e.limite)
    setErrorGuardar(e.errorGuardar)
    setProgreso(e.progreso)
    setConfirmar(false)
    catalogo.current = null
    pedidos.current.clear()
    botonCarpeta.current?.focus()
  }

  // al terminar de escribir el número (o el del CDP que respalda el RP) se vuelve a mirar qué se sabe de él. Solo el número viaja. Una respuesta que llega tarde (ya hay otra más nueva, o el número cambió) se descarta.
  async function refrescar(it: Item) {
    if (numeroMalo(it)) return
    const numero = normNumero(it.ed.numero)
    const cdpNum = CDP ? '' : aTexto(it.ed.cdpNumero).trim()
    const turno = (pedidos.current.get(it.id) ?? 0) + 1
    pedidos.current.set(it.id, turno)
    try {
      const r = await api<Consulta>(`/contratos/${tipo}/revisar`, { method: 'POST', body: { numero, ...(cdpNum ? { cdpNumero: cdpNum } : {}) } })
      if (pedidos.current.get(it.id) !== turno) return
      poner(it.id, (x) => (normNumero(x.ed.numero) !== numero || (!CDP && aTexto(x.ed.cdpNumero).trim() !== cdpNum) ? {} : { conocido: r.conocido, vacios: r.vacios, revisar: avisosLocales(tipo, x.ed, x.prog, r.conocido, r.cdpRespaldo ?? null), yaCargado: r.yaCargado, citan: r.contratosQueLoCitan, confirmado: false }))
    } catch {
      /* el servidor lo vuelve a revisar al guardar */
    }
  }

  const listos = items.filter((x) => x.estado === 'listo')
  const porGuardar = listos.filter((x) => x.incluir && !x.res)
  const conProblemas = porGuardar.filter((x) => numeroMalo(x) || faltantesDe(x, tipo).length > 0)
  const sinConfirmar = porGuardar.filter((x) => !x.confirmado)

  async function guardar() {
    setConfirmar(false)
    setErrorGuardar('')
    setFase('guardando')
    let hechos = 0
    for (const t of particionar(porGuardar, MAX_FILAS_CDP_RP)) {
      setProgreso(`Guardando ${hechos + 1}–${hechos + t.length} de ${porGuardar.length}…`)
      try {
        const r = await api<{ resultados: Resultado[] }>(`/contratos/${tipo}/guardar`, { method: 'POST', body: { filas: t.map((x) => aFila(x.ed, x.prog, tipo)) } })
        for (const res of r.resultados) {
          const it = t[res.indice]
          if (!it) continue
          // quedó guardado pero sin terminar de asignar: se deja para volver a guardarlo (el mismo número no se duplica y la asignación se completa)
          poner(it.id, res.pendienteAsignar ? { res: undefined, incluir: true, mensaje: res.mensaje } : { res, incluir: res.estado === 'error' })
          // el PDF viaja SOLO si se desmarcó «No guardar»; el registro ya quedó guardado pase lo que pase
          if (guardarPdfOn && it.leer && it.noGuardar === false && (res.estado === 'creado' || res.estado === 'ya-existia')) poner(it.id, { pdf: await guardarPdfDe({ tipoCarga: tipo, referencia: normNumero(it.ed.numero), nombre: it.nombre, leer: it.leer }) })
        }
      } catch (err) {
        setErrorGuardar(`${err instanceof Error ? err.message : 'No se pudo guardar.'} Lo que ya se guardó quedó guardado; revisa cada ${nombre} y vuelve a intentarlo.`)
        break
      }
      hechos += t.length
    }
    setProgreso('')
    setFase('libre')
    setRecarga((n) => n + 1)
  }

  const creados = items.filter((x) => x.res?.estado === 'creado').length
  const yaExistian = items.filter((x) => x.res?.estado === 'ya-existia').length
  const fallidos = items.filter((x) => x.res?.estado === 'error').length
  const cambiar = (it: Item, k: string, v: string) => {
    if (k === 'numero' || k === 'cdpNumero') pedidos.current.set(it.id, (pedidos.current.get(it.id) ?? 0) + 1) // lo que estaba consultándose ya no vale
    poner(it.id, (x) => ({ ed: { ...x.ed, [k]: v }, confirmado: false, ...(x.res?.estado === 'error' ? { res: undefined, incluir: true } : {}) }))
  }
  const BOTON = 'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-700 px-4 font-semibold text-sky-900 disabled:opacity-50'
  const defs = CDP ? CDP_DEF : RP_DEF

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center text-sky-800 underline">← Contratos</a>
        <h2 className="text-xl font-bold sm:text-2xl">Cargar {nombre}</h2>
      </div>
      <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
        <p className="text-sm text-slate-700">Elige el {nombre} en PDF: una carpeta, un ZIP, PDF sueltos (hasta {MAX_PDF_TANDA} por tanda) o escríbelo a mano. {CDP ? 'Un CDP puede ser de varios contratistas.' : 'Un RP es de una sola persona.'} El {nombre} se asigna solo a los contratos, actas y adiciones que ya traen su número. La lectura se hace en tu equipo: {ocrOn ? 'del texto del PDF y, si es una imagen escaneada, como escaneado; ' : ''}nada sale a servicios externos. Lo que ya se cargó no se pide otra vez: solo llenas lo que falta, y confirmas cada documento antes de guardar.</p>
        <div className="grid gap-2 sm:grid-cols-4">
          {CDP ? (
            <button ref={botonCarpeta} data-guia="cdp-origen" type="button" disabled={ocupado} onClick={() => carpeta.current?.click()} className={BOTON}><FolderOpen aria-hidden className="size-5" />Carpeta</button>
          ) : (
            <button ref={botonCarpeta} data-guia="rp-origen" type="button" disabled={ocupado} onClick={() => carpeta.current?.click()} className={BOTON}><FolderOpen aria-hidden className="size-5" />Carpeta</button>
          )}
          <button type="button" disabled={ocupado} onClick={() => zip.current?.click()} className={BOTON}><FileArchive aria-hidden className="size-5" />Archivo ZIP</button>
          <button type="button" disabled={ocupado} onClick={() => pdfs.current?.click()} className={BOTON}><FileText aria-hidden className="size-5" />PDF sueltos</button>
          <button type="button" disabled={ocupado || items.length >= MAX_PDF_TANDA} onClick={aMano} className={BOTON}><PencilLine aria-hidden className="size-5" />Escribir a mano</button>
        </div>
        <input ref={carpeta} type="file" className="hidden" multiple onChange={elegir} aria-label={`Elegir una carpeta con los ${nombre} en PDF`} {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} />
        <input ref={zip} type="file" className="hidden" accept=".zip,application/zip" multiple onChange={elegir} aria-label={`Elegir un archivo ZIP con los ${nombre}`} />
        <input ref={pdfs} type="file" className="hidden" accept=".pdf,application/pdf" multiple onChange={elegir} aria-label={`Elegir ${nombre} en PDF sueltos`} />
        {items.length ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">En esta tanda: {items.length} de {MAX_PDF_TANDA}.</p>
            {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold">Empezar otra tanda</button> : null}
          </div>
        ) : null}
        {limite ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{limite}</p> : null}
        {avisos.map((a, i) => <p key={i} role="status" className="text-sm text-amber-800">{a}</p>)}
      </section>

      <div className={progreso ? 'flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900' : 'sr-only'}>
        <p role="status" aria-live="polite">{progreso}</p>
        {fase === 'leyendo' ? <button type="button" onClick={() => lectura.current?.abort()} className="min-h-[44px] min-w-[44px] rounded-xl border border-sky-700 px-4 font-semibold text-sky-900">Cancelar la lectura</button> : null}
      </div>

      <section className="space-y-3 pb-2" aria-busy={ocupado}>
        {CDP ? <h3 data-guia="cdp-vista-previa" data-vacio={items.length ? undefined : ''} className="text-lg font-bold">Vista previa</h3> : <h3 data-guia="rp-vista-previa" data-vacio={items.length ? undefined : ''} className="text-lg font-bold">Vista previa</h3>}
        {!items.length ? <p className="rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-black/5">Aquí aparece cada {nombre} leído, con lo que ya se sabe de él y solo lo que falta por llenar. Elige arriba los documentos.</p> : <p className="text-sm text-slate-600">Los campos resaltados en ámbar faltan o son dudosos. Lo ya cargado sale de solo lectura. Marca «Revisé los datos» en cada documento para poder guardar.</p>}
        {items.map((it) => {
          if (it.estado !== 'listo') {
            return (
              <div key={it.id} className={`rounded-2xl p-4 text-sm ring-1 ${it.estado === 'rechazado' ? 'bg-red-50 text-red-900 ring-red-200' : 'bg-white text-slate-700 ring-black/5'}`}>
                <p className="break-words font-semibold">{it.nombre}</p>
                <p>{it.estado === 'rechazado' ? it.mensaje : it.estado === 'leyendo' ? 'Leyendo…' : 'En espera.'}</p>
                {puedeQuitar(it) && !ocupado ? <button type="button" onClick={() => setItems((l) => quitar(l, it.id))} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
              </div>
            )
          }
          const bloqueada = ocupado || it.res?.estado === 'creado' || it.res?.estado === 'ya-existia'
          const falta = faltantesDe(it, tipo)
          const suma = it.prog.reduce((s, p) => s + (Number(p.valor) || 0), 0)
          const valorRp = it.conocido.valor?.oculto ? null : Number(it.conocido.valor?.valor ?? it.ed.valor) || null
          return (
            <Fragment key={it.id}>
              <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="break-words font-semibold">{nombre} {it.ed.numero || 'sin número'} · {it.nombre}</p>
                  <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="size-6" checked={it.incluir} disabled={bloqueada} onChange={(e) => poner(it.id, { incluir: e.target.checked })} />Incluir</label>
                </div>
                <p className="text-sm text-slate-700"><strong>{COMO_SE_LEYO[it.origen]}</strong>{it.origen === 'ocr' && it.confianza !== undefined ? ` (confianza media ${it.confianza} %)` : ''}.
                  {it.leer && ocrOn ? (
                    <label className="ml-2 inline-flex items-center gap-2">Leer con
                      <select data-guia="ocr-modo" aria-label={`Cómo leer ${it.nombre}`} value={it.modo} disabled={bloqueada} onChange={(e) => void releer(it, e.target.value as Modo)} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2">
                        {(Object.keys(TEXTO_MODO) as Modo[]).map((m) => <option key={m} value={m}>{TEXTO_MODO[m]}</option>)}
                      </select>
                    </label>
                  ) : null}
                </p>
                {it.mensaje ? <p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{it.mensaje}</p> : null}
                {it.yaCargado ? <p className="text-sm text-sky-900">Este {nombre} ya está cargado: si lo incluyes solo se completa lo que le falta{it.vacios.length ? '' : ' (hoy no le falta nada, así que no cambiaría nada)'}; lo ya guardado nunca se sobrescribe (el PDF, si lo guardas, queda como versión).</p> : null}
                <p className="text-sm text-slate-700">{it.citan ? `Se asignará a ${it.citan} contrato${it.citan === 1 ? '' : 's'} que ya traen este número.` : 'Ningún contrato, acta o adición trae todavía este número: quedará «sin asignar» y se asignará solo cuando llegue.'}</p>
                {it.revisar.map((r, i) => <p key={i} className="text-sm font-semibold text-amber-900">{r}</p>)}
                {it.adv.filter((a) => a.nivel === 'revisar').map((a, i) => <p key={`a${i}`} className="text-sm text-amber-900"><strong>Revisar:</strong> {a.mensaje}</p>)}
                <div className="grid gap-3 sm:grid-cols-2">
                  {defs.map(([k, r, t]) => <Cuadro key={k} it={it} k={k} rotulo={r} tipoCampo={t} tipo={tipo} cambiar={(kk, v) => cambiar(it, kk, v)} bloqueada={bloqueada} alSalir={() => void refrescar(it)} />)}
                  {!CDP ? (
                    it.conocido.tipo ? (
                      <div className="rounded-lg bg-slate-50 p-2 text-sm"><p className="font-medium">Tipo de RP</p><p>{it.conocido.tipo.valor === 'inicial' ? 'Inicial' : 'Adicional'} <span className="text-slate-600">· {it.conocido.tipo.rotulo} · solo lectura</span></p></div>
                    ) : (
                      <div className={`rounded-lg p-2 ${!it.ed.tipo ? 'bg-amber-50 ring-2 ring-amber-400' : ''}`}>
                        <label htmlFor={`d${it.id}-tipo`} className="text-sm font-medium">Tipo de RP{!it.ed.tipo ? ' — falta' : ''}</label>
                        <select id={`d${it.id}-tipo`} value={it.ed.tipo ?? ''} disabled={bloqueada} onChange={(e) => cambiar(it, 'tipo', e.target.value)} className={campoCss}>
                          <option value="">Elige…</option><option value="inicial">Inicial</option><option value="adicional">Adicional</option>
                        </select>
                      </div>
                    )
                  ) : null}
                </div>
                <fieldset disabled={bloqueada} className="space-y-3">
                  <legend className="mb-1 text-sm font-bold text-slate-700">{CDP ? 'Para completar (lo que nunca se llenó)' : 'Códigos y datos para asociar'}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(CDP ? [] : RP_EXTRA).map(([k, r, t]) => <Cuadro key={k} it={it} k={k} rotulo={r} tipoCampo={t} tipo={tipo} cambiar={(kk, v) => cambiar(it, kk, v)} bloqueada={bloqueada} />)}
                  </div>
                </fieldset>
                {!CDP ? (
                  <fieldset disabled={bloqueada} className="space-y-2">
                    <legend className="text-sm font-bold text-slate-700">Programación presupuestal (mes a mes)</legend>
                    {it.prog.map((p, i) => (
                      <div key={i} className="grid grid-cols-[1fr_5rem_1fr_auto] items-end gap-2">
                        <select aria-label={`Mes ${i + 1}`} value={p.mes} onChange={(e) => poner(it.id, (x) => ({ prog: x.prog.map((q, j) => (j === i ? { ...q, mes: e.target.value } : q)), confirmado: false }))} className={campoCss}><option value="">Mes…</option>{MESES.map((m) => <option key={m} value={m}>{m}</option>)}</select>
                        <input aria-label={`Año ${i + 1}`} inputMode="numeric" placeholder="Año" value={p.anio} onChange={(e) => poner(it.id, (x) => ({ prog: x.prog.map((q, j) => (j === i ? { ...q, anio: e.target.value.replace(/\D+/g, '').slice(0, 4) } : q)), confirmado: false }))} className={campoCss} />
                        <input aria-label={`Valor ${i + 1}`} inputMode="numeric" placeholder="Valor" value={p.valor} onChange={(e) => poner(it.id, (x) => ({ prog: x.prog.map((q, j) => (j === i ? { ...q, valor: e.target.value.replace(/\D+/g, '') } : q)), confirmado: false }))} className={campoCss} />
                        <button type="button" aria-label={`Quitar el mes ${i + 1}`} onClick={() => poner(it.id, (x) => ({ prog: x.prog.filter((_, j) => j !== i), confirmado: false }))} className={BOTON_QUITAR}>Quitar</button>
                      </div>
                    ))}
                    <button type="button" onClick={() => poner(it.id, (x) => ({ prog: [...x.prog, { mes: '', anio: '', valor: '' }], confirmado: false }))} className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold">Agregar un mes</button>
                    {it.prog.length ? <p className={`text-sm ${valorRp !== null && suma !== valorRp ? 'font-semibold text-amber-900' : 'text-slate-600'}`}>Suma: {pesos(suma)}{valorRp !== null ? (suma === valorRp ? ' · cuadra con el valor del RP ✓' : ` · Revisar: no suma el valor del RP (${pesos(valorRp)})`) : ''}</p> : null}
                  </fieldset>
                ) : null}
                {falta.length ? <p role="alert" className="text-sm font-semibold text-red-800">Falta llenar: {falta.join(', ')}.</p> : null}
                {numeroMalo(it) ? <p role="alert" className="text-sm font-semibold text-red-800">El número lleva solo dígitos (hasta 12).</p> : null}
                {it.res?.estado === 'error' ? <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-900">{it.res.motivo}</p> : null}
                {it.res && it.res.estado !== 'error' ? <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-900">{it.res.mensaje}</p> : null}
                {it.res?.revisar?.map((r, i) => <p key={i} className="text-sm font-semibold text-amber-900">{r}</p>)}
                {!it.res ? (
                  <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-6" checked={it.confirmado} disabled={bloqueada} onChange={(e) => poner(it.id, { confirmado: e.target.checked })} />Revisé los datos y son correctos</label>
                ) : null}
                {puedeQuitar(it) && !bloqueada ? <button type="button" onClick={() => setItems((l) => quitar(l, it.id))} className={BOTON_QUITAR}>Quitar de la tanda</button> : null}
              </div>
              {!it.res && it.incluir && it.leer ? <GuardarPdf tamano={it.tamano} noGuardar={it.noGuardar !== false} cambiar={(v) => poner(it.id, { noGuardar: v })} bloqueada={ocupado} /> : null}
              {it.pdf ? <p role="status" className={`rounded-lg p-3 text-sm ${it.pdf.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>{it.pdf.ok ? it.pdf.mensaje : `El PDF no se guardó (${it.pdf.mensaje}) pero lo demás quedó guardado.`}</p> : null}
            </Fragment>
          )
        })}
        {errorGuardar ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{errorGuardar}</p> : null}
        {creados + yaExistian + fallidos > 0 ? (
          <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            {creados} cargado{creados === 1 ? '' : 's'} · {yaExistian} ya existía{yaExistian === 1 ? '' : 'n'} · {fallidos} con error.{' '}
            {!ocupado ? <button type="button" onClick={otraTanda} className="min-h-[44px] min-w-[44px] font-semibold underline">Empezar otra tanda</button> : null}{' '}
            <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center font-semibold underline">Ver los contratos</a>
          </p>
        ) : null}
        {items.length ? (
          <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 space-y-1 rounded-2xl bg-white p-3 shadow ring-1 ring-black/10 md:bottom-2">
            {conProblemas.length ? <p className="text-sm text-red-800">Completa lo que falta en {conProblemas.length} documento{conProblemas.length === 1 ? '' : 's'} para poder guardar.</p> : null}
            {!conProblemas.length && sinConfirmar.length ? <p className="text-sm text-amber-900">Marca «Revisé los datos» en {sinConfirmar.length} documento{sinConfirmar.length === 1 ? '' : 's'}: nada se guarda sin tu confirmación.</p> : null}
            <button ref={botonGuardar} type="button" disabled={ocupado || !porGuardar.length || conProblemas.length > 0 || sinConfirmar.length > 0} onClick={() => setConfirmar(true)} className="min-h-[44px] w-full rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-50">
              Guardar {porGuardar.length} {nombre}
            </button>
          </div>
        ) : null}
      </section>
      {sinAsignarOn ? <SinAsignar tipo={tipo} recarga={recarga} /> : null}
      {confirmar ? <ConfirmarGuardar n={porGuardar.length} singular={nombre} plural={nombre} texto={`Cada ${nombre} se asigna a los contratos que ya traen su número; lo ya cargado se conserva y no se sobrescribe nada. Los datos que confirmaste son los que se guardan.`} alSeguir={guardar} alCancelar={cancelar} devolverFoco={botonGuardar} /> : null}
    </div>
  )
}

