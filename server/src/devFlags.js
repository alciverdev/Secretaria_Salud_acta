import { MODULES, SETTINGS } from '../../shared/control.js'
import { HttpError } from './security.js'

// Catálogo de lo que el desarrollador puede encender o apagar y su fusión.
// Contrato del Centro de control (versión 1), igual para todos los proyectos:
// GET /api/control → { contract, kind, project, groups: [{ id, title, desc, items: [{ key, label, desc, basic, fixed }] }], off, novedades, service, limits, status }
// PUT /api/control  { modules: { clave: bool }, settings: { id: bool } } → { off }   (false = apagado para el usuario)
export function catalog() {
  return {
    contract: 1,
    kind: 'actas',
    groups: [
      { id: 'modules', title: 'Módulos de la app', desc: 'Las secciones del menú que tiene la entidad.', items: MODULES.map((m) => ({ key: m.key, label: m.label, desc: m.desc, basic: m.basic, fixed: Boolean(m.fixed) })) },
      { id: 'settings', title: 'Opciones de Ajustes', desc: 'Las opciones que el usuario ve dentro de Ajustes.', items: SETTINGS.map((s) => ({ key: s.id, label: s.label, desc: s.desc, basic: s.basic, fixed: Boolean(s.fixed) })) },
    ],
  }
}

export const offState = (content) => ({ modules: content?.devModules ?? {}, settings: content?.devSettings ?? {} })

/** Fusiona los cambios con lo que ya había. Solo se guardan los apagados (false); true quita el apagado. */
export function mergeFlags(content, input) {
  const modKeys = new Set(MODULES.filter((m) => !m.fixed).map((m) => m.key))
  const setIds = new Set(SETTINGS.filter((s) => !s.fixed).map((s) => s.id))
  const next = { ...content }
  const apply = (name, patch, valid, what) => {
    if (patch === undefined) return
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, `${what}: formato no válido.`)
    const cur = { ...(next[name] ?? {}) }
    for (const [k, v] of Object.entries(patch)) {
      if (!valid.has(k)) throw new HttpError(400, `${what}: "${k}" no existe o no se puede apagar.`)
      if (typeof v !== 'boolean') throw new HttpError(400, `${what}: "${k}" debe ser true o false.`)
      if (v) delete cur[k]
      else cur[k] = false
    }
    if (Object.keys(cur).length) next[name] = cur
    else delete next[name]
  }
  apply('devModules', input?.modules, modKeys, 'Módulos')
  apply('devSettings', input?.settings, setIds, 'Ajustes')
  return next
}
