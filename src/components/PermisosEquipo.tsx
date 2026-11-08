import { useEffect, useMemo, useState } from 'react'
import { Crown, Lock, UsersRound } from 'lucide-react'
import { api } from '../lib/api.ts'
import { puede, useSesion, type Usuario } from '../lib/sesion.tsx'

// «Equipo por subcomponente»: Permisos se ve por subcomponente. A la izquierda los subcomponentes de cada componente; a la derecha
// la persona (en una lista), si es la líder de su subcomponente principal y sus permisos agrupados por módulo.

export type PersonaEquipo = Usuario & { subcomponenteId: number | null; apoyo: number[]; lider: boolean }
interface Comp {
  id: number
  nombre: string
  sigla: string
}
interface Sub {
  id: number
  componenteId: number
  nombre: string
}

const GRUPOS: { modulo: string; permisos: [string, string, string][] }[] = [
  {
    modulo: 'Actas',
    permisos: [
      ['actas.usar', 'Crear, llenar y finalizar sus actas', 'Y cargar las fotos de sus actas.'],
      ['actas.todas', 'Ver las actas de su subcomponente', 'Las abre y baja el PDF; no las puede cambiar.'],
      ['actas.borrar', 'Eliminar sus borradores', 'Pide confirmar dos veces.'],
    ],
  },
  {
    modulo: 'Evidencias',
    permisos: [
      ['evidencias.usar', 'Ver las evidencias de sus actas', 'Entra al módulo Evidencias.'],
      ['evidencias.todas', 'Ver las evidencias de su subcomponente', 'Todas las fotos de las actas del subcomponente.'],
    ],
  },
  {
    modulo: 'Visitas',
    permisos: [
      ['visitas.registrar', 'Ver sus visitas', 'En el mapa y en la lista.'],
      ['visitas.ver', 'Ver las visitas de su subcomponente', 'De todas las personas del subcomponente.'],
    ],
  },
]
const DE_TODOS = ['actas.todas', 'evidencias.todas', 'visitas.ver']

export default function PermisosEquipo({ usuarios, componentes, subcomponentes, ofrecidos, guardarPermisos, cambiarUsuario }: {
  usuarios: PersonaEquipo[]
  componentes: Comp[]
  subcomponentes: Sub[]
  ofrecidos: string[]
  guardarPermisos: (u: PersonaEquipo, permisos: string[]) => Promise<void>
  cambiarUsuario: (u: PersonaEquipo) => void
}) {
  const [subId, setSubId] = useState<number | null>(subcomponentes[0]?.id ?? null)
  const [personaId, setPersonaId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const sub = subcomponentes.find((s) => s.id === subId) ?? null
  const miembros = useMemo(
    () => usuarios.filter((u) => u.rol !== 'admin' && u.rol !== 'admin-componente' && (u.subcomponenteId === subId || u.apoyo.includes(subId ?? -1))).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [usuarios, subId],
  )
  const persona = miembros.find((u) => u.id === personaId) ?? miembros[0] ?? null
  useEffect(() => setError(''), [subId, personaId])
  const cuenta = (id: number) => usuarios.filter((u) => u.rol !== 'admin' && u.rol !== 'admin-componente' && (u.subcomponenteId === id || u.apoyo.includes(id))).length
  const principalDe = (u: PersonaEquipo) => subcomponentes.find((s) => s.id === u.subcomponenteId)

  // «Líderes por administrador de componente»: la administradora de componente solo marca líderes si el administrador general se lo dio
  const { usuario: yo } = useSesion()
  const sinLider = yo?.rol === 'admin-componente' && !puede(yo, 'lideres.marcar')
  const marcarLider = async (u: PersonaEquipo, lider: boolean) => {
    setError('')
    try {
      await api(`/componentes/usuario/${u.id}`, { method: 'PUT', body: { lider } })
      // la líder ve lo de todo su subcomponente; al quitarla, vuelve a ver solo lo suyo
      const permisos = lider ? [...new Set([...u.permisos, ...DE_TODOS.filter((p) => ofrecidos.includes(p))])] : u.permisos.filter((p) => !DE_TODOS.includes(p))
      cambiarUsuario({ ...u, lider })
      await guardarPermisos({ ...u, lider }, permisos)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div data-guia="permisos-tabla" className="grid gap-5 md:grid-cols-[16rem_minmax(0,1fr)] md:items-start">
      <nav aria-label="Subcomponentes" className="space-y-4">
        <p className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm text-slate-600 ring-1 ring-black/5">
          <Lock aria-hidden className="size-4 shrink-0 text-escudo-verde-oscuro" />
          <span><span className="font-semibold text-slate-900">Administrador</span> · siempre puede todo</span>
        </p>
        {componentes.map((c) => {
          const suyos = subcomponentes.filter((s) => s.componenteId === c.id)
          if (!suyos.length) return null
          return (
            <div key={c.id}>
              <p className="mb-1.5 px-1 text-xs font-semibold text-slate-500">{c.nombre} · {c.sigla}</p>
              <ul className="space-y-1.5">
                {suyos.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-current={s.id === subId ? 'true' : undefined}
                      onClick={() => {
                        setSubId(s.id)
                        setPersonaId(null)
                      }}
                      className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl bg-white px-3 text-left ring-1 ring-black/5 transition-colors hover:bg-sky-50 aria-[current]:bg-sky-50 aria-[current]:ring-2 aria-[current]:ring-sky-700"
                    >
                      <span className="font-medium">{s.nombre}</span>
                      <span className="text-xs tabular-nums text-slate-500">{cuenta(s.id)} persona{cuenta(s.id) === 1 ? '' : 's'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        {!subcomponentes.length && <p className="text-sm text-slate-600">Todavía no hay subcomponentes. Créalos en <a href="#/componentes" className="text-sky-800 underline">Componentes</a>.</p>}
      </nav>

      {sub && (
        <section aria-labelledby="sub-titulo" className="min-w-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-black/5 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="mr-auto">
              <h3 id="sub-titulo" className="text-lg font-bold">{sub.nombre}</h3>
              <p className="text-sm text-slate-600">{componentes.find((c) => c.id === sub.componenteId)?.nombre}</p>
            </div>
            {miembros.length > 0 && (
              <label className="block w-full sm:w-72">
                <span className="text-sm font-medium">Persona</span>
                <select value={persona?.id ?? ''} onChange={(e) => setPersonaId(Number(e.target.value))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3">
                  {miembros.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}{u.subcomponenteId === sub.id ? (u.lider ? ' · líder' : '') : ' · de apoyo'}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {!miembros.length && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              <UsersRound aria-hidden className="size-5 shrink-0" />
              Nadie pertenece a este subcomponente. Asígnalo en <a href="#/componentes" className="text-sky-800 underline">Componentes</a>.
            </p>
          )}

          {persona && (
            <>
              <div className="rounded-xl bg-slate-50 p-3">
                {persona.subcomponenteId === sub.id ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="mr-auto flex items-center gap-2 font-medium">
                      <Crown aria-hidden className="size-5 text-escudo-oro" />
                      ¿Es la líder de {sub.nombre}?
                    </p>
                    <div role="radiogroup" aria-label={`Líder de ${sub.nombre}`} className="inline-flex gap-1 rounded-xl bg-white p-1 ring-1 ring-black/5">
                      {[
                        [true, 'Sí'],
                        [false, 'No'],
                      ].map(([v, t]) => (
                        <button
                          key={String(v)}
                          type="button"
                          role="radio"
                          aria-checked={persona.lider === v}
                          disabled={!persona.activo || sinLider}
                          onClick={() => persona.lider !== v && marcarLider(persona, v as boolean)}
                          className="min-h-10 min-w-16 rounded-lg px-4 text-sm font-semibold text-slate-700 aria-checked:bg-sky-700 aria-checked:text-white disabled:opacity-50"
                        >
                          {t as string}
                        </button>
                      ))}
                    </div>
                    {sinLider && <p className="basis-full text-xs text-slate-600">Marcar líderes lo da el administrador general. Pídeselo si lo necesitas.</p>}
                    <p className="basis-full text-xs text-slate-600">{persona.lider ? 'Como líder ve todas las actas, evidencias y visitas del subcomponente.' : 'Permisos normales: ve lo suyo, salvo lo que marques abajo.'}</p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">
                    Aquí apoya. Su subcomponente principal es <strong>{principalDe(persona)?.nombre ?? 'ninguno'}</strong>: el líder se marca allá.
                  </p>
                )}
              </div>

              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

              <div className="space-y-3">
                {GRUPOS.map((g) => {
                  const visibles = g.permisos.filter(([id]) => ofrecidos.includes(id))
                  if (!visibles.length) return null
                  return (
                    <fieldset key={g.modulo} className="rounded-xl p-3 ring-1 ring-black/5">
                      <legend className="px-1 text-sm font-semibold">{g.modulo}</legend>
                      <div className="grid gap-x-6 sm:grid-cols-2">
                        {visibles.map(([id, nombre, ayuda]) => {
                          // la líder ya ve todo lo de su subcomponente principal
                          const porLider = persona.lider && persona.subcomponenteId === sub.id && DE_TODOS.includes(id)
                          return (
                          <label key={id} className="flex min-h-12 items-start gap-3 py-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-5 shrink-0"
                              disabled={!persona.activo || porLider}
                              checked={porLider || persona.permisos.includes(id)}
                              onChange={(e) => guardarPermisos(persona, e.target.checked ? [...persona.permisos, id] : persona.permisos.filter((p) => p !== id))}
                            />
                            <span>
                              <span className="block text-sm font-medium">{nombre}</span>
                              <span className="block text-xs text-slate-500">{porLider ? 'Lo tiene por ser la líder.' : ayuda}</span>
                            </span>
                          </label>
                          )
                        })}
                      </div>
                    </fieldset>
                  )
                })}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}
