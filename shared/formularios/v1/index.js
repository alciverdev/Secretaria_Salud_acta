// VERSIÓN APROBADA (novedad «Actas digitales»): el catálogo mientras no se apruebe «Todos los formatos de actas».
// Catálogo de formularios (documents/). Por ahora los dos del recorrido completo; el resto se agrega en tandas, cada uno revisado contra su original.
import diligenciaIvc from './diligencia-ivc.js'
import inspeccionPreparacion from './inspeccion-preparacion.js'
import { IDENTIFICACION, calificar } from './inspeccion-comun.js'

export const FORMULARIOS = [diligenciaIvc, inspeccionPreparacion]
export const formulario = (id) => FORMULARIOS.find((f) => f.id === id) ?? null
export { calificar, IDENTIFICACION }

/** Número del acta: SSD-SIGLA-AÑO-# (el consecutivo con al menos dos cifras). */
export const numeroActa = (sigla, anio, n) => `SSD-${sigla}-${anio}-${String(n).padStart(2, '0')}`
export const SIGLA_OK = /^[A-Z0-9]{1,8}$/

/** Lo que falta para poder finalizar (campos obligatorios, ítems sin calificar, firmas). */
export function faltantes(def, datos = {}) {
  const f = []
  const vacio = (v) => v == null || String(v).trim() === ''
  if (def.familia === 'diligencia') {
    for (const s of def.secciones) for (const c of s.campos) if (c.obligatorio && vacio(datos[c.id])) f.push(c.etiqueta)
  } else {
    if (vacio(datos.ciudad)) f.push('Ciudad')
    if (vacio(datos.fecha)) f.push('Fecha')
    if (def.tipos?.length && vacio(datos.tipo)) f.push('Tipo de establecimiento')
    for (const c of IDENTIFICACION) if (c.obligatorio && vacio(datos[c.id])) f.push(c.etiqueta)
    if (vacio(datos.motivo)) f.push('Motivo de la visita')
    const r = calificar(def, datos.respuestas)
    if (r.sinCalificar) f.push(`${r.sinCalificar} aspecto(s) sin calificar`)
    for (const b of def.bloques)
      for (const it of b.items) {
        const x = datos.respuestas?.[it.codigo]
        if (x?.cal === 'NA' && vacio(x.hallazgos)) f.push(`Justificar el «No aplica» en ${it.codigo}`)
      }
    if (vacio(datos.medida)) f.push('Aplicación de medida sanitaria (Sí / No)')
  }
  if (!datos.firmas?.establecimiento?.[0]?.firma) f.push('Firma de quien atiende en el establecimiento')
  if (!datos.firmas?.establecimiento?.[0]?.nombre) f.push('Nombre de quien firma por el establecimiento')
  return f
}
