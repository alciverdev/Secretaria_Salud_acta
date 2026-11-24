import { LIMITE_ENVIO_PDF_BYTES, MENSAJE_PDF_ENVIO } from '../../../shared/almacenPdf.js'
import { api, ApiError } from '../api.ts'

// NOVEDAD:pdf-guardado-cargas — manda el PDF al servidor SOLO cuando la persona desmarcó «No guardar». Nunca lanza: el documento ya quedó guardado, y si el PDF no se alcanza a guardar
// se devuelve el motivo para decirlo en la tarjeta. El PDF viaja como cuerpo binario crudo (application/pdf, sin base64): así caben ~4,5 MB, lo que aceptan plataformas como Vercel por petición.
// Si el documento ya existía, el PDF igual se manda: el servidor crea su versión nueva (o dice que es idéntico y no lo repite).
export type TipoCargaPdf = 'contrato' | 'acta-inicio' | 'adicion' | 'cdp' | 'rp'

export async function guardarPdfDe({ tipoCarga, contratoId, numero, referencia, nombre, leer }: { tipoCarga: TipoCargaPdf; contratoId?: number; numero?: number; referencia?: string; nombre: string; leer: () => Promise<Uint8Array> }): Promise<{ ok: boolean; mensaje: string }> {
  try {
    const bytes = await leer()
    if (bytes.length > LIMITE_ENVIO_PDF_BYTES) return { ok: false, mensaje: MENSAJE_PDF_ENVIO }
    const q = new URLSearchParams({ tipoCarga, nombre })
    if (contratoId != null) q.set('contratoId', String(contratoId))
    if (numero != null) q.set('numero', String(numero))
    if (referencia) q.set('referencia', referencia) // NOVEDAD:cdp-carga / rp-carga: un CDP o un RP se guarda por su número
    const r = await api<{ mensaje: string }>(`/archivos-pdf?${q.toString()}`, { method: 'POST', crudo: new Blob([bytes as BlobPart], { type: 'application/pdf' }) })
    return { ok: true, mensaje: r.mensaje }
  } catch (err) {
    // un 413 de la plataforma (no del servidor) llega sin mensaje propio: se explica el límite
    if (err instanceof ApiError && err.status === 413 && err.code !== 'PDF_GRANDE') return { ok: false, mensaje: MENSAJE_PDF_ENVIO }
    return { ok: false, mensaje: err instanceof ApiError || err instanceof Error ? err.message : 'No se pudo guardar el PDF.' }
  }
}
