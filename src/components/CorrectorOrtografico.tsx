import { useEffect, useRef, useState } from 'react'
import { NOMBRES_MUNICIPIOS } from '../../shared/municipios.js'
import { crearCorrector } from '../../shared/ortografia.js'

// NOVEDAD:actas-corrector-ortografico — mientras se escribe en un acta, las palabras mal escritas salen abajo con su corrección.
// Se engancha a los campos de texto de la pantalla abierta; nunca cambia nada sin que la persona toque la propuesta.

type Campo = HTMLInputElement | HTMLTextAreaElement
type Corrector = ReturnType<typeof crearCorrector>
type Falla = ReturnType<Corrector['revisar']>[number]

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

export default function CorrectorOrtografico() {
  const [errores, setErrores] = useState<Falla[]>([])
  const [fallo, setFallo] = useState(false)
  const campo = useRef<Campo | null>(null)
  const ignoradas = useRef(new Set<string>())
  const [hayCampos, setHayCampos] = useState(false) // el aviso solo sale si en la pantalla se puede escribir
  const revisarYa = useRef<() => void>(() => {})
  const panel = useRef<HTMLElement | null>(null)
  useEffect(() => {
    let espera = 0
    const mirar = () => {
      window.clearTimeout(espera)
      espera = window.setTimeout(() => {
        setHayCampos([...document.querySelectorAll('textarea, input')].some(revisable))
        if (campo.current && (!campo.current.isConnected || !revisable(campo.current))) setErrores([])
      }, 150)
    }
    const cambios = new MutationObserver(mirar)
    cambios.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'readonly'] })
    mirar()
    return () => { cambios.disconnect(); window.clearTimeout(espera) }
  }, [])
  const actual = errores[0] // de uno en uno: el recuadro queda bajito y no tapa la pantalla

  // si el recuadro quedaría encima de lo que se escribe, la página sube lo justo
  useEffect(() => {
    const el = campo.current
    if (!actual || !panel.current || !el?.isConnected) return
    const tapa = el.getBoundingClientRect().bottom + 8 - panel.current.getBoundingClientRect().top
    const lado = el.getBoundingClientRect().right <= panel.current.getBoundingClientRect().left
    if (tapa > 0 && !lado) window.scrollBy({ top: Math.min(tapa, Math.max(0, el.getBoundingClientRect().top - 130)) })
  }, [actual])

  useEffect(() => {
    let vivo = true
    let espera = 0
    let corrector: Corrector | null = null
    const revisar = () => {
      const el = campo.current
      if (!vivo || !corrector) return
      if (!el?.isConnected || !revisable(el)) return setErrores([])
      const escribiendo = document.activeElement === el ? (el.selectionStart ?? -1) : -1
      setErrores(corrector.revisar(el.value, { escribiendo, ignoradas: ignoradas.current }))
    }
    revisarYa.current = revisar
    const pronto = (ms: number) => {
      window.clearTimeout(espera)
      espera = window.setTimeout(revisar, ms)
    }
    const mirar = (e: Event) => {
      if (!revisable(e.target)) return
      if (campo.current !== e.target) setErrores([])
      campo.current = e.target
      pronto(e.type === 'input' ? 350 : 100)
    }
    cargarCorrector().then((c) => { corrector = c; revisar() }).catch(() => vivo && setFallo(true))
    const eventos = ['focusin', 'input', 'focusout'] as const
    for (const n of eventos) document.addEventListener(n, mirar, true)
    return () => {
      vivo = false
      window.clearTimeout(espera)
      for (const n of eventos) document.removeEventListener(n, mirar, true)
    }
  }, [])

  const corregir = (x: Falla, nueva: string) => {
    const el = campo.current
    if (!el?.isConnected || !revisable(el)) return setErrores([])
    // si el texto cambió desde la revisión, se vuelve a revisar en vez de escribir en el sitio equivocado
    const fin = x.inicio + x.palabra.length
    const pegada = /[p{L}p{M}d_]/u
    if (el.value.slice(x.inicio, fin) !== x.palabra || pegada.test(el.value.charAt(x.inicio - 1)) || pegada.test(el.value.charAt(fin))) return revisarYa.current()
    const valor = el.value.slice(0, x.inicio) + nueva + el.value.slice(x.inicio + x.palabra.length)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set?.call(el, valor)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.focus()
    el.setSelectionRange(x.inicio + nueva.length, x.inicio + nueva.length) // el cursor queda tras la palabra cambiada
  }
  const ignorar = (x: Falla) => {
    ignoradas.current.add(x.palabra.toLocaleLowerCase('es'))
    revisarYa.current()
  }
  // tocar un botón del corrector no le quita el cursor al campo (en el celular no se esconde el teclado)
  const quieto = (e: { preventDefault: () => void }) => e.preventDefault()

  return (
    <>
      {(hayCampos || fallo) && <p data-guia="acta-corrector" className="mb-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        {fallo ? 'El corrector de ortografía no se pudo cargar. Vuelve a abrir el acta.' : 'Corrector de ortografía: si una palabra queda mal escrita, sale abajo con su corrección.'}
      </p>}
      <div aria-live="polite">
        {actual && (
          <section ref={panel} data-sin-corrector aria-label="Corrector de ortografía" className="fixed inset-x-2 bottom-36 z-40 max-h-[45vh] space-y-2 overflow-y-auto rounded-2xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 shadow-lg sm:inset-x-auto sm:right-4 sm:bottom-24 sm:w-96">
            <div className="flex items-center justify-between gap-2">
              <p className="break-words">Revisa: <span className="font-bold underline decoration-red-700 decoration-wavy">{actual.palabra}</span>{errores.length > 1 ? ` (y ${errores.length - 1} más)` : ''}</p>
              <button type="button" onPointerDown={quieto} onClick={() => setErrores([])} className="min-h-[44px] min-w-[44px] rounded-lg px-2 underline">Cerrar</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {actual.sugerencias.map((s) => (
                <button key={s} type="button" onPointerDown={quieto} onClick={() => corregir(actual, s)} aria-label={`Cambiar ${actual.palabra} por ${s}`} className="min-h-[44px] min-w-[44px] rounded-lg bg-sky-800 px-3 font-semibold text-white">{s}</button>
              ))}
              {!actual.sugerencias.length && <span className="self-center">Sin propuestas.</span>}
              <button type="button" onPointerDown={quieto} onClick={() => ignorar(actual)} aria-label={`Dejar ${actual.palabra} como está`} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-400 bg-white px-3">Dejar así</button>
            </div>
          </section>
        )}
      </div>
    </>
  )
}
