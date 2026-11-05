import { useState, type FormEvent } from 'react'
import { enEntradaAdmin } from '../lib/ruta.ts'
import { useNovedad } from '../lib/novedad.ts'
import { useSesion } from '../lib/sesion.tsx'
import { AvisoAlmacenamiento, EnlacesLegales } from '../components/Legales.tsx'
import ActualizarApp from '../components/ActualizarApp.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

export default function Entrar() {
  const { entrar } = useSesion()
  const admin = useNovedad('admin-entrada-propia') && enEntradaAdmin()
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      await entrar(usuario.trim(), clave, admin)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 p-4 text-slate-900">
      <form onSubmit={enviar} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-sky-800">Secretaría de Salud</h1>
          <p className="text-sm text-slate-600">{admin ? 'Panel del administrador.' : 'Entra con tu usuario y contraseña.'}</p>
        </div>
        <label className="block">
          <span className="text-sm font-medium">Usuario</span>
          <input required autoFocus autoCapitalize="none" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Contraseña</span>
          <input required type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} className={campo} />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={enviando} className="min-h-11 w-full rounded-lg bg-sky-700 font-medium text-white disabled:opacity-60">
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="text-xs text-slate-500">¿Olvidaste tu contraseña? Pídele una nueva al administrador.</p>
        <EnlacesLegales />
        <AvisoAlmacenamiento />
        <ActualizarApp />
      </form>
    </main>
  )
}
