import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NOVEDADES, esBase, novedadAprobada, type Content, type Novedad } from '../../shared/control.js'
import { GUIA, ejemploDePaso, guiaCompleta, novedadesParaAviso, pasosDeAviso, pasosDeModulo, primeroVisible, type CtxGuia, type EjemploGuia as EjemploGuiaTipo, type ModuloGuia, type PasoVisto } from '../../shared/guia.js'
import { planificar, planificarBaja, MARGEN_GUIA } from '../../shared/guia-posicion.js'
import { rutaPermitida } from './acceso-rutas.ts'
import { useControl } from './control.tsx'
import { navegar, useRuta } from './ruta.ts'
import { api } from './api.ts'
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
  // NOVEDAD:guia-lleva-al-acta — «Llena y firma» y «PDF y envío» llevan al acta real más reciente (borrador / finalizada); si no hay ninguna, muestran su ejemplo
  const llevaAlActa = completos && novedadAprobada(content, 'guia-lleva-al-acta')
  // NOVEDAD:guia-recorre-carpetas — cada paso señala algo propio y los de Evidencias entran de verdad a cada carpeta (solo lectura: se toca lo que la persona ya ve)
  const recorre = novedadAprobada(content, 'guia-recorre-carpetas')
  const cubreTodo = novedadAprobada(content, 'guia-cubre-todo')
  // NOVEDAD:guia-senala-lo-exacto — cada paso señala exactamente lo que nombra (no su contenedor), prepara lo necesario para verlo y, si no existe, muestra su ejemplo rotulado
  const exacto = novedadAprobada(content, 'guia-senala-lo-exacto')
  const ejemplo = exacto && paso?.ejemploExacto ? paso.ejemploExacto : paso?.ejemplo
  const [actaReal, setActaReal] = useState<boolean | null>(null)
  const esperaActa = llevaAlActa && Boolean(paso?.llevaA)
  const ejemploPaso = esperaActa && actaReal !== false ? null : ejemploDePaso(paso, completos)
  // «guia-no-tapa»: el cuadro va arriba o abajo según dónde está lo señalado, y si aun así se solapan, la pantalla se desplaza
  const noTapa = novedadAprobada(content, 'guia-no-tapa')
  // NOVEDAD:guia-pantalla-baja — pantallas bajas o anchas: el cuadro puede ir a un costado, se empieza viendo el comienzo de lo señalado y el espacio extra al final es solo el necesario
  const baja = noTapa && novedadAprobada(content, 'guia-pantalla-baja')
  const [zona, setZona] = useState<{ lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha'; arriba: number; abajo: number } | null>(null)
  const elGuia = useRef<Element | null>(null)
  const cuadro = useRef<HTMLDivElement | null>(null)
  const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    setSinEl(false)
    setZona(null)
    setActaReal(null)
    if (!paso) return
    navegar(paso.ruta)
    let objReal: string | string[] | undefined
    let reseteado = false
    let abandonar = false
    // deja la pantalla lista para ver el elemento exacto (solo toca lo que la persona ya puede abrir); true cuando ya está o no hay nada que preparar
    const preparar = (k: string): boolean => {
      const q = (x: string) => document.querySelector<HTMLElement>(x)
      if (k === 'permisos') {
        if (q('[data-guia="permisos-casillas"]')) return true
        const subs = Array.from(document.querySelectorAll<HTMLElement>('[data-perm-sub]'))
        const con = subs.find((b) => Number(b.getAttribute('data-perm-sub')) > 0 && b.getAttribute('aria-current') !== 'true') ?? subs.find((b) => Number(b.getAttribute('data-perm-sub')) > 0)
        if (!con) return true
        if (con.getAttribute('aria-current') !== 'true') con.click()
        return false
      }
      if (k === 'admins') {
        if (q('[data-guia="admin-permisos"]')) return true
        const b = q('[data-guia="permisos-admins-boton"]')
        if (!b) return true
        b.click()
        return false
      }
      return true
    }
    let intentosR = 0
    // lleva Evidencias al nivel pedido (Todas → primera carpeta con fotos, y así hasta ese nivel); true cuando ya está ahí o no hay datos
    const recorrer = (n: string): boolean => {
      const q = (x: string) => document.querySelector<HTMLElement>(x)
      if (q('[data-guia="evidencias-filtro"][data-vacio]')) return true
      const sec = q('[data-evid-nivel]')
      const todas = q('[data-evid-todas]')
      if (!sec || !todas) return false
      if (!reseteado) {
        reseteado = true
        if (todas.getAttribute('aria-current') !== 'page') {
          todas.click()
          return false
        }
      }
      if (n === 'inicio') return true
      const actual = sec.getAttribute('data-evid-nivel')
      const entrar = () => (sec.querySelector<HTMLElement>('[data-evid-fotos]') ?? sec.querySelector<HTMLElement>('[data-evid-entrar]'))?.click()
      if (n === 'fotos') {
        if (actual !== 'actas') return entrar(), false
        if (q('[data-guia="evid-fotos"]')) return true
        const ver = q('[data-evid-ver-fotos]')
        if (!ver) return true
        ver.click()
        return false
      }
      if (actual === n || actual === 'actas') return true
      entrar()
      return false
    }
    let el: Element | null = null
    let intentos = 0
    let t = 0
    const buscar = () => {
      if (exacto && paso.preparar && !abandonar && !preparar(paso.preparar) && ++intentosR < 24) {
        t = window.setTimeout(buscar, 250)
        return
      }
      if (recorre && paso.nivelEvid && !recorrer(paso.nivelEvid) && ++intentosR < 24) {
        t = window.setTimeout(buscar, 250)
        return
      }
      const objs = objetivos(objReal ? { objetivo: objReal } : exacto && paso.objetivoExacto && !abandonar ? { objetivo: paso.objetivoExacto } : recorre && paso.objetivoRecorre ? { objetivo: paso.objetivoRecorre } : !paso.objetivo && conEjemplos && paso.objetivoConEjemplos ? { objetivo: paso.objetivoConEjemplos } : paso)
      for (const o of objs) {
        el = completos
          ? primeroVisible(document.querySelectorAll(`[data-guia="${o}"]`), (x) => x.getClientRects().length > 0 && x.getBoundingClientRect().height > 0)
          : document.querySelector(`[data-guia="${o}"]`)
        // NOVEDAD:guia-cubre-todo — un paso «solo visible» no señala el elemento oculto (p. ej. el del menú de escritorio en el celular): sin elemento visible, se salta
        if (el && cubreTodo && paso.soloVisible && !(el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0)) el = null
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
        if (el && conEjemplos && ejemplo && (el.hasAttribute('data-vacio') || el.querySelector('[data-vacio]') || el.closest('[data-vacio]'))) setSinEl(true)
        el?.classList.add('guia-foco')
        elGuia.current = el
        el?.scrollIntoView({ behavior: noTapa && sinMovimiento() ? 'auto' : 'smooth', block: baja ? 'nearest' : 'center' })
        return
      }
      // la pantalla aún carga: se espera un poco; si no aparece, esta persona no tiene eso y el paso se salta
      if (++intentos < 8) t = window.setTimeout(buscar, 250)
      else if (objReal) {
        // el acta no trae lo señalado (otra versión del formato): se queda en el paso con su ejemplo
        objReal = undefined
        setActaReal(false)
      } else if (exacto && paso.objetivoExacto && !abandonar && !(conEjemplos && ejemplo)) {
        // sin ejemplo propio: se vuelve al objetivo de siempre
        abandonar = true
        intentos = 0
        t = window.setTimeout(buscar, 0)
      } else if (conEjemplos && ejemplo) setSinEl(true)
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
    let vivo = true
    if (llevaAlActa && paso.llevaA && paso.objetivoActa) {
      // solo lectura de la lista de actas que la persona ya ve: la más reciente en el estado que pide el paso
      api<{ actas: { id: number; estado: string; actualizado: string }[] }>('/actas')
        .then((d) => {
          if (!vivo) return
          const a = d.actas.filter((x) => x.estado === paso.llevaA).sort((x, y) => String(y.actualizado).localeCompare(String(x.actualizado)))[0]
          if (!a) {
            setActaReal(false)
            return
          }
          objReal = paso.objetivoActa
          setActaReal(true)
          navegar(`/actas/${a.id}`)
          t = window.setTimeout(buscar, 250)
        })
        .catch(() => vivo && setActaReal(false))
    } else t = window.setTimeout(buscar, 250)
    return () => {
      vivo = false
      window.clearTimeout(t)
      el?.classList.remove('guia-foco')
      elGuia.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso])

  useEffect(() => {
    if (!noTapa || !paso) return
    // espacio al final de la página mientras la guía está abierta: así lo que está al fondo se puede subir por encima del cuadro
    // con «guia-pantalla-baja» el espacio se agrega al contenido principal (no al body), para que el menú lateral siga ocupando toda la altura
    const cuerpo = (baja && document.getElementById('contenido')) || document.body
    const antes = cuerpo.style.paddingBottom
    const base = getComputedStyle(cuerpo).paddingBottom
    let extraPuesto = 0
    if (!baja) cuerpo.style.paddingBottom = `calc(${base} + 45vh)`
    let ultima = Number.NaN
    let quietas = 0
    let hecho = ''
    // se mide cuando lo señalado deja de moverse (terminó el desplazamiento suave) y se vuelve a decidir si algo cambia (giro, tamaño, contenido)
    const t = window.setInterval(() => {
      const el = elGuia.current
      const caja = cuadro.current
      if (!el || !caja) return
      const r = el.getBoundingClientRect()
      const quieto = Math.abs(r.top - ultima) < 0.5
      ultima = r.top
      // con «guia-pantalla-baja» se espera a que el desplazamiento al paso haya terminado de verdad (varias lecturas seguidas sin moverse)
      quietas = quieto ? quietas + 1 : 0
      if (!quieto || (baja && quietas < 4)) return
      const pantalla = window.innerHeight
      const alto = caja.offsetHeight
      // zona libre: sin el encabezado fijo de arriba ni la barra de abajo (celular)
      const encabezado = document.querySelector('header')?.getBoundingClientRect()
      const barra = document.querySelector('nav.fixed')?.getBoundingClientRect()
      const zonaArriba = encabezado && encabezado.height > 0 ? Math.max(0, encabezado.bottom) : 0
      const zonaAbajo = barra && barra.height > 0 ? Math.min(pantalla, barra.top) : pantalla
      const raiz = document.documentElement
      const maximo = Math.max(0, raiz.scrollHeight - extraPuesto - pantalla)
      const plan = baja
        ? planificarBaja({ elArriba: r.top, elAbajo: r.bottom, elIzq: r.left, elDer: r.right, ancho: window.innerWidth, anchoReal: caja.offsetWidth, alto, zonaArriba, zonaAbajo, dyMin: -window.scrollY, dyMax: maximo - window.scrollY })
        : { ...planificar({ elArriba: r.top, elAbajo: r.bottom, alto, zonaArriba, zonaAbajo, dyMin: -window.scrollY, dyMax: maximo - window.scrollY }), extra: 0 }
      const clave = `${plan.lado}|${Math.round(r.top)}|${pantalla}|${window.innerWidth}|${baja ? caja.offsetWidth : ''}|${alto}|${zonaArriba}|${zonaAbajo}`
      if (clave === hecho) return
      hecho = clave
      setZona({ lado: plan.lado, arriba: zonaArriba, abajo: zonaAbajo })
      if (baja) {
        extraPuesto = Math.ceil(plan.extra)
        cuerpo.style.paddingBottom = extraPuesto ? `calc(${base} + ${extraPuesto}px)` : antes
      }
      if (Math.abs(plan.dy) > 1) window.scrollBy({ top: plan.dy, behavior: sinMovimiento() ? 'auto' : 'smooth' })
    }, 120)
    return () => {
      window.clearInterval(t)
      cuerpo.style.paddingBottom = antes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noTapa, baja, paso, sinEl])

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
            {conEjemplos && ejemplo && sinEl && <EjemploGuia ejemplo={ejemplo} />}
            {ejemploPaso && !esperaActa && <EjemploGuia ejemplo={ejemploPaso} titulo="Ejemplo ilustrativo" />}
            {ejemploPaso && esperaActa && <EjemploGuia ejemplo={ejemploPaso} titulo="Ejemplo ilustrativo (aún no tienes un acta así)" />}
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
            <div ref={cuadro} role="dialog" aria-label="Guía" className={`fixed z-[1200] flex flex-col rounded-xl border border-sky-200 bg-white p-4 shadow-xl ${baja && zona && (zona.lado === 'izquierda' || zona.lado === 'derecha') ? '' : 'inset-x-3 mx-auto max-w-md'} ${baja && zona?.lado === 'izquierda' ? 'left-3 w-[28rem] max-w-[calc(100vw-1.5rem)]' : ''} ${baja && zona?.lado === 'derecha' ? 'right-3 w-[28rem] max-w-[calc(100vw-1.5rem)]' : ''} max-h-[45vh] ${zona ? '' : 'bottom-20 md:bottom-6'}`} style={zona ? (zona.lado === 'arriba' || zona.lado === 'izquierda' || zona.lado === 'derecha' ? { top: zona.arriba + MARGEN_GUIA, ...(baja && zona.lado !== 'arriba' ? { maxHeight: zona.abajo - zona.arriba - 2 * MARGEN_GUIA } : {}) } : { bottom: window.innerHeight - zona.abajo + MARGEN_GUIA }) : undefined}>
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
