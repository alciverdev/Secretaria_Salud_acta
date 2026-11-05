import { useState, type FormEvent } from 'react'
import { enEntradaAdmin } from '../lib/ruta.ts'
import { useNovedad } from '../lib/novedad.ts'
import { useSesion } from '../lib/sesion.tsx'
import { AvisoAlmacenamiento, EnlacesLegales, SaltarAlContenido } from '../components/Legales.tsx'
import ActualizarApp from '../components/ActualizarApp.tsx'

const campo = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 outline-none transition focus:border-escudo-verde focus:ring-4 focus:ring-escudo-verde/15'

/** Entrada con el escudo (novedad «diseno-escudo»). */
export default function EntrarEscudo() {
  const { entrar } = useSesion()
  const admin = useNovedad('admin-entrada-propia') && enEntradaAdmin()
  // «Ajustes al diseño»: en el celular la tarjeta queda por encima del escudo (antes quedaba tapada arriba)
  const ajustes = useNovedad('diseno-ajustes')
  // «Entrada más limpia en el celular»: sin la franja de colores cruzando detrás de la tarjeta; el verde termina en curva
  const limpia = useNovedad('entrada-celular-limpia')
  // «App accesible»: el botón «Entrar» con contraste suficiente
  const accesible = useNovedad('app-accesible')
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [ver, setVer] = useState(false)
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
    <main id="contenido" tabIndex={-1} className="min-h-dvh bg-escudo-crema-suave text-slate-900 outline-none md:grid md:grid-cols-[1.1fr_1fr]">
      <SaltarAlContenido />
      {/* El escudo sobre sus rayos */}
      <section className={`relative isolate flex flex-col items-center justify-center overflow-hidden bg-escudo-verde-oscuro px-6 pb-16 pt-10 text-center text-white md:pb-10 ${limpia ? 'rounded-b-[2.5rem] md:rounded-none' : ''}`}>
        <div aria-hidden className="rayos-fuertes girar-lento absolute left-1/2 top-1/2 -z-10 size-[160vmax] -translate-x-1/2 -translate-y-1/2" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_45%,transparent_0,rgb(6_43_25/0.55)_70%)]" />
        <img src="/escudo.webp" alt="Escudo" width={360} height={403} className="w-36 drop-shadow-[0_12px_30px_rgba(0,0,0,0.45)] sm:w-44 md:w-64" />
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.3em] text-escudo-amarillo">Secretaría de</p>
        <h1 className="text-4xl font-extrabold tracking-tight md:text-5xl">Salud</h1>
        <p className="mt-2 max-w-xs text-sm text-white/75 md:text-base">Inspección, vigilancia y control en terreno</p>
      </section>
      {!limpia && <div className="franja-escudo h-1.5 md:hidden" />}

      {/* Formulario */}
      <section className="flex items-center justify-center p-5 md:p-10">
        <form onSubmit={enviar} className={`${ajustes ? 'relative z-10 ' : ''}-mt-14 w-full max-w-sm space-y-5 rounded-3xl bg-white p-6 shadow-xl ring-1 ring-black/5 md:mt-0 md:p-8`}>
          <ActualizarApp />
          <div>
            {admin && <p className="mb-2 inline-block rounded-full bg-escudo-amarillo px-3 py-1 text-xs font-bold text-escudo-noche">Panel del administrador</p>}
            <h2 className="text-2xl font-extrabold">Bienvenido</h2>
            <p className="text-sm text-slate-600">{admin ? 'Entrada solo para el administrador.' : 'Entra con tu usuario y contraseña.'}</p>
          </div>
          <label className="block space-y-1">
            <span className="text-sm font-semibold">Usuario</span>
            <input required autoFocus autoCapitalize="none" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} className={campo} />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-semibold">Contraseña</span>
            <span className="relative block">
              <input required type={ver ? 'text' : 'password'} autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} className={`${campo} pr-20`} />
              <button type="button" onClick={() => setVer((v) => !v)} className="absolute inset-y-0 right-1 my-1 rounded-lg px-3 text-sm font-medium text-escudo-verde-oscuro hover:bg-slate-100">
                {ver ? 'Ocultar' : 'Ver'}
              </button>
            </span>
          </label>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-escudo-rojo">{error}</p>}
          <button disabled={enviando} className={`min-h-12 w-full rounded-xl font-bold text-white shadow-lg shadow-escudo-verde/25 transition disabled:opacity-60 ${accesible ? 'bg-escudo-verde-medio hover:bg-escudo-verde-oscuro' : 'bg-escudo-verde hover:bg-escudo-verde-medio'}`}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
          <p className="text-center text-xs text-slate-500">¿Olvidaste tu contraseña? Pídele una nueva al administrador.</p>
          <EnlacesLegales />
          <AvisoAlmacenamiento className="shadow-none" />
        </form>
      </section>
    </main>
  )
}
