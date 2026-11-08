// MEDIDAS SANITARIAS: acta de aplicación (oficio, 4 hojas), acta de levantamiento (carta, 1 hoja) y formato anexo de congelamiento
// (carta horizontal, 3 hojas), iguales a sus originales de documents/. Los textos fijos (vistos, considerandos, resuelven, notas)
// son los del formato; los espacios en blanco van llenos y subrayados, y los renglones con el texto escrito encima.
import { GRIS_CLARO, Hoja, LOGOS, fechaPartes, imagenDe, limpio, nuevoDoc, parrafoLleno, partirRenglones, terminar } from './comun.js'

/** Renglones del formato con el texto escrito encima (y más renglones si el texto no cabe). Devuelve la «y» de debajo. */
function rayas(h, texto, minimo, { x = h.L, w = h.W, paso = 12.65, size = 11, primera } = {}) {
  const lineas = partirRenglones(h.doc, texto, w - 6, { size })
  const total = Math.max(minimo, lineas.length)
  let y = primera ?? h.y + paso
  for (let i = 0; i < total; i++) {
    if (y > h.FIN) {
      h.pagina()
      y = h.y + paso
    }
    if (lineas[i]) h.doc.font('Helvetica').fontSize(size).fillColor('#000').text(lineas[i], x + 2, y - size + 0.5, { width: w - 4, lineBreak: false })
    h.linea(x, y + 1.5, x + w, y + 1.5, 0.6)
    y += paso
  }
  h.y = y - paso + 4
  return h.y
}

/** Recuadro de tres celdas del encabezado: logo | título | logo. */
function cabecera(h, { x, y, w, alto, izq, centro, der, logoIzq, logoDer, ancho = [0.242, 0.517] }) {
  const a1 = w * ancho[0]
  const a2 = w * ancho[1]
  h.celda(x, y, w, alto)
  h.celda(x + a1, y, a2, alto)
  if (logoIzq) h.doc.image(LOGOS[logoIzq], x + 10, y + 8, { fit: [a1 - 20, alto - 16], align: 'center', valign: 'center' })
  if (logoDer) h.doc.image(LOGOS[logoDer], x + a1 + a2 + 6, y + 8, { fit: [w - a1 - a2 - 12, alto - 16], align: 'center', valign: 'center' })
  if (centro) centro(x + a1, a2)
  if (izq) izq(x, a1)
  if (der) der(x + a1 + a2, w - a1 - a2)
}

/** Bloque de firmas en dos columnas: «Nombre / Firma / C.C. / Cargo» (aplicación) con la firma sobre su raya. */
function firmasDosColumnas(h, personas, filas, { x1, x2, wEt, wRaya, paso = 15, size = 11, y }) {
  let yy = y
  for (const [et, k] of filas) {
    for (const [c, x] of [[0, x1], [1, x2]]) {
      const p = personas[c] ?? {}
      h.txt(et, x, yy, wEt, { size })
      h.linea(x + wEt, yy + size + 1, x + wEt + wRaya, yy + size + 1, 0.6)
      if (k === 'firma') {
        const img = imagenDe(p.firma)
        if (img) h.doc.image(img, x + wEt + 10, yy - 14, { fit: [wRaya - 20, size + 14], align: 'center', valign: 'bottom' })
      } else if (p[k]) {
        // el nombre o el cargo se achica para caber en la raya del formato (en vez de cortarse)
        let s = size - 0.5
        h.doc.font('Helvetica-Bold')
        while (s > 5.5 && h.doc.fontSize(s).widthOfString(limpio(p[k])) > wRaya - 8) s -= 0.25
        h.txt(p[k], x + wEt + 4, yy + 0.5 + (size - 0.5 - s), wRaya - 8, { size: s, bold: true, h: s + 2 })
      }
    }
    yy += paso
  }
  return yy
}

// ======================================================================================================
// ACTA DE APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD (oficio)
// ======================================================================================================
export function pdfMedidaAplicacion(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  // «PDF sin espacios vacíos»: sin saltos de hoja fijos ni renglones de más; cada párrafo pasa de hoja solo si no cabe
  const continuo = Boolean(opciones.continuo)
  const doc = nuevoDoc([612, 936])
  const encabezado = (h) => {
    cabecera(h, {
      x: 30.6, y: 21, w: 548.4, alto: 71, logoIzq: 'invima', logoDer: 'gobernacion', ancho: [0.242, 0.517],
      centro: (x, w) => h.txt(def.titulo.replace('SANITARIA ', 'SANITARIA\n'), x + 4, 45, w - 8, { size: 11, bold: true, align: 'center' }),
    })
    h.y = 112
  }
  const h = new Hoja(doc, { L: 36, R: 575, FIN: 880, arriba: 112, encabezado, corte: opciones.corte })
  encabezado(h)
  const { L, W } = h
  const P = { size: 11, paso: 12.65 }
  const negrita = (t, y, { centro = false } = {}) => h.txt(t, L, y, W, { size: 11, bold: true, align: centro ? 'center' : 'left' })
  /** Un párrafo con sus espacios llenos; sin espacios vacíos, antes de dibujarlo se mira si cabe en la hoja. */
  const parr = (segs, despues = 0, antes = 0) => {
    h.ancla()
    if (continuo) h.necesita(antes + parrafoLleno(doc, segs, L, 0, W, { ...P, medir: true }))
    h.y = parrafoLleno(doc, segs, L, h.y + antes, W, P) + despues
  }

  // número y a quién se aplica
  h.y = 118
  parrafoLleno(doc, [['Acta Nro. ', 'b'], [acta.numero ?? '', true]], L + W / 2 - 76, h.y, 220, { size: 11, justificar: false, blanco: 58 })
  negrita('APLICACIÓN DE MEDIDA SANITARIA A:', 144, { centro: true })
  h.txt(d.establecimiento ?? '', L, 167, W, { size: 11, bold: true, align: 'center' })
  h.linea(L, 180, L + W, 180)
  h.txt('(Nombre del establecimiento comercial, sociedad o persona natural)', L, 183, W, { size: 11, align: 'center' })

  // párrafo de la visita con los espacios llenos
  const f = fechaPartes(d.fecha)
  h.y = parrafoLleno(doc, [
    ['En'], [d.ciudad, 1], [' a los '], [f.dia, 1], [' días del mes de '], [f.mes, 1], ['del año '], [f.anio, 1], [', se hicieron presentes los funcionarios de la Entidad Territorial de Salud (ETS) '],
    [d.funcionarios, 1], [', identificados como abajo aparece, en el establecimiento'], [d.establecimientoVisitado || d.establecimiento, 1], ['NIT'], [d.nit, 1], [' ubicado en '], [d.direccion, 1],
    [', teléfono: '], [d.telefono, 1], [' con el fin de'], [d.fin, 1], ['\n'],
  ], L, 220, W, P)
  if (!continuo) h.y = rayas(h, '', 3, { paso: 12.7, primera: h.y })
  h.y = parrafoLleno(doc, [
    ['La visita fue atendida por el señor (a) '], [d.atendido, 1], [' identificado(a) con C.C Número'], [d.atendidoCc, 1], [' de '], [d.atendidoCcDe, 1], [' en calidad de '], [d.atendidoCalidad, 1],
  ], L, h.y + 4, W, P)
  h.linea(L, h.y + 8, L + W, h.y + 8)

  // objetivos, descripción y situación, con sus renglones
  const seccion = (titulo, texto, minimo, antes = 26) => {
    h.y += antes
    h.ancla()
    h.necesita(40)
    negrita(titulo, h.y)
    // el primer renglón queda debajo del título (el texto no lo tapa)
    h.y += 9.5
    rayas(h, texto, minimo, P)
  }
  seccion('OBJETIVOS:', d.objetivos, continuo ? 1 : 4, 30)
  seccion('DESCRIPCIÓN FÍSICA DEL ESTABLECIMIENTO:', d.descripcion, continuo ? 1 : 4)
  seccion('SITUACIÓN SANITARIA ENCONTRADA:', d.situacion, continuo ? 1 : 12)
  h.y += 32
  h.ancla()
  h.necesita(60)
  h.y = parrafoLleno(doc, [['Se hace toma de muestras   Si'], [d.muestras === 'SI' ? 'X' : '', true], ['No'], [d.muestras === 'NO' ? 'X' : '', true], [', en caso afirmativo relacione el número del acta de toma de muestras '], [d.muestras === 'SI' ? d.muestrasActa : '', true]], L, h.y, W, { ...P, blanco: 28 })
  h.y += 12
  h.y = parrafoLleno(doc, [['Constancia de contra muestras Si'], [d.contramuestras === 'SI' ? 'X' : '', true], [' No'], [d.contramuestras === 'NO' ? 'X' : '', true], [' a cargo de '], [d.contramuestras === 'SI' ? d.contramuestrasCargo : '', true], ['en calidad de'], [d.contramuestras === 'SI' ? d.contramuestrasCalidad : '', true]], L, h.y, W, { ...P, blanco: 28 })

  // ---- hoja 2: vistos y considerandos (sin espacios vacíos, siguen en la misma hoja si caben) ----
  if (continuo) {
    h.y += 34
    h.necesita(26 + 4 * P.paso)
  } else {
    h.pagina()
    h.y = 120
  }
  negrita('VISTOS:', h.y, { centro: true })
  parr([['Teniendo en cuenta la descripción de los hechos citados en el acápite de objetivo y situación encontrada, se establece la obligatoriedad de tomar una decisión sanitaria, en aras de salvaguardar la salud pública.']], 0, 26)
  h.ancla()
  if (continuo) h.necesita(38 + 5 * P.paso)
  negrita('CONSIDERANDOS:', h.y + 12, { centro: true })
  h.y += 38
  for (const t of [
    'Que de acuerdo a lo señalado en el artículo 78 de la constitución política de Colombia, donde se establece que la Ley regulará el control de calidad de bienes y servicios ofrecidos o prestados a la comunidad, así como la información que debe suministrarse al público en su comercialización. Serán responsables, de acuerdo con la ley, quienes en la producción y comercialización de bienes y servicios, atenten contra la salud, la seguridad y el adecuado aprovisionamiento a consumidores y usuarios.',
    'Que de acuerdo a la Ley 715 de 2001, en el artículo 43.3.8. Le corresponde a los Departamentos en salud Publica ejercer acciones de inspección, vigilancia y control de los factores de riesgo del ambiente que afectan la salud humana, y de control de vectores y zoonosis de competencia del sector salud, en coordinación con las autoridades ambientales, en los corregimientos departamentales y en los municipios de categorías 4a, 5a y 6a de su jurisdicción.',
    'El artículo 33 de la Resolución 1229 de 2013 establece que las medidas sanitarias aplicables al modelo de inspección, vigilancia y control sanitario serán las establecidas en la Ley 09 de 1979, el Decreto 3518 de 2006 y las normas que los modifiques, adiciones o sustituyan.',
  ])
    parr([[t]], 12.7)
  parr([['Que para esta visita de inspección, control y vigilancia, se ha delegado a los funcionarios, '], [d.delegados, 1], [' de la ETS de'], [d.etsDe, 1], [', pudiendo ser acompañados por los contratistas (profesionales o técnicos) '], [d.contratistas, 1]], 12.7)
  parr([['Que en cumplimiento al objeto contractual desarrollan y apoyan las actividades de '], [d.actividades, 1]], 12.7)
  parr([['Que de conformidad con la situación sanitaria'], [d.situacionConformidad, 1], [' encontrada en'], [d.encontradaEn, 1], [' se hace necesario aplicar la Medida Sanitaria de Seguridad consistente en'], [d.medida, 1]])
  if (continuo) h.necesita(30)
  h.txt('Por', L, h.y, 20, { size: 11 })
  // «Por …»: 75 renglones en el formato (18 en esta hoja y una hoja entera); sin espacios vacíos, los que lleve el texto
  rayas(h, d.porque, continuo ? 1 : 75, { ...P, primera: h.y + 9.5, x: L })

  // ---- hoja 4: conceptúan, resuelven y firmas (sin espacios vacíos, siguen en la misma hoja si caben) ----
  if (continuo) h.y += 24
  else {
    h.pagina()
    h.y = 120
  }
  parr([['Que los siguientes funcionarios / contratistas (profesionales o técnicos) '], [d.conceptuan, 1], [', conceptúan favorablemente sobre la viabilidad de aplicar la medida sanitaria en cita.']], 12.7)
  parr([['Que en mérito de lo anterior, los funcionarios que asisten a la presente diligencia,']], 22)
  h.ancla()
  if (continuo) h.necesita(38 + 4 * P.paso)
  negrita('RESUELVEN:', h.y, { centro: true })
  h.y += 38
  parr([['PRIMERO. ', 'b'], ['Aplicar la medida sanitaria de seguridad consistente en'], [d.primero || d.medida, 1], [' de conformidad con lo expuesto en la parte considerativa de esta decisión, medida que tendrá carácter preventivo, se aplicará sin perjuicio de las sanciones a que haya lugar y se levantará cuando se compruebe que ha desaparecido las causas que la originaron.']], 12.7)
  parr([['SEGUNDO. ', 'b'], ['Contra la presente decisión no procede recurso alguno.']], 12.7)
  parr([['TERCERO. ', 'b'], ['Copia íntegra de este acto se entregará a la persona que atiende la diligencia de visita.']], 22)
  h.ancla('firmas')
  if (continuo) h.necesita(26 + 26 + 4 * 15 + 10)
  negrita('CÚMPLASE', h.y, { centro: true })
  h.y += 26
  negrita('Funcionarios / Contratistas (profesionales o técnicos)', h.y)
  const filas = [['Nombre', 'nombre'], ['Firma', 'firma'], ['C.C.', 'documento'], ['Cargo', 'cargo']]
  h.y = firmasDosColumnas(h, d.firmas?.funcionarios ?? [], filas, { x1: L, x2: L + 275, wEt: 62, wRaya: 208, y: h.y + 26 })
  h.y += 26
  h.ancla('firmas')
  if (continuo) h.necesita(36 + 4 * 15 + 10)
  negrita('Quienes atienden la diligencia.', h.y)
  firmasDosColumnas(h, d.firmas?.establecimiento ?? [], filas, { x1: L, x2: L + 275, wEt: 62, wRaya: 208, y: h.y + 36 })
  h.y += 36 + 4 * 15
  h.cerrar()
  return terminar(doc)
}

// ======================================================================================================
// ACTA DE LEVANTAMIENTO DE MEDIDA SANITARIA DE SEGURIDAD (carta)
// ======================================================================================================
export function pdfMedidaLevantamiento(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  const h = new Hoja(doc, { L: 85, R: 530, FIN: 770, arriba: 140, corte: opciones.corte })
  const { L, W } = h
  // encabezado: INVIMA | título y número | Gobernación
  cabecera(h, {
    x: 49, y: 37, w: 517, alto: 76, logoIzq: 'invima', logoDer: 'gobernacion', ancho: [0.288, 0.44],
    centro: (x, w) => {
      h.txt(def.titulo.replace('MEDIDA', '\nMEDIDA'), x + 4, 38, w - 8, { size: 11, bold: true, align: 'center' })
      parrafoLleno(doc, [['Acta Nro. ', 'b'], [acta.numero ?? '', true]], x + w / 2 - 54, 87, 180, { size: 11, justificar: false, blanco: 58 })
    },
  })
  const P = { size: 12, paso: 13.8 }
  const f = fechaPartes(d.fecha)
  h.y = parrafoLleno(doc, [
    ['En'], [d.ciudad, 1], ['a los'], [f.dia, 1], ['días del mes de'], [f.mes, 1], ['del año'], [f.anio, 1], [', los funcionarios de la Entidad Territorial de Salud (ETS) '], [d.funcionarios, 1],
    [' identificados como abajo aparece, en ejercicio de funciones oficiales visitaron lasinstalaciones del establecimiento:'],
  ], L, 140, W, P) + 12
  h.y = parrafoLleno(doc, [['Razón social y/o Nombre comercial: '], [d.razonSocial, 1]], L, h.y, W, P)
  h.y = parrafoLleno(doc, [['Actividad:'], [d.actividad, 1]], L, h.y, W, P)
  h.y = parrafoLleno(doc, [['Dirección:'], [d.direccion, 1], ['Teléfono:'], [d.telefono, 1]], L, h.y, W, P)
  h.y = parrafoLleno(doc, [['Representante legal: '], [d.representante, 1]], L, h.y, W, P)
  h.y = parrafoLleno(doc, [
    ['y procedieron al '], ['LEVANTAMIENTO', 'b'], [' de la medida sanitaria de seguridad consistente en '], [d.medida, 1], [' impuesta al establecimiento (o producto) denominado'], [d.denominado, 1],
    [', ubicado en la dirección citada anteriormente, según acta de Aplicación de Medida Sanitaria Nro.'], [d.actaAplicacion, 1], ['de fecha'], [fechaPartes(d.actaAplicacionFecha).corta, 1], ['.'],
  ], L, h.y, W, P) + 16
  // con «firmas acompañadas», lo que sigue al motivo salta de hoja cuando no cabe (antes, con un motivo largo, caía fuera de la hoja)
  const cabe = (alto) => opciones.acompanadas && h.necesita(alto)
  h.ancla()
  h.y = parrafoLleno(doc, [['Se procede al levantamiento de la Medida Sanitaria, motivado en']], L, h.y, W, P)
  rayas(h, d.motivo, 3, { size: 11.5, paso: 14, primera: h.y + 12 })
  h.y += 16
  h.ancla()
  cabe(70)
  h.y = parrafoLleno(doc, [['Esta actuación se realiza con fundamento en lo establecido en la ley 9 de 1979 y su reglamentación, especialmente la normatividad'], [d.normatividad, 1], [' expedida por el Ministerio de Salud y Protección Social.']], L, h.y, W, P) + 12
  h.ancla()
  cabe(30 + 4 * 14.3 + 40)
  h.txt('Para constancia firman los funcionarios que realizaron la presente diligencia.', L, h.y, W, { size: 11, bold: true })
  const filas = [['Firma', 'firma'], ['Nombre', 'nombre'], ['C.C.', 'documento'], ['Cargo', 'cargo']]
  h.y = firmasDosColumnas(h, d.firmas?.funcionarios ?? [], filas, { x1: L, x2: L + 227, wEt: 43, wRaya: 86, size: 8.9, paso: 14.3, y: h.y + 30 })
  h.y += 22
  h.ancla('firmas')
  cabe(30 + 4 * 14.3 + 10)
  h.txt('Responsable o propietario del establecimiento', L, h.y, 300, { size: 11, bold: true })
  h.txt('Testigo', L + 315, h.y, 120, { size: 11, bold: true })
  const resp = [(d.firmas?.establecimiento ?? [])[0] ?? {}, (d.firmas?.testigos ?? [])[0] ?? {}]
  h.y = firmasDosColumnas(h, resp, filas, { x1: L, x2: L + 227, wEt: 43, wRaya: 86, size: 8.9, paso: 14.3, y: h.y + 30 })
  h.cerrar()
  return terminar(doc)
}

// ======================================================================================================
// FORMATO ANEXO ACTA DE CONGELAMIENTO (carta horizontal)
// ======================================================================================================
export function pdfCongelamiento(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  // «PDF sin espacios vacíos»: solo los productos escritos y todo seguido, sin hojas a medio llenar
  const continuo = Boolean(opciones.continuo)
  const doc = nuevoDoc('LETTER', 'landscape')
  const encabezado = (h) => {
    cabecera(h, {
      x: 65, y: 36, w: 658, alto: 91, logoIzq: 'invima', logoDer: 'gobernacion', ancho: [0.321, 0.356],
      centro: (x, w) => {
        h.txt('FORMATO ANEXO ACTA DE\nCONGELAMIENTO.', x + 4, 48, w - 8, { size: 11, bold: true, align: 'center' })
        parrafoLleno(doc, [['FORMATO Nro. ', 'b'], [acta.numero ?? '', true]], x + w / 2 - 70, 86, 200, { size: 11, justificar: false, blanco: 30, fuente: 'Helvetica-Bold' })
      },
    })
    h.y = 150
  }
  const h = new Hoja(doc, { L: 71, R: 737, FIN: 560, arriba: 150, encabezado, corte: opciones.corte })
  encabezado(h)
  const { L, R, W } = h
  const S = { size: 10, paso: 16, fuente: 'Helvetica-Bold', negrita: 'Helvetica-Bold' }
  parrafoLleno(doc, [['ACTA DE APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD Nro. '], [d.actaAplicacion, 1]], 71, 154, 640, { ...S, justificar: false, blanco: 58 })
  parrafoLleno(doc, [['NOMBRE DEL ESTABLECIMIENTO: '], [d.establecimiento, 1]], 71, 185, 640, { ...S, justificar: false })
  parrafoLleno(doc, [['DIRECCIÓN: '], [d.direccion, 1]], 71, 206, 640, { ...S, justificar: false })
  parrafoLleno(doc, [['FECHA: '], [fechaPartes(d.fecha).corta, 1]], 71, 228, 300, { ...S, justificar: false, blanco: 90 })

  // tabla de productos: 8 renglones en el formato (5 en la primera hoja; el motivo del 5.º y 3 más en la segunda)
  const cols = [['nombre', 'Nombre\n(Producto)', 71, 222], ['presentacion', 'Presentación\nComercial', 222, 309], ['vencimiento', 'Fecha de\nVencimiento', 309, 383], ['lote', 'Lote', 383, 425], ['registro', 'RS/ PS /NS', 425, 524], ['fabricante', 'Fabricante', 524, 588], ['distribuidor', 'Distribuidor', 588, 659], ['cantidad', 'Cantidad', 659, 737]]
  const cabeceraTabla = () => {
    for (const [, t, a, b] of cols) {
      h.celda(a, h.y, b - a, 21)
      h.txt(t, a, h.y + (t.includes('\n') ? 1 : 6), b - a, { size: 10, bold: true, align: 'center', lineGap: -1.4 })
    }
    h.y += 21
  }
  const productos = Array.isArray(d.productos) ? d.productos.filter((p) => p && Object.values(p).some((x) => String(x ?? '').trim())) : []
  const n = continuo ? Math.max(1, productos.length) : Math.max(8, productos.length)
  h.y = 260
  cabeceraTabla()
  const filaProducto = (p) => {
    for (const [k, , a, b] of cols) {
      h.celda(a, h.y, b - a, 15.6)
      const val = k === 'vencimiento' ? fechaPartes(p[k]).corta || p[k] : p[k]
      if (val) h.txt(val, a + 2, h.y + 3.5, b - a - 4, { size: 9, h: 11 })
    }
    h.y += 15.6
  }
  const filaMotivo = (p) => {
    h.celda(L, h.y, W, 32)
    h.txt('Motivo:', L + 3, h.y + 12, 50, { size: 10, bold: true })
    if (p.motivo) h.txt(p.motivo, L + 48, h.y + 3, W - 54, { size: 9, h: 27, valign: 'center' })
    h.y += 32
  }
  if (continuo) {
    // cada producto con su motivo; si no caben juntos, pasan a la hoja siguiente con la cabecera de la tabla
    for (let i = 0; i < n; i++) {
      const p = productos[i] ?? {}
      if (h.y + 15.6 + 32 > h.FIN) {
        h.pagina()
        cabeceraTabla()
      }
      filaProducto(p)
      filaMotivo(p)
    }
  } else {
    for (let i = 0; i < n; i++) {
      const p = productos[i] ?? {}
      if (i > 0 && i !== 5) filaMotivo(productos[i - 1] ?? {})
      if (i === 5 || h.y + 47 > h.FIN) {
        // el formato pasa a la segunda hoja después del 5.º producto, con la cabecera de la tabla y su motivo
        h.pagina()
        cabeceraTabla()
        filaMotivo(productos[i - 1] ?? {})
      }
      filaProducto(p)
    }
    filaMotivo(productos[n - 1] ?? {})
  }
  const NOTA = 'NOTA: En caso que los productos en congelamiento no procedan de fábricas de alimentos, diligenciar únicamente los espacios correspondientes a nombre del producto, cantidad y motivo o causal de destrucción.'
  h.ancla()
  if (continuo) h.necesita(26 + 51 + h.alto(NOTA, W, { size: 10, bold: true }))
  h.celda(L, h.y, W, 26)
  h.txt(`PESO TOTAL DEL CONGELAMIENTO: ${limpio(d.pesoTotal ?? '')}`, L + 3, h.y + 9, W - 6, { size: 10, bold: true })
  h.y += 26
  h.txt('RS: Registro Sanitario       PS: Permiso Sanitario    NS: Notificación Sanitaria', L, h.y + 23, W, { size: 10, bold: true })
  h.txt(NOTA, L, h.y + 51, W, { size: 10, bold: true, align: 'justify' })

  // ---- hoja 3: responsable, notificación y firmas ----
  const J = { size: 11, paso: 19, fuente: 'Helvetica-Bold', negrita: 'Helvetica-Bold' }
  const responsable = [['Los productos se guardan bajo la absoluta responsabilidad de: '], [d.responsable, 1], [' en calidad de '], [d.responsableCalidad, 1], [' del establecimiento en mención y solo serán utilizados cuando se notifique expresamente por la autoridad competente.']]
  const notifica = [['Se le notifica al propietario de los productos congelados que el término de la medida sanitaria de congelamiento es de sesenta (60) días calendario improrrogables o fecha inferior a la fecha de vencimiento.']]
  if (continuo) {
    // sigue debajo de la nota si cabe todo junto (responsable, notificación y firmas); si no, en la hoja siguiente
    h.y += 51 + h.alto(NOTA, W, { size: 10, bold: true }) + 24
    const alto = parrafoLleno(doc, responsable, L, 0, W, { ...J, blanco: 200, medir: true }) + 12 + parrafoLleno(doc, notifica, L, 0, W, { ...J, medir: true }) + 92
    h.ancla()
    h.necesita(alto)
    const y1 = parrafoLleno(doc, responsable, L, h.y, W, { ...J, blanco: 200 })
    h.y = parrafoLleno(doc, notifica, L, y1 + 12, W, J)
  } else {
    h.pagina()
    parrafoLleno(doc, responsable, L, 155, W, { ...J, blanco: 200 })
    parrafoLleno(doc, notifica, L, 243, W, J)
    h.y = 282
  }
  const firmaLinea = (et, p, y) => {
    doc.font('Helvetica-Bold').fontSize(11)
    const w = doc.widthOfString(et)
    h.txt(et, L, y, w + 4, { size: 11, bold: true })
    h.linea(L + w + 3, y + 10.5, R - 47, y + 10.5, 0.6)
    const img = imagenDe(p?.firma)
    if (img) doc.image(img, L + w + 10, y - 22, { fit: [150, 28], align: 'left', valign: 'bottom' })
    if (p?.nombre) h.txt(p.nombre, L + w + 170, y + 1, R - L - w - 220, { size: 10, bold: true })
  }
  h.ancla('firmas')
  firmaLinea('POR LA ENTIDAD TERRITORIAL DE SALUD: ', (d.firmas?.funcionarios ?? [])[0], h.y + 20)
  firmaLinea('SE NOTIFICA POR: ', (d.firmas?.establecimiento ?? [])[0], h.y + 56)
  h.y += 70
  h.cerrar()
  return terminar(doc)
}

export { GRIS_CLARO }
