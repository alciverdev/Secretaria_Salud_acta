import { useEffect, useState, type FormEvent } from 'react'
import { CORREO_OK, REGLAS_CLAVE, claveSegura } from '../../shared/identidad.js'
import { api, ApiError } from '../lib/api.ts'
import { navegar } from '../lib/ruta.ts'
import { useSesion, type Usuario } from '../lib/sesion.tsx'

// NOVEDAD:primer-ingreso-cedula — página pública (#/primer-ingreso?token=…) del enlace de primer ingreso: un solo uso. La persona escribe su contraseña
// nueva (la cédula nunca es la contraseña), confirma o cambia su correo y entra; sigue la validación de identidad de siempre. El enlace se lee de la
// dirección una sola vez y se quita de ella (no queda en el historial del navegador); nunca se escribe en la consola ni se guarda en el equipo.
const campo = 'min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3'
const leerToken = () => {
  const q = window.location.hash.split('?')[1] ?? ''
  return new URLSearchParams(q).get('token') ?? ''
}

interface Validacion { ok: true; nombre: string; correo: string; bloqueo?: string }
const SIN_ENLACE = 'Este enlace no sirve: ya se usó, venció o no es válido. Pide uno nuevo a quien administra tu contrato.'

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 p-4 text-slate-900">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-sky-800">Secretaría de Salud</h1>
          <p className="text-sm text-slate-600">Primer ingreso</p>
        </div>
        {children}
      </div>
    </main>
  )
}

export default function PrimerIngreso() {
  const { renovar } = useSesion()
  const [token] = useState(leerToken)
  const [fase, setFase] = useState<'cargando' | 'invalido' | 'formulario'>(() => (token ? 'cargando' : 'invalido'))
  const [v, setV] = useState<Validacion | null>(null)
  const [error, setError] = useState('')
  const [f, setF] = useState({ clave: '', clave2: '', correo: '', acepto: false })
  const [enviando, setEnviando] = useState(false)

  // el enlace sale de la dirección apenas se lee
  useEffect(() => {
    if (token) window.history.replaceState(null, '', '#/primer-ingreso')
  }, [token])

  useEffect(() => {
    if (!token) return
    let vivo = true
    api<Validacion>('/primer-ingreso/validar', { method: 'POST', body: { token } })
      .then((r) => {
        if (!vivo) return
        setV(r)
        setF((x) => ({ ...x, correo: r.correo }))
        setFase('formulario')
      })
      .catch((e) => {
        if (!vivo) return
        setError(e instanceof ApiError && e.status !== 400 ? e.message : '')
        setFase('invalido')
      })
    return () => {
      vivo = false
    }
  }, [token])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (f.clave !== f.clave2) return setError('Las dos contraseñas no son iguales.')
    if (!claveSegura(f.clave)) return setError('La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial.')
    if (!CORREO_OK.test(f.correo.trim())) return setError('Escribe un correo válido.')
    if (!f.acepto) return setError('Para seguir debes autorizar el tratamiento de tus datos.')
    setEnviando(true)
    try {
      const d = await api<{ token: string; usuario: Usuario }>('/primer-ingreso/completar', { method: 'POST', body: { token, clave: f.clave, clave2: f.clave2, correo: f.correo.trim(), acepto: true } })
      setF({ clave: '', clave2: '', correo: '', acepto: false })
      renovar(d.token, d.usuario)
      navegar('/inicio')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo activar la cuenta. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  if (fase === 'cargando') return <Marco><p role="status" className="text-slate-600">Revisando tu enlace…</p></Marco>
  if (fase === 'invalido' || !v) return <Marco><p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error || SIN_ENLACE}</p></Marco>
  if (v.bloqueo) return <Marco><p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">{v.bloqueo}</p></Marco>

  return (
    <Marco>
      <form onSubmit={(e) => void enviar(e)} className="space-y-4" noValidate>
        <p className="text-sm text-slate-700">Hola, {v.nombre}. Elige tu contraseña para activar tu cuenta. Entrarás con tu número de cédula y esta contraseña.</p>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Contraseña nueva</span>
          <input type="password" autoComplete="new-password" maxLength={200} value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} className={campo} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Repite la contraseña</span>
          <input type="password" autoComplete="new-password" maxLength={200} value={f.clave2} onChange={(e) => setF({ ...f, clave2: e.target.value })} onPaste={(e) => e.preventDefault()} className={campo} />
        </label>
        <ul className="grid gap-1 text-sm sm:grid-cols-2" aria-label="Reglas de la contraseña">
          {REGLAS_CLAVE.map((r) => {
            const ok = r.cumple(f.clave)
            return <li key={r.id} className={ok ? 'text-green-800' : 'text-slate-600'}>{ok ? '✓' : '○'} {r.texto}</li>
          })}
          <li className={f.clave && f.clave === f.clave2 ? 'text-green-800' : 'text-slate-600'}>{f.clave && f.clave === f.clave2 ? '✓' : '○'} Las dos son iguales</li>
        </ul>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Correo electrónico (confírmalo o cámbialo)</span>
          <input type="email" inputMode="email" autoComplete="email" maxLength={254} value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} className={campo} />
        </label>
        <label className="flex min-h-[44px] items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={f.acepto} onChange={(e) => setF({ ...f, acepto: e.target.checked })} />
          <span>Autorizo a la Secretaría de Salud a tratar mis datos personales solo para el manejo de mi cuenta y mi contrato en esta app, según la Ley 1581 de 2012. Puedo pedir conocerlos, corregirlos o eliminarlos.</span>
        </label>
        <div aria-live="polite">{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
        <button disabled={enviando} className="min-h-[44px] w-full rounded-lg bg-sky-700 font-medium text-white disabled:opacity-60">{enviando ? 'Activando…' : 'Activar mi cuenta y entrar'}</button>
      </form>
    </Marco>
  )
}
