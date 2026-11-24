import { novedadAprobada } from '../../shared/control.js'
import { esAdminComponente, PERMISOS_CONTRATOS, permisosOfrecidos, tiene } from '../../shared/visitas.js'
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

// NOVEDAD:contratos-carga — permisos individuales de contratos. El administrador general los da a cualquiera; el de componente solo a su gente
// (exigirGestiona ya lo comprueba en las rutas) y solo los que él mismo tiene. Quien los tiene los ejerce SOLO dentro de su componente
// (el administrador general, en todos). Sin la novedad aprobada, no existen.
export { PERMISOS_CONTRATOS }
export const contratosActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-carga')
// NOVEDAD:contratos-actas-inicio
export const contratosActasActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-actas-inicio')
// NOVEDAD:contratos-ficha-unica
export const fichaUnicaActiva = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-ficha-unica')
// NOVEDAD:contratos-elegir-dato
export const elegirDatoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-elegir-dato')
// NOVEDAD:primer-ingreso-cedula
export const primerIngresoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'primer-ingreso-cedula')
// NOVEDAD:contratos-adiciones
export const contratosAdicionesActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-adiciones')
// NOVEDAD:contratos-adiciones-fechas — el lector de adiciones entiende el CDP y la fecha de suscripción también en formato numérico dd/mm/aaaa
export const adicionesFechasActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-adiciones-fechas')
// NOVEDAD:contratos-adiciones-pago-unico — el mes donde cambia el RP es un solo pago (se une al leer; lo guardado no cambia) y cada pago dice de qué RP sale
export const adicionesPagoUnicoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-adiciones-pago-unico')
// NOVEDAD:contratos-adiciones-rp2-valor — el valor del RP 2 que el anexo no trae se llena con el de la adición
export const adicionesRp2ValorActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-adiciones-rp2-valor')

// NOVEDAD:contratos-cronograma-saldos — saldos por RP y por CDP, CDP que alcanza o no para una adición, «RP 2 (sin número)» y «Se paga todo junto» solo si se unió
export const cronogramaSaldosActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-cronograma-saldos')
// NOVEDAD:contratos-pagos-marcados — marcar cada pago del cronograma como pagado (permiso «contratos.pagos»)
export const pagosMarcadosActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'contratos-pagos-marcados')

// NOVEDAD:cdp-rp-permiso-carga — el permiso individual «contratos.cdp-rp»; NOVEDAD:cdp-rp-tablas — las tablas y la asignación por número
export const cdpRpPermisoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'cdp-rp-permiso-carga')

/** Hasta dónde ejerce esa persona un permiso de contratos: { todo, comps } o null si no lo tiene. */
export function alcanceContratos(user, perm) {
  if (tiene(user, 'usuarios.admin')) return { todo: true, comps: new Set() }
  if (!tiene(user, perm)) return null
  if (perm === 'contratos.cdp-rp') return { todo: true, comps: new Set() } // NOVEDAD:cdp-rp-permiso-carga: sin frontera de componente (solo el administrador general lo da y vale para todos)
  const ids = esAdminComponente(user) ? (user.adminComponentes ?? []) : Number.isInteger(user?.componenteId) ? [user.componenteId] : []
  return { todo: false, comps: new Set(ids) }
}

/** Al cambiar permisos de una persona: los de contratos solo existen con la novedad, y el de componente solo da los que él mismo tiene. */
export async function exigirPermisosContratos(req, nuevos, actuales = []) {
  const pedidos = (nuevos ?? []).filter((p) => PERMISOS_CONTRATOS.includes(p) && !(actuales ?? []).includes(p))
  if (!pedidos.length) return
  if (!(await contratosActivo(req))) throw new HttpError(400, `Permiso "${pedidos[0]}" no existe o no está disponible.`)
  // NOVEDAD:contratos-actas-inicio: «contratos.actas» solo se puede dar con su propia novedad
  if (pedidos.includes('contratos.actas') && !(await contratosActasActivo(req))) throw new HttpError(400, 'Permiso "contratos.actas" no existe o no está disponible.')
  // NOVEDAD:primer-ingreso-cedula: «contratos.activar» solo se puede dar con su propia novedad
  if (pedidos.includes('contratos.activar') && !(await primerIngresoActivo(req))) throw new HttpError(400, 'Permiso "contratos.activar" no existe o no está disponible.')
  // NOVEDAD:contratos-adiciones: «contratos.adiciones» solo se puede dar con su propia novedad
  if (pedidos.includes('contratos.adiciones') && !(await contratosAdicionesActivo(req))) throw new HttpError(400, 'Permiso "contratos.adiciones" no existe o no está disponible.')
  // NOVEDAD:contratos-pagos-marcados: «contratos.pagos» solo se puede dar con su propia novedad
  if (pedidos.includes('contratos.pagos') && !(await pagosMarcadosActivo(req))) throw new HttpError(400, 'Permiso "contratos.pagos" no existe o no está disponible.')
  // NOVEDAD:cdp-rp-permiso-carga: «contratos.cdp-rp» solo se puede dar con su propia novedad y SOLO lo da el administrador general (un administrador de componente no, aunque lo tenga)
  if (pedidos.includes('contratos.cdp-rp')) {
    if (!(await cdpRpPermisoActivo(req))) throw new HttpError(400, 'Permiso "contratos.cdp-rp" no existe o no está disponible.')
    if (!tiene(req.user, 'usuarios.admin')) throw new HttpError(403, 'Ese permiso solo lo da el administrador general.', { code: 'PERMISO_NO_DELEGABLE' })
  }
  if (req.gestion?.todo || tiene(req.user, 'usuarios.admin')) return
  for (const p of pedidos) if (!tiene(req.user, p)) throw new HttpError(403, 'No puedes dar ese permiso: solo puedes dar los que tú mismo tienes.', { code: 'PERMISO_NO_DELEGABLE' })
}
