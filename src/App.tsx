import { useEffect, type ReactNode } from 'react'
import { Camera, Trash2, FilePlus2, FileText, FileSignature, History, House, Layers, MapPin, ScrollText, Settings, ShieldCheck, Users } from 'lucide-react'
import { moduloEncendido, novedadAprobada, type Content } from '../shared/control.js'
import Layout from './components/Layout'
import LayoutEscudo, { type ItemEscudo } from './components/LayoutEscudo.tsx'
import { ACCESO, visitasVisible } from './lib/acceso-rutas.ts'
import { useControl } from './lib/control.tsx'
import { configurarEntradaAdmin, enEntradaAdmin, navegar, useRuta } from './lib/ruta.ts'
import { puede, useSesion, type Usuario } from './lib/sesion.tsx'
import Ajustes from './pages/Ajustes.tsx'
import Entrar from './pages/Entrar.tsx'
import EntrarEscudo from './pages/EntrarEscudo.tsx'
import InicioEscudo from './pages/InicioEscudo.tsx'
import Permisos from './pages/Permisos.tsx'
import Componentes from './pages/Componentes.tsx'
import ActasDigitales, { ElegirFormato } from './pages/ActasDigitales.tsx'
import EditorActa from './pages/EditorActa.tsx'
import CorrectorOrtografico from './components/CorrectorOrtografico.tsx' // NOVEDAD:actas-corrector-ortografico
import ActasDigitalesV1, { ElegirFormato as ElegirFormatoV1 } from './pages/v1/ActasDigitales.tsx'
import EditorActaV1 from './pages/v1/EditorActa.tsx'
import Evidencias from './pages/Evidencias.tsx'
import PaginaLegal, { Baja } from './pages/Legal.tsx'
import { PAGINAS_LEGALES } from '../shared/legal.js'
import Usuarios from './pages/Usuarios.tsx'
import ValidarIdentidad from './pages/ValidarIdentidad.tsx'
import Visitas from './pages/Visitas.tsx'
import Historial from './pages/Historial.tsx'
import Contratos from './pages/Contratos.tsx' // NOVEDAD:contratos-carga
import MiContrato from './pages/MiContrato.tsx' // NOVEDAD:contratos-mi-ficha
import { olvidarPractica } from './lib/actaPractica.ts' // NOVEDAD:guia-acta-practica
import PrimerIngreso from './pages/PrimerIngreso.tsx' // NOVEDAD:primer-ingreso-cedula
import Eliminados from './pages/Eliminados.tsx' // NOVEDAD:eliminar-logico
import { useSinSenalActas } from './lib/colaActas.ts' // NOVEDAD:sin-senal-actas
import { RUTA_LOCAL } from '../shared/sinSenalActas.js' // NOVEDAD:sin-senal-actas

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

const SECCIONES: Seccion[] = ([
  { ruta: '/inicio', modulo: 'inicio', grupo: 'inicio', label: 'Inicio', icon: '🏠', Icono: House, desc: '', pagina: () => <Inicio /> },
  { ruta: '/visitas', modulo: 'visitas', grupo: 'campo', label: 'Visitas', icon: '📍', Icono: MapPin, desc: 'Mapa con las visitas en terreno.', pagina: () => <Visitas /> },
  { ruta: '/nueva', modulo: 'nueva', grupo: 'campo', label: 'Nueva acta', icon: '➕', Icono: FilePlus2, desc: 'Diligenciar un acta nueva.', pagina: () => <p className="text-slate-600">Crear actas: próximamente.</p> },
  { ruta: '/actas', modulo: 'actas', grupo: 'documentos', label: 'Actas', icon: '📄', Icono: FileText, desc: 'Consultar las actas registradas.', pagina: () => <Actas /> },
  { ruta: '/evidencias', modulo: 'evidencias', grupo: 'documentos', label: 'Evidencias', icon: '📷', Icono: Camera, desc: 'Fotos de las visitas por componente, municipio y establecimiento.', pagina: () => <Evidencias /> },
  { ruta: '/usuarios', modulo: 'usuarios', grupo: 'admin', label: 'Usuarios', icon: '👥', Icono: Users, desc: 'Crear usuarios y darles permisos.', pagina: () => <Usuarios /> },
  { ruta: '/componentes', modulo: 'componentes', grupo: 'admin', label: 'Componentes', icon: '🧩', Icono: Layers, desc: 'Componentes y la sigla del número de las actas.', pagina: () => <Componentes /> },
  { ruta: '/permisos', modulo: 'permisos', grupo: 'admin', label: 'Permisos', icon: '🔐', Icono: ShieldCheck, desc: 'Qué puede hacer cada persona.', pagina: () => <Permisos /> },
  { ruta: '/historial', modulo: 'historial', grupo: 'admin', label: 'Historial', icon: '🕘', Icono: History, desc: 'Todos los movimientos de la app.', pagina: () => <Historial /> },
  // NOVEDAD:contratos-mi-ficha: solo existe con la novedad aprobada y para quien es titular de un contrato (ver ACCESO)
  { ruta: '/mi-contrato', modulo: 'contratos', grupo: 'documentos', label: 'Mi contrato', icon: '🧾', Icono: ScrollText, desc: 'Consultar tu contrato y tus documentos.', pagina: () => <MiContrato /> },
  // NOVEDAD:contratos-carga: solo existe con la novedad aprobada y para quien tiene contratos.ver o contratos.cargar (ver ACCESO)
  { ruta: '/contratos', modulo: 'contratos', grupo: 'admin', label: 'Contratos', icon: '📑', Icono: FileSignature, desc: 'Cargar contratos iniciales y ver sus fichas.', pagina: () => <Contratos /> },
  // NOVEDAD:eliminar-logico: solo existe con la novedad aprobada y para el administrador general (ver ACCESO)
  { ruta: '/eliminados', modulo: 'ajustes', grupo: 'admin', label: 'Eliminados', icon: '🗑️', Icono: Trash2, desc: 'Restaurar lo que se eliminó.', pagina: () => <Eliminados /> },
  { ruta: '/ajustes', modulo: 'ajustes', grupo: 'admin', label: 'Ajustes', icon: '⚙️', Icono: Settings, desc: 'Tu cuenta, contraseña y guías.', pagina: () => <Ajustes /> },
] as Seccion[]).map((s) => ({ ...s, visible: ACCESO[s.ruta]?.visible }))

/** La descripción de cada acceso del inicio según lo aprobado (con Permisos aparte, Usuarios ya no da permisos; con «?», la guía no está en Ajustes). */
const descDe = (s: Seccion, c: Content) => {
  if (s.ruta === '/usuarios' && novedadAprobada(c, 'permisos-modulo')) return 'Crear personas, desactivarlas o darles contraseña nueva.'
  if (s.ruta === '/ajustes' && novedadAprobada(c, 'diseno-ajustes')) return 'Tu cuenta y tu contraseña.'
  return s.desc
}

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

/** Mientras llega del servidor lo aprobado (solo la primera vez): pantalla neutra, sin el diseño viejo; sin red, con «Reintentar». */
function Arrancando({ sinRed = false }: { sinRed?: boolean }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-white p-6 text-center text-slate-700">
      {sinRed ? (
        <div className="space-y-3">
          <p className="text-lg font-semibold">No hay conexión</p>
          <p className="text-sm text-slate-600">La primera vez la app necesita internet para cargar. Revisa la conexión e inténtalo de nuevo.</p>
          <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-slate-800 px-5 font-semibold text-white">Reintentar</button>
        </div>
      ) : (
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
          <span aria-hidden className="size-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-600 motion-reduce:animate-none" />
          <span className="text-sm">Cargando…</span>
        </div>
      )}
    </main>
  )
}

/** NOVEDAD:sin-senal-lectura — hay sesión en el teléfono, pero para entrar hace falta señal. No se borra nada. */
function NecesitaConexion({ motivo }: { motivo: string }) {
  useEffect(() => {
    const otra = () => window.location.reload()
    window.addEventListener('online', otra)
    return () => window.removeEventListener('online', otra)
  }, [])
  return (
    <main className="grid min-h-dvh place-items-center bg-white p-6 text-center text-slate-700">
      <div className="max-w-sm space-y-3">
        <h1 className="text-lg font-semibold">Necesita conexión</h1>
        <p role="alert" className="text-sm">{motivo}</p>
        <p className="text-sm">Busca señal y toca «Reintentar».</p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-slate-800 px-5 font-semibold text-white">Reintentar</button>
      </div>
    </main>
  )
}

export default function App() {
  const { content, listo, name } = useControl()
  const { conAcceso, usuario, cargando, pideConexion } = useSesion()
  // «Entrada propia del administrador»: /admin abre el panel y es solo para él (antes de leer la ruta)
  const entradaAdmin = novedadAprobada(content, 'admin-entrada-propia')
  configurarEntradaAdmin(entradaAdmin)
  const ruta = useRuta()
  const sinSenalActas = useSinSenalActas() // NOVEDAD:sin-senal-actas
  const escudo = novedadAprobada(content, 'diseno-escudo')
  const ajustes = novedadAprobada(content, 'diseno-ajustes')

  // el diseño con el escudo cambia los colores y la letra de toda la app (ver index.css)
  useEffect(() => {
    if (escudo) document.documentElement.dataset.diseno = 'escudo'
    else delete document.documentElement.dataset.diseno
  }, [escudo])

  // «Ajustes al diseño»: el escudo en la pestaña del navegador y la barra del celular en verde
  useEffect(() => {
    document.querySelector<HTMLLinkElement>('link[rel=icon]')?.setAttribute('href', ajustes ? '/favicon.png' : '/favicon.svg')
    document.querySelector<HTMLLinkElement>('link[rel=icon]')?.setAttribute('type', ajustes ? 'image/png' : 'image/svg+xml')
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', ajustes ? '#0b4a2a' : '#0369a1')
  }, [ajustes])

  // «Cómoda en cualquier celular»: todo lo que se toca mide al menos 44 px (ver index.css)
  const tactil = novedadAprobada(content, 'celular-comodo')
  useEffect(() => {
    if (tactil) document.documentElement.dataset.tactil = ''
    else delete document.documentElement.dataset.tactil
  }, [tactil])

  // «Los botones y campos del celular miden 44 px de verdad» (toque-44px): ver index.css
  const toque44 = novedadAprobada(content, 'toque-44px')
  useEffect(() => {
    if (toque44) document.documentElement.dataset.toque44 = ''
    else delete document.documentElement.dataset.toque44
  }, [toque44])

  // NOVEDAD:toque-44px-menu — el botón de la cuenta mide 44 px exactos (ver index.css)
  const toqueMenu = novedadAprobada(content, 'toque-44px-menu')
  useEffect(() => {
    if (toqueMenu) document.documentElement.dataset.toque44Menu = ''
    else delete document.documentElement.dataset.toque44Menu
  }, [toqueMenu])

  // NOVEDAD:toque-44px-acta — los pocos botones que seguían por debajo de 44 px en el celular (ver index.css)
  const toqueActa = novedadAprobada(content, 'toque-44px-acta')
  useEffect(() => {
    if (toqueActa) document.documentElement.dataset.toque44Acta = ''
    else delete document.documentElement.dataset.toque44Acta
  }, [toqueActa])

  // «App accesible»: foco visible, sin animaciones si el equipo pide menos movimiento (ver index.css)
  const accesible = novedadAprobada(content, 'app-accesible')
  useEffect(() => {
    if (accesible) document.documentElement.dataset.accesible = ''
    else delete document.documentElement.dataset.accesible
  }, [accesible])

  // NOVEDAD:guia-acta-practica — al salir del acta de práctica no queda nada de lo escrito
  const enPractica = ruta === '/actas/practica' || ruta === '/actas/practica/final'
  useEffect(() => {
    if (!enPractica) olvidarPractica()
  }, [enPractica])
  useEffect(() => () => olvidarPractica(), [usuario?.id])

  // «Primera apertura sin la pantalla de antes» (primera-apertura): la primera vez que se abre la app (o la web en un equipo nuevo)
  // aún no se sabe qué está aprobado en el Centro; en vez de mostrar la app «de fábrica» se espera la respuesta del servidor.
  // No puede esperar la aprobación: es justo lo que todavía no se sabe en ese momento.
  const sinDatos = !name && Object.keys(content ?? {}).length === 0
  if (sinDatos && !listo) return <Arrancando />
  if (sinDatos && listo) return <Arrancando sinRed />

  // Páginas legales: públicas, se ven con o sin sesión (cada una con su novedad), y la página de baja de los correos.
  const legal = PAGINAS_LEGALES.find((p) => p.ruta === ruta && novedadAprobada(content, p.novedad))
  if (legal) return <PaginaLegal ruta={legal.ruta} />
  if (ruta === '/baja' && novedadAprobada(content, 'correo-acepta-baja')) return <Baja />
  // NOVEDAD:primer-ingreso-cedula: la página del enlace de primer ingreso es pública (sin sesión) y solo existe con la novedad aprobada; sin ella, la ruta no existe
  if (ruta === '/primer-ingreso' && novedadAprobada(content, 'primer-ingreso-cedula')) return <PrimerIngreso />

  // Con «Usuarios y contraseñas» aprobada en el Centro, nada se ve sin entrar.
  if (conAcceso && cargando) return <main className="grid min-h-dvh place-items-center text-slate-500">Cargando…</main>
  if (conAcceso && !usuario && pideConexion && novedadAprobada(content, 'sin-senal-lectura')) return <NecesitaConexion motivo={pideConexion} /> // NOVEDAD:sin-senal-lectura
  if (conAcceso && !usuario) return escudo ? <EntrarEscudo /> : <Entrar />
  if (conAcceso && entradaAdmin && enEntradaAdmin() && usuario?.rol !== 'admin') return <SoloAdmin />
  // «Validación de identidad»: quien no la ha terminado (salvo el administrador) solo ve el recorrido para validarse
  if (conAcceso && usuario && usuario.rol !== 'admin' && novedadAprobada(content, 'identidad-verificacion') && usuario.identidad !== 'verificada') return <ValidarIdentidad />

  const secciones = SECCIONES.filter((s) => moduloEncendido(content, s.modulo) && (!s.visible || s.visible(content, usuario)))
  const actual = secciones.find((s) => ruta === s.ruta || ruta.startsWith(s.ruta + '/'))
  // «Actas digitales»: la lista, el editor de cada acta (#/actas/12) y «Nueva acta» con los formatos reales
  const digitales = novedadAprobada(content, 'actas-digitales')
  // «Todos los formatos de actas»: los 22 formatos; sin aprobarla, la versión aprobada de «Actas digitales» tal cual
  const completos = novedadAprobada(content, 'actas-formatos-completos')
  const idActa = Number(ruta.split('/')[2])
  const local = sinSenalActas ? RUTA_LOCAL.exec(ruta)?.[1] : undefined // NOVEDAD:sin-senal-actas: un acta que solo está en este celular
  // NOVEDAD:actas-corrector-ortografico: el hueco queda siempre, para que aprobarla no vuelva a montar el acta abierta
  const corrector = novedadAprobada(content, 'actas-corrector-ortografico')
  const conCorrector = (editor: ReactNode) => <>{corrector && <CorrectorOrtografico todo={novedadAprobada(content, 'corrector-toda-el-acta') /* NOVEDAD:corrector-toda-el-acta */} />}{editor}</>
  const paginaDe = (s: Seccion) =>
    digitales && s.ruta === '/actas'
      ? enPractica && completos && novedadAprobada(content, 'guia-acta-practica') // NOVEDAD:guia-acta-practica
        ? conCorrector(<EditorActa key={ruta} id={0} practica={ruta.endsWith('/final') ? 'finalizada' : 'borrador'} />)
        : local && completos // NOVEDAD:sin-senal-actas
        ? conCorrector(<EditorActa key={local} id={0} local={local} />)
        : idActa
        ? conCorrector(completos ? <EditorActa key={idActa} id={idActa} /> : <EditorActaV1 key={idActa} id={idActa} />)
        : completos ? <ActasDigitales /> : <ActasDigitalesV1 />
      : digitales && s.ruta === '/nueva'
        ? completos ? <ElegirFormato /> : <ElegirFormatoV1 />
        : s.pagina()
  // una ruta que no existe para esta persona lleva a su primera sección; se espera a saber del servidor qué está aprobado (si no, /admin caería en Inicio)
  if (listo && !actual && secciones[0]) queueMicrotask(() => navegar(secciones[0].ruta))

  if (escudo) {
    const pagina = actual?.ruta === '/inicio' ? <InicioEscudo accesos={secciones.filter((s) => s.grupo !== 'inicio').map((s) => ({ ...s, desc: descDe(s, content) }))}conVisitas={visitasVisible(content, usuario) && puede(usuario, 'visitas.registrar')} /> : actual && paginaDe(actual)
    return (
      <LayoutEscudo items={secciones} ruta={ruta}>
        {pagina ?? null}
      </LayoutEscudo>
    )
  }
  return (
    <Layout items={secciones} ruta={ruta}>
      {actual ? paginaDe(actual) : null}
    </Layout>
  )
}
