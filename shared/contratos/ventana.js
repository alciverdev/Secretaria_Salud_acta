// NOVEDAD:contratos-pagos-marcados — la ventana de marcado: los pagos de un mes se marcan como pagados del día 1 al 10 del mes SIGUIENTE (en octubre, en sus primeros 10 días, se marca septiembre).
// El mes de un pago es el de su fecha de fin (`hasta`): el pago unido de octubre se marca en noviembre. Todo se cuenta con el calendario de Colombia (America/Bogota).
// ÚNICO SITIO donde se cambian los días: más adelante habrá un permiso para editar tiempos y leerá estas constantes. Solo funciones PURAS (sin reloj propio: la fecha de hoy se recibe).
import { fechaIsoValida } from './normalizar.js'

export const VENTANA_MARCADO = { desde: 1, hasta: 10 } // días del mes siguiente al del pago
export const ZONA_VENTANA = 'America/Bogota'

const dos = (n) => String(n).padStart(2, '0')
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`

/** La fecha de hoy (AAAA-MM-DD) en Colombia. `ahora` solo para pruebas. */
export const hoyEnBogota = (ahora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_VENTANA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)

/**
 * La ventana de un pago. hasta = fecha de fin del pago (AAAA-MM-DD); hoy = AAAA-MM-DD de Colombia.
 * → { abierta, abre, cierra, fechaSugerida, mensaje } (mensaje explica la ventana; con la ventana abierta dice hasta cuándo). Nunca lanza.
 */
export function ventanaDePago({ hasta, hoy }) {
  if (!fechaIsoValida(hasta ?? '') || !fechaIsoValida(hoy ?? '')) return { abierta: false, abre: '', cierra: '', fechaSugerida: '', mensaje: 'Este pago no tiene fecha de fin: no se puede saber cuándo se marca.' }
  let y = Number(hasta.slice(0, 4))
  let m = Number(hasta.slice(5, 7)) + 1
  if (m === 13) [y, m] = [y + 1, 1]
  const abre = `${y}-${dos(m)}-${dos(VENTANA_MARCADO.desde)}`
  const cierra = `${y}-${dos(m)}-${dos(VENTANA_MARCADO.hasta)}`
  const abierta = hoy >= abre && hoy <= cierra
  const regla = `Los pagos de un mes se marcan del día ${VENTANA_MARCADO.desde} al ${VENTANA_MARCADO.hasta} del mes siguiente`
  const mensaje = abierta
    ? `${regla}: este se puede marcar hasta el ${dmy(cierra)}.`
    : hoy < abre
      ? `${regla}: este pago se marca del ${dmy(abre)} al ${dmy(cierra)}. Todavía no se puede marcar.`
      : `${regla}: la ventana de este pago cerró el ${dmy(cierra)}. Solo el administrador general puede marcarlo o quitarle la marca ahora.`
  return { abierta, abre, cierra, fechaSugerida: hoy < cierra ? hoy : cierra, mensaje }
}
