// NOVEDAD:contratos-carga — piezas puras de la pantalla de carga: tandas, edición de una ficha en la vista previa y su paso a lo que pide el servidor.
import { MENSAJE_FRAGMENTADO, MENSAJE_ILEGIBLE, MENSAJE_NO_ES_CONTRATO } from './analizar.js'
import { MAX_FILAS, validarFicha } from './validar.js'

/** Parte una lista en tandas (por defecto de 5, lo máximo que acepta el servidor por envío). */
export function particionar(lista, n = MAX_FILAS) {
  const t = Math.max(1, Math.floor(n))
  const out = []
  for (let i = 0; i < lista.length; i += t) out.push(lista.slice(i, i + t))
  return out
}

/** El mensaje que se le muestra a la persona cuando el servidor no pudo leer el contrato. */
export function mensajeDeAnalisis(r) {
  if (!r || r.ok) return ''
  if (r.ilegible) return MENSAJE_ILEGIBLE
  if (r.fragmentado) return MENSAJE_FRAGMENTADO
  return typeof r.motivo === 'string' && r.motivo ? r.motivo : MENSAJE_NO_ES_CONTRATO
}

const NUMERICOS = ['plazoMeses', 'plazoDias', 'valorTotal', 'mensualidad', 'baseFraccion']

/** Los campos leídos → lo que se edita en pantalla (todo texto; las obligaciones, una por renglón). */
export function editableDe(campos) {
  const e = {}
  for (const [k, v] of Object.entries(campos ?? {})) {
    if (k === 'obligaciones') e.obligaciones = Array.isArray(v) ? v.join('\n') : ''
    else e[k] = v === null || v === undefined ? '' : String(v)
  }
  return e
}

/** Lo editado en pantalla → la fila que valida y guarda el servidor (números como números; el componente elegido). */
export function aFila(ed, componenteId) {
  const f = { ...ed }
  for (const k of NUMERICOS) {
    const t = String(ed[k] ?? '').trim()
    f[k] = t === '' ? null : /^\d{1,15}$/.test(t) ? Number(t) : t
  }
  f.obligaciones = String(ed.obligaciones ?? '').split(/\n+/).map((x) => x.trim()).filter(Boolean)
  f.componenteId = componenteId === '' || componenteId === undefined ? null : componenteId
  return f
}

/** Errores de una ficha editada (la misma revisión del servidor, para avisar antes de enviar). */
export const erroresDe = (ed) => validarFicha(aFila(ed, null)).errores

/** Los 5 de cada tanda, con el índice que les corresponde en la lista completa. */
export const tandas = (indices, n = MAX_FILAS) => particionar(indices, n)

/** Lo máximo de PDF por tanda de carga (carpeta, ZIP o sueltos; cuenta los PDF resultantes, también los de dentro de un ZIP). UN solo sitio. */
export const MAX_PDF_TANDA = 30

/**
 * ¿Cabe lo nuevo en la tanda? `yaElegidos` = los PDF que ya están en la tanda; `nuevos` = los que se acaban de elegir.
 * Si se pasa, no se acepta NINGUNO de los nuevos (lo ya elegido queda como estaba) y se da el aviso en español.
 */
export function revisarTanda(yaElegidos, nuevos, max = MAX_PDF_TANDA) {
  const antes = Math.max(0, Math.floor(yaElegidos) || 0)
  const nuevo = Math.max(0, Math.floor(nuevos) || 0)
  const total = antes + nuevo
  if (total <= max) return { ok: true, total, max, mensaje: '' }
  const eleg = antes ? `Ya tienes ${antes} y elegiste ${nuevo} más (${total} en total)` : `Elegiste ${nuevo} PDF`
  return { ok: false, total, max, mensaje: `${eleg}, y el máximo por tanda es ${max}. No se agregó ninguno. Carga los contratos en tandas: primero hasta ${max}, y cuando termines elige el resto.` }
}

/** ¿Se puede quitar este PDF de la tanda? No si se está leyendo ni si ya se guardó. */
export const puedeQuitar = (it) => !!it && it.estado !== 'leyendo' && it.res?.estado !== 'creado' && it.res?.estado !== 'ya-existia'

/** La tanda sin ese PDF (si no se puede quitar, queda igual). El contador «En esta tanda: N de 30» sale de lo que queda. */
export function quitar(lista, id) {
  const it = lista.find((x) => x.id === id)
  return puedeQuitar(it) ? lista.filter((x) => x.id !== id) : lista
}

/** «Empezar otra tanda»: el estado limpio de la carga (sin PDF, sin avisos, sin aviso de límite). */
export function reiniciar() {
  return { items: [], avisos: [], limite: '', errorGuardar: '', progreso: '' }
}

/** Una página de una lista: { items, pagina (ajustada al rango), paginas, total }. */
export function pagina(lista, n = 1, tam = 10) {
  const t = Math.max(1, Math.floor(tam) || 10)
  const total = lista.length
  const paginas = Math.max(1, Math.ceil(total / t))
  const p = Math.min(paginas, Math.max(1, Math.floor(n) || 1))
  return { items: lista.slice((p - 1) * t, p * t), pagina: p, paginas, total }
}

/** Los avisos (en español) de lo que se dejó de lado al abrir un ZIP. */
export function avisosDeZip(nombre, z, maxMb = 30) {
  const out = []
  const s = (n, uno, varios) => (n === 1 ? uno : varios)
  if (z.cifradas) out.push(`El ZIP «${nombre}» trae ${z.cifradas} PDF con contraseña: no se pueden leer.`)
  if (z.grandes) out.push(`${z.grandes} PDF del ZIP «${nombre}» pesan más de ${maxMb} MB y no se leyeron.`)
  if (z.noLegibles) out.push(`${z.noLegibles} PDF del ZIP «${nombre}» usan una compresión que no se puede abrir.`)
  if (z.ignoradas) out.push(`${z.ignoradas} ${s(z.ignoradas, 'archivo del ZIP se ignoró', 'archivos del ZIP se ignoraron')} por su nombre o ruta.`)
  return out
}
