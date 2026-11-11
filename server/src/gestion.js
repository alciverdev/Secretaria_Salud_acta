import { novedadAprobada } from '../../shared/control.js'
import { esAdminComponente, permisosOfrecidos, tiene } from '../../shared/visitas.js'
import { HttpError, hasDevKey } from './security.js'
import { readContent } from './store.js'

// Quién controla a quién (Usuarios, Permisos, revisión de identidad):
//  · El administrador general (super admin), a todos.
//  · «Administradores de componente» (novedad admin-componente): el administrador de componente, solo a las personas
//    (rol usuario) de los componentes que el administrador general le asignó. A otros administradores no los toca.

export const adminComponenteActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'admin-componente')

// «Líderes por administrador de componente»
export const liderAdminActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'lideres-admin-componente')

/** { todo: true } el administrador general; { todo: false, comps } un administrador de componente; null si no controla a nadie. */
export async function gestion(req) {
  if (tiene(req.user, 'usuarios.admin')) return { todo: true, comps: new Set() }
  if (esAdminComponente(req.user) && (await adminComponenteActivo(req))) return { todo: false, comps: new Set(req.user.adminComponentes ?? []) }
  return null
}

// «Permisos del administrador de componente»: el general se los da uno por uno (lo decide el Centro, no la clave del desarrollador)
export const permisosPropiosActivos = async () => novedadAprobada(await readContent(), 'admin-componente-permisos')

/**
 * Deja pasar al administrador general o al de componente (req.gestion queda con su alcance).
 * perm: con «Permisos del administrador de componente» aprobada, el de componente necesita ese permiso (el general siempre pasa);
 * sin ella, como antes: basta ser administrador de componente.
 */
export const requireGestion = (perm) => (req, res, next) =>
  gestion(req)
    .then(async (g) => {
      if (!g || (!g.todo && perm && (await permisosPropiosActivos()) && !tiene(req.user, perm))) return res.status(403).json({ error: 'No tienes permiso para esto.', code: 'NO_PERM' })
      req.gestion = g
      next()
    })
    .catch(next)

// NOVEDAD:permisos-delegados-acotados — lo que un administrador de componente puede dar a su gente: solo permisos que se ofrecen en esta entidad
// y que él mismo tiene (sin ella, cualquiera de la lista). Los que la persona ya tenía se pueden conservar aunque él no los tenga.
// Sin «Equipo por subcomponente», los de «ver lo de todos» (actas, evidencias, visitas) darían a la persona la vista de TODA la entidad
// (acceso.js, alcance con global): el administrador de componente no los reparte hasta que el alcance quede acotado a subcomponentes.
export const NOVEDAD_DELEGADOS = 'permisos-delegados-acotados'
export const PERMISOS_DE_TODOS = ['actas.todas', 'evidencias.todas', 'visitas.ver']
export async function exigirPermisosDelegables(req, nuevos, actuales = []) {
  if (req.gestion?.todo || !esAdminComponente(req.user)) return
  const c = await readContent()
  if (!novedadAprobada(c, NOVEDAD_DELEGADOS)) return
  const conEquipo = hasDevKey(req) || novedadAprobada(c, 'equipo-subcomponentes')
  const repartibles = new Set(permisosOfrecidos(c).map((p) => p.id).filter((p) => conEquipo || !PERMISOS_DE_TODOS.includes(p)))
  const ya = new Set(actuales)
  for (const p of nuevos) {
    if (ya.has(p)) continue
    if (!repartibles.has(p) || !tiene(req.user, p)) throw new HttpError(403, 'No puedes dar ese permiso: solo puedes dar los que tú mismo tienes y que están disponibles para tu gente.', { code: 'PERMISO_NO_DELEGABLE' })
  }
}

/** ¿Controla a esa persona? */
export const gestiona = (g, u) => Boolean(u && g && (g.todo || (u.rol === 'usuario' && g.comps.has(u.componenteId))))
/** Si no la controla, para él no existe. */
export function exigirGestiona(g, u) {
  if (!gestiona(g, u)) throw new HttpError(404, 'Esa persona no existe.')
}
