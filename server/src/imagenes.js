import zlib from 'node:zlib'

/**
 * ¿La imagen está sana? (PNG: firma, bloques con su largo y los datos comprimidos se pueden abrir; JPG: inicio y fin correctos.)
 * Una imagen dañada puede trabar la generación del PDF, por eso se revisa antes de guardarla y antes de ponerla en el acta.
 */
export function imagenSana(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false
  if (buf[0] === 0xff && buf[1] === 0xd8) return buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9
  const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (!buf.subarray(0, 8).equals(FIRMA_PNG)) return false
  let i = 8
  const idat = []
  let ihdr = false
  let fin = false
  while (i + 12 <= buf.length) {
    const largo = buf.readUInt32BE(i)
    const tipo = buf.subarray(i + 4, i + 8).toString('latin1')
    if (i + 12 + largo > buf.length) return false
    const datos = buf.subarray(i + 8, i + 8 + largo)
    if (tipo === 'IHDR') {
      ihdr = largo === 13 && datos.readUInt32BE(0) > 0 && datos.readUInt32BE(4) > 0 && datos.readUInt32BE(0) <= 8000 && datos.readUInt32BE(4) <= 8000
      if (!ihdr) return false
    } else if (tipo === 'IDAT') idat.push(datos)
    else if (tipo === 'IEND') {
      fin = true
      break
    }
    i += 12 + largo
  }
  if (!ihdr || !fin || !idat.length) return false
  try {
    zlib.inflateSync(Buffer.concat(idat))
    return true
  } catch {
    return false
  }
}
