export const ID_NOVEDAD: string
export const MAX_SIN_CONTACTO: number
export interface Limites { entradas: number; bytes: number; porEntrada: number; actas: number; contratos: number; visitas: number }
export const LIMITES: Limites
export const APARTE_FIRMA: string
export const NECESITA_CONEXION: string
export const NO_GUARDADO: string
export const PARA_ENTRAR: string
export const PASADO_EL_DIA: string
export const ES_COPIA_PDF: string

export interface Entrada { clave: string; cuenta: number; fecha: number; bytes: number; datos?: unknown; usuario?: unknown; huella?: string; contacto?: number; visto?: number }
export interface Respaldo {
  leer(clave: string): Promise<Entrada | undefined>
  poner(e: Entrada): Promise<unknown>
  quitar(clave: string): Promise<unknown>
  listar(): Promise<{ clave: string; cuenta: number; fecha: number; bytes: number }[]>
  vaciar(): Promise<unknown>
}
export function claseDeRuta(ruta: string): 'json' | 'archivo' | null
export function vigente(contacto: number, ahora: number, visto?: number): boolean
export function esFalloDeConexion(e: unknown): boolean
export function actasParaPrecargar<T extends { id: number; propia?: boolean; actualizado: string }>(actas: T[], max?: number): T[]

export interface Motor {
  pedir<T>(ruta: string, token: string, traer: (signal: AbortSignal) => Promise<T>, opciones?: { senal?: AbortSignal }): Promise<{ datos: T; copia?: number }>
  escrito(ruta: string, metodo: string, cuerpo: unknown, respuesta: unknown, token: string, deCuenta?: number | null): Promise<void>
  cuenta(): number | null
  guardarAparte(clave: string, datos: unknown, deCuenta: number, generacion?: number): Promise<unknown>
  leerAparte(clave: string): Promise<Entrada | null>
  quitarAparte(clave: string): Promise<unknown>
  horaVista(): Promise<number | null>
  fallo(): void
  exito(token: string): Promise<void>
  guardarSesion(usuario: unknown, token: string, contacto?: number): Promise<unknown>
  borrarTodo(): Promise<unknown>
  fechaCopia(ruta: string): Promise<number | null>
  generacion(): number
  estado(): { sin: boolean; fecha: number | null }
  otraPantalla(): void
  suscribir(f: () => void): () => void
  alVolver(f: () => void): () => void
}
export function crearMotor(opciones: { respaldo: Respaldo; huella: (token: string) => Promise<string>; alBorrar?: () => void }): Motor
