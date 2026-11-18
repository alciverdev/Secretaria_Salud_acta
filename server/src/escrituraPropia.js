// NOVEDAD:seguridad-ronda-1 — lo que la propia persona escribe (datos, archivos, clave) no repone nada en una cuenta a la que ya se le borraron los datos personales: con la ronda aprobada el cambio
// es condicional (en Postgres, en la misma transacción que bloquea la fila de la cuenta; con archivo, en la misma lectura y escritura) y, si el borrado ganó, responde 409. Sin la ronda, todo igual que antes.
import { actualizarUsuario, guardarArchivo } from './datos.js'
import { rondaActiva } from './rondaSeguridad.js'
import { HttpError } from './security.js'

const MSJ_BORRADA = 'A esta cuenta ya se le borraron los datos personales: no se puede guardar nada nuevo.'

export async function actualizarPropio(req, id, patch) {
  if (!(await rondaActiva(req))) return actualizarUsuario(id, patch)
  const n = await actualizarUsuario(id, patch, { sinBorradas: true })
  if (!n) throw new HttpError(409, MSJ_BORRADA, { code: 'CUENTA_BORRADA' })
  return n
}

export async function guardarPropio(req, id, tipo, mime, datos) {
  const ronda = await rondaActiva(req)
  if (!(await guardarArchivo(id, tipo, mime, datos, ronda ? { sinBorradas: true } : {}))) throw new HttpError(409, MSJ_BORRADA, { code: 'CUENTA_BORRADA' })
}
