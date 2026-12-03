// NOVEDAD:sin-senal-pdf — pdfkit para el navegador: su versión completa (trae las letras y lo que necesita de Node). Es la misma versión que
// usa el servidor. En los formatos sin sitio para el número se escribe la marca arriba de cada hoja.
import PDFDocument from 'pdfkit/js/pdfkit.standalone.js'
import { PENDIENTE_NUMERO } from '../../../shared/sinSenalActas.js'

let marca = ''
export const marcarHojas = (texto) => {
  marca = texto
}

export default class DocumentoDelTelefono extends PDFDocument {
  /** «Pendiente de número» es más largo que un número: donde el recuadro es angosto, se escribe más pequeño para que se lea entero. */
  text(texto, x, y, opciones) {
    if (texto !== PENDIENTE_NUMERO || !opciones?.width) return super.text(texto, x, y, opciones)
    const antes = this._fontSize
    const ancho = this.widthOfString(texto)
    if (ancho <= opciones.width - 0.5) return super.text(texto, x, y, opciones)
    this.fontSize((antes * (opciones.width - 0.5)) / ancho)
    super.text(texto, x, y, opciones)
    return this.fontSize(antes)
  }

  end() {
    if (marca) {
      const hojas = this.bufferedPageRange()
      for (let i = hojas.start; i < hojas.start + hojas.count; i++) {
        this.switchToPage(i)
        this.save().font('Helvetica-Bold').fontSize(9).fillColor('#000').text(marca, this.page.width - 220, 6, { width: 200, align: 'right', lineBreak: false }).restore()
      }
    }
    return super.end()
  }
}
