// NOVEDAD:cdp-rp-ocr — lectura como escaneado de un CDP o un RP escaneado, EN EL NAVEGADOR: nada sale del equipo (ni la imagen ni el texto van a terceros).
// El motor (tesseract.js), su núcleo WebAssembly y los datos del idioma español se sirven desde la propia app (public/modelos/texto), sin depender de ningún CDN.
// Pasos: pdfjs dibuja la página a escala 3 → escala de grises, contraste y umbral → tesseract (spa) → se lee TODO el texto y, aparte, las ZONAS ancladas por etiqueta (número, fecha, valor, nit, CDP) con lista blanca
// de caracteres; si lo leído no pasa la validación, se reintenta con otra escala. La lectura del escaneado solo SUGIERE: la pantalla muestra el recorte de la imagen de cada campo y la persona confirma.
import { Capacitor } from '@capacitor/core'
import { ZONAS, analizarCdp, analizarRp, valorDeZona, zonaTrasEtiqueta, type PalabraOcr } from '../../../shared/contratos/index.js'
import { API } from '../api.ts'

const MODELOS = `${Capacitor.isNativePlatform() ? API : ''}/modelos/`
export const ESCALAS_OCR = [3, 4]
/** Lo máximo que se espera por UN documento (las dos escalas y las zonas); pasado ese plazo se corta y la persona lo llena a mano o lo relee. */
export const MAX_MS_OCR = 120_000

export interface LecturaOcr {
  texto: string
  palabras: PalabraOcr[]
  confianza: number
  escala: number
  /** La página en gris, tal como se vio, para recortar de dónde salió cada campo. */
  imagen: HTMLCanvasElement
  /** Lo que leyó cada zona anclada por etiqueta (ya convertido), por campo. */
  zonas: Record<string, string | number | null>
}

type Worker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>

/** Gris + contraste + umbral (Otsu): deja el texto negro sobre blanco, que es lo que mejor lee el motor. */
export function preprocesar(origen: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = origen.width
  c.height = origen.height
  const g = c.getContext('2d')!
  g.drawImage(origen, 0, 0)
  const img = g.getImageData(0, 0, c.width, c.height)
  const d = img.data
  const hist = new Array<number>(256).fill(0)
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!)
    d[i] = d[i + 1] = d[i + 2] = y
    hist[y]!++
  }
  const total = d.length / 4
  let suma = 0
  for (let t = 0; t < 256; t++) suma += t * hist[t]!
  let sumaB = 0
  let pesoB = 0
  let mejor = 0
  let umbral = 128
  for (let t = 0; t < 256; t++) {
    pesoB += hist[t]!
    if (!pesoB) continue
    const pesoF = total - pesoB
    if (!pesoF) break
    sumaB += t * hist[t]!
    const varianza = pesoB * pesoF * (sumaB / pesoB - (suma - sumaB) / pesoF) ** 2
    if (varianza > mejor) {
      mejor = varianza
      umbral = t
    }
  }
  const corte = Math.min(220, Math.max(90, umbral + 8))
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = d[i]! > corte ? 255 : 0
  g.putImageData(img, 0, 0)
  return c
}

async function paginaComoLienzo(bytes: Uint8Array, escala: number): Promise<HTMLCanvasElement> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise
  try {
    const p = await pdf.getPage(1) // los CDP y los RP son de una página
    const v1 = p.getViewport({ scale: 1 })
    const viewport = p.getViewport({ scale: Math.min(escala, 4200 / Math.max(v1.width, v1.height)) })
    const c = document.createElement('canvas')
    c.width = Math.round(viewport.width)
    c.height = Math.round(viewport.height)
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    await p.render({ canvasContext: g, viewport }).promise
    return c
  } finally {
    void pdf.destroy()
  }
}

const palabrasDe = (data: { words?: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }> }): PalabraOcr[] =>
  (data.words ?? []).map((w) => ({ texto: w.text, conf: w.confidence, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }))

async function nuevoTrabajador(): Promise<Worker> {
  const { createWorker } = await import('tesseract.js')
  return createWorker('spa', 1, { workerPath: MODELOS + 'texto/worker.min.js', corePath: MODELOS + 'texto/', langPath: MODELOS + 'texto/', gzip: true })
}

/** Lee la zona a la derecha de cada etiqueta, aparte y con solo los caracteres que caben en ese campo (dígitos, punto, coma y $; las fechas, además, letras). */
async function leerZonas(w: Worker, proc: HTMLCanvasElement, palabras: PalabraOcr[], tipo: 'cdp' | 'rp'): Promise<Record<string, string | number | null>> {
  const salida: Record<string, string | number | null> = {}
  for (const z of ZONAS[tipo]) {
    let rect = null
    for (const e of z.etiquetas) {
      rect = zonaTrasEtiqueta(palabras, e, proc.width)
      if (rect) break
    }
    if (!rect) continue
    const lista = z.tipo === 'fecha' ? '0123456789/.- abcdefghijklmnopqrstuvwxyzáéíóúABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789.,$ '
    await w.setParameters({ tessedit_char_whitelist: lista })
    const { data } = await w.recognize(proc, { rectangle: { left: Math.round(rect.x0), top: Math.round(rect.y0), width: Math.max(10, Math.round(rect.x1 - rect.x0)), height: Math.max(10, Math.round(rect.y1 - rect.y0)) } })
    const valor = valorDeZona(z.tipo, data.text)
    salida[z.campo] = valor
  }
  await w.setParameters({ tessedit_char_whitelist: '' })
  return salida
}

/**
 * Lee la primera página como escaneado. Reintenta con la otra escala si el texto no pasa la validación (etiqueta clave y número). Devuelve el mejor intento (el de más confianza si ninguno valida).
 * `avance` recibe lo que se está haciendo, para decirlo en pantalla.
 */
export async function leerConOcr(bytes: Uint8Array, tipo: 'cdp' | 'rp', avance: (t: string) => void = () => {}, signal?: AbortSignal): Promise<LecturaOcr> {
  if (signal?.aborted) throw new Error('Cancelaste la lectura.')
  avance('Preparando el lector de texto…')
  const w = await nuevoTrabajador()
  // plazo y cancelación: al vencer el plazo o al cancelar, el lector se detiene y esta lectura falla con un mensaje claro (el documento queda para llenarlo a mano o releerlo)
  let corte: (e: Error) => void = () => {}
  const interrupcion = new Promise<never>((_, no) => {
    corte = no
  })
  interrupcion.catch(() => {})
  const reloj = setTimeout(() => {
    corte(new Error('La lectura como escaneado tardó demasiado y se detuvo.'))
    void w.terminate()
  }, MAX_MS_OCR)
  const alCancelar = () => {
    corte(new Error('Cancelaste la lectura.'))
    void w.terminate()
  }
  signal?.addEventListener('abort', alCancelar)
  const hasta = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, interrupcion])
  try {
    let mejor: LecturaOcr | null = null
    for (const escala of ESCALAS_OCR) {
      avance(`Leyendo la imagen (escala ${escala})…`)
      const original = await hasta(paginaComoLienzo(bytes, escala))
      const proc = preprocesar(original)
      const { data } = await hasta(w.recognize(proc))
      const palabras = palabrasDe(data as never)
      const lectura: LecturaOcr = { texto: data.text, palabras, confianza: Math.round(data.confidence), escala, imagen: original, zonas: {} }
      if (!mejor || lectura.confianza > mejor.confianza) mejor = lectura
      const a = tipo === 'cdp' ? analizarCdp(data.text) : analizarRp(data.text)
      if (a.util && a.campos.valor !== null) {
        avance('Leyendo por zonas…')
        lectura.zonas = await hasta(leerZonas(w, proc, palabras, tipo))
        return lectura
      }
    }
    if (mejor) {
      avance('Leyendo por zonas…')
      mejor.zonas = await hasta(leerZonas(w, preprocesar(mejor.imagen), mejor.palabras, tipo))
    }
    return mejor!
  } finally {
    clearTimeout(reloj)
    signal?.removeEventListener('abort', alCancelar)
    await w.terminate().catch(() => {})
  }
}

/** El recorte de la imagen de donde salió un campo, como dirección de imagen (con un margen); null si no hay caja. */
export function recorteDe(imagen: HTMLCanvasElement, caja: { x0: number; y0: number; x1: number; y1: number }, margen = 6): string | null {
  const x = Math.max(0, Math.floor(caja.x0 - margen))
  const y = Math.max(0, Math.floor(caja.y0 - margen))
  const w = Math.min(imagen.width - x, Math.ceil(caja.x1 - caja.x0 + margen * 2))
  const h = Math.min(imagen.height - y, Math.ceil(caja.y1 - caja.y0 + margen * 2))
  if (w < 4 || h < 4) return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(imagen, x, y, w, h, 0, 0, w, h)
  return c.toDataURL('image/jpeg', 0.8)
}
