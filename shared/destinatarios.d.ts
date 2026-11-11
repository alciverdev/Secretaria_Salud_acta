export const MAX_DESTINATARIOS: number
export const MAX_LARGO_CORREO: number
export function separarDirecciones(texto: unknown, opciones?: { espacios?: boolean }): string[]
export function motivoInvalido(dir: unknown): string | null
export function sinRepetidas(lista: string[]): string[]
export function quitarParaEditar(lista: string[], i: number): { resto: string[]; texto: string }
export function resolverEnvio(lista: string[], texto: unknown): { lista: string[]; error: string }
