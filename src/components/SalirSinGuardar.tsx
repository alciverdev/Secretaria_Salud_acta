import { useEffect, useRef, type KeyboardEvent } from 'react'

// NOVEDAD:guardado-sin-pisar — diálogo propio antes de salir de un acta con cambios que no se están guardando.
export default function SalirSinGuardar({ alSeguir, alSalir }: { alSeguir: () => void; alSalir: () => void }) {
  const seguir = useRef<HTMLButtonElement>(null)
  const salir = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    seguir.current?.focus() // lo seguro primero
    return () => antes?.focus?.()
  }, [])
  const teclas = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return alSeguir()
    if (e.key !== 'Tab') return
    // el foco no sale del diálogo (solo tiene estos dos botones)
    e.preventDefault()
    ;(document.activeElement === seguir.current ? salir : seguir).current?.focus()
  }
  return (
    <div data-conflicto role="alertdialog" aria-modal="true" aria-labelledby="salir-acta-texto" onKeyDown={teclas} className="fixed inset-0 z-[1300] !mt-0 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-4 text-slate-900">
        <p id="salir-acta-texto" className="font-semibold">Hay cambios sin guardar. ¿Salir de todos modos?</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={seguir} type="button" onClick={alSeguir} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 px-4 font-medium">Seguir en el acta</button>
          <button ref={salir} type="button" onClick={alSalir} className="min-h-[44px] min-w-[44px] rounded-lg bg-red-700 px-4 font-semibold text-white">Salir de todos modos</button>
        </div>
      </div>
    </div>
  )
}
