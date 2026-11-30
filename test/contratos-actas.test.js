import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarActa, calcularFin, camposActaVacios, diasDePeriodo, dineroCentavos, legibilidadActa, textoDePaginas, validarActa, verificarActa } from '../shared/contratos/index.js'

// NOVEDAD:contratos-actas-inicio — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contrato 2026029001): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-inicio-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: path.join(dir, 'correos.json'),
  DATABASE_URL: '',
})

// ---------- un acta inventada con la estructura real del Formato No. 1088 ----------
// estilo 'celdas': una celda por línea (etiqueta, luego valor, como lo da PyMuPDF); 'pdfjs': etiqueta y valor en la misma línea y la cabecera con letras
// sueltas (como lo da pdfjs con textoDePaginas); 'plano': todo en una sola línea.
const espaciar = (s) => [...s].join(' ')
const CRONO = [
  [1, '28/02/2026', 'DEL 02/02/2026 AL 28/02/2026', 900000],
  [2, '30/03/2026', 'MARZO DE 2026', 1000000],
  [3, '30/04/2026', 'ABRIL DE 2026', 1000000],
  [4, '30/05/2026', 'MAYO DE 2026', 1000000],
  [5, '30/06/2026', 'JUNIO DE 2026', 1000000],
  [6, '30/07/2026', 'JULIO DE 2026', 1000000],
  [7, '30/08/2026', 'AGOSTO DE 2026', 1000000],
  [8, '30/09/2026', 'SEPTIEMBRE DE 2026', 1000000],
  [9, '3/10/2026', 'DEL 01/10/2026 AL 03/10/2026', 100000],
]
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
function acta({ estilo = 'celdas', numActa = 'AIC-SSA-9001-2026', numero = '2026029001', cedula = '1000000001', nombre = 'PRUEBA UNO PRUEBA DOS', valor = 8000000, cdp = '123', cronograma = CRONO, total = null, fin = 'queda como fecha de finalización el día 3 del mes de octubre del año 2026', supervisor = true, plazo = '8 MESES Y 0 DÍAS', inicio = 'El día 2 de febrero de 2026', vigencia = '30/01/2026 AL 31/03/2027', sinCronograma = false } = {}) {
  const p = estilo === 'pdfjs'
  const una = (...c) => (p ? c.join(' ') : c.join('\n'))
  const par = (e, v) => una(e, v)
  const cab = (n) => (p
    ? `Documento No. ${numActa}\nGOBERNACIÓN DEL CESAR\nACTA DE INICIO\nPágina ${n} de 2\n${espaciar('Impreso por PERSONA INVENTADA el día: 2 de febrero de 2026')}\n${espaciar('Dirección: Calle 1 # 2 - 3 - Código postal: 000000')}\n${espaciar('Líneas de Atención a la Ciudadanía: 01-8000-000-000 / 0000000')}\n${espaciar('Valledupar - Cesar - Colombia')}\n${espaciar('Formato No. 1088 | Sircc II V1.0 ® Todos los derechos reservados.')}`
    : `Documento No. ${numActa}\nGOBERNACIÓN DEL CESAR\nACTA DE INICIO\n \nPágina ${n} de 2\nImpreso por PERSONA INVENTADA el día: 2 de febrero de 2026\nDirección: Calle 1 # 2 - 3 - Código postal: 000000\nLíneas de Atención a la Ciudadanía: 01-8000-000-000 / 0000000\nValledupar - Cesar - Colombia\nFormato No. 1088 | Sircc II V1.0 ® Todos los derechos reservados.`)
  const suma = cronograma.reduce((a, f) => a + f[3], 0)
  const filas = cronograma.map(([i, f, d, v]) => (p ? `${i} ${f} INFORME DE ACTIVIDAD CORRESPONDIENTE AL PERIODO\n${d} ${pesos(v)}` : `${i}\n${f}\nINFORME DE ACTIVIDAD CORRESPONDIENTE AL PERIODO\n${d}\n${pesos(v)}`)).join('\n')
  const t = [
    cab(1),
    '1. DATOS GENERALES DEL CONTRATO',
    par('MODALIDAD DE CONTRATACIÓN', 'CONTRATACIÓN DIRECTA'),
    par('TIPO DE CONTRATACIÓN', 'PRESTACION DE SERVICIOS'),
    par('JUSTIFICACIÓN DE CONTRATACIÓN', 'SERVICIOS PROFESIONALES Y APOYO A LA GESTIÓN'),
    par('NO. DEL PROCESO DE SELECCIÓN', 'CD-SSA-9999-2026'),
    par('NÚMERO DEL CONTRATO/CONVENIO', numero),
    par('NÚMERO DEL CONTRATO SECOP II', 'CO1.PCCNTR.1000001'),
    par('FECHA DE SUSCRIPCIÓN DEL CONTRATO', '29 DE ENERO DE 2026'),
    'OBJETO DEL CONTRATO\nPRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE INGENIERIA, NUCLEO\nBASICO DEL CONOCIMIENTO DE INGENIERIA DE SISTEMAS, PARA ASISTIR EN LOS PROCESOS DEL\nCOMPONENTE DE SALUD AMBIENTAL DE LA SECRETARÍA DE SALUD DEL DEPARTAMENTO DEL CESAR,\nVIGENCIA 2026',
    par('CONTRATISTA', nombre),
    par('IDENTIFICACIÓN DEL CONTRATISTA', cedula),
    par('REPRESENTANTE LEGAL', 'N/A'),
    par('IDENTIFICACIÓN DEL REPRESENTANTE LEGAL', 'N/A'),
    par('VALOR DEL CONTRATO', pesos(valor)),
    par('ANTICIPO (0%) VALOR DEL CONTRATO', '$ 0,00'),
    'FORMA DE PAGO O DESEMBOLSOS\nEL DEPARTAMENTO PAGARÁ EL VALOR DEL CONTRATO DE LA SIGUIENTE FORMA: MENSUALIDADES\nCUMPLIDAS, EQUIVALENTES A LA SUMA DE UN MILLÓN DE PESOS ($1.000.000 M/CTE). POR MES DE PRESTACIÓN DE\nSERVICIO, Y EL VALOR RESTANTE SE PAGARÁ DE ACUERDO CON LA FRACCIÓN DEL MES EJECUTADO. PARAGRAFO\nPRIMERO: PARA ESTABLECER LA PROPORCIÓN O FRACCIÓN, EL VALOR DE LA MENSUALIDAD SE DIVIDIRÁ\nPOR TREINTA (30) DÍAS Y SE MULTIPLICARÁ POR LOS DÍAS CALENDARIO OBJETO DEL FRACCIONAMIENTO.',
    par('PLAZO', plazo),
    'INTERVENTOR',
    par('IDENTIFICACIÓN INTERVENTOR', 'N/A'),
    par('NOMBRE DEL INTERVENTOR', 'N/A'),
    par('FECHA DE DESIGNACIÓN', 'N/A'),
    'SUPERVISORES DEL CONTRATO',
    una('IDENTIFICACIÓN', 'NOMBRE', 'FECHA DESIGNACIÓN'),
    supervisor ? una('2000000002', 'PERSONA SUPERVISORA INVENTADA', '2 DE FEBRERO DE 2026') : '',
    '2. DATOS FINANCIEROS',
    'CERTIFICADO(S) DE DISPONIBILIDAD PRESUPUESTAL - CDP',
    una('N°', cdp, 'VALOR', '$ 10.000.000,00', 'FECHA', '20 DE ENERO DE 2026'),
    'REGISTRO(S) PRESUPUESTAL(ES) - RP',
    una('N°', '456', 'VALOR', '$ 8.000.000,00', 'FECHA', '30 DE ENERO DE 2026'),
    par('RUBRO(S) PRESUPUESTAL(ES) AFECTADO(S)', '05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 - TALENTO HUMANO'),
    '3. PAGOS DE IMPUESTOS REALIZADOS POR EL CONTRATISTA',
    p ? 'IMPUESTO VALOR BASE TARIFA VALOR NÚMERO\nLIQUIDACIÓN\nFECHA DE\nPAGO' : 'IMPUESTO\nVALOR BASE\nTARIFA\nVALOR\nNÚMERO\nLIQUIDACIÓN\nFECHA DE\nPAGO',
    una('ESTAMPILLA PRO-\nDEPARTAMENTAL', '$ 8.000.000,00', '1,0 %', '$ 80.000,00', '32600000001', '-'),
    cab(2),
    una('ESTAMPILLA PRO-CULTURA', '$ 8.000.000,00', '1,5 %', '$ 120.000,00', '32600000001', '30/01/2026'),
    '4. GARANTÍAS CONSTITUIDAS POR EL CONTRATISTA (SOLICITADAS EN EL CONTRATO)',
    p ? 'ASEGURADORA N° DE POLIZA AMPARO VALOR\nASEGURADO VIGENCIA\nNÚMERO\nDOCUMENTO\nSOPORTE' : 'ASEGURADORA\nN° DE POLIZA\nAMPARO\nVALOR\nASEGURADO\nVIGENCIA\nNÚMERO\nDOCUMENTO\nSOPORTE',
    una('SEGUROS DEL\nESTADO S.A.', '00-00-000000001', 'CUMPLIMIENTO', '$ 800.000,50', vigencia, '2026029001'),
    'APROBACIÓN DE GARANTÍAS - RESOLUCIÓN Y\nFECHA\nCO1.WRT.1000002 DEL 2 DE\nFEBRERO DE 2026',
    `${inicio}, se reunieron ${nombre}, en su calidad de contratista y PERSONA SUPERVISORA INVENTADA en calidad de supervisor(es) con el fin de iniciar el contrato anteriormente citado y dejar constancia\nde los siguientes hechos.\n1. Que el contratista aportó los documentos que acreditan que se encuentra a PAZ Y SALVO por concepto del pago de aportes.\n2. Que como el plazo de ejecución del contrato es de ${plazo.toLowerCase()} y la fecha de inicio es la arriba\nmencionada, ${fin}.\n3. Que el Contratista se compromete a cumplir con sus obligaciones legales y contractuales.`,
    sinCronograma ? '' : '5. CRONOGRAMA DE ENTREGAS',
    sinCronograma ? '' : una('ITEM', 'FECHA', 'DESCRIPCIÓN', 'VALOR'),
    sinCronograma ? '' : filas,
    sinCronograma ? '' : una('TOTAL', pesos(total ?? suma)),
    'Para constancia de lo anterior, se firma el presente documento bajo la responsabilidad expresa de los que intervienen en\nella.',
    `FIRMADO ELECTRÓNICAMENTE EN SIRCC II\n#FE000000001\n \n${nombre}\nCONTRATISTA`,
    'FIRMADO ELECTRÓNICAMENTE EN SIRCC II\n#FE000000002\n \nPERSONA SUPERVISORA INVENTADA\nSUPERVISOR\nPROFESIONAL ESPECIALIZADO',
  ].filter((x) => x !== '').join('\n')
  return estilo === 'plano' ? t.replace(/\n/g, ' ') : t
}

// ---------- el analizador ----------
test('el analizador lee un acta con una celda por línea: cada dato separado y verificado', () => {
  const r = analizarActa(acta())
  assert.equal(r.ok, true, JSON.stringify(r.advertencias))
  assert.equal(r.ilegible, false)
  const c = r.campos
  assert.equal(c.numeroActa, 'AIC-SSA-9001-2026')
  assert.equal(c.formato, '1088')
  assert.equal(c.modalidad, 'CONTRATACIÓN DIRECTA')
  assert.equal(c.tipoContratacion, 'PRESTACION DE SERVICIOS')
  assert.equal(c.justificacion, 'SERVICIOS PROFESIONALES Y APOYO A LA GESTIÓN')
  assert.equal(c.numeroProceso, 'CD-SSA-9999-2026')
  assert.equal(c.numeroContrato, '2026029001')
  assert.equal(c.numeroContratoSecop, 'CO1.PCCNTR.1000001')
  assert.equal(c.fechaSuscripcion, '2026-01-29')
  assert.match(c.objeto, /^PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA/)
  assert.match(c.objeto, /VIGENCIA 2026$/)
  assert.equal(c.contratista, 'PRUEBA UNO PRUEBA DOS')
  assert.equal(c.identificacionContratista, '1000000001')
  assert.equal(c.representanteLegal, '') // N/A
  assert.equal(c.valorContrato, 8000000)
  assert.equal(c.anticipo, 0)
  assert.match(c.formaPago, /^EL DEPARTAMENTO PAGARÁ EL VALOR DEL CONTRATO/)
  assert.equal(c.plazoMeses, 8)
  assert.equal(c.plazoDias, 0)
  assert.equal(c.interventor, '')
  assert.deepEqual(c.supervisores, [{ identificacion: '2000000002', nombre: 'PERSONA SUPERVISORA INVENTADA', fechaDesignacion: '2026-02-02' }])
  assert.deepEqual(c.cdp, { numero: '123', valor: 10000000, fecha: '2026-01-20' })
  assert.deepEqual(c.rp, { numero: '456', valor: 8000000, fecha: '2026-01-30' })
  assert.equal(c.rubro, '05-3.8.1.1.1.1-2.3.2.02.02.009.41-20')
  assert.equal(c.concepto, 'TALENTO HUMANO')
  // impuestos: el nombre partido en dos líneas se junta; la fecha de pago «-» es nula; una fila cruza la cabecera de la página 2
  assert.deepEqual(c.impuestos, [
    { nombre: 'ESTAMPILLA PRO-DEPARTAMENTAL', valorBase: 8000000, tarifa: 1, valor: 80000, numeroLiquidacion: '32600000001', fechaPago: null },
    { nombre: 'ESTAMPILLA PRO-CULTURA', valorBase: 8000000, tarifa: 1.5, valor: 120000, numeroLiquidacion: '32600000001', fechaPago: '2026-01-30' },
  ])
  // garantías: el valor asegurado va en CENTAVOS
  assert.deepEqual(c.garantias, [{ aseguradora: 'SEGUROS DEL ESTADO S.A.', numeroPoliza: '00-00-000000001', amparo: 'CUMPLIMIENTO', valorAsegurado: 80000050, vigenciaDesde: '2026-01-30', vigenciaHasta: '2027-03-31', numeroDocumentoSoporte: '2026029001', aprobacion: 'CO1.WRT.1000002', fechaAprobacion: '2026-02-02' }])
  assert.equal(c.fechaInicio, '2026-02-02')
  assert.equal(c.fechaFin, '2026-10-03')
  assert.equal(c.supervisorFirma, 'PERSONA SUPERVISORA INVENTADA')
  assert.equal(c.numeroFirmaContratista, '#FE000000001')
  assert.equal(c.numeroFirmaSupervisor, '#FE000000002')
  assert.equal(c.cronograma.length, 9)
  assert.deepEqual(c.cronograma[0], { item: 1, fecha: '2026-02-28', descripcion: 'INFORME DE ACTIVIDAD CORRESPONDIENTE AL PERIODO DEL 02/02/2026 AL 28/02/2026', desde: '2026-02-02', hasta: '2026-02-28', valor: 900000 })
  assert.deepEqual([c.cronograma[1].desde, c.cronograma[1].hasta], ['2026-03-01', '2026-03-31']) // «MARZO DE 2026»
  assert.deepEqual([c.cronograma[8].fecha, c.cronograma[8].desde, c.cronograma[8].hasta, c.cronograma[8].valor], ['2026-10-03', '2026-10-01', '2026-10-03', 100000])
  assert.equal(c.totalCronograma, 8000000)
  // un acta completa y coherente no trae ninguna advertencia
  assert.deepEqual(r.advertencias, [])
  assert.deepEqual(verificarActa(c, { numeroContrato: '2026029001', numeroDocumento: '1000000001', valorTotal: 8000000, mensualidad: 1000000, cdpNumero: '123', plazoMeses: 8, plazoDias: 0 }), [])
})

test('el analizador da lo mismo con la cabecera de letras sueltas de pdfjs, con todo en una línea y con textoDePaginas', () => {
  const a = analizarActa(acta())
  const b = analizarActa(acta({ estilo: 'pdfjs' }))
  const c = analizarActa(acta({ estilo: 'plano' }))
  assert.equal(b.ok, true, JSON.stringify(b.motivo))
  assert.equal(c.ok, true)
  assert.deepEqual(b.campos, a.campos)
  assert.deepEqual(c.campos, a.campos)
  assert.deepEqual(b.advertencias, [])
  // con espacios y saltos de más, y con espacios raros
  const raro = analizarActa(acta().replace(/\n/g, '\r\n  ').replace(/ /g, ' '))
  assert.deepEqual(raro.campos, a.campos)
  // el texto que arma textoDePaginas a partir de los items de pdfjs (una cadena por trozo, hasEOL al final de cada línea)
  const items = acta({ estilo: 'pdfjs' }).split('\n').map((l) => ({ str: l, hasEOL: true }))
  const d = analizarActa(textoDePaginas([items.slice(0, 40), items.slice(40)]))
  assert.deepEqual(d.campos, a.campos)
  // «fecha de finalización» y «fecha de inicio» en otra redacción del acta
  assert.equal(analizarActa(acta({ fin: 'queda como fecha de finalización el día 3 de octubre de 2026' })).campos.fechaFin, '2026-10-03')
  // el número de contrato con espacios
  assert.equal(analizarActa(acta({ numero: '2026 02 9001' })).campos.numeroContrato, '2026029001')
})

test('lo que no se halla queda vacío con su advertencia: nunca se adivina', () => {
  const sinFin = analizarActa(acta({ fin: 'queda como fecha de terminación según el contrato' }))
  assert.equal(sinFin.campos.fechaFin, '')
  assert.ok(sinFin.advertencias.some((a) => a.campo === 'fechaFin' && a.nivel === 'error'))
  const sinInicio = analizarActa(acta({ inicio: 'Hoy' }))
  assert.equal(sinInicio.campos.fechaInicio, '')
  assert.ok(sinInicio.advertencias.some((a) => a.campo === 'fechaInicio' && a.nivel === 'error'))
  const sinSup = analizarActa(acta({ supervisor: false }))
  assert.deepEqual(sinSup.campos.supervisores, [])
  assert.ok(sinSup.advertencias.some((a) => a.campo === 'supervisores' && a.nivel === 'revisar'))
  const sinCrono = analizarActa(acta({ sinCronograma: true }))
  assert.deepEqual(sinCrono.campos.cronograma, [])
  assert.ok(sinCrono.advertencias.some((a) => a.campo === 'cronograma' && a.nivel === 'error'))
  const sinCedula = analizarActa(acta().replace('IDENTIFICACIÓN DEL CONTRATISTA\n1000000001', 'IDENTIFICACIÓN DEL CONTRATISTA\nSIN DATO'))
  assert.equal(sinCedula.campos.identificacionContratista, '')
  assert.ok(sinCedula.advertencias.some((a) => a.campo === 'identificacionContratista' && a.nivel === 'error'))
  // un periodo que no se entiende queda vacío y avisado
  const raroP = analizarActa(acta().replace('MARZO DE 2026', 'EL MES QUE SIGUE'))
  assert.equal(raroP.campos.cronograma[1].desde, '')
  assert.ok(raroP.advertencias.some((a) => a.campo === 'cronograma' && /pago 2/.test(a.mensaje)))
  // otro formato: avisa
  assert.ok(analizarActa(acta().replace('Formato No. 1088', 'Formato No. 2000')).advertencias.some((a) => a.campo === 'formato'))
})

test('texto ilegible, partido en letras, que no es un acta o entradas raras: responde sin lanzar', () => {
  const MENSAJE = 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.'
  for (const t of ['', '   ', 'x', 'abc def', String.fromCharCode(0xfffd).repeat(2000), 'qzx wvk jjh '.repeat(400), String.fromCharCode(0xe000, 0xe001, 0xe002).repeat(500), 'ÿþ¢£¤¥¦§¨© ªÆÐ'.repeat(200)]) {
    const r = analizarActa(t)
    assert.equal(r.ok, false)
    assert.equal(r.ilegible, true, `«${t.slice(0, 20)}»`)
    assert.equal(r.motivo, MENSAJE)
  }
  // la variante con la capa de texto codificada: letras que no forman palabras en español
  const cifrado = acta().replace(/[A-Za-zÁÉÍÓÚÑ]/g, (c) => String.fromCharCode(((c.charCodeAt(0) * 7) % 90) + 33))
  const cif = analizarActa(cifrado)
  assert.equal(cif.ok, false)
  assert.equal(cif.ilegible, true)
  assert.equal(cif.motivo, MENSAJE)
  assert.equal(legibilidadActa(cifrado), 'ilegible')
  assert.equal(legibilidadActa(acta({ estilo: 'pdfjs' })), null) // la cabecera espaciada de cada página NO la vuelve «partida»
  // todo partido en letras sueltas
  const partido = analizarActa(acta().replace(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g, (c) => `${c} `))
  assert.equal(partido.ok, false)
  assert.equal(partido.fragmentado, true)
  // legible pero no es un acta
  const otro = analizarActa('El presente documento trata de otra cosa y de los asuntos que el área de la entidad debe revisar para el año, en el cual se indica que la persona debe presentar los informes. '.repeat(10))
  assert.equal(otro.ok, false)
  assert.equal(otro.ilegible, false)
  // un contrato (no un acta) tampoco lo es
  assert.equal(analizarActa('ANEXO AL CONTRATO ELECTRÓNICO Cláusula 1 – Objeto del Contrato de la entidad con el contratista para el área de la entidad '.repeat(10)).ok, false)
  for (const x of [null, undefined, 42, {}, [], { toString() { throw new Error('no') } }]) assert.doesNotThrow(() => analizarActa(x))
})

test('ReDoS: 200 KB de basura o de texto hostil se analizan en menos de 200 ms', () => {
  const base = acta()
  const CAB = 'ACTA DE INICIO 1. DATOS GENERALES DEL CONTRATO '
  const hostiles = {
    a: 'a'.repeat(200000),
    espacios: ' '.repeat(200000),
    documentos: 'Documento No. AB-CD-1-2026 GOBERNACIÓN DEL CESAR ACTA DE INICIO Página 1 de 2 '.repeat(2600),
    impresos: 'Impreso por '.repeat(16000),
    espaciadas: `${'a b c d e f g h i j\n'.repeat(10000)}`,
    cronos: '1 1/1/2026 '.repeat(18000),
    dinero: '$ '.repeat(100000),
    impuestos: `3. PAGOS DE IMPUESTOS fecha de pago ${'ESTAMPILLA $ 1 1 % $ '.repeat(8000)}`,
    garantias: `4. GARANTÍAS CONSTITUIDAS documento soporte ${'AAA A1234 A1234 AAA '.repeat(8000)}`,
    garantias2: `4. GARANTÍAS CONSTITUIDAS documento soporte ${'SEGUROS DEL ESTADO 12-34-56 CUMPLIMIENTO '.repeat(5000)}`,
    supervisores: `SUPERVISORES DEL CONTRATO fecha designación ${'12345 NOMBRE '.repeat(15000)}`,
    firmas: 'FIRMADO ELECTRÓNICAMENTE EN SIRCC II #FE1 '.repeat(5000),
    cdp: 'CERTIFICADO(S) DE DISPONIBILIDAD PRESUPUESTAL - CDP N° 1 VALOR $ '.repeat(3000),
    rubros: 'RUBRO(S) PRESUPUESTAL(ES) AFECTADO(S) 05 - '.repeat(5000),
    // con la cabecera de un acta de verdad, para que se recorran todas las secciones
    sImpuestos: `${CAB}3. PAGOS DE IMPUESTOS fecha de pago ${'ESTAMPILLA $ 1 1 % $ '.repeat(8000)}`,
    sGarantias: `${CAB}4. GARANTÍAS CONSTITUIDAS documento soporte ${'AAA A1234 A1234 AAA '.repeat(8000)}`,
    sGarantias2: `${CAB}4. GARANTÍAS CONSTITUIDAS documento soporte ${('SEGUROS '.repeat(12) + '1234 ').repeat(2000)}`,
    sSupervisores: `${CAB}SUPERVISORES DEL CONTRATO fecha designación ${'12345 NOMBRE '.repeat(15000)}`,
    sCronograma: `${CAB}5. CRONOGRAMA DE ENTREGAS item fecha descripcion valor ${'1 1/1/2026 AAAA '.repeat(12000)}`,
    sObjeto: `${CAB}${'objeto del contrato contratista '.repeat(6000)}`,
    sValor: `${CAB}${'valor del contrato anticipo (1%) valor del contrato '.repeat(4000)}`,
    palabras: 'de la el en del y los que por para con '.repeat(5000),
    mezcla: `${base}${'Dirección: Teléfono: Correo electrónico '.repeat(4000)}${'5. CRONOGRAMA DE ENTREGAS '.repeat(3000)}`,
    relleno: `${'de la el en del y '.repeat(5000)}${base}${'1 2/3/2026 de la 2 3/4/2026 el $ 5 '.repeat(5000)}`,
  }
  for (const [nombre, t] of Object.entries(hostiles)) {
    const ini = performance.now()
    assert.doesNotThrow(() => analizarActa(t), nombre)
    const ms = performance.now() - ini
    assert.ok(ms < 200, `${nombre}: ${Math.round(ms)} ms`)
  }
  const ini = performance.now()
  analizarActa(`${base}${'de '.repeat(400000)}`)
  assert.ok(performance.now() - ini < 200)
  // las listas tienen tope aunque el texto traiga más: 100 pagos → 60
  const mucho = analizarActa(acta({ cronograma: Array.from({ length: 100 }, (_, i) => [i + 1, '30/03/2026', 'MARZO DE 2026', 1000]) }))
  assert.equal(mucho.campos.cronograma.length, 60)
})

test('utilidades: dinero en centavos, fecha de fin con la regla de 30 días y días de un periodo', () => {
  assert.equal(dineroCentavos('$ 3.089.340,80'), 308934080)
  assert.equal(dineroCentavos('$ 800.000,50'), 80000050)
  assert.equal(dineroCentavos('$ 0,00'), 0)
  assert.equal(dineroCentavos('nada'), null)
  // 2 de febrero + 8 meses: 27 días de febrero (28 menos 1), 7 meses de 30 y 3 días → 3 de octubre
  assert.equal(calcularFin('2026-02-02', 8, 0), '2026-10-03')
  assert.equal(calcularFin('2026-02-01', 8, 0), '2026-09-30') // día 1: el mes entero cuenta 30
  assert.equal(calcularFin('2026-03-15', 1, 0), '2026-04-13')
  assert.equal(calcularFin('2026-01-01', 1, 0), '2026-01-30')
  assert.equal(calcularFin('2026-05-10', 0, 20), '2026-05-29')
  assert.equal(calcularFin('2026-05-10', 0, 0), '')
  assert.equal(calcularFin('hola', 1, 0), '')
  assert.equal(diasDePeriodo('2026-02-02', '2026-02-28'), 27)
  assert.equal(diasDePeriodo('2026-03-01', '2026-03-31'), 30)
  assert.equal(diasDePeriodo('2026-02-01', '2026-02-28'), 30)
  assert.equal(diasDePeriodo('2026-10-01', '2026-10-03'), 3)
  assert.equal(diasDePeriodo('2026-02-01', '2026-03-05'), null)
})

// ---------- verificaciones (una por una) ----------
const CONT = { numeroContrato: '2026029001', numeroDocumento: '1000000001', valorTotal: 8000000, mensualidad: 1000000, cdpNumero: '123', plazoMeses: 8, plazoDias: 0 }
const buena = () => structuredClone(analizarActa(acta()).campos)
const hay = (adv, campo, nivel, re) => adv.some((a) => a.campo === campo && a.nivel === nivel && (!re || re.test(a.mensaje)))
test('verificaciones: contrato cargado, cédula, valor, CDP, fechas, plazo, cronograma, supervisor, acta repetida y garantía', () => {
  assert.ok(hay(verificarActa(buena(), null), 'numeroContrato', 'error', /Carga primero el contrato 2026029001/))
  assert.ok(hay(verificarActa(buena(), { ...CONT, numeroDocumento: '1000000009' }), 'identificacionContratista', 'error'))
  assert.ok(hay(verificarActa(buena(), { ...CONT, valorTotal: 9000000 }), 'valorContrato', 'revisar'))
  assert.ok(hay(verificarActa(buena(), { ...CONT, cdpNumero: '999' }), 'cdp', 'revisar'))
  assert.equal(verificarActa(buena(), { ...CONT, cdpNumero: '' }).some((a) => a.campo === 'cdp'), false) // si el contrato no cita CDP no hay con qué comparar
  // fechas en orden
  const a1 = buena()
  a1.fechaFin = '2026-01-15'
  assert.ok(hay(verificarActa(a1, CONT), 'fechaFin', 'error', /anterior a la de inicio/))
  const a2 = buena()
  a2.fechaInicio = '2026-01-20'
  assert.ok(hay(verificarActa(a2, CONT), 'fechaInicio', 'error', /anterior a la de suscripción/))
  // plazo contra fin (regla de 30 días): solo avisa y NO corrige
  const a3 = buena()
  a3.fechaFin = '2026-10-10'
  const v3 = verificarActa(a3, CONT)
  assert.ok(hay(v3, 'fechaFin', 'revisar', /el acta manda/i))
  assert.equal(a3.fechaFin, '2026-10-10')
  assert.ok(hay(verificarActa({ ...buena(), plazoMeses: 7 }, CONT), 'plazoMeses', 'revisar')) // el plazo del acta no es el del contrato
  // suma del cronograma = valor del contrato
  const a4 = buena()
  a4.cronograma[2].valor = 1000001
  assert.ok(hay(verificarActa(a4, CONT), 'cronograma', 'error', /suma del cronograma/))
  // cada valor coherente con mensualidad × días / 30 (la suma se mantiene)
  const a5 = buena()
  a5.cronograma[1].valor = 1000100
  a5.cronograma[2].valor = 999900
  const v5 = verificarActa(a5, CONT)
  assert.equal(v5.some((a) => a.nivel === 'error'), false)
  assert.ok(hay(v5, 'cronograma', 'revisar', /pago 2/))
  assert.ok(hay(v5, 'cronograma', 'revisar', /pago 3/))
  // ±1 peso de redondeo se tolera
  const a5b = buena()
  a5b.cronograma[1].valor = 1000001
  a5b.cronograma[2].valor = 999999
  assert.deepEqual(verificarActa(a5b, CONT), [])
  // periodos seguidos, sin huecos ni cruces, de la fecha de inicio a la de fin
  const a6 = buena()
  a6.cronograma[3].desde = '2026-05-03'
  assert.ok(hay(verificarActa(a6, CONT), 'cronograma', 'revisar', /hueco o un cruce/))
  const a6b = buena()
  a6b.cronograma[0].desde = '2026-02-05'
  assert.ok(hay(verificarActa(a6b, CONT), 'cronograma', 'revisar', /primer periodo/))
  const a6c = buena()
  a6c.cronograma[8].hasta = '2026-10-02'
  assert.ok(hay(verificarActa(a6c, CONT), 'cronograma', 'revisar', /último periodo/))
  // supervisor presente
  assert.ok(hay(verificarActa({ ...buena(), supervisores: [] }, CONT), 'supervisores', 'revisar'))
  // acta ya cargada (idempotente) o contrato que ya tiene otra
  assert.ok(hay(verificarActa(buena(), CONT, { tieneActa: true, yaCargada: true }), 'numeroActa', 'info', /ya existía/))
  assert.ok(hay(verificarActa(buena(), CONT, { tieneActa: true, yaCargada: false }), 'numeroActa', 'error', /ya tiene su acta de inicio/))
  // garantía vigente hasta el fin
  const a7 = buena()
  a7.garantias[0].vigenciaHasta = '2026-09-01'
  assert.ok(hay(verificarActa(a7, CONT), 'garantias', 'info', /antes del fin/))
  assert.equal(verificarActa(buena(), CONT).some((a) => a.campo === 'garantias'), false)
})

// ---------- validarActa ----------
test('validarActa: tipos, topes, claves peligrosas y listas; nunca lanza', () => {
  const buenaFila = analizarActa(acta()).campos
  const v = validarActa(buenaFila)
  assert.equal(v.ok, true, JSON.stringify(v.errores))
  assert.deepEqual(v.acta.cronograma.map((x) => x.valor), buenaFila.cronograma.map((x) => x.valor))
  assert.equal(v.acta.garantias[0].valorAsegurado, 80000050)
  // lo que no es un acta o trae claves peligrosas
  for (const x of [null, undefined, 3, 'x', [], JSON.parse('{"__proto__": {"x": 1}, "numeroActa": "AIC-1-2026"}'), JSON.parse('{"constructor": 1}')]) {
    const r = validarActa(x)
    assert.equal(r.ok, false)
    assert.ok(r.errores.length)
  }
  const malo = (cambio) => validarActa({ ...structuredClone(buenaFila), ...cambio })
  const campos = (r) => r.errores.map((e) => e.campo)
  assert.ok(campos(malo({ numeroActa: '' })).includes('numeroActa'))
  assert.ok(campos(malo({ numeroActa: 'x'.repeat(41) })).includes('numeroActa'))
  assert.ok(campos(malo({ numeroActa: '<script>' })).includes('numeroActa'))
  assert.ok(campos(malo({ numeroContrato: '12' })).includes('numeroContrato'))
  assert.ok(campos(malo({ identificacionContratista: 'abc' })).includes('identificacionContratista'))
  assert.ok(campos(malo({ valorContrato: -5 })).includes('valorContrato'))
  assert.ok(campos(malo({ valorContrato: '8000000.5' })).includes('valorContrato'))
  assert.ok(campos(malo({ valorContrato: null })).includes('valorContrato'))
  assert.ok(campos(malo({ fechaInicio: '2026-13-40' })).includes('fechaInicio'))
  assert.ok(campos(malo({ fechaFin: '' })).includes('fechaFin'))
  assert.ok(campos(malo({ plazoMeses: 0, plazoDias: 0 })).includes('plazoMeses'))
  assert.ok(campos(malo({ objeto: 'x'.repeat(3001) })).includes('objeto'))
  assert.ok(campos(malo({ formaPago: ['a'] })).includes('formaPago'))
  assert.ok(campos(malo({ supervisores: Array.from({ length: 11 }, () => ({ nombre: 'A B', identificacion: '12345678' })) })).includes('supervisores'))
  assert.ok(campos(malo({ impuestos: Array.from({ length: 21 }, () => ({ nombre: 'X' })) })).includes('impuestos'))
  assert.ok(campos(malo({ garantias: Array.from({ length: 11 }, () => ({})) })).includes('garantias'))
  assert.ok(campos(malo({ cronograma: Array.from({ length: 61 }, (_, i) => ({ item: i + 1, fecha: '2026-03-30', desde: '2026-03-01', hasta: '2026-03-31', valor: 1 })) })).includes('cronograma'))
  assert.ok(campos(malo({ cronograma: [] })).includes('cronograma'))
  assert.ok(campos(malo({ cronograma: 'no' })).includes('cronograma'))
  assert.ok(campos(malo({ cronograma: [JSON.parse('{"__proto__": 1}')] })).some((c) => c.startsWith('cronograma')))
  assert.ok(campos(malo({ cronograma: [{ ...buenaFila.cronograma[0], valor: 0 }] })).includes('cronograma.0.valor'))
  assert.ok(campos(malo({ cronograma: [buenaFila.cronograma[0], buenaFila.cronograma[0]] })).includes('cronograma'))
  assert.ok(campos(malo({ garantias: [{ ...buenaFila.garantias[0], vigenciaHasta: '2025-01-01' }] })).includes('garantias.0.vigenciaHasta'))
  assert.ok(campos(malo({ impuestos: [{ ...buenaFila.impuestos[0], tarifa: 500 }] })).includes('impuestos.0.tarifa'))
  // solo salen los campos conocidos, ya limpios
  const extra = validarActa({ ...structuredClone(buenaFila), hola: 1, numeroContrato: '2026 02 9001', identificacionContratista: '1.000.000.001' })
  assert.equal(extra.ok, true)
  assert.equal('hola' in extra.acta, false)
  assert.equal(extra.acta.numeroContrato, '2026029001')
  assert.equal(extra.acta.identificacionContratista, '1000000001')
  assert.deepEqual(Object.keys(camposActaVacios()).sort(), Object.keys(extra.acta).sort())
})

// ---------- el servidor ----------
let server
let base
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, text, data }
}
const aprobar = async (id, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  add(id)
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200, r.text)
}
const entrar = async (usuario, clave) => (await call('POST', '/api/session', { body: { usuario, clave } }))
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
// lo que las actas pueden cambiar (el resto del archivo cambia solo con entrar o con el Historial)
const textoDatos = () => { if (!fs.existsSync(process.env.DATOS_FILE)) return ''; const d = datos(); return JSON.stringify({ contratos: d.contratos, actas: d.contrato_actas, pagos: d.contrato_pagos, supervisores: d.supervisores, cuentas: d.users.map((u) => [u.usuario, u.acceso, u.activo, u.permisos]) }) }
let reiniciarLimites

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  ;({ reiniciarLimites } = await import('../server/src/security.js'))
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, con su guía (parte B), justo antes de «primera-apertura» y después de «contratos-carga»', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-actas-inicio')
  assert.ok(n)
  assert.ok(!n.interna)
  assert.equal(n.pasos.length, 3)
  assert.deepEqual(n.requiere, ['contratos-carga'])
  assert.ok(n.corto.split(' ').length <= 8, n.corto)
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'primer-ingreso-cedula') // la siguiente novedad (primer-ingreso-cedula) va justo después; «primera-apertura» sigue después de ella
  assert.equal(NOVEDADES.indexOf(n) + 29, NOVEDADES.findIndex((x) => x.id === 'primera-apertura')) // entre ellas: primer-ingreso-cedula, eliminar-logico, contratos-ficha-unica, contratos-elegir-dato, contratos-adiciones, contratos-adiciones-fechas, seguridad-ronda-1, contratos-adiciones-pago-unico y contratos-adiciones-rp2-valor
  assert.equal(NOVEDADES.indexOf(n) - 1, NOVEDADES.findIndex((x) => x.id === 'contratos-carga'))
  const { PERMISOS, permisosOfrecidos } = await import('../shared/visitas.js')
  assert.equal(PERMISOS.find((p) => p.id === 'contratos.actas')?.novedad, 'contratos-actas-inicio')
  assert.equal(permisosOfrecidos({}).some((p) => p.id === 'contratos.actas'), false)
  // la de «cargar contratos» no deja ver ni la de actas
  const noLaNuestra = { devNovedades: { 'usuarios-acceso': '1', 'admin-componente': '1', 'contratos-carga': '1' } }
  assert.equal(permisosOfrecidos(noLaNuestra).some((p) => p.id === 'contratos.actas'), false)
})

const T = {}
const ficha = (extra = {}) => ({ numeroContrato: '2026029001', numeroDocumento: '1000000001', tipoDocumento: 'CC', nombres: 'Prueba Uno', apellidos: 'Prueba Dos', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE SALUD AMBIENTAL', componenteTexto: 'SALUD AMBIENTAL', plazoMeses: 8, plazoDias: 0, valorTotal: 8000000, mensualidad: 1000000, baseFraccion: 30, cdpNumero: '123', ...extra })
const CLAVES_FICHA = ['id', 'numeroContrato', 'componenteId', 'componente', 'usuario', 'cuenta', 'cargadoPor', 'creado', 'actualizado', 'ficha', 'propio'].sort()

test('SIN la novedad (aun con «contratos-carga» aprobada): las rutas de actas no existen, el permiso no aparece y la ficha es idéntica a hoy', async () => {
  await aprobar('contratos-carga')
  await aprobar('admin-componente-permisos')
  await aprobar('permisos-modulo')
  await aprobar('historial')
  await reiniciarLimites()
  T.admin = (await entrar('admin', 'Admin-1234')).data.token
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.admin })).data.componente
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vs = await comp('Vigilancia en Salud Pública', 'VSP')
  const crear = async (usuario, nombre, extra) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', ...extra }, token: T.admin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  T.adminA = await crear('admin.sa', 'Administrador SA', { rol: 'admin-componente', adminComponentes: [T.sa.id] })
  T.adminB = await crear('admin.vsp', 'Administrador VSP', { rol: 'admin-componente', adminComponentes: [T.vs.id] })
  T.p1 = await crear('persona.sa', 'Persona SA', { componenteId: T.sa.id })
  T.p2 = await crear('persona.vsp', 'Persona VSP', { componenteId: T.vs.id })
  const dar = (u, permisos) => call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.admin })
  assert.equal((await dar(T.adminA, ['contratos.cargar', 'permisos.componente', 'usuarios.componente', 'historial.componente'])).status, 200)
  assert.equal((await dar(T.adminB, ['contratos.cargar', 'permisos.componente', 'usuarios.componente'])).status, 200)
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  // tres contratos ya cargados (con la novedad de contratos): dos de Salud Ambiental y uno de Vigilancia
  // (los cargan los administradores de cada componente: así «quien cargó» ve su ficha)
  const guardar = async (f, token = T.admin) => (await call('POST', '/api/contratos/guardar', { body: { filas: [f] }, token })).data.resultados[0]
  T.c1 = await guardar({ ...ficha(), componenteId: T.sa.id }, T.tA)
  T.c2 = await guardar({ ...ficha({ numeroContrato: '2026029002', numeroDocumento: '1000000002', componenteTexto: 'VIGILANCIA EN SALUD PUBLICA', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE VIGILANCIA EN SALUD PUBLICA' }), componenteId: T.vs.id }, T.tB)
  T.c3 = await guardar({ ...ficha({ numeroContrato: '2026029003', numeroDocumento: '1000000003' }), componenteId: T.sa.id }, T.tA)
  for (const c of [T.c1, T.c2, T.c3]) assert.equal(c.estado, 'creado', JSON.stringify(c))

  const antes = textoDatos()
  await reiniciarLimites()
  for (const [m, p, body] of [['POST', '/api/contratos/actas/analizar', { texto: acta() }], ['POST', '/api/contratos/actas/guardar', { filas: [] }], ['GET', '/api/contratos/actas/lo-que-sea']]) {
    for (const token of [T.admin, T.tA, undefined]) {
      const r = await call(m, p, { body, token })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NOVELTY_PENDING')
    }
  }
  // aun con un cuerpo enorme responde igual, antes de leerlo
  const grande = await call('POST', '/api/contratos/actas/analizar', { body: { texto: 'x'.repeat(550000) }, token: T.admin })
  assert.equal(grande.status, 403)
  assert.equal(grande.data.code, 'NOVELTY_PENDING')
  assert.equal(textoDatos(), antes)
  // el permiso no aparece en ninguna lista ni se puede dar
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  assert.ok(pm.data.permisos.some((p) => p.id === 'contratos.cargar'))
  assert.equal(JSON.stringify(pm.data).includes('contratos.actas'), false)
  const g = await entrar('admin', 'Admin-1234')
  assert.deepEqual(g.data.usuario.permisos.filter((p) => p.startsWith('contratos.')), ['contratos.cargar', 'contratos.ver'])
  assert.equal(JSON.stringify((await call('GET', '/api/usuarios', { token: T.admin })).data).includes('contratos.actas'), false)
  const dado = await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.actas'] }, token: T.admin })
  assert.equal(dado.status, 400)
  assert.equal((await call('PUT', `/api/usuarios/${T.p1.id}`, { body: { permisos: ['contratos.actas'] }, token: T.admin })).status, 400)
  assert.equal(datos().users.find((u) => u.usuario === 'persona.sa').permisos.includes('contratos.actas'), false)
  // un permiso guardado a mano en los datos tampoco se ejerce sin la novedad
  // la ficha es idéntica a la de «contratos-carga»: sin fechas, sin acta, sin cronograma
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  assert.equal(f.status, 200)
  assert.deepEqual(Object.keys(f.data.contrato).sort(), CLAVES_FICHA)
  assert.equal(f.text.includes('cronograma'), false)
  assert.equal(JSON.stringify((await call('GET', '/api/contratos', { token: T.admin })).data).includes('acta'), false)
  T.fichaAntes = f.data.contrato
})

test('CON la novedad: el permiso aparece; el general lo tiene; el administrador de componente NO lo recibe por defecto; se reparte con las reglas de siempre', async () => {
  await aprobar('contratos-actas-inicio')
  await reiniciarLimites()
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  const p = pm.data.permisos.find((x) => x.id === 'contratos.actas')
  assert.ok(p)
  assert.equal(p.label, 'Cargar actas de inicio de su componente')
  const g = await entrar('admin', 'Admin-1234')
  assert.deepEqual(g.data.usuario.permisos.filter((x) => x.startsWith('contratos.')), ['contratos.cargar', 'contratos.ver', 'contratos.actas'])
  // administrador de componente sin asignación: no lo tiene (aunque tenga «cargar»)
  const a = await entrar('admin.sa', 'Clave-12345')
  assert.deepEqual(a.data.usuario.permisos.filter((x) => x.startsWith('contratos.')), ['contratos.cargar'])
  const previo = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: T.tA })
  assert.equal(previo.status, 403)
  assert.equal(previo.data.code, 'NO_PERM')
  // el general se lo da a A y a B; A lo reparte en su componente, no fuera de él; B (que no lo tiene) no lo reparte
  const dar = (u, permisos, token = T.admin) => call('PUT', `/api/permisos/${u.id}`, { body: { permisos }, token })
  // los permisos de A: se agrega el de actas a los que ya tenía
  assert.equal((await call('PUT', `/api/usuarios/${T.adminA.id}`, { body: { permisos: ['contratos.cargar', 'contratos.actas', 'permisos.componente', 'usuarios.componente', 'historial.componente'] }, token: T.admin })).status, 200)
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  const ok = await dar(T.p1, ['contratos.actas'], T.tA)
  assert.equal(ok.status, 200, ok.text)
  assert.ok(ok.data.usuario.permisos.includes('contratos.actas'))
  const otro = await dar(T.p2, ['contratos.actas'], T.tA)
  assert.ok([403, 404].includes(otro.status), String(otro.status))
  const sinTener = await dar(T.p2, ['contratos.actas'], T.tB)
  assert.equal(sinTener.status, 403)
  assert.equal(sinTener.data.code, 'PERMISO_NO_DELEGABLE')
  assert.equal((await call('PUT', `/api/usuarios/${T.p2.id}`, { body: { permisos: ['contratos.actas'] }, token: T.tB })).status, 403)
  // el general se lo da a quien quiera, de cualquier componente
  assert.equal((await dar(T.p2, ['contratos.actas'])).status, 200)
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'contratos.actas', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  T.tp2 = (await entrar('persona.vsp', 'Clave-12345')).data.token
  // un permiso inventado sigue sin existir
  assert.equal((await dar(T.p1, ['contratos.actas.todo'])).status, 400)
})

test('analizar: no escribe nada, dice el contrato y avisa de lo que no cuadra; pide permiso y alcance', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  const r = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.data.ok, true)
  assert.equal(r.data.campos.numeroActa, 'AIC-SSA-9001-2026')
  assert.equal(r.data.yaCargada, false)
  assert.deepEqual(r.data.contrato, { id: T.c1.contratoId, numeroContrato: '2026029001', componenteId: T.sa.id, componente: 'Salud Ambiental', nombreContratista: 'Prueba Uno Prueba Dos', tieneActa: false })
  assert.deepEqual(r.data.advertencias, [])
  assert.equal(textoDatos(), antes)
  // pista: el contrato no cargado
  const sin = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta({ numero: '2026029999' }) }, token: T.tA })
  assert.equal(sin.data.contrato, null)
  assert.ok(sin.data.advertencias.some((a) => a.nivel === 'error' && /Carga primero el contrato 2026029999/.test(a.mensaje)))
  // cédula distinta, valor distinto
  const ced = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta({ cedula: '1000000077' }) }, token: T.tA })
  assert.ok(ced.data.advertencias.some((a) => a.campo === 'identificacionContratista' && a.nivel === 'error'))
  // contrato de otro componente: no se da ninguno de sus datos
  const otro = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta({ numero: '2026029002', cedula: '1000000002' }) }, token: T.tA })
  assert.equal(otro.data.contrato, null)
  assert.ok(otro.data.advertencias.some((a) => a.nivel === 'error' && /otro componente/.test(a.mensaje)))
  assert.equal(otro.data.advertencias.some((a) => /Carga primero/.test(a.mensaje)), false)
  assert.equal(otro.text.includes('Prueba'), false)
  // el general ve cualquiera
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta({ numero: '2026029002', cedula: '1000000002' }) }, token: T.admin })).data.contrato.componente, 'Vigilancia en Salud Pública')
  // ilegible
  const ile = await call('POST', '/api/contratos/actas/analizar', { body: { texto: 'qzx wvk jjh '.repeat(400) }, token: T.tA })
  assert.equal(ile.status, 200)
  assert.equal(ile.data.ok, false)
  assert.equal(ile.data.ilegible, true)
  assert.equal(ile.data.motivo, 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.')
  // entradas: sin texto, texto que no es texto, demasiado grande
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: {}, token: T.tA })).status, 400)
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: 5 }, token: T.tA })).status, 400)
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: 'x'.repeat(200001) }, token: T.tA })).status, 413)
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: 'x'.repeat(650000) }, token: T.tA })).status, 413) // más de 600 KB: el servidor ni lo lee
  // sin permiso (B no lo tenía todavía como persona; p1 de A sí) y sin sesión
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: T.tp2 })).status, 200) // p2 ahora lo tiene (el general se lo dio)
  const t1 = (await entrar('persona.sa', 'Clave-12345'))
  assert.ok(t1.status === 200 || t1.status === 401 || t1.status === 403)
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() } })).status, 401)
  assert.equal(textoDatos(), antes)
})

const filaDe = (opciones = {}, extra = {}) => ({ ...analizarActa(acta(opciones)).campos, ...extra })

test('guardar: crea el acta, las fechas del contrato, el cronograma y el supervisor; la cuenta pasa de «pendiente» a «completa» y sigue sin poder entrar', async () => {
  await reiniciarLimites()
  assert.equal(datos().users.find((u) => u.usuario === '1000000001').acceso, 'pendiente')
  const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({}, { contratoId: T.c1.contratoId })] }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  const x = r.data.resultados[0]
  assert.equal(x.estado, 'creado', JSON.stringify(x))
  assert.equal(x.contratoId, T.c1.contratoId)
  assert.equal(x.cuenta, 'completa')
  const d = datos()
  assert.equal(d.contrato_actas.length, 1)
  assert.equal(d.contrato_actas[0].numero_acta, 'AIC-SSA-9001-2026')
  assert.equal(d.contrato_actas[0].cargado_por, T.adminA.id)
  assert.equal(d.contrato_actas[0].garantias[0].valorAsegurado, 80000050)
  assert.equal(d.contrato_actas[0].impuestos.length, 2)
  const c = d.contratos.find((y) => y.id === T.c1.contratoId)
  assert.equal(c.fecha_inicio, '2026-02-02')
  assert.equal(c.fecha_fin, '2026-10-03') // el acta manda
  assert.equal(c.fecha_suscripcion, '2026-01-29')
  assert.equal(c.anticipo, 0)
  assert.equal(c.ficha.valorTotal, 8000000) // la ficha del contrato no se tocó
  assert.equal(d.contrato_pagos.length, 9)
  assert.ok(d.contrato_pagos.every((p) => p.contrato_id === T.c1.contratoId && p.origen === 'acta' && Array.isArray(p.reparto) && p.reparto.length === 0))
  assert.equal(d.contrato_pagos.reduce((a, p) => a + p.valor, 0), 8000000)
  assert.equal(d.supervisores.length, 1)
  assert.deepEqual([d.supervisores[0].nombre, d.supervisores[0].identificacion, d.supervisores[0].desde, d.supervisores[0].hasta, d.supervisores[0].actual], ['PERSONA SUPERVISORA INVENTADA', '2000000002', '2026-02-02', null, true])
  // la cuenta: completa (tiene contrato y acta), pero sigue inactiva y sin correo; nadie puede entrar
  const u = d.users.find((y) => y.usuario === '1000000001')
  assert.equal(u.acceso, 'completa')
  assert.equal(u.activo, false)
  assert.equal(u.email ?? null, null)
  assert.equal(fs.existsSync(process.env.CORREO_SIMULADO) ? fs.readFileSync(process.env.CORREO_SIMULADO, 'utf8').includes('1000000001') : false, false)
  await reiniciarLimites()
  for (const clave of ['1000000001', '1.000.000.001', 'Clave-12345']) {
    const l = await entrar('1000000001', clave)
    assert.ok(l.status === 401 || l.status === 403, `${clave}: ${l.status}`)
    assert.equal(l.data.token, undefined)
  }
  const lista = await call('GET', '/api/usuarios', { token: T.admin })
  const pend = lista.data.usuarios.find((y) => y.usuario === '1000000001')
  assert.equal(pend.acceso, 'completa')
  assert.equal(pend.activo, false)
  // la cuenta de otro contrato, sin acta, sigue «pendiente»
  assert.equal(d.users.find((y) => y.usuario === '1000000003').acceso, 'pendiente')
})

test('guardar es idempotente: reenviar o enviar dos veces a la vez no duplica; otra acta para el mismo contrato es un error', async () => {
  await reiniciarLimites()
  const otra = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({}, { contratoId: T.c1.contratoId })] }, token: T.tA })
  assert.equal(otra.data.resultados[0].estado, 'ya-existia')
  // sin contratoId, por el número del contrato del acta
  assert.equal((await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe()] }, token: T.tA })).data.resultados[0].estado, 'ya-existia')
  // el mismo contrato con un acta DISTINTA
  const dist = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numActa: 'AIC-SSA-9002-2026' }, { contratoId: T.c1.contratoId })] }, token: T.tA })
  assert.equal(dist.data.resultados[0].estado, 'error')
  assert.match(dist.data.resultados[0].motivo, /ya tiene su acta de inicio/i)
  // la misma acta en OTRO contrato
  const otroContrato = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numero: '2026029003', cedula: '1000000003' }, { contratoId: T.c3.contratoId })] }, token: T.tA })
  assert.equal(otroContrato.data.resultados[0].estado, 'error')
  assert.match(otroContrato.data.resultados[0].motivo, /otro contrato/i)
  // doble envío a la vez (contrato 3, acta propia): uno la crea, el otro la encuentra ya cargada
  const f3 = filaDe({ numero: '2026029003', cedula: '1000000003', numActa: 'AIC-SSA-9003-2026' }, { contratoId: T.c3.contratoId })
  const [a, b] = await Promise.all([1, 2].map(() => call('POST', '/api/contratos/actas/guardar', { body: { filas: [f3] }, token: T.tA })))
  assert.deepEqual([a.data.resultados[0].estado, b.data.resultados[0].estado].sort(), ['creado', 'ya-existia'])
  // y dos filas iguales en el mismo envío
  const dos = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [f3, f3] }, token: T.tA })
  assert.deepEqual(dos.data.resultados.map((x) => x.estado), ['ya-existia', 'ya-existia'])
  const d = datos()
  assert.equal(d.contrato_actas.length, 2)
  assert.equal(d.contrato_pagos.length, 18)
  assert.equal(d.supervisores.length, 2)
  assert.equal(d.users.filter((u) => u.usuario === '1000000003').length, 1)
  assert.equal(d.users.find((u) => u.usuario === '1000000003').acceso, 'completa')
})

test('guardar revalida todo en el servidor: contrato inexistente, cédula distinta, cronograma que no suma, fechas desordenadas; máximo 5 filas', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  const mal = async (fila, re, adm = T.admin) => {
    const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [fila] }, token: adm })
    const x = r.data.resultados[0]
    assert.equal(x.estado, 'error', JSON.stringify(x))
    assert.ok(x.motivo && /[a-záéíóú]/i.test(x.motivo))
    if (re) assert.match(`${x.motivo} ${JSON.stringify(x.errores)}`, re)
    return x
  }
  // contrato que no existe (ni con id ni por número)
  await mal(filaDe({ numero: '2026029999', numActa: 'AIC-SSA-9100-2026' }), /Carga primero el contrato 2026029999/)
  await mal(filaDe({ numActa: 'AIC-SSA-9100-2026' }, { contratoId: 987654 }), /Carga primero el contrato/)
  await mal(filaDe({ numActa: 'AIC-SSA-9100-2026' }, { contratoId: 'abc' }), /no es válido/)
  // el contrato elegido no es el del acta
  await mal(filaDe({ numActa: 'AIC-SSA-9100-2026' }, { contratoId: T.c2.contratoId }), /no coincide/)
  // cédula distinta a la del contrato (contrato 2, acta con otra cédula)
  await mal(filaDe({ numero: '2026029002', cedula: '1000000099', numActa: 'AIC-SSA-9101-2026' }, { contratoId: T.c2.contratoId }), /cédula del acta/)
  // el cronograma no suma el valor del contrato
  const cr = CRONO.map((f) => [...f])
  cr[2][3] = 1000001
  await mal(filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9102-2026', cronograma: cr }, { contratoId: T.c2.contratoId }), /suma del cronograma/)
  // el acta dice una fecha de fin anterior al inicio
  await mal(filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9103-2026' }, { contratoId: T.c2.contratoId, fechaFin: '2026-01-10' }), /anterior a la de inicio/)
  // el servidor NO confía en el cliente: tipos y topes
  await mal(filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9104-2026' }, { contratoId: T.c2.contratoId, valorContrato: 'mucho' }), /entero|número/i)
  await mal(filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9104-2026' }, { contratoId: T.c2.contratoId, cronograma: [] }), /cronograma/i)
  await mal(JSON.parse(`{"contratoId": ${T.c2.contratoId}, "__proto__": {"x": 1}}`), /formato/)
  // una fila que no es un objeto
  assert.equal((await call('POST', '/api/contratos/actas/guardar', { body: { filas: [7] }, token: T.admin })).data.resultados[0].estado, 'error')
  // más de 5 filas, sin filas o sin lista
  assert.equal((await call('POST', '/api/contratos/actas/guardar', { body: { filas: Array.from({ length: 6 }, () => filaDe()) }, token: T.admin })).status, 400)
  assert.equal((await call('POST', '/api/contratos/actas/guardar', { body: { filas: [] }, token: T.admin })).status, 400)
  assert.equal((await call('POST', '/api/contratos/actas/guardar', { body: {}, token: T.admin })).status, 400)
  // 5 filas están permitidas (aquí, las cinco ya existían o fallan, sin escribir nada)
  const cinco = await call('POST', '/api/contratos/actas/guardar', { body: { filas: Array.from({ length: 5 }, () => filaDe()) }, token: T.admin })
  assert.equal(cinco.status, 200)
  assert.equal(cinco.data.resultados.length, 5)
  assert.equal(textoDatos(), antes) // ninguna de las filas con error cambió nada
  // un error en una fila no frena las demás: el contrato 2 con un acta buena entra aunque la fila anterior falle
  const mezcla = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numero: '2026029999' }), filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9200-2026', cdp: '555' }, { contratoId: T.c2.contratoId })] }, token: T.admin })
  assert.deepEqual(mezcla.data.resultados.map((x) => x.estado), ['error', 'creado']) // el CDP distinto solo es «revisar»: se guarda
  assert.equal(datos().users.find((u) => u.usuario === '1000000002').acceso, 'completa')
})

test('permisos y alcance: solo en el componente del contrato; sin permiso o sin sesión no entra nadie', async () => {
  await reiniciarLimites()
  // B (con el permiso, de Vigilancia) intenta el contrato 1 (Salud Ambiental), diciendo su id o su número
  for (const extra of [{ contratoId: T.c1.contratoId }, {}]) {
    const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numActa: 'AIC-SSA-9300-2026' }, extra)] }, token: T.tB })
    assert.equal(r.data.resultados[0].estado, 'error')
    assert.match(r.data.resultados[0].motivo, /otro componente/)
  }
  // y A, el de Vigilancia (contrato 2)
  const a2 = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numero: '2026029002', cedula: '1000000002', numActa: 'AIC-SSA-9301-2026' }, { contratoId: T.c2.contratoId })] }, token: T.tA })
  assert.match(a2.data.resultados[0].motivo, /otro componente/)
  // sin el permiso: la persona que solo tiene «ver», el de Vigilancia que no lo tenía antes, y sin sesión
  assert.equal((await call('PUT', `/api/permisos/${T.p2.id}`, { body: { permisos: ['contratos.ver'] }, token: T.admin })).status, 200)
  const t2 = (await entrar('persona.vsp', 'Clave-12345')).data.token
  for (const ruta of ['analizar', 'guardar']) {
    const r = await call('POST', `/api/contratos/actas/${ruta}`, { body: { texto: acta(), filas: [filaDe()] }, token: t2 })
    assert.equal(r.status, 403, ruta)
    assert.equal(r.data.code, 'NO_PERM')
    assert.equal((await call('POST', `/api/contratos/actas/${ruta}`, { body: { texto: acta(), filas: [filaDe()] } })).status, 401)
  }
  // el permiso de «cargar contratos» no basta para cargar actas
  const soloCargar = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: (await entrar('admin.vsp', 'Clave-12345')).data.token })
  assert.equal(soloCargar.status, 200) // B sí lo tiene (se lo dio el general); la regla es por permiso:
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  const sinActas = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: (await entrar('admin.vsp', 'Clave-12345')).data.token })
  assert.equal(sinActas.status, 403)
})

test('el Historial solo dice «Cargó el acta del contrato N»: sin montos, cédulas, nombres ni números del acta', async () => {
  await new Promise((ok) => setTimeout(ok, 300))
  const mov = (datos().historial ?? []).filter((m) => m.modulo === 'Contratos')
  const actas = mov.filter((m) => /acta/.test(m.accion))
  assert.equal(actas.length, 3) // contratos 1, 3 y 2: una por cada acta realmente guardada (ni los repetidos ni los errores)
  assert.ok(mov.every((m) => /^Cargó el (acta del )?contrato \d+$/.test(m.accion)), JSON.stringify(mov.map((m) => m.accion)))
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión' && m.modulo !== 'Usuarios'))
  for (const prohibido of ['1000000001', '1000000003', '8000000', '10000000', 'Prueba Uno', 'PRUEBA UNO', 'AIC-SSA', 'CO1.', 'ESTAMPILLA', 'SEGUROS', 'SUPERVISORA', '#FE', '2000000002']) assert.equal(todo.includes(prohibido), false, prohibido)
  const h = await call('GET', '/api/historial?modulo=Contratos', { token: T.tA })
  assert.equal(h.status, 200)
  assert.ok(h.data.movimientos.some((m) => /acta del contrato/.test(m.accion)))
  await aprobar('historial-detalle-completo')
  await reiniciarLimites()
  const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [filaDe({ numero: '2026029003', cedula: '1000000003', numActa: 'AIC-SSA-9003-2026' }, { contratoId: T.c3.contratoId })] }, token: T.tA })
  assert.equal(r.data.resultados[0].estado, 'ya-existia')
  await new Promise((ok) => setTimeout(ok, 300))
  const todo2 = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión' && m.modulo !== 'Usuarios'))
  for (const prohibido of ['1000000003', '8000000', 'AIC-SSA', 'ESTAMPILLA', '#FE']) assert.equal(todo2.includes(prohibido), false, prohibido)
})

test('la ficha trae fechas, acta, supervisor actual, cronograma y garantías (sin números de firma); cada quien ve lo suyo', async () => {
  await reiniciarLimites()
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  assert.equal(f.status, 200)
  const c = f.data.contrato
  assert.deepEqual(c.fechas, { suscripcion: '2026-01-29', inicio: '2026-02-02', fin: '2026-10-03' })
  assert.equal(c.cuenta, 'completa')
  assert.equal(c.acta.numeroActa, 'AIC-SSA-9001-2026')
  assert.equal(c.acta.cargadoPor, 'Administrador SA')
  assert.equal(c.acta.anticipo, 0)
  assert.equal(c.supervisor.nombre, 'PERSONA SUPERVISORA INVENTADA')
  assert.equal(c.supervisor.identificacion, undefined) // la cédula del supervisor no viaja a la ficha
  assert.equal(c.cronograma.length, 9)
  assert.deepEqual(c.cronograma[0], { item: 1, fecha: '2026-02-28', descripcion: 'INFORME DE ACTIVIDAD CORRESPONDIENTE AL PERIODO DEL 02/02/2026 AL 28/02/2026', desde: '2026-02-02', hasta: '2026-02-28', valor: 900000, origen: 'acta' })
  assert.equal(c.garantias.length, 1)
  assert.equal(c.garantias[0].valorAsegurado, 80000050)
  assert.equal(f.text.includes('#FE'), false) // ni números de firma
  assert.equal(f.text.includes('numeroFirma'), false)
  assert.equal('identificacionContratista' in c.acta, false)
  // lo que ya traía sigue igual
  for (const k of ['id', 'numeroContrato', 'componente', 'usuario', 'cargadoPor', 'propio']) assert.deepEqual(c[k], k === 'cuenta' ? 'completa' : T.fichaAntes[k])
  assert.equal(c.ficha.valorTotal, 8000000)
  // un contrato sin acta: acta nula y listas vacías
  const sin = (await call('POST', '/api/contratos/guardar', { body: { filas: [{ ...ficha({ numeroContrato: '2026029004', numeroDocumento: '1000000004' }), componenteId: T.sa.id }] }, token: T.admin })).data.resultados[0]
  const fs4 = (await call('GET', `/api/contratos/${sin.contratoId}`, { token: T.admin })).data.contrato
  assert.equal(fs4.acta, null)
  assert.equal(fs4.supervisor, null)
  assert.deepEqual(fs4.cronograma, [])
  assert.deepEqual(fs4.garantias, [])
  assert.deepEqual(fs4.fechas, { suscripcion: null, inicio: null, fin: null })
  assert.equal(fs4.cuenta, 'pendiente')
  // el administrador de su componente (que cargó) ve; el de otro componente, no
  assert.equal((await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.tB })).status, 404)
  // la persona ve su propia ficha completa (se le activa la cuenta con una contraseña puesta por el administrador)
  const prop = datos().users.find((u) => u.usuario === '1000000001')
  assert.equal((await call('PUT', `/api/usuarios/${prop.id}`, { body: { activo: true, clave: 'Clave-98765' }, token: T.admin })).status, 200)
  const tp = (await entrar('1000000001', 'Clave-98765')).data.token
  assert.ok(tp)
  const mia = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: tp })
  assert.equal(mia.status, 200)
  assert.equal(mia.data.contrato.propio, true)
  assert.equal(mia.data.contrato.cronograma.length, 9)
  assert.equal(mia.text.includes('#FE'), false)
  assert.equal((await call('GET', `/api/contratos/${T.c2.contratoId}`, { token: tp })).status, 404)
  assert.equal((await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: tp })).status, 403)
})

test('al quitar la aprobación todo vuelve a ser como hoy: rutas 403, el permiso guardado no se ejerce y no aparece en ninguna lista', async () => {
  await aprobar('contratos-actas-inicio', false)
  await reiniciarLimites()
  const r = await call('POST', '/api/contratos/actas/analizar', { body: { texto: acta() }, token: T.admin })
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  const g = await entrar('admin', 'Admin-1234')
  assert.equal(g.data.usuario.permisos.includes('contratos.actas'), false)
  const a = await entrar('admin.sa', 'Clave-12345')
  assert.equal(a.data.usuario.permisos.includes('contratos.actas'), false)
  assert.equal(JSON.stringify((await call('GET', '/api/permisos', { token: T.admin })).data).includes('contratos.actas'), false)
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  assert.deepEqual(Object.keys(f.data.contrato).sort(), CLAVES_FICHA)
})

test('validarActa: coherencia de fechas (suscripción ≤ inicio ≤ fin)', () => {
  const base = analizarActa(acta()).campos
  assert.ok(!validarActa(base).errores.some((e) => e.campo === 'fechaFin' || e.campo === 'fechaInicio'))
  const f = validarActa({ ...base, fechaFin: '2026-01-15' })
  assert.ok(f.errores.some((e) => e.campo === 'fechaFin' && /finalización es anterior a la de inicio/.test(e.mensaje)))
  const i = validarActa({ ...base, fechaSuscripcion: '2026-03-01' })
  assert.ok(i.errores.some((e) => e.campo === 'fechaInicio' && /anterior a la de suscripción/.test(e.mensaje)))
})
