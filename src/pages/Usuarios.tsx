import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { PERMISOS, permisoActivo } from '../../shared/visitas.js'
import { api } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import type { Usuario } from '../lib/sesion.tsx'
import RevisionIdentidad, { EstadoIdentidad } from '../components/RevisionIdentidad.tsx'
import Paginado from '../components/Paginado.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

/** Panel del administrador: crear usuarios, permisos, desactivar y poner contraseña nueva. */
export default function Usuarios() {
  const { content } = useControl()
  // solo se ofrecen los permisos de novedades aprobadas para esta entidad
  const aprobados = PERMISOS.filter((p) => permisoActivo(content, p))
  // con «Usuarios y Permisos por separado», los permisos se dan en su propio módulo: aquí solo las personas
  const aparte = novedadAprobada(content, 'permisos-modulo')
  // «Validación de identidad»: estado de cada persona y revisión del administrador
  const conIdentidad = novedadAprobada(content, 'identidad-verificacion')
  const [revisar, setRevisar] = useState<number | null>(null)
  const permisos = aparte ? [] : aprobados
  const [lista, setLista] = useState<Usuario[]>([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [form, setForm] = useState({ nombre: '', usuario: '', clave: '', permisos: ['visitas.registrar'] as string[] })
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(() => {
    api<{ usuarios: Usuario[] }>('/usuarios')
      .then((d) => setLista(d.usuarios))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(cargar, [cargar])

  const crear = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    setError('')
    setAviso('')
    try {
      const { usuario } = await api<{ usuario: Usuario }>('/usuarios', { method: 'POST', body: { ...form, permisos: form.permisos.filter((p) => aprobados.some((x) => x.id === p)) } })
      setAviso(`Listo: ${usuario.nombre} ya puede entrar con el usuario «${usuario.usuario}» y la contraseña que escribiste.`)
      setForm({ nombre: '', usuario: '', clave: '', permisos: ['visitas.registrar'] })
      cargar()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  const cambiar = async (u: Usuario, patch: Partial<{ permisos: string[]; activo: boolean; clave: string }>) => {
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

  const nuevaClave = (u: Usuario) => {
    const clave = window.prompt(`Contraseña nueva para ${u.nombre} (mínimo 8 caracteres):`)
    if (clave) cambiar(u, { clave })
  }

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
      {revisar != null && <RevisionIdentidad id={revisar} alCerrar={(cambio) => { setRevisar(null); if (cambio) cargar() }} />}
    </div>
  )
}
