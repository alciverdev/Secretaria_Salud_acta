import { Router } from 'express'
import { requireAuth, requireIdentidad } from '../auth.js'
import { listarHistorial, listarUsuarios } from '../datos.js'
import { gestiona, requireGestion } from '../gestion.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'

// Historial (novedad «historial»): todos los movimientos, en una sola lista paginada con filtros. El administrador general ve los
// de todos; el administrador de componente, los de sus componentes (lo que hizo su gente y lo que se hizo sobre su gente).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('historial'), requireModulo('historial'), requireAuth, requireIdentidad, requireGestion('historial.componente')) // seguridad: quien gestiona personas también valida su identidad (el administrador general no la necesita)

export const MODULOS_HISTORIAL = ['Sesión', 'Usuarios', 'Permisos', 'Identidad', 'Componentes', 'Actas', 'Evidencias', 'Visitas', 'Papelera', 'Mi cuenta', 'Mis datos', 'Ajustes', 'Avisos', 'Correo']
const POR_PAGINA = 50
const fecha = (v) => (v && !Number.isNaN(Date.parse(String(v))) ? new Date(String(v)).toISOString() : undefined)

// ?pagina=1&usuario=<id>&modulo=<módulo>&desde=<fecha>&hasta=<fecha>&q=<texto>
router.get('/', h(async (req, res) => {
  const g = req.gestion
  const pagina = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1)
  const usuario = Number(req.query.usuario)
  const modulo = MODULOS_HISTORIAL.includes(String(req.query.modulo)) ? String(req.query.modulo) : undefined
  // «hasta» incluye todo ese día
  const hasta = fecha(req.query.hasta) ? new Date(Date.parse(fecha(req.query.hasta)) + 86400000).toISOString() : undefined
  const r = await listarHistorial({
    comps: g.todo ? null : [...g.comps],
    userId: Number.isInteger(usuario) && usuario > 0 ? usuario : undefined,
    modulo,
    desde: fecha(req.query.desde),
    hasta,
    q: String(req.query.q ?? '').trim().slice(0, 80) || undefined,
    limite: POR_PAGINA,
    saltar: (pagina - 1) * POR_PAGINA,
  })
  const personas = (await listarUsuarios()).filter((u) => g.todo || gestiona(g, u) || u.id === req.user.id).map((u) => ({ id: u.id, nombre: u.nombre }))
  res.json({ ...r, pagina, porPagina: POR_PAGINA, personas, modulos: MODULOS_HISTORIAL })
}))

export default router
