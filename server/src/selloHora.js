import crypto from 'node:crypto'

// NOVEDAD:sin-senal-actas — la hora del servidor, firmada para una persona. El teléfono la guarda y cuenta el tiempo desde ella: así la fecha
// de lo hecho sin señal no depende solo de lo que diga el reloj del teléfono.

const firma = (userId, t) => {
  const clave = process.env.JWT_SECRET || ''
  if (clave.length < 32) throw new Error('Falta JWT_SECRET')
  return crypto.createHmac('sha256', clave).update(`hora|${userId}|${t}`).digest('base64url')
}

export const sellar = (userId, t = Date.now()) => `${t}.${firma(userId, t)}`

/** La hora (ms) que el servidor firmó para esa persona, o null. */
export function horaDelSello(userId, sello) {
  if (typeof sello !== 'string' || sello.length > 100) return null
  const [t, mac, ...resto] = sello.split('.')
  if (resto.length || !/^\d{12,15}$/.test(t ?? '') || !mac) return null
  const esperada = Buffer.from(firma(userId, Number(t)))
  const dada = Buffer.from(mac)
  return esperada.length === dada.length && crypto.timingSafeEqual(esperada, dada) ? Number(t) : null
}
