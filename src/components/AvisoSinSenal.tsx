import { useEffect } from 'react'
import { WifiOff } from 'lucide-react'
import { fechaCO } from '../../shared/visitas.js'
import { useRuta } from '../lib/ruta.ts'
import { motor } from '../lib/sinSenal.ts'
import { useEstadoSenal, useSinSenalActivo } from '../lib/sinSenalPantalla.ts'
import { useSinSenalActas } from '../lib/colaActas.ts' // NOVEDAD:sin-senal-actas

// NOVEDAD:sin-senal-lectura — el aviso de que se está viendo lo guardado. Se quita solo cuando el servidor vuelve a contestar.
function Aviso({ className }: { className: string }) {
  const { sin, fecha } = useEstadoSenal()
  const ruta = useRuta()
  const conActas = useSinSenalActas() // NOVEDAD:sin-senal-actas
  useEffect(() => motor.otraPantalla(), [ruta])
  return (
    <div role="status" aria-live="polite">
      {sin && (
        <div data-guia="aviso-sin-senal" className={`flex items-start gap-3 rounded-2xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 ${className}`}>
          <WifiOff aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="min-w-0 break-words">
            <strong>Sin conexión: ves lo último guardado{fecha ? ` (${fechaCO(new Date(fecha).toISOString())})` : ''}.</strong> {conActas ? 'Puedes llenar, firmar y finalizar actas: quedan en este celular y suben al volver la señal. Para el PDF, enviar, subir fotos o administrar necesita conexión.' : 'Para guardar, crear, finalizar, enviar, subir o administrar necesita conexión.'}
          </p>
        </div>
      )}
    </div>
  )
}

export default function AvisoSinSenal({ className = '' }: { className?: string }) {
  return useSinSenalActivo() ? <Aviso className={className} /> : null
}
