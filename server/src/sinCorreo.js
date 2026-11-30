// NOVEDAD:historial-sin-correo — con ella ningún registro NUEVO del Historial guarda una dirección completa, venga en el campo que venga
// (acción, motivo, nombre, usuario, texto de búsqueda, detalle completo). Lo ya guardado no se toca.
export const NOVEDAD_SIN_CORREO = 'historial-sin-correo'
const MAX_NIVEL = 12

const tapado = (s) => (s ? s[0] + '*'.repeat(Math.min(Math.max(s.length - 1, 1), 6)) : s)
/** Cada dirección dentro de un texto: lo de antes de cada «@» queda tapado (p******@ejemplo.com). Por trozos: no se atasca con textos largos.
 * El trozo solo se corta en lo que no va pegado antes del «@»: signos como / = ' { | } sí valen en esa parte. */
export const taparEnTexto = (t) =>
  typeof t !== 'string' || !t.includes('@')
    ? t
    : t.replace(/[^\s«»"<>(),;:·[\]]+/g, (x) => {
        const partes = x.split('@')
        return partes.map((p, i) => (i < partes.length - 1 ? tapado(p) : p)).join('@')
      })

/** Copia con todos los textos (y nombres de campo) tapados. Lo desmesuradamente anidado no se copia. */
export function sinCorreos(v, nivel = 0) {
  if (typeof v === 'string') return taparEnTexto(v)
  if (!v || typeof v !== 'object' || v instanceof Date) return v
  if (nivel >= MAX_NIVEL) return '[datos]'
  if (Array.isArray(v)) return v.map((x) => sinCorreos(x, nivel + 1))
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [taparEnTexto(k), sinCorreos(x, nivel + 1)]))
}
