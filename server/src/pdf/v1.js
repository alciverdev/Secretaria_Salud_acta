import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import { imagenSana } from '../imagenes.js'
import { formulario } from '../../../shared/formularios/v1/index.js'
import { CONCEPTOS_ULTIMA, IDENTIFICACION, LEYENDA, MOTIVOS, NIVELES, NOTA_CRITICO, REQUERIMIENTO_FIJO, calificar } from '../../../shared/formularios/v1/inspeccion-comun.js'

// VERSIÓN APROBADA (novedad «Actas digitales»): se usa mientras no se apruebe «Todos los formatos de actas».
// PDF de cada acta, igual al formato oficial de documents/: mismo orden, mismas casillas, tablas, encabezados y logos.
//   · Diligencia IVC: tamaño carta, encabezado INVIMA + título + Gobernación del Cesar, párrafo con espacios llenos y renglones.
//   · Inspección con enfoque de riesgo: tamaño oficio (8,5 × 13 in), recuadros grises, bloques A / AR / I / HALLAZGOS con casillas C y NA.

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets')
const LOGO_INVIMA = fs.readFileSync(path.join(ASSETS, 'invima.jpg'))
const LOGO_GOBERNACION = fs.readFileSync(path.join(ASSETS, 'gobernacion-cesar.png'))
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
// tonos del formato oficial: barras y subtítulos en gris oscuro, cabeceras de bloque en gris claro, filas sin «AR» en gris medio
const GRIS = '#a6a6a6'
const GRIS_CLARO = '#d9d9d9'
const GRIS_MEDIO = '#bfbfbf'
const MARCA = '#1f3a8a' // las X se ven como marcadas a mano, en azul oscuro

/** Las fuentes estándar del PDF solo tienen el alfabeto latino: lo demás (emojis, otros alfabetos) se cambia por «?». */
const limpio = (v) =>
  String(v ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\n\r\t\x20-\x7E -ÿ–—…€•]/g, '?')
const fechaPartes = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (!m) return { dia: '', mes: '', anio: '', corta: '' }
  return { dia: String(Number(m[3])), mes: MESES[Number(m[2]) - 1], anio: m[1], corta: `${m[3]}/${m[2]}/${m[1]}` }
}
const imagenDe = (dataUrl) => {
  const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
  if (!m) return null
  const buf = Buffer.from(m[2], 'base64')
  return imagenSana(buf) ? buf : null
}

/**
 * Párrafo del formato con sus espacios llenos: los valores van en negrita y subrayados (con un margen a cada lado, como la raya
 * del formato) y cada renglón, menos el último, se justifica repartiendo el sobrante entre las palabras. Se arma a mano porque
 * el texto justificado por partes de pdfkit dejaba huecos grandes y rayas sueltas al final de algunos renglones.
 * segmentos: [texto] o [valor, true]. Devuelve la «y» de debajo del párrafo.
 */
function parrafoLleno(doc, segmentos, x, y, ancho, { size = 9.5, paso = 17.5, justificar = true } = {}) {
  const medir = (t, bold) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).widthOfString(t)
  const sp = medir(' ', false)
  // cajas: piezas que van juntas sin espacio (p. ej. «Valledupar» y la coma que le sigue); entre cajas va un espacio que se estira
  const cajas = []
  const poner = (pieza, pegada) => (pegada && cajas.length ? cajas[cajas.length - 1].push(pieza) : cajas.push([pieza]))
  let pegarSiguiente = false
  segmentos.forEach(([t, esValor], s) => {
    const texto = limpio(t)
    if (esValor) {
      const palabras = texto.trim().split(/\s+/).filter(Boolean)
      if (!palabras.length) poner({ texto: '', bold: true, valor: s, ancho: 60, izq: 0, der: 0 }, pegarSiguiente)
      palabras.forEach((p, i) => poner({ texto: p, bold: true, valor: s, ancho: medir(p, true), izq: i === 0 ? sp : 0, der: i === palabras.length - 1 ? sp : 0 }, i === 0 && pegarSiguiente))
      pegarSiguiente = false
    } else {
      texto.split(' ').forEach((p, i) => p && poner({ texto: p, bold: false, valor: null, ancho: medir(p, false), izq: 0, der: 0 }, i === 0))
      pegarSiguiente = texto !== '' && !texto.endsWith(' ')
    }
  })
  const anchoCaja = (c) => c.reduce((a, p) => a + p.izq + p.ancho + p.der, 0)
  const lineas = []
  let actual = []
  let natural = 0
  for (const caja of cajas) {
    const w = anchoCaja(caja)
    if (actual.length && natural + sp + w > ancho) {
      lineas.push({ cajas: actual, natural })
      actual = [caja]
      natural = w
    } else {
      natural += (actual.length ? sp : 0) + w
      actual.push(caja)
    }
  }
  if (actual.length) lineas.push({ cajas: actual, natural, ultima: true })
  doc.fontSize(size)
  const bajoTexto = doc.currentLineHeight() - 0.5
  const subrayar = (a, b, yy) => doc.moveTo(a, yy + bajoTexto).lineTo(b, yy + bajoTexto).lineWidth(0.5).strokeColor('#000').stroke()
  for (const ln of lineas) {
    const huecos = ln.cajas.length - 1
    const hueco = sp + (justificar && !ln.ultima && huecos ? (ancho - ln.natural) / huecos : 0)
    let cx = x
    let previa = null
    ln.cajas.forEach((caja, ci) => {
      if (ci > 0) {
        // el espacio entre dos palabras del mismo valor también va subrayado
        if (previa?.valor != null && previa.valor === caja[0].valor) subrayar(cx, cx + hueco, y)
        cx += hueco
      }
      for (const p of caja) {
        const w = p.izq + p.ancho + p.der
        if (p.texto) doc.font(p.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor('#000').text(p.texto, cx + p.izq, y, { lineBreak: false })
        if (p.valor != null) subrayar(cx, cx + w, y)
        cx += w
        previa = p
      }
    })
    y += paso
  }
  return y
}

function nuevoDoc(size) {
  return new PDFDocument({ size, margins: { top: 20, bottom: 6, left: 20, right: 20 }, bufferPages: true, info: { Producer: 'Secretaría de Salud', Creator: 'Actas Salud' } })
}
const terminar = (doc) =>
  new Promise((ok, mal) => {
    const partes = []
    doc.on('data', (p) => partes.push(p))
    doc.on('end', () => ok(Buffer.concat(partes)))
    doc.on('error', mal)
    doc.end()
  })

// ======================================================================================================
// ACTA DE VISITA – DILIGENCIA DE INSPECCIÓN, VIGILANCIA Y CONTROL (carta)
// ======================================================================================================
function pdfDiligencia(acta, def) {
  const d = acta.datos ?? {}
  const doc = nuevoDoc('LETTER')
  const L = 75
  const R = 540
  const W = R - L
  const PASO = 22 // distancia entre renglones, como en el formato
  const FIN = 752 // el último renglón de cada página

  const encabezado = () => {
    doc.image(LOGO_INVIMA, 50, 40, { fit: [120, 58], align: 'left', valign: 'center' })
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(def.titulo, 186, 38, { width: 222, align: 'center', lineGap: 0.5 })
    // separador punteado vertical y logo de la Gobernación
    doc.save().moveTo(428, 40).lineTo(428, 100).dash(1, { space: 2 }).lineWidth(0.6).strokeColor('#555').stroke().restore()
    doc.image(LOGO_GOBERNACION, 434, 50, { fit: [128, 44], align: 'center', valign: 'center' })
    doc.moveTo(47, 106).lineTo(565, 106).lineWidth(1.2).strokeColor('#000').stroke()
  }
  let y = 0
  const pagina = () => {
    doc.addPage()
    encabezado()
    y = 128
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
    doc.font('Helvetica').fontSize(9).fillColor('#000').text(titulo, L + 10, y, { width: W - 30 })
    if (extra) extra(y)
    let linea = y + 27
    const cuerpo = limpio(texto).trim()
    doc.font('Helvetica').fontSize(9.5)
    // partir el texto en renglones del ancho del formato
    const lineas = []
    for (const parrafo of cuerpo ? cuerpo.split(/\r?\n/) : []) {
      let actual = ''
      for (const palabra of parrafo.split(/\s+/)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra
        if (doc.widthOfString(prueba) > W - 38 && actual) {
          lineas.push(actual)
          actual = palabra
        } else actual = prueba
      }
      lineas.push(actual)
    }
    const total = Math.max(minimo, lineas.length + 1)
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
  if (y + 370 > 785) pagina()
  const ff = fechaPartes(acta.finalizadoEn ?? d.fecha)
  const constancia = [['Para constancia se firma por quienes intervinieron en la presente diligencia el día '], [ff.dia, 1], [' del mes de '], [ff.mes, 1], [' de '], [ff.anio, 1], [', de acuerdo a la normatividad sanitaria vigente.']]
  y = parrafoLleno(doc, constancia, L + 10, y, W - 23, { size: 9.5, paso: 23.5 }) + 14
  const bloqueFirmas = (titulo, personas) => {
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
  return terminar(doc)
}

function casilla(doc, x, y, lado, marcada) {
  doc.rect(x, y, lado, lado).lineWidth(0.8).strokeColor('#000').stroke()
  if (marcada) marcaX(doc, x, y, lado, lado)
}
function marcaX(doc, x, y, w, h, m = 3) {
  doc.save().lineWidth(1.4).strokeColor(MARCA)
  doc.moveTo(x + m, y + m).lineTo(x + w - m, y + h - m).stroke()
  doc.moveTo(x + w - m, y + m).lineTo(x + m, y + h - m).stroke()
  doc.restore()
}

// ======================================================================================================
// ACTA DE INSPECCIÓN SANITARIA CON ENFOQUE DE RIESGO (oficio)
// ======================================================================================================
function pdfInspeccion(acta, def) {
  const d = acta.datos ?? {}
  const r = d.respuestas ?? {}
  const cal = calificar(def, r)
  const doc = nuevoDoc([612, 936])
  const L = 28
  const R = 584
  const W = R - L
  const FIN = 905
  let y = 26

  const celda = (x, yy, w, h, { fill, sinBorde } = {}) => {
    if (fill) doc.save().rect(x, yy, w, h).fill(fill).restore()
    if (!sinBorde) doc.rect(x, yy, w, h).lineWidth(0.6).strokeColor('#000').stroke()
  }
  const txt = (t, x, yy, w, { size = 8, bold, italic, align = 'left', color = '#000', h, valign } = {}) => {
    doc.font(bold ? (italic ? 'Helvetica-BoldOblique' : 'Helvetica-Bold') : italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(size).fillColor(color)
    let ty = yy
    if (h && valign === 'center') ty = yy + Math.max(0, (h - doc.heightOfString(limpio(t), { width: w })) / 2)
    doc.text(limpio(t), x, ty, { width: w, align, height: h, ellipsis: Boolean(h) })
  }
  const barra = (t, alto = 15) => {
    necesita(alto)
    celda(L, y, W, alto, { fill: GRIS })
    txt(t, L, y + (alto - 10) / 2, W, { size: 9.5, bold: true, align: 'center' })
    y += alto
  }
  const necesita = (h) => {
    if (y + h > FIN) {
      doc.addPage()
      y = 26
      return true
    }
    return false
  }
  // etiqueta + recuadro de valor
  const campo = (et, valor, x, wEt, wVal, alto = 15, { size = 7.5 } = {}) => {
    wVal = Math.min(wVal, R - 12 - (x + wEt))
    txt(et, x, y + (alto - 8) / 2, wEt, { size })
    celda(x + wEt, y + 1.5, wVal, alto - 3)
    txt(valor, x + wEt + 3, y + (alto - 8) / 2, wVal - 6, { size: 8, bold: true, h: alto - 3 })
  }

  // ---- encabezado: logo de la entidad territorial y título en gris ----
  celda(L, y, W, 74)
  celda(L, y, 154, 74)
  doc.image(LOGO_GOBERNACION, L + 8, y + 14, { fit: [138, 46], align: 'center', valign: 'center' })
  celda(L + 154, y, 400 - 154 + 52, 74, { fill: GRIS })
  txt(def.titulo, L + 162, y + 22, 282, { size: 11, bold: true, align: 'center' })
  doc.image(LOGO_INVIMA, L + 456, y + 12, { fit: [96, 50], align: 'center', valign: 'center' })
  y += 80

  // ---- ciudad, fecha, acta n° ----
  const f = fechaPartes(d.fecha)
  campo('CIUDAD', d.ciudad, L + 14, 44, 150)
  campo('FECHA', f.corta || 'día / mes /año', L + 250, 34, 110)
  campo('ACTA N°', acta.numero ?? '', L + 425, 38, 93)
  y += 17
  campo('ENTIDAD TERRITORIAL DE SALUD', d.entidad ?? 'Secretaría de Salud Departamental del Cesar', L + 14, 166, W - 194)
  y += 18

  // tipo de establecimiento (solo en los formatos que lo traen)
  if (def.tipos?.length) {
    txt('TIPO DE ESTABLECIMIENTO:', L + 14, y + 3, 120, { size: 7.5, bold: true })
    let x = L + 140
    for (const t of [...def.tipos, 'Otro']) {
      txt(t, x, y + 3.5, 62, { size: 7.2 })
      casilla(doc, x + doc.widthOfString(limpio(t)) + 4, y + 2, 9, d.tipo === t)
      x += Math.max(56, doc.widthOfString(limpio(t)) + 20)
      if (x > R - 60) {
        x = L + 140
        y += 13
      }
    }
    if (d.tipo === 'Otro') txt(`Cuál: ${d.tipoCual ?? ''}`, x, y + 3.5, R - x, { size: 7.5, bold: true })
    y += 16
  }

  // ---- identificación del establecimiento ----
  barra('IDENTIFICACIÓN DEL ESTABLECIMIENTO')
  txt('* CAMPO OBLIGATORIO', L + 2, y + 1, 120, { size: 5 })
  y += 7
  const v = (id) => d[id] ?? ''
  const fila = (fn, alto = 17) => {
    necesita(alto)
    fn()
    y += alto
  }
  fila(() => campo('RAZÓN SOCIAL', v('razonSocial'), L + 14, 120, W - 148))
  fila(() => {
    campo('*CÉDULA / NIT', v('nit'), L + 14, 120, 200)
    campo('*NÚMERO DE INSCRIPCIÓN', v('inscripcion'), L + 340, 104, W - 352)
  })
  fila(() => campo('*NOMBRE COMERCIAL', v('nombreComercial'), L + 14, 150, W - 178))
  fila(() => {
    campo('*DIRECCIÓN', v('direccion'), L + 14, 104, 216, 24)
    campo('MATRÍCULA MERCANTIL', v('matricula'), L + 340, 104, W - 352, 24)
  }, 26)
  fila(() => {
    campo('*DEPARTAMENTO', v('departamento'), L + 14, 104, 200)
    campo('*MUNICIPIO', v('municipio'), L + 340, 60, W - 352)
  })
  fila(() => {
    let x = L + 28
    for (const z of ['Barrio', 'Vereda', 'Comuna', 'Localidad', 'Sector', 'Corregimiento', 'Caserío', 'UPZ']) {
      txt(z, x, y + 4, 60, { size: 6.5 })
      casilla(doc, x + doc.widthOfString(z) + 3, y + 2, 11, d.zona === z)
      x += 66
    }
  })
  fila(() => {
    txt('Otro', L + 44, y + 4, 30, { size: 6.5 })
    casilla(doc, L + 62, y + 2, 11, d.zona === 'Otro')
    campo('Cuál:', d.zona === 'Otro' ? v('zonaCual') : '', L + 82, 22, W - 96)
  })
  fila(() => {
    campo('TELÉFONOS', v('telefonos'), L + 14, 90, 226)
    campo('FAX', v('fax'), L + 340, 34, W - 352)
  })
  fila(() => campo('CORREO ELECTRÓNICO', v('correo'), L + 14, 140, W - 168))
  fila(() => campo('NOMBRE DEL PROPIETARIO', v('propietario'), L + 14, 170, W - 198))
  const filaDoc = (et, tipo, numero, obligatorio) =>
    fila(() => {
      txt(et, L + 14, y + 4.5, 150, { size: 7.5 })
      let x = L + 170
      for (const t of ['C.C.', 'C.E.', 'NIT']) {
        txt(t, x, y + 4.5, 26, { size: 6.5 })
        casilla(doc, x + 22, y + 2, 11, tipo === t)
        x += 44
      }
      campo(obligatorio ? '*Número de documento' : 'Número de documento', numero, x + 6, 84, R - x - 18, 17, { size: 6 })
    })
  filaDoc('DOCUMENTO DE IDENTIFICACION', v('propietarioDocTipo'), v('propietarioDoc'))
  fila(() => campo('*NOMBRE DEL REPRESENTANTE LEGAL', v('representante'), L + 14, 186, W - 214))
  filaDoc('*DOCUMENTO DE IDENTIFICACION', v('representanteDocTipo'), v('representanteDoc'), true)
  fila(() => campo('*DIRECCIÓN DE NOTIFICACIÓN', v('direccionNotificacion'), L + 14, 150, W - 178))
  fila(() => {
    campo('*DEPARTAMENTO', v('departamentoNotificacion'), L + 14, 104, 200)
    campo('*MUNICIPIO', v('municipioNotificacion'), L + 340, 60, W - 352)
  })
  fila(() => {
    campo('*HORARIO Y DÍA DE FUNCIONAMIENTO', v('horario'), L + 14, 160, 156)
    campo('*NÚMERO DE TRABAJADORES', v('trabajadores'), L + 340, 118, W - 352)
  })
  y += 3

  // ---- concepto de la última visita ----
  necesita(80)
  barra('CONCEPTO SANITARIO DE ULTIMA VISITA SANITARIA', 13)
  const fu = fechaPartes(d.ultimaFecha)
  celda(L, y, 80, 60)
  txt('FECHA DE LA ÚLTIMA INSPECCIÓN', L + 3, y + 18, 74, { size: 7.5, bold: true })
  celda(L + 80, y, 160, 60)
  txt(fu.corta || 'día / mes /año', L + 80, y + 24, 160, { size: fu.corta ? 11 : 12, align: 'center', color: fu.corta ? '#000' : '#aaa', bold: Boolean(fu.corta) })
  CONCEPTOS_ULTIMA.forEach((c, i) => {
    celda(L + 240, y + i * 20, 110, 20)
    txt(c, L + 243, y + i * 20 + 6, 106, { size: 6.8 })
    celda(L + 350, y + i * 20, 22, 20)
    if (d.ultimoConcepto === c) marcaX(doc, L + 350, y + i * 20, 22, 20, 4)
  })
  celda(L + 372, y, 130, 60)
  txt('% DE CUMPLIMIENTO DE LA ÚLTIMA INSPECCIÓN', L + 380, y + 20, 116, { size: 7.5, align: 'center' })
  celda(L + 502, y, W - 502, 60)
  txt(`${d.ultimoPorcentaje ?? ''} %`, L + 502, y + 24, W - 506, { size: 10, align: 'right', bold: Boolean(d.ultimoPorcentaje) })
  y += 62

  // ---- motivo de la visita ----
  necesita(64)
  barra('*MOTIVO DE LA VISITA', 13)
  const anchoMotivo = W / 3
  MOTIVOS.slice(0, 6).forEach((m, i) => {
    const col = i % 3
    const filaM = Math.floor(i / 3)
    const x = L + col * anchoMotivo
    const yy = y + filaM * 22
    celda(x, yy, anchoMotivo, 22)
    txt(m, x + 3, yy + 5, anchoMotivo - 30, { size: 6.5, align: 'right' })
    celda(x + anchoMotivo - 22, yy, 22, 22)
    if (d.motivo === m) marcaX(doc, x + anchoMotivo - 22, yy, 22, 22, 5)
  })
  y += 44
  celda(L, y, 28, 16)
  txt('OTRO', L + 3, y + 5, 26, { size: 6.5 })
  celda(L + 28, y, 18, 16)
  if (d.motivo === 'OTRO') marcaX(doc, L + 28, y, 18, 16, 3)
  celda(L + 46, y, W - 46, 16)
  txt(`Especifique: ${d.motivo === 'OTRO' ? (d.motivoOtro ?? '') : ''}`, L + 50, y + 5, W - 54, { size: 6.5 })
  y += 18

  // ---- evaluación (leyenda) ----
  necesita(110)
  barra('EVALUACIÓN', 12)
  for (const [k, t] of LEYENDA) {
    const alto = doc.font('Helvetica').fontSize(7).heightOfString(t, { width: W - 210 }) + 6
    celda(L, y, 205, alto)
    txt(k, L + 3, y + (alto - 8) / 2, 199, { size: 7.5, align: 'right' })
    celda(L + 205, y, W - 205, alto)
    txt(t, L + 208, y + 3, W - 212, { size: 7 })
    y += alto
  }

  // ---- I. condiciones sanitarias ----
  barra('I. CONDICIONES SANITARIAS DE INSTALACIONES Y PROCESO', 16)
  const C = { cod: L, txt: L + 16, a: L + 160, ar: L + 186, i: L + 212, hall: L + 238 }
  const wTxt = C.a - C.txt
  const wCol = 26
  const wHall = R - C.hall
  const cabeceraBloque = (b) => {
    necesita(22)
    celda(C.cod, y, 16, 20, { fill: GRIS_CLARO })
    txt(b.codigo, C.cod, y + 6, 16, { size: 7.5, bold: true, align: 'center' })
    celda(C.txt, y, wTxt, 20, { fill: GRIS_CLARO })
    txt(b.titulo, C.txt + 3, y + 3, wTxt - 6, { size: 7.5, bold: true, h: 18, valign: 'center' })
    for (const [k, x] of [['A', C.a], ['AR', C.ar], ['I', C.i]]) {
      celda(x, y, wCol, 20, { fill: GRIS_CLARO })
      txt(k, x, y + 5.5, wCol, { size: 10, bold: true, align: 'center' })
    }
    celda(C.hall, y, wHall, 20, { fill: GRIS_CLARO })
    txt('HALLAZGOS', C.hall, y + 5, wHall, { size: 11, bold: true, align: 'center' })
    y += 20
  }
  def.bloques.forEach((b, bi) => {
    cabeceraBloque(b)
    for (const it of b.items) {
      const resp = r[it.codigo] ?? {}
      doc.font('Helvetica-Bold').fontSize(7.5)
      const hTitulo = doc.heightOfString(`${it.texto}.`, { width: wTxt - 6 })
      doc.font('Helvetica-Oblique').fontSize(6.3)
      const hNorma = doc.heightOfString(`(${limpio(it.norma)})`, { width: wTxt - 6 })
      doc.font('Helvetica').fontSize(7.5)
      const hHall = doc.heightOfString(limpio(resp.hallazgos ?? ''), { width: wHall - 8 })
      const alto = Math.max(58, hTitulo + hNorma + 16, hHall + 22)
      if (necesita(alto)) cabeceraBloque(b)
      const sombra = it.puntos.AR == null ? GRIS_MEDIO : undefined
      celda(C.cod, y, 16, alto, { fill: sombra })
      txt(it.codigo, C.cod, y + alto / 2 - 4, 16, { size: 7, align: 'center' })
      celda(C.txt, y, wTxt, alto, { fill: sombra })
      txt(`${it.texto}.`, C.txt + 3, y + 5, wTxt - 6, { size: 7.5, bold: true })
      txt(`(${it.norma})`, C.txt + 3, y + 9 + hTitulo, wTxt - 6, { size: 6.3, italic: true })
      // A / AR / I con su puntaje (AR en negro cuando el formato no lo permite); la calificación elegida, marcada con X
      const cols = [['A', C.a, it.puntos.A], ['AR', C.ar, it.puntos.AR], ['I', C.i, it.puntos.I]]
      for (const [k, x, pts] of cols) {
        if (pts == null) {
          celda(x, y, wCol, alto, { fill: '#000' })
          continue
        }
        celda(x, y, wCol, alto, { fill: sombra })
        txt(String(pts).replace('.', ','), x, y + alto / 2 - 5, wCol, { size: 10, bold: true, align: 'center', color: k === 'A' ? '#000' : '#9a9a9a' })
        const elegida = resp.cal === k || (k === 'A' && resp.cal === 'NA')
        if (elegida) marcaX(doc, x, y + alto / 2 - 12, wCol, 24, 3)
      }
      celda(C.hall, y, wHall, alto, { fill: sombra })
      if (resp.hallazgos) txt(resp.hallazgos, C.hall + 4, y + 4, wHall - 30, { size: 7.5 })
      // casillas NA y C abajo a la derecha, como en el formato
      celda(R - 13, y + alto - 13, 13, 13)
      txt('C', R - 13, y + alto - 10, 13, { size: 6.5, align: 'center' })
      if (resp.critico) marcaX(doc, R - 13, y + alto - 13, 13, 13, 2)
      if (resp.cal === 'NA') {
        celda(R - 32, y + alto - 13, 19, 13)
        txt('NA', R - 32, y + alto - 10, 19, { size: 6.5, align: 'center' })
        marcaX(doc, R - 32, y + alto - 13, 19, 13, 2)
      }
      y += alto
    }
    // calificación del bloque
    necesita(16)
    const cb = cal.bloques[bi]
    celda(C.cod, y, 16 + wTxt, 16)
    txt('CALIFICACIÓN DEL BLOQUE', C.cod, y + 4.5, 16 + wTxt, { size: 7.5, align: 'center' })
    celda(C.a, y, wCol * 3, 16)
    txt(String(cb.obtenido).replace('.', ','), C.a, y + 3.5, wCol * 3, { size: 9, bold: true, align: 'center' })
    celda(C.hall, y, wHall, 16)
    txt(`La calificación del bloque corresponde al ${b.peso}% del total del acta`, C.hall, y + 5, wHall, { size: 6, align: 'center' })
    y += 18
  })

  // ---- II. concepto sanitario ----
  necesita(80)
  barra('II. CONCEPTO SANITARIO', 15)
  const conceptos = def.conceptos ?? ['FAVORABLE', 'FAVORABLE CON REQUERIMIENTOS', 'DESFAVORABLE']
  celda(L, y, 100, 14)
  txt('% DE CUMPLIMIENTO', L, y + 4, 100, { size: 6.8, bold: true, align: 'center' })
  celda(L + 100, y, 160, 14)
  txt('CONCEPTO. Seleccione con una equis (X) el concepto sanitario a emitir', L + 102, y + 2, 156, { size: 5.5, bold: true, align: 'center' })
  celda(L + 260, y, 120, 14)
  txt('NIVEL DE CUMPLIMIENTO', L + 260, y + 4, 120, { size: 6.8, bold: true, align: 'center' })
  celda(L + 380, y, W - 380, 14 + 60)
  txt(NOTA_CRITICO, L + 383, y + 3, W - 386, { size: 6.4, align: 'justify' })
  y += 14
  celda(L, y, 100, 60)
  txt(`${String(cal.porcentaje).replace('.', ',')} %`, L, y + 22, 100, { size: 13, bold: true, align: 'center' })
  conceptos.forEach((c, i) => {
    celda(L + 100, y + i * 20, 18, 20)
    if (cal.concepto === c) marcaX(doc, L + 100, y + i * 20, 18, 20, 4)
    celda(L + 118, y + i * 20, 142, 20)
    txt(c, L + 118, y + i * 20 + 6, 142, { size: 6.8, align: 'center' })
    celda(L + 260, y + i * 20, 120, 20)
    txt(NIVELES[i], L + 260, y + i * 20 + 6, 120, { size: 6.8, align: 'center' })
  })
  y += 62

  // ---- III. muestras ----
  necesita(46)
  barra('III. RELACIÓN DE LAS MUESTRAS TOMADAS EN EL ESTABLECIMIENTO', 15)
  celda(L, y, 240, 13)
  txt('NÚMERO TOTAL DE MUESTRAS TOMADAS', L, y + 3.5, 240, { size: 6.3, bold: true, align: 'center' })
  celda(L + 240, y, W - 240, 13)
  txt(d.muestrasTotal ?? '', L + 244, y + 3, W - 248, { size: 7.5, bold: true })
  y += 13
  celda(L, y, 240, 13)
  txt('NÚMERO DEL ACTA DE TOMA DE MUESTRAS', L, y + 3.5, 240, { size: 6.3, bold: true, align: 'center' })
  celda(L + 240, y, W - 240, 13)
  txt(d.muestrasActa ?? '', L + 244, y + 3, W - 248, { size: 7.5, bold: true })
  y += 16

  // ---- IV. requerimientos ----
  doc.addPage()
  y = 26
  barra('IV. REQUERIMIENTOS SANITARIOS', 15)
  const req = [REQUERIMIENTO_FIJO, limpio(d.requerimientos ?? '').trim()].filter(Boolean).join('\n')
  const hReq = doc.font('Helvetica').fontSize(8).heightOfString(req, { width: W - 8 }) + 8
  celda(L, y, W, hReq)
  txt(req, L + 4, y + 4, W - 8, { size: 8 })
  y += hReq

  // ---- V. medida sanitaria ----
  barra('V. APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD', 15)
  celda(L, y, 30, 16)
  txt('Si', L + 2, y + 5, 16, { size: 8, align: 'center' })
  if (d.medida === 'SI') marcaX(doc, L + 18, y + 2, 12, 12, 2)
  celda(L + 30, y, 30, 16)
  txt('No', L + 32, y + 5, 16, { size: 8, align: 'center' })
  if (d.medida === 'NO') marcaX(doc, L + 48, y + 2, 12, 12, 2)
  celda(L + 60, y, W - 60, 16)
  txt(`Cuál: ${d.medida === 'SI' ? (d.medidaCual ?? '') : ''}`, L + 63, y + 5, W - 66, { size: 8 })
  y += 16

  // ---- VI. observaciones ----
  barra('VI. OBSERVACIONES', 15)
  const obs = (titulo, texto) => {
    celda(L, y, W, 14, { fill: GRIS })
    txt(titulo, L + 3, y + 3.5, W - 6, { size: 8, bold: true })
    y += 14
    const t = limpio(texto ?? '').trim()
    // tres renglones de 27 pt como en el formato (o más si el texto es largo)
    const ALTO = 27
    const h = doc.font('Helvetica').fontSize(8).heightOfString(t, { width: W - 10 }) + 10
    const n = Math.max(3, Math.ceil(h / ALTO))
    for (let i = 0; i < n; i++) celda(L, y + i * ALTO, W, ALTO)
    if (t) txt(t, L + 5, y + 5, W - 10, { size: 8 })
    y += n * ALTO
  }
  obs('Por parte de la autoridad sanitaria:', d.observacionesAutoridad)
  obs('Por parte del establecimiento:', d.observacionesEstablecimiento)

  // ---- VII. notificación ----
  necesita(330)
  barra('VII. NOTIFICACION DEL ACTA', 15)
  const fn = fechaPartes(acta.finalizadoEn ?? d.fecha)
  // como en el formato: la constancia con sus espacios llenos (subrayados), una línea en blanco, la copia, otra línea en blanco y la NOTA
  const constanciaInsp = [
    ['Para constancia previa lectura y ratificación del contenido de la presente acta firman los funcionarios y personas que intervinieron en la visita, hoy '],
    [fn.dia, 1], [' del mes de '], [fn.mes, 1], [' del año '], [fn.anio, 1], [' en la Ciudad de '], [d.ciudad, 1], ['.'],
  ]
  const inicioP = y
  let yP = parrafoLleno(doc, constanciaInsp, L + 4, y + 5, W - 8, { size: 7, paso: 9.6, justificar: false }) + 10.4
  txt('De la presente acta se deja copia en poder del interesado, representante legal, responsable del establecimiento o quien atendió la visita.', L + 4, yP, W - 8, { size: 7 })
  yP += 20
  doc.font('Helvetica-Bold').fontSize(7).fillColor('#000').text('NOTA: ', L + 4, yP, { width: W - 8, continued: true }).font('Helvetica').text('El acta debe ser notificada dentro de un plazo no mayor de cinco (5) días contados a partir de la realización de la visita.')
  y = yP + 9.6 + 9
  celda(L, inicioP, W, y - inicioP)
  const firmas = (titulo, personas, conInstitucion) => {
    celda(L, y, W, 14, { fill: GRIS })
    txt(titulo, L + 3, y + 3.5, W - 6, { size: 7.5, bold: true })
    y += 14
    const filas = [['FIRMA:', 'firma', 30], ['NOMBRE:', 'nombre', 23], ['CÉDULA:', 'documento', 23], ['CARGO:', 'cargo', 23]]
    if (conInstitucion) filas.push(['INSTITUCIÓN:', 'institucion', 23])
    for (const [et, k, alto] of filas) {
      for (let c = 0; c < 2; c++) {
        const x = L + (c * W) / 2
        const p = personas[c] ?? {}
        celda(x, y, W / 2, alto)
        txt(et, x + 3, y + (k === 'firma' ? 4 : 8), 60, { size: 7.5 })
        if (k === 'firma') {
          const img = imagenDe(p.firma)
          if (img) doc.image(img, x + 60, y + 2, { fit: [W / 2 - 70, alto - 4], align: 'center', valign: 'center' })
        } else if (p[k]) txt(p[k], x + 62, y + 7.5, W / 2 - 66, { size: 8, bold: true, h: alto - 6 })
      }
      y += alto
    }
  }
  firmas('POR PARTE DE LOS FUNCIONARIOS QUE REALIZAN LA VISITA', d.firmas?.funcionarios ?? [], true)
  firmas('POR PARTE DEL ESTABLECIMIENTO', d.firmas?.establecimiento ?? [], false)

  // número de página abajo a la derecha, como en el formato
  const paginas = doc.bufferedPageRange()
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(7).fillColor('#000').text(String(i + 1), R - 20, 916, { width: 20, align: 'right', lineBreak: false })
  }
  return terminar(doc)
}

/** PDF del acta (borrador o finalizada). Con tope de tiempo: nunca deja la petición colgada. */
export async function pdfActa(acta) {
  const def = formulario(acta.tipo)
  if (!def) throw new Error(`Formulario desconocido: ${acta.tipo}`)
  let reloj
  const tope = new Promise((_, mal) => {
    reloj = setTimeout(() => mal(Object.assign(new Error('No se pudo generar el PDF del acta. Inténtalo de nuevo.'), { status: 500, expose: true })), 20000)
  })
  try {
    return await Promise.race([def.familia === 'diligencia' ? pdfDiligencia(acta, def) : pdfInspeccion(acta, def), tope])
  } finally {
    clearTimeout(reloj)
  }
}

export { IDENTIFICACION }
