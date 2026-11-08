// ACTA DE VISITA – DILIGENCIA DE INSPECCIÓN, VIGILANCIA Y CONTROL (carta), igual a documents/ACTA DE DILIGENCIA IVC.pdf:
// encabezado INVIMA + título + Gobernación del Cesar, párrafo con los espacios llenos, secciones con renglones y firmas.
import { LOGOS, casilla, fechaPartes, imagenDe, limpio, nuevoDoc, parrafoLleno, partirRenglones, terminar } from './comun.js'

export function pdfDiligencia(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  // «PDF sin espacios vacíos»: sin renglones de más y sin saltar de hoja si lo que sigue cabe
  const continuo = Boolean(opciones.continuo)
  const doc = nuevoDoc('LETTER')
  const L = 75
  const R = 540
  const W = R - L
  const PASO = 22 // distancia entre renglones, como en el formato
  const FIN = 752 // el último renglón de cada página

  const encabezado = () => {
    doc.image(LOGOS.invima, 50, 40, { fit: [120, 58], align: 'left', valign: 'center' })
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(def.titulo, 186, 38, { width: 222, align: 'center', lineGap: 0.5 })
    // separador punteado vertical y logo de la Gobernación
    doc.save().moveTo(428, 40).lineTo(428, 100).dash(1, { space: 2 }).lineWidth(0.6).strokeColor('#555').stroke().restore()
    doc.image(LOGOS.gobernacion, 434, 50, { fit: [128, 44], align: 'center', valign: 'center' })
    doc.moveTo(47, 106).lineTo(565, 106).lineWidth(1.2).strokeColor('#000').stroke()
  }
  const corte = opciones.corte
  let y = 0
  const pagina = () => {
    const fin = y
    doc.addPage()
    encabezado()
    y = 128
    corte?.paginaNueva(doc, fin, y)
  }
  // «Firmas acompañadas»: inicio de un bloque; si hace falta, salta de hoja aquí
  const ancla = (clase) => {
    if (corte?.ancla(doc, y, clase)) pagina()
    corte?.sinSalto()
  }
  // la primera página ya existe
  encabezado()
  y = 128

  doc.font('Helvetica-Bold').fontSize(13).text(`ACTA N° ${limpio(acta.numero ?? '__________')}`, L, y, { width: W, align: 'center' })
  y += 30

  // párrafo inicial con los espacios llenos (subrayados), como en el formato
  const f = fechaPartes(d.fecha)
  const seg = [
    ['En '], [d.ciudad, 1], [', a los '], [f.dia, 1], [' días del mes de '], [f.mes, 1], [' de '], [f.anio, 1], [', se hicieron presentes los funcionarios '], [d.funcionarios, 1],
    [', de '], [d.entidad, 1], [' en el establecimiento denominado: '], [d.establecimiento, 1], [', ubicado en la '], [d.direccion, 1], [', NIT '], [d.nit, 1],
    [' Teléfono: '], [d.telefono, 1], [' fax o correo electrónico '], [d.correo, 1], [', con el fin de '], [d.fin, 1], ['. La visita fue atendida por '], [d.atendido, 1],
    [', identificado con C.C '], [d.atendidoCc, 1], [' en calidad de '], [d.atendidoCalidad, 1], [' a quien se le informó el objeto de la visita.'],
  ]
  y = parrafoLleno(doc, seg, L, y, W, { size: 9.5, paso: 17.5 }) + 14

  // secciones con renglones (como en el formato: título, renglones cada 22 pt desde L+10 hasta R-20); el texto va escrito
  // sobre los renglones y, si no cabe, sigue en la página siguiente
  const renglones = (titulo, texto, minimo, extra) => {
    if (y + 27 + 2 * PASO > FIN) pagina()
    ancla('cuerpo')
    doc.font('Helvetica').fontSize(9).fillColor('#000').text(titulo, L + 10, y, { width: W - 30 })
    if (extra) extra(y)
    let linea = y + 27
    const lineas = partirRenglones(doc, texto, W - 38)
    const total = continuo ? Math.max(1, lineas.length) : Math.max(minimo, lineas.length + 1)
    for (let i = 0; i < total; i++) {
      if (linea > FIN) {
        pagina()
        linea = y + 15
      }
      if (lineas[i]) doc.font('Helvetica').fontSize(9.5).fillColor('#000').text(lineas[i], L + 12, linea - 12, { width: W - 34, lineBreak: false })
      doc.moveTo(L + 10, linea).lineTo(R - 20, linea).lineWidth(0.7).strokeColor('#000').stroke()
      linea += PASO
    }
    y = linea - PASO + 38
  }
  renglones('OBJETIVO DE LA VISITA', d.objetivo, 3)
  renglones('ANTECEDENTES', d.antecedentesTexto, 8, (yy) => {
    doc.font('Helvetica').fontSize(9).text('SI', 228, yy, { lineBreak: false }).text('NO', 338, yy, { lineBreak: false })
    casilla(doc, 268, yy - 11, 21, d.antecedentes === 'SI')
    casilla(doc, 391, yy - 11, 21, d.antecedentes === 'NO')
  })
  renglones('DESARROLLO DE LA VISITA (DESCRIPCIÓN DE LA SITUACIÓN ENCONTRADA)', d.desarrollo, 18)
  renglones('OBSERVACIONES', d.observaciones, 18)

  // constancia y firmas (juntas en la misma página)
  y -= 24
  if (y + (continuo ? 80 : 370) > 785) pagina()
  ancla('cuerpo')
  const ff = fechaPartes(acta.finalizadoEn ?? d.fecha)
  const constancia = [['Para constancia se firma por quienes intervinieron en la presente diligencia el día '], [ff.dia, 1], [' del mes de '], [ff.mes, 1], [' de '], [ff.anio, 1], [', de acuerdo a la normatividad sanitaria vigente.']]
  y = parrafoLleno(doc, constancia, L + 10, y, W - 23, { size: 9.5, paso: 23.5 }) + 14
  const bloqueFirmas = (titulo, personas) => {
    if (continuo && y + 140 > 785) pagina()
    ancla('firmas')
    doc.font('Helvetica').fontSize(9).fillColor('#000').text(titulo, L + 10, y, { lineBreak: false })
    const col = [85, 304]
    const filas = [['Firma', 'firma'], ['Nombre', 'nombre'], ['Documento de identidad', 'documento'], ['Cargo', 'cargo']]
    // la raya de la firma deja 28 pt arriba para la imagen; las demás van cada 22 pt, como en el formato
    let raya = y + 42
    for (const [etq, k] of filas) {
      for (let c = 0; c < 2; c++) {
        const p = personas[c] ?? {}
        const x = col[c]
        doc.font('Helvetica').fontSize(9).fillColor('#000').text(etq, x, raya - 9, { lineBreak: false })
        const xl = x + doc.widthOfString(etq) + 2
        doc.moveTo(xl, raya).lineTo(x + 208, raya).lineWidth(0.7).strokeColor('#000').stroke()
        if (k === 'firma') {
          const img = imagenDe(p.firma)
          if (img) doc.image(img, xl + 6, raya - 30, { fit: [150, 29], align: 'center', valign: 'bottom' })
        } else if (p[k]) doc.font('Helvetica-Bold').fontSize(9).text(limpio(p[k]), xl + 4, raya - 9, { width: x + 204 - xl, lineBreak: false, ellipsis: true })
      }
      raya += 22
    }
    y = raya + 33
  }
  bloqueFirmas('Por la Entidad Territorial', acta.datos?.firmas?.funcionarios ?? [])
  bloqueFirmas('Responsable del establecimiento:', acta.datos?.firmas?.establecimiento ?? [])
  corte?.cerrar(doc, y)
  return terminar(doc)
}
