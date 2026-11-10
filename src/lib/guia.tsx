import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NOVEDADES, esBase, novedadAprobada, type Content, type Novedad } from '../../shared/control.js'
import { GUIA, ejemploDePaso, guiaCompleta, novedadesParaAviso, pasosDeAviso, pasosDeModulo, primeroVisible, type CtxGuia, type EjemploGuia as EjemploGuiaTipo, type ModuloGuia, type PasoVisto } from '../../shared/guia.js'
import { planificar } from '../../shared/guia-posicion.js'
import { rutaPermitida } from './acceso-rutas.ts'
import { useControl } from './control.tsx'
import { navegar, useRuta } from './ruta.ts'
import { puede, useSesion, type Usuario } from './sesion.tsx'

// Guía de pasos («Acompáñame a verlo»): sale de las novedades aprobadas en el Centro de control. Cada novedad trae sus pasos
// (shared/control.js). Al aprobar una, a quien tiene su permiso le aparece «Hay algo nuevo» una vez; la guía completa queda en Ajustes.
// Con la novedad «guia-por-modulo» aprobada todo cambia: la guía explica cada módulo (shared/guia.js), sin repetir, y «Novedades» es un aviso corto
// solo para quien ya había entrado antes; sin ella, todo sigue como se describe arriba.

// un paso puede traer varios data-guia como alternativas (la guía por módulo): se señala el primero que exista
const objetivos = (p: { objetivo?: string | string[] }) => (Array.isArray(p.objetivo) ? p.objetivo : p.objetivo ? [p.objetivo] : [])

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

const CLAVE_INVITADA = (u: Usuario) => `guia-invitada-${u.id}`

interface Guia {
  /** Novedades que esta persona puede usar (para «Ver la guía» en Ajustes). */
  disponibles: Novedad[]
  /** Aprobadas que esta persona aún no ha visto: el aviso «Hay algo nuevo». */
  nuevas: Novedad[]
  iniciar: (novedades: Novedad[]) => void
  descartar: () => void
  /** «Guía por módulo» aprobada: la guía explica cada módulo y el aviso es «Novedades». */
  porModulo: boolean
  /** Los módulos con guía para esta persona (los que ve en el menú). */
  modulos: ModuloGuia[]
  /** Abre la guía; con un módulo, solo la de ese módulo; sin él, completa y empezando por el módulo de la pantalla actual. */
  iniciarGuia: (modulo?: string) => void
  /** Novedades del aviso corto (solo para quien ya había entrado antes). */
  avisadas: Novedad[]
  verAviso: () => void
  descartarAviso: () => void
  /** Persona nueva: se le invita una sola vez a ver la guía. */
  invitar: boolean
  responderInvitacion: (ver: boolean) => void
}
const Ctx = createContext<Guia>({
  disponibles: [], nuevas: [], iniciar: () => {}, descartar: () => {},
  porModulo: false, modulos: [], iniciarGuia: () => {}, avisadas: [], verAviso: () => {}, descartarAviso: () => {}, invitar: false, responderInvitacion: () => {},
})

export function GuiaProvider({ children }: { children: ReactNode }) {
  const { content } = useControl()
  const { usuario } = useSesion()
  // las vistas de esta persona: lo guardado en el navegador + lo marcado en esta sesión (por si no hay almacenamiento)
  const [extra, setExtra] = useState<string[]>([])
  const [pasos, setPasos] = useState<PasoVisto[]>([])
  const [i, setI] = useState(0)
  const ruta = useRuta()

  const porModulo = novedadAprobada(content, 'guia-por-modulo')
  // con la guía por módulo, un paso cuya pantalla o cuyo objetivo la persona no tiene siempre se salta
  const segunAcceso = novedadAprobada(content, 'guia-segun-acceso') || porModulo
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

  // ---- guía por módulo ----
  const ctx: CtxGuia = useMemo(
    () => ({ aprobada: (id) => novedadAprobada(content, id), permitido: (p) => puede(usuario, p), ruta: (r) => rutaPermitida(content, usuario, r) }),
    [content, usuario],
  )
  const modulos = useMemo(() => (porModulo ? GUIA.filter((m) => pasosDeModulo(m, ctx).length > 0) : []), [porModulo, ctx])
  const [invitadaYa, setInvitadaYa] = useState(false)
  const yaInvitada = useMemo(() => {
    if (!usuario) return true
    try {
      return invitadaYa || localStorage.getItem(CLAVE_INVITADA(usuario)) === '1'
    } catch {
      return invitadaYa
    }
  }, [usuario, invitadaYa])
  // persona nueva = su sesión anterior es null (el servidor lo dice al entrar); sin dato (undefined) no se le invita
  const invitar = porModulo && Boolean(usuario) && usuario?.anterior === null && modulos.length > 0 && !yaInvitada
  const iniciarGuia = (modulo?: string) => {
    const todos = guiaCompleta(ctx, modulo)
    if (!todos.length) return
    // sin un módulo elegido, empieza por el módulo de la pantalla en que está (si tiene guía)
    const base = '/' + (ruta.split('/')[1] ?? '')
    const actual = modulo ? undefined : modulos.find((m) => m.ruta === base)
    const desde = actual ? pasosDeModulo(actual, ctx)[0] : undefined
    setPasos(todos)
    setI(desde ? Math.max(0, todos.findIndex((p) => p.titulo === desde.titulo && p.ruta === desde.ruta)) : 0)
    setAtras(false)
  }
  const responderInvitacion = (ver: boolean) => {
    if (usuario) {
      try {
        localStorage.setItem(CLAVE_INVITADA(usuario), '1')
      } catch {
        /* sin almacenamiento */
      }
    }
    setInvitadaYa(true)
    if (ver) {
      setPasos(guiaCompleta(ctx))
      setI(0)
      setAtras(false)
    }
  }
  // «Novedades»: solo lo aprobado DESPUÉS de la sesión anterior, para quien ya había entrado antes
  const avisadas = useMemo(
    () =>
      porModulo && usuario
        ? novedadesParaAviso({
            novedades: NOVEDADES,
            content,
            anterior: usuario.anterior,
            descartadas: vistas,
            aprobada: ctx.aprobada,
            permitida: (n) => permitida(n, usuario),
            rutaOk: ctx.ruta,
          })
        : [],
    [porModulo, usuario, content, vistas, ctx],
  )
  const verAviso = () => {
    marcarVistas(avisadas.map((n) => n.id))
    setPasos(pasosDeAviso(avisadas, ctx.ruta))
    setI(0)
    setAtras(false)
  }
  const descartarAviso = () => marcarVistas(avisadas.map((n) => n.id))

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
  // «guia-con-ejemplos»: si lo que explica el paso no existe, se queda en la pantalla y muestra su ejemplo (sin resaltar nada)
  const conEjemplos = novedadAprobada(content, 'guia-con-ejemplos')
  const [sinEl, setSinEl] = useState(false)
  // «guia-pasos-completos»: se señala el elemento que sí se ve (no el del menú oculto en el celular) y los pasos sin pantalla propia traen su ejemplo
  const completos = novedadAprobada(content, 'guia-pasos-completos')
  const ejemploPaso = ejemploDePaso(paso, completos)
  // «guia-no-tapa»: el cuadro va arriba o abajo según dónde está lo señalado, y si aun así se solapan, la pantalla se desplaza
  const noTapa = novedadAprobada(content, 'guia-no-tapa')
  const [zona, setZona] = useState<{ lado: 'arriba' | 'abajo'; arriba: number; abajo: number } | null>(null)
  const elGuia = useRef<Element | null>(null)
  const cuadro = useRef<HTMLDivElement | null>(null)
  const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    setSinEl(false)
    setZona(null)
    if (!paso) return
    navegar(paso.ruta)
    let el: Element | null = null
    let intentos = 0
    let t = 0
    const buscar = () => {
      const objs = objetivos(!paso.objetivo && conEjemplos && paso.objetivoConEjemplos ? { objetivo: paso.objetivoConEjemplos } : paso)
      for (const o of objs) {
        el = completos
          ? primeroVisible(document.querySelectorAll(`[data-guia="${o}"]`), (x) => x.getClientRects().length > 0 && x.getBoundingClientRect().height > 0)
          : document.querySelector(`[data-guia="${o}"]`)
        if (el) break
      }
      // «Pestañas»: si lo que señala el paso está en otra pestaña, se abre esa pestaña
      if (!el) {
        for (const o of objs) {
          const pestana = document.querySelector<HTMLElement>(`[data-pestana-guias~="${o}"]`)
          if (pestana) {
            pestana.click()
            break
          }
        }
      }
      if (el || !objs.length) {
        // «guia-con-ejemplos»: el elemento existe pero sin datos (data-vacio): se muestra el ejemplo y se resalta el real
        if (el && conEjemplos && paso.ejemplo && (el.hasAttribute('data-vacio') || el.querySelector('[data-vacio]') || el.closest('[data-vacio]'))) setSinEl(true)
        el?.classList.add('guia-foco')
        elGuia.current = el
        el?.scrollIntoView({ behavior: noTapa && sinMovimiento() ? 'auto' : 'smooth', block: 'center' })
        return
      }
      // la pantalla aún carga: se espera un poco; si no aparece, esta persona no tiene eso y el paso se salta
      if (++intentos < 8) t = window.setTimeout(buscar, 250)
      else if (conEjemplos && paso.ejemplo) setSinEl(true)
      else if (segunAcceso) {
        // el paso saltado se quita de la lista: el contador («Paso i de N») cuenta solo lo que sí se ve
        const resto = pasos.filter((_, k) => k !== i)
        const sig = atras ? i - 1 : i
        if (sig >= 0 && sig < resto.length) {
          setPasos(resto)
          setI(sig)
        } else setPasos([])
      }
    }
    t = window.setTimeout(buscar, 250)
    return () => {
      window.clearTimeout(t)
      el?.classList.remove('guia-foco')
      elGuia.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso])

  useEffect(() => {
    if (!noTapa || !paso) return
    // espacio al final de la página mientras la guía está abierta: así lo que está al fondo se puede subir por encima del cuadro
    const cuerpo = document.body
    const antes = cuerpo.style.paddingBottom
    cuerpo.style.paddingBottom = `calc(${getComputedStyle(cuerpo).paddingBottom} + 45vh)`
    let ultima = Number.NaN
    let hecho = ''
    // se mide cuando lo señalado deja de moverse (terminó el desplazamiento suave) y se vuelve a decidir si algo cambia (giro, tamaño, contenido)
    const t = window.setInterval(() => {
      const el = elGuia.current
      const caja = cuadro.current
      if (!el || !caja) return
      const r = el.getBoundingClientRect()
      const quieto = Math.abs(r.top - ultima) < 0.5
      ultima = r.top
      if (!quieto) return
      const pantalla = window.innerHeight
      const alto = caja.offsetHeight
      // zona libre: sin el encabezado fijo de arriba ni la barra de abajo (celular)
      const encabezado = document.querySelector('header')?.getBoundingClientRect()
      const barra = document.querySelector('nav.fixed')?.getBoundingClientRect()
      const zonaArriba = encabezado && encabezado.height > 0 ? Math.max(0, encabezado.bottom) : 0
      const zonaAbajo = barra && barra.height > 0 ? Math.min(pantalla, barra.top) : pantalla
      const raiz = document.documentElement
      const maximo = Math.max(0, raiz.scrollHeight - pantalla)
      const plan = planificar({ elArriba: r.top, elAbajo: r.bottom, alto, zonaArriba, zonaAbajo, dyMin: -window.scrollY, dyMax: maximo - window.scrollY })
      const clave = `${plan.lado}|${Math.round(r.top)}|${pantalla}|${window.innerWidth}|${alto}|${zonaArriba}|${zonaAbajo}`
      if (clave === hecho) return
      hecho = clave
      setZona({ lado: plan.lado, arriba: zonaArriba, abajo: zonaAbajo })
      if (Math.abs(plan.dy) > 1) window.scrollBy({ top: plan.dy, behavior: sinMovimiento() ? 'auto' : 'smooth' })
    }, 120)
    return () => {
      window.clearInterval(t)
      cuerpo.style.paddingBottom = antes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noTapa, paso, sinEl])

  return (
    <Ctx.Provider value={{ disponibles, nuevas, iniciar, descartar, porModulo, modulos, iniciarGuia, avisadas, verAviso, descartarAviso, invitar, responderInvitacion }}>
      {children}
      {paso && (() => {
        const cuerpo = (
          <>
            <p className="text-xs font-medium text-sky-700">
              Paso {i + 1} de {pasos.length}
            </p>
            <h3 className="mt-1 font-semibold">{paso.titulo}</h3>
            <p className="mt-1 text-sm text-slate-700">{paso.texto}</p>
            {conEjemplos && paso.ejemplo && sinEl && <EjemploGuia ejemplo={paso.ejemplo} />}
            {ejemploPaso && <EjemploGuia ejemplo={ejemploPaso} titulo="Ejemplo ilustrativo" />}
          </>
        )
        const botones = (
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
        )
        // «guia-no-tapa»: arriba o abajo según lo señalado; el texto largo se desplaza dentro y los botones quedan siempre a la vista
        if (noTapa)
          return (
            <div ref={cuadro} role="dialog" aria-label="Guía" className={`fixed inset-x-3 z-[1200] mx-auto flex max-h-[45vh] max-w-md flex-col rounded-xl border border-sky-200 bg-white p-4 shadow-xl ${zona ? '' : 'bottom-20 md:bottom-6'}`} style={zona ? (zona.lado === 'arriba' ? { top: zona.arriba + 12 } : { bottom: window.innerHeight - zona.abajo + 12 }) : undefined}>
              <div className="min-h-0 overflow-y-auto">{cuerpo}</div>
              <div className="shrink-0">{botones}</div>
            </div>
          )
        return (
          <div role="dialog" aria-label="Guía" className={`fixed inset-x-3 bottom-20 z-[1200] mx-auto max-w-md rounded-xl border border-sky-200 bg-white p-4 shadow-xl md:bottom-6 ${conEjemplos ? 'max-h-[80vh] overflow-y-auto' : ''}`}>
            {cuerpo}
            {botones}
          </div>
        )
      })()}
    </Ctx.Provider>
  )
}

/** Mini-maqueta ilustrativa: datos inventados, en el estilo de las listas de la app. */
function EjemploGuia({ ejemplo, titulo = 'Ejemplo: así se verá cuando tengas datos' }: { ejemplo: EjemploGuiaTipo; titulo?: string }) {
  return (
    <div role="group" aria-label="Ejemplo ilustrativo, no son datos reales" className="mt-2 rounded-lg border border-dashed border-slate-300 p-2">
      <p className="text-xs font-medium text-slate-600">{titulo}</p>
      {ejemplo.etiqueta && <p className="mt-0.5 text-xs text-slate-500">{ejemplo.etiqueta}</p>}
      <ul className="mt-1 divide-y divide-slate-100 rounded-md bg-white ring-1 ring-black/5">
        {ejemplo.filas.map((f, k) => (
          <li key={`${k}-${f.principal}`} className="flex flex-wrap items-center justify-between gap-x-2 px-2 py-1.5 text-xs">
            <span className="min-w-0 break-words font-medium text-slate-800">{f.principal}</span>
            {f.marca && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{f.marca}</span>}
            {f.secundario && <span className="basis-full break-words text-slate-500">{f.secundario}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useGuia = () => useContext(Ctx)

/** Botón «?» que abre la guía completa de lo que la persona tiene (igual que en las tiendas). No sale si no hay guía. */
export function BotonGuia({ className = '' }: { className?: string }) {
  const { disponibles, iniciar, porModulo, modulos, iniciarGuia } = useGuia()
  const { content } = useControl()
  if (!(porModulo ? modulos.length : disponibles.length) || !novedadAprobada(content, 'diseno-ajustes')) return null
  return (
    <button
      type="button"
      onClick={() => (porModulo ? iniciarGuia() : iniciar(disponibles))}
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
  const { nuevas, iniciar, descartar, porModulo, avisadas, verAviso, descartarAviso, invitar, responderInvitacion } = useGuia()
  if (porModulo) {
    if (invitar) {
      return (
        <div role="region" aria-label="Guía" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
          <p className="min-w-0 basis-full font-semibold text-sky-900 sm:basis-auto sm:flex-1">¿Te muestro cómo funciona?</p>
          <button type="button" onClick={() => responderInvitacion(true)} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">
            Ver guía
          </button>
          <button type="button" onClick={() => responderInvitacion(false)} className="min-h-11 px-2 text-sm text-sky-900 underline">
            Ahora no
          </button>
        </div>
      )
    }
    if (!avisadas.length) return null
    const MAX = 6
    return (
      <div role="region" aria-label="Novedades" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
        <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <p className="font-semibold text-sky-900">Novedades</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-sky-900/80">
            {avisadas.slice(0, MAX).map((n) => (
              <li key={n.id}>{n.corto}</li>
            ))}
            {avisadas.length > MAX && <li>y {avisadas.length - MAX} más</li>}
          </ul>
        </div>
        <button type="button" onClick={verAviso} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">
          Ver
        </button>
        <button type="button" onClick={descartarAviso} className="min-h-11 px-2 text-sm text-sky-900 underline">
          Ahora no
        </button>
      </div>
    )
  }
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
