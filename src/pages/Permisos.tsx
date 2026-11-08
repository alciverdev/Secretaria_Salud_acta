import { useCallback, useEffect, useState } from 'react'
import Paginado from '../components/Paginado.tsx'
import PermisosPorNivel from '../components/PermisosPorNivel.tsx'
import PermisosEquipo, { type PersonaEquipo } from '../components/PermisosEquipo.tsx'
import { useNovedad } from '../lib/novedad.ts'
import { api } from '../lib/api.ts'
import type { Usuario } from '../lib/sesion.tsx'

interface Permiso {
  id: string
  label: string
  desc: string
}

/** Módulo Permisos: qué puede hacer cada persona. En el celular, una tarjeta por persona; en pantallas grandes, una tabla. */
export default function Permisos() {
  const [permisos, setPermisos] = useState<Permiso[]>([])
  const [lista, setLista] = useState<Usuario[]>([])
  const [error, setError] = useState('')
  // «Permisos por módulo con tres niveles»: Sin acceso · Solo las suyas · De todos
  const porNivel = useNovedad('permisos-por-niveles')
  // «Equipo por subcomponente»: el servidor manda componentes y subcomponentes y la pantalla es por subcomponente
  const [equipo, setEquipo] = useState<{ componentes: { id: number; nombre: string; sigla: string }[]; subcomponentes: { id: number; componenteId: number; nombre: string }[] } | null>(null)

  const cargar = useCallback(() => {
    api<{ permisos: Permiso[]; usuarios: Usuario[]; componentes?: { id: number; nombre: string; sigla: string }[]; subcomponentes?: { id: number; componenteId: number; nombre: string }[] }>('/permisos')
      .then((d) => {
        setPermisos(d.permisos)
        setLista(d.usuarios)
        setEquipo(d.componentes && d.subcomponentes ? { componentes: d.componentes, subcomponentes: d.subcomponentes } : null)
      })
      .catch((e) => setError(e.message))
  }, [])
  useEffect(cargar, [cargar])

  const cambiar = (u: Usuario, permiso: string, si: boolean) => guardar(u, si ? [...u.permisos, permiso] : u.permisos.filter((p) => p !== permiso))
  const guardar = async (u: Usuario, nuevos: string[]) => {
    setError('')
    // la casilla cambia al instante; si el servidor no lo acepta, vuelve a como estaba
    setLista((l) => l.map((x) => (x.id === u.id ? { ...x, permisos: nuevos } : x)))
    try {
      const { usuario } = await api<{ usuario: Usuario }>(`/permisos/${u.id}`, { method: 'PUT', body: { permisos: nuevos.filter((p) => permisos.some((x) => x.id === p)) } })
      setLista((l) => l.map((x) => (x.id === u.id ? { ...x, ...usuario } : x)))
    } catch (err) {
      setLista((l) => l.map((x) => (x.id === u.id ? u : x)))
      setError((err as Error).message)
    }
  }

  const personas = lista.filter((u) => u.rol !== 'admin' && u.rol !== 'admin-componente')
  if (equipo)
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold sm:text-2xl">Permisos</h2>
          <p className="text-sm text-slate-600">Elige un subcomponente y una persona: si es la líder y qué puede hacer en cada módulo. Se guarda al instante.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <PermisosEquipo
          usuarios={lista as PersonaEquipo[]}
          componentes={equipo.componentes}
          subcomponentes={equipo.subcomponentes}
          ofrecidos={permisos.map((p) => p.id)}
          guardarPermisos={guardar}
          cambiarUsuario={(u) => setLista((l) => l.map((x) => (x.id === u.id ? u : x)))}
        />
      </div>
    )
  if (porNivel)
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold sm:text-2xl">Permisos</h2>
          <p className="text-sm text-slate-600">Elige para cada persona y cada módulo: sin acceso, solo lo suyo o lo de todo el equipo. Se guarda al instante. El administrador lo tiene todo.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {!personas.length && <p className="text-slate-600">Todavía no hay personas. Créalas en Usuarios.</p>}
        <PermisosPorNivel personas={personas} ofrecidos={permisos.map((p) => p.id)} guardar={guardar} />
      </div>
    )
  const casilla = (u: Usuario, p: Permiso) => (
    <input type="checkbox" className="size-6" aria-label={`${p.label} — ${u.nombre}`} disabled={!u.activo} checked={u.permisos.includes(p.id)} onChange={(e) => cambiar(u, p.id, e.target.checked)} />
  )

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold sm:text-2xl">Permisos</h2>
        <p className="text-sm text-slate-600">Marca qué puede hacer cada persona. Se guarda al instante. El administrador lo tiene todo.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <dl className="grid gap-2 sm:grid-cols-2">
        {permisos.map((p) => (
          <div key={p.id} className="rounded-xl bg-white p-3 ring-1 ring-black/5">
            <dt className="font-semibold">{p.label}</dt>
            <dd className="text-sm text-slate-600">{p.desc}</dd>
          </div>
        ))}
      </dl>

      {!personas.length && <p className="text-slate-600">Todavía no hay personas. Créalas en Usuarios.</p>}

      <div data-guia="permisos-tabla" data-vacio={!personas.length ? '' : undefined}>
        <Paginado items={personas} etiqueta="personas">
          {(pagina) => (
            <>
        {/* Celular y tableta angosta: una tarjeta por persona */}
        <ul className="space-y-3 md:hidden">
          {pagina.map((u) => (
            <li key={u.id} className={`rounded-2xl bg-white p-4 ring-1 ring-black/5 ${u.activo ? '' : 'opacity-60'}`}>
              <p className="font-semibold">{u.nombre}</p>
              <p className="text-sm text-slate-500">{u.usuario}{u.activo ? '' : ' · desactivado'}</p>
              <div className="mt-2 grid gap-1">
                {permisos.map((p) => (
                  <label key={p.id} className="flex min-h-11 items-center gap-3">
                    {casilla(u, p)}
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>

        {/* Pantallas grandes: tabla */}
        {personas.length > 0 && (
          <div className="hidden overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5 md:block">
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 text-sm text-slate-600">
                <tr>
                  <th scope="col" className="p-3 font-semibold">Persona</th>
                  {permisos.map((p) => (
                    <th key={p.id} scope="col" className="p-3 text-center font-semibold">{p.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagina.map((u) => (
                  <tr key={u.id} className={u.activo ? '' : 'opacity-60'}>
                    <th scope="row" className="p-3 font-normal">
                      <span className="block font-semibold">{u.nombre}</span>
                      <span className="text-sm text-slate-500">{u.usuario}{u.activo ? '' : ' · desactivado'}</span>
                    </th>
                    {permisos.map((p) => (
                      <td key={p.id} className="p-3 text-center">{casilla(u, p)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
            </>
          )}
        </Paginado>
      </div>
    </div>
  )
}
