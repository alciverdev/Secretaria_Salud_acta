// NOVEDAD:sin-senal-pdf — lo poco que el código del PDF le pide a Node, hecho para el navegador (ver scripts/vite-pdf-telefono.mjs).
// Los logos viajan dentro del archivo que se carga al pedir el PDF.
import { Buffer } from 'buffer/'
import gobernacion from '../../../server/assets/gobernacion-cesar.png?inline'
import invima from '../../../server/assets/invima.jpg?inline'
import ministerio from '../../../server/assets/ministerio.png?inline'
import pie from '../../../server/assets/pie-gobernacion.png?inline'
import prosperidad from '../../../server/assets/prosperidad.png?inline'
export { zlib } from './zlib.js'

const LOGOS = { 'gobernacion-cesar.png': gobernacion, 'invima.jpg': invima, 'ministerio.png': ministerio, 'pie-gobernacion.png': pie, 'prosperidad.png': prosperidad }

export const fs = {
  readFileSync(nombre) {
    const url = LOGOS[String(nombre).split('/').pop()]
    if (!url) throw new Error(`Falta un logo del PDF en la app: ${nombre}`)
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
  },
}
export const path = { dirname: () => '', join: (...partes) => partes[partes.length - 1] }
export const fileURLToPath = () => ''

// lo del servidor que esos archivos importan pero el PDF nunca llama
const soloServidor = () => {
  throw new Error('Esto solo existe en el servidor.')
}
export const readContent = soloServidor
export const hasDevKey = soloServidor
export const contenidoCorto = soloServidor
