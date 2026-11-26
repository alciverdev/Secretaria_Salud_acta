import { moduloEncendido, novedadAprobada, type Content } from '../../shared/control.js'
import { puede, type Usuario } from './sesion.tsx'

// Quién entra a cada sección de la app (novedades aprobadas en el Centro + permisos que da el administrador).
// Lo usan el menú (App.tsx) y la guía de pasos (guia.tsx), para que la guía nunca lleve a una pantalla que la persona no tiene.

export const visitasVisible = (c: Content, u: Usuario | null) =>
  novedadAprobada(c, 'visitas-mapa') && (puede(u, 'visitas.registrar') || (novedadAprobada(c, 'visitas-ver-equipo') && puede(u, 'visitas.ver')))
/** El administrador general, o el de componente con «Administradores de componente» aprobada (Usuarios y Permisos de su gente). */
export const gestiona = (c: Content, u: Usuario | null) => puede(u, 'usuarios.admin') || (novedadAprobada(c, 'admin-componente') && puede(u, 'usuarios.componente'))
/** «Permisos del administrador de componente»: con la novedad aprobada, el de componente necesita el permiso de esa parte (el general siempre); sin ella, como antes. */
export const gestionaCon = (c: Content, u: Usuario | null, perm: string) =>
  puede(u, 'usuarios.admin') || (novedadAprobada(c, 'admin-componente') && (novedadAprobada(c, 'admin-componente-permisos') ? puede(u, perm) : puede(u, 'usuarios.componente')))
/** «Permiso para usar cada módulo»: con la novedad aprobada, el módulo solo sale a quien tiene su permiso. */
export const conUso = (c: Content, u: Usuario | null, perm: string) => !novedadAprobada(c, 'permisos-por-modulo') || puede(u, perm)

/** ruta → { módulo del Centro, quién la ve } */
export const ACCESO: Record<string, { modulo: string; visible?: (c: Content, u: Usuario | null) => boolean }> = {
  '/inicio': { modulo: 'inicio' },
  '/visitas': { modulo: 'visitas', visible: visitasVisible },
  '/nueva': { modulo: 'nueva', visible: (c, u) => conUso(c, u, 'actas.usar') },
  '/actas': { modulo: 'actas', visible: (c, u) => conUso(c, u, 'actas.usar') },
  '/evidencias': { modulo: 'evidencias', visible: (c, u) => novedadAprobada(c, 'evidencias') && conUso(c, u, 'evidencias.usar') },
  '/usuarios': { modulo: 'usuarios', visible: (c, u) => novedadAprobada(c, 'usuarios-acceso') && gestionaCon(c, u, 'usuarios.componente') },
  '/componentes': { modulo: 'componentes', visible: (c, u) => novedadAprobada(c, 'componentes') && puede(u, 'usuarios.admin') },
  '/permisos': { modulo: 'permisos', visible: (c, u) => novedadAprobada(c, 'permisos-modulo') && gestionaCon(c, u, 'permisos.componente') },
  '/historial': { modulo: 'historial', visible: (c, u) => novedadAprobada(c, 'historial') && gestionaCon(c, u, 'historial.componente') },
  // NOVEDAD:contratos-mi-ficha: solo quien es titular de un contrato (lo dice la sesión)
  '/mi-contrato': { modulo: 'contratos', visible: (c, u) => novedadAprobada(c, 'contratos-carga') && novedadAprobada(c, 'contratos-mi-ficha') && Boolean(u?.tieneContrato) },
  // NOVEDAD:contratos-carga
  '/contratos': { modulo: 'contratos', visible: (c, u) => novedadAprobada(c, 'contratos-carga') && (puede(u, 'usuarios.admin') || puede(u, 'contratos.ver') || puede(u, 'contratos.cargar') || puede(u, 'contratos.actas') || puede(u, 'contratos.activar') || puede(u, 'contratos.adiciones') || puede(u, 'contratos.pagos')) }, // NOVEDAD:contratos-adiciones: quien solo carga adiciones también entra (el permiso solo existe con su novedad)
  // NOVEDAD:primer-ingreso-cedula: quien solo manda enlaces también entra; NOVEDAD:contratos-actas-inicio: quien solo carga actas también entra (el permiso solo existe con su novedad)
  // NOVEDAD:eliminar-logico: solo el administrador general
  '/eliminados': { modulo: 'ajustes', visible: (c, u) => novedadAprobada(c, 'eliminar-logico') && puede(u, 'usuarios.admin') },
  '/ajustes': { modulo: 'ajustes' },
}

/** ¿Esta persona entra a esa ruta? (/actas/12 cuenta como /actas). Las rutas que no son secciones (páginas legales) sí. */
export function rutaPermitida(c: Content | null | undefined, u: Usuario | null, ruta: string): boolean {
  const base = '/' + (ruta.split('/')[1] ?? '')
  const a = ACCESO[base]
  if (!a) return true
  return moduloEncendido(c, a.modulo) && (!a.visible || a.visible(c as Content, u))
}
