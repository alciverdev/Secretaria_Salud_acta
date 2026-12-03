export const ID_CORREO: string
export const EN_COLA: string
export const EN_COLA_SIN_NUMERO: string
export const CANCELAR: string
export const SOLO_CON_TU_SESION: string
export const PUDO_SALIR: string
export const DUDA: string
export const VENCE: number
export const VENCIDO: string
export const SIN_ACTA: string
export function subidaFallo(motivo?: string): string
export function textoNecesitaInternet(conPdf: boolean): string
export const ESPERAS: number[]
export const MAX_INTENTOS: number
export function esperaDe(n: number): number
export function revisarEnvio(o: { para?: string; varios?: boolean; conAceptacion?: boolean; acepta?: boolean; respaldo?: string }): { lista?: string[]; error?: string; falta?: 'acepta' }

export interface Destino {
  para: string
  estado: 'pendiente' | 'enviado' | 'no' | 'dudoso'
  motivo: string
}
export interface CorreoPendiente {
  /** fija: con ella se guarda en el celular */
  clave: string
  /** el identificador que recuerda el servidor */
  id: string
  cuenta: number
  actaId: number | null
  /** el acta que todavía no ha subido (identificador del pendiente) */
  local: string | null
  numero: string | null
  tipo: string
  destinos: Destino[]
  acepta: boolean
  creado: number
  /** la última vez que la persona pidió que saliera */
  confirmado: number
  estado: 'cola' | 'fallido' | 'dudoso'
  motivo: string
  intentos: number
  proximo: number
  red: boolean
  sinRespuesta: boolean
}
export function paraDe(item: CorreoPendiente, estado: Destino['estado']): string[]
export function noSalieron(item: CorreoPendiente): string[]

export interface AlmacenCorreo {
  listar(): Promise<CorreoPendiente[]>
  leer(clave: string): Promise<CorreoPendiente | undefined>
  poner(item: CorreoPendiente): Promise<unknown>
  quitar(clave: string): Promise<unknown>
}
export interface Salido {
  clave: string
  cuenta: number
  actaId: number | null
  tipo: string
  numero: string | null
  para: string[]
}
export interface ColaCorreo {
  listar(cuenta: number): Promise<CorreoPendiente[]>
  leer(cuenta: number, clave: string): Promise<CorreoPendiente | null>
  encolar(cuenta: number, campos: { actaId?: number | null; local?: string | null; numero?: string | null; tipo?: string; para: string[]; acepta?: boolean }): Promise<{ item: CorreoPendiente; nuevo: boolean }>
  cancelar(cuenta: number, clave: string): Promise<boolean>
  reintentar(cuenta: number, clave: string): Promise<CorreoPendiente | null>
  procesar(cuenta: number, token: string, opciones?: { solo?: string | null; volvio?: boolean; sigue?: () => boolean }): Promise<'bien' | 'conexion' | 'sesion'>
  actaSubida(p: { id: string; cuenta: number }, acta: { id: number; numero?: string | null }): Promise<void>
  actaRechazada(p: { id: string; cuenta: number }, motivo: string): Promise<void>
  actaDescartada(p: { id: string; cuenta: number }): Promise<void>
  actaAparte(p: { id: string; cuenta: number }, otro: { id: string }): Promise<void>
  estaEnviando(clave: string): boolean
  salidos(cuenta: number): Salido[]
  salido(clave: string): Salido | null
  entendido(clave: string): void
  alSalir(f: (s: Salido) => void): () => void
  version(): number
  suscribir(f: () => void): () => void
}
export function crearColaCorreo(opciones: {
  almacen: AlmacenCorreo
  enviar: (cuerpo: Record<string, unknown>, actaId: number, token: string) => Promise<{ status: number; data?: unknown; sinSalir?: boolean }>
  pendiente?: (cuenta: number, id: string) => Promise<{ estado: string; motivo: string } | null>
  nuevoId?: () => string
  ahora?: () => number
}): ColaCorreo
