// NOVEDAD:almacen-pdf-neutro — lo que el servidor y la pantalla comparten del almacén de PDF. Solo funciones puras, sin dependencias.
// El tope del almacén es de 5 MB por archivo. Pero el PDF viaja como cuerpo binario crudo y plataformas como Vercel aceptan ~4,5 MB por petición: por eso la pantalla
// avisa y no envía por encima de LIMITE_ENVIO_PDF_BYTES (4,5 MB, ya sin el 33 % extra de base64), y explica el rechazo 413 si aun así llega.
export const TOPE_PDF_BYTES = 5 * 1024 * 1024
export const LIMITE_ENVIO_PDF_BYTES = 4_500_000
export const TIPOS_CARGA_PDF = ['contrato', 'acta-inicio', 'adicion', 'cdp', 'rp']
export const MENSAJE_PDF_GRANDE = 'El PDF pesa más de 5 MB: no se puede guardar. Redúcelo o guarda solo el texto leído (deja «No guardar» marcado).'
export const MENSAJE_PDF_ENVIO = 'El PDF pesa más de 4,5 MB, el máximo que este servidor deja enviar: no se pudo guardar el archivo (el documento sí se guardó). Redúcelo o deja «No guardar» marcado.'
export const MENSAJE_PDF_NO_ES = 'Ese archivo no es un PDF válido: no se guardó.'
export const MENSAJE_PDF_INCOMPLETO = 'Ese PDF parece incompleto o dañado (le falta su cierre o su contenido): no se guardó. Vuelve a descargarlo y súbelo otra vez.'

/** ¿Los primeros bytes son los de un PDF? («%PDF-» dentro de los primeros 1024 bytes, como lo hacen los lectores.) */
export function esPdfBytes(bytes) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < 5) return false
  const n = Math.min(bytes.length, 1024)
  for (let i = 0; i + 4 < n; i++) if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d) return true
  return false
}

/**
 * Revisión ACOTADA de que sea un PDF de verdad (no lo lee entero ni lo descomprime): cabecera «%PDF-», «%%EOF» en los últimos 2048 bytes y al menos un objeto («obj» … «endobj»).
 * Solo se usan búsquedas nativas sobre el buffer (tiempo y memoria lineales y pequeños). Solo en el servidor (usa Buffer). → null si pasa, o el mensaje en español.
 */
export function revisarPdf(bytes) {
  if (!esPdfBytes(bytes)) return MENSAJE_PDF_NO_ES
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  if (b.subarray(Math.max(0, b.length - 2048)).indexOf('%%EOF') < 0) return MENSAJE_PDF_INCOMPLETO
  const i = tokenObj(b)
  if (i < 0 || b.indexOf('endobj', i) < 0) return MENSAJE_PDF_INCOMPLETO
  return null
}

const ESPACIO_PDF = new Set([0, 9, 10, 12, 13, 32])
const DELIMITADOR_PDF = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]) // ( ) < > [ ] { } / %
/** Posición del primer token «obj» de PDF (precedido por un espacio PDF —espacio, tabulador, salto de línea…— y seguido por espacio o delimitador), o -1. Recorrido lineal con búsquedas nativas y tope de coincidencias. */
function tokenObj(b) {
  let desde = 0
  for (let n = 0; n < 20000; n++) {
    const i = b.indexOf('obj', desde)
    if (i < 0) return -1
    const antes = i > 0 ? b[i - 1] : -1
    const despues = i + 3 < b.length ? b[i + 3] : 32
    if (ESPACIO_PDF.has(antes) && (ESPACIO_PDF.has(despues) || DELIMITADOR_PDF.has(despues))) return i
    desde = i + 3
  }
  return -1
}

// letras sueltas de un par sustituto (la mitad de un emoji): no son texto válido
const SUELTOS = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/** Nombre del archivo apto para guardar y mostrar: sin rutas ni caracteres de control ni letras partidas, hasta 120 caracteres (se recorta DESPUÉS de limpiar y por caracteres, nunca por la mitad de un emoji). */
export const nombreSeguro = (n) => {
  const limpio = String(n ?? 'documento.pdf')
    .replace(SUELTOS, '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(limpio).slice(0, 120).join('').trim() || 'documento.pdf'
}

/** Content-Disposition de descarga que nunca falla: `filename` solo ASCII y `filename*` en UTF-8 (RFC 5987). */
export function contentDisposition(nombre, id) {
  let ascii = 'documento'
  let utf8 = ''
  try {
    const n = nombreSeguro(nombre)
    ascii = n.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '_').trim() || `documento-${id}.pdf`
    utf8 = encodeURIComponent(n).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  } catch {
    ascii = `documento-${id}.pdf`
  }
  return `attachment; filename="${ascii}"${utf8 ? `; filename*=UTF-8''${utf8}` : ''}`
}
