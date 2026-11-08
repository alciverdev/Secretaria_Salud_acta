import { permisosGestionOfrecidos, permisosOfrecidos } from '../../shared/visitas.js'
import { useControl } from '../lib/control.tsx'

// «Permisos del administrador de componente»: lo que el general le deja ver de todo lo de sus componentes
const VER_TODO: Record<string, string> = { 'actas.todas': 'Ver todas las actas de sus componentes', 'evidencias.todas': 'Ver todas las evidencias de sus componentes', 'visitas.ver': 'Ver todas las visitas de sus componentes' }

/** Panel «Qué puede hacer» de un administrador de componente: tres grupos de casillas que se guardan al instante. Lo usan Usuarios y Permisos. */
export default function PanelAdminComponente({ permisos, alCambiar, deshabilitado }: { permisos: string[]; alCambiar: (nuevos: string[]) => void; deshabilitado?: boolean }) {
  const { content } = useControl()
  const gestion = permisosGestionOfrecidos(content)
  const aprobados = permisosOfrecidos(content)
  const trabajo = aprobados.filter((p) => !VER_TODO[p.id])
  const verTodo = aprobados.filter((p) => VER_TODO[p.id])
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Qué puede hacer</p>
      {([['Administrar a su gente', gestion], ['Su propio trabajo', trabajo], ['Ver todo lo de sus componentes', verTodo.map((p) => ({ ...p, label: VER_TODO[p.id]! }))]] as const).map(([titulo, lista]) =>
        lista.length > 0 && (
          <fieldset key={titulo} className="rounded-xl p-3 ring-1 ring-black/5">
            <legend className="px-1 text-sm font-medium">{titulo}</legend>
            <div className="grid gap-x-6 sm:grid-cols-2">
              {lista.map((p) => (
                <label key={p.id} className="flex min-h-11 items-start gap-2 py-1.5 text-sm" title={p.desc}>
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0" disabled={deshabilitado} checked={permisos.includes(p.id)} onChange={(e) => alCambiar(e.target.checked ? [...permisos, p.id] : permisos.filter((x) => x !== p.id))} />
                  <span>
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-xs text-slate-500">{p.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ),
      )}
    </div>
  )
}
