// NOVEDAD:contratos-carga — lee los PDF en el navegador: el PDF nunca viaja ni se guarda; solo su texto va al servidor.
import { avisosDeZip, esDeSistema, esPdf, hayDescompresor, leerZip, textoDePaginas, MAX_ZIP_BYTES, MENSAJE_SIN_ZIP, MENSAJE_ZIP_GRANDE } from '../../../shared/contratos/index.js'

export interface Entrada { nombre: string; tamano: number; leer: () => Promise<Uint8Array> }
const MAX_PAGINAS = 80
const MAX_MS_PDF = 60_000

/** El texto de un PDF, con los renglones y espacios bien puestos (textoDePaginas, no join(' ')). Si tarda más de 60 s, falla solo ese PDF. */
export async function textoDePdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // verbosity: 0 = solo errores (sin los avisos de fuentes de pdfjs en la consola)
  const tarea = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: true, verbosity: 0 })
  let reloj: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, no) => {
    reloj = setTimeout(() => {
      void tarea.destroy()
      no(new Error('Este PDF tardó demasiado en leerse.'))
    }, MAX_MS_PDF)
  })
  const leer = async (): Promise<string> => {
    let pdf
    try {
      pdf = await tarea.promise
    } catch {
      throw new Error('No se pudo abrir el PDF. Revisa que no tenga contraseña y que no esté dañado.')
    }
    try {
      const paginas: Array<Array<{ str?: string; hasEOL?: boolean }>> = []
      for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGINAS); i++) {
        const p = await pdf.getPage(i)
        const c = await p.getTextContent()
        paginas.push(c.items.map((it) => ('str' in it ? { str: it.str, hasEOL: it.hasEOL } : {})))
        p.cleanup()
      }
      return textoDePaginas(paginas)
    } finally {
      void pdf.destroy()
    }
  }
  try {
    return await Promise.race([leer(), limite])
  } finally {
    clearTimeout(reloj)
  }
}

/** Carpeta, ZIP y PDF sueltos → la lista de PDF (los de dentro de un ZIP se cuentan uno a uno) y los avisos de lo que no se tomó. */
export async function entradasDe(archivos: File[], tope = Infinity): Promise<{ entradas: Entrada[]; avisos: string[] }> {
  const entradas: Entrada[] = []
  const avisos: string[] = []
  let ignorados = 0
  let sinZip = false
  for (const f of archivos) {
    // con `tope`, al pasarse ya no se abre ni se cuenta nada más (los ZIP siguientes no se abren): quien llama avisa que la tanda no cabe
    if (entradas.length > tope) {
      avisos.push('Se dejaron sin abrir los archivos que quedaban: ya pasaste el máximo de la tanda.')
      break
    }
    const ruta = f.webkitRelativePath || f.name
    if (esPdf(f.name)) {
      if (esDeSistema(ruta)) ignorados++
      else entradas.push({ nombre: f.name, tamano: f.size, leer: async () => new Uint8Array(await f.arrayBuffer()) })
    } else if (/\.zip$/i.test(f.name)) {
      if (!hayDescompresor()) {
        sinZip = true // sin descompresor no se lista ni se cuenta nada del ZIP
      } else if (f.size > MAX_ZIP_BYTES) {
        avisos.push(`«${f.name}»: ${MENSAJE_ZIP_GRANDE}`)
      } else {
        try {
          const z = leerZip(await f.arrayBuffer())
          entradas.push(...z.entradas)
          ignorados += z.omitidas
          avisos.push(...avisosDeZip(f.name, z))
        } catch (e) {
          avisos.push(`El ZIP «${f.name}» no se pudo abrir: ${e instanceof Error ? e.message : 'está dañado'}`)
        }
      }
    } else ignorados++
  }
  if (sinZip) avisos.push(MENSAJE_SIN_ZIP)
  if (ignorados) avisos.push(`Se ignoraron ${ignorados} archivo${ignorados === 1 ? '' : 's'} que no son PDF.`)
  return { entradas, avisos }
}
