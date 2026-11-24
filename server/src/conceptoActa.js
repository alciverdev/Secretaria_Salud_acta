// NOVEDAD:filtro-por-concepto — el concepto de un acta de inspección (favorable, favorable con requerimientos, desfavorable), calculado al vuelo
// con las mismas reglas del PDF y del editor; no se guarda nada. Los formatos que no califican (fichas, capacitación, medidas...) devuelven null.
import { calificar as calificarV2 } from '../../shared/formularios/inspeccion-comun.js'
import { calificar as calificarV1 } from '../../shared/formularios/v1/inspeccion-comun.js'

/** 'favorable' | 'requerimientos' | 'desfavorable' | null */
export function conceptoDeActa(def, datos, nueva = true) {
  try {
    if (!def || def.familia !== 'inspeccion') return null
    const r = (nueva ? calificarV2 : calificarV1)(def, datos && typeof datos === 'object' && datos.respuestas && typeof datos.respuestas === 'object' ? datos.respuestas : {})
    if (!r || !(r.total > 0) || r.sinCalificar >= r.total) return null // sin ninguna respuesta calificada no hay concepto (no es «desfavorable»)
    const c = String(r.concepto ?? '').toUpperCase()
    if (c.startsWith('DESFAVORABLE')) return 'desfavorable'
    if (c.startsWith('FAVORABLE CON')) return 'requerimientos'
    if (c.startsWith('FAVORABLE')) return 'favorable'
    return null
  } catch {
    return null
  }
}
