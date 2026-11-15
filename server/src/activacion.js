import crypto from 'node:crypto'
import { actualizarUsuario, vigenciaDeCuenta } from './datos.js'
import { configCorreo } from './correo.js'
import { novedadActiva } from './novedadCache.js'

// NOVEDAD:primer-ingreso-cedula — piezas compartidas del enlace de primer ingreso (las usan el contrato, la página pública y el inicio de sesión).

export const DIAS_ENLACE = 7
export const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')
/** Un enlace nuevo: ≥ 32 bytes al azar. Solo se guarda su hash (sha). */
export const nuevoToken = () => crypto.randomBytes(32).toString('base64url')
/** ¿Tiene la forma de un enlace nuestro? (lo demás ni se consulta: se responde igual que uno inválido) */
export const tokenConForma = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t)

/** Hoy en Colombia, AAAA-MM-DD (las fechas del acta son de Colombia). */
export const hoyColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
export const fechaLarga = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f)) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '')

export const MENSAJE_ANTES = (inicio) => `Tu contrato empieza el ${fechaLarga(inicio)}. Podrás activar tu cuenta desde ese día con este mismo enlace.`
export const MENSAJE_DESPUES = (fin) => `Tu contrato terminó el ${fechaLarga(fin)}, así que esta cuenta ya no se puede activar. Habla con quien administra tu contrato.`
export const MENSAJE_VENCIDA = (fin) => `Tu contrato terminó el ${fechaLarga(fin)}, por eso tu cuenta quedó desactivada. Habla con quien administra tu contrato.`

/** ¿Hay forma de mandar correos? (la cuenta configurada, las variables, o el modo de pruebas) */
export async function correoListo() {
  return Boolean(process.env.CORREO_SIMULADO || (await configCorreo()))
}

/**
 * Al vencer la fecha de fin del acta la cuenta se desactiva (nunca se borra). Solo mira a las cuentas activadas por este enlace (acceso 'activa') y solo
 * con la novedad aprobada: para todas las demás no hace nada. Devuelve la fecha de fin si la cuenta venció (y la deja desactivada), si no null. Nunca lanza.
 */
export async function cuentaVencida(u) {
  try {
    if (u?.acceso !== 'activa' || !(await novedadActiva('primer-ingreso-cedula'))) return null
    const { fin } = await vigenciaDeCuenta(u.id)
    if (!fin || hoyColombia() <= fin) return null
    // NOVEDAD:contratos-adiciones: el sistema deja su marca (la fecha) para distinguir esta desactivación de la que hace una persona a mano; sin la novedad, como siempre
    if (u.activo) await actualizarUsuario(u.id, (await novedadActiva('contratos-adiciones')) ? { activo: false, desactivada_por_vencimiento: fin } : { activo: false })
    return fin
  } catch (err) {
    console.error('vigencia', err?.message)
    return null
  }
}
