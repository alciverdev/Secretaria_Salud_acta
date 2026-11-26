export const TODOS_LOS_FORMATOS: string[]
export const FORMATOS_AMBIENTAL_IDS: string[]
export const FORMATOS_MUESTRAS_IDS: string[]
export function formatosValidos(ambiental?: boolean, muestras?: boolean): string[]
export function formatosDelComponente(c: { nombre?: string; formatos?: string[] | null } | null | undefined, ambiental?: boolean, muestras?: boolean): string[]
export const SIN_ACTA_GENERAL: string
export function formatosDeSub(s: { nombre?: string; formatos?: string[] | null } | null | undefined, ambiental?: boolean, muestras?: boolean, opcional?: boolean): string[]
