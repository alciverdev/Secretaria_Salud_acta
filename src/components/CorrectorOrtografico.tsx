import { useEffect, useRef, useState } from 'react'
import { NOMBRES_MUNICIPIOS } from '../../shared/municipios.js'
import { crearCorrector } from '../../shared/ortografia.js'

// NOVEDAD:actas-corrector-ortografico — mientras se escribe en un acta, las palabras mal escritas salen abajo con su corrección.
// Se engancha a los campos de texto de la pantalla abierta; nunca cambia nada sin que la persona toque la propuesta.
// NOVEDAD:corrector-toda-el-acta (`todo`) — panel de «Revisión» como el de un procesador de textos: siempre activo, revisa a la vez
// todos los cuadros de texto del acta y muestra la frase con el error. No se puede omitir: se toma una sugerencia o se cambia a mano.

type Campo = HTMLInputElement | HTMLTextAreaElement
type Corrector = ReturnType<typeof crearCorrector>
type Falla = ReturnType<Corrector['revisar']>[number]
interface Hallada { el: Campo; x: Falla }

const PROPIAS = ['invima', 'sivigila', 'sanitariamente', 'vectores', 'bioseguridad', 'antibacterial', 'antibacteriales', 'trapeador', 'trapeadores', 'expendio', 'expendios', ...['microbiológic', 'fisicoquímic'].flatMap((r) => ['o', 'a', 'os', 'as'].map((f) => r + f)), ...NOMBRES_MUNICIPIOS.flatMap((m: string) => m.split(/\s+/))]
// campos de datos de identificación: ahí van nombres propios, números y direcciones
const SIN_REVISAR = /nombre|apellido|correo|direcci[oó]n|\bnit\b|c[eé]dula|identificaci[oó]n|firma|representante|propietario|tel[eé]fono|n[uú]mero|buscar/i

let carga: Promise<Corrector> | null = null
function cargarCorrector() {
  const leer = (f: string) => fetch(`${import.meta.env.BASE_URL}diccionario/${f}`).then((r) => { if (!r.ok) throw new Error(); return r.text() })
  carga ??= Promise.all([leer('es.aff'), leer('es.dic')]).then(([aff, dic]) => crearCorrector(aff, dic, PROPIAS)).catch((e) => { carga = null; throw e })
  return carga
}

function revisable(el: EventTarget | null): el is Campo {
  if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text'))) return false
  // «:disabled» incluye los campos apagados por un <fieldset disabled> (acta cerrada o subiendo)
  if (el.readOnly || el.matches(':disabled') || el.closest('[role="dialog"], [data-sin-corrector]')) return false
  if (el instanceof HTMLTextAreaElement) return true
  return !SIN_REVISAR.test(`${el.labels?.[0]?.textContent ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.name}`)
}

/** La frase donde está el error, con la palabra marcada. */
function Frase({ h }: { h: Hallada }) {
  const v = h.el.value
  const fin = h.x.inicio + h.x.palabra.length
  const desde = Math.max(0, h.x.inicio - 50)
  return <>{desde > 0 ? '…' : ''}{v.slice(desde, h.x.inicio)}<mark className="bg-transparent font-semibold text-inherit underline decoration-red-700 decoration-wavy decoration-2">{h.x.palabra}</mark>{v.slice(fin, fin + 50)}{v.length > fin + 50 ? '…' : ''}</>
}

const nombreDelCampo = (el: Campo) => ((el.labels?.[0]?.textContent ?? '').replace(el.textContent ?? '', '') || el.getAttribute('aria-label') || el.placeholder || 'un cuadro de texto').trim().slice(0, 50)
const iguales = (a: Hallada[], b: Hallada[]) => a.length === b.length && a.every((h, i) => h.el === b[i].el && h.x.inicio === b[i].x.inicio && h.x.palabra === b[i].x.palabra)

export default function CorrectorOrtografico({ todo = false }: { todo?: boolean }) {
  const [lista, setLista] = useState<Hallada[]>([])
  const [indice, setIndice] = useState(0)
  const [abierto, setAbierto] = useState(true) // con `todo`: el panel está siempre; si se cierra, vuelve cuando aparece otro error
  const [fallo, setFallo] = useState(false)
  const campo = useRef<Campo | null>(null)
  const ignoradas = useRef(new Set<string>())
  const [hayCampos, setHayCampos] = useState(false) // el aviso solo sale si en la pantalla se puede escribir
  const revisarYa = useRef<() => void>(() => {})
  const panel = useRef<HTMLElement | null>(null)
  const barra = useRef<HTMLElement | null>(null) // NOVEDAD:corrector-toda-el-acta: en celular, en vez del panel
  const ahora = useRef<Hallada | undefined>(undefined)
  const pedido = useRef<Campo | null>(null) // campo recién tocado: se muestra su primer error
  const repasar = useRef<() => void>(() => {}) // como revisarYa, pero sin olvidar lo ya revisado
  const [listo, setListo] = useState(false) // hasta que carga el diccionario no se dice «sin errores»
  const cerradoCon = useRef(0) // cuántos errores había al cerrar el panel
  const [salto, setSalto] = useState(0) // NOVEDAD:corrector-toda-el-acta: pide volver a destapar el cuadro
  const posicion = Math.min(indice, Math.max(0, lista.length - 1))
  const actual = !todo || abierto ? lista[posicion] : undefined // de uno en uno: el recuadro queda bajito y no tapa la pantalla
  useEffect(() => { ahora.current = actual }, [actual])

  useEffect(() => {
    let espera = 0
    const mirar = () => {
      window.clearTimeout(espera)
      espera = window.setTimeout(() => {
        setHayCampos([...document.querySelectorAll('textarea, input')].some(revisable))
        if (todo) repasar.current() // los cuadros aparecen al cargar el acta o al abrir una sección
        else if (campo.current && (!campo.current.isConnected || !revisable(campo.current))) setLista([])
      }, 150)
    }
    const cambios = new MutationObserver(mirar)
    cambios.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'readonly'] })
    mirar()
    return () => { cambios.disconnect(); window.clearTimeout(espera) }
  }, [todo])

  // si el recuadro quedaría encima de lo que se escribe, la página sube lo justo
  useEffect(() => {
    // con `todo`, lo que no se debe tapar es el cuadro donde está el cursor, aunque el error mostrado sea de otro
    const el = todo ? (revisable(document.activeElement) ? document.activeElement : null) : actual?.el
    const caja = [panel.current, barra.current].find((x) => x?.offsetHeight)
    if (!actual || !el || !caja || !el.isConnected) return
    const tapa = el.getBoundingClientRect().bottom + 8 - caja.getBoundingClientRect().top
    const lado = el.getBoundingClientRect().right <= caja.getBoundingClientRect().left
    if (tapa > 0 && !lado) window.scrollBy({ top: Math.min(tapa, Math.max(0, el.getBoundingClientRect().top - 130)) })
  }, [actual, salto, todo])

  useEffect(() => {
    let vivo = true
    let espera = 0
    let corrector: Corrector | null = null
    const memoria = new Map<string, Falla[]>()
    let pausa = 0
    let enPausa = true // NOVEDAD:corrector-toda-el-acta: tras una pausa también se juzga la última palabra
    const deCampo = (el: Campo): Hallada[] => {
      const escribiendo = document.activeElement === el && !(todo && enPausa) ? (el.selectionStart ?? -1) : -1
      const clave = `${escribiendo} ${el.value}`
      let r = memoria.get(clave)
      if (!r) {
        if (memoria.size > 500) memoria.clear()
        r = corrector!.revisar(el.value, { escribiendo, ignoradas: ignoradas.current, max: todo ? 50 : 5, propuestas: todo ? 5 : 3 })
        memoria.set(clave, r)
      }
      return r.map((x) => ({ el, x }))
    }
    const revisar = () => {
      if (!vivo || !corrector) return
      let nueva: Hallada[]
      if (todo) nueva = [...document.querySelectorAll('textarea, input')].filter(revisable).flatMap(deCampo)
      else {
        const el = campo.current
        nueva = el?.isConnected && revisable(el) ? deCampo(el) : []
      }
      setLista((previa) => (todo && iguales(previa, nueva) ? previa : nueva))
      // si aparecen o desaparecen errores antes, se sigue mostrando el mismo (no el que quede en su número)
      const visto = todo ? ahora.current : undefined
      let suyo = pedido.current ? nueva.findIndex((h) => h.el === pedido.current) : -1
      if (suyo < 0 && visto) {
        const mismo = (h: Hallada) => h.el === visto.el && h.x.palabra === visto.x.palabra
        suyo = nueva.findIndex((h) => mismo(h) && h.x.inicio === visto.x.inicio)
        if (suyo < 0) suyo = nueva.findIndex(mismo)
      }
      pedido.current = null
      if (suyo >= 0) setIndice(suyo)
      if (todo && nueva.length > cerradoCon.current) setAbierto(true)
      if (todo && nueva.length < cerradoCon.current) cerradoCon.current = nueva.length
    }
    revisarYa.current = () => { memoria.clear(); revisar() }
    repasar.current = revisar
    const pronto = (ms: number) => {
      window.clearTimeout(espera)
      espera = window.setTimeout(() => { revisar(); if (todo) setSalto((n) => n + 1) }, ms)
    }
    const mirar = (e: Event) => {
      if (!revisable(e.target)) return
      if (!todo) {
        if (campo.current !== e.target) setLista([])
      } else if (e.type !== 'focusout') {
        if (ahora.current?.el !== e.target) pedido.current = e.target
        if (e.type === 'input') {
          enPausa = false
          window.clearTimeout(pausa)
          pausa = window.setTimeout(() => { enPausa = true; revisar() }, 1500)
        }
      }
      campo.current = e.target
      pronto(e.type === 'input' ? 350 : 100)
    }
    cargarCorrector().then((c) => { corrector = c; revisar(); if (vivo) setListo(true) }).catch(() => vivo && setFallo(true))
    const eventos = ['focusin', 'input', 'focusout'] as const
    for (const n of eventos) document.addEventListener(n, mirar, true)
    return () => {
      vivo = false
      window.clearTimeout(espera)
      window.clearTimeout(pausa)
      for (const n of eventos) document.removeEventListener(n, mirar, true)
    }
  }, [todo])

  const corregir = ({ el, x }: Hallada, nueva: string) => {
    if (!el.isConnected || !revisable(el)) return revisarYa.current()
    // si el texto cambió desde la revisión, se vuelve a revisar en vez de escribir en el sitio equivocado
    const fin = x.inicio + x.palabra.length
    const pegada = todo ? /[\p{L}\p{M}\d_]/u : /[p{L}p{M}d_]/u
    if (el.value.slice(x.inicio, fin) !== x.palabra || pegada.test(el.value.charAt(x.inicio - 1)) || pegada.test(el.value.charAt(fin))) return revisarYa.current()
    const valor = el.value.slice(0, x.inicio) + nueva + el.value.slice(fin)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set?.call(el, valor)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.focus()
    el.setSelectionRange(x.inicio + nueva.length, x.inicio + nueva.length) // el cursor queda tras la palabra cambiada
  }
  const ignorar = ({ x }: Hallada) => {
    ignoradas.current.add(x.palabra.toLocaleLowerCase('es'))
    revisarYa.current()
  }
  /** NOVEDAD:corrector-toda-el-acta — lleva al cuadro del error y deja la palabra marcada. */
  const ir = (i: number) => {
    const h = lista[(i + lista.length) % lista.length]
    setIndice(lista.indexOf(h))
    if (!h?.el.isConnected) return revisarYa.current()
    ahora.current = h
    setSalto((n) => n + 1)
    for (let d = h.el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
    h.el.scrollIntoView({ block: 'center' })
    h.el.focus({ preventScroll: true })
    h.el.setSelectionRange(h.x.inicio, h.x.inicio + h.x.palabra.length)
  }
  const cerrar = () => {
    if (!todo) return setLista([])
    cerradoCon.current = lista.length
    setAbierto(false)
  }
  const conPanel = todo && hayCampos && listo && !fallo
  // NOVEDAD:corrector-toda-el-acta: según el tamaño de la pantalla (web o app). Grande (1000 px de ancho y 600 de alto): panel a un lado; si no, barra.
  // en pantallas grandes el panel va a un lado y el acta se corre, para que no la tape
  useEffect(() => {
    if (!conPanel || !abierto) return
    document.body.classList.add('[@media(min-width:1000px)_and_(min-height:600px)]:pr-[19rem]')
    return () => document.body.classList.remove('[@media(min-width:1000px)_and_(min-height:600px)]:pr-[19rem]')
  }, [conPanel, abierto])
  // tocar un botón del corrector no le quita el cursor al campo (en el celular no se esconde el teclado)
  const quieto = (e: { preventDefault: () => void }) => e.preventDefault()
  const BOTON = 'min-h-[44px] min-w-[44px] rounded-lg border border-slate-400 bg-white px-3'

  return (
    <>
      {(hayCampos || fallo) && <p data-guia="acta-corrector" className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        {fallo ? 'El corrector de ortografía no se pudo cargar. Vuelve a abrir el acta.' : todo ? 'Corrector de ortografía activo: muestra los errores de todo el acta con sus sugerencias.' : 'Corrector de ortografía: si una palabra queda mal escrita, sale abajo con su corrección.'}
      </p>}
      <div aria-live="polite">
        {!todo && actual && (
          <section ref={panel} data-sin-corrector aria-label="Corrector de ortografía" className="fixed inset-x-2 bottom-36 z-40 max-h-[45vh] space-y-2 overflow-y-auto rounded-2xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg sm:inset-x-auto sm:right-4 sm:bottom-24 sm:w-96">
            <div className="flex items-center justify-between gap-2">
              <p className="break-words">Revisa: <span className="font-bold underline decoration-red-700 decoration-wavy">{actual.x.palabra}</span>{lista.length > 1 ? ` (y ${lista.length - 1} más)` : ''}</p>
              <button type="button" onPointerDown={quieto} onClick={cerrar} className="min-h-[44px] min-w-[44px] rounded-lg px-2 underline">Cerrar</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {actual.x.sugerencias.map((s) => (
                <button key={s} type="button" onPointerDown={quieto} onClick={() => corregir(actual, s)} aria-label={`Cambiar ${actual.x.palabra} por ${s}`} className="min-h-[44px] min-w-[44px] rounded-lg bg-sky-800 px-3 font-semibold text-white">{s}</button>
              ))}
              {!actual.x.sugerencias.length && <span className="self-center">Sin propuestas.</span>}
              <button type="button" onPointerDown={quieto} onClick={() => ignorar(actual)} aria-label={`Dejar ${actual.x.palabra} como está`} className={BOTON}>Dejar así</button>
            </div>
          </section>
        )}
      </div>
      {/* NOVEDAD:corrector-toda-el-acta — panel «Revisión», siempre activo mientras haya donde escribir */}
      {conPanel && !abierto && lista.length > 0 && (
        <button type="button" data-sin-corrector onPointerDown={quieto} onClick={() => { cerradoCon.current = 0; setAbierto(true) }} aria-label={`Ortografía: ${lista.length} por revisar`} className="fixed right-2 bottom-36 z-40 min-h-[44px] min-w-[44px] rounded-full border border-amber-400 bg-amber-50 px-3 text-sm font-semibold text-amber-950 shadow-md sm:right-4 sm:bottom-24">
          <span className="underline decoration-red-700 decoration-wavy">abc</span> {lista.length}
        </button>
      )}
      {/* en pantallas pequeñas: una sola línea, para no tapar el acta; sin errores no sale nada */}
      {conPanel && abierto && actual && (
        <section ref={barra} data-sin-corrector aria-label="Sugerencias de ortografía" className="fixed inset-x-2 bottom-36 z-40 flex items-center gap-1 rounded-xl border border-slate-300 bg-white p-1 text-sm text-slate-900 shadow-md sm:right-4 sm:bottom-24 sm:left-auto sm:w-[28rem] [@media(min-width:1000px)_and_(min-height:600px)]:hidden">
          <button type="button" onPointerDown={quieto} onClick={() => ir(posicion)} aria-label={`Cambiar «${actual.x.palabra}» a mano`} className="min-h-[44px] min-w-[44px] max-w-[35%] truncate px-1 font-semibold underline decoration-red-700 decoration-wavy">{actual.x.palabra}</button>
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {actual.x.sugerencias.map((s) => (
              <button key={s} type="button" onPointerDown={quieto} onClick={() => corregir(actual, s)} aria-label={`Cambiar ${actual.x.palabra} por ${s}`} className="min-h-[44px] min-w-[44px] shrink-0 rounded-lg bg-sky-50 px-3 font-semibold text-sky-900">{s}</button>
            ))}
            {!actual.x.sugerencias.length && <span className="self-center text-xs text-slate-600">Toca la palabra para cambiarla</span>}
          </div>
          {lista.length > 1 && <button type="button" onPointerDown={quieto} onClick={() => ir(posicion + 1)} aria-label={`Siguiente error (${posicion + 1} de ${lista.length})`} className="min-h-[44px] min-w-[44px] shrink-0 px-1 text-xs text-slate-600">{posicion + 1}/{lista.length} ›</button>}
          <button type="button" onPointerDown={quieto} onClick={cerrar} aria-label="Ocultar las sugerencias" className="min-h-[44px] min-w-[44px] shrink-0 text-lg text-slate-500">×</button>
        </section>
      )}
      {conPanel && abierto && (
        <section ref={panel} data-sin-corrector aria-label="Corrector de ortografía" className="fixed top-4 right-4 bottom-24 z-40 hidden w-72 flex-col gap-2 overflow-y-auto rounded-2xl border border-slate-300 bg-white p-3 text-sm text-slate-900 shadow-lg [@media(min-width:1000px)_and_(min-height:600px)]:flex">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-sky-900">Revisión · Ortografía</h3>
            <button type="button" onPointerDown={quieto} onClick={cerrar} aria-label="Cerrar la revisión" className="min-h-[44px] min-w-[44px] rounded-lg text-xl">×</button>
          </div>
          <p aria-live="polite" className="break-words text-xs text-slate-600">{actual ? `No está en el diccionario · ${posicion + 1} de ${lista.length} · en «${nombreDelCampo(actual.el)}»` : 'No hay errores de ortografía ✓'}</p>
          {actual && (
            <>
              <button type="button" onPointerDown={quieto} onClick={() => ir(posicion)} aria-label={`Ver «${actual.x.palabra}» en el acta`} className="min-h-[44px] break-words rounded-lg border border-slate-300 p-2 text-left"><Frase h={actual} /></button>
              <p className="text-xs text-slate-600">Sugerencias</p>
              {actual.x.sugerencias.length ? (
                <ul className="flex flex-col divide-y divide-slate-200 rounded-lg border border-slate-300">
                  {actual.x.sugerencias.map((s) => (
                    <li key={s}><button type="button" onPointerDown={quieto} onClick={() => corregir(actual, s)} aria-label={`Cambiar ${actual.x.palabra} por ${s}`} className="min-h-[44px] w-full px-3 text-left font-semibold text-sky-900 hover:bg-sky-50">{s}</button></li>
                  ))}
                </ul>
              ) : <p>Sin sugerencias: cámbiala a mano.</p>}
              <button type="button" onPointerDown={quieto} onClick={() => ir(posicion)} className={BOTON}>Cambiar a mano</button>
              {lista.length > 1 && (
                <div className="flex gap-2 border-t border-slate-200 pt-2">
                  <button type="button" onPointerDown={quieto} onClick={() => ir(posicion - 1)} className={BOTON}>Anterior</button>
                  <button type="button" onPointerDown={quieto} onClick={() => ir(posicion + 1)} className={BOTON}>Siguiente</button>
                </div>
              )}
            </>
          )}
          <p className="mt-auto border-t border-slate-200 pt-2 text-xs text-sky-900">Español (Colombia)</p>
        </section>
      )}
    </>
  )
}
