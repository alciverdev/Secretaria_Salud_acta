import { Router } from 'express'
import { SIGLA_OK } from '../../../shared/formularios/index.js'
import { requireAuth, requirePerm } from '../auth.js'
import { actualizarComponente, actualizarUsuario, componentePorId, crearComponente, listarComponentes, listarUsuarios, usuarioPorId } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'

// Componentes (novedad «componentes»): el administrador los crea —nombre y la sigla que sale en el número del acta (SSD-SA-2026-01)—
// y asigna a qué componente pertenece cada persona. El consecutivo de las actas es de cada componente.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('componentes'), requireModulo('componentes'), requireAuth, requirePerm('usuarios.admin'))

const nombreOk = (v) => {
  const n = String(v ?? '').trim().replace(/\s+/g, ' ')
  if (n.length < 3 || n.length > 80) throw new HttpError(400, 'Escribe el nombre del componente (3 a 80 caracteres).')
  return n
}
const siglaOk = (v) => {
  const s = String(v ?? '').trim().toUpperCase()
  if (!SIGLA_OK.test(s)) throw new HttpError(400, 'La sigla lleva de 1 a 8 letras o números, sin espacios (por ejemplo SA).')
  return s
}

router.get('/', h(async (req, res) => {
  const usuarios = (await listarUsuarios()).map((u) => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, activo: u.activo, componenteId: u.componenteId }))
  res.json({ componentes: await listarComponentes(), usuarios })
}))

router.post('/', h(async (req, res) => {
  res.status(201).json({ componente: await crearComponente({ nombre: nombreOk(req.body?.nombre), sigla: siglaOk(req.body?.sigla) }) })
}))

// { nombre?, sigla?, activo? } — cambiar la sigla no toca los números ya emitidos; el consecutivo sigue igual
router.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id)
  if (!(await componentePorId(id))) throw new HttpError(404, 'Ese componente no existe.')
  const b = req.body ?? {}
  if (b.activo !== undefined && typeof b.activo !== 'boolean') throw new HttpError(400, 'activo debe ser true o false.')
  const c = await actualizarComponente(id, { nombre: b.nombre !== undefined ? nombreOk(b.nombre) : undefined, sigla: b.sigla !== undefined ? siglaOk(b.sigla) : undefined, activo: b.activo })
  res.json({ componente: c })
}))

// { componenteId: número | null } — a qué componente pertenece esa persona
router.put('/usuario/:id', h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  if (!u) throw new HttpError(404, 'Esa persona no existe.')
  const cid = req.body?.componenteId
  if (cid !== null) {
    const c = Number.isInteger(cid) ? await componentePorId(cid) : null
    if (!c) throw new HttpError(400, 'Ese componente no existe.')
    if (!c.activo) throw new HttpError(400, 'Ese componente está desactivado.')
  }
  const n = await actualizarUsuario(u.id, { componenteId: cid })
  res.json({ usuario: { id: n.id, componenteId: n.componenteId } })
}))

export default router
