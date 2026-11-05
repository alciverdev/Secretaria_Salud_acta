export interface CampoEntidad { id: string; etiqueta: string; max: number; tipo?: 'correo' | 'url' }
export interface Entidad { nombre: string; entidadMayor: string; ciudad: string; nit?: string; direccion?: string; telefono?: string; correo?: string; horario?: string; web?: string }
export interface PaginaLegal { ruta: string; novedad: string; titulo: string; corto: string }
export const ENTIDAD_CAMPOS: CampoEntidad[]
export const ENTIDAD_BASE: Entidad
export function entidadDe(content: unknown): Entidad
export const PAGINAS_LEGALES: PaginaLegal[]
export const VIGENCIA_LEGAL: string
