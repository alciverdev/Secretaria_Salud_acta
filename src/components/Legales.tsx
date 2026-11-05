import { useState } from 'react'
import { legalesAprobadas } from '../lib/legal.ts'
import { useControl } from '../lib/control.tsx'
import { useNovedad } from '../lib/novedad.ts'
import { saltarAlContenido } from '../lib/teclado.ts'

/** Enlaces a las páginas legales aprobadas (en la entrada y en Ajustes). Sin ninguna aprobada, no sale nada. */
export function EnlacesLegales({ className = '', claro = false }: { className?: string; claro?: boolean }) {
  const paginas = legalesAprobadas(useControl().content)
  if (!paginas.length) return null
  return (
    <nav aria-label="Páginas legales" className={`flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs ${className}`}>
      {paginas.map((p) => (
        <a key={p.ruta} href={`#${p.ruta}`} className={`min-h-11 content-center underline underline-offset-2 ${claro ? 'text-white/85 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}>
          {p.corto}
        </a>
      ))}
    </nav>
  )
}

const VISTO = 'aviso-almacenamiento'
const yaVisto = () => {
  try {
    return localStorage.getItem(VISTO) === '1'
  } catch {
    return true
  }
}

/**
 * «Cookies y aviso de almacenamiento»: cuenta una sola vez que la app no usa cookies ni analítica y solo guarda lo necesario.
 * No pide aceptar o rechazar porque no hay nada opcional (si se agrega algo opcional, debe pedir permiso con dos botones iguales).
 */
export function AvisoAlmacenamiento({ className = '' }: { className?: string }) {
  const activa = useNovedad('legal-cookies')
  const [visto, setVisto] = useState(yaVisto)
  if (!activa || visto) return null
  const listo = () => {
    try {
      localStorage.setItem(VISTO, '1')
    } catch {
      /* sin almacenamiento: vuelve a salir la próxima vez */
    }
    setVisto(true)
  }
  return (
    <div role="region" aria-label="Aviso sobre cookies" className={`rounded-2xl bg-white p-4 text-sm text-slate-800 shadow-sm ring-1 ring-black/10 ${className}`}>
      <p>Esta app no usa cookies de publicidad ni de analítica: solo guarda en tu dispositivo lo necesario para tu sesión y su configuración.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={listo} className="min-h-11 rounded-xl bg-escudo-verde-oscuro px-5 font-semibold text-white">Entendido</button>
        <a href="#/cookies" className="grid min-h-11 place-items-center rounded-xl border border-slate-300 px-4 font-medium">Ver qué guarda</a>
      </div>
    </div>
  )
}

/** «App accesible»: el primer elemento al usar Tab. */
export function SaltarAlContenido() {
  if (!useNovedad('app-accesible')) return null
  return (
    <button
      type="button"
      onClick={saltarAlContenido}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[2000] focus:rounded-xl focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-slate-900 focus:shadow-xl"
    >
      Saltar al contenido
    </button>
  )
}
