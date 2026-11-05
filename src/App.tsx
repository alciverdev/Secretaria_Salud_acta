import { useEffect, type ReactNode } from 'react'
import { FilePlus2, FileText, House, MapPin, Settings, Users } from 'lucide-react'
import { moduloEncendido, novedadAprobada, type Content } from '../shared/control.js'
import Layout from './components/Layout'
import LayoutEscudo, { type ItemEscudo } from './components/LayoutEscudo.tsx'
import { useControl } from './lib/control.tsx'
import { enEntradaAdmin, navegar, useRuta } from './lib/ruta.ts'
import { puede, useSesion, type Usuario } from './lib/sesion.tsx'
import Ajustes from './pages/Ajustes.tsx'
import Entrar from './pages/Entrar.tsx'
import EntrarEscudo from './pages/EntrarEscudo.tsx'
import InicioEscudo from './pages/InicioEscudo.tsx'
import Usuarios from './pages/Usuarios.tsx'
import Visitas from './pages/Visitas.tsx'

interface Seccion extends ItemEscudo {
  modulo: string
  desc: string
  /** ¿Existe para esta entidad y esta persona? (novedades aprobadas en el Centro + permisos que da el administrador) */
  visible?: (c: Content, u: Usuario | null) => boolean
  pagina: () => ReactNode
}

function Inicio() {
  const { usuario } = useSesion()
  return (
    <div className="space-y-2">
      <h2 className="text-xl font-bold sm:text-2xl">{usuario ? `Hola, ${usuario.nombre.split(' ')[0]}` : 'Inicio'}</h2>
      <p className="text-slate-600">Usa el menú para ir a cada sección.</p>
    </div>
  )
}

function Actas() {
  return (
    <>
      <h2 className="mb-4 text-xl font-bold sm:text-2xl">Actas</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <article key={n} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="font-semibold">Acta #{n}</h3>
            <p className="mt-1 text-sm text-slate-600">Descripción del acta.</p>
          </article>
        ))}
      </div>
    </>
  )
}

const visitasVisible = (c: Content, u: Usuario | null) =>
  novedadAprobada(c, 'visitas-mapa') && (puede(u, 'visitas.registrar') || (novedadAprobada(c, 'visitas-ver-equipo') && puede(u, 'visitas.ver')))

const SECCIONES: Seccion[] = [
  { ruta: '/inicio', modulo: 'inicio', grupo: 'inicio', label: 'Inicio', icon: '🏠', Icono: House, desc: '', pagina: () => <Inicio /> },
  { ruta: '/visitas', modulo: 'visitas', grupo: 'campo', label: 'Visitas', icon: '📍', Icono: MapPin, desc: 'Mapa con las visitas en terreno.', visible: visitasVisible, pagina: () => <Visitas /> },
  { ruta: '/nueva', modulo: 'nueva', grupo: 'campo', label: 'Nueva acta', icon: '➕', Icono: FilePlus2, desc: 'Diligenciar un acta nueva.', pagina: () => <p className="text-slate-600">Crear actas: próximamente.</p> },
  { ruta: '/actas', modulo: 'actas', grupo: 'documentos', label: 'Actas', icon: '📄', Icono: FileText, desc: 'Consultar las actas registradas.', pagina: () => <Actas /> },
  { ruta: '/usuarios', modulo: 'usuarios', grupo: 'admin', label: 'Usuarios', icon: '👥', Icono: Users, desc: 'Crear usuarios y darles permisos.', visible: (c, u) => novedadAprobada(c, 'usuarios-acceso') && puede(u, 'usuarios.admin'), pagina: () => <Usuarios /> },
  { ruta: '/ajustes', modulo: 'ajustes', grupo: 'admin', label: 'Ajustes', icon: '⚙️', Icono: Settings, desc: 'Tu cuenta y tu contraseña.', pagina: () => <Ajustes /> },
]

/** Alguien que no es administrador abrió /admin con su sesión ya iniciada. */
function SoloAdmin() {
  const { salir } = useSesion()
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 p-4 text-center text-slate-900">
      <div className="max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
        <h1 className="text-xl font-bold">Solo para el administrador</h1>
        <p className="text-slate-600">Esta entrada es solo para el administrador. Tu cuenta entra por la dirección normal de la app.</p>
        <div className="grid gap-2">
          <a href="/" className="grid min-h-11 place-items-center rounded-xl bg-sky-700 font-semibold text-white">Ir a la app</a>
          <button type="button" onClick={salir} className="min-h-11 rounded-xl border border-slate-300">Cerrar sesión</button>
        </div>
      </div>
    </main>
  )
}

export default function App() {
  const { content, listo } = useControl()
  const { conAcceso, usuario, cargando } = useSesion()
  const ruta = useRuta()
  const escudo = novedadAprobada(content, 'diseno-escudo')

  // el diseño con el escudo cambia los colores y la letra de toda la app (ver index.css)
  useEffect(() => {
    if (escudo) document.documentElement.dataset.diseno = 'escudo'
    else delete document.documentElement.dataset.diseno
  }, [escudo])

  // Con «Usuarios y contraseñas» aprobada en el Centro, nada se ve sin entrar.
  if (conAcceso && cargando) return <main className="grid min-h-dvh place-items-center text-slate-500">Cargando…</main>
  if (conAcceso && !usuario) return escudo ? <EntrarEscudo /> : <Entrar />
  if (conAcceso && enEntradaAdmin() && usuario?.rol !== 'admin') return <SoloAdmin />

  const secciones = SECCIONES.filter((s) => moduloEncendido(content, s.modulo) && (!s.visible || s.visible(content, usuario)))
  const actual = secciones.find((s) => s.ruta === ruta)
  // una ruta que no existe para esta persona lleva a su primera sección; se espera a saber del servidor qué está aprobado (si no, /admin caería en Inicio)
  if (listo && !actual && secciones[0]) queueMicrotask(() => navegar(secciones[0].ruta))

  if (escudo) {
    const pagina = actual?.ruta === '/inicio' ? <InicioEscudo accesos={secciones.filter((s) => s.grupo !== 'inicio')} conVisitas={visitasVisible(content, usuario) && puede(usuario, 'visitas.registrar')} /> : actual?.pagina()
    return (
      <LayoutEscudo items={secciones} ruta={ruta}>
        {pagina ?? null}
      </LayoutEscudo>
    )
  }
  return (
    <Layout items={secciones} ruta={ruta}>
      {actual ? actual.pagina() : null}
    </Layout>
  )
}
