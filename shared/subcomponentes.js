import { FORMATOS_AMBIENTAL, FORMATOS_MUESTRAS, FORMULARIOS } from './formularios/index.js'

// «Equipo por subcomponente»: qué formatos usa cada subcomponente (documents/Componente Salud Ambiental/<subcomponente>).
// Lo elige el administrador en Componentes; mientras no lo elija, el de Alimentos usa los 22 formatos que hay hoy y los demás ninguno.
// Con «Actas de Salud Ambiental» (ambiental = true) hay además el acta general (de todos los subcomponentes) y la de vivienda
// transitoria (Respel); sin esa novedad, esos dos no se ofrecen aunque estén guardados.
// Con «Toma de muestras de alimentos» (muestras = true) el subcomponente de Alimentos tiene además esa acta; sin la novedad no se ofrece.
export const TODOS_LOS_FORMATOS = FORMULARIOS.map((f) => f.id)
export const FORMATOS_AMBIENTAL_IDS = FORMATOS_AMBIENTAL.map((f) => f.id)
const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const FORMATOS_MUESTRAS_IDS = FORMATOS_MUESTRAS.map((f) => f.id)
export const formatosValidos = (ambiental = false, muestras = false) => [...TODOS_LOS_FORMATOS, ...(ambiental ? FORMATOS_AMBIENTAL_IDS : []), ...(muestras ? FORMATOS_MUESTRAS_IDS : [])]
/**
 * «Formatos por componente»: los formatos que puede usar un componente. Los que el administrador le migró; si todavía no se eligieron,
 * el de Salud Ambiental (el de documents/) tiene todos y los demás ninguno.
 */
export function formatosDelComponente(c, ambiental = false, muestras = false) {
  const validos = formatosValidos(ambiental, muestras)
  if (Array.isArray(c?.formatos)) return c.formatos.filter((id) => validos.includes(id))
  return /ambiental/.test(sinTildes(c?.nombre)) ? validos : []
}

// NOVEDAD:acta-general-opcional — marca guardada en el subcomponente cuando se le QUITÓ el acta general. No es un formato (nunca sale en las listas) y sin la novedad se ignora.
export const SIN_ACTA_GENERAL = '-acta-general'

export function formatosDeSub(s, ambiental = false, muestras = false, opcional = false) {
  const validos = formatosValidos(ambiental, muestras)
  const nombre = sinTildes(s?.nombre)
  const guardados = Array.isArray(s?.formatos) ? s.formatos.filter((id) => validos.includes(id)) : null
  const base = guardados ?? (/aliment/.test(nombre) ? [...TODOS_LOS_FORMATOS] : [])
  // la toma de muestras de alimentos es del subcomponente de Alimentos mientras no se elija otra cosa
  const conMuestras = muestras && !guardados && /aliment/.test(nombre) ? FORMATOS_MUESTRAS_IDS : []
  if (!ambiental) return conMuestras.length ? [...base, ...conMuestras] : base
  // el acta general es de todos los subcomponentes; la de vivienda transitoria, de Respel mientras no se elija otra cosa
  const extra = guardados ? [] : /respel/.test(nombre) ? ['vivienda-transitoria'] : []
  // NOVEDAD:acta-general-opcional: quitada a propósito en este subcomponente
  if (opcional && Array.isArray(s?.formatos) && s.formatos.includes(SIN_ACTA_GENERAL)) return [...new Set([...base, ...conMuestras, ...extra])].filter((id) => id !== 'acta-general')
  return [...new Set([...base, ...conMuestras, ...extra, 'acta-general'])]
}
