import type { Content, Novedad } from './control.js'
export interface FilaEjemplo { principal: string; secundario?: string; marca?: string }
export interface EjemploGuia { etiqueta?: string; filas: FilaEjemplo[] }
export interface PasoGuia { soloVisible?: boolean; objetivoExacto?: string[]; preparar?: string; ejemploExacto?: EjemploGuia; conNovedad?: string; soloPropia?: boolean; sinPerm?: string; fichaCon?: 'rp2-sin-numero'; sinNovedad?: string; objetivoRecorre?: string | string[]; nivelEvid?: string; llevaA?: 'borrador' | 'finalizada' | 'contrato' | 'contrato-activable'; objetivoActa?: string | string[]; ejemplo?: EjemploGuia; ejemploPasos?: EjemploGuia; fijo?: boolean; objetivoConEjemplos?: string; ruta?: string; objetivo?: string | string[]; titulo: string; texto: string; novedad?: string; perm?: string | string[] }
export interface ModuloGuia { modulo: string; ruta: string; titulo: string; pasos: PasoGuia[] }
export interface PasoVisto { soloVisible?: boolean; objetivoExacto?: string[]; preparar?: string; ejemploExacto?: EjemploGuia; conNovedad?: string; soloPropia?: boolean; sinPerm?: string; fichaCon?: 'rp2-sin-numero'; sinNovedad?: string; objetivoRecorre?: string | string[]; nivelEvid?: string; llevaA?: 'borrador' | 'finalizada' | 'contrato' | 'contrato-activable'; objetivoActa?: string | string[]; ejemplo?: EjemploGuia; ejemploPasos?: EjemploGuia; objetivoConEjemplos?: string; ruta: string; objetivo?: string | string[]; titulo: string; texto: string }
export interface CtxGuia { aprobada: (id: string) => boolean; permitido: (perm: string) => boolean; ruta: (ruta: string) => boolean }
export const GUIA: ModuloGuia[]
export const GUIA_ORDENADA: ModuloGuia[]
export function modulosDeGuia(ctx: CtxGuia): ModuloGuia[]
export function ejemploDePaso(paso: { ejemploPasos?: EjemploGuia } | undefined, activa: boolean): EjemploGuia | null
export function primeroVisible<T>(elementos: ArrayLike<T> | Iterable<T> | null | undefined, visible: (e: T) => boolean): T | null
export function pasosDeModulo(m: ModuloGuia, ctx: CtxGuia): (PasoGuia & { ruta: string })[]
export function guiaCompleta(ctx: CtxGuia, solo?: string): (PasoGuia & { ruta: string })[]
export function novedadesParaAviso(a: { novedades: Novedad[]; content: Content | null | undefined; anterior: string | null | undefined; descartadas?: string[]; permitida: (n: Novedad) => boolean; rutaOk: (ruta: string) => boolean; aprobada: (id: string) => boolean }): Novedad[]
export function pasosDeAviso(nuevas: Novedad[], rutaOk: (ruta: string) => boolean): PasoVisto[]
