// NOVEDAD:contratos-carga — tipos de lo que comparten la web y el servidor para cargar contratos iniciales.
export type NivelAdvertencia = 'error' | 'revisar' | 'info'
export interface Advertencia { campo: string; nivel: NivelAdvertencia; mensaje: string }
export interface CamposContrato {
  numeroContrato: string; numeroProceso: string; modalidad: string; justificacion: string; tipo: string; entidad: string; nit: string
  nombres: string; apellidos: string; tipoDocumento: 'CC' | 'CE' | 'PA' | 'TI'; numeroDocumento: string; lugarExpedicion: string; direccion: string; ciudad: string; telefono: string; correo: string; usuarioSecop: string
  objeto: string; areaConocimiento: string; nucleoBasico: string; componenteTexto: string; vigencia: string
  plazoMeses: number; plazoDias: number; lugarEjecucion: string
  valorTotal: number | null; mensualidad: number | null; baseFraccion: number; formaPago: string
  cdpNumero: string; cdpFecha: string; rubro: string; concepto: string
  obligaciones: string[]
}
export interface ResultadoAnalisis { ok: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string; campos: CamposContrato; advertencias: Advertencia[] }
export const MENSAJE_ILEGIBLE: string
export const MENSAJE_FRAGMENTADO: string
export const MENSAJE_NO_ES_CONTRATO: string
export const MAX_TEXTO: number
export const MAX_FILAS: number
export const CAMPOS_TEXTO: Record<string, [number, boolean]>
export function analizarContrato(texto: unknown): ResultadoAnalisis
export function camposVacios(): CamposContrato
export function legibilidad(texto: string): 'ilegible' | 'fragmentado' | null
export function textoDePaginas(paginas: Array<Array<{ str?: string; hasEOL?: boolean }>>): string
export function validarFicha(fila: unknown): { ok: boolean; errores: Array<{ campo: string; mensaje: string }>; ficha: CamposContrato }
export function limpiarTexto(t: unknown): string
export function sinAcentos(s: string): string
export function comparable(s: unknown): string
export function soloDigitos(v: unknown, max?: number): string
export function normalizarCedula(v: unknown): { valor: string; conPuntos: boolean }
export function normalizarNumeroContrato(v: unknown): string
export function palabrasANumero(texto: string): number | null
export function dineroDetalle(texto: unknown): { pesos: number; decimales: string } | null
export function dineroAPesos(texto: unknown): number | null
export function parsearPlazo(texto: unknown): { meses: number; dias: number } | null
export const CORREO_RE: RegExp
export function correoValido(c: unknown): boolean
export function limpiarCorreo(crudo: unknown): { correo: string; corregido: boolean; invalido: boolean }
export function titulo(s: unknown): string
export function separarNombre(completo: unknown): { nombres: string; apellidos: string; revisar: boolean }
export function fechaDeTexto(dia: unknown, mes: unknown, anio: unknown): string
export function fechaIsoValida(s: unknown): boolean
export function ciudadOficial(texto: unknown): { nombre: string; conocida: boolean }
export function separarCiudadDeDireccion(dir: unknown): { direccion: string; ciudad: string }
export function resolverComponente<T extends { nombre: string; sigla: string; activo?: boolean }>(texto: unknown, lista: T[]): T | null

// Parte B (pantallas)
export const MAX_PDF_TANDA: number
export const MAX_PDF_BYTES: number
export function particionar<T>(lista: T[], n?: number): T[][]
export function mensajeDeAnalisis(r: { ok?: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string } | null | undefined): string
export type Editable = Record<string, string>
export function editableDe(campos: Partial<CamposContrato> | null | undefined): Editable
export function aFila(ed: Editable, componenteId: number | '' | null | undefined): Record<string, unknown>
export function erroresDe(ed: Editable): Array<{ campo: string; mensaje: string }>
export function revisarTanda(yaElegidos: number, nuevos: number, max?: number): { ok: boolean; total: number; max: number; mensaje: string }
export interface EntradaZip { nombre: string; ruta: string; tamano: number; leer(): Promise<Uint8Array> }
export function leerZip(datos: ArrayBuffer | Uint8Array, opc?: { maxPdf?: number }): { entradas: EntradaZip[]; omitidas: number; cifradas: number; grandes: number; ignoradas: number; noLegibles: number }
export function nombreBase(ruta: string): string
export function esPdf(nombre: string): boolean
export function esDeSistema(ruta: string): boolean
export const MAX_ZIP_BYTES: number
export const MENSAJE_SIN_ZIP: string
export const MENSAJE_ZIP_GRANDE: string
export function hayDescompresor(): boolean
export function esRutaPeligrosa(ruta: string): boolean
export function puedeQuitar(it: { estado?: string; res?: { estado?: string } } | undefined | null): boolean
export function quitar<T extends { id: number; estado?: string; res?: { estado?: string } }>(lista: T[], id: number): T[]
export function reiniciar(): { items: never[]; avisos: string[]; limite: string; errorGuardar: string; progreso: string }
export function pagina<T>(lista: T[], n?: number, tam?: number): { items: T[]; pagina: number; paginas: number; total: number }
export function avisosDeZip(nombre: string, z: { cifradas?: number; grandes?: number; noLegibles?: number; ignoradas?: number }, maxMb?: number): string[]
