import { Router } from 'express'
import { tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { eliminar, idValido, listarEliminadosPorTipo, previaEliminar, restaurar, tipoValido } from '../datosEliminar.js'
import { requireNovedad } from '../guardNovedad.js'
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1

// NOVEDAD:eliminar-logico — «Eliminar y restaurar cualquier registro»: borrado lógico (nunca físico) SOLO para el administrador general (rol admin).
// No se delega: ni el administrador de componente ni un permiso individual lo abren. Sin la novedad aprobada, todo responde 403 NOVELTY_PENDING.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

const soloSuperadmin = (req, res, next) =>
  req.user?.rol === 'admin' && tiene(req.user, 'usuarios.admin') ? next() : res.status(403).json({ error: 'Solo el administrador general puede eliminar y restaurar.', code: 'NO_PERM' })

router.use(requireNovedad('eliminar-logico'), requireAuth, requireIdentidad, soloSuperadmin)

/** Lo que caería en cascada y qué hay que escribir para confirmar (no cambia nada). */
router.get('/previa', h(async (req, res) => {
  res.json(await previaEliminar({ tipo: tipoValido(req.query.tipo), id: idValido(req.query.id), por: req.user.id }))
}))

router.post('/eliminar', h(async (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {}
  res.json(await eliminar({ tipo: tipoValido(b.tipo), id: idValido(b.id), por: req.user.id, confirmacion: b.confirmacion, razon: b.razon, confirmarCuelga: b.confirmarCuelga }))
}))

router.post('/restaurar', h(async (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {}
  res.json(await restaurar({ tipo: tipoValido(b.tipo), id: idValido(b.id), ...((await rondaActiva(req)) ? { invalidarEnlaces: true, maxFotos: 20 } : {}) })) // NOVEDAD:seguridad-ronda-1: al restaurar, los enlaces de primer ingreso vigentes no reviven
}))

/** Lo eliminado de un tipo, paginado y con buscador (por defecto, las personas). */
router.get('/', h(async (req, res) => {
  const tipo = tipoValido(req.query.tipo ?? 'persona')
  res.json(await listarEliminadosPorTipo({ tipo, q: String(req.query.q ?? '').slice(0, 80), pagina: req.query.pagina, limite: req.query.limite }))
}))

export default router
