import type { Content } from '../../../shared/control.js'
import type { ActaParaPdf } from '../../../shared/sinSenalPdf.js'

export function pdfEnTelefono(acta: ActaParaPdf, content: Content): Promise<Uint8Array<ArrayBuffer>>
