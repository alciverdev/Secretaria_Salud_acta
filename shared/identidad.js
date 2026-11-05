// Reglas de la validación de identidad que comparten la pantalla y el servidor.

/** Cédula de ciudadanía colombiana: solo números, de 6 a 10 cifras. */
export const CEDULA_OK = /^[1-9]\d{5,9}$/
export const limpiarCedula = (v) => String(v ?? '').replace(/\D/g, '')

/** Reglas de la contraseña nueva: se muestran una por una mientras la persona escribe. */
export const REGLAS_CLAVE = [
  { id: 'largo', texto: 'Mínimo 8 caracteres', cumple: (c) => c.length >= 8 },
  { id: 'mayuscula', texto: 'Una letra mayúscula', cumple: (c) => /\p{Lu}/u.test(c) },
  { id: 'minuscula', texto: 'Una letra minúscula', cumple: (c) => /\p{Ll}/u.test(c) },
  { id: 'numero', texto: 'Un número', cumple: (c) => /\d/.test(c) },
  { id: 'especial', texto: 'Un carácter especial (!@#$%…)', cumple: (c) => /[^\p{L}\d\s]/u.test(c) },
]
export const claveSegura = (c) => REGLAS_CLAVE.every((r) => r.cumple(String(c ?? '')))

export const CORREO_OK = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/

/**
 * Comparación de rostros: distancia entre las huellas faciales (0 = idénticas). Con fotos de cédula viejas las facciones cambian
 * (edad, peso, barba, gafas), por eso el umbral es tolerante y lo dudoso no se rechaza: pasa a revisión del administrador.
 *   ≤ MISMA_PERSONA  → se da por verificada (si además el número de la cédula coincide y el fondo es blanco)
 *   > MISMA_PERSONA  → en revisión
 */
export const MISMA_PERSONA = 0.55
export const distancia = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return null
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2
  return Math.sqrt(s)
}

/** Estados de la validación (orden del recorrido). */
export const ESTADOS = {
  pendiente: 'Sin validar',
  correo: 'Falta confirmar el correo',
  cedula: 'Falta la cédula',
  foto: 'Falta la foto',
  en_revision: 'En revisión',
  verificada: 'Verificada',
  rechazada: 'Rechazada',
}
