import crypto from 'node:crypto'

// NOVEDAD:contratos-pagos-marcados — la REFERENCIA de un pago: una huella corta de la composición que la persona ve al confirmar (las filas guardadas que lo forman, su periodo, su valor y su reparto por RP).
// La ficha la manda con cada pago y el servidor la compara, con el contrato ya bloqueado, antes de marcar: si el pago cambió (otra adición, una corrección) no se marca nada y se pide revisar. No incluye si está
// pagado ni quién lo marcó (marcar no cambia la composición), y no es secreta: solo detecta que lo mostrado ya no es lo que hay.
const clave = (x) => (typeof x === 'number' ? x : String(x ?? ''))
/** La huella (24 caracteres hexadecimales) de un pago tal como se lee (con `ids`, `desde`, `hasta`, `valor` y `reparto`). */
export function referenciaDePago(p) {
  const ids = [...(Array.isArray(p?.ids) ? p.ids : [])].sort((a, b) => a - b)
  const reparto = (Array.isArray(p?.reparto) ? p.reparto : []).map((r) => [clave(r.rp), clave(r.valor), clave(r.dias), Boolean(r.adicion)])
  return crypto.createHash('sha256').update(JSON.stringify([clave(p?.item), ids, clave(p?.desde), clave(p?.hasta), clave(p?.valor), reparto])).digest('hex').slice(0, 24)
}
