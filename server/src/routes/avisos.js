import { Router } from 'express'
import { requireAuth } from '../auth.js'
import { listarAvisos, marcarAvisosLeidos } from '../datos.js'
import { requireNovedad } from '../guardNovedad.js'

// La campana de notificaciones (novedad «notificaciones»): los avisos de cada persona.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('notificaciones'), requireAuth)

router.get('/', h(async (req, res) => {
  const avisos = await listarAvisos(req.user.id)
  res.json({ avisos, sinLeer: avisos.filter((a) => !a.leido).length })
}))

router.put('/leidos', h(async (req, res) => {
  await marcarAvisosLeidos(req.user.id)
  res.json({ ok: true })
}))

export default router
