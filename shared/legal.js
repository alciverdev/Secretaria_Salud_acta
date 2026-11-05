// Lo que comparten la app y el servidor sobre las páginas legales y los datos de la entidad (novedades «legal-*»).

/** Datos de la entidad que el administrador llena en Ajustes → Datos de la entidad (salen en las páginas legales). */
export const ENTIDAD_CAMPOS = [
  { id: 'nombre', etiqueta: 'Nombre de la entidad', max: 120 },
  { id: 'entidadMayor', etiqueta: 'Entidad a la que pertenece', max: 120 },
  { id: 'nit', etiqueta: 'NIT', max: 30 },
  { id: 'direccion', etiqueta: 'Dirección', max: 160 },
  { id: 'ciudad', etiqueta: 'Ciudad', max: 80 },
  { id: 'telefono', etiqueta: 'Teléfono', max: 60 },
  { id: 'correo', etiqueta: 'Correo para consultas y reclamos sobre datos personales', max: 120, tipo: 'correo' },
  { id: 'horario', etiqueta: 'Horario de atención', max: 120 },
  { id: 'web', etiqueta: 'Página web', max: 160, tipo: 'url' },
]

/** Lo que se sabe sin que nadie lo llene. El resto (NIT, dirección, correo…) solo sale cuando el administrador lo escribe. */
export const ENTIDAD_BASE = { nombre: 'Secretaría de Salud Departamental del Cesar', entidadMayor: 'Gobernación del Cesar', ciudad: 'Valledupar, Cesar' }

export function entidadDe(content) {
  const e = content?.entidad ?? {}
  const out = { ...ENTIDAD_BASE }
  for (const c of ENTIDAD_CAMPOS) if (typeof e[c.id] === 'string' && e[c.id].trim()) out[c.id] = e[c.id].trim()
  return out
}

/** Las páginas legales: públicas (se ven sin entrar) y cada una con su novedad. */
export const PAGINAS_LEGALES = [
  { ruta: '/privacidad', novedad: 'legal-privacidad', titulo: 'Política de tratamiento de datos personales', corto: 'Datos personales' },
  { ruta: '/terminos', novedad: 'legal-terminos', titulo: 'Términos y condiciones de uso', corto: 'Términos de uso' },
  { ruta: '/cookies', novedad: 'legal-cookies', titulo: 'Cookies y almacenamiento en tu dispositivo', corto: 'Cookies' },
  { ruta: '/licencias', novedad: 'legal-licencias', titulo: 'Créditos y licencias', corto: 'Créditos y licencias' },
]

/** Desde cuándo rigen los textos legales (cambia si se cambian los textos). */
export const VIGENCIA_LEGAL = '2026-11-05'
