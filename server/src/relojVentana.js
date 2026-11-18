import { hoyColombia } from './activacion.js'

// NOVEDAD:contratos-pagos-marcados — la fecha de «hoy» (Colombia) que usa la ventana de marcado y la fecha de pago real. Es la de siempre; las pruebas pueden fijarla para simular el reloj.
let fijo = null
export const fijarHoyVentana = (f) => {
  fijo = typeof f === 'string' ? f : null
}
export const hoyVentana = () => fijo ?? hoyColombia()
