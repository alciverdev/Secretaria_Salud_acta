import { novedadAprobada } from '../../shared/control.js'
import { esAdminComponente, tiene } from '../../shared/visitas.js'
import { adminComponenteActivo } from './gestion.js'
import { hasDevKey } from './security.js'
import { readContent } from './store.js'

// Quién ve lo de otras personas (actas, evidencias, visitas). Verlo no deja cambiarlo ni enviarlo.
//  · El administrador, todo.
//  · Sin «Equipo por subcomponente»: con «Ver las actas de todo el equipo» y su permiso, todas (como se aprobó).
//  · Con «Equipo por subcomponente»: solo dentro de sus subcomponentes. El líder ve todo lo de su subcomponente principal;
//    quien tiene el permiso «de todos» de ese módulo, lo de todos sus subcomponentes (principal y de apoyo). Los demás, lo suyo.

export async function veActasDeTodos(req) {
  if (tiene(req.user, 'usuarios.admin')) return true
  if (!tiene(req.user, 'actas.todas')) return false
  return hasDevKey(req) || novedadAprobada(await readContent(), 'actas-ver-todas')
}

export const equipoActivo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'equipo-subcomponentes')
/** Subcomponentes de la persona: el principal y los de apoyo. */
export const subsDe = (u) => [...new Set([u?.subcomponenteId, ...(u?.apoyo ?? [])].filter((x) => Number.isInteger(x)))]

/**
 * Hasta dónde ve lo de otros en un módulo («de todos» = el permiso de ese módulo: actas.todas, evidencias.todas, visitas.ver).
 * { todas: true } ve todo; si no, { subs } los subcomponentes donde ve lo de todos (vacío = solo lo suyo).
 */
export async function alcance(req, permTodos, { global = false } = {}) {
  if (tiene(req.user, 'usuarios.admin')) return { todas: true, subs: new Set() }
  // «Administradores de componente»: todo lo de sus componentes (comps)
  // con «Permisos del administrador de componente», solo si tiene el permiso «de todos» de ese módulo (sin ella, siempre: tiene todos)
  if (esAdminComponente(req.user) && (await adminComponenteActivo(req)) && tiene(req.user, permTodos)) return { todas: false, subs: new Set(), comps: new Set(req.user.adminComponentes ?? []) }
  if (await equipoActivo(req)) {
    const subs = new Set()
    // «Opciones de la líder editables»: ser líder suma su subcomponente principal solo en el módulo cuyo permiso «de todos» tiene marcado
    const liderEditable = req.user.lider && (hasDevKey(req) || novedadAprobada(await readContent(), 'lider-opciones-editables'))
    if (req.user.lider && req.user.subcomponenteId && (!liderEditable || tiene(req.user, permTodos))) subs.add(req.user.subcomponenteId)
    if (tiene(req.user, permTodos)) for (const s of subsDe(req.user)) subs.add(s)
    return { todas: false, subs }
  }
  return { todas: global, subs: new Set() }
}

/** ¿Puede ver esa acta (o sus fotos)? */
export const veActa = (alc, user, a) => alc.todas || a.userId === user.id || (Number.isInteger(a.subcomponenteId) && alc.subs.has(a.subcomponenteId)) || Boolean(alc.comps?.has(a.componenteId))
