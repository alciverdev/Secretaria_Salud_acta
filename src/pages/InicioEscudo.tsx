import { useEffect, useState } from 'react'
import { ArrowRight, FilePlus2, MapPinned, Smartphone } from 'lucide-react'
import { fechaCO } from '../../shared/visitas.js'
import InicioResumen from './InicioResumen.tsx'
import DescargarApk from '../components/DescargarApk.tsx'
import type { ItemEscudo } from '../components/LayoutEscudo.tsx'
import { api } from '../lib/api.ts'
import { useVueltaDeSenal } from '../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { useNovedad } from '../lib/novedad.ts'
import { useSesion } from '../lib/sesion.tsx'

export interface Acceso extends ItemEscudo {
  desc: string
}

const horaCO = () => Number(new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false }).format(new Date()))
const hoyCO = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d)
const fechaLarga = () => {
  const f = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  return f.charAt(0).toUpperCase() + f.slice(1)
}

/** Inicio con el escudo: saludo, accesos rápidos a lo que la persona tiene y resumen de sus visitas. */
function InicioClasico({ accesos, conVisitas }: { accesos: Acceso[]; conVisitas: boolean }) {
  const { usuario } = useSesion()
  const lineas = useNovedad('diseno-ajustes')
  const h = horaCO()
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  const [resumen, setResumen] = useState<{ hoy: number; total: number; ultima: string | null } | null>(null)
  const vuelta = useVueltaDeSenal() // NOVEDAD:sin-senal-lectura

  useEffect(() => {
    if (!conVisitas) return
    let vivo = true
    api<{ visitas: { at: string }[] }>('/visitas')
      .then((d) => vivo && setResumen({ hoy: d.visitas.filter((v) => hoyCO(new Date(v.at)) === hoyCO()).length, total: d.visitas.length, ultima: d.visitas[0]?.at ?? null }))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [conVisitas, vuelta])

  // «Inicio con Nueva acta»: Visitas ya es solo de consulta (la visita se marca al crear el acta), así que el acceso grande lleva a crear el acta
  const conActa = useNovedad('inicio-nueva-acta')
  const principal = accesos.find((a) => a.ruta === (conActa ? '/nueva' : '/visitas'))
  const otros = accesos.filter((a) => a !== principal)

  return (
    <div className="space-y-6">
      <section className="rayos relative overflow-hidden rounded-3xl bg-escudo-verde-oscuro p-6 text-white shadow-xl sm:p-8">
        <img aria-hidden src="/escudo.webp" alt="" className="pointer-events-none absolute -right-10 -top-6 w-48 opacity-20 sm:w-64" />
        <p className="text-sm font-medium text-escudo-amarillo">{fechaLarga()}</p>
        <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {saludo}
          {usuario ? `, ${usuario.nombre.split(' ')[0]}` : ''}
        </h2>
        <p className="mt-2 max-w-lg text-white/80">¿Qué vas a hacer hoy?</p>
        {resumen && (
          <dl className="mt-6 grid max-w-xl grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white/10 p-3">
              <dt className="text-xs text-white/70">Visitas hoy</dt>
              <dd className="text-2xl font-extrabold">{resumen.hoy}</dd>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <dt className="text-xs text-white/70">Registradas</dt>
              <dd className="text-2xl font-extrabold">{resumen.total}</dd>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <dt className="text-xs text-white/70">Última</dt>
              <dd className="text-sm font-semibold leading-snug">{resumen.ultima ? fechaCO(resumen.ultima).replace(/^[^,]+, /, '') : '—'}</dd>
            </div>
          </dl>
        )}
      </section>

      {/* En el celular (web) la app se ofrece aquí a todos; en escritorio está en la barra lateral */}
      {lineas && <DescargarApk className="min-h-14 rounded-2xl bg-escudo-verde-oscuro px-4 md:hidden" icono={<Smartphone aria-hidden className="size-6 text-escudo-amarillo" />} />}

      <section data-guia="inicio-acciones" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {principal && (
          <a href={`#${principal.ruta}`} className="group relative overflow-hidden rounded-3xl bg-escudo-amarillo p-6 text-escudo-noche shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl sm:col-span-2 lg:col-span-1 lg:row-span-2">
            {lineas ? (
              <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-escudo-noche text-escudo-amarillo">
                {conActa ? <FilePlus2 className="size-7" strokeWidth={2} /> : <MapPinned className="size-7" strokeWidth={2} />}
              </span>
            ) : (
              <span aria-hidden className="text-4xl">{conActa ? '📝' : '📍'}</span>
            )}
            <h3 className="mt-3 text-2xl font-extrabold">{conActa ? 'Nueva acta' : 'Registrar visita'}</h3>
            <p className="mt-1 text-escudo-noche/80">
              {conActa
                ? 'Elige el formato, marca dónde es la visita y llena el acta. Queda en el mapa con tu nombre, la fecha y la hora.'
                : `Marca en el mapa dónde estás y qué tipo de visita hiciste. ${lineas ? 'Queda con tu nombre, la fecha y la hora.' : 'Queda con tu nombre y la hora de Colombia.'}`}
            </p>
            <span className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-escudo-noche px-5 font-bold text-escudo-amarillo">
              {conActa ? 'Crear acta' : 'Ir al mapa'}
              {lineas ? <ArrowRight aria-hidden className="size-4 transition group-hover:translate-x-0.5" /> : '→'}
            </span>
          </a>
        )}
        {otros.map((a) => (
          <a key={a.ruta} href={`#${a.ruta}`} className="group flex items-start gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md">
            {lineas ? (
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-escudo-verde-oscuro text-escudo-amarillo">
                <a.Icono className="size-6" strokeWidth={2} />
              </span>
            ) : (
              <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-2xl">{a.icon}</span>
            )}
            <span>
              <span className="block font-bold text-escudo-verde-oscuro">{a.label}</span>
              <span className="block text-sm text-slate-600">{a.desc}</span>
            </span>
          </a>
        ))}
      </section>
    </div>
  )
}

/** Con «Inicio con resumen» aprobada, la tarjeta «Nueva acta» y el resumen de la persona; si no, el inicio de siempre. */
export default function InicioEscudo(props: { accesos: Acceso[]; conVisitas: boolean }) {
  const resumen = useNovedad('inicio-dashboard')
  if (resumen) return <InicioResumen tieneNueva={props.accesos.some((a) => a.ruta === '/nueva')} tieneActas={props.accesos.some((a) => a.ruta === '/actas')} />
  return <InicioClasico {...props} />
}
