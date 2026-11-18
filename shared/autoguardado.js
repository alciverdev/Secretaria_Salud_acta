// Novedad «autoguardado-reintento»: cómo distinguir un fallo de conectividad (se reintenta solo) de un rechazo del servidor (no se reintenta a ciegas).
// Solo funciones puras, sin dependencias.

/** 'conexion' si no hubo respuesta (red caída, estado 0) o el servidor/pasarela no estaba disponible (502, 503, 504); 'rechazo' si el servidor contestó que no (400, 409, 413, 422…). */
export function clasificarFallo(e) {
  const s = Number(e && e.status)
  if (!s || s === 502 || s === 503 || s === 504) return 'conexion'
  return 'rechazo'
}

/** Milisegundos de espera antes del reintento número n (0, 1, 2…): 2 s, 4 s, 8 s… hasta 30 s. */
export function esperaReintento(n) {
  const i = Math.max(0, Math.min(10, Math.floor(Number(n) || 0)))
  return Math.min(30000, 2000 * 2 ** i)
}

/** El motivo real que dio el servidor, acotado a 200 caracteres; sin motivo, un texto claro en español. */
export function motivoRechazo(e) {
  const m = e && typeof e.message === 'string' ? e.message.trim() : ''
  return m ? m.slice(0, 200) : 'El servidor no aceptó los cambios.'
}

/** El texto que se muestra junto al acta según el estado del guardado (solo con la novedad aprobada). */
export function textoGuardado(estado, motivo) {
  if (estado === 'sinconexion') return 'Sin conexión, se guardará solo cuando vuelva'
  if (estado === 'rechazado') return `No se pudo guardar: ${motivo || 'El servidor no aceptó los cambios.'} Corrige y se guardará de nuevo.`
  return null
}
