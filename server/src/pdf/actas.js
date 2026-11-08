// PDF de cada documento, igual a su formato oficial de documents/. Cada formato tiene su propio diseño (ver los módulos de
// esta carpeta); aquí se elige el que corresponde y se pone un tope de tiempo para no dejar nunca la petición colgada.
import { conFirmasAcompanadas } from './comun.js'
import { formulario } from '../../../shared/formularios/index.js'
import { pdfCapacitacion } from './capacitacion.js'
import { pdfDiligencia } from './diligencia.js'
import { pdfFichaEstablecimientos, pdfFichaExpendioCarne, pdfFichaLeche, pdfFichaVehiculosAlimentos, pdfFichaVehiculosCarne } from './fichas.js'
import { pdfInspeccion } from './inspeccion.js'
import { pdfMuestras } from './muestras.js'
import { pdfCongelamiento, pdfMedidaAplicacion, pdfMedidaLevantamiento } from './medidas.js'

const POR_FORMATO = {
  'diligencia-ivc': pdfDiligencia,
  'medida-aplicacion': pdfMedidaAplicacion,
  'medida-levantamiento': pdfMedidaLevantamiento,
  congelamiento: pdfCongelamiento,
  capacitacion: pdfCapacitacion,
  'ficha-establecimientos': pdfFichaEstablecimientos,
  'ficha-vehiculos-alimentos': pdfFichaVehiculosAlimentos,
  'ficha-vehiculos-carne': pdfFichaVehiculosCarne,
  'ficha-leche': pdfFichaLeche,
  'ficha-expendio-carne': pdfFichaExpendioCarne,
  'toma-muestras-alimentos': pdfMuestras,
}

/** PDF del acta (borrador o finalizada). Con tope de tiempo: nunca deja la petición colgada. opciones.ajustes: «Ajustes a las actas». */
export async function pdfActa(acta, opciones = {}) {
  const def = formulario(acta.tipo)
  if (!def) throw new Error(`Formulario desconocido: ${acta.tipo}`)
  const generar = def.familia === 'inspeccion' ? pdfInspeccion : POR_FORMATO[def.id]
  if (!generar) throw new Error(`Formato sin PDF: ${def.id}`)
  let reloj
  const tope = new Promise((_, mal) => {
    reloj = setTimeout(() => mal(Object.assign(new Error('No se pudo generar el PDF del acta. Inténtalo de nuevo.'), { status: 500, expose: true })), 20000)
  })
  try {
    // «Firmas acompañadas»: se dibuja una vez por cada salto de hoja que haga falta para que las firmas no queden solas en una hoja
    const dibujar = opciones.acompanadas ? conFirmasAcompanadas((corte) => generar(acta, def, { ...opciones, corte })) : generar(acta, def, opciones)
    return await Promise.race([dibujar, tope])
  } finally {
    clearTimeout(reloj)
  }
}
