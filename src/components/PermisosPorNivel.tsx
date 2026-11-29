import Paginado from './Paginado.tsx'
import type { Usuario } from '../lib/sesion.tsx'

// «Permisos por módulo con tres niveles»: en vez de una casilla por permiso, cada persona tiene por módulo
// Sin acceso · Solo las suyas · De todos (y en Actas, «Puede eliminar sus borradores»). Por dentro son los mismos permisos.

type Nivel = 'no' | 'suyas' | 'todos'
interface Modulo {
  nombre: string
  desc: [string, string]
  suyas: string
  todos: string
}
const MODULOS: Modulo[] = [
  { nombre: 'Visitas', desc: ['Registra sus visitas y ve solo las suyas.', 'Registra y ve en el mapa las visitas de todo el equipo.'], suyas: 'visitas.registrar', todos: 'visitas.ver' },
  { nombre: 'Actas', desc: ['Crea, llena y finaliza sus actas.', 'Además ve las actas de todo el equipo (sin cambiarlas).'], suyas: 'actas.usar', todos: 'actas.todas' },
  { nombre: 'Evidencias', desc: ['Ve las fotos de sus actas.', 'Ve las actas y fotos de todo el equipo.'], suyas: 'evidencias.usar', todos: 'evidencias.todas' },
]
const NIVELES: [Nivel, string][] = [['no', 'Sin acceso'], ['suyas', 'Solo las suyas'], ['todos', 'De todos']]
const BORRAR = 'actas.borrar'

export default function PermisosPorNivel({ personas, ofrecidos, guardar }: { personas: Usuario[]; ofrecidos: string[]; guardar: (u: Usuario, permisos: string[]) => void }) {
  const modulos = MODULOS.filter((m) => ofrecidos.includes(m.suyas))
  const nivel = (u: Usuario, m: Modulo): Nivel => (u.permisos.includes(m.todos) ? 'todos' : u.permisos.includes(m.suyas) ? 'suyas' : 'no')
  const poner = (u: Usuario, m: Modulo, n: Nivel) => {
    let p = u.permisos.filter((x) => x !== m.suyas && x !== m.todos)
    if (n !== 'no') p.push(m.suyas)
    if (n === 'todos' && ofrecidos.includes(m.todos)) p.push(m.todos)
    // sin Actas no tiene sentido eliminar borradores
    if (m.suyas === 'actas.usar' && n === 'no') p = p.filter((x) => x !== BORRAR && x !== 'actas.descartar')
    guardar(u, p)
  }
  return (
    <div data-guia="permisos-tabla" data-vacio={!personas.length ? '' : undefined} className="space-y-3">
      <Paginado items={personas} etiqueta="personas">
        {(pagina) => (
          <ul className="space-y-3">
            {pagina.map((u) => (
              <li key={u.id} className={`rounded-2xl bg-white p-4 ring-1 ring-black/5 ${u.activo ? '' : 'opacity-60'}`}>
                <p className="font-semibold">{u.nombre}</p>
                <p className="text-sm text-slate-500">{u.usuario}{u.activo ? '' : ' · desactivado'}</p>
                <div className="mt-3 divide-y divide-slate-100">
                  {modulos.map((m) => {
                    const actual = nivel(u, m)
                    return (
                      <div key={m.nombre} className="grid gap-2 py-3 md:grid-cols-[9rem_1fr] md:items-center">
                        <p className="font-medium">{m.nombre}</p>
                        <div>
                          <div role="radiogroup" aria-label={`${m.nombre} — ${u.nombre}`} className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                            {NIVELES.filter(([n]) => n !== 'todos' || ofrecidos.includes(m.todos)).map(([n, t]) => (
                              <button
                                key={n}
                                type="button"
                                role="radio"
                                aria-checked={actual === n}
                                disabled={!u.activo}
                                onClick={() => actual !== n && poner(u, m, n)}
                                className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-700 aria-checked:bg-sky-700 aria-checked:text-white aria-checked:shadow disabled:opacity-50"
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                          {actual !== 'no' && <p className="mt-1 text-xs text-slate-500">{m.desc[actual === 'todos' ? 1 : 0]}</p>}
                          {m.suyas === 'actas.usar' && actual !== 'no' && ofrecidos.includes(BORRAR) && (
                            <label className="mt-2 flex min-h-11 items-center gap-3 text-sm">
                              <input
                                type="checkbox"
                                className="size-5"
                                disabled={!u.activo}
                                checked={u.permisos.includes(BORRAR)}
                                onChange={(e) => guardar(u, e.target.checked ? [...u.permisos, BORRAR] : u.permisos.filter((x) => x !== BORRAR))}
                              />
                              Puede eliminar sus borradores
                            </label>
                          )}
                          {/* NOVEDAD:sin-senal-actas */}
                          {m.suyas === 'actas.usar' && actual !== 'no' && ofrecidos.includes('actas.descartar') && (
                            <label className="mt-2 flex min-h-11 items-center gap-3 text-sm">
                              <input
                                type="checkbox"
                                className="size-5"
                                disabled={!u.activo}
                                checked={u.permisos.includes('actas.descartar')}
                                onChange={(e) => guardar(u, e.target.checked ? [...u.permisos, 'actas.descartar'] : u.permisos.filter((x) => x !== 'actas.descartar'))}
                              />
                              Puede descartar actas sin subir
                            </label>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Paginado>
    </div>
  )
}
