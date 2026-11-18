import { useId } from 'react'
import { LIMITE_ENVIO_PDF_BYTES } from '../../shared/almacenPdf.js'
import { useNovedad } from '../lib/novedad.ts'

// NOVEDAD:pdf-guardado-cargas — la casilla «¿Guardar el PDF cargado?», un solo componente para todas las cargas (contratos, actas de inicio, adiciones y, más adelante, CDP y RP).
// «No guardar» viene MARCADO: sin tocarlo, el PDF no sale del equipo (solo viaja el texto leído). Sin la novedad aprobada no se pinta nada.
// El límite que se anuncia es el REAL al enviar (4,5 MB: lo que aceptan plataformas como Vercel por petición; el almacén admite hasta 5 MB), y el aviso se ve desde que se elige el PDF, con la casilla marcada o no.
const MAX_MB = (LIMITE_ENVIO_PDF_BYTES / 1_000_000).toLocaleString('es-CO')

export default function GuardarPdf({ noGuardar = true, cambiar, bloqueada = false, tamano }: { noGuardar?: boolean; cambiar: (noGuardar: boolean) => void; bloqueada?: boolean; tamano?: number }) {
  const on = useNovedad('pdf-guardado-cargas')
  const id = useId()
  if (!on) return null
  const grande = typeof tamano === 'number' && tamano > LIMITE_ENVIO_PDF_BYTES
  return (
    <fieldset data-guia="guardar-pdf" disabled={bloqueada} className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <legend className="px-1 text-sm font-bold text-slate-700">¿Guardar el PDF cargado?</legend>
      <label htmlFor={id} className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
        <input id={id} type="checkbox" className="size-6 shrink-0" checked={noGuardar} onChange={(e) => cambiar(e.target.checked)} aria-describedby={`${id}-ayuda`} />
        No guardar
      </label>
      <p id={`${id}-ayuda`} className="text-sm text-slate-700">
        {noGuardar
          ? 'El PDF no sale de tu equipo: solo se guarda el texto leído que ves aquí.'
          : 'Al guardar se envía el PDF y queda como soporte de este documento. No se borra y solo lo ven quienes ven los montos del contrato y quien lo sube.'}
      </p>
      <p className="text-sm text-slate-700">Para guardar el archivo, el PDF puede pesar hasta {MAX_MB} MB.</p>
      {grande ? <p role="alert" className="text-sm font-semibold text-red-800">Este PDF pesa más de {MAX_MB} MB: no se podrá guardar el archivo (el documento sí se guarda).</p> : null}
    </fieldset>
  )
}
