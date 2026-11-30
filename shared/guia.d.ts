import type { Content, Novedad } from './control.js'
export interface FilaEjemplo { principal: string; secundario?: string; marca?: string }
export interface EjemploGuia { etiqueta?: string; filas: FilaEjemplo[] }
export interface PasoGuia { soloConLegales?: boolean; textoCon?: { novedad: string; texto: string }; soloVisible?: boolean; objetivoExacto?: string[]; preparar?: string; ejemploExacto?: EjemploGuia; conNovedad?: string | string[]; soloPropia?: boolean; formato?: 'inspeccion'; llevaATambien?: 'borrador' | 'finalizada'; sinPerm?: string; fichaCon?: 'rp2-sin-numero'; sinNovedad?: string | string[]; objetivoRecorre?: string | string[]; nivelEvid?: string; llevaA?: 'borrador' | 'finalizada' | 'contrato' | 'contrato-activable'; objetivoActa?: string | string[]; ejemplo?: EjemploGuia; ejemploPasos?: EjemploGuia; fijo?: boolean; objetivoConEjemplos?: string; ruta?: string; objetivo?: string | string[]; titulo: string; texto: string; novedad?: string; perm?: string | string[] }
export interface ModuloGuia { modulo: string; ruta: string; titulo: string; pasos: PasoGuia[] }
export interface PasoVisto { soloVisible?: boolean; objetivoExacto?: string[]; preparar?: string; ejemploExacto?: EjemploGuia; conNovedad?: string | string[]; soloPropia?: boolean; formato?: 'inspeccion'; llevaATambien?: 'borrador' | 'finalizada'; sinPerm?: string; fichaCon?: 'rp2-sin-numero'; sinNovedad?: string | string[]; objetivoRecorre?: string | string[]; nivelEvid?: string; llevaA?: 'borrador' | 'finalizada' | 'contrato' | 'contrato-activable'; objetivoActa?: string | string[]; ejemplo?: EjemploGuia; ejemploPasos?: EjemploGuia; objetivoConEjemplos?: string; ruta: string; objetivo?: string | string[]; titulo: string; texto: string }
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
export function listaDeRecorrido<T>(memo: { clave?: string; trabajo?: number; lista?: Promise<T> }, clave: string, pedir: () => Promise<T>): Promise<T>
export function puedeLlevarAlActa(a: { vivo: boolean; ejemploMostrado: boolean; vigente?: boolean }): boolean
export function descartarTrabajo(memo: { trabajo?: number; lista?: unknown }): void
export function actaDelPaso<T extends { id: number; tipo?: string; estado: string; actualizado: string; propia?: boolean }>(actas: T[], paso: { llevaA?: string; llevaATambien?: string; soloPropia?: boolean; formato?: string }, familiaDe: (tipo: string) => string | undefined, preferida?: number | null): T | undefined
export function objetivoValido(a: { elemento: { isConnected?: boolean } | null | undefined; contenedor: { contains(n: any): boolean } | null | undefined }): boolean
export function estable(previo: unknown, actual: unknown): boolean
export function duenoDelTrabajo(paso: { soloPropia?: boolean; formato?: string } | undefined): boolean
export function debeValidarTrabajo(a: { paso: { soloPropia?: boolean } | undefined; acta: { id: number } | undefined | null; trabajo: number | undefined | null }): boolean
export function siguienteLectura<T>(a: { previo: T | null | undefined; actual: T | null | undefined }): { visto: T | null; estable: boolean }
export function decidirTrasTope(a: { nodoValido: boolean }): 'resaltar' | 'ejemplo'
export const TOPE_DURO_ACTA: number
export function tokenVigente(actual: number, mio: number): boolean
export function decidirDuro(a: { resuelto: boolean; vigente: boolean; vivo: boolean }): boolean
export function decidirTerminacion(a: { nodoValido: boolean; tieneEjemplo: boolean; esDeActa: boolean }): 'resaltar' | 'ejemplo' | 'texto' | 'segun-acceso'
