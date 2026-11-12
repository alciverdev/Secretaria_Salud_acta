// NOVEDAD:contratos-carga — lector mínimo de ZIP (sin librerías): lista los PDF de un .zip y los descomprime UNO a UNO, cuando se piden.
// Usa DecompressionStream('deflate-raw') del navegador (y de Node). Se protege de ZIP bomba: topes de cantidad y de tamaño real al descomprimir.
export const MAX_PDF_BYTES = 30 * 1024 * 1024
export const MAX_ENTRADAS_ZIP = 2000
export const MAX_ZIP_BYTES = 200 * 1024 * 1024
export const MENSAJE_SIN_ZIP = 'Tu navegador no puede abrir ZIP: usa la carpeta o los PDF sueltos.'
export const MENSAJE_ZIP_GRANDE = 'El ZIP pesa más de 200 MB: sepáralo en varios.'
/** ¿Este navegador sabe descomprimir? (si no, un ZIP no se lista ni se cuenta) */
export const hayDescompresor = () => typeof DecompressionStream !== 'undefined'
/** Nombres peligrosos: ../ , rutas absolutas o de unidad (C:). */
export const esRutaPeligrosa = (ruta) => { const r = String(ruta ?? ''); return /^([\\/]|[a-zA-Z]:)/.test(r) || r.split(/[\\/]/).includes('..') }

const u16 = (d, o) => d[o] | (d[o + 1] << 8)
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0
const utf8 = new TextDecoder('utf-8')

/** Nombre de la última parte de una ruta (con / o \). */
export const nombreBase = (ruta) => String(ruta ?? '').split(/[\\/]/).filter(Boolean).pop() ?? ''
export const esPdf = (nombre) => /\.pdf$/i.test(String(nombre ?? ''))
/** Archivos de sistema que no son contratos: carpetas __MACOSX, ocultos (.algo) y temporales (~$). */
export const esDeSistema = (ruta) => String(ruta ?? '').split(/[\\/]/).some((p) => p === '__MACOSX' || p.startsWith('.') || p.startsWith('~$'))

async function inflar(trozo, limite) {
  const lector = new Blob([trozo]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const partes = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.length
    if (total > limite) {
      await lector.cancel().catch(() => {})
      throw new Error('Un archivo del ZIP es demasiado grande.')
    }
    partes.push(value)
  }
  const out = new Uint8Array(total)
  let o = 0
  for (const p of partes) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/**
 * Lista los PDF de un ZIP. Devuelve { entradas: [{ nombre, ruta, tamano, leer() }], omitidas, cifradas, grandes, ignoradas, noLegibles }.
 * `omitidas` = archivos que no son PDF (o de sistema); `cifradas` = PDF con contraseña dentro del ZIP (no se pueden leer).
 * Lanza Error (con mensaje en español) si no es un ZIP válido o es muy grande.
 */
export function leerZip(datos, { maxPdf = MAX_PDF_BYTES } = {}) {
  if (!hayDescompresor()) throw new Error(MENSAJE_SIN_ZIP)
  const d = datos instanceof Uint8Array ? datos : new Uint8Array(datos)
  const mal = (m) => new Error(m)
  if (d.length > MAX_ZIP_BYTES) throw mal(MENSAJE_ZIP_GRANDE)
  let eocd = -1
  for (let i = d.length - 22; i >= Math.max(0, d.length - 22 - 65535); i--) {
    if (u32(d, i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw mal('Este archivo no es un ZIP válido.')
  const total = u16(d, eocd + 10)
  const tamCd = u32(d, eocd + 12)
  let o = u32(d, eocd + 16)
  if (total === 0xffff || tamCd === 0xffffffff || o === 0xffffffff) throw mal('Este ZIP es demasiado grande (formato ZIP64). Usa la carpeta o PDF sueltos.')
  if (total > MAX_ENTRADAS_ZIP) throw mal(`El ZIP trae demasiados archivos (máximo ${MAX_ENTRADAS_ZIP}).`)
  const entradas = []
  let omitidas = 0
  let cifradas = 0
  let grandes = 0
  let ignoradas = 0
  let noLegibles = 0
  for (let n = 0; n < total; n++) {
    if (o + 46 > d.length || u32(d, o) !== 0x02014b50) throw mal('El ZIP está dañado.')
    const flags = u16(d, o + 8)
    const metodo = u16(d, o + 10)
    const csize = u32(d, o + 20)
    const usize = u32(d, o + 24)
    const nom = u16(d, o + 28)
    const ext = u16(d, o + 30)
    const com = u16(d, o + 32)
    const local = u32(d, o + 42)
    const ruta = utf8.decode(d.subarray(o + 46, o + 46 + nom))
    o += 46 + nom + ext + com
    if (ruta.endsWith('/')) continue // carpeta
    if (esRutaPeligrosa(ruta) || esDeSistema(ruta)) { ignoradas++; continue }
    if (!esPdf(ruta)) { omitidas++; continue }
    if (flags & 1) { cifradas++; continue }
    if (usize > maxPdf) { grandes++; continue }
    if (metodo !== 0 && metodo !== 8) { noLegibles++; continue }
    entradas.push({
      nombre: nombreBase(ruta),
      ruta,
      tamano: usize,
      async leer() {
        if (local + 30 > d.length || u32(d, local) !== 0x04034b50) throw mal('El ZIP está dañado.')
        const ini = local + 30 + u16(d, local + 26) + u16(d, local + 28)
        const trozo = d.subarray(ini, ini + csize)
        if (trozo.length !== csize) throw mal('El ZIP está dañado.')
        return metodo === 0 ? trozo : inflar(trozo, maxPdf)
      },
    })
  }
  return { entradas, omitidas, cifradas, grandes, ignoradas, noLegibles }
}
