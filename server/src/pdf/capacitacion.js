// ACTA DE INTERVENCIÓN DE JORNADAS DE CAPACITACIÓN (oficio), igual a documents/ACTA DE CAPACITACION ... .docx: encabezado de la
// Gobernación con Secretaría de Salud / Dimensión Salud Ambiental, datos de la jornada, componente, tipo de actividad, intervinientes,
// objetivo y asistencia, temas, desarrollo, intervenciones, anexos, constancia y las firmas de los funcionarios; pie de la Gobernación.
import { ACTIVIDADES, COMPONENTES } from '../../../shared/formularios/capacitacion.js'
import { GRIS_CLARO, Hoja, LOGOS, fechaPartes, horaCorta, imagenDe, limpio, marcado, nuevoDoc, terminar } from './comun.js'

export function pdfCapacitacion(acta, def, opciones = {}) {
  const d = acta.datos ?? {}
  // «PDF sin espacios vacíos»: solo los renglones y los cuadros de firma que se llenaron
  const continuo = Boolean(opciones.continuo)
  const doc = nuevoDoc([612, 936])
  const encabezado = (h) => {
    // pie decorativo con los datos de contacto de la Gobernación (detrás del contenido, como en el formato)
    doc.image(LOGOS.pieGobernacion, -8.9, 777, { width: 620.8, height: 158.2 }) // como en el original (estirada)
    h.celda(21, 21, 568, 98)
    h.celda(21, 21, 219, 98)
    doc.image(LOGOS.gobernacion, 23.4, 38.5, { width: 195, height: 68.3 })
    h.celda(240, 21, 349, 49)
    h.txt('SECRETARÍA DE SALUD DEPARTAMENTAL\nDIMENSIÓN SALUD AMBIENTAL', 240, 32, 349, { size: 10, bold: true, align: 'center' })
    h.txt(def.titulo, 240, 89, 349, { size: 10, bold: true, align: 'center' })
    h.y = 134
  }
  const h = new Hoja(doc, { L: 85, R: 539, FIN: 868, arriba: 134, encabezado, corte: opciones.corte })
  encabezado(h)
  const { L, R, W } = h
  const F = 9.6 // el formato usa Verdana 8,9 (más ancha): Helvetica 9,6 ocupa casi lo mismo
  const ROW = 17.4
  const titulo = (t, y = h.y) => h.txt(t, L, y, W, { size: F, bold: true })

  h.txt('ACTA INTERVENCIÓN', L, 135, W, { size: 12.5, bold: true, align: 'center' })
  const f = fechaPartes(d.fecha)
  const datos = [['FECHA: ', f.corta.replace(/\//g, '-')], ['MUNICIPIO: ', d.municipio], ['LUGAR: ', d.lugar], ['HORA:   ', horaCorta(d.hora)], ['MODALIDAD: ', d.modalidad]]
  datos.forEach(([et, val], i) => h.txt(`${et}${limpio(val ?? '').toUpperCase()}`, L, 160 + i * 22, W, { size: F }))
  h.y = 268

  // componente: cuadro con casillas
  titulo('COMPONENTE:')
  h.y += 11
  const comp = [
    [[COMPONENTES[0], L, 120], [COMPONENTES[1], L + 137, 67], [COMPONENTES[2], L + 225, 78], [COMPONENTES[3], L + 324, 121]],
    [[COMPONENTES[4], L, 120], [COMPONENTES[5], L + 137, 67]],
  ]
  comp.forEach((fila) => {
    for (const [t, x, w] of fila) {
      h.celda(x, h.y, w, 28)
      h.txt(t, x + 2, h.y + (t.length > 22 ? 5 : 9.5), w - 4, { size: 7.6, bold: true, align: 'center', lineGap: -1 })
      h.celda(x + w, h.y, 18, 28)
      if (marcado(d.componentes, t)) h.txt('X', x + w, h.y + 9, 18, { size: 9, align: 'center' })
    }
    h.y += 28
  })
  h.y += 14

  // tipo de actividad
  titulo('TIPO DE ACTIVIDAD:')
  h.y += 11
  const act = [
    [[ACTIVIDADES[0], L, 89], [ACTIVIDADES[1], L + 109, 111], [ACTIVIDADES[2], L + 240, 104], [ACTIVIDADES[3], L + 364, 70]],
    [[ACTIVIDADES[4], L, 89], [ACTIVIDADES[5], L + 109, 111]],
  ]
  act.forEach((fila, fi) => {
    for (const [t, x, w] of fila) {
      h.celda(x, h.y, w, 10.5)
      h.txt(t, x + 5, h.y + 1.5, w - 6, { size: 8.6 })
      h.celda(x + w, h.y, 20, 10.5)
      if (marcado(d.actividades, t)) h.txt('x', x + w, h.y + 1.5, 20, { size: 7.5, align: 'center' })
    }
    if (fi === 1) {
      h.celda(L + 240, h.y, W - 240, 10.5)
      if (marcado(d.actividades, 'OTROS CUAL?')) h.txt(limpio(d.actividadOtra ?? '').toUpperCase(), L + 245, h.y + 1.5, W - 250, { size: 8.6, bold: true })
    }
    h.y += 10.5
  })
  h.y += 16

  // intervinientes
  h.ancla()
  titulo('INTERVINIENTES:')
  h.y += 9
  const cols = [['nombre', 'NOMBRE Y APELLIDO', L, 186], ['institucion', 'INSTITUCION O ENTIDAD', L + 186, 145], ['cargo', 'CARGO', L + 331, W - 331]]
  for (const [, t, x, w] of cols) {
    h.celda(x, h.y, w, 11.6, { fill: GRIS_CLARO })
    h.txt(t, x + 5, h.y + 2, w - 10, { size: F, bold: true, align: x === L + 331 ? 'center' : x === L ? 'center' : 'left' })
  }
  h.y += 11.6
  const lista = (v) => (Array.isArray(v) ? v.filter((r) => r && Object.values(r).some((x) => String(x ?? '').trim())) : [])
  const interv = lista(d.intervinientes)
  for (let i = 0; i < Math.max(4, interv.length); i++) {
    h.necesita(ROW)
    for (const [k, , x, w] of cols) {
      h.celda(x, h.y, w, ROW)
      h.txt(limpio(interv[i]?.[k] ?? '').toUpperCase(), x + 5, h.y + 6, w - 10, { size: F, h: ROW - 6 })
    }
    h.y += ROW
  }
  h.y += 16

  // objetivo, asistencia y total (un solo cuadro)
  h.ancla()
  titulo('OBJETIVO:')
  h.y += 9
  const inicio = h.y
  const hObj = Math.max(29, h.alto(d.objetivo ?? '', W - 12, { size: F }) + 12)
  h.necesita(hObj + 40)
  h.txt(d.objetivo ?? '', L + 5, h.y + 9, W - 10, { size: F, align: 'justify' })
  h.y += hObj
  h.linea(L, h.y, R, h.y)
  h.txt('ASISTENCIA:', L + 5, h.y + 5, W, { size: F, bold: true })
  h.y += 17
  h.linea(L, h.y, R, h.y)
  const asistentes = lista(d.asistencia)
  const nAs = Math.max(continuo ? 1 : 6, asistentes.length)
  for (let i = 0; i < nAs; i++) {
    if (h.y + ROW > h.FIN) {
      h.linea(L, inicio, L, h.y)
      h.linea(R, inicio, R, h.y)
      h.linea(L, h.y, R, h.y)
      h.pagina()
    }
    h.txt(asistentes[i]?.texto ?? '', L + 5, h.y + 5, W - 10, { size: F })
    h.y += ROW - 0.4
  }
  h.linea(L, h.y, R, h.y)
  h.txt(`TOTAL DE PERSONAS CAPACITADAS: ${limpio(d.total ?? '')}`, L + 5, h.y + 5, W - 10, { size: F, bold: true })
  h.y += 17
  h.celda(L, inicio, W, h.y - inicio)
  h.y += 16

  // temas tratados y desarrollo (renglones con borde, como el cuadro del formato)
  h.ancla()
  titulo('TEMAS TRATADOS:')
  h.y += 9
  const renglonConBorde = (t, { bold = false } = {}) => {
    if (h.y + ROW > h.FIN) h.pagina()
    h.celda(L, h.y, W, ROW)
    h.txt(t, L + 5, h.y + 6, W - 10, { size: F, bold, h: ROW - 6 })
    h.y += ROW
  }
  const temas = lista(d.temas)
  for (let i = 0; i < Math.max(continuo ? 1 : 8, temas.length); i++) renglonConBorde(temas[i]?.texto ?? '')
  renglonConBorde('DESARROLLO DE LA JORNADA:', { bold: true })
  // el desarrollo: párrafos justificados dentro del cuadro, sigue en la hoja siguiente si hace falta
  const parrafos = limpio(d.desarrollo ?? '').split(/\n+/).filter((p) => p.trim())
  let iniCuadro = h.y
  const cerrarCuadro = () => h.celda(L, iniCuadro, W, h.y - iniCuadro)
  h.y += 6
  for (const p of parrafos.length ? parrafos : ['']) {
    doc.font('Helvetica').fontSize(F)
    const lineas = []
    let actual = ''
    for (const palabra of p.split(/\s+/)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra
      if (doc.widthOfString(prueba) > W - 12 && actual) {
        lineas.push(actual)
        actual = palabra
      } else actual = prueba
    }
    lineas.push(actual)
    lineas.forEach((ln, i) => {
      if (h.y + 11 > h.FIN) {
        cerrarCuadro()
        h.pagina()
        iniCuadro = h.y
        h.y += 4
      }
      const ultima = i === lineas.length - 1
      h.txt(ln, L + 6, h.y, W - 12, { size: F, align: ultima ? 'left' : 'justify' })
      h.y += 11
    })
    h.y += 6
  }
  if (!parrafos.length) h.y += 30
  cerrarCuadro()
  // intervenciones
  h.ancla()
  renglonConBorde('INTERVENCIONES:', { bold: true })
  const intervenciones = lista(d.intervenciones)
  for (let i = 0; i < Math.max(continuo ? 1 : 4, intervenciones.length); i++) renglonConBorde(intervenciones[i]?.texto ?? '')
  h.y += 26

  // anexos y constancia
  h.ancla()
  h.necesita(80)
  titulo('ANEXOS:')
  h.y += 9
  h.celda(L, h.y, W, 17)
  h.txt(d.anexos ?? '', L + 5, h.y + 6, W - 10, { size: F, h: 11 })
  h.y += 30
  const mes = f.mes ? f.mes.charAt(0).toUpperCase() + f.mes.slice(1) : '________'
  const constancia = `Para mayor constancia se firma en el municipio de: ${limpio(d.municipio ?? '________')}${/cesar/i.test(d.municipio ?? '') ? '' : ' - Cesar'}, a los ${f.dia || '___'} días del mes de ${mes} de ${f.anio || '____'}.`
  h.txt(constancia, L, h.y, W, { size: F })
  h.y += h.alto(constancia, W, { size: F }) + 32

  // firmas: cinco cuadros «FUNCIONARIO SECRETARIA SALUD DPTAL»
  const funcionarios = (d.firmas?.funcionarios ?? []).filter((p, i) => !continuo || i === 0 || (p && (p.nombre || p.firma)))
  const filas = [['NOMBRE Y APELLIDO', 'nombre'], ['CARGO', 'cargo'], [' CORREO ELECTRONICO', 'correo'], ['TELEFONO - CELULAR', 'telefono'], ['FIRMA', 'firma']]
  const nF = continuo ? Math.max(1, funcionarios.length) : Math.max(5, funcionarios.length)
  for (let i = 0; i < nF; i++) {
    const p = funcionarios[i] ?? {}
    h.ancla('firmas')
    // el título nunca queda solo al final de la hoja: va con al menos su primer renglón
    if (h.y + 11 + ROW > h.FIN) h.pagina()
    titulo('FUNCIONARIO SECRETARIA SALUD DPTAL:')
    h.y += 11
    for (const [et, k] of filas) {
      if (h.y + ROW > h.FIN) h.pagina()
      h.celda(L, h.y, 146, ROW)
      h.celda(L + 146, h.y, W - 146, ROW)
      h.txt(et, L + 5, h.y + 6, 140, { size: F })
      if (k === 'firma') {
        const img = imagenDe(p.firma)
        if (img) doc.image(img, L + 150, h.y + 0.5, { fit: [180, ROW - 1], align: 'left', valign: 'center' })
      } else if (p[k]) h.txt(limpio(p[k]).toUpperCase(), L + 152, h.y + 6, W - 160, { size: F, h: ROW - 6 })
      h.y += ROW
    }
    h.y += 12
  }
  h.cerrar()
  return terminar(doc)
}
