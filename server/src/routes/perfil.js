import { Router } from 'express'
import { cifrar, descifrar } from '../archivos.js'
import { requireAuth } from '../auth.js'
import { actualizarUsuario, borrarArchivo, guardarArchivo, leerArchivo } from '../datos.js'
import { requireNovedad, sinArchivo } from '../guardNovedad.js'
import { HttpError, hasDevKey } from '../security.js'
import { imagenSana } from '../imagenes.js'
import { novedadAprobada } from '../../../shared/control.js'
import { readContent } from '../store.js'

// Mi firma (novedad «firma-usuario»): cada funcionario guarda su firma —dibujada en pantalla o cargada como imagen— y los datos con que
// firma las actas (documento, cargo, institución). La firma se pone sola en las actas que finaliza.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('firma-usuario'), requireAuth)

const corto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
// «Perfil completo y foto de perfil»: firma, documento, cargo e institución obligatorios para crear actas; y una foto de perfil propia
export const perfilCompletoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'perfil-completo')
const INSTITUCION = 'Secretaría de Salud Departamental del Cesar'
/** Los datos con que firma (los mismos que ve en Mi firma: el documento sale de la cédula validada si no lo escribió). */
export const datosDe = (u) => {
  const p = u.perfil ?? {}
  return { documento: p.documento || (u.identidad === 'verificada' ? u.usuario : ''), cargo: p.cargo || '', institucion: p.institucion || INSTITUCION }
}
/** Lo que le falta de Mi firma para poder crear actas (vacío si está completo). */
export async function faltaPerfil(u) {
  const d = datosDe(u)
  const falta = []
  if (!(await leerArchivo(u.id, 'firma'))) falta.push('tu firma')
  if (!d.documento) falta.push('documento de identidad')
  if (!d.cargo) falta.push('cargo')
  if (!d.institucion) falta.push('institución')
  return falta
}

router.get('/', h(async (req, res) => {
  res.json({ perfil: datosDe(req.user), tieneFirma: Boolean(await leerArchivo(req.user.id, 'firma')), ...((await perfilCompletoActivo(req)) ? { obligatorio: true, tieneFoto: Boolean(await leerArchivo(req.user.id, 'avatar')) } : {}) })
}))

// { documento, cargo, institucion }
router.put('/', h(async (req, res) => {
  const b = req.body ?? {}
  const perfil = { documento: corto(b.documento, 30), cargo: corto(b.cargo, 80), institucion: corto(b.institucion, 120) }
  if (await perfilCompletoActivo(req)) {
    const vacios = [['documento', 'el documento de identidad'], ['cargo', 'el cargo'], ['institucion', 'la institución']].filter(([k]) => !perfil[k]).map(([, t]) => t)
    if (vacios.length) throw new HttpError(400, `Escribe ${vacios.join(', ')}: son obligatorios para firmar las actas.`)
  }
  await actualizarUsuario(req.user.id, { perfil })
  res.json({ perfil })
}))

router.get('/firma', h(async (req, res) => {
  const a = await leerArchivo(req.user.id, 'firma')
  if (!a) return sinArchivo(req, res) // NOVEDAD:consola-limpia
  res.set('Cache-Control', 'private, no-store').type(a.mime).send(descifrar(a.datos))
}))

// { imagen: 'data:image/png;base64,…' } (dibujada o cargada; máximo 400 KB)
router.put('/firma', h(async (req, res) => {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.imagen ?? ''))
  if (!m) throw new HttpError(400, 'La firma debe ser una imagen PNG o JPG.')
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 400 * 1024) throw new HttpError(413, 'La imagen de la firma pesa más de 400 KB.')
  if (!imagenSana(buf)) throw new HttpError(400, 'La imagen de la firma está dañada. Dibújala de nuevo o carga otra.')
  await guardarArchivo(req.user.id, 'firma', `image/${m[1]}`, cifrar(buf))
  res.json({ ok: true })
}))

router.delete('/firma', h(async (req, res) => {
  await borrarArchivo(req.user.id, 'firma', { por: req.user.id })
  res.status(204).end()
}))

// ---- foto de perfil (aparte de la de la validación de identidad, que se guarda tal cual como prueba)
router.get('/foto', h(async (req, res) => {
  const a = (await perfilCompletoActivo(req)) ? await leerArchivo(req.user.id, 'avatar') : null
  if (!a) return sinArchivo(req, res) // NOVEDAD:consola-limpia (204 con ella; 404 como siempre sin ella)
  res.set('Cache-Control', 'private, no-store').type(a.mime).send(descifrar(a.datos))
}))

// { imagen: 'data:image/jpeg;base64,…' } (la app la recorta y la achica; máximo 400 KB)
router.put('/foto', h(async (req, res) => {
  if (!(await perfilCompletoActivo(req))) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.imagen ?? ''))
  if (!m) throw new HttpError(400, 'La foto debe ser una imagen JPG o PNG.')
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 400 * 1024) throw new HttpError(413, 'La foto pesa más de 400 KB.')
  if (!imagenSana(buf)) throw new HttpError(400, 'La foto está dañada. Elige otra.')
  await guardarArchivo(req.user.id, 'avatar', `image/${m[1]}`, cifrar(buf))
  res.json({ ok: true })
}))

// vuelve a la foto de la validación (la propia queda en la papelera por el borrado lógico)
router.delete('/foto', h(async (req, res) => {
  if (!(await perfilCompletoActivo(req))) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
  await borrarArchivo(req.user.id, 'avatar', { por: req.user.id })
  res.status(204).end()
}))

/** La firma guardada de una persona como data URL (para ponerla en el acta), o null. */
export async function firmaDe(userId) {
  const a = await leerArchivo(userId, 'firma')
  if (!a || !a.datos.length) return null
  try {
    return `data:${a.mime};base64,${descifrar(a.datos).toString('base64')}`
  } catch {
    return null
  }
}

export default router
