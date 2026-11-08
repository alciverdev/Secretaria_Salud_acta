import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface Pestana {
  id: string
  titulo: string
  /** data-guia que viven dentro de esta pestaña: la guía la abre sola si el paso señala uno de ellos */
  guias?: string[]
  contenido: ReactNode
}

/** Pestañas accesibles (tablist): flechas, Inicio y Fin; en el celular se desplazan en horizontal sin ensanchar la página. */
export default function Pestanas({ pestanas, etiqueta, guia }: { pestanas: Pestana[]; etiqueta: string; guia?: string }) {
  const base = useId()
  const [elegida, setElegida] = useState(pestanas[0]?.id ?? '')
  const botones = useRef<Record<string, HTMLButtonElement | null>>({})
  const activa = pestanas.find((p) => p.id === elegida) ?? pestanas[0]
  if (!activa) return null

  const ir = (id: string) => {
    setElegida(id)
    botones.current[id]?.focus()
  }
  const teclado = (e: KeyboardEvent, i: number) => {
    const n = pestanas.length
    const destino = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (destino < 0) return
    e.preventDefault()
    ir(pestanas[destino]!.id)
  }

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label={etiqueta} data-guia={guia} className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
        {pestanas.map((p, i) => {
          const sel = p.id === activa.id
          return (
            <button
              key={p.id}
              ref={(el) => {
                botones.current[p.id] = el
              }}
              type="button"
              role="tab"
              id={`${base}-t-${p.id}`}
              aria-selected={sel}
              aria-controls={`${base}-p-${p.id}`}
              tabIndex={sel ? 0 : -1}
              data-pestana-guias={p.guias?.join(' ')}
              onClick={() => setElegida(p.id)}
              onKeyDown={(e) => teclado(e, i)}
              className="min-h-11 shrink-0 whitespace-nowrap border-b-2 border-transparent px-4 text-sm font-semibold text-slate-600 hover:text-escudo-verde-oscuro aria-selected:border-escudo-verde-oscuro aria-selected:text-escudo-verde-oscuro"
            >
              {p.titulo}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={`${base}-p-${activa.id}`} aria-labelledby={`${base}-t-${activa.id}`} tabIndex={-1} className="space-y-6 outline-none">
        {activa.contenido}
      </div>
    </div>
  )
}
