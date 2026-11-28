import type { ReactNode } from 'react'
import { AvisoNovedades, BotonGuia } from '../lib/guia.tsx'
import { useSesion } from '../lib/sesion.tsx'
import Campana from './Campana.tsx'
import DescargarApk from './DescargarApk.tsx'
import { AvisoAlmacenamiento, SaltarAlContenido } from './Legales.tsx'
import ActualizarApp from './ActualizarApp.tsx'
import AvisoSinSenal from './AvisoSinSenal.tsx' // NOVEDAD:sin-senal-lectura

export interface ItemMenu {
  ruta: string
  label: string
  icon: string
}

/** Menú lateral (tablet y escritorio) y barra inferior (celular). Qué sale lo decide App según el Centro de control y los permisos. */
export default function Layout({ items, ruta, children }: { items: ItemMenu[]; ruta: string; children: ReactNode }) {
  const { usuario } = useSesion()
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:flex">
      <SaltarAlContenido />
      {/* Barra lateral: tablet y escritorio */}
      <aside className="hidden md:flex md:w-56 lg:w-64 shrink-0 flex-col gap-1 border-r border-slate-200 bg-white p-4 pl-safe">
        <h2 className="mb-4 text-lg font-bold text-sky-700">Actas Salud</h2>
        {items.map((i) => (
          <a
            key={i.ruta}
            href={`#${i.ruta}`}
            aria-current={ruta === i.ruta ? 'page' : undefined}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-sky-50 aria-[current=page]:bg-sky-100 aria-[current=page]:font-semibold aria-[current=page]:text-sky-900"
          >
            <span aria-hidden>{i.icon}</span>
            {i.label}
          </a>
        ))}
        <DescargarApk className="mt-auto" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-[1000] border-b border-slate-200 bg-sky-700 text-white">
          <div className="flex items-center gap-3 px-4 py-3 pl-safe pr-safe sm:px-6">
            <h1 className="min-w-0 flex-1 truncate text-lg font-semibold sm:text-xl">Secretaría de Salud</h1>
            {usuario && <span className="truncate text-sm opacity-90">{usuario.nombre}</span>}
            <Campana className="text-white" />
            <BotonGuia className="border-white/60 text-white hover:bg-white/10" />
          </div>
        </header>

        {/* En el celular (web) el botón va arriba, porque no hay barra lateral */}
        <DescargarApk className="mx-4 mt-4 md:hidden" />

        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 pb-24 outline-none sm:px-6 sm:py-6 md:pb-6">
          <AvisoSinSenal className="mb-4" />
          <ActualizarApp className="mb-4" />
          <AvisoAlmacenamiento className="mb-4" />
          <AvisoNovedades />
          {children}
        </main>
      </div>

      {/* Barra inferior: solo móvil */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-[1000] border-t border-slate-200 bg-white md:hidden">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((i) => (
            <li key={i.ruta}>
              <a
                href={`#${i.ruta}`}
                aria-current={ruta === i.ruta ? 'page' : undefined}
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-slate-600 active:bg-sky-50 aria-[current=page]:font-semibold aria-[current=page]:text-sky-800"
              >
                <span aria-hidden className="text-xl">{i.icon}</span>
                {i.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
