// ACTA DE TOMA DE MUESTRAS DE ALIMENTOS PARA CONSUMO HUMANO Y ETA (LSPC-DDS-EJE-FOR-003, versión 02), igual a documents/Componente
// Salud Ambiental/Toma de muestras Subomponente Alimentos/…FOR-003….xlsx: carta horizontal, una hoja con encabezado del Laboratorio
// de Salud Pública, datos del establecimiento, tabla de 7 muestras, contramuestras, análisis, observaciones, firmas y recibo del laboratorio.
// Las columnas llevan el ancho relativo de las del Excel y las alturas de sus renglones (con la fila de firmas más alta para que quepa la firma).
import { Hoja, LOGOS, fechaPartes, limpio, marcado, nuevoDoc, terminar } from './comun.js'

// ancho de las 16 columnas A..P del Excel
const COL = [11.43, 9.14, 11.43, 10, 9.14, 8.43, 8, 20.29, 9.29, 8.86, 7.86, 8.43, 10.57, 10.86, 7.43, 8.43]
const ACUM = COL.reduce((a, w) => [...a, a.at(-1) + w], [0])
const S = 0.87 // alto de los renglones del Excel → puntos del PDF

export function pdfMuestras(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  const continuo = Boolean(opciones.continuo)
  const doc = nuevoDoc('LETTER', 'landscape')
  const L = 20
  const R = 772
  const W = R - L
  const k = W / ACUM[16]
  const X = (c) => L + ACUM[c] * k
  const FIN = 590
  const alto = (...filas) => filas.reduce((a, r) => a + r, 0) * S

  const encabezado = (h) => {
    const y0 = 20
    const hA = alto(26.25, 20.25, 15.75, 22.5)
    const y5 = y0 + alto(26.25, 20.25, 15.75)
    // izquierda: escudo e Invima (A..C filas 2-4) y «GOBERNACIÓN DEL CESAR» (fila 5)
    h.celda(X(0), y0, X(3) - X(0), y5 - y0)
    h.celda(X(0), y5, X(3) - X(0), y0 + hA - y5)
    doc.image(LOGOS.gobernacion, X(0) + 3, y0 + 3, { fit: [X(1) - X(0) - 6, y5 - y0 - 6], align: 'center', valign: 'center' })
    doc.image(LOGOS.invima, X(1) + 4, y0 + 8, { fit: [X(3) - X(1) - 8, y5 - y0 - 16], align: 'center', valign: 'center' })
    h.txt('GOBERNACIÓN DEL CESAR', X(0), y5 + 6, X(3) - X(0), { size: 8.5, bold: true, align: 'center' })
    // centro
    const yT = y0 + alto(26.25, 20.25)
    h.celda(X(3), y0, X(12) - X(3), yT - y0)
    h.celda(X(3), yT, X(12) - X(3), y0 + hA - yT)
    h.txt('ACTA DE TOMA DE MUESTRAS DE ALIMENTOS PARA CONSUMO HUMANO Y ETA', X(3) + 4, y0 + 12, X(12) - X(3) - 8, { size: 12.5, bold: true, align: 'center' })
    h.txt('LABORATORIO DE SALUD PÚBLICA', X(3), yT + 11, X(12) - X(3), { size: 11, bold: true, align: 'center' })
    // derecha: código, versión, fecha y página
    let y = y0
    for (const [r, t] of [[26.25, 'Código:  LSPC-DDS-EJE-FOR-003'], [20.25, 'Versión:  02'], [15.75, 'Fecha:  2021-09-01'], [22.5, 'Página:']]) {
      h.celda(X(12), y, X(16) - X(12), r * S)
      h.txt(t, X(12) + 4, y + (r * S - 9) / 2 + 0.5, X(16) - X(12) - 6, { size: 8.5, bold: true })
      y += r * S
    }
    h.y = y0 + hA + 13.5 * S
  }
  const h = new Hoja(doc, { L, R, FIN, arriba: 20, encabezado, corte: opciones.corte })
  encabezado(h)
  const celda = (c1, c2, y, hh, o) => h.celda(X(c1), y, X(c2 + 1) - X(c1), hh, o)
  const ancho = (c1, c2) => X(c2 + 1) - X(c1)
  /** Texto con una casilla (con X si está marcada) a la derecha, dentro de la celda. */
  const opcion = (c1, c2, y, hh, t, marcada) => {
    celda(c1, c2, y, hh)
    h.txt(t, X(c1) + 3, y + (hh - 9) / 2, ancho(c1, c2) - 20, { size: 8.5, bold: true })
    h.casilla(X(c2 + 1) - 16, y + (hh - 11) / 2, 11, marcada)
  }
  /** Celda con su rótulo arriba y el valor debajo. */
  const campo = (c1, c2, y, hh, rotulo, valor) => {
    celda(c1, c2, y, hh)
    h.txt(rotulo, X(c1) + 3, y + 2.5, ancho(c1, c2) - 6, { size: 7.6, bold: true })
    if (valor) h.txt(valor, X(c1) + 3, y + 12.5, ancho(c1, c2) - 6, { size: 8.8, h: hh - 13 })
  }

  // ---- fecha, hora y objeto ----
  let y = h.y
  const h7 = alto(14.25, 16.5)
  const mitad = alto(14.25)
  const f = fechaPartes(d.fecha)
  celda(0, 0, y, h7)
  h.txt('FECHA :', X(0) + 3, y + (h7 - 10) / 2, ancho(0, 0) - 4, { size: 9, bold: true })
  celda(1, 3, y, h7)
  h.txt(f.corta, X(1) + 4, y + (h7 - 10) / 2, ancho(1, 3) - 8, { size: 9.5, align: 'center' })
  celda(4, 4, y, h7)
  h.txt('HORA:', X(4), y + (h7 - 10) / 2, ancho(4, 4), { size: 9, bold: true, align: 'center' })
  celda(5, 6, y, h7)
  h.txt(d.hora ? limpio(d.hora) : '', X(5), y + (h7 - 10) / 2, ancho(5, 6), { size: 9.5, align: 'center' })
  celda(7, 15, y, mitad)
  h.txt('OBJETO:', X(7) + 3, y + 3, 80, { size: 9, bold: true })
  const y8 = y + mitad
  const hs = h7 - mitad
  opcion(7, 8, y8, hs, 'CONTROL DE CALIDAD', marcado(d.objeto, 'CONTROL DE CALIDAD'))
  opcion(9, 11, y8, hs, 'RENOVACIÓN RS', marcado(d.objeto, 'RENOVACIÓN RS'))
  celda(12, 15, y8, hs)
  h.txt('OTRO:', X(12) + 3, y8 + (hs - 9) / 2, 30, { size: 8.5, bold: true })
  h.casilla(X(12) + 34, y8 + (hs - 11) / 2, 11, marcado(d.objeto, 'OTRO'))
  if (marcado(d.objeto, 'OTRO') && d.objetoOtro) h.txt(d.objetoOtro, X(12) + 50, y8 + (hs - 9) / 2, ancho(12, 15) - 54, { size: 8.5, h: hs })
  y += h7

  // ---- establecimiento ----
  const h9 = alto(30)
  campo(0, 5, y, h9, 'ESTABLECIMIENTO:', d.establecimiento)
  campo(6, 9, y, h9, 'DIRECCIÓN:', d.direccion)
  campo(10, 12, y, h9, 'TELÉFONO :', d.telefono)
  campo(13, 15, y, h9, 'FAX:', d.fax)
  y += h9
  const h10 = alto(28.5)
  campo(0, 5, y, h10, 'CIUDAD O MUNICIPIO:', d.ciudad)
  campo(6, 8, y, h10, 'DEPARTAMENTO:', d.departamento)
  campo(9, 15, y, h10, 'REPRESENTANTE LEGAL :', d.representante)
  y += h10
  h.y = y

  // ---- tabla de muestras ----
  const cols = [['orden', 'No.  orden', 0, 0], ['unidades', 'No. U/M', 1, 1], ['contenido', 'Contenido neto g/cc por unidad', 2, 3], ['producto', 'Nombre del producto y marca', 4, 7], ['temperatura', 'T °C', 8, 8], ['envase', 'Tipo de envase', 9, 10], ['lote', 'Numero de lote o fecha de vencimiento', 11, 13], ['registro', 'Registro sanitario', 14, 15]]
  const hCab = alto(22.5)
  const hFila = alto(24)
  const cabeceraTabla = () => {
    for (const [, t, a, b] of cols) {
      celda(a, b, h.y, hCab)
      h.txt(t, X(a) + 2, h.y + (hCab - h.alto(t, ancho(a, b) - 4, { size: 8, bold: true, lineGap: -0.5 })) / 2, ancho(a, b) - 4, { size: 8, bold: true, align: 'center', lineGap: -0.5 })
    }
    h.y += hCab
  }
  h.ancla()
  if (h.y + hCab + hFila > FIN) h.pagina()
  cabeceraTabla()
  const lista = (Array.isArray(d.muestras) ? d.muestras : []).filter((m) => m && Object.values(m).some((x) => String(x ?? '').trim()))
  const n = continuo ? Math.max(1, lista.length) : Math.max(7, lista.length)
  for (let i = 0; i < n; i++) {
    const m = lista[i] ?? {}
    // la fila crece lo necesario para que el texto largo se ajuste en varios renglones (nunca se corta)
    const tam = { size: 8.3 }
    const hF = Math.max(hFila, ...cols.map(([id, , a, b]) => (m[id] ? h.alto(String(m[id]), ancho(a, b) - 4, tam) + 8 : 0)))
    if (h.y + hF > FIN) {
      h.pagina()
      cabeceraTabla()
    }
    for (const [id, , a, b] of cols) {
      celda(a, b, h.y, hF)
      if (m[id]) h.txt(m[id], X(a) + 2, h.y + (hF - h.alto(String(m[id]), ancho(a, b) - 4, tam)) / 2, ancho(a, b) - 4, { ...tam, align: id === 'producto' ? 'left' : 'center' })
    }
    h.y += hF
  }

  // ---- convenciones, contramuestras, análisis y observaciones ----
  h.ancla()
  const hConv = alto(15)
  const textoConv = 'Convenciones:  U/M Unidades por muestras del mismo lote; T: Temperatura; El número de unidades por muestra depende de la norma de cada producto. '
  const anchoAn = W - 90
  const hAn = Math.max(alto(18.75), h.alto(d.analisis ?? '', anchoAn - 6, { size: 8.8 }) + 7)
  const hOb = Math.max(alto(24.75, 18, 18.75), h.alto(d.observaciones ?? '', anchoAn - 6, { size: 8.8 }) + 7)
  const h20 = alto(24.75)
  if (h.y + hConv + h20 + hAn + hOb > FIN) h.pagina()
  celda(0, 15, h.y, hConv)
  h.txt(textoConv, X(0) + 3, h.y + 3.5, W - 6, { size: 7.8, bold: true })
  h.y += hConv
  y = h.y
  celda(0, 2, y, h20)
  h.txt('Se deja contramuestra oficial:', X(0) + 3, y + (h20 - 17) / 2, ancho(0, 2) - 6, { size: 8.5 })
  opcion(3, 3, y, h20, 'SI', marcado(d.contramuestraOficial, 'SI'))
  opcion(4, 4, y, h20, 'NO', marcado(d.contramuestraOficial, 'NO'))
  celda(5, 7, y, h20)
  celda(8, 12, y, h20)
  h.txt('Se deja contramuestra en poder del interesado:', X(8) + 3, y + (h20 - 17) / 2, ancho(8, 12) - 6, { size: 8.5, align: 'center' })
  opcion(13, 14, y, h20, 'SI', marcado(d.contramuestraInteresado, 'SI'))
  opcion(15, 15, y, h20, 'NO', marcado(d.contramuestraInteresado, 'NO'))
  y += h20
  // análisis solicitado y observaciones: renglones del formato que crecen si el texto es largo
  celda(0, 15, y, hAn)
  h.txt('Análisis solicitado:', X(0) + 3, y + 5.5, 86, { size: 8.5, bold: true })
  if (d.analisis) h.txt(d.analisis, L + 90, y + 4, anchoAn - 4, { size: 8.8 })
  y += hAn
  celda(0, 15, y, hOb)
  h.txt('Observaciones:', X(0) + 3, y + 5.5, 86, { size: 8.5, bold: true })
  if (d.observaciones) h.txt(d.observaciones, L + 90, y + 4, anchoAn - 4, { size: 8.8 })
  y += hOb
  h.y = y

  // ---- firmas ----
  const hTit = alto(14.25)
  const hFirma = 30
  const hFila2 = alto(17.25)
  const hLab = 30
  const hR = alto(15)
  h.ancla('firmas')
  if (h.y + hTit + hFirma + 3 * hFila2 + hR + hLab > FIN) h.pagina()
  y = h.y
  const entidad = (d.firmas?.funcionarios ?? [])[0] ?? {}
  const dueno = (d.firmas?.establecimiento ?? [])[0] ?? {}
  const lab = (d.firmas?.laboratorio ?? [])[0] ?? {}
  const centrado = (hh) => (hh - 9) / 2
  /** Un bloque de firma (columnas c1..c2): título, firma, nombre, C.C. «de» y cargo y entidad; cde = columna del «de». */
  const bloque = (c1, c2, titulo, p, cde) => {
    celda(c1, c2, y, hTit)
    h.txt(titulo, X(c1), y + 2.5, ancho(c1, c2), { size: 8.8, bold: true, align: 'center' })
    let yy = y + hTit
    const filaE = (rotulo, valor, hh) => {
      celda(c1, c1 + 1, yy, hh)
      h.txt(rotulo, X(c1) + 3, yy + centrado(hh), ancho(c1, c1 + 1) - 4, { size: 8.5 })
      celda(c1 + 2, c2, yy, hh)
      if (valor) h.txt(valor, X(c1 + 2) + 3, yy + centrado(hh), ancho(c1 + 2, c2) - 6, { size: 8.5, h: hh })
      yy += hh
    }
    filaE('Firma', '', hFirma)
    h.firma(p.firma, X(c1 + 2) + 4, yy - hFirma + 2, ancho(c1 + 2, c2) - 8, hFirma - 4)
    filaE('Nombre', p.nombre, hFila2)
    // C.C. de ____ (el «de» es el lugar de expedición: el formato lo deja para escribir a mano)
    celda(c1, c1, yy, hFila2)
    h.txt('C.C.', X(c1) + 3, yy + centrado(hFila2), ancho(c1, c1) - 4, { size: 8.5 })
    celda(c1 + 1, cde - 1, yy, hFila2)
    if (p.documento) h.txt(p.documento, X(c1 + 1) + 3, yy + centrado(hFila2), ancho(c1 + 1, cde - 1) - 6, { size: 8.5 })
    celda(cde, cde, yy, hFila2)
    h.txt('de', X(cde), yy + centrado(hFila2), ancho(cde, cde), { size: 8.5, align: 'center' })
    celda(cde + 1, c2, yy, hFila2)
    yy += hFila2
    filaE('Cargo y entidad', [p.cargo, p.institucion].filter(Boolean).join(' - '), hFila2)
    return yy
  }
  const yFin = bloque(0, 6, 'Por parte de la entidad de salud', entidad, 4)
  bloque(9, 15, 'Por parte de propietario o representante legal', dueno, 14)
  celda(7, 8, y, yFin - y)
  y = yFin

  // ---- recibe el laboratorio ----
  celda(0, 15, y, hR)
  h.txt('Recibe el Laboratorio:', X(0) + 3, y + 3.5, 200, { size: 8.8, bold: true })
  y += hR
  /** Celda con su rótulo a la izquierda; devuelve dónde va el valor. */
  const rotulado = (c1, c2, rotulo, wr) => {
    celda(c1, c2, y, hLab)
    h.txt(rotulo, X(c1) + 3, y + centrado(hLab), wr, { size: 8.5 })
    return [X(c1) + wr + 3, ancho(c1, c2) - wr - 6]
  }
  let [vx, vw] = rotulado(0, 5, 'Nombre:', 36)
  if (lab.nombre) h.txt(lab.nombre, vx, y + centrado(hLab), vw, { size: 8.5, h: hLab })
  ;[vx, vw] = rotulado(6, 8, 'Firma', 26)
  h.firma(lab.firma, vx, y + 2, vw, hLab - 4)
  ;[vx, vw] = rotulado(9, 10, 'Fecha', 26)
  if (d.recibeFecha) h.txt(fechaPartes(d.recibeFecha).corta, vx, y + centrado(hLab), vw + 4, { size: 8 })
  ;[vx, vw] = rotulado(11, 13, 'Hora', 24)
  if (d.recibeHora) h.txt(d.recibeHora, vx, y + centrado(hLab), vw, { size: 8.5 })
  ;[vx, vw] = rotulado(14, 15, 'T:', 14)
  if (d.recibeTemperatura) h.txt(d.recibeTemperatura, vx, y + centrado(hLab), vw + 4, { size: 8.5 })
  y += hLab
  h.y = y
  h.cerrar()

  // número de página en el recuadro del encabezado («Página: 1 de N»)
  const paginas = doc.bufferedPageRange()
  const yPag = 20 + alto(26.25, 20.25, 15.75)
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i)
    h.txt(`${i + 1} de ${paginas.count}`, X(12) + 46, yPag + (22.5 * S - 9) / 2 + 0.5, X(16) - X(12) - 50, { size: 8.5, bold: true })
  }
  return terminar(doc)
}
