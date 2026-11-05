import { Router } from 'express'
import { novedadAprobada } from '../../../shared/control.js'
import { ESTABLECIMIENTOS, TIPOS_VISITA, tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad, requirePerm } from '../auth.js'
import { crearVisita, listarVisitas } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError, rateLimit } from '../security.js'
import { readContent } from '../store.js'

// Visitas en terreno: la persona marca dónde está y qué hizo; nombre, fecha y hora las pone el servidor.
// Cada quien ve las suyas; con la novedad «Ver las visitas del equipo» y el permiso visitas.ver, las de todos.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('visitas-mapa'), requireModulo('visitas'), requireAuth, requireIdentidad)

const numero = (v, min, max, que) => {
  const n = Number(v)
  if (v === null || v === '' || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${que} no es válida.`)
  return n
}

router.post('/', requirePerm('visitas.registrar'), rateLimit({ name: 'visita', max: 120, windowSec: 3600 }), h(async (req, res) => {
  const b = req.body ?? {}
  const tipo = String(b.tipo ?? '')
  if (!TIPOS_VISITA.some((t) => t.id === tipo)) throw new HttpError(400, 'Elige el tipo de visita.')
  const establecimiento = b.establecimiento ? String(b.establecimiento) : null
  if (establecimiento && !ESTABLECIMIENTOS.some((t) => t.id === establecimiento)) throw new HttpError(400, 'Ese tipo de establecimiento no existe.')
  const v = await crearVisita({
    userId: req.user.id,
    nombre: req.user.nombre,
    tipo,
    establecimiento,
    nota: String(b.nota ?? '').trim().slice(0, 300),
    lat: numero(b.lat, -90, 90, 'La latitud'),
    lng: numero(b.lng, -180, 180, 'La longitud'),
    precision: b.precision == null ? null : Math.round(numero(b.precision, 0, 100000, 'La precisión')),
  })
  res.status(201).json({ visita: v })
}))

// ?todos=1&usuario=<id>&tipo=<id>&desde=<ISO>
router.get('/', h(async (req, res) => {
  const puedeTodos = novedadAprobada(await readContent(), 'visitas-ver-equipo') && tiene(req.user, 'visitas.ver')
  if (!puedeTodos && !tiene(req.user, 'visitas.registrar')) throw new HttpError(403, 'No tienes permiso para esto.')
  const todos = puedeTodos && req.query.todos === '1'
  const usuario = Number(req.query.usuario)
  const desde = req.query.desde && !Number.isNaN(Date.parse(String(req.query.desde))) ? new Date(String(req.query.desde)).toISOString() : undefined
  const visitas = await listarVisitas({
    userId: todos ? (Number.isInteger(usuario) && usuario > 0 ? usuario : undefined) : req.user.id,
    tipo: TIPOS_VISITA.some((t) => t.id === req.query.tipo) ? String(req.query.tipo) : undefined,
    desde,
  })
  res.json({ visitas, todos, puedeTodos })
}))

export default router
