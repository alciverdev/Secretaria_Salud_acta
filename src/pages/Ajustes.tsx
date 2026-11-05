import { useState, type FormEvent } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { api } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import { useSesion, type Usuario } from '../lib/sesion.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

export default function Ajustes() {
  const { usuario, salir, renovar } = useSesion()
  // con el diseño del escudo, «Cerrar sesión» está siempre en la barra lateral y en el menú de la cuenta: aquí no se repite
  const salirAqui = !novedadAprobada(useControl().content, 'diseno-escudo')
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  const cambiarClave = async (e: FormEvent) => {
    e.preventDefault()
    setMensaje(null)
    try {
      const d = await api<{ token: string; usuario: Usuario }>('/session/clave', { method: 'PUT', body: { actual, nueva } })
      renovar(d.token, d.usuario)
      setActual('')
      setNueva('')
      setMensaje({ ok: true, texto: 'Contraseña cambiada.' })
    } catch (err) {
      setMensaje({ ok: false, texto: (err as Error).message })
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold sm:text-2xl">Ajustes</h2>

      {usuario && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold">Mi cuenta</h3>
          <p className="text-sm text-slate-700">
            {usuario.nombre} · usuario «{usuario.usuario}»{usuario.rol === 'admin' ? ' · Administrador' : ''}
          </p>
          <form onSubmit={cambiarClave} data-guia="cuenta-clave" className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Contraseña actual</span>
              <input required type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} className={campo} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Contraseña nueva (mínimo 8)</span>
              <input required minLength={8} type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} className={campo} />
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <button className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white">Cambiar contraseña</button>
              {salirAqui && <button type="button" onClick={salir} className="min-h-11 rounded-lg border border-slate-300 px-4">Cerrar sesión</button>}
            </div>
            {mensaje && <p role="status" className={`text-sm sm:col-span-2 ${mensaje.ok ? 'text-green-800' : 'text-red-700'}`}>{mensaje.texto}</p>}
          </form>
        </section>
      )}

    </div>
  )
}
