export interface Opcion { id: string; label: string }
export interface Permiso { id: string; label: string; claro?: string; desc: string; novedad: string | string[]; soloGeneral?: boolean }
export interface UsuarioBasico { rol?: string; permisos?: string[] }

export const TIPOS_VISITA: Opcion[]
export const ESTABLECIMIENTOS: Opcion[]
export const PERMISOS: Permiso[]
export const PERMISOS_ADMIN: string[]
export const PERMISOS_CONTRATOS: string[]
export function fijarContratos(v: boolean): void
export function fijarContratosActas(v: boolean): void // NOVEDAD:contratos-actas-inicio
export function fijarContratosAdiciones(v: boolean): void // NOVEDAD:contratos-adiciones
export function fijarContratosPagos(v: boolean): void // NOVEDAD:contratos-pagos-marcados
export function fijarContratosCdpRp(v: boolean): void // NOVEDAD:cdp-rp-permiso-carga
export function fijarContratosActivar(v: boolean): void // NOVEDAD:primer-ingreso-cedula
export const PERMISOS_GESTION: Permiso[]
export const MARCA_CONFIG: string
export function fijarPermisosAdminComponente(v: boolean): void
export function permisosGestionOfrecidos(content: unknown): Permiso[]
export function permisosDe(u: UsuarioBasico | null | undefined): string[]
export function tiene(u: UsuarioBasico | null | undefined, perm: string): boolean
export function permisoActivo(content: unknown, p: Permiso): boolean
export function permisosOfrecidos(content: unknown): Permiso[]
export function etiqueta(lista: Opcion[], id: string | null | undefined): string
export function fechaCO(iso: string): string
