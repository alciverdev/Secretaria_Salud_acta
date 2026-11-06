import { Router } from 'express'
import { requireAuth } from '../auth.js'
import { actualizarUsuario, avisarAdmins } from '../datos.js'
import { requireNovedad } from '../guardNovedad.js'
import { HttpError, rateLimit } from '../security.js'

// «Eliminación de datos personales» (novedad «borrar-mis-datos»): la persona pide que borren sus datos (Ajustes → Mis datos personales)
// y le llega el aviso al administrador, que los borra desde Usuarios. Las actas que firmó se conservan (son documentos públicos).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('borrar-mis-datos'), requireAuth)

router.post('/borrado', rateLimit({ name: 'pedir-borrado', max: 5, windowSec: 3600 }), h(async (req, res) => {
  if (req.user.rol === 'admin') throw new HttpError(400, 'La cuenta del administrador no se borra desde aquí.')
  if (req.user.borrado?.pedido) return res.json({ pedido: req.user.borrado.pedido })
  const pedido = new Date().toISOString()
  await actualizarUsuario(req.user.id, { borrado: { ...req.user.borrado, pedido } })
  await avisarAdmins({ titulo: `${req.user.nombre} pidió borrar sus datos personales`, texto: 'Revísalo en Usuarios. Se borran sus archivos y datos; las actas que firmó se conservan.', ruta: '/usuarios' }, { componenteId: req.user.componenteId })
  res.status(201).json({ pedido })
}))

router.delete('/borrado', h(async (req, res) => {
  const { pedido, ...resto } = req.user.borrado ?? {}
  void pedido
  await actualizarUsuario(req.user.id, { borrado: resto })
  res.json({ pedido: null })
}))

export default router
