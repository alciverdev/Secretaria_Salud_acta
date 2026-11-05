import { useEffect, useRef } from 'react'

interface Textos {
  titulo: [string, string]
  texto: [string, string]
  boton: [string, string]
  cancelar: [string, string]
}

/**
 * Doble confirmación para borrar (borradores, datos personales…). Paso 1: ¿seguro? Paso 2: última confirmación, no se puede deshacer.
 * El foco queda en el botón que NO borra; Esc cancela.
 */
export default function ConfirmarBorrar({ paso, nombre, detalle, textos, alSeguir, alCancelar }: { paso: 1 | 2; nombre: string; detalle?: string; textos?: Partial<Textos>; alSeguir: () => void; alCancelar: () => void }) {
  const t: Textos = {
    titulo: ['¿Eliminar este borrador?', 'Última confirmación'],
    texto: [`Borrador de ${nombre}${detalle ? ` · ${detalle}` : ''}. Las actas finalizadas no se pueden borrar.`, 'El borrador se borra para siempre, con todo lo escrito y sus firmas. No se puede deshacer.'],
    boton: ['Sí, eliminar', 'Eliminar para siempre'],
    cancelar: ['Cancelar', 'No, conservarlo'],
    ...textos,
  }
  const i = paso - 1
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
        <h3 id="borrar-titulo" className="text-lg font-bold">{t.titulo[i]}</h3>
        <p id="borrar-texto" className="text-sm text-slate-700">{t.texto[i]}</p>
        <div className="grid grid-cols-2 gap-2">
          <button ref={seguro} type="button" onClick={alCancelar} className="min-h-12 rounded-xl border border-slate-300 font-medium">{t.cancelar[i]}</button>
          <button type="button" onClick={alSeguir} className="min-h-12 rounded-xl bg-red-700 font-bold text-white">{t.boton[i]}</button>
        </div>
      </div>
    </div>
  )
}
