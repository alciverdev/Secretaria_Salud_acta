import { CORREO_OK } from './identidad.js'

// NOVEDAD:acta-correo-varios — destinatarios del acta por correo (varios, como el campo «Para» de Gmail). Lo comparten la pantalla y el servidor.

export const MAX_DESTINATARIOS = 5
export const MAX_LARGO_CORREO = 254

/** Parte lo escrito o pegado en direcciones. Con `espacios`, también separa por espacios y saltos de línea (la pantalla); el servidor no lo hace, para ver los saltos. */
export function separarDirecciones(texto, { espacios = false } = {}) {
  const partes = String(texto ?? '').split(espacios ? /[\s,;]+/ : /[,;]+/)
  return partes.map((p) => p.replace(/^<|>$/g, '').trim()).filter(Boolean)
}

/** Por qué esa dirección no sirve (o null si sirve). */
export function motivoInvalido(dir) {
  const d = String(dir ?? '')
  if (/[\r\n]/.test(d) || d.includes('\0')) return 'No puede tener saltos de línea.'
  if (d.length > MAX_LARGO_CORREO) return 'Es demasiado larga.'
  if (/[\s<>"(),;:\\]/.test(d) || [...d].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) return 'Tiene caracteres que no se permiten.'
  if (!d.includes('@')) return 'Le falta la @.'
  if (!CORREO_OK.test(d)) return 'No parece una dirección válida (ejemplo: nombre@correo.com).'
  return null
}

/** Quita repetidas (sin distinguir mayúsculas) y pone todo en minúsculas. */
export function sinRepetidas(lista) {
  const vistas = new Set()
  const salida = []
  for (const d of lista) {
    const k = String(d).toLowerCase()
    if (!vistas.has(k)) {
      vistas.add(k)
      salida.push(k)
    }
  }
  return salida
}

/** Para editar una etiqueta como en Gmail: la saca de la lista y devuelve su texto para el campo. Sin ella, el tope de destinatarios no se ve afectado mientras se edita. */
export function quitarParaEditar(lista, i) {
  const l = Array.isArray(lista) ? lista : []
  if (!Number.isInteger(i) || i < 0 || i >= l.length) return { resto: [...l], texto: '' }
  return { resto: l.filter((_, j) => j !== i), texto: String(l[i]) }
}

/** Al pulsar «Enviar» con texto a medio escribir: suma ese texto a la lista y dice si se puede enviar (error vacío) o qué falla. */
export function resolverEnvio(lista, texto) {
  const l = [...(Array.isArray(lista) ? lista : [])]
  for (const n of separarDirecciones(texto, { espacios: true })) {
    if (l.some((x) => x.toLowerCase() === n.toLowerCase())) return { lista: l, error: `${n} ya está en la lista.` }
    if (l.length >= MAX_DESTINATARIOS) return { lista: l, error: `Máximo ${MAX_DESTINATARIOS} destinatarios.` }
    l.push(n)
  }
  const mala = l.find((d) => motivoInvalido(d))
  if (mala) return { lista: l, error: `${mala}: ${motivoInvalido(mala)}` }
  if (!l.length) return { lista: l, error: 'Escribe al menos un correo.' }
  return { lista: l, error: '' }
}
