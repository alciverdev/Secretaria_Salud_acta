export interface ErrorOrtografia { palabra: string; inicio: number; sugerencias: string[] }
export function crearCorrector(aff: string, dic: string, extras?: string[]): {
  correcta(palabra: string): boolean
  sugerencias(palabra: string, max?: number): string[]
  revisar(texto: string, opciones?: { escribiendo?: number; ignoradas?: Set<string>; max?: number; propuestas?: number }): ErrorOrtografia[]
}
