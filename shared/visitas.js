import { novedadAprobada } from './control.js'

// Lo que comparten la app y el servidor sobre usuarios y visitas. Los tipos salen de los formatos de la Secretaría (carpeta documents/).

/** Qué se hizo en la visita. */
export const TIPOS_VISITA = [
  { id: 'ivc', label: 'Inspección, vigilancia y control (IVC)' },
  { id: 'medida-aplicacion', label: 'Aplicación de medida sanitaria' },
  { id: 'medida-levantamiento', label: 'Levantamiento de medida sanitaria' },
  { id: 'congelamiento', label: 'Congelamiento' },
  { id: 'capacitacion', label: 'Capacitación en higiene y manipulación de alimentos' },
  { id: 'inscripcion', label: 'Inscripción de establecimiento o vehículo' },
  { id: 'seguimiento', label: 'Seguimiento / revisita' },
  { id: 'otra', label: 'Otra' },
]

/** Dónde: tipo de establecimiento (opcional). */
export const ESTABLECIMIENTOS = [
  { id: 'preparacion', label: 'Preparación de alimentos' },
  { id: 'expendio', label: 'Expendio de alimentos' },
  { id: 'grandes-superficies', label: 'Grandes superficies' },
  { id: 'bebidas-alcoholicas', label: 'Expendio de bebidas alcohólicas' },
  { id: 'plaza-mercado', label: 'Plaza de mercado' },
  { id: 'ensamble', label: 'Ensamble de alimentos' },
  { id: 'almacenamiento', label: 'Almacenamiento de alimentos y bebidas' },
  { id: 'expendio-carne', label: 'Expendio de carne' },
  { id: 'via-publica', label: 'Venta en vía pública' },
  { id: 'almacenamiento-temporal', label: 'Almacenamiento temporal' },
  { id: 'vehiculo-carne', label: 'Vehículo transportador de carne' },
  { id: 'vehiculo-alimentos', label: 'Vehículo transportador de alimentos' },
]

/**
 * Permisos que el administrador da a cada persona. El administrador los tiene todos.
 * `novedad`: solo se ofrece si está aprobada (si es una lista, todas deben estarlo).
 */
export const PERMISOS = [
  { id: 'visitas.registrar', label: 'Registrar visitas', claro: 'Visitas: solo las suyas', desc: 'Marcar en el mapa las visitas que hace.', novedad: 'visitas-mapa' },
  { id: 'visitas.ver', label: 'Ver visitas de todos', claro: 'Visitas: de todos', desc: 'Ve en el mapa y en la lista las visitas de todo el equipo.', novedad: 'visitas-ver-equipo' },
  // «Permiso para usar cada módulo»
  { id: 'actas.usar', label: 'Actas', claro: 'Actas: solo las suyas', desc: 'Crear, llenar y finalizar sus actas y cargar sus evidencias.', novedad: ['permisos-por-modulo', 'actas-digitales'] },
  { id: 'actas.todas', label: 'Ver actas de todos', claro: 'Actas: de todos', desc: 'Ve las actas de todo el equipo (las abre y baja su PDF), sin poder cambiarlas.', novedad: 'actas-ver-todas' },
  { id: 'evidencias.usar', label: 'Evidencias', claro: 'Evidencias: solo las suyas', desc: 'Entrar al módulo Evidencias (ve las de sus actas).', novedad: ['permisos-por-modulo', 'evidencias'] },
  // funciones dentro de un módulo
  { id: 'evidencias.todas', label: 'Ver evidencias de todos', claro: 'Evidencias: de todos', desc: 'En Evidencias ve las actas y las fotos de todo el equipo.', novedad: 'evidencias' },
  { id: 'actas.borrar', label: 'Eliminar borradores', desc: 'Borrar sus propios borradores de actas (pide confirmar dos veces).', novedad: 'actas-borrar-borradores' },
]
export const PERMISOS_ADMIN = ['usuarios.admin', ...PERMISOS.map((p) => p.id)]
/** «Administradores de componente»: lo crea el administrador general y controla a las personas de sus componentes (usuarios.componente). */
export const ROL_ADMIN_COMPONENTE = 'admin-componente'
export const esAdminComponente = (u) => u?.rol === ROL_ADMIN_COMPONENTE
export const PERMISOS_ADMIN_COMPONENTE = ['usuarios.componente', ...PERMISOS.map((p) => p.id)]
/** «Líderes por administrador de componente»: el administrador general le da a un administrador de componente el permiso de marcar líderes. */
export const PERMISO_LIDERES = 'lideres.marcar'
export const permisosDe = (u) =>
  u?.rol === 'admin' ? PERMISOS_ADMIN : esAdminComponente(u) ? [...PERMISOS_ADMIN_COMPONENTE, ...((u.permisos ?? []).includes(PERMISO_LIDERES) ? [PERMISO_LIDERES] : [])] : (u?.permisos ?? []).filter((p) => PERMISOS.some((x) => x.id === p))
export const tiene = (u, perm) => permisosDe(u).includes(perm)
/** ¿Se ofrece este permiso? (sus novedades están aprobadas) */
export const permisoActivo = (content, p) => [].concat(p.novedad ?? []).every((n) => novedadAprobada(content, n))
/** Los permisos que se ofrecen, con su nombre: con «Permisos con nombres claros», «Módulo: solo las suyas» o «Módulo: de todos». */
export const permisosOfrecidos = (content) => {
  const claros = novedadAprobada(content, 'permisos-nombres-claros')
  return PERMISOS.filter((p) => permisoActivo(content, p)).map((p) => (claros && p.claro ? { ...p, label: p.claro } : p))
}

export const etiqueta = (lista, id) => lista.find((x) => x.id === id)?.label ?? id ?? ''

/** Fecha y hora de Colombia, completas: «miércoles, 5 de noviembre de 2026, 3:42:10 p. m.» */
export function fechaCO(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(d)
}
