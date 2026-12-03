export const ID_ACTAS: string
export const ID_ENVIO: RegExp
export const RUTA_LOCAL: RegExp
export const MAX_BASES: number
export const MARGEN_HORA: number
export const MAX_DESDE_CONEXION: number
export const SIN_HORA: string
export const HORA_ATRASADA: string
export const HORA_VIEJA: string
export const FECHA_NO_CREIBLE: string
export const PENDIENTE_NUMERO: string
export const SOLO_EN_ESTE_CELULAR: string
export const SOLO_EN_ESTE_CELULAR_VARIAS: string
export const NECESITA_INTERNET: string
export const SOLO_APARTE: string[]
export function estable(v: unknown): string
export function huellaDatos(datos: unknown): Promise<string>
export function momentoCreible(iso: unknown, opciones: { sello: number | null; ahora?: number; desde?: string | null }): string | null
export interface HoraDelServidor { t: number; local: number; visto?: number; sello: string; asignacion?: { subcomponenteId: number | null } }
export function momentoDelTelefono(r: HoraDelServidor | null, ahora?: number, visto?: number): { iso?: string; sello?: string; motivo?: string }
export function claseDeFallo(e: unknown): 'conexion' | 'sesion' | 'rechazo'
export function faltantesLocales(o: {
  def: import('./formularios/index.js').Formulario
  datos: Record<string, unknown>
  faltantes: typeof import('./formularios/index.js').faltantes
  firmasDe: typeof import('./formularios/index.js').firmasDe
  nombre: string
  tieneFirma: boolean | null
  hallazgosObligatorios: boolean
}): string[]

export interface Pendiente {
  id: string
  cuenta: number
  creado: string
  actualizado: string
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  datos: { [k: string]: any }
  bases: string[]
  finalizar: boolean
  finalizadoEn: string | null
  estado: 'pendiente' | 'rechazada'
  motivo: string
  code: string
  version: number
  tipo: string
  /** nombre corto del formato, para la lista */
  formulario: string
  actaId?: number
  /** con qué componente y subcomponente se hizo: no se sube con otros */
  componenteId?: number | null
  subcomponenteId?: number | null
  visita?: { lat: number; lng: number; precision: number | null; municipio: string } | null
  visitaId?: number | null
  /** la hora firmada por el servidor con que se puso la fecha de creación y la de finalización */
  sello?: string | null
  selloFin?: string | null
  /** copia aparte de un borrador del servidor: conserva su día */
  copiaDe?: number
}
export function paraEnviar(p: Pendiente): Record<string, unknown>

export interface Almacen {
  listar(): Promise<Pendiente[]>
  leer(id: string): Promise<Pendiente | undefined>
  poner(p: Pendiente): Promise<unknown>
  quitar(id: string): Promise<unknown>
}
export interface Subida {
  id: string
  cuenta: number
  actaId: number
  acta: unknown
}
export interface Serie {
  encolar<T>(id: number, datos: Pendiente['datos'], tarea: () => Promise<T>): Promise<T>
  enCamino(id: number): boolean
  versiones(id: number): Pendiente['datos'][]
  alLiberar(f: (id: number) => void): () => void
}
export function crearSerie(max?: number): Serie
export interface Cola {
  anotarBases(cuenta: number, actaId: number, bases: string[]): Promise<void>
  listar(cuenta: number): Promise<Pendiente[]>
  leer(cuenta: number, id: string): Promise<Pendiente | null>
  porActa(cuenta: number, actaId: number): Promise<Pendiente | null>
  crear(cuenta: number, campos: Partial<Pendiente> & { tipo: string; formulario: string }): Promise<Pendiente>
  guardar(cuenta: number, id: string, datos: Pendiente['datos']): Promise<Pendiente | null>
  editarServidor(cuenta: number, campos: Partial<Pendiente> & { actaId: number; datos: Pendiente['datos'] }): Promise<Pendiente>
  finalizar(cuenta: number, id: string, datos: Pendiente['datos'], momento?: { en?: string | null; sello?: string | null }): Promise<Pendiente | null>
  descartar(cuenta: number, id: string): Promise<boolean>
  comoNueva(cuenta: number, id: string): Promise<Pendiente | null>
  ocupar(id: string): void
  liberar(id: string): void
  subir(cuenta: number, token: string, opciones?: { solo?: string | null; sigue?: () => boolean }): Promise<'bien' | 'conexion' | 'sesion'>
  estaSubiendo(id: string): boolean
  version(): number
  suscribir(f: () => void): () => void
  alSubida(f: (s: Subida) => void): () => void
}
export function crearCola(opciones: {
  almacen: Almacen
  enviar: (cuerpo: Record<string, unknown>, token: string) => Promise<{ acta: { id: number; datos: unknown; estado: string } }>
  nuevoId?: () => string
  ahora?: () => string
  alSubir?: (p: Pendiente, acta: { id: number; datos: unknown; estado: string }, token: string) => Promise<unknown>
  enCamino?: (actaId: number) => boolean
  ganchos?: Ganchos
}): Cola
export interface Ganchos {
  /** NOVEDAD:sin-senal-fotos — si lanza, el pendiente no se quita */
  enlazar?: (p: Pendiente, acta: { id: number; numero?: string | null }) => Promise<unknown>
  enlazarAparte?: (p: Pendiente, otro: Pendiente) => Promise<unknown>
  antesDeQuitar?: (p: Pendiente, acta: { id: number; numero?: string | null }) => Promise<unknown>
  alRechazar?: (p: Pendiente, motivo: string) => Promise<unknown>
  alDescartar?: (p: Pendiente | null) => Promise<unknown>
  alPasarAparte?: (p: Pendiente, otro: Pendiente) => Promise<unknown>
}
