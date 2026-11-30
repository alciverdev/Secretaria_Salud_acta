import { useState } from 'react'
import type { Recarga } from '../lib/conflictoActa.ts'

// NOVEDAD:guardado-sin-pisar — el borrador cambió en otro equipo: lo escrito sigue en pantalla hasta que la persona decida recargar.
export default function ConflictoActa({ estado, alRecargar, alSeguir }: { estado: Recarga; alRecargar: () => void; alSeguir: () => void }) {
  const [confirmar, setConfirmar] = useState(false)
  const seguir = () => {
    setConfirmar(false)
    alSeguir()
  }
  return (
    <div data-conflicto role="alert" className="sticky top-16 z-[960] space-y-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 md:top-4">
      <p>
        <strong>No se guardó: esta acta cambió en otro equipo o pestaña.</strong> Lo que escribiste sigue en esta pantalla y no se guardó encima. Copia lo que necesites y toca «Recargar» para ver la versión guardada.
      </p>
      {estado === 'leyendo' ? (
        <p role="status" className="font-semibold">Recargando… espera sin escribir.</p>
      ) : confirmar ? (
        <div className="space-y-2">
          <p className="font-semibold">{estado === 'fallo' ? 'No se pudo recargar. Lo escrito sigue aquí y no se guardó encima.' : 'Al recargar se quita de la pantalla lo que no se guardó.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={seguir} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white px-4 font-medium text-slate-900">Seguir aquí</button>
            <button type="button" autoFocus onClick={alRecargar} className="min-h-[44px] min-w-[44px] rounded-lg bg-red-700 px-4 font-semibold text-white">{estado === 'fallo' ? 'Reintentar' : 'Sí, recargar'}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmar(true)} className="min-h-[44px] min-w-[44px] rounded-lg border border-red-700 bg-white px-4 font-semibold">Recargar</button>
      )}
    </div>
  )
}
