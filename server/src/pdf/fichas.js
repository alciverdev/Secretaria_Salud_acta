// FICHAS DE INSCRIPCIÓN SANITARIA, iguales a sus originales de documents/:
//   · establecimientos y vehículos de alimentos (FICHAS DE INSCRIPCIONES...xls, igual a Fichas Inscripcion V1 2017.xlsx)
//   · vehículos de carne (FICHA DE INSCRIPCION DE VEHICULOS DE CARNE.xls)
//   · comercializadores de leche cruda (formato del Ministerio de la Protección Social, hoja INSCRIPCIÓN LECHE)
//   · expendio y/o almacenamiento de carne (Resolución 3753 de 2013, hoja INSCRIPCION EXPENDIO DE CARNE)
// Las posiciones se tomaron de la impresión del original (en píxeles de la página a 1000 px de ancho) y se pasan a puntos.
import { ACTIVIDADES_FICHA } from '../../../shared/formularios/fichas.js'
import { GRIS, GRIS_CLARO, Hoja, LOGOS, casilla, fechaPartes, imagenDe, limpio, marcaX, marcado, nuevoDoc, terminar } from './comun.js'

/** Dibujo en coordenadas de la impresión del original (px de una página de 1000 px de ancho). */
class Plano extends Hoja {
  constructor(doc, k = 0.612, dx = 0, dy = 0) {
    super(doc, { L: 0, R: 612, FIN: 780 })
    this.k = k
    this.dx = dx
    this.dy = dy
    this.fs = 1 // escala de la letra
  }
  X(px) {
    return this.dx + px * this.k
  }
  Y(py) {
    return this.dy + py * this.k
  }
  /** recuadro (x1,y1)-(x2,y2) con un valor escrito adentro */
  caja(x1, y1, x2, y2, valor, { size: s0 = 7, fill, bold = true, centro, gris } = {}) {
    const size = s0 * this.fs
    const x = this.X(x1)
    const y = this.Y(y1)
    const w = this.X(x2) - x
    const h = this.Y(y2) - y
    this.celda(x, y, w, h, { fill })
    const t = limpio(valor ?? '')
    if (t) this.txt(t, x + 2.5, y + Math.max(0.5, (h - size) / 2), w - 5, { size, bold, h: Math.max(size + 1, h - 1), align: centro ? 'center' : 'left', color: gris ? '#9a9a9a' : '#000' })
  }
  et(t, x, y, w = 400, { size = 6.4, bold = false, centro = false, italic = false, color } = {}) {
    this.txt(t, this.X(x), this.Y(y), w * this.k, { size: size * this.fs, bold, italic, align: centro ? 'center' : 'left', color })
  }
  cas(x1, y1, x2, y2, marcada) {
    const x = this.X(x1)
    const y = this.Y(y1)
    casilla(this.doc, x, y, this.X(x2) - x, marcada, this.Y(y2) - y)
  }
  /** barra gris de sección con título (y subtítulo) */
  seccion(x1, x2, y1, y2, titulo, sub, { size = 6.6, sizeSub = 5.6 } = {}) {
    const x = this.X(x1)
    const y = this.Y(y1)
    this.celda(x, y, this.X(x2) - x, this.Y(y2) - y, { fill: GRIS })
    this.txt(titulo, x + 2, y + 1.2, this.X(x2) - x - 4, { size, bold: true })
    if (sub) this.txt(sub, x + 2, y + 1.6 + size, this.X(x2) - x - 4, { size: sizeSub })
  }
  rayita(x1, x2, y, valor, { size: s0 = 6.8 } = {}) {
    const size = s0 * this.fs
    this.linea(this.X(x1), this.Y(y), this.X(x2), this.Y(y), 0.5)
    const t = limpio(valor ?? '')
    if (t) this.txt(t, this.X(x1) + 2, this.Y(y) - size - 0.5, this.X(x2) - this.X(x1) - 4, { size, bold: true, h: size + 1 })
  }
  /** firma dentro de un recuadro (se deja salir un poco hacia arriba para que se lea) */
  firmaEn(dataUrl, x1, y1, x2, y2, extra = 6) {
    const img = imagenDe(dataUrl)
    if (!img) return
    const x = this.X(x1)
    const y = this.Y(y1) - extra
    this.doc.image(img, x, y, { fit: [this.X(x2) - x, this.Y(y2) - y - 0.5], align: 'left', valign: 'bottom' })
  }
}
const fecha = (v) => fechaPartes(v).corta

/** Encabezado de las fichas de Excel: logo | título gris | logo. */
function encabezadoFicha(p, { x1, x2, y1, y2, c1, c2, titulo, size, izq = 'gobernacion', der = 'invima' }) {
  p.celda(p.X(x1), p.Y(y1), p.X(x2) - p.X(x1), p.Y(y2) - p.Y(y1))
  p.celda(p.X(c1), p.Y(y1), p.X(c2) - p.X(c1), p.Y(y2) - p.Y(y1), { fill: GRIS })
  p.txt(titulo, p.X(c1) + 3, p.Y(y1) + 2, p.X(c2) - p.X(c1) - 6, { size, bold: true, align: 'center', h: p.Y(y2) - p.Y(y1) - 3, valign: 'center' })
  p.doc.image(LOGOS[izq], p.X(x1) + 6, p.Y(y1) + 3, { fit: [p.X(c1) - p.X(x1) - 12, p.Y(y2) - p.Y(y1) - 6], align: 'center', valign: 'center' })
  p.doc.image(LOGOS[der], p.X(c2) + 4, p.Y(y1) + 3, { fit: [p.X(x2) - p.X(c2) - 8, p.Y(y2) - p.Y(y1) - 6], align: 'center', valign: 'center' })
}

/** Entregado por / recibido por: barra y dos renglones partidos en dos columnas. */
function bloqueEntrega(p, { x1, x2, xm, y1, titulo, filas, persona, alto, sizeTitulo = 6.4, sizeEt = 5.8, altoBarra = 16 }) {
  p.seccion(x1, x2, y1, y1 + altoBarra, titulo, null, { size: sizeTitulo })
  let y = y1 + altoBarra
  for (const fila of filas) {
    fila.forEach(([et, k], i) => {
      const a = i === 0 ? x1 : xm
      const b = i === 0 ? xm : x2
      p.caja(a, y, b, y + alto, '', {})
      p.et(et, a + 2, y + (alto - sizeEt / p.k) / 2, 200, { size: sizeEt })
      if (k === 'firma') p.firmaEn(persona?.firma, a + 70, y, b - 4, y + alto, 8)
      else if (persona?.[k]) {
        const desde = p.doc.font('Helvetica').fontSize(sizeEt).widthOfString(et) / p.k + 14
        p.et(persona[k], a + desde, y + (alto - (sizeEt + 0.6) / p.k) / 2, b - a - desde - 6, { size: sizeEt + 0.6, bold: true })
      }
    })
    y += alto
  }
  return y
}

// ======================================================================================================
// FICHA: SUJETOS O ESTABLECIMIENTOS (carta)
// ======================================================================================================
export function pdfFichaEstablecimientos(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  const p = new Plano(doc)
  const A = 83
  const B = 918
  encabezadoFicha(p, { x1: A, x2: B, y1: 45, y2: 84, c1: 355, c2: 785, titulo: def.titulo, size: 5.8 })
  p.caja(A, 84, B, 150, '')
  p.et('DEPARTAMENTO', 97, 97)
  p.caja(190, 90, 372, 115, d.departamento)
  p.et('MUNICIPIO', 391, 97)
  p.caja(478, 90, 670, 115, d.municipio)
  p.et('FECHA', 697, 97)
  p.caja(760, 90, 905, 115, fecha(d.fecha) || 'día / mes /año', { gris: !d.fecha, centro: true })
  p.et('CÓDIGO DIVIPOLA\nDEPARTAMENTO', 92, 126, 100, { centro: true })
  p.caja(190, 125, 372, 149, d.codigoDepartamento)
  p.et('CÓDIGO DIVIPOLA\nMUNICIPIO', 385, 126, 110)
  p.caja(502, 125, 670, 149, d.codigoMunicipio)
  p.et('NÚMERO DE\nINSCRIPCIÓN', 684, 126, 80)
  p.caja(760, 125, 905, 149, d.inscripcion || acta.numero)

  const sub = '(Esta sección debe ser diligenciada con la información aportada por el responsable de la inscripción del sujeto o establecimiento)'
  p.seccion(A, B, 152, 178, 'IDENTIFICACION DEL SUJETO', sub)
  p.caja(A, 178, B, 186, '', { fill: '#fff' })
  p.seccion(A, B, 186, 205, 'PERSONA JURÍDICA')
  p.caja(A, 205, B, 298, '')
  p.et('RAZÓN SOCIAL', 87, 216)
  p.caja(271, 210, 905, 234, d.razonSocial)
  p.et('NOMBRE COMERCIAL', 94, 244)
  p.caja(271, 238, 905, 262, d.nombreComercial)
  p.et('*TIPO DOCUMENTO DE IDENTIFICACIÓN', 87, 273)
  p.et('NIT', 338, 273)
  p.cas(356, 267, 386, 290, Boolean(d.nit))
  p.et('Número de Identificación Tributaria', 433, 273)
  p.caja(614, 267, 905, 290, d.nit)
  p.seccion(A, B, 298, 313, 'PERSONA NATURAL')
  p.caja(A, 313, B, 404, '')
  p.et('NOMBRE DEL ESTABLECIMIENTO DE\nCOMERCIO', 87, 315, 190)
  p.caja(271, 314, 905, 338, d.nombreEstablecimiento)
  p.et('NOMBRE DEL PROPIETARIO DEL\nESTABLECIMIENTO', 87, 344, 190)
  p.caja(271, 343, 905, 367, d.propietario)
  p.et('*TIPO DOCUMENTO DE IDENTIFICACIÓN', 87, 381)
  p.et('C.C.', 334, 381)
  p.cas(357, 375, 386, 399, d.docTipo === 'C.C.')
  p.et('C.E', 403, 381)
  p.cas(446, 375, 477, 399, d.docTipo === 'C.E')
  p.et('Número de documento', 504, 381)
  p.caja(614, 375, 905, 399, d.documento)

  p.seccion(A, B, 408, 433, 'IDENTIFICACIÓN DEL SUJETO', sub)
  p.caja(A, 433, B, 888 + 30, '')
  p.et('*DIRECCIÓN /UBICACIÓN DEL\nESTABLECIMIENTO', 87, 442, 190)
  p.caja(271, 441, 905, 466, d.direccion)
  p.et('Rural', 87, 484)
  p.cas(144, 477, 190, 500, d.area === 'Rural')
  p.et('Urbano', 273, 484)
  p.cas(325, 477, 357, 500, d.area === 'Urbano')
  p.et('Barrio', 403, 484)
  p.caja(446, 477, 670, 500, d.barrio)
  p.et('Vereda', 683, 484)
  p.caja(716, 477, 905, 500, d.vereda)
  for (const [z, x, a, b] of [['Comuna', 87, 190, 205], ['Localidad', 273, 357, 372], ['Sector', 388, 446, 478], ['Corregimiento', 504, 585, 600], ['Caserío', 657, 716, 746], ['UPZ', 790, 836, 851]]) {
    p.et(z, x, 508)
    p.cas(a, 505, b, 519, d.zona === z)
  }
  p.et('Otro', 87, 541)
  p.cas(144, 529, 190, 553, d.zona === 'Otro')
  p.et('Cuál:', 246, 541)
  p.caja(271, 529, 905, 553, d.zona === 'Otro' ? d.zonaCual : '')
  p.et('TELÉFONO', 87, 570)
  p.caja(190, 564, 386, 584, d.telefono)
  p.et('FAX:', 391, 570)
  p.caja(446, 564, 614, 584, d.fax)
  p.et('CELULAR:', 651, 570)
  p.caja(716, 564, 905, 584, d.celular)
  p.et('CORREO ELECTRÓNICO:', 89, 601)
  p.caja(324, 595, 905, 615, d.correo)
  p.et('*DIRECCIÓN DE NOTIFICACIÓN FÍSICA', 87, 631)
  p.caja(324, 625, 905, 645, d.notificacionFisica)
  p.et('DIRECCIÓN DE NOTIFICACIÓN ELECTRÓNICA', 87, 658)
  p.caja(324, 651, 614, 672, d.notificacionElectronica)
  p.et('Autoriza la notificación\nelectrónica?', 657, 649, 130)
  p.et('SI', 790, 658)
  p.cas(818, 651, 836, 672, d.autorizaElectronica === 'SI')
  p.et('NO', 852, 658)
  p.cas(881, 651, 905, 672, d.autorizaElectronica === 'NO')
  p.et('*MUNICIPIO  DE DIRECCIÓN DE\nNOTIFICACIÓN', 87, 679, 190)
  p.caja(271, 678, 477, 702, d.municipioNotificacion)
  p.et('*DEPARTAMENTO  DE DIRECCIÓN\nDE NOTIFICACIÓN', 504, 679, 170)
  p.caja(670, 678, 905, 702, d.departamentoNotificacion)

  // cuadro de actividades (tres columnas de grupos, como en el formato)
  p.et('Seleccione con (X) las actividades que se desarrollan en el establecimiento o sujeto:', 101, 711, 700)
  const filasY = [723, 745, 767, 787, 810, 832, 860, 888]
  const grupos = Object.fromEntries(ACTIVIDADES_FICHA)
  const columnas = [
    { x: [99, 178, 310, 335], grupos: [['Preparación Alimentos', 0, 5], ['Comedores', 5, 7]] },
    { x: [345, 454, 579, 607], grupos: [['Expendio Alimentos', 0, 2], ['Grandes Superficies', 2, 3], ['Ensamble Alimentos', 3, 5], ['Almacenamiento', 5, 7]] },
    { x: [614, 736, 870, 893], grupos: [['Venta en Vía Pública', 0, 4], ['Expendio Bebidas Alcohólicas', 4, 5], ['Plazas de Mercado', 5, 7]] },
  ]
  for (const col of columnas) {
    const [x0, x1, x2, x3] = col.x
    for (const [g, desde, hasta] of col.grupos) {
      const items = grupos[g]
      const solo = items.length === 1 && items[0] === g
      if (solo) {
        p.caja(x0, filasY[desde], x2, filasY[hasta], '')
        p.et(g, x0, filasY[desde] + 6, x2 - x0, { size: 5.8, bold: true, centro: true })
      } else {
        p.caja(x0, filasY[desde], x1, filasY[hasta], '')
        p.et(g, x0 + 2, (p.Y(filasY[desde]) + p.Y(filasY[hasta])) / 2 / p.k - 7, x1 - x0 - 4, { size: 5.8, bold: true, centro: true })
      }
      items.forEach((it, i) => {
        const y1 = filasY[desde + i]
        const y2 = filasY[desde + i + 1]
        if (!solo) {
          p.caja(x1, y1, x2, y2, '')
          p.et(it, x1 + 2, y1 + (y2 - y1 > 24 ? 2 : 5), x2 - x1 - 4, { size: 5.6, centro: true })
        }
        p.cas(x2 + 6, y1, x3, y2, marcado(d.actividades, it))
      })
    }
  }
  p.et(
    'Nota: este formulario no aplica para Almacenamiento y Expendios de carne y/o productos cárnicos comestibles y comercializadores de leche cruda para consumo humano, estos deben inscribirse con los formularios de su normatividad específica o demás que los modifique o sustituya (Resolución 3753 de 2013 y Decreto 1880 de 2011)',
    85, 892, 830, { size: 5.6 },
  )

  p.seccion(A, B, 929, 952, 'EXCLUSIVO PARA LA ENTIDAD TERRITORIAL DE SALUD', '(Esta sección debe ser diligenciada  por la Entidad Territorial de Salud)')
  p.caja(A, 952, B, 1014, '')
  p.et('¿El establecimiento ha sido inspeccionado por la entidad territorial de salud?', 139, 962, 420)
  p.et('SI', 553, 962)
  p.cas(585, 958, 600, 973, d.inspeccionado === 'SI')
  p.et('NO', 697, 962)
  p.cas(746, 958, 762, 973, d.inspeccionado === 'NO')
  p.et('Fecha de última inspección', 101, 981)
  p.caja(324, 977, 446, 994, fecha(d.ultimaFecha) || 'día / mes /año', { gris: !d.ultimaFecha, centro: true, size: 6 })
  p.et('Ultimo concepto sanitario emitio', 490, 981)
  p.caja(670, 977, 905, 994, d.ultimoConcepto, { size: 6 })
  p.et('Funcionario que realiza Inscripción:', 101, 999)
  p.caja(324, 996, 905, 1012, d.funcionarioInscripcion, { size: 6 })
  p.seccion(A, B, 1014, 1025, 'OBSERVACIONES:', null, { size: 6.4 })
  p.seccion(A, B, 1025, 1037, 'Por parte de la autoridad sanitaria cuando se recibe el formulario:', null, { size: 6 })
  p.caja(A, 1037, B, 1078, d.observacionesAutoridad, { bold: false, size: 6.4 })
  p.seccion(A, B, 1078, 1090, 'Por parte del responsable de la inscripción del sujeto o establecimiento:', null, { size: 6 })
  p.caja(A, 1090, B, 1132, d.observacionesResponsable, { bold: false, size: 6.4 })
  const filas = [[['NOMBRE COMPLETO:', 'nombre'], ['FIRMA:', 'firma']], [['CÉDULA:', 'documento'], ['EN CALIDAD DE:', 'calidad']]]
  let y = bloqueEntrega(p, { x1: A, x2: B, xm: 550, y1: 1132, titulo: 'ENTREGADO POR: (Responsable de la inscripción del sujeto o establecimiento)', filas, persona: d.firmas?.establecimiento?.[0], alto: 17, sizeTitulo: 6, sizeEt: 6 })
  y = bloqueEntrega(p, { x1: A, x2: B, xm: 550, y1: y, titulo: 'RECIBIDO POR:  (Funcionario Entidad Territorial de Salud - ETS)', filas, persona: d.firmas?.funcionarios?.[0], alto: 14, sizeTitulo: 6, sizeEt: 6 })
  p.seccion(A, B, y, y + 12, 'Se entrega copia al interesado.', null, { size: 5.8 })
  return terminar(doc)
}

// ======================================================================================================
// FICHA: VEHÍCULOS TRANSPORTADORES DE ALIMENTOS Y BEBIDAS (carta)
// ======================================================================================================
export function pdfFichaVehiculosAlimentos(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  const p = new Plano(doc)
  const A = 33
  const B = 970
  encabezadoFicha(p, { x1: A, x2: B, y1: 47, y2: 135, c1: 345, c2: 826, titulo: def.titulo, size: 9.4 })
  p.caja(A, 135, B, 231, '')
  p.et('DEPARTAMENTO DE\nLA INSCRIPCIÓN', 40, 152, 105, { centro: true })
  p.caja(152, 143, 396, 186, d.departamento)
  p.et('MUNICIPIO DE LA\nINSCRIPCIÓN', 440, 152, 100, { centro: true })
  p.caja(553, 143, 694, 186, d.municipio)
  p.et('FECHA', 736, 158, 60, { size: 8 })
  p.caja(793, 143, 946, 186, fecha(d.fecha) || 'día / mes /año', { gris: !d.fecha, centro: true })
  p.et('CÓDIGO DIVIPOLA\nDEPARTAMENTO', 40, 198, 105, { centro: true, size: 7 })
  p.caja(152, 196, 361, 224, d.codigoDepartamento)
  p.et('CÓDIGO DIVIPOLA\nMUNICIPIO', 381, 198, 110, { size: 7 })
  p.caja(515, 196, 657, 224, d.codigoMunicipio)
  p.et('NÚMERO DE\nINSCRIPCIÓN', 706, 198, 80, { size: 7 })
  p.caja(793, 196, 946, 224, d.inscripcion || acta.numero)

  const subV = '(Esta sección debe ser diligenciada con la información aportada por el propietario de Vehículo ó interesado)'
  p.seccion(A, B, 231, 267, 'IDENTIFICACIÓN DEL VEHÍCULO', subV, { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 267, B, 547, '')
  p.et('*TIPO DE CARROCERIA', 52, 288, 200, { size: 7 })
  p.caja(262, 281, 946, 304, d.carroceria)
  p.et('* ¿CUAL ES UNIDAD DE TRANSPORTE CON LA QUE CUENTA EL VEHÍCULO?:', 52, 319, 480, { size: 7 })
  const unidades = [['TIPO FURGON', 'PLACA DEL VEHÍCULO', 'placaFurgon', 312], ['TIPO REMOLQUE', 'PLACA DEL REMOLQUE', 'placaRemolque', 344], ['TIPO  SEMIRREMOLQUE', 'PLACA DEL SEMIRREMOLQUE', 'placaSemirremolque', 373]]
  for (const [t, placa, k, y] of unidades) {
    p.et(t, 554, y + 7, 112, { size: 5 })
    p.cas(657, y, 677, y + 22, marcado(d.unidad, t.replace('  ', ' ')))
    p.et(placa, 696, y + 7, 140, { size: 5.2 })
    p.caja(842, y, 946, y + 22, d[k])
  }
  p.et('OTRO TIPO', 263, 411, 80, { size: 5.2 })
  p.cas(344, 404, 361, 426, marcado(d.unidad, 'OTRO TIPO'))
  p.et('CUAL?', 397, 411, 50, { size: 5.2 })
  p.rayita(455, 677, 426, marcado(d.unidad, 'OTRO TIPO') ? d.unidadCual : '')
  p.et('PLACA DEL VEHÍCULO', 696, 411, 140, { size: 5.2 })
  p.caja(842, 404, 946, 426, d.placaOtro)
  p.et('* ¿CUENTA CON CAJA, CONTENEDOR O CISTERNA, CON AISLAMIENTO\nTÉRMICO (ISOTERMO)?', 52, 437, 440, { size: 7 })
  p.et('SI', 529, 445, 20, { size: 7 })
  p.cas(553, 435, 588, 464, d.isotermo === 'SI')
  p.et('NO', 631, 445, 20, { size: 7 })
  p.cas(657, 435, 694, 464, d.isotermo === 'NO')
  p.et('* ¿CUENTA CON UNIDAD DE FRÍO?', 52, 480, 260, { size: 7 })
  p.et('SI', 346, 480, 20, { size: 7 })
  p.cas(379, 472, 429, 497, d.unidadFrio === 'SI')
  p.et('NO', 460, 480, 20, { size: 7 })
  p.cas(515, 472, 553, 497, d.unidadFrio === 'NO')
  p.et('* TIPO DE PRODUCTO TRANSPORTADO', 52, 520, 260, { size: 7 })
  p.caja(344, 508, 946, 540, d.producto)

  p.seccion(A, B, 547, 579, 'IDENTIFICACIÓN DEL PROPIETARIO PERSONA NATURAL O PERSONA JURÍDICA', subV, { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 579, B, 860, '')
  p.et('Persona Natural', 60, 594, 120, { size: 6.4 })
  p.cas(203, 587, 262, 610, d.persona === 'Persona Natural')
  p.caja(344, 587, 946, 610, d.persona === 'Persona Natural' ? d.propietario : '')
  p.et('Persona Jurídica', 57, 626, 120, { size: 6.4 })
  p.cas(203, 618, 262, 643, d.persona === 'Persona Jurídica')
  p.caja(344, 618, 946, 643, d.persona === 'Persona Jurídica' ? d.propietario : '')
  p.et('*DOCUMENTO DE IDENTIFICACIÓN', 57, 660, 240, { size: 6.8 })
  for (const [t, x, a, b] of [['C.C.', 318, 344, 361], ['C.E', 397, 429, 455], ['NIT', 481, 515, 553]]) {
    p.et(t, x, 660, 30, { size: 6.8 })
    p.cas(a, 654, b, 674, d.docTipo === t)
  }
  p.et('Número de documento', 590, 660, 130, { size: 6.4 })
  p.caja(734, 654, 946, 674, d.documento)
  p.et('TELÉFONO', 52, 692, 80, { size: 6.8 })
  p.caja(152, 686, 377, 706, d.telefono)
  p.et('FAX:', 384, 692, 40, { size: 6.8 })
  p.caja(455, 686, 657, 706, d.fax)
  p.et('CELULAR:', 666, 692, 80, { size: 6.8 })
  p.caja(751, 686, 946, 706, d.celular)
  p.et('CORREO ELECTRÓNICO:', 55, 725, 200, { size: 6.8 })
  p.caja(262, 719, 946, 739, d.correo)
  p.et('*DIRECCIÓN DE NOTIFICACIÓN\nFÍSICA', 52, 751, 210, { size: 6.8 })
  p.caja(262, 753, 946, 777, d.notificacionFisica)
  p.et('DIRECCIÓN DE NOTIFICACIÓN\nELECTRÓNICA', 52, 786, 210, { size: 6.8 })
  p.caja(262, 790, 657, 813, d.notificacionElectronica)
  p.et('Autoriza la notificación\nelectrónica?', 679, 790, 140, { size: 6 })
  p.et('SI', 827, 799, 20, { size: 6.4 })
  p.cas(860, 790, 878, 813, d.autorizaElectronica === 'SI')
  p.et('NO', 896, 799, 20, { size: 6.4 })
  p.cas(920, 790, 946, 813, d.autorizaElectronica === 'NO')
  p.et('*MUNICIPIO DE\nNOTIFICACIÓN', 52, 826, 200, { size: 6.8 })
  p.caja(262, 827, 479, 852, d.municipioNotificacion)
  p.et('*DEPARTAMENTO DE\nNOTIFICACIÓN', 517, 826, 170, { size: 6.8 })
  p.caja(694, 827, 946, 852, d.departamentoNotificacion)

  p.seccion(A, B, 860, 893, 'EXCLUSIVO PARA LA ENTIDAD TERRITORIAL DE SALUD', '(Esta sección debe ser diligenciada  por la Entidad Territorial de Salud)', { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 893, B, 963, '')
  p.et('Entidad Territorial de Salud (ETS)', 52, 907, 200, { size: 6 })
  p.caja(262, 900, 588, 924, d.ets)
  p.et('Vehículo vigilado por la ETS', 612, 907, 160, { size: 6 })
  p.et('NO', 777, 907, 20, { size: 6 })
  p.cas(826, 900, 842, 924, d.vigilado === 'NO')
  p.et('SI', 862, 907, 20, { size: 6 })
  p.cas(920, 900, 946, 924, d.vigilado === 'SI')
  p.et('Funcionario que realiza Inscripción:', 52, 942, 200, { size: 6 })
  p.caja(262, 936, 946, 956, d.funcionarioInscripcion)
  p.seccion(A, B, 963, 981, 'OBSERVACIONES:', null, { size: 8.6 })
  p.seccion(A, B, 981, 995, 'Por parte de la autoridad sanitaria cuando se recibe el formulario:', null, { size: 6.4 })
  p.caja(A, 995, B, 1046, d.observacionesAutoridad, { bold: false })
  p.seccion(A, B, 1046, 1062, 'Por parte del responsable del vehículo o quien realiza la inscripción del vehículo:', null, { size: 6.4 })
  p.caja(A, 1062, B, 1116, d.observacionesResponsable, { bold: false })
  const filas = [[['NOMBRE COMPLETO:', 'nombre'], ['FIRMA:', 'firma']], [['CÉDULA:', 'documento'], ['EN CALIDAD DE:', 'calidad']]]
  let y = bloqueEntrega(p, { x1: A, x2: B, xm: 588, y1: 1116, titulo: 'ENTREGADO POR: (Responsable de la inscripción del vehículo)', filas, persona: d.firmas?.establecimiento?.[0], alto: 17, sizeTitulo: 8.4, sizeEt: 6.8, altoBarra: 19 })
  y = bloqueEntrega(p, { x1: A, x2: B, xm: 588, y1: y, titulo: 'RECIBIDO POR:  (Funcionario Entidad Territorial de Salud - ETS)', filas, persona: d.firmas?.funcionarios?.[0], alto: 17, sizeTitulo: 8.4, sizeEt: 6.8, altoBarra: 18 })
  p.seccion(A, B, y, y + 17, 'Se entrega copia al interesado.', null, { size: 6 })
  return terminar(doc)
}

// ======================================================================================================
// FICHA: VEHÍCULOS TRANSPORTADORES DE CARNE Y PRODUCTOS CÁRNICOS COMESTIBLES (carta)
// ======================================================================================================
export function pdfFichaVehiculosCarne(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  const p = new Plano(doc)
  const A = 66
  const B = 938
  encabezadoFicha(p, { x1: A, x2: B, y1: 47, y2: 131, c1: 300, c2: 731, titulo: def.titulo, size: 9.6 })
  p.caja(A, 131, B, 222, '')
  p.et('DEPARTAMENTO\nDE LA INSCRIPCIÓN', 80, 146, 102, { centro: true, size: 5.8 })
  p.caja(180, 138, 351, 178, d.departamento)
  p.et('MUNICIPIO DE LA\nINSCRIPCIÓN', 369, 146, 98, { centro: true })
  p.caja(468, 138, 604, 178, d.municipio)
  p.et('FECHA', 645, 152, 50, { size: 8 })
  p.caja(699, 138, 865, 178, fecha(d.fecha) || 'día / mes /año', { gris: !d.fecha, centro: true })
  p.et('CÓDIGO DIVIPOLA\nDEPARTAMENTO', 86, 191, 94, { centro: true })
  p.caja(180, 190, 351, 215, d.codigoDepartamento)
  p.et('CÓDIGO DIVIPOLA\nMUNICIPIO', 369, 191, 98, { centro: true })
  p.caja(468, 190, 604, 215, d.codigoMunicipio)

  const subV = '(Esta sección debe ser diligenciada con la información aportada por el propietario de Vehículo ó interesado)'
  p.seccion(A, B, 222, 257, 'IDENTIFICACIÓN DEL VEHÍCULO', subV, { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 257, B, 456, '')
  p.et('*MARCA DE VEHÍCULO', 88, 278, 150, { size: 7 })
  p.caja(231, 270, 351, 293, d.marca)
  p.et('MÓDELO', 353, 278, 60, { size: 7 })
  p.caja(416, 270, 535, 293, d.modelo)
  p.et('* ¿CUAL ES UNIDAD DE TRANSPORTE CON LA QUE CUENTA EL VEHÍCULO?:', 85, 307, 400, { size: 6 })
  const unidades = [['TIPO FURGON', 'PLACA DEL VEHÍCULO', 'placaFurgon', 301], ['TIPO REMOLQUE', 'PLACA DEL REMOLQUE', 'placaRemolque', 331], ['TIPO  SEMIRREMOLQUE', 'PLACA DEL SEMIRREMOLQUE', 'placaSemirremolque', 359]]
  for (const [t, placa, k, y] of unidades) {
    p.et(t, 469, y + 7, 112, { size: 4.6 })
    p.cas(569, y, 588, y + 22, marcado(d.unidad, t.replace('  ', ' ')))
    p.et(placa, 606, y + 7, 140, { size: 5 })
    p.caja(748, y, 865, y + 22, d[k])
  }
  p.et('* ¿CUENTA CON CAJA, CONTENEDOR O CISTERNA, CON\nAISLAMIENTO TÉRMICO (ISOTERMO)?', 85, 391, 360, { size: 6.8 })
  p.et('SI', 445, 400, 20, { size: 6.8 })
  p.cas(469, 391, 502, 417, d.isotermo === 'SI')
  p.et('NO', 544, 400, 20, { size: 6.8 })
  p.cas(569, 391, 604, 417, d.isotermo === 'NO')
  p.et('* ¿CUENTA CON UNIDAD DE FRÍO?', 85, 433, 210, { size: 6.8 })
  p.et('SI', 302, 433, 20, { size: 6.8 })
  p.cas(334, 426, 368, 449, d.unidadFrio === 'SI')
  p.et('NO', 397, 433, 20, { size: 6.8 })
  p.cas(433, 426, 468, 449, d.unidadFrio === 'NO')

  p.seccion(A, B, 456, 494, 'IDENTIFICACIÓN DEL PROPIETARIO', subV, { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 494, B, 683, '')
  p.et('*NOMBRE DEL PROPIETARIO', 85, 509, 220, { size: 7 })
  p.caja(334, 501, 865, 525, d.propietario)
  p.et('*DOCUMENTO DE IDENTIFICACIÓN', 85, 542, 220, { size: 7 })
  for (const [t, x, a, b] of [['C.C.', 308, 334, 351], ['C.E.', 363, 393, 416], ['NIT', 436, 468, 485]]) {
    p.et(t, x, 542, 30, { size: 5.4 })
    p.cas(a, 536, b, 556, d.docTipo === t)
  }
  p.et('Número de documento', 510, 542, 100, { size: 5.4 })
  p.caja(604, 536, 865, 556, d.documento)
  p.et('TELÉFONO', 85, 572, 90, { size: 7 })
  p.caja(180, 567, 334, 586, d.telefono)
  p.et('FAX:', 339, 572, 50, { size: 7 })
  p.caja(393, 567, 569, 586, d.fax)
  p.et('CELULAR:', 577, 572, 80, { size: 7 })
  p.caja(659, 567, 865, 586, d.celular)
  p.et('CORREO ELECTRÓNICO:', 88, 604, 150, { size: 7 })
  p.caja(231, 598, 865, 618, d.correo)
  p.et('*DIRECCIÓN DOMICILIO', 88, 634, 150, { size: 7 })
  p.caja(231, 629, 865, 648, d.direccion)
  p.et('*MUNICIPIO DOMICILIO', 88, 663, 150, { size: 7 })
  p.caja(231, 659, 416, 676, d.municipioDomicilio)
  p.et('*DEPARTAMENTO DOMICILIO', 440, 663, 170, { size: 7 })
  p.caja(604, 659, 865, 676, d.departamentoDomicilio)

  p.seccion(A, B, 683, 714, 'EXCLUSIVO PARA LA ENTIDAD TERRITORIAL DE SALUD', '(Esta sección debe ser diligenciada  por la Entidad Territorial de Salud)', { size: 8.6, sizeSub: 6.2 })
  p.caja(A, 714, B, 800, '')
  p.et('Entidad Territorial de Salud', 85, 733, 140, { size: 5.6 })
  p.caja(231, 722, 535, 752, d.ets)
  p.et('Inscripción No', 575, 733, 80, { size: 5.6 })
  p.caja(659, 722, 865, 752, d.inscripcion || acta.numero)
  p.et('Funcionario que realiza\nInscripción:', 85, 766, 140, { size: 5.6 })
  p.caja(231, 762, 604, 792, d.funcionarioInscripcion)
  p.et('Fecha:', 617, 773, 40, { size: 5.6 })
  p.caja(659, 762, 865, 792, fecha(d.fechaInscripcion) || 'día / mes /año', { gris: !d.fechaInscripcion, centro: true })
  p.seccion(A, B, 800, 815, 'OBSERVACIONES:', null, { size: 8 })
  p.seccion(A, B, 815, 830, 'Por parte de la autoridad sanitaria cuando se recibe el formulario:', null, { size: 6.4 })
  p.caja(A, 830, B, 887, d.observacionesAutoridad, { bold: false })
  p.seccion(A, B, 887, 902, 'Por parte del responsable del vehículo o quien realiza la inscripción del vehículo:', null, { size: 6.4 })
  p.caja(A, 902, B, 959, d.observacionesResponsable, { bold: false })
  const filas = [[['FIRMA:', 'firma'], ['NOMBRE:', 'nombre']], [['CÉDULA:', 'documento'], ['TELÉFONO DE CONTACTO:', 'telefono']]]
  let y = bloqueEntrega(p, { x1: A, x2: B, xm: 502, y1: 959, titulo: 'ENTREGADO POR: (Propietario o interesado del vehículo)', filas, persona: d.firmas?.establecimiento?.[0], alto: 31, sizeTitulo: 8.4, sizeEt: 7, altoBarra: 17 })
  y = bloqueEntrega(p, { x1: A, x2: B, xm: 502, y1: y, titulo: 'RECIBIDO POR:  (Funcionario Entidad Territorial de Salud - ETS)', filas, persona: d.firmas?.funcionarios?.[0], alto: 32, sizeTitulo: 8.4, sizeEt: 7, altoBarra: 17 })
  p.caja(A, y, B, y + 68, '')
  p.txt(
    'Se Recuerda que el propietario del vehículo tiene (2) dos años contados a partir de la expedición de los lineamientos técnicos por parte de Invima, de acuerdo a lo establecido en el parágrafo del artículo 7 del Decreto 1282 de 2016, para cumplir con lo establecido en el Decreto 1500 y sus reglamentos técnicos complementarios, una vez finalizados estos (2) dos años o antes deberá solicitar ante la Entidad Territorial de Salud - ETS correspondiente la Autorización Sanitaria para Transporte - AST, en caso de evidenciar incumplimiento será objeto de las sanciones previstas en los artículos 576 y 577 de la Ley 09 de 1979 y capítulo III del Decreto 1500 de 2007 y las respectivas medidas sanitarias de seguridad sobre los productos transportados.',
    p.X(A) + 1.5, p.Y(y) + 1, p.X(B) - p.X(A) - 3, { size: 6.6, align: 'justify' },
  )
  return terminar(doc)
}

// ======================================================================================================
// FORMATO ÚNICO DE INSCRIPCIÓN PARA COMERCIALIZADORES DE LECHE CRUDA (Ministerio de la Protección Social): hoja 1 vertical
// y hoja 2 horizontal (proveedores)
// ======================================================================================================
export function pdfFichaLeche(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  // hoja 1: coordenadas de la imagen del formato (790 px de ancho = 612 pt; x desde 244 px)
  const p = new Plano(doc, 0.7747, -244 * 0.7747, 0)
  p.fs = 1.12
  const pie = (q, x, y, pagina) => {
    q.et('Carrera 13 No. 32- 76 PBX: 3305000    Bogotá D.C., Colombia', x - 200, y, 400, { size: 6.4, centro: true })
    q.et('www.minproteccionsocial.gov.co', x - 200, y + 15, 400, { size: 6.4, centro: true, color: '#0000cc' })
    q.et(`Página ${pagina} de 2`, x + 230, y + 26, 80, { size: 5.6, bold: true })
  }
  doc.image(LOGOS.ministerio, p.X(318), p.Y(26), { width: (596 - 318) * p.k })
  doc.image(LOGOS.prosperidad, p.X(860), p.Y(26), { width: (936 - 860) * p.k })
  p.et(def.titulo.replace('CONSUMO ', 'CONSUMO\n'), 300, 110, 680, { size: 8.4, bold: true, centro: true })
  // fecha e inscripción
  const f = fechaPartes(d.fecha)
  p.caja(310, 158, 478, 198, '', { fill: GRIS_CLARO })
  p.et('FECHA DE INSCRIPCION', 316, 172, 160, { size: 6.4, bold: true })
  ;[['Día', 478, 533, f.dd || 'DD'], ['Mes', 533, 588, f.mm || 'MM'], ['Año', 588, 648, f.anio || 'AAAA']].forEach(([t, a, b, v]) => {
    p.caja(a, 158, b, 178, '', { fill: GRIS_CLARO })
    p.et(t, a, 162, b - a, { size: 6.4, bold: true, centro: true })
    p.caja(a, 178, b, 198, '', { fill: GRIS_CLARO })
    p.et(v, a, 183, b - a, { size: 6, centro: true, color: f.dd ? '#000' : '#9a9a9a', bold: Boolean(f.dd) })
  })
  p.caja(722, 158, 826, 198, '', { fill: GRIS_CLARO })
  p.et('INSCRIPCIÓN No.', 734, 174, 90, { size: 5.8, bold: true })
  p.caja(826, 158, 968, 198, d.inscripcion || acta.numero, { size: 6.4 })
  p.et('DEPARTAMENTO:', 316, 229, 100, { size: 6.4, bold: true })
  p.rayita(400, 525, 238, d.departamento)
  p.et('MUNICIPIO:', 528, 229, 70, { size: 6.4, bold: true })
  p.rayita(584, 722, 238, d.municipio)
  p.caja(310, 250, 970, 316, '', { fill: GRIS_CLARO })
  p.et('Instrucciones Generales para el diligenciamiento del formato', 316, 259, 600, { size: 5.8, bold: true })
  p.et('•       La información contenida en el formato es confidencial.\n•       Diligencie totalmente el formato en letra clara y legible, sin enmendaduras ni tachones.', 340, 271, 600, { size: 5.6 })
  p.et('Marque con una X, la opción a la cual usted pertenece', 363, 296, 600, { size: 5.6, bold: true })
  p.et('1.     TIPO DE COMERCIALIZACION.', 340, 330, 400, { size: 7, bold: true })
  p.et('a.    Comercializador Ambulante', 316, 358, 260, { size: 6.8 })
  p.cas(522, 355, 548, 374, d.tipo === 'Comercializador Ambulante')
  p.et('b. Comercializador en Expendio', 634, 358, 260, { size: 6.8 })
  p.cas(881, 355, 907, 374, d.tipo === 'Comercializador en Expendio')
  p.et('2.     INFORMACIÓN DEL COMERCIALIZADOR', 340, 388, 400, { size: 7, bold: true })
  p.caja(310, 415, 970, 453, '', { fill: GRIS_CLARO })
  p.et('Instrucciones: Contestar cada una de las casillas con los datos actuales del Comercializador.\n Por favor anexe  el listado con la información de los integrantes del Grupo de comercializadores o de la Asociación, según sea el caso: nombres, número de teléfonos y direcciones.', 316, 417, 650, { size: 5.4 })
  const info = [['Nombre o Razón Social', 'nombre'], ['Propietario', 'propietario'], ['Número de identificación (C.C. o NIT)', 'identificacion'], ['Dirección', 'direccion'], ['Teléfonos (fijo y Celular)', 'telefonos'], ['Ciudad o Municipio', 'ciudad'], ['Vereda', 'vereda'], ['Departamento', 'departamentoComercializador']]
  info.forEach(([t, k], i) => {
    const y = 466 + i * 19.25
    p.caja(310, y, 553, y + 19.25, '', { fill: GRIS_CLARO })
    p.et(t, 316, y + 4, 240, { size: 5.6, bold: true })
    p.caja(553, y, 970, y + 19.25, d[k], { size: 6.2 })
  })
  p.et('3.     COMERCIALIZACIÓN Y DISTRIBUCIÓN ACTUAL DE LA LECHE', 340, 633, 500, { size: 7, bold: true })
  p.caja(310, 662, 970, 690, '', { fill: GRIS_CLARO })
  p.et('Instrucciones: Reporte en la tabla, el volumen promedio diario de leche cruda y leche cruda enfriada que comercializa actualmente en litros.', 316, 671, 650, { size: 5.4 })
  p.et('3.1. Volumen de comercialización', 340, 705, 300, { size: 6.8, bold: true })
  const volumen = (x1, xm, x2, y1, yh, titulo, filas) => {
    p.caja(x1, y1, xm, yh, '', { fill: GRIS_CLARO })
    p.et(titulo, x1, y1 + 6, xm - x1, { size: 5.8, bold: true, centro: true })
    p.caja(xm, y1, x2, yh, '', { fill: GRIS_CLARO })
    p.et('LITROS', xm, y1 + 6, x2 - xm, { size: 5.8, bold: true, centro: true })
    filas.forEach(([t, k, a, b]) => {
      p.caja(x1, a, xm, b, '', { fill: GRIS_CLARO })
      p.et(t, x1 + 6, a + 5, xm - x1 - 8, { size: 5.4, bold: true })
      p.caja(xm, a, x2, b, d[k], { centro: true })
    })
  }
  volumen(310, 478, 593, 733, 754, 'LECHE CRUDA', [['Promedio diario de leche cruda\nadquirida.', 'crudaAdquirida', 754, 790], ['Promedio diario de leche cruda\nexpendida.', 'crudaExpendida', 790, 826]])
  volumen(612, 791, 968, 731, 759, 'LECHE CRUDA ENFRIADA', [['Promedio diario de leche cruda\nenfriada  adquirida.', 'enfriadaAdquirida', 759, 793], ['Promedio diario de leche cruda\nenfriada  expendida.', 'enfriadaExpendida', 793, 833]])
  p.et('3.2.  Forma de distribución', 340, 853, 300, { size: 6.8, bold: true })
  p.et('La distribución ambulante de leche cruda se realiza en:', 316, 883, 500, { size: 6.6 })
  p.et('Vehículo automotor', 316, 913, 120, { size: 6.6, bold: true })
  p.et('SI', 432, 913, 20, { size: 6.6, bold: true })
  p.cas(457, 909, 483, 928, d.vehiculo === 'SI')
  p.et('NO', 500, 913, 20, { size: 6.6, bold: true })
  p.cas(528, 909, 554, 928, d.vehiculo === 'NO')
  p.et('CUAL', 566, 913, 40, { size: 6.6, bold: true })
  p.rayita(598, 670, 925, d.vehiculo === 'SI' ? d.vehiculoCual : '')
  p.et('Otro tipo de vehículo, cual?', 688, 913, 160, { size: 6.6, bold: true })
  p.rayita(830, 960, 925, d.otroVehiculo)
  pie(p, 640, 957, 1)

  // hoja 2 (horizontal): proveedores
  doc.addPage({ size: 'LETTER', layout: 'landscape', margins: { top: 20, bottom: 6, left: 20, right: 20 } })
  const q = new Plano(doc, 0.61875, 0, -18 * 0.61875)
  q.fs = 1.08
  doc.image(LOGOS.ministerio, q.X(60), q.Y(76), { width: (340 - 60) * q.k })
  doc.image(LOGOS.prosperidad, q.X(1048), q.Y(72), { width: (1128 - 1048) * q.k })
  q.et('1.    INFORMACION DE PROVEEDORES DE  LECHE CRUDA PARA CONSUMO HUMANO DIRECTO', 88, 179, 900, { size: 8.6, bold: true })
  q.caja(49, 213, 1230, 309, '', { fill: GRIS_CLARO })
  q.et('Instrucciones:', 56, 216, 200, { size: 6.4, bold: true })
  q.et(
    'Diligencie la totalidad de la información requerida en forma clara y legible, teniendo en cuenta que:\nLos proveedores directos son las personas que producen y proveen la leche directamente de su(s) hato(s) al comercializador; y los proveedores intermediarios son aquellas personas que recogen y transportan la leche de uno o varios hatos y la proveen al comercializador.\nIdentifique en la casilla “TIPO DE PROVEEDOR”,  con la letra D:directo o I: intermediario',
    56, 231, 1170, { size: 6.2 },
  )
  q.et('Nota: En caso de requerir más espacios para el diligenciamiento de la tabla N° 1, solicite otra copia de ésta.', 56, 293, 1000, { size: 6.2 })
  const cols = [
    ['tipo', 'TIPO DE\nPROVEEDOR\n\nI: intermediario\nD: directo', 49, 138],
    ['nombre', 'NOMBRE DEL PROVEEDOR', 138, 320],
    ['predio', 'NOMBRE DEL PREDIO', 320, 480],
    ['departamento', 'DEPARTAMENTO', 480, 605],
    ['municipio', 'MUNICIPIO', 605, 685],
    ['vereda', 'VEREDA', 685, 765],
    ['nit', 'NIT\nO\nCEDULA', 765, 845],
    ['litros', 'CANTIDAD DE\nLECHE ACOPIADA O\nPRODUCIDA POR\nDÍA', 845, 970],
    ['ica', 'Constancia de\nregistro sanitario  del\npredio ante el ICA.', 970, 1096],
    ['brucelosis', 'Constancia de\ninscripción a los\nprogramas de\ncertificación de\npredios libres de\nbrucelosis y\ntuberculosis.', 1096, 1230],
  ]
  const proveedores = Array.isArray(d.proveedores) ? d.proveedores.filter((r) => r && Object.values(r).some((x) => String(x ?? '').trim())) : []
  let inicio = 0
  do {
    if (inicio > 0) {
      doc.addPage({ size: 'LETTER', layout: 'landscape', margins: { top: 20, bottom: 6, left: 20, right: 20 } })
      doc.image(LOGOS.ministerio, q.X(60), q.Y(76), { width: (340 - 60) * q.k })
    }
    for (const [k, t, a, b] of cols) {
      q.caja(a, 348, b, 482, '', { fill: GRIS_CLARO })
      if (k === 'litros') {
        q.et(t, a, 358, b - a, { size: 5.8, bold: true, centro: true })
        q.linea(q.X(a), q.Y(428), q.X(b), q.Y(428), 0.6)
        q.et('Litros', a, 448, b - a, { size: 5.8, bold: true, centro: true })
      } else q.et(t, a + 2, k === 'tipo' ? 378 : k === 'brucelosis' ? 362 : 400 - (t.split('\n').length - 1) * 7, b - a - 4, { size: k === 'tipo' ? 5.4 : 5.8, bold: true, centro: true })
    }
    for (let i = 0; i < 9; i++) {
      const r = proveedores[inicio + i] ?? {}
      const y = 482 + i * 45.1
      for (const [k, , a, b] of cols) q.caja(a, y, b, y + 45.1, r[k], { size: 6.4, centro: k === 'tipo' || k === 'litros' })
    }
    q.et('Carrera 13 No. 32- 76 PBX: 3305000     Bogotá D.C., Colombia', 440, 924, 400, { size: 6.4, centro: true })
    q.et('www.minproteccionsocial.gov.co', 440, 941, 400, { size: 6.4, centro: true, color: '#0000cc' })
    q.et('Página 2 de 2', 1150, 955, 100, { size: 5.6, bold: true })
    inicio += 9
  } while (inicio < proveedores.length)
  return terminar(doc)
}

// ======================================================================================================
// FORMULARIO DE INSCRIPCIÓN SANITARIA PARA ESTABLECIMIENTOS DE EXPENDIO Y/O ALMACENAMIENTO DE CARNE (Res. 3753 de 2013, carta)
// ======================================================================================================
export function pdfFichaExpendioCarne(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  // coordenadas de la imagen del formato (762 px de ancho; el cuadro de 73 a 655 px ocupa 512 pt desde x = 50)
  const p = new Plano(doc, 0.88, 50 - 73 * 0.88, 14)
  p.fs = 1.32
  const AZUL = '#1f3a8a'
  p.et('ANEXO TÉCNICO.', 0, 4, 762, { size: 7.6, bold: true, centro: true, color: AZUL })
  p.et('FORMULARIO DE INSCRIPCIÓN SANITARIA PARA ESTABLECIMIENTOS DE EXPENDIO Y/O ALMACENAMIENTO DE CARNE.', -40, 33, 842, { size: 6.4, bold: true, centro: true, color: AZUL })
  p.caja(73, 63, 655, 98, '', { fill: GRIS })
  p.et('FORMULARIO DE INSCRIPCIÓN SANITARIA PARA ESTABLECIMIENTOS DE EXPENDIO\nY/O ALMACENAMIENTO DE CARNE Y PRODUCTOS CÁRNICOS COMESTIBLES', 73, 66, 582, { size: 9, bold: true, centro: true })
  const barra = (y1, y2, t) => {
    p.caja(73, y1, 655, y2, '', { fill: GRIS })
    p.et(t, 77, y1 + 2, 500, { size: 6.4, bold: true })
  }
  // casilla con su letra (se marca con X encima)
  const letra = (x, y, t, et, marcada, w = 10) => {
    p.caja(x, y, x + w, y + 9, '')
    p.et(t, x, y + 1.2, w, { size: 5, centro: true })
    if (marcada) marcaX(doc, p.X(x) - 1, p.Y(y) - 1, w * p.k + 2, 9 * p.k + 2, 1.5)
    p.et(et, x + w + 2, y + 1.6, 160, { size: 4.6 })
  }
  barra(111, 124, 'IDENTIFICACIÓN DEL ESTABLECIMIENTO')
  p.et('(Esta sección debe ser diligenciada por el representante legal del establecimiento ó interesado)', 80, 137, 600, { size: 5.8, bold: true, italic: true })
  p.caja(73, 160, 655, 187, '')
  p.et('Actividad Principal (Marque la(s) opción(es) correspondiente(s))', 80, 162, 500, { size: 6.2, bold: true })
  letra(82, 175, 'EC', 'EXPENDIO DE CARNE', marcado(d.actividadPrincipal, 'EXPENDIO DE CARNE'), 12)
  letra(245, 175, 'A', 'ALMACENAMIENTO', marcado(d.actividadPrincipal, 'ALMACENAMIENTO'))
  p.caja(73, 197, 655, 222, '')
  p.et('Actividad Secundaria del establecimiento (Si se llevan a cabo, marque las opciones que apliquen)', 80, 199, 560, { size: 6.2, bold: true })
  letra(82, 210, 'D', 'DESPOSTE', marcado(d.actividadSecundaria, 'DESPOSTE'))
  letra(245, 210, 'DP', 'DESPRESE (AVES)', marcado(d.actividadSecundaria, 'DESPRESE (AVES)'), 12)
  p.caja(73, 234, 655, 320, '')
  p.et('Dependencia', 80, 236, 200, { size: 6.2, bold: true })
  p.et('Marque la opción correspondiente si el establecimiento funciona independiente ó dentro de alguna de las alternativas a continuación', 80, 247, 570, { size: 5.4 })
  letra(82, 259, 'I', 'INDEPENDIENTE', d.dependencia === 'INDEPENDIENTE')
  letra(219, 259, 'S', 'SUPERMERCADO/MINIMERCADO', d.dependencia === 'SUPERMERCADO/MINIMERCADO')
  letra(356, 259, 'PM', 'PLAZA DE MERCADO', d.dependencia === 'PLAZA DE MERCADO', 12)
  letra(494, 259, 'O', 'OTROS (DILIGENCIAR AL PIE)', d.dependencia === 'OTROS')
  p.et('Otros\nEstablecimientos', 80, 288, 70, { size: 4.8 })
  p.rayita(142, 630, 305, d.dependencia === 'OTROS' ? d.otrosEstablecimientos : '')
  p.caja(73, 331, 655, 478, '')
  p.et('Nombre y Apellido del Propietario', 80, 346, 150, { size: 5.6 })
  p.rayita(226, 650, 356, d.propietario)
  p.et('Razón Social', 80, 374, 80, { size: 5.6 })
  p.rayita(140, 650, 384, d.razonSocial)
  p.et('Teléfono', 80, 401, 60, { size: 5.6 })
  p.rayita(120, 224, 411, d.telefono)
  p.et('Fax', 226, 401, 30, { size: 5.6 })
  p.rayita(240, 358, 411, d.fax)
  p.et('Correo electrónico', 360, 401, 90, { size: 5.6 })
  p.rayita(440, 650, 411, d.correo)
  p.et('Dirección', 80, 429, 60, { size: 5.6 })
  p.rayita(120, 310, 439, d.direccion)
  p.et('Municipio', 312, 429, 60, { size: 5.6 })
  p.rayita(354, 471, 439, d.municipio)
  p.et('Departamento', 473, 429, 70, { size: 5.6 })
  p.rayita(528, 650, 439, d.departamento)
  p.et('Representante legal', 80, 456, 100, { size: 5.6 })
  p.rayita(165, 445, 466, d.representante)
  p.et('CC/NIT', 447, 456, 40, { size: 5.6 })
  p.rayita(480, 650, 466, d.representanteDoc)
  p.caja(73, 485, 655, 545, '')
  p.et('Inspecciones preliminares', 80, 487, 200, { size: 6.2, bold: true })
  p.et('¿El establecimiento ha sido inspeccionado por la Entidad Territorial de\nSalud y dispone de copia de la última acta de inspección?', 80, 497, 290, { size: 5.6 })
  letra(366, 499, 'S', 'SI', d.inspeccionado === 'SI', 9)
  letra(366, 510, 'N', 'NO', d.inspeccionado === 'NO', 9)
  p.et('Fecha última\ninspección', 401, 500, 70, { size: 5.6 })
  const cajasFecha = (x1, y1, valor, a = 18) => {
    const fp = fechaPartes(valor)
    const partes = [fp.dd?.[0], fp.dd?.[1], fp.mm?.[0], fp.mm?.[1], ...(fp.anio ? fp.anio.split('') : ['', '', '', ''])]
    for (let i = 0; i < 8; i++) {
      p.caja(x1 + i * a, y1, x1 + (i + 1) * a, y1 + 12, partes[i] ?? '', { size: 5, centro: true })
    }
    ;[['Día', 0], ['Mes', 2], ['Año', 4]].forEach(([t, i]) => p.et(t, x1 + i * a, y1 + 12.5, i === 4 ? a * 4 : a * 2, { size: 3.4, centro: true }))
  }
  if (d.inspeccionado === 'SI') cajasFecha(486, 500, d.ultimaFecha)
  else cajasFecha(486, 500, '')
  p.caja(73, 524, 630, 543, '')
  p.et('Concepto Anterior', 80, 530, 80, { size: 5.8, bold: true })
  letra(163, 527, 'FV', 'FAVORABLE', d.inspeccionado === 'SI' && d.conceptoAnterior === 'FAVORABLE', 14)
  letra(228, 524, 'PD', 'PENDIENTE', d.inspeccionado === 'SI' && d.conceptoAnterior === 'PENDIENTE', 10)
  letra(287, 527, 'D', 'DESFAVORABLE', d.inspeccionado === 'SI' && d.conceptoAnterior === 'DESFAVORABLE')
  barra(563, 578, 'INSCRIPCIÓN SANITARIA')
  p.et('(Esta sección debe ser diligenciada por la Entidad Territorial de Salud)', 80, 590, 600, { size: 5.8, bold: true, italic: true })
  p.caja(73, 613, 655, 866, '')
  p.et('Entidad Territorial de Salud', 80, 637, 120, { size: 5.6 })
  p.rayita(197, 465, 647, d.ets)
  p.et('Inscripción No.', 468, 637, 70, { size: 5.6 })
  p.rayita(533, 630, 647, d.inscripcion || acta.numero)
  p.et('Funcionario que realiza la inscripción', 80, 664, 150, { size: 5.6 })
  p.rayita(225, 493, 674, d.funcionarioInscripcion)
  p.et('Fecha', 495, 664, 30, { size: 5.6 })
  cajasFecha(523, 656, d.fecha, 13)
  p.et('Observaciones', 80, 692, 70, { size: 5.6 })
  const obs = limpio(d.observaciones ?? '')
  doc.font('Helvetica-Bold').fontSize(6.8 * p.fs)
  const lineas = []
  let actual = ''
  for (const palabra of obs.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra
    if (doc.widthOfString(prueba) > (lineas.length ? (630 - 80) * p.k - 8 : (630 - 145) * p.k - 8) && actual) {
      lineas.push(actual)
      actual = palabra
    } else actual = prueba
  }
  if (actual) lineas.push(actual)
  p.rayita(145, 630, 702, lineas[0])
  ;[730, 757, 784, 811].forEach((y, i) => p.rayita(80, 630, y, lineas[i + 1]))
  const ent = d.firmas?.establecimiento?.[0] ?? {}
  p.et('Entregado por', 80, 839, 70, { size: 5.6 })
  p.rayita(145, 335, 849, ent.nombre)
  p.et('C.C.', 337, 839, 20, { size: 5.6 })
  p.rayita(353, 442, 849, ent.documento)
  p.et('Firma', 444, 839, 30, { size: 5.6 })
  p.rayita(468, 650, 849, '')
  p.firmaEn(ent.firma, 470, 826, 648, 848, 10)
  return terminar(doc)
}
