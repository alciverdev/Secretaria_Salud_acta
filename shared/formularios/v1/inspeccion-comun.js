// Partes comunes de las ACTAS DE INSPECCIÓN SANITARIA CON ENFOQUE DE RIESGO (todas las de documents/*.xls comparten este esqueleto).

/** Identificación del establecimiento, en el orden del formato. */
export const IDENTIFICACION = [
  { id: 'razonSocial', etiqueta: 'Razón social', tipo: 'texto' },
  { id: 'nit', etiqueta: 'Cédula / NIT', tipo: 'texto', obligatorio: true },
  { id: 'inscripcion', etiqueta: 'Número de inscripción', tipo: 'texto', obligatorio: true },
  { id: 'nombreComercial', etiqueta: 'Nombre comercial', tipo: 'texto', obligatorio: true },
  { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
  { id: 'matricula', etiqueta: 'Matrícula mercantil', tipo: 'texto' },
  { id: 'departamento', etiqueta: 'Departamento', tipo: 'texto', obligatorio: true, inicial: 'Cesar' },
  { id: 'municipio', etiqueta: 'Municipio', tipo: 'texto', obligatorio: true },
  { id: 'zona', etiqueta: 'Ubicación', tipo: 'opcion', opciones: ['Barrio', 'Vereda', 'Comuna', 'Localidad', 'Sector', 'Corregimiento', 'Caserío', 'UPZ', 'Otro'] },
  { id: 'zonaCual', etiqueta: 'Cuál', tipo: 'texto', si: { zona: 'Otro' } },
  { id: 'telefonos', etiqueta: 'Teléfonos', tipo: 'texto' },
  { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
  { id: 'correo', etiqueta: 'Correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía el acta cuando la finalices.' },
  { id: 'propietario', etiqueta: 'Nombre del propietario', tipo: 'texto' },
  { id: 'propietarioDocTipo', etiqueta: 'Documento del propietario', tipo: 'opcion', opciones: ['C.C.', 'C.E.', 'NIT'] },
  { id: 'propietarioDoc', etiqueta: 'Número de documento del propietario', tipo: 'texto' },
  { id: 'representante', etiqueta: 'Nombre del representante legal', tipo: 'texto', obligatorio: true },
  { id: 'representanteDocTipo', etiqueta: 'Documento del representante legal', tipo: 'opcion', opciones: ['C.C.', 'C.E.', 'NIT'], obligatorio: true },
  { id: 'representanteDoc', etiqueta: 'Número de documento del representante', tipo: 'texto', obligatorio: true },
  { id: 'direccionNotificacion', etiqueta: 'Dirección de notificación', tipo: 'texto', obligatorio: true },
  { id: 'departamentoNotificacion', etiqueta: 'Departamento (notificación)', tipo: 'texto', obligatorio: true, inicial: 'Cesar' },
  { id: 'municipioNotificacion', etiqueta: 'Municipio (notificación)', tipo: 'texto', obligatorio: true },
  { id: 'horario', etiqueta: 'Horario y día de funcionamiento', tipo: 'texto', obligatorio: true },
  { id: 'trabajadores', etiqueta: 'Número de trabajadores', tipo: 'numero', obligatorio: true },
]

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
 * Calificación del acta según el instructivo:
 *   A = puntaje completo · AR = puntaje de AR · I = 0 · NA = se califica como A (y se justifica en hallazgos)
 *   % de cumplimiento = suma de lo obtenido (el puntaje máximo de todos los ítems suma 100)
 *   Concepto: ≥ 90 FAVORABLE · ≥ 60 FAVORABLE CON REQUERIMIENTOS · menor DESFAVORABLE
 *   Si algún ítem marcado como crítico (C) queda Inaceptable (I) → DESFAVORABLE, sin importar el porcentaje, y se aplica medida sanitaria.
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
  const concepto = criticoInaceptable ? conceptos[2] : porcentaje >= 90 ? conceptos[0] : porcentaje >= 60 ? conceptos[1] : conceptos[2]
  return { porcentaje, concepto, criticoInaceptable, sinCalificar, bloques, total: def.bloques.reduce((n, b) => n + b.items.length, 0) }
}

const redondear = (n) => Math.round(n * 10) / 10
