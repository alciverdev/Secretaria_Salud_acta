import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NOVEDADES, esBase, novedadAprobada, type Content, type Novedad } from '../../shared/control.js'
import { ejemploDePaso, actaDelPaso, debeValidarTrabajo, decidirDuro, decidirTerminacion, descartarTrabajo, duenoDelTrabajo, objetivoValido, siguienteLectura, TOPE_DURO_ACTA, guiaCompleta, listaDeRecorrido, modulosDeGuia, puedeLlevarAlActa, novedadesParaAviso, pasosDeAviso, pasosDeModulo, primeroVisible, type CtxGuia, type EjemploGuia as EjemploGuiaTipo, type ModuloGuia, type PasoVisto } from '../../shared/guia.js'
import { planificar, planificarBaja, planificarNatural, MARGEN_GUIA } from '../../shared/guia-posicion.js'
import { formulario } from '../../shared/formularios/index.js'
import { rutaPermitida } from './acceso-rutas.ts'
import { useControl } from './control.tsx'
import { navegar, rutaActual, useRuta } from './ruta.ts'
import { api } from './api.ts'
import { esAndroid } from './sinSenal.ts' // NOVEDAD:sin-senal-lectura
import { puede, useSesion, type Usuario } from './sesion.tsx'

// Guía de pasos («Acompáñame a verlo»): sale de las novedades aprobadas en el Centro de control. Cada novedad trae sus pasos
// (shared/control.js). Al aprobar una, a quien tiene su permiso le aparece «Hay algo nuevo» una vez; la guía completa queda en Ajustes.
// Con la novedad «guia-por-modulo» aprobada todo cambia: la guía explica cada módulo (shared/guia.js), sin repetir, y «Novedades» es un aviso corto
// solo para quien ya había entrado antes; sin ella, todo sigue como se describe arriba.

// un paso puede traer varios data-guia como alternativas (la guía por módulo): se señala el primero que exista
const objetivos = (p: { objetivo?: string | string[] }) => (Array.isArray(p.objetivo) ? p.objetivo : p.objetivo ? [p.objetivo] : [])

// NOVEDAD:sin-senal-lectura — lo que es solo de la app para Android no se enseña en la web ni en iPhone
const deEstaApp = (id: string) => esAndroid() || !NOVEDADES.some((n) => n.id === id && n.soloAndroid)

const permitida = (n: Novedad, u: Usuario | null) => {
  const perms = Array.isArray(n.perm) ? n.perm : n.perm ? [n.perm] : []
  return !perms.length || perms.some((p) => puede(u, p))
}
/**
 * «La guía solo muestra lo que cada quien tiene» (guia-segun-acceso): los pasos van solo a pantallas a las que la persona entra,
 * y la novedad sale en «Hay algo nuevo» solo si le queda algún paso (si no tiene acceso a nada de lo nuevo, no se le muestra).
 */
const pasosDe = (n: Novedad, c: Content | null, u: Usuario | null, filtrar: boolean) => (n.pasos ?? []).filter((p) => (!filtrar || rutaPermitida(c, u, p.ruta)) && !(p.sinNovedad && c && novedadAprobada(c, p.sinNovedad))) // NOVEDAD:sin-senal-actas (sinNovedad)


const CLAVE = (u: Usuario) => `guia-vistas-${u.id}`
const leerVistas = (u: Usuario): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE(u)) ?? '[]')
  } catch {
    return []
  }
}

const CLAVE_INVITADA = (u: Usuario) => `guia-invitada-${u.id}`

type Zona = { lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha'; arriba: number; abajo: number }

// NOVEDAD:guia-movimiento-natural — si lo señalado está dentro de un contenedor con scroll propio (p. ej. el menú lateral), ese contenedor se ajusta
// de una vez (sin animar) para que el único desplazamiento suave sea el de la página. Se mira una sola vez por paso.
function ajustarContenedor(el: Element) {
  for (let c = el.parentElement; c && c !== document.body; c = c.parentElement) {
    if (c.scrollHeight <= c.clientHeight + 1) continue
    const ov = getComputedStyle(c).overflowY
    if (ov !== 'auto' && ov !== 'scroll') continue
    const r = el.getBoundingClientRect()
    const b = c.getBoundingClientRect()
    if (r.top < b.top) c.scrollTop -= b.top - r.top
    else if (r.bottom > b.bottom) c.scrollTop += Math.min(r.bottom - b.bottom, r.top - b.top)
  }
}

// NOVEDAD:guia-movimiento-natural — avisa cuando el desplazamiento suave de la página terminó (scrollend, o la posición llegó / dejó de cambiar).
// Devuelve una función para dejar de esperar.
function alTerminarScroll(destino: number, inmediato: boolean, cb: () => void) {
  let hecho = false
  let raf = 0
  let quietos = 0
  let ultimo = Number.NaN
  const inicio = performance.now()
  const fin = () => {
    if (hecho) return
    hecho = true
    window.removeEventListener('scrollend', fin)
    cancelAnimationFrame(raf)
    cb()
  }
  if (inmediato) {
    raf = requestAnimationFrame(fin)
    return () => { hecho = true; cancelAnimationFrame(raf) }
  }
  window.addEventListener('scrollend', fin, { once: true })
  const mirar = () => {
    if (hecho) return
    const y = window.scrollY
    quietos = Math.abs(y - ultimo) < 0.5 ? quietos + 1 : 0
    ultimo = y
    if (Math.abs(y - destino) < 1 || quietos >= 6 || performance.now() - inicio > 1200) fin()
    else raf = requestAnimationFrame(mirar)
  }
  raf = requestAnimationFrame(mirar)
  return () => { hecho = true; window.removeEventListener('scrollend', fin); cancelAnimationFrame(raf) }
}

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
    () => NOVEDADES.filter((n) => !n.interna && deEstaApp(n.id) && novedadAprobada(content, n.id) && permitida(n, usuario) && (!segunAcceso || pasosDe(n, content, usuario, true).length > 0)),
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
    () => ({ aprobada: (id) => deEstaApp(id) && novedadAprobada(content, id), permitido: (p) => puede(usuario, p), ruta: (r) => rutaPermitida(content, usuario, r) }),
    [content, usuario],
  )
  const modulos = useMemo(() => (porModulo ? modulosDeGuia(ctx).filter((m) => pasosDeModulo(m, ctx).length > 0) : []), [porModulo, ctx])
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
    recorrido.current++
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
      recorrido.current++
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
    recorrido.current++
    setPasos(pasosDeAviso(avisadas, ctx.ruta))
    setI(0)
    setAtras(false)
  }
  const descartarAviso = () => marcarVistas(avisadas.map((n) => n.id))

  const iniciar = (novedades: Novedad[]) => {
    marcarVistas(novedades.map((n) => n.id))
    recorrido.current++
    setPasos(novedades.flatMap((n) => pasosDe(n, content, usuario, segunAcceso)))
    setI(0)
    setAtras(false)
  }
  const descartar = () => marcarVistas(nuevas.map((n) => n.id))
  const cerrar = () => setPasos([])

  const paso = pasos[i]
  // NOVEDAD:guia-ordenada — una sola consulta de la lista de actas por recorrido (se borra al cerrar la guía)
  const pasoToken = useRef(0) // NOVEDAD:guia-ordenada — número del paso vigente: toda respuesta o temporizador tardío lo compara antes de actuar
  const recorrido = useRef(0) // NOVEDAD:guia-ordenada — número del recorrido vigente (sube cada vez que se abre la guía)
  const memoActas = useRef<{ clave?: string; trabajo?: number; lista?: Promise<{ actas: { id: number; tipo?: string; estado: string; actualizado: string; propia?: boolean }[] }> }>({})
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
  // NOVEDAD:guia-contratos — los pasos de la ficha de un contrato (correo, envío) llevan a la ficha REAL del primer contrato que la persona ve (el primero con cuenta lista para activar si el paso lo pide)
  const llevaFicha = paso?.llevaA === 'contrato' || paso?.llevaA === 'contrato-activable'
  const esperaActa = llevaFicha || (llevaAlActa && Boolean(paso?.llevaA))
  // NOVEDAD:guia-ordenada — el paso tiene algo que enseñar aunque no se encuentre su control: un ejemplo (con «guia-con-ejemplos») o un ejemploPasos (con «guia-pasos-completos»)
  const tieneEjemplo = Boolean((conEjemplos && ejemplo) || (completos && paso?.ejemploPasos))
  const ejemploPaso = esperaActa && actaReal !== false ? null : ejemploDePaso(paso, completos)
  // «guia-no-tapa»: el cuadro va arriba o abajo según dónde está lo señalado, y si aun así se solapan, la pantalla se desplaza
  const noTapa = novedadAprobada(content, 'guia-no-tapa')
  // NOVEDAD:guia-pantalla-baja — pantallas bajas o anchas: el cuadro puede ir a un costado, se empieza viendo el comienzo de lo señalado y el espacio extra al final es solo el necesario
  const baja = noTapa && novedadAprobada(content, 'guia-pantalla-baja')
  const [zona, setZona] = useState<Zona | null>(null)
  const elGuia = useRef<Element | null>(null)
  const cuadro = useRef<HTMLDivElement | null>(null)
  const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // NOVEDAD:guia-movimiento-natural — un solo desplazamiento suave por paso, el cuadro se mueve una vez (transform, 180 ms), espera activa con observadores
  // (no intervalos), histéresis para no cambiar de lado por poco, «Preparando…» si la pantalla tarda y tope de 2,5 s para pasar al ejemplo o saltar
  const natural = baja && novedadAprobada(content, 'guia-movimiento-natural')
  const [encontrado, setEncontrado] = useState(0)
  const [preparando, setPreparando] = useState(false)
  const [listo, setListo] = useState(false)
  const zonaRef = useRef<Zona | null>(null)
  const rectPrevio = useRef<DOMRect | null>(null)
  const mostrado = useRef(false)
  const encontradoPara = useRef<PasoVisto | null>(null)
  const focoAnterior = useRef<Element | null>(null)
  const extraRef = useRef<{ el: HTMLElement; antes: string; base: string; extra: number } | null>(null)
  const ultimoClic = useRef<{ el: Element | null; t: number }>({ el: null, t: 0 })
  const animaciones = useRef<Animation[]>([])
  const botonSiguiente = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    setSinEl(false)
    if (!natural) setZona(null) // NOVEDAD:guia-movimiento-natural — el cuadro se queda donde está hasta tener el plan del paso nuevo (antes volvía abajo y luego saltaba)
    setActaReal(null)
    if (natural) {
      setPreparando(false)
      setListo(false)
    }
    if (!paso) {
      // NOVEDAD:guia-movimiento-natural — al cerrar se quita el resaltado que se había dejado para no parpadear entre pasos
      focoAnterior.current?.classList.remove('guia-foco', 'guia-foco-entra')
      focoAnterior.current = null
      memoActas.current = {}
      pasoToken.current++
      return
    }
    const miToken = ++pasoToken.current
    const vigente = () => pasoToken.current === miToken
    // NOVEDAD:guia-ordenada — un paso que lleva a una acta no vuelve a /actas si ya está dentro de una (se decide en cuanto llega la lista); los demás, como siempre
    if (!(paso.soloPropia && rutaActual().startsWith('/actas/'))) navegar(paso.ruta)
    let objReal: string | string[] | undefined
    let rutaActa = ''
    let reseteado = false
    let abandonar = false
    let vivo = true
    let rendido = false // NOVEDAD:guia-ordenada — rendir() se ejecuta una sola vez
    let resaltado = false
    let resuelto = false // NOVEDAD:guia-ordenada — el paso ya terminó (resaltado, ejemplo o cerrado): el tope duro ya no actúa
    let ejemploMostrado = false // NOVEDAD:guia-ordenada — el tope ya mostró el ejemplo: una respuesta tardía de la lista no navega
    // NOVEDAD:guia-movimiento-natural — no se toca el mismo botón dos veces seguidas mientras se espera (antes se pulsaba la pestaña o la carpeta en cada reintento)
    const tocar = (b: HTMLElement | null | undefined) => {
      if (!b) return
      if (natural && ultimoClic.current.el === b && performance.now() - ultimoClic.current.t < 1500) return
      ultimoClic.current = { el: b, t: performance.now() }
      b.click()
    }
    // deja la pantalla lista para ver el elemento exacto (solo toca lo que la persona ya puede abrir); true cuando ya está o no hay nada que preparar
    const preparar = (k: string): boolean => {
      const q = (x: string) => document.querySelector<HTMLElement>(x)
      if (k === 'permisos') {
        if (q('[data-guia="permisos-casillas"]')) return true
        const subs = Array.from(document.querySelectorAll<HTMLElement>('[data-perm-sub]'))
        const con = subs.find((b) => Number(b.getAttribute('data-perm-sub')) > 0 && b.getAttribute('aria-current') !== 'true') ?? subs.find((b) => Number(b.getAttribute('data-perm-sub')) > 0)
        if (!con) return true
        if (con.getAttribute('aria-current') !== 'true') tocar(con)
        return false
      }
      if (k === 'admins') {
        if (q('[data-guia="admin-permisos"]')) return true
        const b = q('[data-guia="permisos-admins-boton"]')
        if (!b) return true
        tocar(b)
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
          tocar(todas)
          return false
        }
      }
      if (n === 'inicio') return true
      const actual = sec.getAttribute('data-evid-nivel')
      const entrar = () => tocar(sec.querySelector<HTMLElement>('[data-evid-fotos]') ?? sec.querySelector<HTMLElement>('[data-evid-entrar]'))
      if (n === 'fotos') {
        if (actual !== 'actas') return entrar(), false
        if (q('[data-guia="evid-fotos"]')) return true
        const ver = q('[data-evid-ver-fotos]')
        if (!ver) return true
        tocar(ver)
        return false
      }
      if (actual === n || actual === 'actas') return true
      entrar()
      return false
    }
    let el: Element | null = null
    let intentos = 0
    let t = 0
    let prorrogado = false
    let visto: Element | null = null // NOVEDAD:guia-ordenada — último nodo encontrado en una acta (el resaltado se da por hecho con dos lecturas seguidas del mismo nodo)
    let duro = false // NOVEDAD:guia-ordenada — venció el tope duro del recorrido de la acta: ya no se espera más
    let duroT = 0
    let sondeo = 0 // NOVEDAD:guia-ordenada — tras abrir otra acta se vuelve a buscar cada 250 ms (hasta el tope) por si la acta aún se está pintando
    // NOVEDAD:guia-movimiento-natural — espera activa: se vuelve a buscar cuando la pantalla cambia (MutationObserver), no cada 250 ms; tope de 2,5 s
    let armado = !natural
    let agotado = false
    let terminado = false
    let pedido = false
    let tardoT = 0
    let topeT = 0
    const mo = natural ? new MutationObserver(() => {
      if (pedido || terminado || !armado) return
      pedido = true
      requestAnimationFrame(() => {
        pedido = false
        if (vivo && !terminado) buscar()
      })
    }) : null
    // el paso llegó a un estado final sin señalar nada (ejemplo o salto): se cierra la espera y se quita el resaltado anterior
    // NOVEDAD:guia-ordenada — UNA sola función cancela todo lo del paso (sondeo, observador, temporizadores y lectura previa); la llaman todas las salidas: terminar, tope duro, avanzar, retroceder, cerrar y desmontar
    const limpiarPasoActa = () => {
      window.clearTimeout(t)
      window.clearTimeout(tardoT)
      window.clearTimeout(topeT)
      window.clearTimeout(duroT)
      window.clearInterval(sondeo)
      mo?.disconnect()
      visto = null
    }
    const rendir = () => {
      if (rendido) return
      rendido = true
      resuelto = true
      limpiarPasoActa()
      if (!natural) return
      terminado = true
      mo?.disconnect()
      focoAnterior.current?.classList.remove('guia-foco', 'guia-foco-entra')
      focoAnterior.current = null
      elGuia.current = null
      setPreparando(false)
      setListo(true)
    }
    // NOVEDAD:guia-movimiento-natural — el tope de 2,5 s corre desde que se abre el paso (también mientras se espera la lista de actas); la petición colgada se aborta
    const ac = natural ? new AbortController() : null
    const armarTope = () => {
      if (!natural) return
      topeT = window.setTimeout(() => {
        // NOVEDAD:guia-ordenada — con una acta ya abierta se espera hasta 4 s en total a que termine de pintarse antes de pasar al ejemplo
        if (paso.soloPropia && armado && !prorrogado) {
          prorrogado = true
          topeT = window.setTimeout(() => {
            agotado = true
            if (vivo && !terminado) buscar()
          }, 1500)
          return
        }
        agotado = true
        if (!vivo || terminado) return
        if (!armado) {
          // la lista de actas no llegó a tiempo: se sigue sin acta real (ejemplo o salto)
          ac?.abort()
          ejemploMostrado = true
          setActaReal(false)
          armado = true
          buscar()
          return
        }
        buscar()
      }, 2500)
    }
    const armarBusqueda = () => {
      if (!natural) return
      armado = true
      mo?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current', 'aria-selected', 'aria-expanded', 'data-evid-nivel', 'data-vacio', 'data-cargando', 'class', 'hidden', 'open'] })
    }
    if (natural) tardoT = window.setTimeout(() => { if (vivo && !terminado) setPreparando(true) }, 500)
    const buscar = () => {
      if (terminado || !armado) return
      // NOVEDAD:guia-ordenada — en una acta abierta cada lectura empieza de cero: nada de la lectura anterior sirve si la acta cambió
      if (objReal && paso.soloPropia) el = null
      let lecturaEstable = false
      // NOVEDAD:guia-movimiento-natural — no se busca en la pantalla anterior: se espera a que la ruta del paso ya esté puesta
      // (con el tope agotado ya no se espera la ruta: se cae al ejemplo o al salto del paso, sin señalar nada de otra pantalla)
      visto = natural && rutaActual() !== (objReal ? rutaActa : paso.ruta) ? null : visto // NOVEDAD:guia-ordenada — al cambiar de ruta o de acta se pierde la lectura previa
      const rutaMala = natural && rutaActual() !== (objReal ? rutaActa : paso.ruta)
      if (rutaMala && !agotado) return
      if (!rutaMala && exacto && paso.preparar && !abandonar && !preparar(paso.preparar) && (natural ? !agotado : ++intentosR < 24)) {
        if (!natural) t = window.setTimeout(buscar, 250)
        return
      }
      if (!rutaMala && recorre && paso.nivelEvid && !recorrer(paso.nivelEvid) && (natural ? !agotado : ++intentosR < 24)) {
        if (!natural) t = window.setTimeout(buscar, 250)
        return
      }
      const objs = objetivos(objReal ? { objetivo: objReal } : exacto && paso.objetivoExacto && !abandonar ? { objetivo: paso.objetivoExacto } : recorre && paso.objetivoRecorre ? { objetivo: paso.objetivoRecorre } : !paso.objetivo && conEjemplos && paso.objetivoConEjemplos ? { objetivo: paso.objetivoConEjemplos } : paso)
      // NOVEDAD:guia-ordenada — en una acta abierta solo se busca dentro de ESA acta (data-acta-id): nunca se marca algo de la acta anterior que aún no se ha ido
      const enActa = Boolean(objReal && paso.soloPropia)
      const raiz: ParentNode | null = enActa ? document.querySelector(`[data-acta-id="${rutaActa.split('/')[2]}"]`) : document
      for (const o of rutaMala ? [] : objs) {
        if (!raiz) break // la acta nueva aún no se pintó: se espera
        // El hash cambia antes que el DOM: la vista previa confirma que ya se montó la pantalla del paso.
        if (o === 'guardar-pdf' && objs[1] && !document.querySelector(`[data-guia="${objs[1]}"]`)) continue
        el = completos
          ? primeroVisible(raiz.querySelectorAll(`[data-guia="${o}"]`), (x) => x.getClientRects().length > 0 && x.getBoundingClientRect().height > 0)
          : raiz.querySelector(`[data-guia="${o}"]`)
        if (el && enActa && !objetivoValido({ elemento: el, contenedor: raiz as Element })) el = null
        // NOVEDAD:guia-cubre-todo — un paso «solo visible» no señala el elemento oculto (p. ej. el del menú de escritorio en el celular): sin elemento visible, se salta
        if (el && cubreTodo && paso.soloVisible && !(el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0)) el = null
        if (el) break
      }
      // NOVEDAD:guia-ordenada — cada lectura se revalida; la estabilidad pide dos lecturas válidas seguidas del mismo nodo (con o sin movimiento natural)
      if (enActa) {
        const lectura = siguienteLectura({ previo: visto, actual: el })
        visto = lectura.visto
        lecturaEstable = lectura.estable
      }
      // «Pestañas»: si lo que señala el paso está en otra pestaña, se abre esa pestaña
      if (!el && !rutaMala) {
        for (const o of objs) {
          const pestana = document.querySelector<HTMLElement>(`[data-pestana-guias~="${o}"]`)
          if (pestana) {
            tocar(pestana)
            break
          }
        }
      }
      // NOVEDAD:sin-senal-lectura — una lista que aún carga se espera: así se sabe si de verdad está vacía antes de decidir el ejemplo
      if (el?.hasAttribute('data-cargando') && (natural ? !agotado : ++intentos < 8)) {
        if (!natural) t = window.setTimeout(buscar, 250)
        return
      }
      if (el || (!objs.length && !rutaMala)) {
        // «guia-con-ejemplos»: el elemento existe pero sin datos (data-vacio): se muestra el ejemplo y se resalta el real
        if (el && conEjemplos && ejemplo && (el.hasAttribute('data-vacio') || el.querySelector('[data-vacio]') || el.closest('[data-vacio]'))) setSinEl(true)
        if (natural) {
          // NOVEDAD:guia-movimiento-natural — sin scrollIntoView: la colocación hace el único desplazamiento; el resaltado anterior solo se quita si ahora es otro (sin parpadeo)
          // NOVEDAD:pdf-guardado-cargas — «¿Guardar el PDF?» solo aparece al elegir un PDF: si por ahora se señaló el otro objetivo, se sigue vigilando y, cuando la casilla aparece, se pasa a resaltarla
          const esperaCasilla = objs[0] === 'guardar-pdf' && el?.getAttribute('data-guia') !== 'guardar-pdf'
          if (esperaCasilla && el && elGuia.current === el) return // ya está resaltado ese: seguir esperando sin repetir la animación
          // NOVEDAD:guia-ordenada — en una acta abierta el paso no se da por terminado hasta que el nodo sea estable (dos lecturas seguidas): si la pantalla se repinta, se vuelve a buscar
          if (enActa && el && !duro && !lecturaEstable) return
          terminado = !esperaCasilla
          if (!esperaCasilla) {
            resuelto = true
            resaltado = true
            limpiarPasoActa()
          }
          if (elGuia.current && elGuia.current !== el) elGuia.current.classList.remove('guia-foco', 'guia-foco-entra')
          if (focoAnterior.current && focoAnterior.current !== el) focoAnterior.current.classList.remove('guia-foco', 'guia-foco-entra')
          if (el && focoAnterior.current !== el) {
            el.classList.add('guia-foco')
            if (!sinMovimiento()) el.classList.add('guia-foco-entra')
          }
          focoAnterior.current = null
          elGuia.current = el
          encontradoPara.current = paso
          setPreparando(false)
          setListo(true)
          if (el) setEncontrado((k) => k + 1)
          return
        }
        if (enActa && el && !duro && !lecturaEstable) {
          t = window.setTimeout(buscar, 250) // otra lectura para confirmar que el nodo es el mismo
          return
        }
        resuelto = true
        resaltado = true
        limpiarPasoActa()
        el?.classList.add('guia-foco')
        elGuia.current = el
        el?.scrollIntoView({ behavior: noTapa && sinMovimiento() ? 'auto' : 'smooth', block: baja ? 'nearest' : 'center' })
        return
      }
      // la pantalla aún carga: se espera un poco; si no aparece, esta persona no tiene eso y el paso se salta
      if (natural ? !agotado : ++intentos < 8) {
        if (!natural) t = window.setTimeout(buscar, 250)
        return
      }
      if (objReal) {
        // el acta no trae lo señalado (otra versión del formato): se queda en el paso con su ejemplo
        objReal = undefined
        setActaReal(false)
        if (llevaFicha) {
          // la ficha tampoco lo trae: se sigue con el ejemplo rotulado o se salta
          intentos = 0
          t = window.setTimeout(buscar, 0)
        } else rendir()
      } else if (exacto && paso.objetivoExacto && !abandonar && !(conEjemplos && ejemplo)) {
        // sin ejemplo propio: se vuelve al objetivo de siempre
        abandonar = true
        intentos = 0
        t = window.setTimeout(buscar, 0)
      } else if (conEjemplos && ejemplo) {
        setSinEl(true)
        rendir()
      } else if (paso.soloPropia && completos && paso.ejemploPasos) {
        // NOVEDAD:guia-ordenada — un paso de acta con ejemploPasos nunca se salta: termina en su ejemplo
        setActaReal(false)
        ejemploMostrado = true
        rendir()
      } else if (segunAcceso && !paso.soloPropia) {
        // el paso saltado se quita de la lista: el contador («Paso i de N») cuenta solo lo que sí se ve
        rendir()
        const resto = pasos.filter((_, k) => k !== i)
        const sig = atras ? i - 1 : i
        if (sig >= 0 && sig < resto.length) {
          setPasos(resto)
          setI(sig)
        } else setPasos([])
      } else rendir()
    }
    // NOVEDAD:guia-ordenada — tope DURO del recorrido de una acta: al vencer se resalta el nodo válido que haya (aunque no esté estable) o se muestra el ejemplo; sin reintentos infinitos
    armarTope()
    if (llevaAlActa && paso.soloPropia && paso.llevaA && !llevaFicha && paso.objetivoActa) {
      duroT = window.setTimeout(() => {
        if (terminado || !decidirDuro({ resuelto, vigente: vigente(), vivo })) return
        resuelto = true
        duro = true
        agotado = true
        intentos = 99
        // se bloquea la navegación tardía de /actas y /actas/:id (token + ejemploMostrado) y, si aún no había acta elegida, se pasa al ejemplo
        ejemploMostrado = true
        if (!objReal) {
          ac?.abort()
          setActaReal(false)
          armado = true
        }
        buscar()
        // regla de terminación: resaltado, ejemplo o solo el texto; nunca queda sin estado (con o sin movimiento natural)
        if (decidirTerminacion({ nodoValido: resaltado, tieneEjemplo, esDeActa: true }) !== 'resaltar') rendir()
        limpiarPasoActa()
      }, TOPE_DURO_ACTA)
    }
    if (llevaAlActa && paso.llevaA && !llevaFicha && paso.objetivoActa) {
      // solo lectura de la lista de actas que la persona ya ve: la más reciente en el estado que pide el paso
      const pedir = () => api<{ actas: { id: number; tipo?: string; estado: string; actualizado: string; propia?: boolean }[] }>('/actas', ac ? { signal: ac.signal } : undefined)
      // NOVEDAD:guia-ordenada — la lista se pide una vez por recorrido y se reutiliza (sin señal de cancelación, para que otro paso pueda usarla)
      const clave = `${usuario?.id ?? ''}|${recorrido.current}`
      const pedirLista = () => api<{ actas: { id: number; tipo?: string; estado: string; actualizado: string; propia?: boolean }[] }>('/actas')
      const lista = paso.soloPropia ? listaDeRecorrido(memoActas.current, clave, pedirLista) : pedir()
      lista
        .then(async (d) => {
          if (!puedeLlevarAlActa({ vivo, ejemploMostrado, vigente: vigente() })) return
          // NOVEDAD:guia-ordenada — la acta de trabajo del recorrido se elige una vez (la propia que sirve) y los pasos seguidos siguen en ella; «formato»: solo sirven las de un formato con esa sección
          const familiaDe = (tipo: string) => formulario(tipo)?.familia
          let a = actaDelPaso(d.actas, paso, familiaDe, memoActas.current.trabajo)
          // el borrador de trabajo pudo finalizarse o borrarse durante el recorrido: se comprueba SIEMPRE en el servidor antes de abrirlo (también si llega como respaldo);
          // solo los pasos dueños de la acta de trabajo (sin formato fijo) la descartan; uno de inspección que no la encuentra vigente solo muestra su ejemplo
          if (a && debeValidarTrabajo({ paso, acta: a, trabajo: memoActas.current.trabajo })) {
            const sigueBorrador = await api<{ acta?: { estado?: string } }>(`/actas/${a.id}`, ac ? { signal: ac.signal } : undefined).then((r) => r.acta?.estado === 'borrador').catch(() => false)
            if (!puedeLlevarAlActa({ vivo, ejemploMostrado, vigente: vigente() })) return
            if (!sigueBorrador) {
              if (!duenoDelTrabajo(paso)) a = undefined
              else {
                descartarTrabajo(memoActas.current)
                const nueva = await listaDeRecorrido(memoActas.current, clave, pedirLista)
                if (!puedeLlevarAlActa({ vivo, ejemploMostrado, vigente: vigente() })) return
                a = actaDelPaso(nueva.actas, paso, familiaDe, undefined)
              }
            }
          }
          // solo los pasos de la guía nueva (soloPropia) y sin exigir formato fijan la acta de trabajo; los viejos nunca la usan ni la escriben
          if (duenoDelTrabajo(paso) && a && a.estado === 'borrador' && a.propia) memoActas.current.trabajo = a.id
          if (!a) {
            setActaReal(false)
            // sin ninguna acta que sirva se muestra el ejemplo sin abrir nada: si el paso ya había salido de /actas, vuelve a su lista
            if (paso.soloPropia && rutaActual() !== paso.ruta) navegar(paso.ruta)
            rendir()
            return
          }
          objReal = paso.objetivoActa
          rutaActa = `/actas/${a.id}`
          setActaReal(true)
          if (rutaActual() !== rutaActa) navegar(rutaActa)
          if (natural) {
            armarBusqueda()
            buscar()
            if (paso.soloPropia) sondeo = window.setInterval(() => { if (!vivo || terminado) window.clearInterval(sondeo); else buscar() }, 250)
          } else t = window.setTimeout(buscar, 250)
        })
        .catch(() => {
          if (!vivo || terminado) return
          setActaReal(false)
          rendir()
        })
    } else if (llevaFicha && paso.objetivoActa) {
      // solo lectura de la lista de contratos que la persona ya ve; si no hay ninguno, el paso muestra su ejemplo rotulado o se salta
      const seguir = () => {
        armado = true
        if (natural) armarBusqueda()
        buscar()
      }
      api<{ contratos: { id: number; cuenta: string }[] }>('/contratos', ac ? { signal: ac.signal } : undefined)
        .then(async (d) => {
          if (!vivo) return
          let c = d.contratos.find((x) => paso.llevaA !== 'contrato-activable' || x.cuenta === 'completa' || x.cuenta === 'invitada')
          // NOVEDAD:guia-ordenada — «fichaCon»: solo se abre una ficha que de verdad trae el control (con una adición sin número del RP 2 y permiso para escribirlo); si no hay, el paso muestra su ejemplo
          if (paso.fichaCon === 'rp2-sin-numero') {
            c = undefined
            for (const x of d.contratos.slice(0, 12)) {
              if (!vivo) return
              try {
                const f = await api<{ adiciones?: { rp2?: { numero?: string } }[]; puedeEscribirRp2?: boolean }>(`/contratos/${x.id}`, ac ? { signal: ac.signal } : undefined)
                if (f.puedeEscribirRp2 && f.adiciones?.some((a) => !a.rp2?.numero)) {
                  c = x
                  break
                }
              } catch {
                /* se sigue con el siguiente */
              }
            }
          }
          if (!vivo) return
          if (c) {
            objReal = paso.objetivoActa
            rutaActa = `/contratos/${c.id}`
            setActaReal(true)
            navegar(rutaActa)
          } else setActaReal(false)
          seguir()
        })
        .catch(() => {
          if (!vivo || terminado) return
          setActaReal(false)
          seguir()
        })
    } else if (natural) {
      armarBusqueda()
      buscar()
    } else t = window.setTimeout(buscar, 250)
    return () => {
      vivo = false
      ac?.abort()
      pasoToken.current++
      limpiarPasoActa()
      if (natural) {
        // NOVEDAD:guia-movimiento-natural — el resaltado se queda hasta que el paso siguiente señale otra cosa (o se cierre la guía): así no parpadea
        el?.classList.remove('guia-foco-entra')
        if (el) focoAnterior.current = el
      } else el?.classList.remove('guia-foco')
      elGuia.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso])

  // NOVEDAD:guia-movimiento-natural — colocación: una medición por paso (y otra solo si algo cambia de tamaño o gira la pantalla), un único desplazamiento suave,
  // el espacio extra crece antes de bajar y se encoge solo cuando ya no mueve la página; nada de trabajo por cuadro ni intervalos
  useLayoutEffect(() => {
    if (!natural || !paso || encontradoPara.current !== paso) return
    const el = elGuia.current
    const caja = cuadro.current
    if (!el || !caja) return
    let vivo = true
    let enVuelo = false
    let pendiente = false
    let primeraRO = true
    let dejarDeEsperar: (() => void) | null = null
    let io: IntersectionObserver | null = null
    let vigiado = ''
    // vigila que lo señalado siga a la vista y fuera del cuadro (p. ej. si la pantalla termina de cargar y lo empuja): sin sondeos, avisa el navegador
    const vigilar = (libreArriba: number, libreAbajo: number) => {
      io?.disconnect()
      let primera = true
      io = new IntersectionObserver(() => {
        if (primera) {
          primera = false
          return
        }
        planear(false)
      }, { threshold: [0, 0.5, 0.99], rootMargin: `${-Math.round(libreArriba)}px 0px ${-Math.round(Math.max(0, window.innerHeight - libreAbajo))}px 0px` })
      io.observe(el)
    }
    const cuerpoDe = () => {
      const c = extraRef.current
      const actual = (document.getElementById('contenido') as HTMLElement | null) ?? document.body
      if (c && c.el === actual) return c
      if (c) c.el.style.paddingBottom = c.antes
      extraRef.current = { el: actual, antes: actual.style.paddingBottom, base: getComputedStyle(actual).paddingBottom, extra: 0 }
      return extraRef.current
    }
    const ponerExtra = (px: number) => {
      const c = cuerpoDe()
      if (c.extra === px) return
      c.extra = px
      c.el.style.paddingBottom = px ? `calc(${c.base} + ${px}px)` : c.antes
    }
    const planear = (primera: boolean) => {
      if (!vivo) return
      if (enVuelo) {
        pendiente = true
        return
      }
      if (primera) ajustarContenedor(el)
      const c = cuerpoDe()
      const r = el.getBoundingClientRect()
      const pantalla = window.innerHeight
      // zona libre: sin el encabezado fijo de arriba ni la barra de abajo (celular)
      const encabezado = document.querySelector('header')?.getBoundingClientRect()
      const barra = (document.querySelector('[data-barra-fija]') ?? document.querySelector('nav.fixed'))?.getBoundingClientRect() // NOVEDAD:guia-acta-practica: la barra de botones del acta de práctica
      const zonaArriba = encabezado && encabezado.height > 0 ? Math.max(0, encabezado.bottom) : 0
      const zonaAbajo = barra && barra.height > 0 ? Math.min(pantalla, barra.top) : pantalla
      const maximo = Math.max(0, document.documentElement.scrollHeight - c.extra - pantalla)
      const plan = planificarNatural({ anterior: zonaRef.current?.lado, elArriba: r.top, elAbajo: r.bottom, elIzq: r.left, elDer: r.right, ancho: window.innerWidth, anchoReal: caja.offsetWidth, alto: caja.offsetHeight, zonaArriba, zonaAbajo, dyMin: -window.scrollY, dyMax: maximo - window.scrollY })
      const necesario = Math.ceil(plan.extra)
      if (necesario > c.extra) ponerExtra(necesario)
      const z = zonaRef.current
      if (!z || z.lado !== plan.lado || z.arriba !== zonaArriba || z.abajo !== zonaAbajo) {
        rectPrevio.current = caja.getBoundingClientRect()
        zonaRef.current = { lado: plan.lado, arriba: zonaArriba, abajo: zonaAbajo }
        setZona(zonaRef.current)
      }
      const alto = caja.offsetHeight
      const libreArriba = plan.lado === 'arriba' ? zonaArriba + 2 * MARGEN_GUIA + alto : zonaArriba
      const libreAbajo = plan.lado === 'abajo' ? zonaAbajo - 2 * MARGEN_GUIA - alto : zonaAbajo
      const claveVigia = `${libreArriba}|${libreAbajo}|${window.innerHeight}`
      if (claveVigia !== vigiado) {
        vigiado = claveVigia
        vigilar(libreArriba, libreAbajo)
      }
      const encoger = () => {
        const cc = cuerpoDe()
        if (necesario < cc.extra && window.scrollY <= Math.max(0, document.documentElement.scrollHeight - cc.extra - window.innerHeight) + necesario) ponerExtra(necesario)
      }
      if (plan.dy) {
        enVuelo = true
        const destino = window.scrollY + plan.dy
        const directo = sinMovimiento()
        window.scrollBy({ top: plan.dy, behavior: directo ? 'auto' : 'smooth' })
        dejarDeEsperar = alTerminarScroll(destino, directo, () => {
          enVuelo = false
          dejarDeEsperar = null
          if (!vivo) return
          encoger()
          if (pendiente) {
            pendiente = false
            planear(false)
          }
        })
      } else encoger()
    }
    const ro = new ResizeObserver(() => {
      if (primeraRO) {
        primeraRO = false
        return
      }
      planear(false)
    })
    const alCambiar = () => planear(false)
    planear(true)
    ro.observe(el)
    ro.observe(caja)
    ro.observe(cuerpoDe().el)
    window.addEventListener('resize', alCambiar)
    return () => {
      vivo = false
      ro.disconnect()
      io?.disconnect()
      window.removeEventListener('resize', alCambiar)
      dejarDeEsperar?.()
    }
    // (depende de `paso` para que los observadores del paso anterior mueran al cambiar de paso y no planeen sobre el elemento viejo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, paso, encontrado, sinEl])

  // NOVEDAD:guia-movimiento-natural — el espacio extra y la posición del cuadro se conservan entre pasos y se limpian al cerrar la guía
  const abierta = natural && Boolean(paso)
  useEffect(() => {
    if (!abierta) return
    return () => {
      animaciones.current.forEach((a) => a.cancel())
      animaciones.current = []
      const c = extraRef.current
      if (c) {
        c.el.style.paddingBottom = c.antes
        extraRef.current = null
      }
      zonaRef.current = null
      rectPrevio.current = null
      mostrado.current = false
      encontradoPara.current = null
      setZona(null)
    }
  }, [abierta])

  // NOVEDAD:guia-movimiento-natural — el cuadro entra con un fundido corto y, al cambiar de sitio, se desliza desde donde estaba (transform, 180 ms, ease-out);
  // con movimiento reducido todo va directo
  useLayoutEffect(() => {
    if (!natural || !paso) return
    const caja = cuadro.current
    if (!caja || !(zona || listo || preparando)) return
    const mover = !sinMovimiento() && typeof caja.animate === 'function'
    if (!mostrado.current) {
      mostrado.current = true
      rectPrevio.current = null
      if (mover) animaciones.current.push(caja.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' }))
      return
    }
    const prev = rectPrevio.current
    rectPrevio.current = null
    if (!prev || !mover) return
    const r = caja.getBoundingClientRect()
    const dx = prev.left - r.left
    const dy = prev.top - r.top
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      animaciones.current.forEach((a) => a.cancel())
      animaciones.current = [caja.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' })]
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, zona, listo, preparando, paso])

  // NOVEDAD:guia-movimiento-natural — al cambiar de paso se cancelan las animaciones del cuadro; Escape cierra la guía y el foco queda en «Siguiente» (sin atraparlo)
  useEffect(() => {
    if (!natural || !paso) return
    botonSiguiente.current?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const o = e.target as HTMLElement | null
      if (o && (o.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(o.tagName) || o.closest('[role="dialog"]:not([aria-label="Guía"]),[aria-modal="true"]'))) return
      setPasos([])
    }
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('keydown', tecla)
      animaciones.current.forEach((a) => a.cancel())
      animaciones.current = []
    }
  }, [natural, paso])

  useEffect(() => {
    if (!noTapa || !paso || natural) return // NOVEDAD:guia-movimiento-natural — con la novedad, la colocación es la de arriba (sin intervalo de 120 ms)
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
      const barra = (document.querySelector('[data-barra-fija]') ?? document.querySelector('nav.fixed'))?.getBoundingClientRect() // NOVEDAD:guia-acta-practica: la barra de botones del acta de práctica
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
            {/* NOVEDAD:guia-movimiento-natural — si preparar la pantalla tarda más de 500 ms, el cuadro lo dice en vez de quedarse quieto */}
            {natural && preparando && !listo && (
              <p className="mt-2 text-xs text-slate-500" aria-live="polite">
                Preparando…
              </p>
            )}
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
              <button ref={botonSiguiente} type="button" onClick={() => { setAtras(false); if (i + 1 < pasos.length) setI(i + 1); else cerrar() }} className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-medium text-white">
                {i + 1 < pasos.length ? 'Siguiente' : 'Terminar'}
              </button>
            </div>
          </div>
        )
        // «guia-no-tapa»: arriba o abajo según lo señalado; el texto largo se desplaza dentro y los botones quedan siempre a la vista
        if (noTapa)
          return (
            <div ref={cuadro} role="dialog" aria-label="Guía" className={`fixed z-[1200] flex flex-col rounded-xl border border-sky-200 bg-white p-4 shadow-xl ${baja && zona && (zona.lado === 'izquierda' || zona.lado === 'derecha') ? '' : 'inset-x-3 mx-auto max-w-md'} ${baja && zona?.lado === 'izquierda' ? 'left-3 w-[28rem] max-w-[calc(100vw-1.5rem)]' : ''} ${baja && zona?.lado === 'derecha' ? 'right-3 w-[28rem] max-w-[calc(100vw-1.5rem)]' : ''} max-h-[45vh] ${zona ? '' : 'bottom-20 md:bottom-6'}`} style={{ ...(zona ? (zona.lado === 'arriba' || zona.lado === 'izquierda' || zona.lado === 'derecha' ? { top: zona.arriba + MARGEN_GUIA, ...(baja && zona.lado !== 'arriba' ? { maxHeight: zona.abajo - zona.arriba - 2 * MARGEN_GUIA } : {}) } : { bottom: window.innerHeight - zona.abajo + MARGEN_GUIA }) : {}), ...(natural && !zona && !listo && !preparando ? { opacity: 0 } : {}) /* NOVEDAD:guia-movimiento-natural — invisible hasta tener sitio (o hasta decir «Preparando…»): así entra una sola vez, sin pasar por abajo */ }}>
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
