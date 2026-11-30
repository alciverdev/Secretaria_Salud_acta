export const ID_GUARDADO: string
export const ACTA_CAMBIO: string
export const SIN_GUARDAR_CAMBIO: string
export interface Guardado {
  reposo(id: number): Promise<unknown>
  cargada(id: number, datos: unknown): Promise<void>
  olvidar(id: number): void
  anotar<T>(id: number, datos: unknown, envio: Promise<T>): Promise<T>
  guardar<T extends { acta?: { datos?: unknown } | null }>(id: number, datos: unknown, enviar: (bases: string[] | null) => Promise<T>): Promise<T>
}
export function crearGuardado(opciones?: { huella?: (datos: unknown) => Promise<string>; tope?: number }): Guardado
export function recargarSeguro<T extends { acta?: { datos?: unknown } | null }>(o: { guardado: Guardado; id: number; leer: () => Promise<T>; vale?: (d: T) => boolean; sigue?: () => boolean }): Promise<T | null>
