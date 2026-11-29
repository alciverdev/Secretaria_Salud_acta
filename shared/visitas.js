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
  // NOVEDAD:sin-senal-actas — INDIVIDUAL: no va por defecto a nadie (el administrador general sí lo tiene)
  { id: 'actas.descartar', label: 'Descartar actas sin subir', desc: 'Quitar del celular un acta hecha sin señal que todavía no se ha subido (pide confirmar dos veces). Lo que está en el servidor no se toca.', novedad: 'sin-senal-actas' },
  // NOVEDAD:contratos-carga — solo se ofrecen con la novedad aprobada; se ejercen dentro del componente de quien los tiene (el administrador general, en todos)
  { id: 'contratos.cargar', label: 'Cargar contratos de su componente', desc: 'Subir contratos iniciales en PDF para crear las cuentas de su gente, dentro de su componente.', novedad: 'contratos-carga' },
  { id: 'contratos.ver', label: 'Ver contratos y fichas de su componente', desc: 'Ver los contratos y las fichas (con sus valores) de las personas de su componente.', novedad: 'contratos-carga' },
  // NOVEDAD:contratos-actas-inicio — INDIVIDUAL como los otros dos: solo con su novedad aprobada y solo dentro del componente de quien lo tiene
  { id: 'contratos.actas', label: 'Cargar actas de inicio de su componente', desc: 'Subir las actas de inicio en PDF de los contratos ya cargados de su componente (completan fechas, cronograma de pagos y supervisor).', novedad: 'contratos-actas-inicio' },
  // NOVEDAD:primer-ingreso-cedula — INDIVIDUAL como los otros: solo con su novedad aprobada, no va por defecto al administrador de componente y se ejerce solo en el componente de quien lo tiene
  { id: 'contratos.activar', label: 'Enviar el enlace de primer ingreso', desc: 'Confirmar el correo de la persona contratista y mandarle el enlace de un solo uso con el que activa su cuenta (solo si su contrato ya tiene acta de inicio), dentro de su componente.', novedad: 'primer-ingreso-cedula' },
  // NOVEDAD:contratos-adiciones — INDIVIDUAL como los otros: solo con su novedad aprobada, no va por defecto al administrador de componente y se ejerce solo en el componente de quien lo tiene
  { id: 'contratos.adiciones', label: 'Cargar adiciones de su componente', desc: 'Subir las adiciones y prórrogas en PDF de contratos ya cargados y con acta de su componente (extienden la fecha de fin, el valor y el cronograma de pagos).', novedad: 'contratos-adiciones' },
  // NOVEDAD:contratos-pagos-marcados — INDIVIDUAL como los otros: solo con su novedad aprobada, no va por defecto al administrador de componente y se ejerce solo en el componente de quien lo tiene
  { id: 'contratos.pagos', label: 'Marcar los pagos del cronograma de su componente', desc: 'En la ficha de un contrato con acta de inicio, marcar cada pago del cronograma como pagado (o quitar la marca): así se va consumiendo el valor del RP y del CDP. Dentro de su componente.', novedad: 'contratos-pagos-marcados' },
]
// NOVEDAD:contratos-carga — los permisos de contratos son INDIVIDUALES: no van en los de siempre del administrador de componente; solo el administrador
// general los tiene implícitos, y solo con la novedad aprobada (la fija el servidor, como fijarPermisosAdminComponente). Sin ella no existen en ningún rol.
export const PERMISOS_CONTRATOS = ['contratos.cargar', 'contratos.ver', 'contratos.actas', 'contratos.activar', 'contratos.adiciones', 'contratos.pagos']
let contratosActivos = false
export const fijarContratos = (v) => {
  contratosActivos = Boolean(v)
}
// NOVEDAD:contratos-actas-inicio — «contratos.actas» existe solo con su propia novedad (la fija el servidor igual que la de arriba)
let actasActivas = false
export const fijarContratosActas = (v) => {
  actasActivas = Boolean(v)
}
// NOVEDAD:primer-ingreso-cedula — «contratos.activar» existe solo con su propia novedad (la fija el servidor igual que las de arriba)
let activarActivo = false
export const fijarContratosActivar = (v) => {
  activarActivo = Boolean(v)
}
// NOVEDAD:contratos-adiciones — «contratos.adiciones» existe solo con su propia novedad (la fija el servidor igual que las de arriba)
let adicionesActivas = false
export const fijarContratosAdiciones = (v) => {
  adicionesActivas = Boolean(v)
}
// NOVEDAD:contratos-pagos-marcados — «contratos.pagos» existe solo con su propia novedad (la fija el servidor igual que las de arriba)
let pagosActivos = false
export const fijarContratosPagos = (v) => {
  pagosActivos = Boolean(v)
}
// NOVEDAD:sin-senal-actas — «actas.descartar» existe solo con su novedad (la fija el servidor) y es individual, como los de contratos
export const PERMISO_DESCARTAR = 'actas.descartar'
let descartarActivo = false
export const fijarDescartar = (v) => {
  descartarActivo = Boolean(v)
}
const esContratos = (id) => PERMISOS_CONTRATOS.includes(id)
const contratoVigente = (id) => (id === 'contratos.pagos' ? contratosActivos && actasActivas && pagosActivos : id === 'contratos.adiciones' ? contratosActivos && actasActivas && adicionesActivas : id === 'contratos.activar' ? contratosActivos && actasActivas && activarActivo : id === 'contratos.actas' ? contratosActivos && actasActivas : contratosActivos)
const contratosVigentes = () => PERMISOS_CONTRATOS.filter(contratoVigente)
const IDS_BASE = PERMISOS.map((p) => p.id).filter((id) => !esContratos(id) && id !== PERMISO_DESCARTAR)
export const PERMISOS_ADMIN = ['usuarios.admin', ...IDS_BASE]
/** «Administradores de componente»: lo crea el administrador general y controla a las personas de sus componentes (usuarios.componente). */
export const ROL_ADMIN_COMPONENTE = 'admin-componente'
export const esAdminComponente = (u) => u?.rol === ROL_ADMIN_COMPONENTE
export const PERMISOS_ADMIN_COMPONENTE = ['usuarios.componente', ...IDS_BASE]
/** «Líderes por administrador de componente»: el administrador general le da a un administrador de componente el permiso de marcar líderes. */
export const PERMISO_LIDERES = 'lideres.marcar'
/**
 * «Permisos del administrador de componente»: lo que el administrador general le puede dar a un administrador de componente para manejar a su gente.
 * `novedad`: solo se ofrece si está aprobada (si es una lista, todas deben estarlo).
 */
export const PERMISOS_GESTION = [
  { id: 'usuarios.componente', label: 'Usuarios de su componente', desc: 'Ver a su gente, crear personas, ponerles contraseña nueva, activarlas o desactivarlas y borrar sus datos personales.', novedad: 'admin-componente' },
  { id: 'identidad.componente', label: 'Revisar la identidad de su gente', desc: 'Ver la cédula y la foto de su gente y aprobar o rechazar su validación de identidad.', novedad: ['admin-componente', 'identidad-verificacion'] },
  { id: 'permisos.componente', label: 'Permisos de su gente', desc: 'Entrar al módulo Permisos y decidir qué puede hacer cada persona de sus componentes.', novedad: ['admin-componente', 'permisos-modulo'] },
  { id: PERMISO_LIDERES, label: 'Marcar líderes', desc: 'Poner o quitar el líder de un subcomponente entre la gente de sus componentes.', novedad: 'lideres-admin-componente' },
  { id: 'historial.componente', label: 'Historial de sus componentes', desc: 'Ver el historial de lo que hizo su gente y de lo que se hizo sobre ella.', novedad: ['admin-componente', 'historial'] },
  { id: 'papelera.componente', label: 'Papelera de sus componentes', desc: 'Ver y recuperar los borradores y las fotos que se borraron en sus componentes.', novedad: ['admin-componente', 'papelera'] },
]
/** Marca interna (el servidor la agrega cuando el administrador general guarda los permisos de un administrador de componente): nunca se muestra. */
export const MARCA_CONFIG = '__config'
// «Permisos del administrador de componente» (novedad admin-componente-permisos): la fija el servidor según el Centro. Apagada, todo igual que antes.
let permisosPropios = false
export const fijarPermisosAdminComponente = (v) => {
  permisosPropios = Boolean(v)
}
export const permisosDe = (u) => {
  const vigente = (p) => p !== PERMISO_DESCARTAR || descartarActivo // NOVEDAD:sin-senal-actas
  if (u?.rol === 'admin') {
    const base = contratosActivos ? [...PERMISOS_ADMIN, ...contratosVigentes()] : PERMISOS_ADMIN
    return descartarActivo ? [...base, PERMISO_DESCARTAR] : base
  }
  if (esAdminComponente(u)) {
    const guardados = u.permisos ?? []
    // con la novedad y con permisos guardados por el administrador general: solo esos
    if (permisosPropios && guardados.includes(MARCA_CONFIG)) return guardados.filter((p) => (PERMISOS.some((x) => x.id === p) && (!esContratos(p) || contratoVigente(p)) && vigente(p)) || PERMISOS_GESTION.some((x) => x.id === p))
    const todoGestion = permisosPropios ? PERMISOS_GESTION.map((p) => p.id).filter((p) => p !== PERMISO_LIDERES) : []
    const asignados = contratosVigentes().filter((p) => guardados.includes(p)) // NOVEDAD:contratos-carga: solo los que se le asignaron
    if (descartarActivo && guardados.includes(PERMISO_DESCARTAR)) asignados.push(PERMISO_DESCARTAR) // NOVEDAD:sin-senal-actas: igual, solo asignado
    return [...new Set([...PERMISOS_ADMIN_COMPONENTE, ...todoGestion, ...asignados, ...(guardados.includes(PERMISO_LIDERES) ? [PERMISO_LIDERES] : [])])]
  }
  return (u?.permisos ?? []).filter((p) => PERMISOS.some((x) => x.id === p) && (!esContratos(p) || contratoVigente(p)) && vigente(p))
}
export const tiene = (u, perm) => permisosDe(u).includes(perm)
/** ¿Se ofrece este permiso? (sus novedades están aprobadas) */
export const permisoActivo = (content, p) => [].concat(p.novedad ?? []).every((n) => novedadAprobada(content, n))
/** Los permisos de gestión que se ofrecen (sus novedades están aprobadas). */
export const permisosGestionOfrecidos = (content) => PERMISOS_GESTION.filter((p) => permisoActivo(content, p))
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
