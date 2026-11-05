export interface Campo {
  id: string
  etiqueta: string
  tipo: 'texto' | 'fecha' | 'correo' | 'parrafo' | 'sino' | 'opcion' | 'numero'
  obligatorio?: boolean
  ayuda?: string
  inicial?: string
  opciones?: string[]
  si?: Record<string, string>
}
export interface Item { codigo: string; texto: string; norma: string; ayuda: string; puntos: { A: number; AR: number | null; I: number } }
export interface Bloque { codigo: string; titulo: string; peso: number; items: Item[] }
export interface Formulario {
  id: string
  familia: 'diligencia' | 'inspeccion'
  archivo: string
  titulo: string
  corto: string
  secciones?: { titulo: string; campos: Campo[] }[]
  tipos?: string[]
  conceptos?: string[]
  bloques: Bloque[]
  firmas?: { funcionarios: number; establecimiento: number; institucion: boolean }
}
export interface Respuesta { cal?: 'A' | 'AR' | 'I' | 'NA'; critico?: boolean; hallazgos?: string }
export interface Calificacion { porcentaje: number; concepto: string; criticoInaceptable: boolean; sinCalificar: number; total: number; bloques: { codigo: string; obtenido: number; maximo: number }[] }

export const FORMULARIOS: Formulario[]
export function formulario(id: string): Formulario | null
export function calificar(def: Formulario, respuestas?: Record<string, Respuesta>): Calificacion
export const IDENTIFICACION: Campo[]
export function numeroActa(sigla: string, anio: number, n: number): string
export const SIGLA_OK: RegExp
export function faltantes(def: Formulario, datos?: Record<string, unknown>): string[]
