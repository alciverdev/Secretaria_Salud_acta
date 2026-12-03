import type { Formulario } from './formularios/index.js'

export const ID_PDF: string
export const BOTON_PDF: string
export const NECESITA_INTERNET_CON_PDF: string
export const FALTA_MIS_DATOS: string
export const FALTA_MI_FIRMA: string
export const NO_SE_PUDO: string
export function sinHuecoDeNumero(def: Formulario, datos: Record<string, unknown>): boolean
export interface MiFirmaGuardada { perfil: { documento: string; cargo: string; institucion: string }; tieneFirma: boolean; firma: string | null }
export function sinMiFirma(usuario: { usuario: string; identidad?: string }): MiFirmaGuardada
export interface ActaParaPdf { tipo: string; estado: string; numero: string | null; datos: Record<string, unknown>; finalizadoEn: string | null }
export function actaParaPdf(o: {
  def: Formulario
  datos: Record<string, unknown>
  finalizada?: boolean
  finalizadoEn?: string | null
  nacidaAqui?: boolean
  fechaFija?: string
  usuario: { nombre: string; email?: string | null }
  mio: MiFirmaGuardada | null
}): { acta: ActaParaPdf; motivo?: undefined } | { motivo: string; acta?: undefined }
