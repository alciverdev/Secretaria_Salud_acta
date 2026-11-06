export interface Municipio { nombre: string; codigo: string }
export const MUNICIPIOS_CESAR: Municipio[]
export const NOMBRES_MUNICIPIOS: string[]
export const CODIGO_CESAR: string
export function esCesar(depto: unknown): boolean
export function municipioCesar(nombre: unknown): Municipio | null
export const CENTROS_MUNICIPIOS: Record<string, [number, number]>
export function municipioCercano(lat: number, lng: number): string | null
