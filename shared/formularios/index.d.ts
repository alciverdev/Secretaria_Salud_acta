export interface Columna { id: string; etiqueta: string; tipo?: 'texto' | 'fecha' | 'numero'; opciones?: string[]; ancho?: 'completo' }
export interface Campo {
  id: string
  etiqueta: string
  tipo: 'texto' | 'fecha' | 'hora' | 'correo' | 'telefono' | 'parrafo' | 'sino' | 'opcion' | 'casillas' | 'numero' | 'tabla' | 'municipio'
  /** municipio: el campo con el departamento (si no es el Cesar, se escribe) y el campo del código DIVIPOLA que se llena solo */
  depto?: string
  divipola?: string
  obligatorio?: boolean
  ayuda?: string
  inicial?: string
  opciones?: string[]
  /** casillas por grupo (ficha de establecimientos) */
  grupos?: [string, string[]][]
  si?: Record<string, string>
  /** tabla: columnas y cuántas filas trae el formato */
  columnas?: Columna[]
  filas?: number
  /** sugiere números de actas finalizadas de ese formato */
  sugerir?: string
}
export interface Item { codigo: string; texto: string; norma: string; ayuda?: string; na?: boolean; subtitulo?: string; critico?: boolean; puntos: { A: number; AR: number | null; I: number } }
export interface Bloque { codigo: string; titulo: string; peso: number; columnaCritico?: boolean; items: Item[] }
export interface GrupoFirmas { grupo: string; titulo: string; cantidad: number; campos: ('nombre' | 'documento' | 'cargo' | 'institucion' | 'correo' | 'telefono' | 'calidad')[]; requerida?: boolean }
export interface TipoEstablecimiento { et: string; filas?: string[][]; cajas?: number[]; cual?: boolean; libre?: boolean }
export interface Formulario {
  id: string
  familia: 'formulario' | 'inspeccion'
  grupo: 'inspeccion' | 'diligencias' | 'capacitacion' | 'fichas' | 'salud-ambiental' | 'toma-muestras'
  orden: number
  archivo: string
  titulo: string
  corto: string
  nombreDe?: string[]
  secciones?: { titulo: string; campos: Campo[] }[]
  alMenosUno?: { campos: string[]; etiqueta: string }[]
  // inspección
  logos?: string[]
  tipo?: TipoEstablecimiento
  identificacion?: { titulo: string; filas: string | unknown[] }
  ultimaConceptos?: string[]
  leyenda?: [string, string][]
  notaEvaluacion?: string
  seccionI?: string
  itemNegrita?: boolean
  conceptos?: string[]
  niveles?: string[]
  umbrales?: number[]
  muestrasTitulo?: string
  requerimientoFijo?: string
  medidaTitulo?: string
  observaciones?: string[]
  notificacionTitulo?: string
  firmasEstablecimiento?: { titulo: string; institucion: boolean }
  // actas de Salud Ambiental
  escala?: [string, string, string]
  encabezado?: string[]
  alto?: number
  revision?: { titulo: string; docs: string[] }
  radicado?: boolean
  ultimaActa?: boolean
  conceptoTitulo?: string
  notaCritico?: string
  muestrasEtiqueta?: string
  medidaTipos?: string[]
  plazoTitulo?: string
  observacionesPrimero?: boolean
  criteriosTitulo?: string
  bloques: Bloque[]
  firmas?: GrupoFirmas[]
}
export interface Respuesta { cal?: 'A' | 'AR' | 'I' | 'NA'; critico?: boolean; hallazgos?: string }
export interface Calificacion { porcentaje: number; concepto: string; criticoInaceptable: boolean; sinCalificar: number; total: number; bloques: { codigo: string; obtenido: number; maximo: number }[] }

export const FORMULARIOS: Formulario[]
export const GRUPOS: { id: string; titulo: string }[]
export function formulario(id: string): Formulario | null
export const FORMATOS_AMBIENTAL: Formulario[]
export const GRUPO_AMBIENTAL: { id: string; titulo: string }
export const FORMATOS_MUESTRAS: Formulario[]
export const GRUPO_MUESTRAS: { id: string; titulo: string }
export function calificar(def: Formulario, respuestas?: Record<string, Respuesta>): Calificacion
export function camposIdentificacion(def: Formulario): Campo[]
export const IDENTIFICACION: Campo[]
export function numeroActa(sigla: string, anio: number, n: number): string
export const SIGLA_OK: RegExp
export function firmasDe(def: Formulario): GrupoFirmas[]
export function nombreDe(def: Formulario | null, datos?: Record<string, unknown>, tolerante?: boolean): string
export function visible(c: Campo, datos?: Record<string, unknown>): boolean
export function filasLlenas(v: unknown): Record<string, string>[]
export function faltantes(def: Formulario, datos?: Record<string, unknown>, opciones?: { hallazgosObligatorios?: boolean }): string[]
