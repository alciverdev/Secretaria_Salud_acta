import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Crown, Lock, UsersRound } from 'lucide-react'
import { api } from '../lib/api.ts'
import PanelAdminComponente from './PanelAdminComponente.tsx'
import { useNovedad } from '../lib/novedad.ts'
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
      ['actas.descartar', 'Descartar actas sin subir', 'Quitar del celular lo que aún no ha subido.'], // NOVEDAD:sin-senal-actas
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

/** «Plantillas de permisos»: puntos de partida que se aplican con un toque y luego se ajustan casilla por casilla. */
const PLANTILLAS: { id: string; nombre: string; ayuda: string; permisos: string[] }[] = [
  { id: 'funcionario', nombre: 'Funcionario', ayuda: 'Hace sus actas, ve sus evidencias y visitas y borra sus borradores.', permisos: ['actas.usar', 'evidencias.usar', 'visitas.registrar', 'actas.borrar'] },
  { id: 'funcionario-equipo', nombre: 'Funcionario con vista del equipo', ayuda: 'Lo de Funcionario y además ve todo lo de su subcomponente.', permisos: ['actas.usar', 'evidencias.usar', 'visitas.registrar', 'actas.borrar', 'actas.todas', 'evidencias.todas', 'visitas.ver'] },
  { id: 'consulta', nombre: 'Solo consulta', ayuda: 'Solo mira las actas, evidencias y visitas del subcomponente.', permisos: ['visitas.ver', 'actas.todas', 'evidencias.todas'] },
]
const TODOS_LOS_DE_GRUPOS = GRUPOS.flatMap((g) => g.permisos.map(([id]) => id))

/** Resumen corto de lo que puede hacer en cada módulo, en chips. */
function resumenChips(permisos: string[], ofrecidos: string[], comoLider: boolean) {
  const nivel = (usar: string, todas: string) => (comoLider || permisos.includes(todas) ? 'todas' : permisos.includes(usar) ? 'suyas' : 'sin acceso')
  return [
    ['Actas', nivel('actas.usar', 'actas.todas'), ofrecidos.includes('actas.usar') || ofrecidos.includes('actas.todas')],
    ['Evidencias', nivel('evidencias.usar', 'evidencias.todas'), ofrecidos.includes('evidencias.usar') || ofrecidos.includes('evidencias.todas')],
    ['Visitas', nivel('visitas.registrar', 'visitas.ver'), ofrecidos.includes('visitas.registrar') || ofrecidos.includes('visitas.ver')],
  ].filter(([, , of]) => of) as [string, string, boolean][]
}

export default function PermisosEquipo({ usuarios, componentes, subcomponentes, ofrecidos, guardarPermisos, cambiarUsuario }: {
  usuarios: PersonaEquipo[]
  componentes: Comp[]
  subcomponentes: Sub[]
  ofrecidos: string[]
  guardarPermisos: (u: PersonaEquipo, permisos: string[]) => Promise<void>
  cambiarUsuario: (u: PersonaEquipo) => void
}) {
  // «Opciones de la líder editables»: las casillas «de todos» de la líder se marcan y desmarcan una por una
  const editables = useNovedad('lider-opciones-editables')
  // «Plantillas de permisos»: plantillas arriba, resumen en chips y grupos plegables
  const plantillas = useNovedad('permisos-plantillas')
  const [subId, setSubId] = useState<number | null>(subcomponentes[0]?.id ?? null)
  const [personaId, setPersonaId] = useState<number | null>(null)
  const [error, setError] = useState('')
  // «Permisos del administrador de componente en Permisos»: solo el administrador general ve la entrada «Administradores de componente»
  const { usuario: yo } = useSesion()
  const enPermisos = useNovedad('admin-permisos-en-permisos') && puede(yo, 'usuarios.admin')
  // NOVEDAD:permisos-delegados-acotados — el administrador de componente solo da permisos que él tiene (y sin Equipo por subcomponente no da los «de todos»); lo que ya tenía la persona se conserva
  const acotado = useNovedad('permisos-delegados-acotados') && !puede(yo, 'usuarios.admin')
  const conEquipo = useNovedad('equipo-subcomponentes')
  const puedeDar = (p: PersonaEquipo, id: string) => !acotado || p.permisos.includes(id) || (puede(yo, id) && (conEquipo || !DE_TODOS.includes(id)))
  const nombreDePermiso = (id: string) => GRUPOS.flatMap((g) => g.permisos).find(([x]) => x === id)?.[1] ?? id
  const admins = useMemo(() => usuarios.filter((u) => u.rol === 'admin-componente').sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [usuarios])
  const idDeLaRuta = () => Number(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('persona')) || null
  const [verAdmins, setVerAdmins] = useState(() => enPermisos && admins.some((u) => u.id === idDeLaRuta()))
  const [adminId, setAdminId] = useState<number | null>(() => (admins.some((u) => u.id === idDeLaRuta()) ? idDeLaRuta() : null))
  useEffect(() => {
    // el enlace «Permisos de esta persona» de Usuarios deja a la persona en la dirección
    const leer = () => {
      const id = idDeLaRuta()
      if (enPermisos && id && admins.some((u) => u.id === id)) {
        setVerAdmins(true)
        setAdminId(id)
      }
    }
    window.addEventListener('hashchange', leer)
    return () => window.removeEventListener('hashchange', leer)
  }, [enPermisos, admins])
  const admin = admins.find((u) => u.id === adminId) ?? admins[0] ?? null
  const guardarAdmin = async (u: PersonaEquipo, permisos: string[]) => {
    setError('')
    // la casilla cambia al instante; si el servidor no lo acepta, vuelve a como estaba
    cambiarUsuario({ ...u, permisos })
    try {
      const { usuario } = await api<{ usuario: Usuario }>(`/usuarios/${u.id}`, { method: 'PUT', body: { permisos } })
      cambiarUsuario({ ...u, ...usuario })
    } catch (e) {
      cambiarUsuario(u)
      setError((e as Error).message)
    }
  }
  const sub = !verAdmins ? subcomponentes.find((s) => s.id === subId) ?? null : null
  const miembros = useMemo(
    () => usuarios.filter((u) => u.rol !== 'admin' && u.rol !== 'admin-componente' && (u.subcomponenteId === subId || u.apoyo.includes(subId ?? -1))).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [usuarios, subId],
  )
  const persona = miembros.find((u) => u.id === personaId) ?? miembros[0] ?? null
  useEffect(() => setError(''), [subId, personaId, verAdmins, adminId])
  const cuenta = (id: number) => usuarios.filter((u) => u.rol !== 'admin' && u.rol !== 'admin-componente' && (u.subcomponenteId === id || u.apoyo.includes(id))).length
  const principalDe = (u: PersonaEquipo) => subcomponentes.find((s) => s.id === u.subcomponenteId)

  // «Líderes por administrador de componente»: la administradora de componente solo marca líderes si el administrador general se lo dio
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
    <div data-guia="permisos-tabla" data-vacio={!usuarios.length ? '' : undefined} className="grid gap-5 md:grid-cols-[16rem_minmax(0,1fr)] md:items-start">
      <nav aria-label="Subcomponentes" data-guia="permisos-subs" className="space-y-4">
        <p className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm text-slate-600 ring-1 ring-black/5">
          <Lock aria-hidden className="size-4 shrink-0 text-escudo-verde-oscuro" />
          <span><span className="font-semibold text-slate-900">Administrador</span> · siempre puede todo</span>
        </p>
        {enPermisos && admins.length > 0 && (
          <button
            type="button"
            data-guia="permisos-admins-boton"
            aria-current={verAdmins ? 'true' : undefined}
            onClick={() => setVerAdmins(true)}
            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl bg-white px-3 text-left ring-1 ring-black/5 transition-colors hover:bg-sky-50 aria-[current]:bg-sky-50 aria-[current]:ring-2 aria-[current]:ring-sky-700"
          >
            <span className="font-medium">Administradores de componente</span>
            <span className="text-xs tabular-nums text-slate-500">{admins.length} persona{admins.length === 1 ? '' : 's'}</span>
          </button>
        )}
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
                      data-perm-sub={cuenta(s.id)}
                      aria-current={!verAdmins && s.id === subId ? 'true' : undefined}
                      onClick={() => {
                        setVerAdmins(false)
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

      {verAdmins && enPermisos && admin && (
        <section aria-labelledby="admins-titulo" className="min-w-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-black/5 sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="mr-auto">
              <h3 id="admins-titulo" className="text-lg font-bold">Administradores de componente</h3>
              <p className="text-sm text-slate-600">Lo que cada uno puede hacer en sus componentes. Se guarda al instante.</p>
            </div>
            <label className="block w-full sm:w-72">
              <span className="text-sm font-medium">Persona</span>
              <select value={admin.id} onChange={(e) => setAdminId(Number(e.target.value))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3">
                {admins.map((u) => (
                  <option key={u.id} value={u.id}>{u.nombre}{u.activo ? '' : ' · desactivado'}</option>
                ))}
              </select>
            </label>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div data-guia="admin-permisos">
            <PanelAdminComponente key={admin.id} permisos={admin.permisos} deshabilitado={!admin.activo} alCambiar={(nuevos) => guardarAdmin(admin, nuevos)} />
          </div>
        </section>
      )}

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
                <select data-guia="permisos-persona" value={persona?.id ?? ''} onChange={(e) => setPersonaId(Number(e.target.value))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3">
                  {miembros.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}{u.subcomponenteId === sub.id ? (u.lider ? ' · líder' : '') : ' · de apoyo'}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* NOVEDAD:permisos-delegados-acotados: el aviso (y lo que la guía señala): una línea corta, no toda la pantalla */}
          {acotado && (
            <p data-guia="permisos-delegables" className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Solo puedes dar permisos que tú tienes; los demás salen bloqueados.
            </p>
          )}

          {!miembros.length && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              <UsersRound aria-hidden className="size-5 shrink-0" />
              Nadie pertenece a este subcomponente. Asígnalo en <a href="#/componentes" className="text-sky-800 underline">Componentes</a>.
            </p>
          )}

          {persona && (
            <>
              <div data-guia="permisos-lider" className="rounded-xl bg-slate-50 p-3">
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
                    <p className="basis-full text-xs text-slate-600">{persona.lider ? (editables ? 'Al marcarla líder se le marcan por defecto las actas, evidencias y visitas del subcomponente; abajo puedes quitar o poner cada una.' : 'Como líder ve todas las actas, evidencias y visitas del subcomponente.') : 'Permisos normales: ve lo suyo, salvo lo que marques abajo.'}</p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">
                    Aquí apoya. Su subcomponente principal es <strong>{principalDe(persona)?.nombre ?? 'ninguno'}</strong>: el líder se marca allá.
                  </p>
                )}
              </div>

              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

              {plantillas && (
                <div data-guia="permisos-plantillas" className="space-y-2">
                  <p className="text-sm font-semibold">Plantillas</p>
                  <p className="text-xs text-slate-600">Toca una para ponerle esos permisos a {persona.nombre.split(' ')[0]}; después ajusta lo que haga falta.</p>
                  <div className="flex flex-wrap gap-2">
                    {PLANTILLAS.map((t) => {
                      const ids = t.permisos.filter((id) => ofrecidos.includes(id))
                      if (!ids.length) return null
                      // NOVEDAD:permisos-delegados-acotados: si falta algún permiso de la plantilla, no se puede dar y se dice cuál necesita
                      const faltan = ids.filter((id) => !puedeDar(persona, id))
                      if (faltan.length)
                        return (
                          <span key={t.id} className="flex flex-col">
                            <button type="button" disabled aria-describedby={`falta-${t.id}`} title={t.ayuda} className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-500 opacity-60">{t.nombre}</button>
                            <span id={`falta-${t.id}`} className="px-2 text-xs text-slate-600">Necesitas el permiso «{nombreDePermiso(faltan[0])}» para dar esta plantilla.</span>
                          </span>
                        )
                      const aplicar = () => {
                        const base = persona.permisos.filter((p) => !TODOS_LOS_DE_GRUPOS.includes(p))
                        const lider = persona.lider && persona.subcomponenteId === sub.id && !editables ? DE_TODOS.filter((p) => ofrecidos.includes(p)) : []
                        return guardarPermisos(persona, [...new Set([...base, ...ids, ...lider])])
                      }
                      return (
                        <button key={t.id} type="button" disabled={!persona.activo} onClick={aplicar} title={t.ayuda} className="min-h-11 rounded-full border border-sky-700 bg-white px-4 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50">
                          {t.nombre}
                        </button>
                      )
                    })}
                  </div>
                  <ul aria-label={`Resumen de permisos de ${persona.nombre}`} className="flex flex-wrap gap-1.5">
                    {resumenChips(persona.permisos, ofrecidos, persona.lider && persona.subcomponenteId === sub.id && !editables).map(([modulo, nivel]) => (
                      <li key={modulo} className={`rounded-full px-3 py-1 text-xs font-semibold ${nivel === 'sin acceso' ? 'bg-slate-100 text-slate-600' : nivel === 'todas' ? 'bg-green-100 text-green-900' : 'bg-sky-100 text-sky-900'}`}>
                        {modulo} · {nivel}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {GRUPOS.map((g, gi) => {
                  const visibles = g.permisos.filter(([id]) => ofrecidos.includes(id))
                  if (!visibles.length) return null
                  const marcadas = visibles.filter(([id]) => persona.permisos.includes(id)).length
                  const Caja = plantillas ? 'details' : 'fieldset'
                  return (
                    <Caja key={`${persona.id}-${g.modulo}`} {...(plantillas ? { open: gi === 0 } : {})} data-guia={gi === 0 ? 'permisos-casillas' : undefined} className="group rounded-xl p-3 ring-1 ring-black/5">
                      {plantillas ? (
                        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                          <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
                          {g.modulo}
                          <span className="ml-auto text-xs font-normal text-slate-600">{marcadas} de {visibles.length}</span>
                        </summary>
                      ) : (
                        <legend className="px-1 text-sm font-semibold">{g.modulo}</legend>
                      )}
                      <div className="grid gap-x-6 sm:grid-cols-2">
                        {visibles.map(([id, nombre, ayuda]) => {
                          // la líder ya ve todo lo de su subcomponente principal
                          const porLider = !editables && persona.lider && persona.subcomponenteId === sub.id && DE_TODOS.includes(id)
                          return (
                          <label key={id} className="flex min-h-12 items-start gap-3 py-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-5 shrink-0"
                              disabled={!persona.activo || porLider || !puedeDar(persona, id)}
                              checked={porLider || persona.permisos.includes(id)}
                              onChange={(e) => guardarPermisos(persona, e.target.checked ? [...persona.permisos, id] : persona.permisos.filter((p) => p !== id))}
                            />
                            <span>
                              <span className="block text-sm font-medium">{nombre}</span>
                              <span className="block text-xs text-slate-500">{porLider ? 'Lo tiene por ser la líder.' : !puedeDar(persona, id) ? 'Solo puedes dar permisos que tú tienes.' : ayuda}</span>
                            </span>
                          </label>
                          )
                        })}
                      </div>
                    </Caja>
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
