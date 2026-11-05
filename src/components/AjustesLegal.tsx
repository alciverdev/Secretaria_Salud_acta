import { useEffect, useState, type FormEvent } from 'react'
import { ENTIDAD_CAMPOS } from '../../shared/legal.js'
import { api } from '../lib/api.ts'
import { olvidarEntidad, legalesAprobadas } from '../lib/legal.ts'
import { useControl } from '../lib/control.tsx'
import { fechaCO } from '../../shared/visitas.js'
import { useSesion } from '../lib/sesion.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

/** «Datos de la entidad» (solo el administrador): salen en las páginas legales (responsable del tratamiento y canales). */
export function DatosEntidad() {
  const [datos, setDatos] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  useEffect(() => {
    api<{ entidad: Record<string, string> }>('/legal')
      .then((d) => setDatos(d.entidad))
      .catch((e) => setMsg({ ok: false, t: e.message }))
  }, [])
  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    setMsg(null)
    try {
      const r = await api<{ entidad: Record<string, string> }>('/legal/entidad', { method: 'PUT', body: datos })
      setDatos(r.entidad)
      olvidarEntidad()
      setMsg({ ok: true, t: 'Datos guardados. Ya salen en las páginas legales.' })
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
    } finally {
      setGuardando(false)
    }
  }
  return (
    <section data-guia="datos-entidad" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Datos de la entidad</h3>
      <p className="text-sm text-slate-600">Salen en la política de datos y en los términos: quién es el responsable de los datos y dónde se atienden las consultas y los reclamos.</p>
      <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
        {ENTIDAD_CAMPOS.map((c) => (
          <label key={c.id} className={`block space-y-1 ${c.id === 'correo' || c.id === 'direccion' ? 'sm:col-span-2' : ''}`}>
            <span className="text-sm font-medium">{c.etiqueta}</span>
            <input
              type={c.tipo === 'correo' ? 'email' : c.tipo === 'url' ? 'url' : 'text'}
              inputMode={c.tipo === 'correo' ? 'email' : c.id === 'telefono' ? 'tel' : undefined}
              maxLength={c.max}
              value={datos[c.id] ?? ''}
              placeholder={c.tipo === 'url' ? 'https://' : undefined}
              onChange={(e) => setDatos({ ...datos, [c.id]: e.target.value })}
              className={campo}
            />
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button disabled={guardando} className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white disabled:opacity-60">{guardando ? 'Guardando…' : 'Guardar los datos'}</button>
          {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-green-800' : 'text-red-700'}`}>{msg.t}</p>}
        </div>
      </form>
    </section>
  )
}

/** «Eliminación de datos personales»: la persona pide que borren sus datos; el administrador lo hace en Usuarios. */
export function MisDatos() {
  const { usuario } = useSesion()
  const [pedido, setPedido] = useState<string | null>(usuario?.borradoPedido ?? null)
  const [confirmar, setConfirmar] = useState(false)
  const [error, setError] = useState('')
  const pedir = async () => {
    setError('')
    try {
      const r = await api<{ pedido: string }>('/mis-datos/borrado', { method: 'POST' })
      setPedido(r.pedido)
      setConfirmar(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const cancelar = async () => {
    setError('')
    try {
      await api('/mis-datos/borrado', { method: 'DELETE' })
      setPedido(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <section data-guia="mis-datos" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Mis datos personales</h3>
      <p className="text-sm text-slate-700">
        Puedes pedir que borren tus datos personales: la cédula, la foto, la firma, el correo y los datos con que firmas; tu cuenta queda desactivada. Tu nombre y las actas y visitas que hiciste se conservan, porque son documentos públicos que la Secretaría debe guardar.
      </p>
      {pedido ? (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p role="status">Lo pediste el {fechaCO(pedido)}. El administrador recibió el aviso y lo hace desde Usuarios.</p>
          <button type="button" onClick={cancelar} className="min-h-11 rounded-lg border border-amber-700 bg-white px-4 font-medium">Ya no quiero que los borren</button>
        </div>
      ) : confirmar ? (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <p>¿Pedir que borren tus datos? Cuando el administrador lo haga ya no podrás entrar con esta cuenta.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-medium">Cancelar</button>
            <button type="button" onClick={pedir} className="min-h-11 rounded-lg bg-red-700 px-4 font-semibold text-white">Sí, pedirlo</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmar(true)} className="min-h-11 rounded-lg border border-red-300 px-4 font-medium text-red-800">Pedir que borren mis datos</button>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  )
}

/** Las páginas legales aprobadas, desde Ajustes. */
export function SeccionLegal() {
  const paginas = legalesAprobadas(useControl().content)
  if (!paginas.length) return null
  return (
    <section data-guia="legal-enlaces" className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Legal</h3>
      <ul className="divide-y divide-slate-100">
        {paginas.map((p) => (
          <li key={p.ruta}>
            <a href={`#${p.ruta}`} className="flex min-h-11 items-center justify-between gap-3 py-1 text-sky-800 underline-offset-2 hover:underline">
              {p.titulo}
              <span aria-hidden>›</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
