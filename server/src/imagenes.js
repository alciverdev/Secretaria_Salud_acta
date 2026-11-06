import zlib from 'node:zlib'

// Topes de las imágenes PNG (firmas, fotos de perfil): de sobra para lo que hace la app (las firmas salen de hasta 1200 px) y lejos de
// lo que podría agotar la memoria del servidor al abrirlas.
export const PNG_LADO_MAX = 4000
const PNG_BYTES_MAX = 64 * 1048576
const CANALES = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

/**
 * ¿La imagen está sana? (PNG: firma, bloques con su largo y los datos comprimidos se pueden abrir sin pasar de lo que corresponde a su
 * tamaño; JPG: inicio y fin correctos.)
 * Una imagen dañada (o una «bomba» que se infla al abrirla) puede trabar la generación del PDF, por eso se revisa antes de guardarla y
 * antes de ponerla en el acta.
 */
export function imagenSana(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false
  if (buf[0] === 0xff && buf[1] === 0xd8) return buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9
  const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (!buf.subarray(0, 8).equals(FIRMA_PNG)) return false
  let i = 8
  const idat = []
  let esperado = 0
  let fin = false
  while (i + 12 <= buf.length) {
    const largo = buf.readUInt32BE(i)
    const tipo = buf.subarray(i + 4, i + 8).toString('latin1')
    if (i + 12 + largo > buf.length) return false
    const datos = buf.subarray(i + 8, i + 8 + largo)
    if (tipo === 'IHDR') {
      if (largo !== 13) return false
      const ancho = datos.readUInt32BE(0)
      const alto = datos.readUInt32BE(4)
      const bits = datos[8]
      const canales = CANALES[datos[9]]
      if (!ancho || !alto || ancho > PNG_LADO_MAX || alto > PNG_LADO_MAX || !canales || ![1, 2, 4, 8, 16].includes(bits)) return false
      // lo que miden los datos ya abiertos: cada fila con su byte de filtro (el entrelazado agrega muy poco)
      esperado = alto * (Math.ceil((ancho * canales * bits) / 8) + 1)
      if (esperado > PNG_BYTES_MAX) return false
    } else if (tipo === 'IDAT') idat.push(datos)
    else if (tipo === 'IEND') {
      fin = true
      break
    }
    i += 12 + largo
  }
  if (!esperado || !fin || !idat.length) return false
  try {
    zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: Math.min(PNG_BYTES_MAX, Math.ceil(esperado * 1.1) + 65536) })
    return true
  } catch {
    return false
  }
}

/** Cada imagen (data URL) dentro de los datos de un acta —las firmas— debe estar sana. Devuelve false si alguna no lo está. */
export function imagenesDeDatosSanas(valor, prof = 0) {
  if (prof > 12 || valor == null) return true
  if (typeof valor === 'string') {
    const m = /^data:image\/[a-z+]+;base64,/i.exec(valor)
    if (!m) return true
    const r = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(valor)
    return Boolean(r && imagenSana(Buffer.from(r[2], 'base64')))
  }
  if (Array.isArray(valor)) return valor.every((v) => imagenesDeDatosSanas(v, prof + 1))
  if (typeof valor === 'object') return Object.values(valor).every((v) => imagenesDeDatosSanas(v, prof + 1))
  return true
}
