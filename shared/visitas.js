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

/** Permisos que el administrador da a cada persona. El administrador los tiene todos. `novedad`: solo se ofrece si está aprobada. */
export const PERMISOS = [
  { id: 'visitas.registrar', label: 'Registrar visitas', desc: 'Marcar en el mapa las visitas que hace.', novedad: 'visitas-mapa' },
  { id: 'visitas.ver', label: 'Ver visitas de todos', desc: 'Ve en el mapa y en la lista las visitas de todo el equipo.', novedad: 'visitas-ver-equipo' },
]
export const PERMISOS_ADMIN = ['usuarios.admin', ...PERMISOS.map((p) => p.id)]
export const permisosDe = (u) => (u?.rol === 'admin' ? PERMISOS_ADMIN : (u?.permisos ?? []).filter((p) => PERMISOS.some((x) => x.id === p)))
export const tiene = (u, perm) => permisosDe(u).includes(perm)

export const etiqueta = (lista, id) => lista.find((x) => x.id === id)?.label ?? id ?? ''

/** Fecha y hora de Colombia, completas: «miércoles, 5 de noviembre de 2026, 3:42:10 p. m.» */
export function fechaCO(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(d)
}
