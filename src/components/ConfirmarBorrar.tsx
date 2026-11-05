import { useEffect, useRef } from 'react'

/**
 * «Eliminar borradores»: doble confirmación. Paso 1: ¿eliminar este borrador? Paso 2: última confirmación, no se puede deshacer.
 * El foco queda en el botón que NO borra; Esc cancela.
 */
export default function ConfirmarBorrar({ paso, nombre, detalle, alSeguir, alCancelar }: { paso: 1 | 2; nombre: string; detalle?: string; alSeguir: () => void; alCancelar: () => void }) {
  const seguro = useRef<HTMLButtonElement>(null)
  const cancelar = useRef(alCancelar)
  useEffect(() => {
    cancelar.current = alCancelar
  }, [alCancelar])
  useEffect(() => {
    seguro.current?.focus()
  }, [paso])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && cancelar.current()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="borrar-titulo" aria-describedby="borrar-texto" className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
        <p className="text-xs font-semibold tracking-wider text-red-800 uppercase">Paso {paso} de 2</p>
        <h3 id="borrar-titulo" className="text-lg font-bold">{paso === 1 ? '¿Eliminar este borrador?' : 'Última confirmación'}</h3>
        <p id="borrar-texto" className="text-sm text-slate-700">
          {paso === 1
            ? `Borrador de ${nombre}${detalle ? ` · ${detalle}` : ''}. Las actas finalizadas no se pueden borrar.`
            : 'El borrador se borra para siempre, con todo lo escrito y sus firmas. No se puede deshacer.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button ref={seguro} type="button" onClick={alCancelar} className="min-h-12 rounded-xl border border-slate-300 font-medium">{paso === 1 ? 'Cancelar' : 'No, conservarlo'}</button>
          <button type="button" onClick={alSeguir} className="min-h-12 rounded-xl bg-red-700 font-bold text-white">{paso === 1 ? 'Sí, eliminar' : 'Eliminar para siempre'}</button>
        </div>
      </div>
    </div>
  )
}
