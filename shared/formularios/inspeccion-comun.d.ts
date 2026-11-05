import type { Campo, Calificacion, Formulario, Respuesta } from './index.js'
export const IDENTIFICACION: Campo[]
export const CONCEPTOS_ULTIMA: string[]
export const MOTIVOS: string[]
export const LEYENDA: [string, string][]
export const REQUERIMIENTO_FIJO: string
export const NOTA_CRITICO: string
export const NIVELES: string[]
export const ZONAS: string[]
export const TIPOS_DOC: string[]
export const FILAS: Record<string, unknown[]>
export function filasDe(def: Formulario): unknown[]
export function camposIdentificacion(def: Formulario): Campo[]
export function etiquetaUI(et: string): string
export function calificar(def: Formulario, respuestas?: Record<string, Respuesta>): Calificacion
