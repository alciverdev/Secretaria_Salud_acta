import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { permisosGestionOfrecidos, permisosOfrecidos } from '../../shared/visitas.js'
import { api } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import { puede, useSesion, type Usuario } from '../lib/sesion.tsx'
import RevisionIdentidad, { EstadoIdentidad } from '../components/RevisionIdentidad.tsx'
import Paginado from '../components/Paginado.tsx'
import { Plus, Search } from 'lucide-react'
import { useNovedad } from '../lib/novedad.ts'
import ConfirmarBorrar from '../components/ConfirmarBorrar.tsx'
import { fechaCO } from '../../shared/visitas.js'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

// «Permisos del administrador de componente»: lo que el general le deja ver de todo lo de sus componentes
const VER_TODO: Record<string, string> = { 'actas.todas': 'Ver todas las actas de sus componentes', 'evidencias.todas': 'Ver todas las evidencias de sus componentes', 'visitas.ver': 'Ver todas las visitas de sus componentes' }

/** Panel del administrador: crear usuarios, permisos, desactivar y poner contraseña nueva. */
export default function Usuarios() {
  const { content } = useControl()
  // solo se ofrecen los permisos de novedades aprobadas para esta entidad
  const aprobados = permisosOfrecidos(content)
  // con «Usuarios y Permisos por separado», los permisos se dan en su propio módulo: aquí solo las personas
  const aparte = novedadAprobada(content, 'permisos-modulo')
  // «Validación de identidad»: estado de cada persona y revisión del administrador
  const conIdentidad = novedadAprobada(content, 'identidad-verificacion')
  const [revisar, setRevisar] = useState<number | null>(null)
  // «Eliminación de datos personales»: quien lo pidió sale marcado y el administrador borra sus datos (confirmando dos veces)
  const conBorrado = novedadAprobada(content, 'borrar-mis-datos')
  const [borrar, setBorrar] = useState<{ u: Usuario; paso: 1 | 2 } | null>(null)
  const permisos = aparte ? [] : aprobados
  const [lista, setLista] = useState<Usuario[]>([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [form, setForm] = useState({ nombre: '', usuario: '', clave: '', permisos: ['visitas.registrar'] as string[] })
  // «Administradores de componente»: con qué componentes se crea (el general: todos; el de componente: los suyos)
  const [comps, setComps] = useState<{ id: number; nombre: string; sigla: string }[]>([])
  const [general, setGeneral] = useState(true)
  const [tipo, setTipo] = useState<'usuario' | 'admin-componente'>('usuario')
  const [compId, setCompId] = useState<number | ''>('')
  const [administra, setAdministra] = useState<number[]>([])
  const siglas = (ids: number[] = []) => ids.map((id) => comps.find((c) => c.id === id)?.sigla ?? '').filter(Boolean).join(', ')
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(() => {
    api<{ usuarios: Usuario[]; componentes?: { id: number; nombre: string; sigla: string }[]; general?: boolean }>('/usuarios')
      .then((d) => {
        setLista(d.usuarios)
        setComps(d.componentes ?? [])
        setGeneral(d.general !== false)
        if (d.componentes?.length === 1 && d.general === false) setCompId(d.componentes[0]!.id)
      })
      .catch((e) => setError(e.message))
  }, [])
  useEffect(cargar, [cargar])

  const crear = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    setError('')
    setAviso('')
    try {
      const extra = !comps.length ? {} : tipo === 'admin-componente' ? { rol: tipo, adminComponentes: administra } : compId !== '' ? { componenteId: compId } : {}
      const { usuario } = await api<{ usuario: Usuario }>('/usuarios', { method: 'POST', body: { ...form, permisos: form.permisos.filter((p) => aprobados.some((x) => x.id === p)), ...extra } })
      setAviso(`Listo: ${usuario.nombre} ya puede entrar con el usuario «${usuario.usuario}» y la contraseña que escribiste.`)
      setForm({ nombre: '', usuario: '', clave: '', permisos: ['visitas.registrar'] })
      setTipo('usuario')
      setAdministra([])
      cargar()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  const cambiar = async (u: Usuario, patch: Partial<{ permisos: string[]; activo: boolean; clave: string; adminComponentes: number[]; puedeLideres: boolean }>) => {
    setError('')
    setAviso('')
    // la casilla cambia al instante; si el servidor no lo acepta, vuelve a como estaba
    const { clave: _clave, ...visible } = patch
    setLista((l) => l.map((x) => (x.id === u.id ? { ...x, ...visible } : x)))
    try {
      const { usuario } = await api<{ usuario: Usuario }>(`/usuarios/${u.id}`, { method: 'PUT', body: patch })
      setLista((l) => l.map((x) => (x.id === u.id ? usuario : x)))
      if (patch.clave) setAviso(`Contraseña nueva guardada para ${u.nombre}. Su sesión anterior se cerró.`)
    } catch (err) {
      setLista((l) => l.map((x) => (x.id === u.id ? u : x)))
      setError((err as Error).message)
    }
  }

  const borrarDatos = async (u: Usuario) => {
    setBorrar(null)
    setError('')
    setAviso('')
    try {
      const { usuario } = await api<{ usuario: Usuario }>(`/usuarios/${u.id}/borrar-datos`, { method: 'POST', body: { confirmo: true } })
      setLista((l) => l.map((x) => (x.id === u.id ? usuario : x)))
      setAviso(`Se borraron los datos personales de ${u.nombre}. Su cuenta quedó desactivada; sus actas se conservan.`)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const nuevaClave = (u: Usuario) => {
    const clave = window.prompt(`Contraseña nueva para ${u.nombre} (mínimo 8 caracteres):`)
    if (clave) cambiar(u, { clave })
  }

  // «Buscadores y nueva pantalla de Usuarios»
  const nueva = useNovedad('buscadores-usuarios')
  const lideresAdmin = useNovedad('lideres-admin-componente')
  const adminPermisos = useNovedad('admin-componente-permisos')
  const { usuario: yo } = useSesion()
  // el botón de revisar identidad: el general siempre; el de componente, con «Revisar la identidad de su gente» si el general se los fue dando
  const puedeRevisar = general || !adminPermisos || puede(yo, 'identidad.componente')
  const gestion = permisosGestionOfrecidos(content)
  const trabajo = aprobados.filter((p) => !VER_TODO[p.id])
  const verTodo = aprobados.filter((p) => VER_TODO[p.id])
  const [creando, setCreando] = useState(false)
  const [buscar, setBuscar] = useState('')
  const [filtro, setFiltro] = useState<'todas' | 'activas' | 'desactivadas' | 'revision' | 'borrar'>('todas')
  const [claveDe, setClaveDe] = useState<number | null>(null)
  const [clave, setClave] = useState('')
  const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const FILTROS: [typeof filtro, string, (u: Usuario) => boolean][] = [
    ['todas', 'Todas', () => true],
    ['activas', 'Activas', (u) => u.activo],
    ['desactivadas', 'Desactivadas', (u) => !u.activo],
    ...(conIdentidad ? [['revision', 'Identidad por revisar', (u: Usuario) => u.identidad === 'en_revision'] as [typeof filtro, string, (u: Usuario) => boolean]] : []),
    ...(conBorrado ? [['borrar', 'Pidieron borrar sus datos', (u: Usuario) => Boolean(u.borradoPedido && !u.borradoHecho)] as [typeof filtro, string, (u: Usuario) => boolean]] : []),
  ]
  const q = plano(buscar.trim())
  const pasa = FILTROS.find(([k]) => k === filtro)?.[2] ?? (() => true)
  const filtradas = lista.filter((u) => pasa(u) && (!q || plano(`${u.nombre} ${u.usuario}`).includes(q)))
  const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('')
  const guardarClave = (u: Usuario) => {
    if (clave.length < 8) return setError('La contraseña nueva lleva mínimo 8 caracteres.')
    cambiar(u, { clave })
    setClaveDe(null)
    setClave('')
  }

  if (nueva)
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h2 className="text-xl font-bold sm:text-2xl">Usuarios</h2>
            <p className="text-sm text-slate-600">{lista.length} persona{lista.length === 1 ? '' : 's'} · {lista.filter((u) => u.activo).length} activas</p>
          </div>
          <button type="button" data-guia="usuarios-crear" aria-expanded={creando} onClick={() => setCreando(!creando)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-700 px-5 font-semibold text-white">
            <Plus aria-hidden className="size-5" /> Crear persona
          </button>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {aviso && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{aviso}</p>}

        {creando && (
          <form onSubmit={(e) => { void crear(e); }} data-guia="usuarios-nuevo" className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/5 sm:grid-cols-3 sm:p-5">
            <label className="block">
              <span className="text-sm font-medium">Nombre completo</span>
              <input required autoFocus minLength={3} maxLength={80} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={campo} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Usuario para entrar</span>
              <input required pattern="[a-z0-9._\-]{3,40}" title="3 a 40 letras minúsculas, números, punto o guion, sin espacios" autoCapitalize="none" value={form.usuario} onChange={(e) => setForm({ ...form, usuario: e.target.value.toLowerCase() })} className={campo} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Contraseña inicial</span>
              <input required minLength={8} type="text" autoComplete="off" value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} className={campo} />
            </label>
            {comps.length > 0 && (
              <div className="space-y-3 sm:col-span-3">
                {general && (
                  <fieldset className="flex flex-wrap items-center gap-2">
                    <legend className="mb-1 text-sm font-medium">Tipo de cuenta</legend>
                    {([['usuario', 'Persona'], ['admin-componente', 'Administrador de componente']] as const).map(([k, t]) => (
                      <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-medium aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">{t}</button>
                    ))}
                  </fieldset>
                )}
                {tipo === 'admin-componente' && general ? (
                  <fieldset>
                    <legend className="text-sm font-medium">Componentes que administra <span className="font-normal text-slate-600">(uno o varios)</span></legend>
                    <div className="mt-1 flex flex-wrap gap-x-5">
                      {comps.map((c) => (
                        <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                          <input type="checkbox" className="size-5" checked={administra.includes(c.id)} onChange={(e) => setAdministra(e.target.checked ? [...administra, c.id] : administra.filter((x) => x !== c.id))} />
                          {c.nombre} <span className="text-slate-500">({c.sigla})</span>
                        </label>
                      ))}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">Valida su identidad como cualquier persona y luego maneja solo a la gente de esos componentes: crearla, sus permisos, revisar su identidad y ver sus actas, evidencias y visitas.</p>
                  </fieldset>
                ) : (
                  (general || comps.length > 1) && (
                    <label className="block max-w-sm">
                      <span className="text-sm font-medium">Componente</span>
                      <select required={!general} value={compId} onChange={(e) => setCompId(e.target.value ? Number(e.target.value) : '')} className={campo}>
                        <option value="">{general ? 'Sin componente (se asigna en Componentes)' : 'Elige el componente'}</option>
                        {comps.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.sigla})</option>)}
                      </select>
                    </label>
                  )
                )}
              </div>
            )}
            <p className="text-sm text-slate-600 sm:col-span-3">
              {aparte ? <>Lo que pueda hacer se decide en <a href="#/permisos" className="font-medium text-sky-800 underline">Permisos</a>.</> : null}
            </p>
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <button disabled={guardando} className="min-h-11 rounded-lg bg-sky-700 px-5 font-semibold text-white disabled:opacity-60">{guardando ? 'Creando…' : 'Crear persona'}</button>
              <button type="button" onClick={() => setCreando(false)} className="min-h-11 rounded-lg border border-slate-300 px-4">Cancelar</button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          <label className="relative block">
            <span className="sr-only">Buscar por nombre o cédula</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
            <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre o cédula" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10" />
          </label>
          <div role="group" aria-label="Filtrar personas" className="flex flex-wrap gap-2">
            {FILTROS.map(([k, t, f]) => (
              <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)} className="min-h-10 rounded-full border border-slate-300 bg-white px-4 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
                {t} <span className="tabular-nums opacity-80">{lista.filter(f).length}</span>
              </button>
            ))}
          </div>
        </div>

        {!filtradas.length && <p className="rounded-xl bg-white p-4 text-slate-600 ring-1 ring-black/5">{q ? `Nadie coincide con «${buscar}».` : 'No hay personas con ese filtro.'}</p>}
        <Paginado items={filtradas} etiqueta="personas" reinicio={`${q}|${filtro}`} siempre>
          {(pagina) => (
            <ul data-guia="usuarios-lista" className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-black/5">
              {pagina.map((u) => (
                <li key={u.id} className="p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full font-bold ${u.activo ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-500'}`}>{iniciales(u.nombre)}</span>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${u.activo ? '' : 'text-slate-500'}`}>{u.nombre}</p>
                      <p className="text-sm text-slate-600">{u.usuario}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {u.rol === 'admin' && <span className="rounded-md bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-900">Administrador</span>}
                        {u.rol === 'admin-componente' && <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-900">Admin. de componente{siglas(u.adminComponentes) ? ` · ${siglas(u.adminComponentes)}` : ''}</span>}
                        {!u.activo && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">Desactivada</span>}
                        {conIdentidad && u.rol !== 'admin' && <EstadoIdentidad estado={u.identidad} />}
                        {conBorrado && u.borradoPedido && !u.borradoHecho && <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Pidió borrar sus datos · {fechaCO(u.borradoPedido)}</span>}
                        {conBorrado && u.borradoHecho && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">Datos borrados el {fechaCO(u.borradoHecho)}</span>}
                      </div>
                    </div>
                    {u.rol !== 'admin' && (
                      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                        {conIdentidad && puedeRevisar && ['en_revision', 'verificada', 'rechazada'].includes(u.identidad ?? '') && (
                          <button type="button" onClick={() => setRevisar(u.id)} className={`min-h-11 rounded-lg px-3 text-sm font-medium ${u.identidad === 'en_revision' ? 'bg-amber-400 text-black' : 'border border-slate-300'}`}>Revisar identidad</button>
                        )}
                        {conBorrado && u.borradoPedido && !u.borradoHecho && (
                          <button type="button" onClick={() => setBorrar({ u, paso: 1 })} className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-800">Borrar datos</button>
                        )}
                        <button type="button" aria-expanded={claveDe === u.id} onClick={() => { setClaveDe(claveDe === u.id ? null : u.id); setClave('') }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">Contraseña nueva</button>
                        <button type="button" onClick={() => cambiar(u, { activo: !u.activo })} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">{u.activo ? 'Desactivar' : 'Activar'}</button>
                      </div>
                    )}
                  </div>
                  {general && u.rol === 'admin-componente' && lideresAdmin && !adminPermisos && (
                    <label data-guia="puede-lideres" className="mt-2 flex min-h-11 items-center gap-2 text-sm sm:pl-14">
                      <input type="checkbox" className="size-5" checked={u.permisos.includes('lideres.marcar')} onChange={(e) => cambiar(u, { puedeLideres: e.target.checked })} />
                      Puede marcar líderes en sus componentes
                    </label>
                  )}
                  {general && u.rol === 'admin-componente' && comps.length > 0 && (
                    <fieldset className="mt-2 sm:pl-14">
                      <legend className="text-sm font-medium">Componentes que administra</legend>
                      <div className="flex flex-wrap gap-x-5">
                        {comps.map((c) => {
                          const suyos = u.adminComponentes ?? []
                          const marcado = suyos.includes(c.id)
                          return (
                            <label key={c.id} className="flex min-h-10 items-center gap-2 text-sm">
                              <input type="checkbox" className="size-5" checked={marcado} disabled={marcado && suyos.length === 1} onChange={(e) => cambiar(u, { adminComponentes: e.target.checked ? [...suyos, c.id] : suyos.filter((x) => x !== c.id) })} />
                              {c.sigla}
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                  )}
                  {general && u.rol === 'admin-componente' && adminPermisos && (
                    <div data-guia="admin-permisos" className="mt-2 space-y-3 sm:pl-14">
                      <p className="text-sm font-semibold">Qué puede hacer</p>
                      {([['Administrar a su gente', gestion], ['Su propio trabajo', trabajo], ['Ver todo lo de sus componentes', verTodo.map((p) => ({ ...p, label: VER_TODO[p.id]! }))]] as const).map(([titulo, lista]) =>
                        lista.length > 0 && (
                          <fieldset key={titulo} className="rounded-xl p-3 ring-1 ring-black/5">
                            <legend className="px-1 text-sm font-medium">{titulo}</legend>
                            <div className="grid gap-x-6 sm:grid-cols-2">
                              {lista.map((p) => (
                                <label key={p.id} className="flex min-h-11 items-start gap-2 py-1.5 text-sm" title={p.desc}>
                                  <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={u.permisos.includes(p.id)} onChange={(e) => cambiar(u, { permisos: e.target.checked ? [...u.permisos, p.id] : u.permisos.filter((x) => x !== p.id) })} />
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
                  )}
                  {permisos.length > 0 && u.rol !== 'admin' && u.rol !== 'admin-componente' && (
                    <div className="mt-2 flex flex-wrap gap-x-5 pl-14">
                      {permisos.map((p) => (
                        <label key={p.id} className="flex min-h-10 items-center gap-2 text-sm" title={p.desc}>
                          <input type="checkbox" className="size-5" checked={u.permisos.includes(p.id)} onChange={(e) => cambiar(u, { permisos: e.target.checked ? [...u.permisos, p.id] : u.permisos.filter((x) => x !== p.id) })} />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  )}
                  {claveDe === u.id && (
                    <form onSubmit={(e) => { e.preventDefault(); guardarClave(u) }} className="mt-3 flex flex-wrap items-end gap-2 sm:pl-14">
                      <label className="block min-w-48 flex-1">
                        <span className="text-sm font-medium">Contraseña nueva para {u.nombre.split(' ')[0]} (mínimo 8)</span>
                        <input autoFocus minLength={8} type="text" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setClaveDe(null)} className={campo} />
                      </label>
                      <button className="min-h-11 rounded-lg bg-sky-700 px-4 font-semibold text-white">Guardar</button>
                      <button type="button" onClick={() => setClaveDe(null)} className="min-h-11 px-2 underline">Cancelar</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Paginado>
        {borrar && (
          <ConfirmarBorrar
            paso={borrar.paso}
            nombre={borrar.u.nombre}
            textos={{
              titulo: [`¿Borrar los datos personales de ${borrar.u.nombre}?`, 'Última confirmación'],
              texto: ['Se borran su cédula, su foto, su firma, su correo y los datos con que firmaba, y su cuenta queda desactivada. Su nombre y sus actas y visitas se conservan.', 'Los datos se borran para siempre y no se pueden recuperar.'],
              boton: ['Sí, borrar', 'Borrar para siempre'],
              cancelar: ['Cancelar', 'No, conservarlos'],
            }}
            alSeguir={() => (borrar.paso === 1 ? setBorrar({ ...borrar, paso: 2 }) : borrarDatos(borrar.u))}
            alCancelar={() => setBorrar(null)}
          />
        )}
        {revisar != null && <RevisionIdentidad id={revisar} alCerrar={(cambio) => { setRevisar(null); if (cambio) cargar() }} />}
      </div>
    )

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold sm:text-2xl">Usuarios</h2>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {aviso && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{aviso}</p>}

      <form onSubmit={crear} data-guia="usuarios-nuevo" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <h3 className="font-semibold sm:col-span-2">Crear usuario</h3>
        <label className="block">
          <span className="text-sm font-medium">Nombre completo</span>
          <input required minLength={3} maxLength={80} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Usuario (para entrar)</span>
          <input required pattern="[a-z0-9._\-]{3,40}" title="3 a 40 letras minúsculas, números, punto o guion, sin espacios" autoCapitalize="none" value={form.usuario} onChange={(e) => setForm({ ...form, usuario: e.target.value.toLowerCase() })} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Contraseña inicial</span>
          <input required minLength={8} type="text" autoComplete="off" value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} className={campo} />
        </label>
        <fieldset className="block">
          <legend className="text-sm font-medium">Permisos</legend>
          {permisos.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={form.permisos.includes(p.id)} onChange={(e) => setForm({ ...form, permisos: e.target.checked ? [...form.permisos, p.id] : form.permisos.filter((x) => x !== p.id) })} />
              {p.label}
            </label>
          ))}
          {aparte ? (
            <p className="text-sm text-slate-600">
              Entra con «Registrar visitas». Lo demás que pueda hacer se decide en <a href="#/permisos" className="font-medium text-sky-800 underline">Permisos</a>.
            </p>
          ) : (
            !permisos.length && <p className="text-sm text-slate-600">Por ahora no hay permisos que dar.</p>
          )}
        </fieldset>
        <div className="sm:col-span-2">
          <button disabled={guardando} className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white disabled:opacity-60">
            {guardando ? 'Creando…' : 'Crear usuario'}
          </button>
        </div>
      </form>

      <Paginado items={lista} etiqueta="personas">
        {(pagina) => (
      <ul data-guia="usuarios-lista" className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {pagina.map((u) => (
          <li key={u.id} className={`flex flex-wrap items-center gap-x-6 gap-y-2 p-3 ${u.activo ? '' : 'opacity-60'}`}>
            <div className="min-w-48 flex-1">
              <p className="font-medium">{u.nombre} {u.rol === 'admin' && <span className="ml-1 rounded bg-sky-100 px-2 py-0.5 text-xs text-sky-900">Administrador</span>}</p>
              <p className="text-sm text-slate-600">{u.usuario}{u.activo ? '' : ' · desactivado'}</p>
              {conIdentidad && u.rol !== 'admin' && <p className="mt-1"><EstadoIdentidad estado={u.identidad} /></p>}
              {conBorrado && u.borradoHecho && <p className="mt-1 text-sm text-slate-600">Datos personales borrados el {fechaCO(u.borradoHecho)}</p>}
              {conBorrado && u.borradoPedido && !u.borradoHecho && <p className="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Pidió borrar sus datos · {fechaCO(u.borradoPedido)}</p>}
            </div>
            {u.rol !== 'admin' && (
              <>
                {permisos.map((p) => (
                  <label key={p.id} className="flex min-h-11 items-center gap-2 text-sm" title={p.desc}>
                    <input type="checkbox" className="size-5" checked={u.permisos.includes(p.id)} onChange={(e) => cambiar(u, { permisos: e.target.checked ? [...u.permisos, p.id] : u.permisos.filter((x) => x !== p.id) })} />
                    {p.label}
                  </label>
                ))}
                {conIdentidad && ['en_revision', 'verificada', 'rechazada'].includes(u.identidad ?? '') && (
                  <button type="button" onClick={() => setRevisar(u.id)} className={`min-h-11 rounded-lg px-3 text-sm font-medium ${u.identidad === 'en_revision' ? 'bg-amber-500 text-black' : 'border border-slate-300'}`}>
                    Revisar identidad
                  </button>
                )}
                {conBorrado && u.borradoPedido && !u.borradoHecho && (
                  <button type="button" onClick={() => setBorrar({ u, paso: 1 })} className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-800">Borrar datos personales</button>
                )}
                <button type="button" onClick={() => nuevaClave(u)} className="min-h-11 text-sm text-sky-800 underline">Contraseña nueva</button>
                <button type="button" onClick={() => cambiar(u, { activo: !u.activo })} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">
                  {u.activo ? 'Desactivar' : 'Activar'}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
        )}
      </Paginado>
      {borrar && (
        <ConfirmarBorrar
          paso={borrar.paso}
          nombre={borrar.u.nombre}
          textos={{
            titulo: [`¿Borrar los datos personales de ${borrar.u.nombre}?`, 'Última confirmación'],
            texto: ['Se borran su cédula, su foto, su firma, su correo y los datos con que firmaba, y su cuenta queda desactivada. Su nombre y sus actas y visitas se conservan.', 'Los datos se borran para siempre y no se pueden recuperar.'],
            boton: ['Sí, borrar', 'Borrar para siempre'],
            cancelar: ['Cancelar', 'No, conservarlos'],
          }}
          alSeguir={() => (borrar.paso === 1 ? setBorrar({ ...borrar, paso: 2 }) : borrarDatos(borrar.u))}
          alCancelar={() => setBorrar(null)}
        />
      )}
      {revisar != null && <RevisionIdentidad id={revisar} alCerrar={(cambio) => { setRevisar(null); if (cambio) cargar() }} />}
    </div>
  )
}
