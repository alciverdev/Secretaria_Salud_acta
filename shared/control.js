// Lo que comparten la app (pantalla) y el servidor sobre el Centro de control de proyectos. Solo funciones puras, sin dependencias.
//
// El desarrollador decide, por encima de lo que el usuario ve, qué existe en la app. Todo vive en el «contenido» de la app (dev*), que el usuario no puede editar:
//   devModules   { clave: false }   módulo apagado
//   devSettings  { id: false }      opción de Ajustes escondida
//   devNovedades { id: 'fecha' }    novedades aprobadas
//   devPermisos  { id: 'fecha' }    permiso de USO de una novedad funcional
//   devBase / devPendientes / devUsadas   ver más abajo
//   devService   { paused, message } app en pausa
//   devLimits    { clave: n }       topes del plan

/** Módulos de la app: coinciden con el menú (src/components/Layout.tsx). `fixed` = no se puede apagar. */
export const MODULES = [
  { key: 'inicio', label: 'Inicio', desc: 'Pantalla de entrada de la app.', basic: true },
  { key: 'actas', label: 'Actas', desc: 'Lista y consulta de actas.', basic: true },
  { key: 'nueva', label: 'Nueva acta', desc: 'Crear una acta nueva.', basic: true },
  { key: 'apk', label: 'Descargar app móvil', desc: 'Botón para bajar la app de Android desde la web (solo sale si hay una app publicada).', basic: false },
  { key: 'ajustes', label: 'Ajustes', desc: 'Opciones de la app.', basic: true, fixed: true },
]

/** Opciones que el usuario ve dentro de Ajustes. */
export const SETTINGS = [
  { id: 'entidad', label: 'Datos de la entidad', desc: 'Nombre, NIT y logo de la Secretaría.', basic: true },
  { id: 'firmas', label: 'Firmas', desc: 'Firmantes y firma de cada acta.', basic: true },
  { id: 'plantillas', label: 'Plantillas de acta', desc: 'Formatos de acta predefinidos.', basic: false },
  { id: 'notificaciones', label: 'Notificaciones', desc: 'Avisos de actas pendientes.', basic: false },
  { id: 'copias', label: 'Copia de seguridad', desc: 'Descargar todos los datos.', basic: false },
  { id: 'cuenta', label: 'Mi cuenta de acceso', desc: 'Contraseña y correos de acceso.', basic: true, fixed: true },
]

/**
 * Novedades: cambios nuevos que llegan a TODAS las entidades pero que cada una solo ve cuando el desarrollador la aprueba en el Centro de control.
 * Cómo se agrega una (siempre las dos cosas, juntas):
 *   1. Registrarla aquí con su guía (`pasos`). Sin guía no arranca el servidor (salvo `interna`).
 *   2. Condicionar la función a que esté aprobada: novedadAprobada(content, 'mi-novedad') en la pantalla y en el servidor.
 * Campos: id (minúsculas y guiones, estable) · modulo · titulo · desc · requiere? [ids] · funcional? (además de aprobar, hay "permiso de uso")
 *         · retro? (ya existía: todas la tienen salvo las «pendientes») · interna? (solo del proveedor, sin guía) · perm? · pasos [{ ruta, titulo, texto }]
 */
export const NOVEDADES = []

export const esBase = (content, id) => Array.isArray(content?.devBase) && content.devBase.includes(id)
export const pendiente = (content, id) => Array.isArray(content?.devPendientes) && content.devPendientes.includes(id)

/** ¿Está cargada para esta app (aprobada, con sus requisitos)? Lo que no está registrado se considera de siempre. */
export function entregada(content, id, lista = NOVEDADES, vistos = new Set()) {
  const n = lista.find((x) => x.id === id)
  if (!n) return true
  if (!content?.devNovedades?.[id] && !esBase(content, id) && !(n.retro && !pendiente(content, id))) return false
  if (vistos.has(id)) return true
  vistos.add(id)
  return (n.requiere ?? []).every((r) => entregada(content, r, lista, vistos))
}

/** ¿Se puede USAR? Está cargada y, si es funcional, el desarrollador dio el permiso de uso. */
export function novedadAprobada(content, id, lista = NOVEDADES) {
  const n = lista.find((x) => x.id === id)
  if (!n) return true
  if (!entregada(content, id, lista)) return false
  return !n.funcional || Boolean(content?.devPermisos?.[id])
}

/** ¿Se aplica lo ya configurado con esa función? Sigue activo tras quitar el permiso si alguna vez estuvo activa (devUsadas). */
export function efectoActivo(content, id, lista = NOVEDADES) {
  if (novedadAprobada(content, id, lista)) return true
  return Boolean(content?.devUsadas?.[id]) && entregada(content, id, lista)
}

/** Las novedades aprobadas y visibles para el usuario (las internas no salen). */
export function novedadesAprobadas(content, lista = NOVEDADES) {
  const ok = content?.devNovedades ?? {}
  return lista.filter((n) => !n.interna && ok[n.id] && novedadAprobada(content, n.id, lista)).map((n) => ({ ...n, aprobada: String(ok[n.id]) }))
}

export const moduloEncendido = (content, key) => content?.devModules?.[key] !== false
export const opcionVisible = (content, id) => content?.devSettings?.[id] !== false
export const enPausa = (content) => Boolean(content?.devService?.paused)

/** Solo lo que la app necesita saber del contenido (nunca el resto). */
export const PUBLIC_KEYS = ['devModules', 'devSettings', 'devNovedades', 'devPermisos', 'devBase', 'devPendientes', 'devUsadas', 'devService']
export function publicContent(content) {
  const out = {}
  for (const k of PUBLIC_KEYS) if (content?.[k] !== undefined) out[k] = content[k]
  if (out.devService) out.devService = { paused: Boolean(out.devService.paused), message: String(out.devService.message || '') }
  return out
}
