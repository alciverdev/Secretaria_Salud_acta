// NOVEDAD:sin-senal-pdf — el PDF del acta armado en el celular con el MISMO código del servidor (server/src/pdf). Este archivo y todo lo que
// trae (pdfkit, logos) se carga SOLO al pedir el PDF (importación dinámica). scripts/vite-pdf-telefono.mjs cambia, solo al compilar la
// app, lo que ese código pide a Node (archivos, compresión, Buffer) por su equivalente del navegador.
import { pdfActa } from '../../../server/src/pdf/actas.js'
import { conPalabrasCortas, sinFirmasExternas, vistaSegura } from '../../../server/src/datosActa.js'
import { presupuestoPdf } from '../../../server/src/imagenes.js'
import { cortarPalabras } from '../../../server/src/rondaSeguridad.js'
import { novedadAprobada } from '../../../shared/control.js'
import { formulario } from '../../../shared/formularios/index.js'
import { PENDIENTE_NUMERO } from '../../../shared/sinSenalActas.js'
import { sinHuecoDeNumero } from '../../../shared/sinSenalPdf.js'
import { marcarHojas } from './pdfkit.js'

// de a uno: la marca de las hojas es una sola
let fila = Promise.resolve()

/**
 * `acta` = la que devuelve actaParaPdf; `content` = lo aprobado en el Centro. → los bytes del PDF. Lanza un Error con el mensaje en español
 * si ese acta no se puede dibujar.
 */
export function pdfEnTelefono(acta, content) {
  const r = fila.then(() => generar(acta, content))
  fila = r.catch(() => {})
  return r
}

async function generar(acta, content) {
  const si = (id) => novedadAprobada(content, id)
  const def = formulario(acta.tipo)
  if (!def) throw new Error('Ese formato todavía no está disponible.')
  // las mismas preparaciones que hace el servidor antes de dibujar (routes/actas.js: paraLeer y version)
  let datos = acta.datos
  if (si('actas-datos-validados')) datos = vistaSegura(def, sinFirmasExternas(datos))
  if (si('seguridad-ronda-1')) {
    const p = presupuestoPdf(conPalabrasCortas(datos, cortarPalabras, def))
    if (p.problema) throw new Error(`Esta acta ${p.problema}: no se puede generar el PDF. Corrige las firmas (vuelve a firmar con imágenes más pequeñas o quita las que sobran) e inténtalo de nuevo.`)
    datos = p.datos
  }
  marcarHojas(sinHuecoDeNumero(def, datos) ? PENDIENTE_NUMERO : '')
  try {
    return await pdfActa({ ...acta, datos, numero: PENDIENTE_NUMERO }, { ajustes: si('actas-ajustes'), continuo: si('actas-pdf-continuo'), acompanadas: si('pdf-firmas-acompanadas') })
  } finally {
    marcarHojas('')
  }
}
