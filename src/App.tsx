import type { ReactNode } from 'react'
import { moduloEncendido, novedadAprobada, type Content } from '../shared/control.js'
import Layout, { type ItemMenu } from './components/Layout'
import { useControl } from './lib/control.tsx'
import { navegar, useRuta } from './lib/ruta.ts'
import { puede, useSesion, type Usuario } from './lib/sesion.tsx'
import Ajustes from './pages/Ajustes.tsx'
import Entrar from './pages/Entrar.tsx'
import Usuarios from './pages/Usuarios.tsx'
import Visitas from './pages/Visitas.tsx'

interface Seccion extends ItemMenu {
  modulo: string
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

const SECCIONES: Seccion[] = [
  { ruta: '/inicio', modulo: 'inicio', label: 'Inicio', icon: '🏠', pagina: () => <Inicio /> },
  { ruta: '/actas', modulo: 'actas', label: 'Actas', icon: '📄', pagina: () => <Actas /> },
  { ruta: '/nueva', modulo: 'nueva', label: 'Nueva', icon: '➕', pagina: () => <p className="text-slate-600">Crear actas: próximamente.</p> },
  {
    ruta: '/visitas',
    modulo: 'visitas',
    label: 'Visitas',
    icon: '📍',
    visible: (c, u) => novedadAprobada(c, 'visitas-mapa') && (puede(u, 'visitas.registrar') || (novedadAprobada(c, 'visitas-ver-equipo') && puede(u, 'visitas.ver'))),
    pagina: () => <Visitas />,
  },
  { ruta: '/usuarios', modulo: 'usuarios', label: 'Usuarios', icon: '👥', visible: (c, u) => novedadAprobada(c, 'usuarios-acceso') && puede(u, 'usuarios.admin'), pagina: () => <Usuarios /> },
  { ruta: '/ajustes', modulo: 'ajustes', label: 'Ajustes', icon: '⚙️', pagina: () => <Ajustes /> },
]

export default function App() {
  const { content, listo } = useControl()
  const { conAcceso, usuario, cargando } = useSesion()
  const ruta = useRuta()

  // Con «Usuarios y contraseñas» aprobada en el Centro, nada se ve sin entrar.
  if (conAcceso && cargando) return <main className="grid min-h-dvh place-items-center text-slate-500">Cargando…</main>
  if (conAcceso && !usuario) return <Entrar />

  const secciones = SECCIONES.filter((s) => moduloEncendido(content, s.modulo) && (!s.visible || s.visible(content, usuario)))
  const actual = secciones.find((s) => s.ruta === ruta)
  // una ruta que no existe para esta persona lleva a su primera sección; se espera a saber del servidor qué está aprobado (si no, /admin caería en Inicio)
  if (listo && !actual && secciones[0]) queueMicrotask(() => navegar(secciones[0].ruta))

  return (
    <Layout items={secciones} ruta={ruta}>
      {actual ? actual.pagina() : null}
    </Layout>
  )
}
