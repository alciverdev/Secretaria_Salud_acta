// Con qué datos nace un acta (los 22 formatos). Lo usan el servidor al crearla y, NOVEDAD:sin-senal-actas, el teléfono cuando no hay señal.
import { camposIdentificacion, firmasDe } from './formularios/index.js'

export const ENTIDAD = 'Secretaría de Salud Departamental del Cesar'

/** yo = { nombre, documento, cargo, institucion, correo, calidad } de quien hace el documento. */
export function datosIniciales(def, yo) {
  // quien hace el documento va como primer funcionario (si el formato tiene firmas de funcionarios)
  const firmas = Object.fromEntries(firmasDe(def).map((g) => [g.grupo, []]))
  if (firmas.funcionarios) firmas.funcionarios = [yo]
  const datos = { entidad: ENTIDAD, firmas }
  if (def.familia === 'inspeccion') {
    for (const c of camposIdentificacion(def)) if (c.inicial) datos[c.id] = c.inicial
    datos.respuestas = {}
  } else {
    for (const s of def.secciones ?? []) for (const c of s.campos) if (c.inicial) datos[c.id] = c.inicial
    // espacios que piden el nombre de los funcionarios
    for (const k of ['funcionarios', 'delegados', 'conceptuan', 'funcionarioInscripcion'])
      if (def.secciones?.some((s) => s.campos.some((c) => c.id === k))) datos[k] = yo.nombre
  }
  return datos
}

/** El municipio de la visita llena la ciudad o el municipio del acta, si están vacíos. */
export function ponerMunicipio(def, datos, municipio) {
  if (!municipio) return datos
  if (def.familia === 'inspeccion') Object.assign(datos, { ciudad: datos.ciudad || municipio, municipio: datos.municipio || municipio })
  else for (const k of ['ciudad', 'municipio']) if (def.secciones?.some((s) => s.campos.some((c) => c.id === k)) && !datos[k]) datos[k] = municipio
  return datos
}
