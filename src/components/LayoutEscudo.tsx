import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Ellipsis, LogOut, Smartphone, UserRound, X, type LucideIcon } from 'lucide-react'
import { AvisoNovedades, BotonGuia } from '../lib/guia.tsx'
import { useMiFoto } from '../lib/miFoto.ts'
import { useNovedad } from '../lib/novedad.ts'
import { useSesion } from '../lib/sesion.tsx'
import Campana from './Campana.tsx'
import { AvisoAlmacenamiento, SaltarAlContenido } from './Legales.tsx'
import ActualizarApp from './ActualizarApp.tsx'
import AvisoSinSenal from './AvisoSinSenal.tsx' // NOVEDAD:sin-senal-lectura
import DescargarApk from './DescargarApk.tsx'
import type { ItemMenu } from './Layout.tsx'

// Diseño con el escudo (novedad «diseno-escudo»). Menú por tareas, cuenta y «Cerrar sesión» siempre a la vista.
// Escritorio: barra lateral verde con el escudo. Celular: barra superior con el escudo y la cuenta, y abajo solo las tareas del día.

export interface ItemEscudo extends ItemMenu {
  // «configuraciones»: grupo preparado para las secciones nuevas de cada configuración; no se muestra mientras esté vacío
  grupo: 'inicio' | 'campo' | 'documentos' | 'configuraciones' | 'admin'
  /** Ícono de línea (Lucide): toma el color del texto, así combina con el verde y el amarillo del escudo. */
  Icono: LucideIcon
}

const GRUPOS: { id: ItemEscudo['grupo']; titulo: string }[] = [
  { id: 'inicio', titulo: '' },
  { id: 'campo', titulo: 'Trabajo de campo' },
  { id: 'documentos', titulo: 'Documentos' },
  { id: 'configuraciones', titulo: 'Configuraciones' },
  { id: 'admin', titulo: 'Administración' },
]

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

/** Ícono de la sección: de línea con «Ajustes al diseño»; si no, el de antes. */
function IconoItem({ i, className, grosor = 2 }: { i: ItemEscudo; className: string; grosor?: number }) {
  return useNovedad('diseno-ajustes') ? <i.Icono aria-hidden className={className} strokeWidth={grosor} /> : <span aria-hidden className="text-lg leading-none">{i.icon}</span>
}

function Escudo({ className = '' }: { className?: string }) {
  return <img src="/escudo-128.webp" alt="" width={128} height={143} className={`h-auto ${className}`} />
}

/** Tarjeta de la persona con su cuenta y «Cerrar sesión». */
function Cuenta({ oscuro }: { oscuro?: boolean }) {
  const { usuario, salir } = useSesion()
  const lineas = useNovedad('diseno-ajustes')
  const foto = useMiFoto()
  if (!usuario) return null
  return (
    <div data-guia="menu-cuenta" className={`rounded-2xl p-3 ${oscuro ? 'bg-white/10 text-white' : 'bg-white text-slate-900 ring-1 ring-black/5'}`}>
      <div className="flex items-center gap-3">
        {foto ? (
          <img src={foto} alt="" className="size-10 shrink-0 rounded-full bg-white object-cover object-top ring-2 ring-escudo-amarillo" />
        ) : (
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-escudo-amarillo font-bold text-escudo-noche">
            {iniciales(usuario.nombre)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">{usuario.nombre}</p>
          <p className={`truncate text-xs ${oscuro ? 'text-white/70' : 'text-slate-500'}`}>{usuario.rol === 'admin' ? 'Administrador' : usuario.usuario}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href="#/ajustes" className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium ${oscuro ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'}`}>
          {lineas && <UserRound aria-hidden className="size-4" />}
          Mi cuenta
        </a>
        <button type="button" onClick={salir} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-escudo-rojo text-sm font-semibold text-white hover:brightness-110">
          {lineas && <LogOut aria-hidden className="size-4" />}
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

/** Menú de la cuenta en el celular: se abre desde la barra superior. */
function MenuCelular({ items, ruta, sinSecciones }: { items: ItemEscudo[]; ruta: string; sinSecciones?: boolean }) {
  const { usuario, salir } = useSesion()
  const lineas = useNovedad('diseno-ajustes')
  const foto = useMiFoto()
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', esc)
    }
  }, [abierto])
  // lo que no cabe abajo (administración y ajustes) va en este menú
  const extra = sinSecciones ? [] : items.filter((i) => i.grupo === 'admin')
  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        data-guia="menu-cuenta"
        aria-expanded={abierto}
        aria-label="Mi cuenta y cerrar sesión"
        onClick={() => setAbierto((v) => !v)}
        className="grid size-11 place-items-center overflow-hidden rounded-full bg-escudo-amarillo font-bold text-escudo-noche ring-2 ring-white/40"
      >
        {foto ? <img src={foto} alt="" className="size-full bg-white object-cover object-top" /> : usuario ? iniciales(usuario.nombre) : '☰'}
      </button>
      {abierto && (
        <div className="absolute right-0 top-13 z-[1100] w-72 rounded-2xl bg-white p-3 text-slate-900 shadow-2xl ring-1 ring-black/10">
          {usuario && (
            <p className="px-2 pb-2 text-sm">
              <span className="block font-semibold">{usuario.nombre}</span>
              <span className="text-slate-500">{usuario.rol === 'admin' ? 'Administrador' : usuario.usuario}</span>
            </p>
          )}
          <nav className={`grid gap-1 border-slate-100 ${sinSecciones && !extra.length ? '' : 'border-t pt-2'}`}>
            {extra.map((i) => (
              <a key={i.ruta} href={`#${i.ruta}`} onClick={() => setAbierto(false)} aria-current={ruta === i.ruta ? 'page' : undefined} className="flex min-h-11 items-center gap-3 rounded-xl px-3 hover:bg-sky-50 aria-[current=page]:bg-sky-100 aria-[current=page]:font-semibold">
                <IconoItem i={i} className="size-5 text-escudo-verde-oscuro" />
                {i.label}
              </a>
            ))}
          </nav>
          <DescargarApk className="mt-2" icono={lineas ? <Smartphone aria-hidden className="size-5" /> : undefined} />
          {usuario && (
            <button type="button" onClick={salir} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-escudo-rojo font-semibold text-white">
              {lineas && <LogOut aria-hidden className="size-4" />}
              Cerrar sesión
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Las secciones que van siempre en la barra de abajo del celular (el resto entra por «Más»). */
const PRINCIPALES = ['/inicio', '/nueva', '/actas', '/visitas']

const enlaceLateral = 'group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-white/85 hover:bg-white/10 hover:text-white aria-[current=page]:bg-escudo-amarillo aria-[current=page]:font-semibold aria-[current=page]:text-escudo-noche'

/** Grupo plegable del menú lateral («menu-crece»): el de la página actual queda abierto. */
function GrupoPlegable({ id, titulo, items, ruta, accesible, abierto, alternar }: { id: string; titulo: string; items: ItemEscudo[]; ruta: string; accesible: boolean; abierto: boolean; alternar: () => void }) {
  return (
    <div>
      <button type="button" aria-expanded={abierto} aria-controls={`grupo-${id}`} onClick={alternar} className={`mb-1 flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-[0.7rem] font-semibold uppercase tracking-[0.16em] hover:bg-white/10 ${accesible ? 'text-white/80' : 'text-white/60'}`}>
        <ChevronRight aria-hidden className={`size-4 shrink-0 ${abierto ? 'rotate-90' : ''}`} />
        {titulo}
      </button>
      {abierto && (
        <div id={`grupo-${id}`}>
          {items.map((i) => (
            <a key={i.ruta} href={`#${i.ruta}`} aria-current={ruta === i.ruta ? 'page' : undefined} className={enlaceLateral}>
              <IconoItem i={i} className="size-5 shrink-0" />
              {i.label}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

/** Hoja de «Más» en el celular: el resto de las secciones, por grupo. */
function HojaMas({ items, ruta, alCerrar }: { items: ItemEscudo[]; ruta: string; alCerrar: () => void }) {
  const cerrar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    cerrar.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [alCerrar])
  return (
    <div className="fixed inset-0 z-[1150] md:hidden">
      <div aria-hidden onClick={alCerrar} className="absolute inset-0 bg-black/40" />
      <div role="dialog" aria-modal="true" aria-label="Más secciones" className="pb-safe absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-3xl bg-white p-4 shadow-2xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold text-escudo-verde-oscuro">Más secciones</h2>
          <button ref={cerrar} type="button" onClick={alCerrar} aria-label="Cerrar" className="grid size-11 place-items-center rounded-full hover:bg-slate-100">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {GRUPOS.map((g) => {
          const del = items.filter((i) => i.grupo === g.id)
          if (!del.length) return null
          return (
            <div key={g.id} className="mb-3">
              {g.titulo && <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-slate-600">{g.titulo}</p>}
              <ul className="grid gap-1">
                {del.map((i) => (
                  <li key={i.ruta}>
                    <a href={`#${i.ruta}`} onClick={alCerrar} aria-current={ruta === i.ruta ? 'page' : undefined} className="flex min-h-12 items-center gap-3 rounded-xl px-3 hover:bg-sky-50 aria-[current=page]:bg-sky-100 aria-[current=page]:font-semibold">
                      <IconoItem i={i} className="size-5 text-escudo-verde-oscuro" />
                      {i.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function LayoutEscudo({ items, ruta, children }: { items: ItemEscudo[]; ruta: string; children: ReactNode }) {
  // «El menú crece» (menu-crece): grupos plegables, título «Servicios de salud» y en el celular solo lo principal + «Más»
  const crece = useNovedad('menu-crece')
  const grupoActual = items.find((i) => i.ruta === ruta || ruta.startsWith(i.ruta + '/'))?.grupo
  const [abiertos, setAbiertos] = useState<string[]>(grupoActual ? [grupoActual] : [])
  useEffect(() => {
    if (grupoActual) setAbiertos((a) => (a.includes(grupoActual) ? a : [...a, grupoActual]))
  }, [grupoActual])
  const [mas, setMas] = useState(false)
  const botonMas = useRef<HTMLButtonElement>(null)
  const cierraMas = useCallback(() => {
    setMas(false)
    botonMas.current?.focus()
  }, [])
  const principales = crece ? items.filter((i) => PRINCIPALES.includes(i.ruta)) : []
  const resto = crece ? items.filter((i) => !PRINCIPALES.includes(i.ruta)) : []
  const abajo = crece ? principales : items.filter((i) => i.grupo !== 'admin')
  const lineas = useNovedad('diseno-ajustes')
  // «App accesible»: los títulos del menú con contraste suficiente (WCAG AA)
  const accesible = useNovedad('app-accesible')
  // «Menú lateral que no se corta»: el encabezado y el pie quedan fijos y solo se desplaza la lista de opciones
  const fijo = useNovedad('menu-lateral-fijo')
  return (
    <div className="min-h-dvh text-slate-900 md:flex">
      <SaltarAlContenido />
      {/* Escritorio y tableta: barra lateral verde con el escudo */}
      <aside className={`sticky top-0 hidden h-dvh w-72 shrink-0 flex-col ${fijo ? 'overflow-hidden' : 'overflow-y-auto'} bg-escudo-verde-oscuro text-white md:flex pl-safe`}>
        <div className={`rayos relative overflow-hidden px-5 pb-5 pt-6 ${fijo ? 'shrink-0' : ''}`}>
          <div className="flex items-center gap-3">
            <Escudo className="w-14 drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]" />
            <div className="leading-tight">
              <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-escudo-amarillo">Secretaría de</p>
              <p className="text-xl font-extrabold">Salud</p>
              <p className="text-xs text-white/70">{crece ? 'Servicios de salud' : 'Actas y visitas'}</p>
            </div>
            <BotonGuia className="ml-auto border-escudo-amarillo/70 text-escudo-amarillo hover:bg-escudo-amarillo/15" />
          </div>
        </div>
        <div className={`franja-escudo h-1.5 ${fijo ? 'shrink-0' : ''}`} />
        <nav data-guia="menu-secciones" className={`flex-1 space-y-5 px-3 py-5 ${fijo ? 'min-h-0 overflow-y-auto' : ''}`}>
          {GRUPOS.map((g) => {
            const del = items.filter((i) => i.grupo === g.id)
            if (!del.length) return null
            if (crece && g.titulo) return <GrupoPlegable key={g.id} id={g.id} titulo={g.titulo} items={del} ruta={ruta} accesible={accesible} abierto={abiertos.includes(g.id)} alternar={() => setAbiertos((a) => (a.includes(g.id) ? a.filter((x) => x !== g.id) : [...a, g.id]))} />
            return (
              <div key={g.id}>
                {g.titulo && <p className={`mb-1 px-3 text-[0.7rem] font-semibold uppercase tracking-[0.16em] ${accesible ? 'text-white/80' : 'text-white/50'}`}>{g.titulo}</p>}
                {del.map((i) => (
                  <a
                    key={i.ruta}
                    href={`#${i.ruta}`}
                    aria-current={ruta === i.ruta ? 'page' : undefined}
                    className="group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-white/85 hover:bg-white/10 hover:text-white aria-[current=page]:bg-escudo-amarillo aria-[current=page]:font-semibold aria-[current=page]:text-escudo-noche"
                  >
                    <IconoItem i={i} className="size-5 shrink-0" />
                    {i.label}
                  </a>
                ))}
              </div>
            )
          })}
        </nav>
        <div className={`space-y-3 p-3 ${fijo ? 'shrink-0' : ''}`}>
          <DescargarApk icono={lineas ? <Smartphone aria-hidden className="size-5" /> : undefined} />
          <Cuenta oscuro />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Celular: barra superior con el escudo y la cuenta */}
        <header className="pt-safe sticky top-0 z-[1000] bg-escudo-verde-oscuro text-white md:hidden">
          <div className={`rayos flex items-center gap-3 py-2 ${lineas ? "pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]" : "px-4 pl-safe pr-safe"}`}>
            <Escudo className="w-10" />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-escudo-amarillo">Secretaría de</p>
              <p className="truncate text-lg font-extrabold">Salud</p>
            </div>
            <Campana className="text-escudo-amarillo" />
            <BotonGuia className="border-escudo-amarillo/70 text-escudo-amarillo" />
            <MenuCelular items={items} ruta={ruta} sinSecciones={crece} />
          </div>
          <div className="franja-escudo h-1" />
        </header>

        {/* Escritorio: arriba a la derecha, la campana (si no está aprobada, esta barra no ocupa nada) */}
        <div className="sticky top-0 z-[1000] hidden justify-end px-8 pt-5 md:flex md:empty:hidden">
          <Campana className="text-escudo-verde-oscuro" />
        </div>

        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-28 outline-none sm:px-8 sm:py-8 md:pb-10">
          <AvisoSinSenal className="mb-5" />
          <ActualizarApp className="mb-5" />
          <AvisoAlmacenamiento className="mb-5" />
          <AvisoNovedades />
          {children}
        </main>
      </div>

      {/* Celular: abajo solo las tareas del día */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-[1000] border-t border-black/5 bg-white/95 backdrop-blur md:hidden">
        <ul className="grid px-2 pt-1.5" style={{ gridTemplateColumns: `repeat(${abajo.length + (resto.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {abajo.map((i) => (
            <li key={i.ruta}>
              <a href={`#${i.ruta}`} aria-current={ruta === i.ruta ? 'page' : undefined} className="group flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-slate-600 aria-[current=page]:font-semibold aria-[current=page]:text-escudo-verde-oscuro">
                <span aria-hidden className="grid h-8 w-14 place-items-center rounded-full group-aria-[current=page]:bg-escudo-amarillo">
                  <IconoItem i={i} className="size-5" grosor={2.2} />
                </span>
                {i.label}
              </a>
            </li>
          ))}
          {resto.length > 0 && (
            <li>
              <button
                ref={botonMas}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={mas}
                aria-current={resto.some((i) => i.ruta === ruta || ruta.startsWith(i.ruta + '/')) ? 'page' : undefined}
                onClick={() => setMas(true)}
                className="group flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs text-slate-600 aria-[current=page]:font-semibold aria-[current=page]:text-escudo-verde-oscuro"
              >
                <span aria-hidden className="grid h-8 w-14 place-items-center rounded-full group-aria-[current=page]:bg-escudo-amarillo">
                  <Ellipsis className="size-5" strokeWidth={2.2} />
                </span>
                Más
              </button>
            </li>
          )}
        </ul>
      </nav>
      {mas && (
        <HojaMas
          items={resto}
          ruta={ruta}
          alCerrar={cierraMas}
        />
      )}
    </div>
  )
}
