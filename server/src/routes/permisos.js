import { Router } from 'express'
import { permisosOfrecidos } from '../../../shared/visitas.js'
import { publico, requireAuth, requirePerm } from '../auth.js'
import { actualizarUsuario, listarComponentes, listarSubcomponentes, listarUsuarios, usuarioPorId } from '../datos.js'
import { equipoActivo } from '../acceso.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'
import { readContent } from '../store.js'

// Módulo Permisos (novedad «Usuarios y Permisos por separado»): qué puede hacer cada persona. Independiente del módulo Usuarios:
// el Centro puede apagar uno sin el otro.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('permisos-modulo'), requireModulo('permisos'), requireAuth, requirePerm('usuarios.admin'))

// solo los permisos de novedades aprobadas para esta entidad
const disponibles = async () => {
  const c = await readContent()
  return permisosOfrecidos(c)
}

router.get('/', h(async (req, res) => {
  const usuarios = await listarUsuarios()
  // «Equipo por subcomponente»: los permisos se ven por subcomponente, con su líder
  if (await equipoActivo(req)) {
    return res.json({
      permisos: await disponibles(),
      usuarios: usuarios.map((u) => ({ ...publico(u), subcomponenteId: u.subcomponenteId, apoyo: u.apoyo, lider: u.lider })),
      componentes: (await listarComponentes()).filter((c) => c.activo).map((c) => ({ id: c.id, nombre: c.nombre, sigla: c.sigla })),
      subcomponentes: (await listarSubcomponentes()).filter((s) => s.activo).map((s) => ({ id: s.id, componenteId: s.componenteId, nombre: s.nombre })),
    })
  }
  res.json({ permisos: await disponibles(), usuarios: usuarios.map(publico) })
}))

// { permisos: [ids] } → reemplaza los permisos de esa persona (los que no se ofrecen se conservan tal cual)
router.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id)
  const u = Number.isInteger(id) ? await usuarioPorId(id) : null
  if (!u) throw new HttpError(404, 'Esa persona no existe.')
  if (u.rol === 'admin') throw new HttpError(400, 'El administrador tiene todos los permisos.')
  const pedidos = req.body?.permisos
  if (!Array.isArray(pedidos)) throw new HttpError(400, 'Permisos: formato no válido.')
  const ofrecidos = (await disponibles()).map((p) => p.id)
  for (const p of pedidos) if (!ofrecidos.includes(p)) throw new HttpError(400, `Permiso "${p}" no existe o no está disponible.`)
  const conservados = u.permisos.filter((p) => !ofrecidos.includes(p))
  res.json({ usuario: publico(await actualizarUsuario(id, { permisos: [...new Set([...conservados, ...pedidos])] })) })
}))

export default router
