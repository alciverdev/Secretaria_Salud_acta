import { Router } from 'express'
import { cifrar, descifrar } from '../archivos.js'
import { requireAuth } from '../auth.js'
import { actualizarUsuario, borrarArchivo, guardarArchivo, leerArchivo } from '../datos.js'
import { requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'
import { imagenSana } from '../imagenes.js'

// Mi firma (novedad «firma-usuario»): cada funcionario guarda su firma —dibujada en pantalla o cargada como imagen— y los datos con que
// firma las actas (documento, cargo, institución). La firma se pone sola en las actas que finaliza.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('firma-usuario'), requireAuth)

const corto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

router.get('/', h(async (req, res) => {
  const p = req.user.perfil ?? {}
  res.json({ perfil: { documento: p.documento || (req.user.identidad === 'verificada' ? req.user.usuario : ''), cargo: p.cargo || '', institucion: p.institucion || 'Secretaría de Salud Departamental del Cesar' }, tieneFirma: Boolean(await leerArchivo(req.user.id, 'firma')) })
}))

// { documento, cargo, institucion }
router.put('/', h(async (req, res) => {
  const b = req.body ?? {}
  const perfil = { documento: corto(b.documento, 30), cargo: corto(b.cargo, 80), institucion: corto(b.institucion, 120) }
  await actualizarUsuario(req.user.id, { perfil })
  res.json({ perfil })
}))

router.get('/firma', h(async (req, res) => {
  const a = await leerArchivo(req.user.id, 'firma')
  if (!a) return res.status(404).end()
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
