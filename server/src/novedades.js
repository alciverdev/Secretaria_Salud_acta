import { NOVEDADES, entregada, esBase, pendiente } from '../../shared/control.js'
import { HttpError } from './security.js'

// Novedades por aprobar (ver shared/control.js): revisión del registro, estado para el Centro de control y aprobar o retirar.
// Todas las funciones aceptan la lista como último parámetro para poder probarlas.
const ID = /^[a-z0-9][a-z0-9-]{1,59}$/

/** Se revisa al arrancar: una novedad sin guía o mal escrita impide arrancar (así nunca llega a una app a medias). */
export function validarRegistro(lista = NOVEDADES) {
  const vistos = new Set()
  for (const n of lista) {
    const donde = `Novedad "${n?.id}"`
    if (!ID.test(n?.id ?? '')) throw new Error(`${donde}: el id debe ir en minúsculas y guiones.`)
    if (vistos.has(n.id)) throw new Error(`${donde}: está repetida.`)
    vistos.add(n.id)
    for (const r of n.requiere ?? []) {
      if (r === n.id) throw new Error(`${donde}: no puede requerirse a sí misma.`)
      if (!lista.some((x) => x.id === r)) throw new Error(`${donde}: requiere "${r}", que no existe.`)
    }
    for (const f of ['modulo', 'titulo', 'desc']) if (!String(n[f] ?? '').trim()) throw new Error(`${donde}: falta ${f}.`)
    if (n.interna) continue
    if (!Array.isArray(n.pasos) || !n.pasos.length) throw new Error(`${donde}: toda novedad lleva su guía (pasos).`)
    for (const p of n.pasos) {
      if (!String(p?.ruta ?? '').startsWith('/') || !String(p?.titulo ?? '').trim() || !String(p?.texto ?? '').trim()) throw new Error(`${donde}: cada paso lleva ruta (/…), titulo y texto.`)
    }
  }
}

export const estadoNovedades = (content, lista = NOVEDADES) =>
  lista.map((n) => ({
    id: n.id,
    module: n.modulo,
    title: n.titulo,
    desc: n.desc,
    steps: (n.pasos ?? []).length,
    requires: n.requiere ?? [],
    functional: Boolean(n.funcional),
    permission: Boolean(content?.devPermisos?.[n.id]),
    approved: Boolean(content?.devNovedades?.[n.id]) || esBase(content, n.id) || Boolean(n.retro && !pendiente(content, n.id)),
    approvedAt: content?.devNovedades?.[n.id] || null,
    base: esBase(content, n.id),
  }))

const clean = (obj) => (Object.keys(obj).length ? obj : undefined)
const put = (next, key, val) => (val === undefined ? delete next[key] : (next[key] = val))

/** Aprueba (true) o retira (false) novedades. Devuelve el contenido nuevo y qué cambió realmente. */
export function aplicarNovedades(content, input, lista = NOVEDADES) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Novedades: formato no válido.')
  const cur = { ...(content?.devNovedades ?? {}) }
  const perms = { ...(content?.devPermisos ?? {}) }
  let base = Array.isArray(content?.devBase) ? [...content.devBase] : []
  const usadas = { ...(content?.devUsadas ?? {}) }
  const pend = new Set(Array.isArray(content?.devPendientes) ? content.devPendientes : [])
  const changed = []
  const registrar = (n, approved) => changed.push({ id: n.id, title: n.titulo, approved })
  for (const [id, v] of Object.entries(input)) {
    const n = lista.find((x) => x.id === id)
    if (!n) throw new HttpError(400, `Novedades: "${id}" no existe.`)
    if (typeof v !== 'boolean') throw new HttpError(400, `Novedades: "${id}" debe ser true o false.`)
    if (!v && usadas[id]) delete usadas[id] // retirar borra la marca de «ya estuvo activa»
    if (!v && base.includes(id)) { base = base.filter((x) => x !== id); delete perms[id]; registrar(n, false); continue }
    if (n.retro && !v && !cur[id] && !pend.has(id)) { pend.add(id); delete perms[id]; registrar(n, false); continue }
    if (v && n.retro) pend.delete(id)
    if (v && !cur[id]) { cur[id] = new Date().toISOString(); registrar(n, true) }
    if (!v && cur[id]) { delete cur[id]; delete perms[id]; if (n.retro) pend.add(id); registrar(n, false) }
  }
  // dependencias: nada aprobado puede quedar sin sus requisitos aprobados
  const titulo = (id) => lista.find((x) => x.id === id)?.titulo ?? id
  for (const n of lista) {
    if (!cur[n.id]) continue
    for (const r of n.requiere ?? []) {
      if (cur[r] || base.includes(r) || (lista.find((x) => x.id === r)?.retro && !pend.has(r))) continue
      if (input[n.id] === true) throw Object.assign(new HttpError(400, `Para aprobar «${titulo(n.id)}» hace falta aprobar también «${titulo(r)}» (apruébalas juntas).`), { code: 'NEEDS' })
      throw Object.assign(new HttpError(400, `No se puede retirar «${titulo(r)}»: «${titulo(n.id)}» depende de ella (retíralas juntas).`), { code: 'REQUIRED_BY' })
    }
  }
  const next = { ...content }
  put(next, 'devNovedades', clean(cur))
  put(next, 'devBase', base.length ? base : undefined)
  put(next, 'devUsadas', clean(usadas))
  put(next, 'devPermisos', clean(perms))
  put(next, 'devPendientes', pend.size ? [...pend] : undefined)
  return { content: next, changed }
}

/** Proyecto NUEVO: todo lo que existe hoy es suyo (no son novedades). Solo suma; no aprueba lo ya retirado a mano. */
export function aplicarBase(content, lista = NOVEDADES) {
  const actual = new Set(Array.isArray(content?.devBase) ? content.devBase : [])
  const nuevos = lista.filter((n) => !actual.has(n.id) && !content?.devNovedades?.[n.id]).map((n) => n.id)
  if (!nuevos.length) return { content, changed: [] }
  return { content: { ...content, devBase: [...actual, ...nuevos] }, changed: nuevos }
}

/** Da (true) o quita (false) el permiso de USO de las novedades funcionales ya cargadas. */
export function aplicarPermisos(content, input, lista = NOVEDADES) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Permisos: formato no válido.')
  const perms = { ...(content?.devPermisos ?? {}) }
  const usadas = { ...(content?.devUsadas ?? {}) }
  const changed = []
  for (const [id, v] of Object.entries(input)) {
    const n = lista.find((x) => x.id === id)
    if (!n) throw new HttpError(400, `Permisos: "${id}" no existe.`)
    if (typeof v !== 'boolean') throw new HttpError(400, `Permisos: "${id}" debe ser true o false.`)
    if (!n.funcional) throw new HttpError(400, `«${n.titulo}» no necesita permiso de uso: se usa en cuanto se aprueba.`)
    if (v && !entregada(content, id, lista)) throw Object.assign(new HttpError(400, `Primero hay que aprobar «${n.titulo}» (cargarla) y luego darle el permiso de uso.`), { code: 'NOT_LOADED' })
    if (v && !perms[id]) { perms[id] = new Date().toISOString(); usadas[id] = perms[id]; changed.push({ id, title: n.titulo, permission: true }) }
    if (!v && perms[id]) { delete perms[id]; changed.push({ id, title: n.titulo, permission: false }) }
  }
  const next = { ...content }
  put(next, 'devPermisos', clean(perms))
  put(next, 'devUsadas', clean(usadas))
  return { content: next, changed }
}
