import { useEffect, useState } from 'react'
import { novedadAprobada, type Content } from '../../shared/control.js'
import { ENTIDAD_BASE, PAGINAS_LEGALES, type Entidad } from '../../shared/legal.js'
import { api } from './api.ts'

let cache: Promise<Entidad> | null = null
/** Los datos de la entidad para las páginas legales (públicos; se piden una vez). */
export function useEntidad() {
  const [e, setE] = useState<Entidad>(ENTIDAD_BASE)
  useEffect(() => {
    cache ??= api<{ entidad: Entidad }>('/legal').then((d) => d.entidad).catch(() => {
      cache = null
      return ENTIDAD_BASE
    })
    let vivo = true
    cache.then((x) => vivo && setE(x))
    return () => {
      vivo = false
    }
  }, [])
  return e
}
export const olvidarEntidad = () => {
  cache = null
}

/** Las páginas legales aprobadas para esta entidad. */
export const legalesAprobadas = (c: Content) => PAGINAS_LEGALES.filter((p) => novedadAprobada(c, p.novedad))
