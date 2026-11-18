export const TOPE_PDF_BYTES: number
export const LIMITE_ENVIO_PDF_BYTES: number
export const TIPOS_CARGA_PDF: string[]
export const MENSAJE_PDF_GRANDE: string
export const MENSAJE_PDF_ENVIO: string
export const MENSAJE_PDF_NO_ES: string
export const MENSAJE_PDF_INCOMPLETO: string
export function esPdfBytes(bytes: ArrayLike<number> | null | undefined): boolean
export function revisarPdf(bytes: Uint8Array): string | null
export function nombreSeguro(n: unknown): string
export function contentDisposition(nombre: unknown, id: number | string): string
