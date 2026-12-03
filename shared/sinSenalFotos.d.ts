export const ID_FOTOS: string
export const MAX_FOTOS: number
export const MAX_BYTES_FOTO: number
export const EN_COLA: string
export const PRIMERO_EL_ACTA: string
export const SOLO_CON_TU_SESION: string
export const SIN_LAS_FOTOS: string
export const SIN_ESPACIO: string
export const MUY_PESADA: string
export const SIN_ACTA: string
export const SIN_IMAGEN: string
export const NO_PREPARADA: string
export const NO_SE_RECUPERA: string
export const PUDO_LLEGAR: string
export function subidaFallo(motivo?: string): string
export const SIN_ENLACE: string
export const SIN_SEPARAR: string
export const SEPARADA_A_MEDIAS: string
export const NO_SE_LEEN: string
export const NO_SE_SABE: string
export function directaRechazada(motivo?: string): string
export function subirSinCola<T>(pedir: () => Promise<T>): Promise<T>
export function cuantasFotos(n: number): string
export function avisoAlDescartar(n: number): string
export function textoNecesitaInternet(o?: { pdf?: boolean; correo?: boolean }): string
export const ESPERAS: number[]
export const MAX_INTENTOS: number
export function esperaDe(n: number): number
export const ESPERA_TOPE: number
export function esDeActa(x: { actaId: number | null; local: string | null }, acta?: { actaId?: number | null; local?: string | null }): boolean

export interface FotoPendiente {
  /** el identificador hecho en el celular: el que recuerda el servidor */
  clave: string
  cuenta: number
  actaId: number | null
  /** el acta que todavía no ha subido (identificador del pendiente) */
  local: string | null
  numero: string | null
  tipo: string
  /** cuándo se tomó (la fecha de la marca de agua) */
  tomada: string
  lat: number | null
  lng: number | null
  precision: number | null
  municipio: string | null
  /** lo que falta para la marca de agua cuando el acta aún no tiene número (null: la foto ya la lleva) */
  marca: { establecimiento: string; origen: 'foto' | 'gps' | 'visita' | null; quien: string } | null
  creado: number
  estado: 'cola' | 'fallido'
  motivo: string
  /** falló por culpa del acta: vuelve sola cuando el acta sube */
  porActa: boolean
  intentos: number
  caidas: number
  proximo: number
  red: boolean
  sinRespuesta: boolean
}
export type CamposFoto = Pick<FotoPendiente, 'tomada' | 'lat' | 'lng' | 'precision' | 'municipio' | 'marca'> & Partial<Pick<FotoPendiente, 'actaId' | 'local' | 'numero' | 'tipo'>>

export interface AlmacenFotos<I> {
  listar(): Promise<FotoPendiente[]>
  leer(clave: string): Promise<FotoPendiente | undefined>
  poner(item: FotoPendiente, imagen?: I): Promise<unknown>
  quitar(clave: string): Promise<unknown>
  imagen(clave: string): Promise<I | undefined>
}
export interface FotoSubida {
  clave: string
  cuenta: number
  actaId: number | null
  evidencia: { id: number; actaId: number } | null
  data: unknown
  token: string
}
export interface ColaFotos<I> {
  listar(cuenta: number): Promise<FotoPendiente[]>
  leer(cuenta: number, clave: string): Promise<FotoPendiente | null>
  imagen(cuenta: number, clave: string): Promise<I | null>
  encolar(cuenta: number, campos: CamposFoto, imagen: I, yaHay?: number): Promise<FotoPendiente>
  quitar(cuenta: number, clave: string): Promise<boolean>
  reintentar(cuenta: number, clave: string): Promise<FotoPendiente | null>
  procesar(cuenta: number, token: string, opciones?: { solo?: string | null; volvio?: boolean; sigue?: () => boolean }): Promise<'bien' | 'conexion' | 'sesion' | 'espera'>
  actaSubida(p: { id: string; cuenta: number }, acta: { id: number; numero?: string | null }): Promise<void>
  actaRechazada(p: { id: string; cuenta: number }, motivo: string): Promise<void>
  actaDescartada(p: { id: string; cuenta: number }): Promise<void>
  actaAparte(p: { id: string; cuenta: number }, otro: { id: string }): Promise<void>
  quitarDeActa(cuenta: number, local: string): Promise<number>
  estaSubiendo(clave: string): boolean
  faltaEnlazar(local: string): boolean
  alSubir(f: (s: FotoSubida) => void): () => void
  version(): number
  suscribir(f: () => void): () => void
}
export function crearColaFotos<I>(opciones: {
  almacen: AlmacenFotos<I>
  enviar: (foto: FotoPendiente, imagen: I, token: string) => Promise<{ status: number; data?: unknown; sinSalir?: boolean }>
  pendiente?: (cuenta: number, id: string) => Promise<{ estado: string; motivo: string } | null>
  nuevoId?: () => string
  ahora?: () => number
}): ColaFotos<I>
