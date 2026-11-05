export const CEDULA_OK: RegExp
export function limpiarCedula(v: unknown): string
export interface ReglaClave { id: string; texto: string; cumple: (c: string) => boolean }
export const REGLAS_CLAVE: ReglaClave[]
export function claveSegura(c: unknown): boolean
export const CORREO_OK: RegExp
export const MISMA_PERSONA: number
export function distancia(a: number[] | null | undefined, b: number[] | null | undefined): number | null
export const ESTADOS: Record<string, string>
