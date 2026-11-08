// ACTAS DE INSPECCIÓN SANITARIA CON ENFOQUE DE RIESGO (oficio), igual a cada Excel de documents/: encabezado con los logos en el
// lado de cada formato, tipo de establecimiento, identificación (del establecimiento, del puesto o del vehículo), concepto de la última
// visita, motivo, leyenda, bloques A / AR / I / HALLAZGOS con casillas NA y C, concepto, muestras, requerimientos, medida,
// observaciones, notificación y firmas. Todo texto viene de la definición generada del Excel.
import { MOTIVOS, NIVELES, NOTA_CRITICO, REQUERIMIENTO_FIJO, ZONAS, calificar, filasDe } from '../../../shared/formularios/inspeccion-comun.js'
import { GRIS, GRIS_CLARO, GRIS_MEDIO, Hoja, LOGOS, casilla, fechaPartes, imagenDe, limpio, marcaX, marcado, nuevoDoc, numerarPaginas, parrafoLleno, terminar } from './comun.js'

export function pdfInspeccion(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  // «Ajustes a las actas»: en el PDF final, lo que quedó vacío (hallazgos, «Cuál» de la medida) se anula con una raya
  const rayar = Boolean(opciones.ajustes) && acta.estado === 'finalizada'
  // «PDF sin espacios vacíos»: las secciones siguen en la misma hoja; solo se pasa de hoja cuando lo que sigue no cabe
  const continuo = Boolean(opciones.continuo)
  const raya = (x1, y1, x2, y2) => doc.save().moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.8).strokeColor('#000').stroke().restore()
  const r = d.respuestas ?? {}
  const cal = calificar(def, r)
  const ALTO_HOJA = def.alto ?? 936
  const doc = nuevoDoc([612, ALTO_HOJA])
  const h = new Hoja(doc, { L: 28, R: 584, FIN: ALTO_HOJA - 31, arriba: 26, corte: opciones.corte })
  // «Actas de Salud Ambiental»: la escala del formato (C / CP / NC y CR); por dentro se guarda A / AR / I
  const [eA, eAR, eI] = def.escala ?? ['A', 'AR', 'I']
  const eC = def.escala ? 'CR' : 'C'
  const { L, R, W } = h
  const celda = h.celda.bind(h)
  const txt = h.txt.bind(h)
  const necesita = h.necesita.bind(h)
  const barra = (t, alto = 15, { size = 9.5 } = {}) => {
    necesita(alto)
    celda(L, h.y, W, alto, { fill: GRIS })
    txt(t, L, h.y + (alto - size) / 2 + 0.5, W, { size, bold: true, align: 'center' })
    h.y += alto
  }
  // etiqueta + recuadro de valor
  const campo = (et, valor, x, wEt, wVal, alto = 15, { size = 7.5, chico, centro } = {}) => {
    wVal = Math.min(wVal ?? 9999, R - 12 - (x + wEt))
    const s = chico ? 6 : size
    const hEt = h.alto(et, wEt - 2, { size: s })
    txt(et, x, h.y + (centro || hEt > 10 ? Math.max(1, (alto - hEt) / 2) : (alto - 8) / 2), wEt - 2, { size: s, align: centro ? 'center' : 'left' })
    celda(x + wEt, h.y + 1.5, wVal, alto - 3)
    txt(valor, x + wEt + 3, h.y + (alto - 8) / 2, wVal - 6, { size: 8, bold: true, h: alto - 3 })
  }
  const v = (id) => d[id] ?? ''

  // ---- encabezado: logos (cada formato con su orden) y título en gris ----
  const [izq, der] = def.logos ?? ['invima', 'gobernacion']
  const AI = 128
  const AD = 110
  celda(L, h.y, W, 74)
  celda(L, h.y, AI, 74)
  doc.image(LOGOS[izq], L + 8, h.y + 10, { fit: [AI - 16, 54], align: 'center', valign: 'center' })
  celda(L + AI, h.y, W - AI - AD, 74, { fill: GRIS })
  if (def.encabezado) txt([...def.encabezado, def.titulo].join('\n'), L + AI + 6, h.y + 5, W - AI - AD - 12, { size: 8.5, bold: true, align: 'center', h: 64, valign: 'center' })
  else txt(def.titulo, L + AI + 6, h.y + 6, W - AI - AD - 12, { size: 10.5, bold: true, align: 'center', h: 62, valign: 'center' })
  doc.image(LOGOS[der], R - AD + 6, h.y + 10, { fit: [AD - 12, 54], align: 'center', valign: 'center' })
  h.y += 80

  // ---- ciudad, fecha, acta n° ----
  const f = fechaPartes(d.fecha)
  campo('CIUDAD', d.ciudad, L + 14, 44, 150)
  campo('FECHA', f.corta || 'día / mes /año', L + 250, 34, 110)
  campo('ACTA N°', acta.numero ?? '', L + 425, 38, 93)
  h.y += 17

  // tipo de establecimiento (antes de la entidad territorial, con sus casillas como en cada formato)
  const tipo = def.tipo
  if (tipo && !tipo.libre) {
    txt(tipo.et, L + 14, h.y + 3, 140, { size: 7.5 })
    tipo.filas.forEach((fila, fi) => {
      fila.forEach((op, j) => {
        doc.font('Helvetica').fontSize(6.5)
        const w = doc.widthOfString(limpio(op))
        // con el texto a la izquierda y la casilla enseguida (almacenamiento) o con las casillas en columnas
        const x = tipo.izquierda ? tipo.izquierda + w + 6 : tipo.cajas[Math.min(j, tipo.cajas.length - 1)]
        txt(op, x - w - 4, h.y + 3.5, w + 2, { size: 6.5 })
        casilla(doc, x, h.y + 1, 11, d.tipo === op, 11)
      })
      // «Cuál:» al final de la última fila (para otro tipo)
      if (tipo.cual && fi === tipo.filas.length - 1) {
        const x = (tipo.cajas?.[fila.length - 1] ?? 400) + 14
        celda(x, h.y + 1, R - 12 - x, 11)
        txt(`Cuál: ${d.tipo === 'Otro' ? v('tipoCual') : ''}`, x + 2, h.y + 3.5, R - 16 - x, { size: 6.5 })
      }
      h.y += 14
    })
    h.y += 2
  }
  campo('ENTIDAD TERRITORIAL DE SALUD', d.entidad ?? 'Secretaría de Salud Departamental del Cesar', L + 14, 166, W - 194)
  h.y += 18
  if (tipo?.libre) {
    campo(tipo.et, v('tipo'), L + 14, 166, W - 194)
    h.y += 18
  }

  // ---- identificación (del establecimiento, del puesto o del vehículo) ----
  barra(def.identificacion?.titulo ?? 'IDENTIFICACIÓN DEL ESTABLECIMIENTO')
  txt('* CAMPO OBLIGATORIO', L + 2, h.y + 1, 120, { size: 5 })
  h.y += 7
  const casillasFila = (fl) => {
    if (fl.et) txt(fl.et, L + 14, h.y + 4.5, (fl.cajas[0] ?? 200) - L - 70, { size: 7.5 })
    if (fl.pre) txt(fl.pre, fl.xPre ?? fl.cajas[0] - 116, h.y + 4.5, 40, { size: 7 })
    fl.opciones.forEach((op, j) => {
      const x = fl.cajas[j]
      const s = fl.chico ? 4.8 : 6.5
      doc.font('Helvetica').fontSize(s)
      const w = Math.min(doc.widthOfString(limpio(op)), j === 0 ? 120 : x - fl.cajas[j - 1] - 16)
      txt(op, x - w - 3, h.y + 4.5, w + 1, { size: s, h: 9 })
      casilla(doc, x, h.y + 2, 11, marcado(d[fl.id], op), 11)
    })
    if (fl.cual) {
      const x = fl.cajas[fl.opciones.length - 1] + 18
      txt('Cuál', x, h.y + 4.5, 26, { size: 6.5 })
      doc.moveTo(x + 24, h.y + 12).lineTo(R - 40, h.y + 12).lineWidth(0.5).strokeColor('#000').stroke()
      if (marcado(d[fl.id], fl.opciones[fl.opciones.length - 1])) txt(v(fl.cual), x + 28, h.y + 3.5, R - x - 70, { size: 7.5, bold: true, h: 9 })
    }
  }
  const sinoFila = (fl) => {
    const xl = L + (fl.x ?? 14)
    txt(fl.et, xl, h.y + 4, fl.ancho ?? fl.cajas[0] - xl - 26, { size: fl.size ?? 7.5 })
    const lado = fl.grande ? 16 : 12
    ;[['SI', fl.cajas[0]], ['NO', fl.cajas[1]]].forEach(([k, x]) => {
      txt(k, x - 16, h.y + 4.5, 14, { size: 7, align: 'right' })
      casilla(doc, x, h.y + (fl.grande ? 1 : 2), lado, d[fl.id] === k, lado)
    })
  }
  for (const fl of filasDe(def)) {
    const alto = fl.h ?? (fl.alta && def.direccionAlta ? 26 : 17)
    necesita(alto)
    if (fl.t === 'zona') {
      let x = L + 28
      for (const z of ZONAS) {
        txt(z, x, h.y + 4, 60, { size: 6.5 })
        casilla(doc, x + doc.widthOfString(z) + 3, h.y + 2, 11, d.zona === z)
        x += 66
      }
      h.y += 17
      const altoCual = fl.cualAlto ?? 17
      necesita(altoCual)
      txt('Otro', L + 44, h.y + 4, 30, { size: 6.5 })
      casilla(doc, L + 62, h.y + 2, 11, d.zona === 'Otro')
      if (fl.cualAlto) {
        txt('Cuál:', L + 82, h.y + 4, 22, { size: 6.5 })
        h.y += 12
        celda(L + 14, h.y, W - 26, altoCual - 4)
        if (d.zona === 'Otro') txt(v('zonaCual'), L + 18, h.y + 3, W - 34, { size: 8, bold: true, h: altoCual - 8 })
        h.y += altoCual - 2
      } else {
        campo('Cuál:', d.zona === 'Otro' ? v('zonaCual') : '', L + 82, 22, W - 96)
        h.y += altoCual
      }
      continue
    }
    if (fl.t === 'doc') {
      txt(fl.et, L + 14, h.y + 4.5, 150, { size: 7.5 })
      let x = L + 170
      for (const t of ['C.C.', 'C.E.', 'NIT']) {
        txt(t, x, h.y + 4.5, 26, { size: 6.5 })
        casilla(doc, x + 22, h.y + 2, 11, d[fl.tipo] === t)
        x += 44
      }
      campo(fl.etNum, v(fl.num), x + 6, 84, R - x - 18, 17, { size: 6 })
    } else if (fl.t === 'linea') {
      txt(fl.et, L + fl.x - 28, h.y + 4.5, fl.x1 - fl.x, { size: 6.5 })
      doc.moveTo(fl.x1, h.y + 12).lineTo(fl.x2, h.y + 12).lineWidth(0.5).strokeColor('#000').stroke()
      if (v(fl.id)) txt(v(fl.id), fl.x1 + 3, h.y + 3.5, fl.x2 - fl.x1 - 6, { size: 7.5, bold: true, h: 9 })
    } else if (fl.t === 'casillas') casillasFila(fl)
    else if (fl.t === 'sino') sinoFila(fl)
    else for (const c of fl.c) campo(c.et, v(c.id), L + c.x, c.we, c.wv, alto, { chico: c.chico, centro: c.centro })
    h.y += alto
  }
  h.y += 3

  // ---- concepto de la última visita ----
  necesita(80)
  if (def.ultimaTitulo) barra(def.ultimaTitulo, 13, { size: 8 })
  const fu = fechaPartes(d.ultimaFecha)
  if (def.ultimaActa) {
    celda(L, h.y, 80, 30)
    txt('FECHA DE LA ÚLTIMA INSPECCIÓN', L + 3, h.y + 7, 74, { size: 7, bold: true })
    celda(L + 80, h.y, 160, 30)
    txt(fu.corta || 'día / mes /año', L + 80, h.y + 10, 160, { size: fu.corta ? 10 : 11, align: 'center', color: fu.corta ? '#000' : '#aaa', bold: Boolean(fu.corta) })
    celda(L, h.y + 30, 80, 30)
    txt('N° ACTA DE ÚLTIMA VISITA', L + 3, h.y + 37, 74, { size: 7, bold: true })
    celda(L + 80, h.y + 30, 160, 30)
    txt(v('ultimaActa'), L + 84, h.y + 41, 152, { size: 9, bold: true, align: 'center' })
  } else {
    celda(L, h.y, 80, 60)
    txt('FECHA DE LA ÚLTIMA INSPECCIÓN', L + 3, h.y + 18, 74, { size: 7.5, bold: true })
    celda(L + 80, h.y, 160, 60)
    txt(fu.corta || 'día / mes /año', L + 80, h.y + 24, 160, { size: fu.corta ? 11 : 12, align: 'center', color: fu.corta ? '#000' : '#aaa', bold: Boolean(fu.corta) })
  }
  const ultimas = def.ultimaConceptos ?? ['FAVORABLE', 'FAVORABLE CON REQUERIMIENTOS', 'DESFAVORABLE']
  ultimas.forEach((c, i) => {
    celda(L + 240, h.y + i * 20, 110, 20)
    txt(c, L + 243, h.y + i * 20 + (c.length > 24 ? 2.5 : 6), 106, { size: c.length > 30 ? 5.6 : 6.8 })
    celda(L + 350, h.y + i * 20, 22, 20)
    if (d.ultimoConcepto === c) marcaX(doc, L + 350, h.y + i * 20, 22, 20, 4)
  })
  celda(L + 372, h.y, 130, 60)
  txt('% DE CUMPLIMIENTO DE LA ÚLTIMA INSPECCIÓN', L + 380, h.y + 20, 116, { size: 7.5, align: 'center' })
  celda(L + 502, h.y, W - 502, 60)
  txt(`${d.ultimoPorcentaje ?? ''} %`, L + 502, h.y + 24, W - 506, { size: 10, align: 'right', bold: Boolean(d.ultimoPorcentaje) })
  h.y += 62

  // ---- motivo de la visita ----
  necesita(64)
  barra('*MOTIVO DE LA VISITA', 13, { size: 8 })
  const anchoMotivo = W / 3
  MOTIVOS.slice(0, 6).forEach((m, i) => {
    const x = L + (i % 3) * anchoMotivo
    const yy = h.y + Math.floor(i / 3) * 22
    celda(x, yy, anchoMotivo, 22)
    txt(m, x + 3, yy + 5, anchoMotivo - 30, { size: 6.5, align: 'right' })
    celda(x + anchoMotivo - 22, yy, 22, 22)
    if (d.motivo === m) marcaX(doc, x + anchoMotivo - 22, yy, 22, 22, 5)
  })
  h.y += 44
  celda(L, h.y, 28, 16)
  txt('OTRO', L + 3, h.y + 5, 26, { size: 6.5 })
  celda(L + 28, h.y, 18, 16)
  if (d.motivo === 'OTRO') marcaX(doc, L + 28, h.y, 18, 16, 3)
  celda(L + 46, h.y, W - 46, 16)
  txt(`Especifique: ${d.motivo === 'OTRO' ? v('motivoOtro') : ''}`, L + 50, h.y + 5, W - 54, { size: 6.5 })
  h.y += 16
  if (def.radicado) {
    const fr = fechaPartes(d.radicadoFecha)
    celda(L, h.y, W, 14)
    txt('NÚMERO Y FECHA DE RADICADO EN CASO DE QUE EL MOTIVO DE LA VISITA SEA SOLICITUD DE INTERESADO O ASOCIADO POR PQR:', L + 3, h.y + 4.5, 362, { size: 5 })
    txt([v('radicado'), fr.corta].filter(Boolean).join(' · '), L + 366, h.y + 3, W - 370, { size: 7.5, bold: true })
    h.y += 14
  }
  h.y += 2

  // ---- evaluación (leyenda del formato) ----
  necesita(110)
  if (def.evaluacionDoble) {
    celda(L, h.y, W, 12, { fill: GRIS })
    txt('EVALUACIÓN', L, h.y + 2.5, W / 2, { size: 8, bold: true, align: 'center' })
    txt('CALIFICACIÓN', L + W / 2, h.y + 2.5, W / 2, { size: 8, bold: true, align: 'center' })
    h.y += 12
  } else barra(def.criteriosTitulo ?? 'EVALUACIÓN', 12, { size: 8 })
  for (const [k, t] of def.leyenda ?? []) {
    const alto = h.alto(t, W - 210, { size: 7 }) + 6
    celda(L, h.y, 205, alto)
    txt(k, L + 3, h.y + (alto - 8) / 2, 199, { size: 7.5, align: 'right' })
    celda(L + 205, h.y, W - 205, alto)
    txt(t, L + 208, h.y + 3, W - 212, { size: 7 })
    h.y += alto
  }
  if (def.notaEvaluacion) {
    celda(L, h.y, W, 12)
    txt(def.notaEvaluacion, L, h.y + 2.5, W, { size: 7, bold: true, align: 'center' })
    h.y += 12
  }

  // ---- revisión documental (actas de Salud Ambiental): documento · documentado SÍ / NO · observaciones ----
  if (def.revision) {
    necesita(60)
    barra(def.revision.titulo, 13, { size: 8 })
    const cDoc = 260
    const cab = () => {
      celda(L, h.y, cDoc, 20, { fill: GRIS_CLARO })
      txt('DOCUMENTOS', L, h.y + 6.5, cDoc, { size: 7.5, bold: true, align: 'center' })
      celda(L + cDoc, h.y, 80, 10, { fill: GRIS_CLARO })
      txt('DOCUMENTADO', L + cDoc, h.y + 2, 80, { size: 6.5, bold: true, align: 'center' })
      for (const [k, x] of [['SI', L + cDoc], ['NO', L + cDoc + 40]]) {
        celda(x, h.y + 10, 40, 10, { fill: GRIS_CLARO })
        txt(k, x, h.y + 12, 40, { size: 6.5, bold: true, align: 'center' })
      }
      celda(L + cDoc + 80, h.y, W - cDoc - 80, 20, { fill: GRIS_CLARO })
      txt('OBSERVACIONES', L + cDoc + 80, h.y + 6.5, W - cDoc - 80, { size: 7.5, bold: true, align: 'center' })
      h.y += 20
    }
    cab()
    def.revision.docs.forEach((t, i) => {
      const rv = d.revision?.[i] ?? {}
      const wObs = W - cDoc - 80
      const alto = Math.max(16, h.alto(t, cDoc - 6, { size: 6.5 }) + 6, h.alto(rv.obs ?? '', wObs - 6, { size: 7 }) + 6)
      if (necesita(alto)) cab()
      celda(L, h.y, cDoc, alto)
      txt(t, L + 3, h.y + 3, cDoc - 6, { size: 6.5 })
      for (const [k, x] of [['SI', L + cDoc], ['NO', L + cDoc + 40]]) {
        celda(x, h.y, 40, alto)
        if (rv.v === k) marcaX(doc, x + 12, h.y + alto / 2 - 7, 16, 14, 3)
      }
      celda(L + cDoc + 80, h.y, wObs, alto)
      if (rv.obs) txt(rv.obs, L + cDoc + 83, h.y + 3, wObs - 6, { size: 7 })
      h.y += alto
    })
    h.y += 3
  }

  // ---- I. condiciones sanitarias ----
  barra(def.seccionI ?? 'I. CONDICIONES SANITARIAS DE INSTALACIONES Y PROCESO', 16)
  // Salud Ambiental: la columna del aspecto más ancha, como en su formato (los aspectos no traen norma aparte)
  const xa = def.escala ? 286 : 160
  const C = { cod: L, txt: L + 16, a: L + xa, ar: L + xa + 26, i: L + xa + 52, hall: L + xa + 78 }
  const wTxt = C.a - C.txt
  const wCol = 26
  const wHall = R - C.hall
  const negrita = def.itemNegrita !== false
  const cabeceraBloque = (b) => {
    necesita(22)
    celda(C.cod, h.y, 16, 20, { fill: GRIS_CLARO })
    txt(b.codigo, C.cod, h.y + 6, 16, { size: 7.5, bold: true, align: 'center' })
    celda(C.txt, h.y, wTxt, 20, { fill: GRIS_CLARO })
    txt(b.titulo, C.txt + 3, h.y + 3, wTxt - 6, { size: 7.5, bold: true, h: 18, valign: 'center' })
    for (const [k, x] of [[eA, C.a], [eAR, C.ar], [eI, C.i]]) {
      celda(x, h.y, wCol, 20, { fill: GRIS_CLARO })
      txt(k, x, h.y + 5.5, wCol, { size: k.length > 2 ? 9 : 10, bold: true, align: 'center' })
    }
    celda(C.hall, h.y, wHall, 20, { fill: GRIS_CLARO })
    txt('HALLAZGOS', C.hall, h.y + 5, wHall, { size: 11, bold: true, align: 'center' })
    if (b.columnaCritico) {
      celda(R - 44, h.y, 44, 20, { fill: GRIS_CLARO })
      txt('CRÍTICO', R - 44, h.y + 7.5, 44, { size: 4.8, align: 'center' })
    }
    h.y += 20
  }
  def.bloques.forEach((b, bi) => {
    cabeceraBloque(b)
    for (const it of b.items) {
      const resp = r[it.codigo] ?? {}
      if (it.subtitulo) {
        necesita(16 + 40)
        celda(L, h.y, W, 14, { fill: GRIS_CLARO })
        txt(it.subtitulo, L, h.y + 3.5, W, { size: 7.5, bold: true, align: 'center' })
        h.y += 14
      }
      const hTitulo = h.alto(`${it.texto}.`, wTxt - 6, { size: 7.5, bold: negrita })
      const hNorma = it.norma ? h.alto(`(${it.norma})`, wTxt - 6, { size: 6.3, italic: true }) : 0
      const hHall = h.alto(resp.hallazgos ?? '', wHall - 8, { size: 7.5 })
      const alto = Math.max(it.norma ? 58 : 40, hTitulo + hNorma + 16, hHall + 22)
      if (necesita(alto)) cabeceraBloque(b)
      const sombra = it.puntos.AR == null ? GRIS_MEDIO : undefined
      celda(C.cod, h.y, 16, alto, { fill: sombra })
      txt(it.codigo, C.cod, h.y + alto / 2 - 4, 16, { size: 7, align: 'center' })
      celda(C.txt, h.y, wTxt, alto, { fill: sombra })
      txt(`${it.texto}.`, C.txt + 3, h.y + 5, wTxt - 6, { size: 7.5, bold: negrita })
      if (it.norma) txt(`(${it.norma})`, C.txt + 3, h.y + 9 + hTitulo, wTxt - 6, { size: 6.3, italic: true })
      // A / AR / I con su puntaje (AR en negro cuando el formato no lo permite); la calificación elegida, marcada con X
      for (const [k, x, pts] of [['A', C.a, it.puntos.A], ['AR', C.ar, it.puntos.AR], ['I', C.i, it.puntos.I]]) {
        if (pts == null) {
          celda(x, h.y, wCol, alto, { fill: '#000' })
          continue
        }
        celda(x, h.y, wCol, alto, { fill: sombra })
        txt(String(pts).replace('.', ','), x, h.y + alto / 2 - 5, wCol, { size: 10, bold: true, align: 'center', color: k === 'A' ? '#000' : '#9a9a9a' })
        if (resp.cal === k || (k === 'A' && resp.cal === 'NA')) marcaX(doc, x, h.y + alto / 2 - 12, wCol, 24, 3)
      }
      celda(C.hall, h.y, wHall, alto, { fill: sombra })
      if (resp.hallazgos) txt(resp.hallazgos, C.hall + 4, h.y + 4, wHall - 30, { size: 7.5 })
      else if (rayar) raya(C.hall + 3, h.y + alto - 3, R - 3, h.y + 3)
      // casillas NA (solo donde el formato la trae) y C abajo a la derecha
      celda(R - 13, h.y + alto - 13, 13, 13)
      txt(eC, R - 13, h.y + alto - 10, 13, { size: eC.length > 1 ? 5.5 : 6.5, bold: true, align: 'center' })
      if (resp.critico) marcaX(doc, R - 13, h.y + alto - 13, 13, 13, 2)
      if (it.na) {
        celda(R - 32, h.y + alto - 13, 19, 13)
        txt('NA', R - 32, h.y + alto - 10, 19, { size: 6.5, align: 'center' })
        if (resp.cal === 'NA') marcaX(doc, R - 32, h.y + alto - 13, 19, 13, 2)
      }
      h.y += alto
    }
    // calificación del bloque
    necesita(16)
    const cb = cal.bloques[bi]
    celda(C.cod, h.y, 16 + wTxt, 16)
    txt('CALIFICACIÓN DEL BLOQUE', C.cod, h.y + 4.5, 16 + wTxt, { size: 7.5, align: 'center' })
    celda(C.a, h.y, wCol * 3, 16)
    txt(String(cb.obtenido).replace('.', ','), C.a, h.y + 3.5, wCol * 3, { size: 9, bold: true, align: 'center' })
    celda(C.hall, h.y, wHall, 16)
    txt(`La calificación del bloque corresponde al ${b.peso}% del total del acta`, C.hall, h.y + 5, wHall, { size: 6, align: 'center' })
    h.y += 18
  })

  // ---- II. concepto sanitario (con los conceptos y rangos del formato) ----
  const conceptos = def.conceptos ?? ['FAVORABLE', 'FAVORABLE CON REQUERIMIENTOS', 'DESFAVORABLE']
  const niveles = def.niveles ?? NIVELES
  const altoC = conceptos.length * 20
  h.ancla()
  necesita(altoC + 34)
  barra(def.conceptoTitulo ?? 'II. CONCEPTO SANITARIO', 15)
  celda(L, h.y, 100, 14)
  txt('% DE CUMPLIMIENTO', L, h.y + 4, 100, { size: 6.8, bold: true, align: 'center' })
  celda(L + 100, h.y, 160, 14)
  txt('CONCEPTO. Seleccione con una equis (X) el concepto sanitario a emitir', L + 102, h.y + 2, 156, { size: 5.5, bold: true, align: 'center' })
  celda(L + 260, h.y, 120, 14)
  txt('NIVEL DE CUMPLIMIENTO', L + 260, h.y + 4, 120, { size: 6.8, bold: true, align: 'center' })
  celda(L + 380, h.y, W - 380, 14 + altoC)
  txt(def.notaCritico ?? NOTA_CRITICO, L + 383, h.y + 3, W - 386, { size: conceptos.length < 3 ? 5.6 : def.notaCritico ? 5.9 : 6.4, align: 'justify' })
  h.y += 14
  celda(L, h.y, 100, altoC)
  txt(`${String(cal.porcentaje).replace('.', ',')} %`, L, h.y + altoC / 2 - 8, 100, { size: 13, bold: true, align: 'center' })
  conceptos.forEach((c, i) => {
    celda(L + 100, h.y + i * 20, 18, 20)
    if (cal.concepto === c) marcaX(doc, L + 100, h.y + i * 20, 18, 20, 4)
    celda(L + 118, h.y + i * 20, 142, 20)
    txt(c, L + 118, h.y + i * 20 + 6, 142, { size: 6.8, align: 'center' })
    celda(L + 260, h.y + i * 20, 120, 20)
    txt(niveles[i] ?? '', L + 260, h.y + i * 20 + 6, 120, { size: 6.8, align: 'center' })
  })
  h.y += altoC + 2

  // ---- III. muestras ----
  h.ancla()
  necesita(46)
  barra(def.muestrasTitulo ?? 'III. RELACIÓN DE LAS MUESTRAS TOMADAS EN EL ESTABLECIMIENTO', 15)
  for (const [et, k] of [[def.muestrasEtiqueta ?? 'NÚMERO TOTAL DE MUESTRAS TOMADAS', 'muestrasTotal'], ['NÚMERO DEL ACTA DE TOMA DE MUESTRAS', 'muestrasActa']]) {
    celda(L, h.y, 240, 13)
    txt(et, L, h.y + 3.5, 240, { size: 6.3, bold: true, align: 'center' })
    celda(L + 240, h.y, W - 240, 13)
    txt(v(k), L + 244, h.y + 3, W - 248, { size: 7.5, bold: true })
    h.y += 13
  }
  h.y += 3

  // ---- IV. requerimientos ----
  const req = [def.requerimientoFijo ?? REQUERIMIENTO_FIJO, limpio(d.requerimientos ?? '').trim()].filter(Boolean).join('\n')
  const hReq = h.alto(req, W - 8, { size: 8 }) + 8
  // el formato pasa aquí a una hoja nueva; sin espacios vacíos, sigue en la misma si cabe
  if (continuo) {
    h.ancla()
    necesita(15 + Math.min(hReq, 600))
  } else h.pagina()
  barra('IV. REQUERIMIENTOS SANITARIOS', 15)
  celda(L, h.y, W, hReq)
  txt(req, L + 4, h.y + 4, W - 8, { size: 8 })
  h.y += hReq

  // ---- observaciones (VI; V en las actas de Salud Ambiental, que las traen antes de la medida) ----
  const ALTO = 27
  // tres renglones de 27 pt como en el formato (o más si el texto es largo); sin espacios vacíos, solo los que hacen falta
  const renglonesObs = (texto) => Math.max(continuo ? 1 : 3, Math.ceil((h.alto(limpio(texto ?? '').trim(), W - 10, { size: 8 }) + 10) / ALTO))
  const observaciones = (titulo) => {
    h.ancla()
    if (continuo) necesita(15 + 14 + renglonesObs(d.observacionesAutoridad) * ALTO)
    barra(titulo, 15)
    const [obsAut, obsEst] = def.observaciones ?? ['Por parte de la autoridad sanitaria:', 'Por parte del establecimiento:']
    const obs = (titulo, texto) => {
      h.ancla()
      const n = renglonesObs(texto)
      if (continuo) necesita(14 + n * ALTO)
      celda(L, h.y, W, 14, { fill: GRIS })
      txt(titulo, L + 3, h.y + 3.5, W - 6, { size: 8, bold: true })
      h.y += 14
      const t = limpio(texto ?? '').trim()
      for (let i = 0; i < n; i++) celda(L, h.y + i * ALTO, W, ALTO)
      if (t) txt(t, L + 5, h.y + 5, W - 10, { size: 8 })
      h.y += n * ALTO
    }
    obs(obsAut, d.observacionesAutoridad)
    obs(obsEst, d.observacionesEstablecimiento)
  }
  if (def.observacionesPrimero) observaciones('V. OBSERVACIONES')

  // ---- V. medida sanitaria (VI en Salud Ambiental, con sus tipos) ----
  h.ancla()
  if (continuo) necesita(31)
  barra(def.medidaTitulo ?? 'V. APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD', 15)
  celda(L, h.y, 30, 16)
  txt('Si', L + 2, h.y + 5, 16, { size: 8, align: 'center' })
  if (d.medida === 'SI') marcaX(doc, L + 18, h.y + 2, 12, 12, 2)
  celda(L + 30, h.y, 30, 16)
  txt('No', L + 32, h.y + 5, 16, { size: 8, align: 'center' })
  if (d.medida === 'NO') marcaX(doc, L + 48, h.y + 2, 12, 12, 2)
  celda(L + 60, h.y, W - 60, 16)
  const cual = opciones.ajustes ? String(v('medidaCual')).trim() : d.medida === 'SI' ? v('medidaCual') : ''
  if (!def.medidaTipos) txt(`Cuál: ${cual}`, L + 63, h.y + 5, W - 66, { size: 8 })
  if (rayar && !cual && !def.medidaTipos) raya(L + 88, h.y + 13.5, R - 4, h.y + 2.5)
  h.y += 16
  if (def.medidaTipos) {
    // los tipos de medida en tres columnas, con su casilla, y el número del acta de la medida
    const col = W / 3
    const filas = Math.ceil(def.medidaTipos.length / 3)
    if (continuo) necesita(filas * 16 + 20)
    for (let f = 0; f < filas; f++) {
      for (let c = 0; c < 3; c++) {
        const op = def.medidaTipos[f * 3 + c]
        if (!op) continue
        const x = L + c * col
        casilla(doc, x + 4, h.y + 3, 10, marcado(d.medidaTipos, op), 10)
        txt(op, x + 18, h.y + (op.length > 48 ? 1.5 : 4.5), col - 22, { size: 6, h: 14 })
      }
      h.y += 16
    }
    celda(L, h.y, 160, 14)
    txt('N° DEL ACTA DE LA MEDIDA SANITARIA', L + 3, h.y + 4, 156, { size: 6.5 })
    celda(L + 160, h.y, W - 160, 14)
    txt(v('medidaActa'), L + 164, h.y + 3, W - 168, { size: 7.5, bold: true })
    h.y += 16
  }
  if (!def.observacionesPrimero) observaciones('VI. OBSERVACIONES')

  // ---- plazo para cumplir los hallazgos (actas de Salud Ambiental) ----
  if (def.plazoTitulo) {
    h.ancla()
    necesita(15 + 3 * 13)
    barra(def.plazoTitulo, 15)
    for (const [et, valor] of [['DÍAS HÁBILES PLAZO', v('plazoDias')], ['FECHA INICIO PLAZO', fechaPartes(d.plazoInicio).corta], ['FECHA LÍMITE DE PLAZO', fechaPartes(d.plazoFin).corta]]) {
      celda(L, h.y, 160, 13)
      txt(et, L + 3, h.y + 3.5, 156, { size: 6.5 })
      celda(L + 160, h.y, W - 160, 13)
      txt(valor ?? '', L + 164, h.y + 3, W - 168, { size: 7.5, bold: true })
      h.y += 13
    }
    h.y += 3
  }


  // ---- VII. notificación ----
  // la constancia y cada grupo de firmas no se parten; sin espacios vacíos ya no tienen que ir todos juntos en una hoja
  h.ancla()
  necesita(continuo ? 105 : 330)
  barra(def.notificacionTitulo ?? 'VII. NOTIFICACION DEL ACTA', 15)
  const fn = fechaPartes(acta.finalizadoEn ?? d.fecha)
  // como en el formato: la constancia con sus espacios llenos (subrayados), una línea en blanco, la copia, otra línea en blanco y la NOTA
  const constancia = [
    ['Para constancia previa lectura y ratificación del contenido de la presente acta firman los funcionarios y personas que intervinieron en la visita, hoy '],
    [fn.dia, 1], [' del mes de '], [fn.mes, 1], [' del año '], [fn.anio, 1], [' en la Ciudad de '], [d.ciudad, 1], ['.'],
  ]
  const inicio = h.y
  let yP = parrafoLleno(doc, constancia, L + 4, h.y + 5, W - 8, { size: 7, paso: 9.6, justificar: false }) + 10.4
  txt('De la presente acta se deja copia en poder del interesado, representante legal, responsable del establecimiento o quien atendió la visita.', L + 4, yP, W - 8, { size: 7 })
  yP += 20
  doc.font('Helvetica-Bold').fontSize(7).fillColor('#000').text('NOTA: ', L + 4, yP, { width: W - 8, continued: true }).font('Helvetica').text('El acta debe ser notificada dentro de un plazo no mayor de cinco (5) días contados a partir de la realización de la visita.')
  h.y = yP + 9.6 + 9
  celda(L, inicio, W, h.y - inicio)
  const firmas = (titulo, personas, conInstitucion) => {
    h.ancla('firmas')
    if (continuo) necesita(14 + 30 + 23 * (conInstitucion ? 4 : 3))
    celda(L, h.y, W, 14, { fill: GRIS })
    txt(titulo, L + 3, h.y + 3.5, W - 6, { size: 7.5, bold: true })
    h.y += 14
    const filas = [['FIRMA:', 'firma', 30], ['NOMBRE:', 'nombre', 23], ['CÉDULA:', 'documento', 23], ['CARGO:', 'cargo', 23]]
    if (conInstitucion) filas.push(['INSTITUCIÓN:', 'institucion', 23])
    for (const [et, k, alto] of filas) {
      for (let c = 0; c < 2; c++) {
        const x = L + (c * W) / 2
        const p = personas[c] ?? {}
        celda(x, h.y, W / 2, alto)
        txt(et, x + 3, h.y + (k === 'firma' ? 4 : 8), 60, { size: 7.5 })
        if (k === 'firma') {
          const img = imagenDe(p.firma)
          if (img) doc.image(img, x + 60, h.y + 2, { fit: [W / 2 - 70, alto - 4], align: 'center', valign: 'center' })
        } else if (p[k]) txt(p[k], x + 62, h.y + 7.5, W / 2 - 66, { size: 8, bold: true, h: alto - 6 })
      }
      h.y += alto
    }
  }
  firmas('POR PARTE DE LOS FUNCIONARIOS QUE REALIZAN LA VISITA', d.firmas?.funcionarios ?? [], true)
  firmas(def.firmasEstablecimiento?.titulo ?? 'POR PARTE DEL ESTABLECIMIENTO', d.firmas?.establecimiento ?? [], Boolean(def.firmasEstablecimiento?.institucion))

  h.cerrar()
  // número de página abajo a la derecha, como en el formato
  numerarPaginas(doc, R - 100, ALTO_HOJA - 20)
  return terminar(doc)
}
