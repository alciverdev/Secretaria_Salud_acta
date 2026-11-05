// Partes comunes de las ACTAS DE INSPECCIÓN SANITARIA CON ENFOQUE DE RIESGO (documents/*.xls comparten este esqueleto).
// Cada acta trae en su definición lo que cambia (textos, tipo de establecimiento, identificación, conceptos y rangos);
// aquí están las identificaciones con su diseño (filas tal como se imprimen) y la calificación.

// ---- identificación: filas del formato. x, we (ancho de la etiqueta) y wv (ancho de la casilla) en puntos desde el margen izquierdo
// de la hoja oficio; sin wv la casilla llega hasta el borde. «*» = campo obligatorio (como en el formato).
const c = (id, et, x, we, wv, extra = {}) => ({ t: 'campo', id, et, x, we, ...(wv ? { wv } : {}), ...extra })
const doc = (et, tipo, num, etNum = 'Número de documento') => ({ t: 'doc', et, tipo, num, etNum })
export { c as campoFila, doc as docFila }

const ESTABLECIMIENTO = [
  { c: [c('razonSocial', 'RAZÓN SOCIAL', 14, 120)] },
  { c: [c('nit', '*CÉDULA / NIT', 14, 120, 200), c('inscripcion', '*NÚMERO DE INSCRIPCIÓN', 340, 104)] },
  { c: [c('nombreComercial', '*NOMBRE COMERCIAL', 14, 150)] },
  { alta: true, c: [c('direccion', '*DIRECCIÓN', 14, 104, 216), c('matricula', 'MATRICULA MERCANTIL', 340, 104)] },
  { c: [c('departamento', '*DEPARTAMENTO', 14, 104, 200), c('municipio', '*MUNICIPIO', 340, 60)] },
  { t: 'zona' },
  { c: [c('telefonos', 'TELÉFONOS', 14, 90, 226), c('fax', 'FAX', 340, 34)] },
  { c: [c('correo', 'CORREO ELECTRÓNICO', 14, 140)] },
  { c: [c('propietario', 'NOMBRE DEL PROPIETARIO', 14, 170)] },
  doc('DOCUMENTO DE IDENTIFICACION', 'propietarioDocTipo', 'propietarioDoc'),
  { c: [c('representante', '*NOMBRE DEL REPRESENTANTE LEGAL', 14, 186)] },
  doc('*DOCUMENTO DE IDENTIFICACION', 'representanteDocTipo', 'representanteDoc', '*Número de documento'),
  { c: [c('direccionNotificacion', '*DIRECCIÓN DE NOTIFICACIÓN', 14, 150)] },
  { c: [c('departamentoNotificacion', '*DEPARTAMENTO', 14, 104, 200), c('municipioNotificacion', '*MUNICIPIO', 340, 60)] },
]
const HORARIO = { c: [c('horario', '*HORARIO Y DÍA DE FUNCIONAMIENTO', 14, 160, 156), c('trabajadores', '*NÚMERO DE TRABAJADORES', 340, 118)] }

export const FILAS = {
  establecimiento: [...ESTABLECIMIENTO, HORARIO],
  // almacenamiento temporal, entrega y servido: número de manipuladores en lugar de horario y trabajadores
  temporal: [...ESTABLECIMIENTO, { c: [c('manipuladores', '*NÚMERO DE MANIPULADORES DE ALIMENTOS', 14, 200, 120)] }],
  // expendios de carne: además, qué productos expende
  carne: [
    ...ESTABLECIMIENTO,
    HORARIO,
    { t: 'casillas', et: '*TIPO DE PRODUCTOS QUE EXPENDE:', id: 'productos', multiple: true, pre: 'CARNE', xPre: 224, opciones: ['Bovina', 'Porcina', 'Aves'], cajas: [310, 360, 405], oblig: false },
    { t: 'linea', et: 'Otras especies', id: 'otrasEspecies', x: 224, x1: 280, x2: 496 },
    { t: 'sino', et: 'OTRO TIPO DE PRODUCTOS:', id: 'otrosProductos', x: 202, cajas: [360, 392], ancho: 110, size: 6.5 },
  ],
  // venta en la vía pública: el puesto y su ubicación
  'via-publica': [
    { c: [c('nombre', 'NOMBRE', 14, 120)] },
    { h: 30, c: [c('direccion', '*DIRECCIÓN (solo para puesto fijos o estacionarios)', 14, 104, undefined, { oblig: false })] },
    { c: [c('departamento', '*DEPARTAMENTO', 24, 94, 200), c('municipio', '*MUNICIPIO', 340, 60)] },
    { h: 30, c: [c('ubicacionMovil', 'Ubicación del puesto móvil en el momento de la inspección y sitios que mas frecuenta', 14, 120, undefined, { oblig: false, chico: true })] },
    { c: [c('departamentoMovil', '*DEPARTAMENTO', 24, 94, 200, { oblig: false }), c('municipioMovil', '*MUNICIPIO', 340, 60, undefined, { oblig: false })] },
    { t: 'zona', cualAlto: 30 },
    { c: [c('propietario', '*NOMBRE DEL PROPIETARIO', 14, 170)] },
    doc('*DOCUMENTO DE IDENTIFICACION', 'propietarioDocTipo', 'propietarioDoc', '*Número de documento'),
    { c: [c('direccionNotificacion', '*DIRECCIÓN DE NOTIFICACIÓN', 14, 150)] },
    { c: [c('departamentoNotificacion', '*DEPARTAMENTO', 14, 104, 200), c('municipioNotificacion', '*MUNICIPIO', 340, 60)] },
    { h: 30, c: [c('horario', '*HORARIO Y DÍA DE FUNCIONAMIENTO', 12, 113, 142), c('trabajadores', '*NÚMERO DE TRABAJADORES', 280, 84, 94)] },
  ],
  // vehículos transportadores de carne y/o productos cárnicos comestibles
  'vehiculo-carne': [
    { c: [c('propietario', '*NOMBRE DEL PROPIETARIO', 14, 232)] },
    doc('*DOCUMENTO DE IDENTIFICACIÓN', 'propietarioDocTipo', 'propietarioDoc'),
    { c: [c('telefonos', 'TELÉFONO', 14, 70, 136), c('correo', 'CORREO ELECTRÓNICO', 230, 110)] },
    { c: [c('direccion', '*DIRECCIÓN DOMICILIO', 14, 112)] },
    { c: [c('municipio', '*MUNICIPIO DOMICILIO', 14, 112, 160), c('departamento', '*DEPARTAMENTO DOMICILIO', 304, 120)] },
    { c: [c('conductor', '*NOMBRE DEL CONDUCTOR', 14, 232)] },
    doc('*DOCUMENTO DE IDENTIFICACIÓN', 'conductorDocTipo', 'conductorDoc'),
    { c: [c('placa', '*PLACA DEL TRANSPORTE', 14, 200, 100), c('inscripcion', '*NÚMERO DE INSCRIPCIÓN', 330, 110)] },
    { t: 'casillas', et: '*UNIDAD DE TRANSPORTE:', id: 'unidad', opciones: ['TIPO FURGON', 'TIPO REMOLQUE', 'TIPO SEMIREMOLQUE'], cajas: [248, 331, 438], chico: true },
    { c: [c('placaRemolque', 'PLACA DEL REMOLQUE O SEMIREMOLQUE', 14, 200, 92)] },
    { t: 'sino', et: 'CUENTA CON AUTORIZACIÓN SANITARIA DE TRANSPORTE', id: 'autorizacion', cajas: [310, 355] },
    { h: 24, t: 'sino', et: '*CAJA, CONTENEDOR O CISTERNA, CON AISLAMIENTO TÉRMICO (ISOTERMO)', id: 'isotermo', cajas: [310, 378], ancho: 230, grande: true },
    { t: 'sino', et: '*CUENTA CON UNIDAD DE FRIO', id: 'unidadFrio', cajas: [215, 368] },
    { t: 'casillas', et: '*PRODUCTO QUE TRANSPORTA:', id: 'producto', multiple: true, opciones: ['POLLO', 'CERDO', 'BOVINO/BUFALINOS', 'PRODUCTOS CÁRNICOS COMESTIBLES (VISCERAS)'], cajas: [248, 310, 390, 550], chico: true },
    { t: 'casillas', id: 'producto', multiple: true, opciones: ['OTRA ESPECIE'], cajas: [248], cual: 'productoCual', chico: true, parte: true },
    { h: 26, c: [c('horario', '*HORARIO Y DÍAS DE OPERACIÓN', 14, 76, 156), c('trabajadores', '*NÚMERO DE TRABAJADORES (INCLUIDO CONDUCTOR Y AYUDANTE(S))', 330, 150, 46, { chico: true })] },
  ],
  // vehículos transportadores de alimentos
  'vehiculo-alimentos': [
    { c: [c('propietario', '*NOMBRE DEL PROPIETARIO', 14, 232)] },
    doc('*DOCUMENTO DE IDENTIFICACIÓN', 'propietarioDocTipo', 'propietarioDoc'),
    { c: [c('placa', '*PLACA DEL VEHÍCULO', 14, 140, 112), c('inscripcion', '*NÚMERO DE INSCRIPCIÓN', 300, 120)] },
    { c: [c('telefonos', 'TELÉFONOS', 14, 56, 236)] },
    { c: [c('correo', 'CORREO ELECTRÓNICO DEL PROPIETARIO', 14, 172)] },
    { c: [c('direccionNotificacion', '*DIRECCIÓN DE NOTIFICACIÓN', 14, 196)] },
    { c: [c('departamento', '*DEPARTAMENTO', 14, 76, 172), c('municipio', '*MUNICIPIO', 300, 60)] },
    { t: 'casillas', et: '*CLASE DEL VEHÍCULO:', id: 'clase', opciones: ['Camioneta', 'Camión', 'Moto', 'Otro'], cajas: [235, 273, 320, 353], cual: 'claseCual', chico: true },
    { c: [c('marca', '*MARCA', 14, 34, 160), c('modelo', '*MODELO', 230, 46, 64), c('color', '*COLOR', 360, 42)] },
    { c: [c('alimento', '*TIPO DE ALIMENTO TRANSPORTADO', 14, 206)] },
    { t: 'sino', et: 'SISTEMA DE REFRIGERACIÓN:', id: 'refrigeracion', cajas: [234, 272] },
    { h: 30, c: [c('horario', '*HORARIO Y DÍA DE FUNCIONAMIENTO', 30, 100, 160, { centro: true }), c('trabajadores', '*NÚMERO DE TRABAJADORES', 296, 76, 66, { centro: true })] },
  ],
}

/** Cómo se ve cada campo en la app (la etiqueta del formato pasada a minúsculas y lo que necesita cada uno). */
const EXTRA = {
  departamento: { inicial: 'Cesar' },
  departamentoNotificacion: { inicial: 'Cesar', etiqueta: 'Departamento (notificación)' },
  municipioNotificacion: { etiqueta: 'Municipio (notificación)', tipo: 'municipio', depto: 'departamentoNotificacion' },
  departamentoMovil: { inicial: 'Cesar', etiqueta: 'Departamento (puesto móvil)' },
  municipioMovil: { etiqueta: 'Municipio (puesto móvil)', tipo: 'municipio', depto: 'departamentoMovil' },
  // «Ajustes a las actas»: el municipio se elige de la lista del Cesar (si el departamento es otro, se escribe)
  municipio: { tipo: 'municipio', depto: 'departamento' },
  correo: { tipo: 'correo', ayuda: 'A este correo se envía el acta cuando la finalices.' },
  trabajadores: { tipo: 'numero' },
  manipuladores: { tipo: 'numero' },
  telefonos: { tipo: 'telefono' },
  // actas de Salud Ambiental (general y vivienda transitoria)
  correoRepresentante: { tipo: 'correo', etiqueta: 'Correo electrónico del representante' },
  direccionElectronica: { tipo: 'correo', etiqueta: 'Dirección de notificación electrónica' },
  ...Object.fromEntries(['trabajadoresAdmin', 'trabajadoresOperativos', 'afiliadosRiesgos', 'afiliadosSeguridad', 'habitaciones', 'salones', 'estructurasAcuaticas', 'restaurantes'].map((k) => [k, { tipo: 'numero' }])),
}
const SIGLAS = ['NIT', 'UPZ', 'ETS', 'C.C.', 'C.E.']
/** «*NÚMERO DE INSCRIPCIÓN» → «Número de inscripción» */
export function etiquetaUI(et) {
  let s = String(et).replace(/^\*/, '').replace(/:\s*$/, '').trim().toLowerCase()
  s = s.charAt(0).toUpperCase() + s.slice(1)
  for (const g of SIGLAS) s = s.replace(new RegExp(`\\b${g.replace(/\./g, '\\.').toLowerCase()}`, 'g'), g)
  return s
}
const obligatorio = (et, extra) => String(et ?? '').startsWith('*') && extra?.oblig !== false

export const ZONAS = ['Barrio', 'Vereda', 'Comuna', 'Localidad', 'Sector', 'Corregimiento', 'Caserío', 'UPZ']
export const TIPOS_DOC = ['C.C.', 'C.E.', 'NIT']

/** Las filas de identificación de un acta (sus propias o las de su variante). */
export const filasDe = (def) => (Array.isArray(def.identificacion?.filas) ? def.identificacion.filas : FILAS[def.identificacion?.filas ?? 'establecimiento'] ?? FILAS.establecimiento)

/** Los campos que se llenan en la app para la identificación de un acta (salen de las mismas filas del PDF). */
export function camposIdentificacion(def) {
  const campos = []
  const ya = new Set()
  const poner = (x) => {
    if (ya.has(x.id)) return
    ya.add(x.id)
    campos.push(x)
  }
  for (const f of filasDe(def)) {
    if (f.t === 'zona') {
      poner({ id: 'zona', etiqueta: 'Ubicación', tipo: 'opcion', opciones: [...ZONAS, 'Otro'] })
      poner({ id: 'zonaCual', etiqueta: 'Cuál', tipo: 'texto', si: { zona: 'Otro' } })
    } else if (f.t === 'doc') {
      const quien = f.tipo.replace(/DocTipo$/, '')
      const nombre = { propietario: 'del propietario', representante: 'del representante legal', conductor: 'del conductor', administrador: 'del administrador' }[quien] ?? ''
      poner({ id: f.tipo, etiqueta: `Tipo de documento ${nombre}`.trim(), tipo: 'opcion', opciones: TIPOS_DOC, obligatorio: obligatorio(f.et) })
      poner({ id: f.num, etiqueta: `Número de documento ${nombre}`.trim(), tipo: 'texto', obligatorio: obligatorio(f.et) || obligatorio(f.etNum) })
    } else if (f.t === 'casillas') {
      const previo = campos.find((x) => x.id === f.id)
      if (previo) previo.opciones.push(...f.opciones)
      else poner({ id: f.id, etiqueta: etiquetaUI(f.et) + (f.pre ? ` (${f.pre.toLowerCase()})` : ''), tipo: f.multiple ? 'casillas' : 'opcion', opciones: [...f.opciones], obligatorio: obligatorio(f.et, f) })
      if (f.cual) poner({ id: f.cual, etiqueta: 'Cuál', tipo: 'texto', si: { [f.id]: f.opciones[f.opciones.length - 1] } })
    } else if (f.t === 'linea') {
      poner({ id: f.id, etiqueta: etiquetaUI(f.et), tipo: 'texto' })
    } else if (f.t === 'sino') {
      poner({ id: f.id, etiqueta: etiquetaUI(f.et), tipo: 'sino', obligatorio: obligatorio(f.et) })
    } else {
      for (const x of f.c) poner({ id: x.id, etiqueta: etiquetaUI(x.et), tipo: 'texto', obligatorio: obligatorio(x.et, x), ...EXTRA[x.id], ...(x.ui ?? {}) })
    }
  }
  return campos
}

/** Compatibilidad: la identificación del establecimiento de siempre (campos de la app). */
export const IDENTIFICACION = camposIdentificacion({ identificacion: { filas: 'establecimiento' } })

export const CONCEPTOS_ULTIMA = ['FAVORABLE', 'FAVORABLE CON REQUERIMIENTOS', 'DESFAVORABLE']

export const MOTIVOS = [
  'PROGRAMACIÓN',
  'SOLICITUD DEL INTERESADO',
  'ASOCIADA A PETICIONES, QUEJAS Y RECLAMOS',
  'SOLICITUD OFICIAL',
  'EVENTO DE INTERÉS EN SALUD PÚBLICA',
  'SOLICITUD DE PRÁCTICA DE PRUEBAS/ PROCESOS SANCIONATORIOS ADMIN.',
  'OTRO',
]

export const LEYENDA = [
  ['Aceptable (A)', 'Marque con una X cuando el establecimiento cumple la totalidad de los requisitos descritos en el instructivo para el aspecto a evaluar'],
  ['Aceptable con Requerimiento (AR)', 'Marque con una X cuando el establecimiento cumple parcialmente los requisitos descritos en el instructivo para el aspecto a evaluar'],
  ['Inaceptable (I)', 'Marque con una X cuando el establecimiento no cumple ninguno de los requisitos descritos en el instructivo para el aspecto a evaluar'],
  ['No Aplica (NA)', 'Marque con una X la casilla "NA" en caso que el aspecto a verificar no se realice por parte del establecimiento y calificar como Aceptable (A). Justificar la razón del no aplica en el espacio de hallazgos.'],
  ['Crítico (C)', 'Marque con una X la casilla "C" cuando el incumplimiento del aspecto a verificar afecte la inocuidad de los alimentos y deba aplicar Medida Sanitaria de Seguridad que impida que el establecimiento continúe ejerciendo sus labores'],
]

export const REQUERIMIENTO_FIJO = 'Se debe ajustar el establecimiento a la normatividad sanitaria vigente corrigiendo los hallazgos registrados en la presente acta.'
export const NOTA_CRITICO =
  'En caso que uno o más de los aspectos a evaluar sea identificado como crítico y calificado como Inaceptable (I), independiente del porcentaje de cumplimiento obtenido, el CONCEPTO SANITARIO a emitir será DESFAVORABLE y se procederá a aplicar la MEDIDA SANITARIA DE SEGURIDAD respectiva.'
export const NIVELES = ['90-100%', '60 - 89,9%', '< 59,9%']

/**
 * Calificación del acta según su instructivo:
 *   A = puntaje completo · AR = puntaje de AR · I = 0 · NA (solo donde el formato trae la casilla) = se califica como A y se justifica
 *   % de cumplimiento = suma de lo obtenido (el puntaje máximo de todos los ítems suma 100)
 *   Concepto según los rangos del acta (la mayoría: ≥ 90 FAVORABLE · ≥ 60 FAVORABLE CON REQUERIMIENTOS · menor DESFAVORABLE;
 *   vehículos de carne: ≥ 80 FAVORABLE · menor DESFAVORABLE)
 *   Si algún ítem marcado como crítico (C) queda Inaceptable (I) → el último concepto (DESFAVORABLE), sin importar el porcentaje.
 * respuestas: { [codigoItem]: { cal: 'A'|'AR'|'I'|'NA', critico?: boolean, hallazgos?: string } }
 */
export function calificar(def, respuestas = {}) {
  let obtenido = 0
  let maximo = 0
  let sinCalificar = 0
  let criticoInaceptable = false
  const bloques = def.bloques.map((b) => {
    let ob = 0
    let mx = 0
    for (const it of b.items) {
      const r = respuestas[it.codigo] ?? {}
      mx += it.puntos.A
      if (!r.cal) sinCalificar++
      else if (r.cal === 'A' || r.cal === 'NA') ob += it.puntos.A
      else if (r.cal === 'AR' && it.puntos.AR != null) ob += it.puntos.AR
      if (r.cal === 'I' && r.critico) criticoInaceptable = true
    }
    obtenido += ob
    maximo += mx
    return { codigo: b.codigo, obtenido: redondear(ob), maximo: mx }
  })
  const porcentaje = maximo ? redondear((obtenido / maximo) * 100) : 0
  const conceptos = def.conceptos ?? ['FAVORABLE', 'FAVORABLE CON REQUERIMIENTOS', 'DESFAVORABLE']
  const umbrales = def.umbrales ?? [90, 60]
  const i = umbrales.findIndex((u) => porcentaje >= u)
  const concepto = criticoInaceptable ? conceptos[conceptos.length - 1] : conceptos[i < 0 ? conceptos.length - 1 : i]
  return { porcentaje, concepto, criticoInaceptable, sinCalificar, bloques, total: def.bloques.reduce((n, b) => n + b.items.length, 0) }
}

const redondear = (n) => Math.round(n * 10) / 10
