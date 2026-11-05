import { useEffect, useState, type ReactNode } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { useControl } from '../lib/control.tsx'

// «Listas paginadas en una sola columna»: toda lista de más de 10 se ve de 10 en 10, con «Anterior» y «Siguiente».
// Sin la novedad aprobada, la lista se ve completa como antes (salvo en las pantallas nuevas, que siempre paginan: `siempre`).

export const POR_PAGINA = 10

// eslint-disable-next-line react-refresh/only-export-components
export function usePaginadas(siempre = false) {
  const { content } = useControl()
  return siempre || novedadAprobada(content, 'listas-paginadas')
}

interface Props<T> {
  items: T[]
  children: (pagina: T[]) => ReactNode
  /** cuando cambia (un filtro, una búsqueda), vuelve a la página 1 */
  reinicio?: unknown
  /** pantallas nuevas: paginan aunque la novedad no esté aprobada */
  siempre?: boolean
  etiqueta?: string
  por?: number
}

export default function Paginado<T>({ items, children, reinicio, siempre = false, etiqueta = 'en total', por = POR_PAGINA }: Props<T>) {
  const activo = usePaginadas(siempre)
  const [pagina, setPagina] = useState(0)
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- volver a la primera página cuando cambia el filtro
    setPagina(0)
  }, [reinicio])
  if (!activo || items.length <= por) return <>{children(items)}</>
  const total = Math.ceil(items.length / por)
  const actual = Math.min(pagina, total - 1)
  return (
    <>
      {children(items.slice(actual * por, actual * por + por))}
      <nav aria-label="Páginas" className="mt-2 flex items-center justify-between gap-2">
        <button type="button" disabled={actual === 0} onClick={() => setPagina(actual - 1)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium disabled:opacity-40">
          ← Anterior
        </button>
        <span className="text-center text-sm text-slate-600" aria-live="polite">
          Página {actual + 1} de {total} · {items.length} {etiqueta}
        </span>
        <button type="button" disabled={actual >= total - 1} onClick={() => setPagina(actual + 1)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium disabled:opacity-40">
          Siguiente →
        </button>
      </nav>
    </>
  )
}
