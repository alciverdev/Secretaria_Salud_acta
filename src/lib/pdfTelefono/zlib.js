// NOVEDAD:sin-senal-pdf — lo único de la compresión de Node que usa el código del PDF, hecho para el navegador.
import pako from 'pako'

export const zlib = {
  /** Como la de Node para lo que se usa (revisar que una imagen se pueda abrir sin pasarse): lanza si está dañada, cortada o se pasa del tope. */
  inflateSync(datos, { maxOutputLength = Infinity } = {}) {
    const inflador = new pako.Inflate()
    let total = 0
    let entera = false
    inflador.onData = (trozo) => {
      total += trozo.length
      if (total > maxOutputLength) throw new RangeError('La imagen se pasa del tope.')
    }
    inflador.onEnd = (estado) => {
      entera = estado === 0
    }
    inflador.push(datos, true)
    if (!entera || inflador.err) throw new Error('La imagen está dañada.')
  },
}
