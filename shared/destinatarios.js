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
