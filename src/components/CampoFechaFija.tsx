// NOVEDAD:acta-fecha-del-dia (y NOVEDAD:sin-senal-actas) — la fecha principal del acta: se ve, pero no se puede cambiar.
export default function CampoFechaFija({ etiqueta, valor, guia }: { etiqueta: string; valor: string; guia?: string }) {
  return (
    <label data-guia={guia} className="block space-y-1">
      <span className="text-sm font-medium">{etiqueta}</span>
      <input type="date" value={valor} readOnly disabled className="min-h-11 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-slate-700" />
      <span className="block text-xs text-slate-600">Es el día en que se creó el acta: no se puede cambiar.</span>
    </label>
  )
}
