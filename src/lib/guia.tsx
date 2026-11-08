import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { NOVEDADES, esBase, novedadAprobada, type Content, type Novedad, type Paso } from '../../shared/control.js'
import { rutaPermitida } from './acceso-rutas.ts'
import { useControl } from './control.tsx'
import { navegar } from './ruta.ts'
import { puede, useSesion, type Usuario } from './sesion.tsx'

// Guía de pasos («Acompáñame a verlo»): sale de las novedades aprobadas en el Centro de control. Cada novedad trae sus pasos
// (shared/control.js). Al aprobar una, a quien tiene su permiso le aparece «Hay algo nuevo» una vez; la guía completa queda en Ajustes.

const permitida = (n: Novedad, u: Usuario | null) => {
  const perms = Array.isArray(n.perm) ? n.perm : n.perm ? [n.perm] : []
  return !perms.length || perms.some((p) => puede(u, p))
}
/**
 * «La guía solo muestra lo que cada quien tiene» (guia-segun-acceso): los pasos van solo a pantallas a las que la persona entra,
 * y la novedad sale en «Hay algo nuevo» solo si le queda algún paso (si no tiene acceso a nada de lo nuevo, no se le muestra).
 */
const pasosDe = (n: Novedad, c: Content | null, u: Usuario | null, filtrar: boolean) => (n.pasos ?? []).filter((p) => !filtrar || rutaPermitida(c, u, p.ruta))


const CLAVE = (u: Usuario) => `guia-vistas-${u.id}`
const leerVistas = (u: Usuario): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE(u)) ?? '[]')
  } catch {
    return []
  }
}

interface Guia {
  /** Novedades que esta persona puede usar (para «Ver la guía» en Ajustes). */
  disponibles: Novedad[]
  /** Aprobadas que esta persona aún no ha visto: el aviso «Hay algo nuevo». */
  nuevas: Novedad[]
  iniciar: (novedades: Novedad[]) => void
  descartar: () => void
}
const Ctx = createContext<Guia>({ disponibles: [], nuevas: [], iniciar: () => {}, descartar: () => {} })

export function GuiaProvider({ children }: { children: ReactNode }) {
  const { content } = useControl()
  const { usuario } = useSesion()
  // las vistas de esta persona: lo guardado en el navegador + lo marcado en esta sesión (por si no hay almacenamiento)
  const [extra, setExtra] = useState<string[]>([])
  const [pasos, setPasos] = useState<Paso[]>([])
  const [i, setI] = useState(0)

  const segunAcceso = novedadAprobada(content, 'guia-segun-acceso')
  const disponibles = useMemo(
    () => NOVEDADES.filter((n) => !n.interna && novedadAprobada(content, n.id) && permitida(n, usuario) && (!segunAcceso || pasosDe(n, content, usuario, true).length > 0)),
    [content, usuario, segunAcceso],
  )
  // las que trae un proyecto nuevo de base no son «algo nuevo»
  const vistas = useMemo(() => (usuario ? [...leerVistas(usuario), ...extra] : []), [usuario, extra])
  const nuevas = useMemo(() => (usuario ? disponibles.filter((n) => !esBase(content, n.id) && !vistas.includes(n.id)) : []), [disponibles, content, usuario, vistas])

  const marcarVistas = useCallback(
    (ids: string[]) => {
      if (!usuario) return
      const todas = [...new Set([...leerVistas(usuario), ...ids])]
      try {
        localStorage.setItem(CLAVE(usuario), JSON.stringify(todas))
      } catch {
        /* sin almacenamiento */
      }
      setExtra((x) => [...new Set([...x, ...ids])])
    },
    [usuario],
  )

  const iniciar = (novedades: Novedad[]) => {
    marcarVistas(novedades.map((n) => n.id))
    setPasos(novedades.flatMap((n) => pasosDe(n, content, usuario, segunAcceso)))
    setI(0)
    setAtras(false)
  }
  const descartar = () => marcarVistas(nuevas.map((n) => n.id))
  const cerrar = () => setPasos([])

  const paso = pasos[i]
  const [atras, setAtras] = useState(false)
  useEffect(() => {
    if (!paso) return
    navegar(paso.ruta)
    let el: Element | null = null
    let intentos = 0
    let t = 0
    const buscar = () => {
      el = paso.objetivo ? document.querySelector(`[data-guia="${paso.objetivo}"]`) : null
      // «Pestañas»: si lo que señala el paso está en otra pestaña, se abre esa pestaña
      if (!el && paso.objetivo) document.querySelector<HTMLElement>(`[data-pestana-guias~="${paso.objetivo}"]`)?.click()
      if (el || !paso.objetivo) {
        el?.classList.add('guia-foco')
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      // la pantalla aún carga: se espera un poco; si no aparece, esta persona no tiene eso y el paso se salta
      if (++intentos < 8) t = window.setTimeout(buscar, 250)
      else if (segunAcceso) {
        const sig = atras ? i - 1 : i + 1
        if (sig >= 0 && sig < pasos.length) setI(sig)
        else setPasos([])
      }
    }
    t = window.setTimeout(buscar, 250)
    return () => {
      window.clearTimeout(t)
      el?.classList.remove('guia-foco')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso])

  return (
    <Ctx.Provider value={{ disponibles, nuevas, iniciar, descartar }}>
      {children}
      {paso && (
        <div role="dialog" aria-label="Guía" className="fixed inset-x-3 bottom-20 z-[1200] mx-auto max-w-md rounded-xl border border-sky-200 bg-white p-4 shadow-xl md:bottom-6">
          <p className="text-xs font-medium text-sky-700">
            Paso {i + 1} de {pasos.length}
          </p>
          <h3 className="mt-1 font-semibold">{paso.titulo}</h3>
          <p className="mt-1 text-sm text-slate-700">{paso.texto}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" onClick={cerrar} className="min-h-11 px-2 text-sm text-slate-600 underline">
              Cerrar
            </button>
            <div className="flex gap-2">
              {i > 0 && (
                <button type="button" onClick={() => { setAtras(true); setI(i - 1) }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm">
                  Anterior
                </button>
              )}
              <button type="button" onClick={() => { setAtras(false); if (i + 1 < pasos.length) setI(i + 1); else cerrar() }} className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-medium text-white">
                {i + 1 < pasos.length ? 'Siguiente' : 'Terminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useGuia = () => useContext(Ctx)

/** Botón «?» que abre la guía completa de lo que la persona tiene (igual que en las tiendas). No sale si no hay guía. */
export function BotonGuia({ className = '' }: { className?: string }) {
  const { disponibles, iniciar } = useGuia()
  const { content } = useControl()
  if (!disponibles.length || !novedadAprobada(content, 'diseno-ajustes')) return null
  return (
    <button
      type="button"
      onClick={() => iniciar(disponibles)}
      data-guia="boton-guia"
      aria-label="Ver la guía de uso"
      title="Ver la guía de uso"
      className={`grid size-10 shrink-0 place-items-center rounded-full border-2 text-base font-extrabold transition ${className}`}
    >
      ?
    </button>
  )
}

/** Aviso «Hay algo nuevo — Acompáñame a verlo» (una vez por persona y novedad). */
export function AvisoNovedades() {
  const { nuevas, iniciar, descartar } = useGuia()
  if (!nuevas.length) return null
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
      <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
        <p className="font-semibold text-sky-900">Hay algo nuevo</p>
        <p className="text-sm text-sky-900/80">{nuevas.map((n) => n.titulo).join(' · ')}</p>
      </div>
      <button type="button" onClick={() => iniciar(nuevas)} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">
        Acompáñame a verlo
      </button>
      <button type="button" onClick={descartar} className="min-h-11 px-2 text-sm text-sky-900 underline">
        Ahora no
      </button>
    </div>
  )
}
