// NOVEDAD:filtro-por-concepto — chips para filtrar las actas por su concepto (mismo estilo que los filtros de estado)
export type Concepto = '' | 'favorable' | 'requerimientos' | 'desfavorable'
const OPCIONES: { id: Concepto; texto: string }[] = [
  { id: '', texto: 'Todos los conceptos' },
  { id: 'favorable', texto: 'Favorable' },
  { id: 'requerimientos', texto: 'Favorable con requerimientos' },
  { id: 'desfavorable', texto: 'Desfavorable' },
]

export default function FiltroConcepto({ valor, alCambiar }: { valor: Concepto; alCambiar: (c: Concepto) => void }) {
  return (
    <div data-guia="filtro-concepto" className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por concepto">
      {OPCIONES.map((o) => (
        <button key={o.id || 'todos'} type="button" aria-pressed={valor === o.id} onClick={() => alCambiar(o.id)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
          {o.texto}
        </button>
      ))}
    </div>
  )
}
