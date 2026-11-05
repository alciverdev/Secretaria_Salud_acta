import type { ReactNode } from 'react'

import { moduloEncendido } from '../../shared/control.js'
import { useControl } from '../lib/control.tsx'
import DescargarApk from './DescargarApk.tsx'

// `modulo` es la clave del módulo en el Centro de control (shared/control.js): si el desarrollador lo apaga, no sale en el menú.
const todos = [
  { modulo: 'inicio', label: 'Inicio', icon: '🏠' },
  { modulo: 'actas', label: 'Actas', icon: '📄' },
  { modulo: 'nueva', label: 'Nueva', icon: '➕' },
  { modulo: 'ajustes', label: 'Ajustes', icon: '⚙️' },
]

export default function Layout({ children }: { children: ReactNode }) {
  const { content } = useControl()
  const items = todos.filter((i) => moduloEncendido(content, i.modulo))
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:flex">
      {/* Barra lateral: tablet y escritorio */}
      <aside className="hidden md:flex md:w-56 lg:w-64 shrink-0 flex-col gap-1 border-r border-slate-200 bg-white p-4 pl-safe">
        <h2 className="mb-4 text-lg font-bold text-sky-700">Actas Salud</h2>
        {items.map((i) => (
          <a
            key={i.label}
            href="#"
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-sky-50"
          >
            <span aria-hidden>{i.icon}</span>
            {i.label}
          </a>
        ))}
        <DescargarApk className="mt-auto" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="pt-safe sticky top-0 z-10 border-b border-slate-200 bg-sky-700 text-white">
          <div className="px-4 py-3 pl-safe pr-safe sm:px-6">
            <h1 className="truncate text-lg font-semibold sm:text-xl">
              Secretaría de Salud
            </h1>
          </div>
        </header>

        {/* En el celular (web) el botón va arriba, porque no hay barra lateral */}
        <DescargarApk className="mx-4 mt-4 md:hidden" />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 pb-24 sm:px-6 sm:py-6 md:pb-6">
          {children}
        </main>
      </div>

      {/* Barra inferior: solo móvil */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white md:hidden">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((i) => (
            <li key={i.label}>
              <a
                href="#"
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-slate-600 active:bg-sky-50"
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
