// Análisis de identidad en el propio dispositivo, con modelos abiertos que sirve la misma app (public/modelos): nada sale a terceros.
//   - PDF de la cédula: se lee su texto (pdf.js); si es una imagen escaneada, se lee con reconocimiento de texto (Tesseract).
//   - Rostros: se encuentra la cara y se saca su huella facial de 128 números (face-api). Comparar huellas dice qué tan parecidas son.
//   - Fondo: se separa a la persona del fondo (MediaPipe) para ponerlo blanco o revisar que ya lo sea.
// Las librerías se cargan solo al llegar a este paso (no pesan en el resto de la app).
import { Capacitor } from '@capacitor/core'
import { API } from '../api.ts'

/** Dónde están los modelos: en la web, la misma dirección; en la app móvil, el servidor del cliente. */
const MODELOS = `${Capacitor.isNativePlatform() ? API : ''}/modelos/`

type FaceApi = typeof import('@vladmandic/face-api')
let rostrosListos: Promise<FaceApi> | null = null
function cargarRostros() {
  rostrosListos ??= (async () => {
    const faceapi = await import('@vladmandic/face-api')
    await (faceapi.tf as unknown as { ready: () => Promise<void> }).ready()
    await faceapi.nets.ssdMobilenetv1.loadFromUri(MODELOS + 'rostros')
    await faceapi.nets.faceLandmark68Net.loadFromUri(MODELOS + 'rostros')
    await faceapi.nets.faceRecognitionNet.loadFromUri(MODELOS + 'rostros')
    return faceapi
  })().catch((e) => {
    rostrosListos = null
    throw e
  })
  return rostrosListos
}

export interface Rostro {
  huella: number[]
  caja: { x: number; y: number; width: number; height: number }
}

/** Todos los rostros de una imagen, del más grande al más pequeño. */
export async function rostros(img: HTMLCanvasElement): Promise<Rostro[]> {
  const faceapi = await cargarRostros()
  const r = await faceapi.detectAllFaces(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 })).withFaceLandmarks().withFaceDescriptors()
  return r
    .map((d) => ({ huella: Array.from(d.descriptor), caja: { x: d.detection.box.x, y: d.detection.box.y, width: d.detection.box.width, height: d.detection.box.height } }))
    .sort((a, b) => b.caja.width * b.caja.height - a.caja.width * a.caja.height)
}

/** Recorte de una zona (con margen) como JPG en base64, sin el prefijo data:. */
export function recorte(img: HTMLCanvasElement, caja: Rostro['caja'], lado = 320) {
  const m = 0.35
  const x = Math.max(0, caja.x - caja.width * m)
  const y = Math.max(0, caja.y - caja.height * m)
  const w = Math.min(img.width - x, caja.width * (1 + 2 * m))
  const h = Math.min(img.height - y, caja.height * (1 + 2 * m))
  const c = document.createElement('canvas')
  const esc = lado / Math.max(w, h)
  c.width = Math.round(w * esc)
  c.height = Math.round(h * esc)
  c.getContext('2d')!.drawImage(img, x, y, w, h, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85).split(',')[1]
}

// ---------------- cédula en PDF ----------------
/** Errores de lectura típicos (O→0, l→1, B→8…) antes de buscar el número. */
const soloNumeros = (t: string) =>
  t
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/B/g, '8')
    .replace(/S/g, '5')
    .replace(/\D/g, '')

export interface ResultadoCedula {
  numeroCoincide: boolean
  metodo: 'texto' | 'ocr' | 'ninguno'
  huella: number[] | null
  cara: string | null
  paginas: number
}

export async function analizarCedula(archivo: File, cedula: string, avance: (paso: string) => void): Promise<ResultadoCedula> {
  avance('Abriendo el PDF…')
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  let pdf
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise
  } catch {
    throw new Error('No se pudo abrir el PDF. Revisa que no tenga contraseña y que no esté dañado.')
  }
  const total = Math.min(pdf.numPages, 4)
  const paginas: HTMLCanvasElement[] = []
  let texto = ''
  for (let i = 1; i <= total; i++) {
    const p = await pdf.getPage(i)
    texto += ' ' + (await p.getTextContent()).items.map((it) => ('str' in it ? it.str : '')).join(' ')
    const v1 = p.getViewport({ scale: 1 })
    const viewport = p.getViewport({ scale: Math.min(2.5, 2000 / Math.max(v1.width, v1.height)) })
    const c = document.createElement('canvas')
    c.width = Math.round(viewport.width)
    c.height = Math.round(viewport.height)
    await p.render({ canvasContext: c.getContext('2d')!, viewport }).promise
    paginas.push(c)
  }

  // 1) el número: primero el texto del PDF; si no está (cédula escaneada), se lee de la imagen
  let metodo: ResultadoCedula['metodo'] = 'ninguno'
  if (soloNumeros(texto).includes(cedula)) metodo = 'texto'
  else {
    avance('Leyendo el número de la cédula…')
    const { createWorker } = await import('tesseract.js')
    const worker = await createWorker('eng', 1, { workerPath: MODELOS + 'texto/worker.min.js', corePath: MODELOS + 'texto/', langPath: MODELOS + 'texto/', gzip: true })
    try {
      for (const c of paginas) {
        const { data } = await worker.recognize(c)
        if (soloNumeros(data.text).includes(cedula)) {
          metodo = 'ocr'
          break
        }
      }
    } finally {
      await worker.terminate()
    }
  }

  // 2) la cara de la cédula: el rostro más grande de todas las páginas
  avance('Buscando la cara en la cédula…')
  let mejor: { r: Rostro; c: HTMLCanvasElement } | null = null
  for (const c of paginas) {
    const r = (await rostros(c))[0]
    if (r && (!mejor || r.caja.width * r.caja.height > mejor.r.caja.width * mejor.r.caja.height)) mejor = { r, c }
  }
  return { numeroCoincide: metodo !== 'ninguno', metodo, huella: mejor?.r.huella ?? null, cara: mejor ? recorte(mejor.c, mejor.r.caja) : null, paginas: pdf.numPages }
}

// ---------------- foto con fondo blanco ----------------
type Segmentador = import('@mediapipe/tasks-vision').ImageSegmenter
let segListo: Promise<Segmentador> | null = null
function cargarSegmentador() {
  segListo ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(MODELOS + 'fondo')
    return ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODELOS + 'fondo/selfie_segmenter.tflite', delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    })
  })().catch((e) => {
    segListo = null
    throw e
  })
  return segListo
}

/** Qué tan «persona» es cada píxel (0 = fondo, 1 = persona). */
async function persona(img: HTMLCanvasElement): Promise<Float32Array> {
  const seg = await cargarSegmentador()
  const r = seg.segment(img)
  const masks = r.confidenceMasks ?? []
  // el modelo de selfie entrega la confianza de persona; si entrega dos (fondo, persona), se usa la segunda
  const m = (masks.length > 1 ? masks[1] : masks[0]).getAsFloat32Array().slice()
  r.close()
  return m
}

/** Imagen (archivo o foto) a un lienzo de máximo `lado` px. */
export async function lienzo(fuente: Blob | HTMLVideoElement | HTMLCanvasElement, lado = 900): Promise<HTMLCanvasElement> {
  const img = fuente instanceof Blob ? await createImageBitmap(fuente) : fuente
  const w = 'videoWidth' in img ? img.videoWidth : img.width
  const h = 'videoHeight' in img ? img.videoHeight : img.height
  const esc = Math.min(1, lado / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * esc)
  c.height = Math.round(h * esc)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

/** Foto tomada: el fondo se vuelve blanco (bordes suaves). */
export async function ponerFondoBlanco(img: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const m = await persona(img)
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height)
  // color promedio del fondo original (lo que seguro no es persona)
  let n = 0
  let fr = 0
  let fg = 0
  let fb = 0
  for (let i = 0; i < m.length; i++) {
    if (m[i] > 0.1) continue
    fr += d.data[i * 4]
    fg += d.data[i * 4 + 1]
    fb += d.data[i * 4 + 2]
    n++
  }
  if (n) {
    fr /= n
    fg /= n
    fb /= n
  }
  for (let i = 0; i < m.length; i++) {
    // borde: solo lo que es claramente persona conserva su color; en la orilla se va a blanco (así no se cuela el color del fondo viejo)
    let p = Math.min(1, Math.max(0, (m[i] - 0.5) / 0.3)) ** 1.6
    // en zonas dudosas (huecos entre brazo y cuerpo, orejas), lo que se parece al fondo viejo también se va a blanco
    if (n && m[i] < 0.97) {
      const k = i * 4
      const dist = Math.hypot(d.data[k] - fr, d.data[k + 1] - fg, d.data[k + 2] - fb)
      if (dist < 60) p = Math.min(p, dist / 60) ** 2
    }
    const k = i * 4
    d.data[k] = d.data[k] * p + 255 * (1 - p)
    d.data[k + 1] = d.data[k + 1] * p + 255 * (1 - p)
    d.data[k + 2] = d.data[k + 2] * p + 255 * (1 - p)
  }
  ctx.putImageData(d, 0, 0)
  return c
}

/** Foto cargada: ¿el fondo ya es blanco? (al menos el 85 % del fondo claro y sin color) */
export async function tieneFondoBlanco(img: HTMLCanvasElement): Promise<{ blanco: boolean; proporcion: number }> {
  const m = await persona(img)
  const d = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data
  let fondo = 0
  let claro = 0
  for (let i = 0; i < m.length; i++) {
    if (m[i] > 0.2) continue
    fondo++
    const k = i * 4
    const r = d[k]
    const g = d[k + 1]
    const b = d[k + 2]
    if (Math.min(r, g, b) >= 200 && Math.max(r, g, b) - Math.min(r, g, b) <= 35) claro++
  }
  const proporcion = fondo ? claro / fondo : 1
  return { blanco: proporcion >= 0.85, proporcion }
}

export const aJpg = (c: HTMLCanvasElement, calidad = 0.88) => c.toDataURL('image/jpeg', calidad).split(',')[1]
