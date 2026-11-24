import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion, calcularAdicion, calcularFin, dias360, legibilidadAdicion, sumarPlazo30, finLogico360, validarAdicion, verificarAdicion, camposAdicionVacios } from '../shared/contratos/index.js'

// NOVEDAD:contratos-adiciones — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contrato 2026029001): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adiciones-'))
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

// ---------- una adición inventada con la estructura del «Anexo de adición y prórroga» ----------
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
const formatoContrato = (n) => `${n.slice(0, 4)} ${n.slice(4, 6)} ${n.slice(6)}`
function adicion({ estilo = 'eol', n = 1, numero = '2026029001', cedula = '1000000001', nombre = 'PRUEBA UNO PRUEBA DOS', valorInicial = 8000000, valorAdicion = 2633333, valorTotal = null, plazoAd = 'DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO', plazoTotal = 'DIEZ (10) MESES Y DIECINUEVE (19) DÍAS CALENDARIO', cdpInicial = '123 del 20 de enero de 2041', cdpNuevo = '124 del 05 de septiembre de 2041', dosCdp = true, mensualidad = 1000000, suscripcion = '' } = {}) {
  const total = valorTotal ?? valorInicial + valorAdicion
  const cab = (p) => `SECRETARÍA DE SALUD\nADICIÓN Y PRORROGA\nANEXO ADICIÓN Y PRORROGA No. ${n} AL CONTRATO ELECTRÓNICO No. ${formatoContrato(numero)} DE\nPRESTACIÓN DE SERVICIOS PROFESIONALES CELEBRADO ENTRE EL DEPARTAMENTO\nDEL CESAR Y ${nombre},IDENTIFICADO CON CEDULA DE\nCIUDADANÍA No. ${cedula} EXPEDIDA EN VALLEDUPAR.\nPágina ${p} de 3\nDirección: Calle 1 # 2 - 3 - Edificio Inventado Piso 2 – Código Postal: 000000\nCesar.gov.co ∙ general@inventado.gov.co\nLíneas de Atención a la Ciudadanía: 01-8000-000-000 / 0000000\nValledupar - Cesar – Colombia`
  const cdps = dosCdp ? `${cdpInicial} con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 y ${cdpNuevo}, con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20` : `${cdpNuevo}, con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20`
  const t = [
    cab(1),
    'PROCESO NO. CD-SSA-9999-2026',
    `CONTRATO NO. ${formatoContrato(numero)}`,
    'MODALIDAD DE\nCONTRATACIÓN: CONTRATACIÓN DIRECTA',
    'JUSTIFICACIÓN DE LA\nMODALIDAD: PRESTACIÓN DE SERVICIOS PROFESIONALES',
    'CONTRATANTE: DEPARTAMENTO DEL CESAR',
    `CONTRATISTA: ${nombre}, IDENTIFICADO(A) CON CEDULA DE\nCIUDADANÍA No. ${cedula.replace(/(\d)(?=(\d{3})+$)/g, '$1.')} EXPEDIDA EN VALLEDUPAR.`,
    'OBJETO: PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE INGENIERIA, PARA ASISTIR EN LOS PROCESOS\nDEL COMPONENTE DE SALUD AMBIENTAL DE LA SECRETARÍA DE SALUD DEL DEPARTAMENTO DEL CESAR, VIGENCIA 2026',
    `VALOR INICIAL DEL\nCONTRATO:\nOCHO MILLONES DE PESOS (${pesos(valorInicial)}) ML`,
    `VALOR ADICIONAL OCHO MILLONES DE PESOS (${pesos(valorAdicion)}) ML.`,
    `VALOR TOTAL DEL\nCONTRATO\nDIEZ MILLONES DE PESOS (${pesos(total)}) ML.`,
    'PLAZO INICIAL: OCHO (8) MESES.',
    `PLAZO ADICIONAL: ${plazoAd}`,
    `PLAZO TOTAL: ${plazoTotal}`,
    'Entre los suscritos, PERSONA DE EJEMPLO UNO, identificada con la cédula de ciudadanía No. 1.000.000.099 expedida en Ninguna, en su condición de Secretaria de Salud del Departamento del Cesar, hemos decidido celebrar la presente adición y prorroga al Contrato en mención, previas las siguientes consideraciones:',
    '1. Que existe la necesidad de adicionar el contrato por las razones expuestas por la supervisión.',
    cab(2),
    `PRIMERO: PRORROGAR al PLAZO inicial del Contrato ${plazoAd} y, en consecuencia, MODIFICAR la Cláusula 2 – plazo, la cual quedará así:`,
    `SEGUNDO: ADICIONAR al valor inicial del Contrato en la suma de OCHO MILLONES DE PESOS (${pesos(valorAdicion)}) ML, y, en consecuencia, MODIFICAR la Cláusula 3 – Valor del Contrato y Forma de pago, la cual quedará así:`,
    'Cláusula 3 – Valor del Contrato y Forma de pago',
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesos(total)}) ML, Soportado en el Certificado de Disponibilidad Presupuestal No ${cdps} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesos(mensualidad)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    cab(3),
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al Certificado de Disponibilidad Presupuestal No .   ${cdpNuevo}, con rubro presupuestal  05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 por concepto de talento humano.`,
    'CUARTO. – GARANTIAS E IMPUESTOS: EL CONTRATISTA deberá ampliar las garantías inicialmente exigidas.',
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    suscripcion ? `Fecha de suscripción: ${suscripcion}` : '',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].filter(Boolean).join('\n')
  return estilo === 'plano' ? t.replace(/\n/g, ' ') : estilo === 'celdas' ? t.replace(/: /g, ':\n') : t
}

// ---------- la regla de 30 días ----------
test('sumarPlazo30: fin original + plazo adicional con meses de 30 días (febrero, fin 28/29/30/31, meses y días mezclados)', () => {
  assert.equal(sumarPlazo30('2026-10-03', 2, 19), '2026-12-22') // el caso real: 79 días de adición
  assert.equal(sumarPlazo30('2026-10-03', 0, 30), '2026-11-03')
  assert.equal(sumarPlazo30('2026-10-03', 1, 27), '2026-11-30') // meses y días mezclados: llega al fin de mes
  assert.equal(sumarPlazo30('2026-10-03', 3, 0), '2027-01-03')
  assert.equal(sumarPlazo30('2026-10-15', 0, 15), '2026-10-31') // 15 + 15 = 30: el último día del mes
  // fin 28 de febrero (último día de un febrero de 28 días): cuenta como 30
  assert.equal(sumarPlazo30('2026-02-28', 1, 0), '2026-03-31')
  assert.equal(sumarPlazo30('2026-02-28', 0, 19), '2026-03-19')
  // fin 29 de febrero (bisiesto) igual
  assert.equal(sumarPlazo30('2028-02-29', 1, 0), '2028-03-31')
  assert.equal(sumarPlazo30('2028-02-29', 0, 5), '2028-03-05')
  // fin 30 y 31 de un mes: 30 y 31 de enero → el último día de febrero
  assert.equal(sumarPlazo30('2026-01-30', 1, 0), '2026-02-28')
  assert.equal(sumarPlazo30('2026-01-31', 1, 0), '2026-02-28')
  assert.equal(sumarPlazo30('2028-01-31', 1, 0), '2028-02-29')
  assert.equal(sumarPlazo30('2026-03-31', 1, 0), '2026-04-30')
  assert.equal(sumarPlazo30('2026-04-30', 0, 1), '2026-05-01')
  assert.equal(sumarPlazo30('2026-12-31', 2, 0), '2027-02-28')
  assert.equal(sumarPlazo30('2026-12-15', 1, 20), '2027-02-05')
  // datos que no sirven
  for (const [f, m, d] of [['no es fecha', 1, 0], ['2026-10-03', 0, 0], ['2026-10-03', -1, 0], ['2026-02-30', 1, 0], ['2026-10-03', 100000, 0], ['2026-10-03', 'x', 1]]) assert.equal(sumarPlazo30(f, m, d), '', `${f} ${m} ${d}`)
})

test('sumarPlazo30 es el inverso de DAYS360 y coherente con calcularFin del acta', () => {
  // inverso de DAYS360 durante dos años seguidos (incluye todos los fines de mes y los febreros)
  for (let i = 0; i < 740; i++) {
    const f = new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10)
    for (const [m, d] of [[0, 1], [0, 29], [0, 30], [1, 0], [2, 19], [3, 26], [8, 7]]) {
      const x = sumarPlazo30(f, m, d)
      assert.match(x, /^\d{4}-\d{2}-\d{2}$/)
      // (un día 29 o 30 que no existe en febrero cae en su último día: hasta 1 día de diferencia)
      const dif = Math.abs(dias360(f, x) - (m * 30 + d))
      assert.ok(dif === 0 || (dif <= 2 && x.slice(5, 7) === '02'), `${f} + ${m}m ${d}d = ${x}`)
    }
  }
  // calcularFin(inicio, M, D) y luego + (m, d) es calcularFin(inicio, M + m, D + d) (salvo la ambigüedad de un fin exacto el 28 o 29 de febrero)
  const valida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toISOString().slice(0, 10) === s
  let n = 0
  for (let i = 0; i < 730; i++) {
    const ini = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)
    for (const [M, D] of [[8, 0], [3, 7], [1, 19]]) {
      const fin = calcularFin(ini, M, D)
      if (!valida(fin) || ['02-28', '02-29'].includes(fin.slice(5))) continue
      for (const [a, b] of [[2, 19], [2, 26], [1, 0]]) {
        const esperado = calcularFin(ini, M + a, D + b)
        if (!valida(esperado)) continue
        n++
        assert.equal(sumarPlazo30(fin, a, b), esperado, `${ini}: ${M}m${D}d → ${fin} + ${a}m${b}d`)
      }
    }
  }
  assert.ok(n > 1000)
  assert.equal(dias360('2026-10-03', '2026-12-22'), 79)
  assert.equal(dias360('x', '2026-12-22'), null)
})

// ---------- el cálculo de los pagos nuevos ----------
test('calcularAdicion: el ejemplo confirmado (mes compartido 3 días RP 1370 + 27 días RP 10027) y la suma exacta', () => {
  const c = calcularAdicion({ finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 10169080, mensualidad: 3861676, rp1: '1370', rp2: '10027', numeroAdicion: 1 })
  assert.equal(c.ok, true)
  assert.equal(c.finNuevo, '2026-12-22')
  assert.equal(c.totalDias, 79)
  assert.deepEqual(c.filas.map((f) => [f.desde, f.hasta, f.dias, f.valor]), [['2026-10-04', '2026-10-31', 27, 3475508], ['2026-11-01', '2026-11-30', 30, 3861676], ['2026-12-01', '2026-12-22', 22, 2831896]])
  assert.deepEqual(c.filas[0].reparto, [{ rp: '1370', valor: 386168, dias: 3, adicion: false }, { rp: '10027', valor: 3475508, dias: 27, adicion: true }])
  assert.equal(386168 + 3475508, 3861676) // el mes compartido paga la mensualidad
  assert.equal(c.suma, 10169080)
  assert.equal(c.diferencia, 0)
  assert.equal(c.formula, 10169080)
  assert.ok(c.filas.every((f) => f.origen === 'calculado' && f.fecha === '' && f.reparto.length >= 1))
  assert.deepEqual(c.filas[1].reparto, [{ rp: '10027', valor: 3861676, dias: 30, adicion: true }])
  // los dos casos reales del anexo (26 días): 3 + 27 días en un mes compartido o no, la suma siempre es exacta
  const d = calcularAdicion({ finOriginal: '2026-09-26', meses: 2, dias: 26, valorAdicion: 12541334, mensualidad: 4374884, rp1: '1', rp2: '2' })
  assert.equal(d.finNuevo, '2026-12-22')
  assert.equal(d.suma, 12541334)
  assert.equal(d.filas[0].reparto[0].dias + d.filas[0].dias, 30)
})

test('calcularAdicion: fin a fin de mes (sin mes compartido), una adición dentro de un solo mes, redondeo y diferencias', () => {
  // el fin original es el último día de un mes: los pagos empiezan el mes siguiente y todos son de un RP
  const a = calcularAdicion({ finOriginal: '2026-09-30', meses: 2, dias: 0, valorAdicion: 2000000, mensualidad: 1000000, rp1: '1', rp2: '2' })
  assert.deepEqual(a.filas.map((f) => [f.desde, f.hasta, f.dias, f.valor]), [['2026-10-01', '2026-10-31', 30, 1000000], ['2026-11-01', '2026-11-30', 30, 1000000]])
  assert.ok(a.filas.every((f) => f.reparto.length === 1 && f.reparto[0].adicion))
  // fin original el 28 de febrero: también cuenta como fin de mes
  const f = calcularAdicion({ finOriginal: '2026-02-28', meses: 1, dias: 0, valorAdicion: 1000000, mensualidad: 1000000, rp1: '1', rp2: '2' })
  assert.deepEqual(f.filas.map((x) => [x.desde, x.hasta, x.dias]), [['2026-03-01', '2026-03-31', 30]])
  // la adición cabe en el mismo mes del fin: 3 días del RP 1 y 10 del RP 2
  const b = calcularAdicion({ finOriginal: '2026-10-03', meses: 0, dias: 10, valorAdicion: 333333, mensualidad: 1000000, rp1: '1', rp2: '2' })
  assert.equal(b.finNuevo, '2026-10-13')
  assert.equal(b.filas.length, 1)
  assert.deepEqual(b.filas[0].reparto.map((r) => [r.rp, r.dias, r.valor]), [['1', 3, 100000], ['2', 10, 333333]])
  // el último pago absorbe hasta 1 peso de sobrante para que sumen EXACTO
  const c = calcularAdicion({ finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 2633334, mensualidad: 1000000, rp2: '2' })
  assert.equal(c.suma, 2633334)
  assert.equal(c.diferencia, 1)
  assert.equal(c.filas.reduce((s, x) => s + x.valor, 0), 2633334)
  // más de 1 peso de diferencia: no se toca nada y la suma NO cuadra (la verificación lo marca como error)
  const e = calcularAdicion({ finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 2700000, mensualidad: 1000000, rp2: '2' })
  assert.equal(e.ok, true)
  assert.equal(e.suma, 2633333)
  assert.notEqual(e.suma, 2700000)
  // sin mensualidad: se reparte el valor de la adición por días y suma exacto
  const s = calcularAdicion({ finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 2700000, mensualidad: null, rp2: '2' })
  assert.equal(s.suma, 2700000)
  assert.equal(s.formula, null)
  // datos que no sirven
  for (const x of [{}, { finOriginal: 'x', meses: 1, dias: 0, valorAdicion: 5 }, { finOriginal: '2026-10-03', meses: 0, dias: 0, valorAdicion: 5 }, { finOriginal: '2026-10-03', meses: 1, dias: 0, valorAdicion: 0 }]) assert.equal(calcularAdicion(x).ok, false)
  // para toda fecha y todo plazo, los días de los pagos suman el plazo y el último pago termina en el nuevo fin
  for (let i = 0; i < 400; i += 3) {
    const fin = new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10)
    for (const [m, d] of [[0, 1], [1, 0], [2, 19], [5, 29]]) {
      const r = calcularAdicion({ finOriginal: fin, meses: m, dias: d, valorAdicion: 1234567, mensualidad: 1000000, rp1: '1', rp2: '2' })
      assert.equal(r.ok, true, `${fin} ${m} ${d}`)
      assert.equal(r.filas.reduce((x, y) => x + y.dias, 0), m * 30 + d)
      assert.equal(r.filas.at(-1).hasta, r.finNuevo)
      assert.equal(r.suma, r.filas.reduce((s, p) => s + p.valor, 0))
    }
  }
})

// ---------- el lector ----------
test('el lector separa cada dato de la adición (el CDP es SOLO el nuevo, el de la imputación presupuestal)', () => {
  for (const estilo of ['eol', 'plano', 'celdas']) {
    const r = analizarAdicion(adicion({ estilo }))
    assert.equal(r.ok, true, `${estilo}: ${JSON.stringify(r.advertencias)}`)
    const c = r.campos
    assert.equal(c.numeroAdicion, '1')
    assert.equal(c.numeroContrato, '2026029001')
    assert.equal(c.numeroProceso, 'CD-SSA-9999-2026')
    assert.equal(c.contratista, 'PRUEBA UNO PRUEBA DOS')
    assert.equal(c.identificacion, '1000000001')
    assert.match(c.objeto, /^PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA/)
    assert.match(c.objeto, /VIGENCIA 2026$/)
    assert.equal(c.valorInicial, 8000000)
    assert.equal(c.valorAdicion, 2633333)
    assert.equal(c.valorTotal, 10633333)
    assert.equal(c.mensualidad, 1000000)
    assert.deepEqual([c.plazoInicialMeses, c.plazoInicialDias, c.plazoMeses, c.plazoDias, c.plazoTotalMeses, c.plazoTotalDias], [8, 0, 2, 19, 10, 19])
    assert.deepEqual(c.cdp, { numero: '124', valor: null, fecha: '2041-09-05' }) // no el del contrato inicial (123 del 20 de enero)
    assert.equal(c.rubro, '05-3.8.1.1.1.1-2.3.2.02.02.009.41-20')
    assert.equal(c.rp2.numero, '') // el anexo no lo trae: se escribe a mano
    assert.equal(c.fechaSuscripcion, '')
    assert.ok(r.advertencias.every((a) => a.nivel === 'info'), JSON.stringify(r.advertencias))
  }
  // un solo CDP (el mismo del contrato), la fecha de suscripción cuando la trae y otro número de adición
  const u = analizarAdicion(adicion({ n: 2, dosCdp: false, cdpNuevo: '123 del 20 de enero de 2041', suscripcion: '4 de octubre de 2041' }))
  assert.equal(u.campos.numeroAdicion, '2')
  assert.deepEqual(u.campos.cdp, { numero: '123', valor: null, fecha: '2041-01-20' })
  assert.equal(u.campos.fechaSuscripcion, '2041-10-04')
  // plazo solo en días y valores distintos
  const d = analizarAdicion(adicion({ plazoAd: 'QUINCE (15) DÍAS CALENDARIO', valorAdicion: 500000 }))
  assert.deepEqual([d.campos.plazoMeses, d.campos.plazoDias], [0, 15])
})

test('lo que no se halla queda vacío con su advertencia: nunca se adivina; ilegible, otro documento y entradas raras no lanzan', () => {
  const sinValor = adicion().replace(/VALOR ADICIONAL[^\n]*\n/, 'VALOR ADICIONAL: N/A\n').replace(/SEGUNDO: ADICIONAR[^\n]*\n/, 'SEGUNDO: NADA.\n')
  const r = analizarAdicion(sinValor)
  assert.equal(r.ok, true)
  assert.equal(r.campos.valorAdicion, null)
  assert.ok(r.advertencias.some((a) => a.campo === 'valorAdicion' && a.nivel === 'error'))
  const sinCdp = analizarAdicion(adicion().replace(/TERCERO\.[^\n]*\n/, '').replace(/Certificado de Disponibilidad Presupuestal/g, 'Otro'))
  assert.equal(sinCdp.campos.cdp.numero, '')
  assert.ok(sinCdp.advertencias.some((a) => a.campo === 'cdp' && a.nivel === 'revisar'))
  const sinNumero = analizarAdicion(adicion().replace(/ANEXO ADICIÓN Y PRORROGA No\. 1 AL/g, 'ANEXO AL'))
  assert.equal(sinNumero.campos.numeroAdicion, '')
  assert.ok(sinNumero.advertencias.some((a) => a.campo === 'numeroAdicion' && a.nivel === 'error'))
  // la variante con la capa de texto ilegible
  const ile = analizarAdicion('qzx wvk jjh '.repeat(400))
  assert.equal(ile.ok, false)
  assert.equal(ile.ilegible, true)
  assert.equal(ile.motivo, 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.')
  assert.equal(legibilidadAdicion('�'.repeat(500)), 'ilegible')
  const raros = analizarAdicion('��'.repeat(400))
  assert.equal(raros.ilegible, true)
  const otro = analizarAdicion('Lorem ipsum dolor sit amet, el contrato de los que para con una '.repeat(30))
  assert.equal(otro.ok, false)
  assert.match(otro.motivo, /no parece una adición/)
  for (const x of [undefined, null, 5, {}, [], '', ' ']) assert.equal(analizarAdicion(x).ok, false)
})

test('ReDoS: 200 KB de basura o de texto hostil se analizan en menos de 200 ms', () => {
  const casos = ['lorem ipsum dolor sit amet '.repeat(8000), 'proceso no. contrato no. valor adicional plazo adicional adicion '.repeat(3000), 'a'.repeat(200000), ' '.repeat(200000), 'plazo adicional '.repeat(12000), `${adicion()}${'$ 1.'.repeat(40000)}`, '1.'.repeat(100000), 'imputacion presupuestal '.repeat(8000)]
  for (const t of casos) {
    const ini = performance.now()
    analizarAdicion(t.slice(0, 200000))
    assert.ok(performance.now() - ini < 200, `tardó ${Math.round(performance.now() - ini)} ms`)
  }
})

// ---------- las verificaciones ----------
const CONT = { numeroDocumento: '1000000001', valorOriginal: 8000000, valorAdiciones: 0, plazoMeses: 8, plazoDias: 0, plazoAdicionalDias: 0, mensualidad: 1000000, cdpNumero: '123', finActual: '2041-10-03', tieneActa: true, numerosAdiciones: [] }
const verificar = (campos, contrato = CONT, opc = {}) => {
  const calc = contrato ? calcularAdicion({ finOriginal: contrato.finActual, meses: campos.plazoMeses, dias: campos.plazoDias, valorAdicion: campos.valorAdicion, mensualidad: contrato.mensualidad, rp1: '456', rp2: campos.rp2?.numero ?? '', numeroAdicion: campos.numeroAdicion }) : null
  return verificarAdicion(campos, contrato, calc, { hoy: '2041-05-01', ...opc })
}
const campos = (extra = {}) => ({ ...analizarAdicion(adicion()).campos, rp2: { numero: '10027', valor: 2633333 }, ...extra })
const hay = (adv, campo, nivel) => adv.some((a) => a.campo === campo && a.nivel === nivel)

test('verificaciones: todo bien no avisa de nada serio; cada problema sale con su nivel', () => {
  const ok = verificar(campos())
  assert.equal(ok.some((a) => a.nivel === 'error' || a.nivel === 'revisar'), false, JSON.stringify(ok))
  assert.ok(hay(verificar(campos(), null), 'numeroContrato', 'error')) // contrato no cargado
  assert.match(verificar(campos(), null)[0].mensaje, /^Carga primero el contrato 2026029001\.$/)
  assert.ok(hay(verificar(campos(), { ...CONT, tieneActa: false, finActual: null }), 'numeroContrato', 'error')) // sin acta
  assert.ok(hay(verificar(campos({ identificacion: '1000000077' })), 'identificacion', 'error')) // cédula distinta
  assert.ok(hay(verificar(campos(), { ...CONT, numerosAdiciones: [1] }, { yaCargada: true }), 'numeroAdicion', 'info')) // ya existía
  assert.ok(hay(verificar(campos({ numeroAdicion: '3' })), 'numeroAdicion', 'revisar')) // no consecutivo
  assert.ok(hay(verificar(campos({ numeroAdicion: '2' }), { ...CONT, numerosAdiciones: [1] }), 'numeroAdicion', 'revisar') === false) // consecutivo
  assert.ok(hay(verificar(campos({ numeroAdicion: '1' }), { ...CONT, numerosAdiciones: [2] }), 'numeroAdicion', 'error')) // en orden
  assert.ok(hay(verificar(campos(), CONT, { hoy: '2041-11-01' }), 'fechaFin', 'revisar')) // contrato ya terminado: permite pero avisa
  assert.equal(verificar(campos(), CONT, { hoy: '2041-11-01' }).some((a) => a.nivel === 'error'), false)
  // valor contra la fórmula: el documento manda, solo avisa; y los pagos no suman → error
  const mal = verificar(campos({ valorAdicion: 2700000, valorTotal: 10700000, rp2: { numero: '10027', valor: 2700000 } }))
  assert.ok(hay(mal, 'valorAdicion', 'revisar'))
  assert.ok(hay(mal, 'cronograma', 'error'))
  // nuevo valor total contra valor anterior + adición
  assert.ok(hay(verificar(campos({ valorTotal: 9999999 })), 'valorTotal', 'revisar'))
  // más del 50 % del valor inicial
  const grande = verificar(campos({ plazoMeses: 6, plazoDias: 0, valorAdicion: 6000000, valorTotal: 14000000, plazoTotalMeses: 14, rp2: { numero: '1', valor: 6000000 } }))
  assert.ok(hay(grande, 'valorAdicion', 'revisar'))
  assert.ok(grande.some((a) => /50 %/.test(a.mensaje)))
  assert.equal(grande.some((a) => a.nivel === 'error'), false)
  // CDP y RP 2
  assert.ok(hay(verificar(campos({ cdp: { numero: '', valor: null, fecha: '' } })), 'cdp', 'revisar'))
  assert.ok(hay(verificar(campos({ rp2: { numero: '', valor: null } })), 'rp2.numero', 'revisar'))
  assert.ok(hay(verificar(campos({ rp2: { numero: '10027', valor: 5 } })), 'rp2.valor', 'revisar'))
  // plazo total y mensualidad del anexo
  assert.ok(hay(verificar(campos({ plazoTotalMeses: 11 })), 'plazoTotalMeses', 'revisar'))
  assert.ok(hay(verificar(campos({ mensualidad: 999 })), 'mensualidad', 'revisar'))
  // sin plazo o sin valor
  assert.ok(hay(verificar(campos({ plazoMeses: 0, plazoDias: 0 })), 'plazoMeses', 'error'))
})

test('validarAdicion: tipos, topes, claves peligrosas; nunca lanza; solo los campos conocidos', () => {
  const buena = { ...campos(), numeroAdicion: 1 }
  const v = validarAdicion(buena)
  assert.equal(v.ok, true, JSON.stringify(v.errores))
  assert.deepEqual(Object.keys(v.adicion).sort(), Object.keys(camposAdicionVacios()).sort())
  assert.equal(v.adicion.numeroAdicion, '1')
  for (const x of [null, undefined, 5, 'x', [], { ...buena, ['__proto__']: 1, constructor: 1 }]) {
    const r = validarAdicion(JSON.parse(typeof x === 'object' && x && !Array.isArray(x) ? '{"__proto__":{"a":1},"constructor":1}' : JSON.stringify(x ?? null)))
    assert.equal(r.ok, false)
  }
  const malas = [{ numeroAdicion: 0 }, { numeroAdicion: 100 }, { numeroAdicion: 'x' }, { numeroContrato: '12' }, { identificacion: '12' }, { plazoMeses: 0, plazoDias: 0 }, { plazoMeses: 500 }, { valorAdicion: 0 }, { valorAdicion: -5 }, { valorAdicion: 'mucho' }, { valorAdicion: null }, { fechaSuscripcion: '2041-02-31' }, { cdp: { numero: 'abc' } }, { cdp: [] }, { rp2: { numero: '1x' } }, { rp2: 5 }, { objeto: 'x'.repeat(3001) }, { rubro: '¿?' }]
  for (const m of malas) assert.equal(validarAdicion({ ...buena, ...m }).ok, false, JSON.stringify(m))
  assert.equal(validarAdicion({ ...buena, extra: 'x', hack: { a: 1 } }).ok, true)
  assert.equal('hack' in validarAdicion({ ...buena, hack: 1 }).adicion, false)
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
const editarDatos = (fn) => { const d = datos(); fn(d); fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d)) }
const textoDatos = () => { if (!fs.existsSync(process.env.DATOS_FILE)) return ''; const d = datos(); return JSON.stringify({ contratos: d.contratos, actas: d.contrato_actas, pagos: d.contrato_pagos, supervisores: d.supervisores, adiciones: d.contrato_adiciones, cuentas: d.users.map((u) => [u.usuario, u.acceso, u.activo, u.permisos, u.desactivada_por_vencimiento]) }) }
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

const T = {}
const ficha = (numero, cedula, extra = {}) => ({ numeroContrato: numero, numeroDocumento: cedula, tipoDocumento: 'CC', nombres: 'Prueba Uno', apellidos: 'Prueba Dos', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE SALUD AMBIENTAL', componenteTexto: 'SALUD AMBIENTAL', plazoMeses: 8, plazoDias: 0, valorTotal: 8000000, mensualidad: 1000000, baseFraccion: 30, cdpNumero: '123', ...extra })
const CRONO = [[1, '2041-02-02', '2041-02-28', 900000], ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => [i + 2, `2041-0${m}-01`, `2041-0${m}-${m === 4 || m === 6 || m === 9 ? '30' : '31'}`, 1000000]), [9, '2041-10-01', '2041-10-03', 100000]]
const filaActa = (numero, cedula, n) => ({
  numeroActa: `AIC-SSA-${n}-2041`, numeroContrato: numero, identificacionContratista: cedula, valorContrato: 8000000, fechaSuscripcion: '2041-01-29', fechaInicio: '2041-02-02', fechaFin: '2041-10-03', plazoMeses: 8, plazoDias: 0,
  cdp: { numero: '123', valor: 10000000, fecha: '2041-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2041-01-30' },
  supervisores: [{ identificacion: '2000000002', nombre: 'PERSONA SUPERVISORA INVENTADA', fechaDesignacion: '2041-02-02' }],
  cronograma: CRONO.map(([item, d, h, valor]) => ({ item, fecha: h, descripcion: `PERIODO ${d} AL ${h}`, desde: d, hasta: h, valor })),
})
// una adición lista para guardar (lo que la pantalla manda): el lector sobre el texto inventado + el RP 2 y el contrato
const filaAdicion = (numero, cedula, n, extra = {}, texto = {}) => ({ ...analizarAdicion(adicion({ numero, cedula, n, ...texto })).campos, rp2: { numero: '10027', valor: texto.valorAdicion ?? 2633333 }, ...extra })
const guardar = (filas, token = T.admin) => call('POST', '/api/contratos/adiciones/guardar', { body: { filas }, token })
const analizar = (texto, token = T.admin) => call('POST', '/api/contratos/adiciones/analizar', { body: { texto }, token })
const CLAVES_FICHA = ['id', 'numeroContrato', 'componenteId', 'componente', 'usuario', 'cuenta', 'cargadoPor', 'creado', 'actualizado', 'ficha', 'propio'].sort()

test('la novedad está registrada: nueva, con su guía, justo antes de «primera-apertura», con su permiso y su módulo de guía', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-adiciones')
  assert.ok(n)
  assert.ok(!n.interna)
  assert.equal(n.pasos.length, 3)
  assert.deepEqual(n.requiere, ['contratos-ficha-unica'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.ok(n.corto.split(' ').length <= 8, n.corto)
  assert.equal(NOVEDADES.indexOf(n) + 19, NOVEDADES.findIndex((x) => x.id === 'primera-apertura')) // «contratos-adiciones-fechas», «seguridad-ronda-1», «contratos-adiciones-pago-unico» y «contratos-adiciones-rp2-valor» van entre las dos
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'contratos-elegir-dato')
  assert.deepEqual(n.pasos.map((p) => p.objetivo), ['cargar-adiciones', 'adiciones-origen', 'adiciones-vista-previa'])
  const { PERMISOS, permisosOfrecidos } = await import('../shared/visitas.js')
  assert.equal(PERMISOS.find((p) => p.id === 'contratos.adiciones')?.novedad, 'contratos-adiciones')
  assert.equal(permisosOfrecidos({}).some((p) => p.id === 'contratos.adiciones'), false)
  const { GUIA } = await import('../shared/guia.js')
  const pasos = GUIA.find((m) => m.modulo === 'contratos').pasos.filter((p) => p.novedad === 'contratos-adiciones')
  assert.deepEqual(pasos.map((p) => p.objetivo), ['cargar-adiciones', 'adiciones-origen', 'adiciones-vista-previa'])
  assert.ok(pasos.every((p) => p.perm.includes('contratos.adiciones') && p.perm.includes('usuarios.admin')))
  // los data-guia existen en el código
  const src = ['src/pages/Contratos.tsx', 'src/pages/contratos/Adiciones.tsx'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  for (const o of ['cargar-adiciones', 'adiciones-origen', 'adiciones-vista-previa']) assert.ok(src.includes(`data-guia="${o}"`), o)
  assert.ok(fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8').includes('data-guia="ficha-adiciones"'))
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-adiciones\.test\.js/)
})

test('SIN la novedad: las rutas de adiciones no existen, el permiso no aparece y la ficha es idéntica a la de las actas', async () => {
  for (const id of ['contratos-carga', 'admin-componente-permisos', 'permisos-modulo', 'historial', 'contratos-actas-inicio', 'contratos-ficha-unica', 'primer-ingreso-cedula']) await aprobar(id)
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
  T.p3 = await crear('activador.sa', 'Activador SA', { componenteId: T.sa.id })
  const dar = (u, permisos) => call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.admin })
  assert.equal((await dar(T.adminA, ['contratos.cargar', 'permisos.componente', 'usuarios.componente'])).status, 200)
  assert.equal((await dar(T.adminB, ['contratos.cargar', 'permisos.componente', 'usuarios.componente'])).status, 200)
  assert.equal((await dar(T.p3, ['contratos.activar'])).status, 200)
  const cargar = async (f) => (await call('POST', '/api/contratos/guardar', { body: { filas: [f] }, token: T.admin })).data.resultados[0]
  T.c1 = await cargar({ ...ficha('2026029001', '1000000001'), componenteId: T.sa.id })
  T.c2 = await cargar({ ...ficha('2026029002', '1000000002'), componenteId: T.vs.id })
  T.c3 = await cargar({ ...ficha('2026029003', '1000000003'), componenteId: T.sa.id }) // sin acta
  T.c4 = await cargar({ ...ficha('2026029004', '1000000004'), componenteId: T.sa.id })
  T.c5 = await cargar({ ...ficha('2026029005', '1000000005'), componenteId: T.sa.id })
  for (const c of [T.c1, T.c2, T.c3, T.c4, T.c5]) assert.equal(c.estado, 'creado', JSON.stringify(c))
  for (const [c, num, ced, n] of [[T.c1, '2026029001', '1000000001', 9001], [T.c2, '2026029002', '1000000002', 9002], [T.c4, '2026029004', '1000000004', 9004], [T.c5, '2026029005', '1000000005', 9005]]) {
    const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [{ ...filaActa(num, ced, n), contratoId: c.contratoId }] }, token: T.admin })
    assert.equal(r.data.resultados[0].estado, 'creado', JSON.stringify(r.data))
  }
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  T.t3 = (await entrar('activador.sa', 'Clave-12345')).data
  await reiniciarLimites()
  const antes = textoDatos()
  for (const [m, p, body] of [['POST', '/api/contratos/adiciones/analizar', { texto: adicion() }], ['POST', '/api/contratos/adiciones/guardar', { filas: [] }], ['GET', '/api/contratos/adiciones/lo-que-sea'], ['POST', `/api/contratos/${T.c1.contratoId}/activar-cuenta`, {}]]) {
    for (const token of [T.admin, T.tA, undefined]) {
      const r = await call(m, p, { body, token })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NOVELTY_PENDING')
    }
  }
  assert.equal((await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: 'x'.repeat(550000) }, token: T.admin })).data.code, 'NOVELTY_PENDING')
  assert.equal(textoDatos(), antes)
  // el permiso no aparece en ninguna lista ni se puede dar
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  assert.equal(JSON.stringify(pm.data).includes('contratos.adiciones'), false)
  assert.equal(JSON.stringify((await call('GET', '/api/usuarios', { token: T.admin })).data).includes('contratos.adiciones'), false)
  assert.equal((await dar(T.p1, ['contratos.adiciones'])).status, 400)
  assert.equal((await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.adiciones'] }, token: T.admin })).status, 400)
  const g = await entrar('admin', 'Admin-1234')
  assert.equal(g.data.usuario.permisos.includes('contratos.adiciones'), false)
  // la ficha, sin la novedad: sin adiciones, sin reparto, sin fin original, y una cuenta inactiva a mano no ofrece nada
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  assert.equal(f.status, 200)
  assert.equal(f.text.includes('adiciones'), false)
  assert.equal(f.text.includes('reparto'), false)
  assert.equal(f.text.includes('finOriginal'), false)
  assert.equal(f.text.includes('activarCuenta'), false)
  T.fichaAntes = f.data.contrato
  assert.ok(CLAVES_FICHA.every((k) => k in T.fichaAntes))
  // al vencer la fecha de fin, la cuenta se desactiva SIN la marca de vencimiento (idéntico a hoy)
  const { cuentaVencida } = await import('../server/src/activacion.js')
  const { usuarioPorId } = await import('../server/src/datos.js')
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c5.contratoId).fecha_fin = '2020-01-01'; Object.assign(d.users.find((u) => u.usuario === '1000000005'), { acceso: 'activa', activo: true }) })
  const u5 = await usuarioPorId(d5(T.c5))
  assert.equal(await cuentaVencida(u5), '2020-01-01')
  const x5 = datos().users.find((u) => u.usuario === '1000000005')
  assert.equal(x5.activo, false)
  assert.equal('desactivada_por_vencimiento' in x5, false)
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c5.contratoId).fecha_fin = '2041-10-03'; Object.assign(d.users.find((u) => u.usuario === '1000000005'), { acceso: 'completa', activo: false }) })
})
const d5 = (c) => datos().contratos.find((x) => x.id === c.contratoId).user_id

test('CON la novedad: el permiso aparece; el general lo tiene; el administrador de componente NO lo recibe por defecto; se reparte con las reglas de siempre', async () => {
  await aprobar('contratos-adiciones')
  await reiniciarLimites()
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  const p = pm.data.permisos.find((x) => x.id === 'contratos.adiciones')
  assert.ok(p)
  assert.equal(p.label, 'Cargar adiciones de su componente')
  const g = await entrar('admin', 'Admin-1234')
  assert.ok(g.data.usuario.permisos.includes('contratos.adiciones'))
  const a = await entrar('admin.sa', 'Clave-12345')
  assert.equal(a.data.usuario.permisos.includes('contratos.adiciones'), false) // no va por defecto
  const previo = await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: adicion() }, token: T.tA })
  assert.equal(previo.status, 403)
  assert.equal(previo.data.code, 'NO_PERM')
  // el general se lo da a A y a B; A lo reparte a su gente; B (que no lo tiene aún) no
  assert.equal((await call('PUT', `/api/usuarios/${T.adminA.id}`, { body: { permisos: ['contratos.cargar', 'contratos.adiciones', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  const dar = (u, permisos, token) => call('PUT', `/api/permisos/${u.id}`, { body: { permisos }, token })
  const ok = await dar(T.p1, ['contratos.adiciones'], T.tA)
  assert.equal(ok.status, 200, ok.text)
  assert.ok(ok.data.usuario.permisos.includes('contratos.adiciones'))
  const fuera = await dar(T.p2, ['contratos.adiciones'], T.tA)
  assert.ok([403, 404].includes(fuera.status), String(fuera.status))
  const sinTener = await dar(T.p2, ['contratos.adiciones'], T.tB)
  assert.equal(sinTener.status, 403)
  assert.equal(sinTener.data.code, 'PERMISO_NO_DELEGABLE')
  assert.equal((await dar(T.p1, ['contratos.adiciones.todo'], T.admin)).status, 400)
  T.tp1 = (await entrar('persona.sa', 'Clave-12345')).data.token
  // B lo recibe del general para probar el alcance (Vigilancia)
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'contratos.adiciones', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
})

test('analizar: no escribe nada, dice el contrato, calcula el nuevo fin y los pagos y avisa de lo que no cuadra; pide permiso y alcance', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  const r = await analizar(adicion(), T.tA)
  assert.equal(r.status, 200, r.text)
  assert.equal(r.data.ok, true)
  assert.equal(r.data.campos.numeroAdicion, '1')
  assert.equal(r.data.yaCargada, false)
  assert.deepEqual(r.data.contrato, { id: T.c1.contratoId, numeroContrato: '2026029001', componenteId: T.sa.id, componente: 'Salud Ambiental', nombreContratista: 'Prueba Uno Prueba Dos', tieneActa: true, finActual: '2041-10-03', adiciones: 0 })
  assert.equal(r.data.calculo.finNuevo, '2041-12-22')
  assert.equal(r.data.calculo.filas.length, 3)
  assert.equal(r.data.calculo.suma, 2633333)
  assert.deepEqual(r.data.calculo.filas[0].reparto.map((x) => [x.rp, x.dias, x.valor]), [['456', 3, 100000], ['', 27, 900000]]) // el RP 2 se escribe en la vista previa
  assert.ok(r.data.comunes.every((c) => c.estado === 'coincide' || c.campo === 'objeto' || c.campo === 'numeroProceso'), JSON.stringify(r.data.comunes))
  assert.ok(r.data.advertencias.some((a) => a.campo === 'rp2.numero' && a.nivel === 'revisar'))
  assert.equal(r.data.advertencias.some((a) => a.nivel === 'error'), false, JSON.stringify(r.data.advertencias))
  assert.equal(textoDatos(), antes)
  // contrato no cargado, sin acta, cédula distinta, de otro componente
  const sin = await analizar(adicion({ numero: '2026029999' }), T.tA)
  assert.equal(sin.data.contrato, null)
  assert.ok(sin.data.advertencias.some((a) => a.nivel === 'error' && /Carga primero el contrato 2026029999/.test(a.mensaje)))
  const sinActa = await analizar(adicion({ numero: '2026029003', cedula: '1000000003' }), T.tA)
  assert.ok(sinActa.data.advertencias.some((a) => a.nivel === 'error' && /acta de inicio/.test(a.mensaje)))
  assert.equal(sinActa.data.calculo, null)
  assert.ok((await analizar(adicion({ cedula: '1000000077' }), T.tA)).data.advertencias.some((a) => a.campo === 'identificacion' && a.nivel === 'error'))
  const otro = await analizar(adicion({ numero: '2026029002', cedula: '1000000002' }), T.tA)
  assert.equal(otro.data.contrato, null)
  assert.ok(otro.data.advertencias.some((a) => a.nivel === 'error' && /otro componente/.test(a.mensaje)))
  assert.equal(otro.text.includes('Prueba'), false)
  assert.equal((await analizar(adicion({ numero: '2026029002', cedula: '1000000002' }), T.admin)).data.contrato.componente, 'Vigilancia en Salud Pública')
  // ilegible, sin texto, enorme, sin sesión
  const ile = await analizar('qzx wvk jjh '.repeat(400), T.tA)
  assert.equal(ile.data.ilegible, true)
  assert.equal(ile.data.motivo, 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.')
  assert.equal((await call('POST', '/api/contratos/adiciones/analizar', { body: {}, token: T.tA })).status, 400)
  assert.equal((await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: 5 }, token: T.tA })).status, 400)
  assert.equal((await analizar('x'.repeat(200001), T.tA)).status, 413)
  assert.equal((await analizar('x'.repeat(650000), T.tA)).status, 413)
  assert.equal((await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: adicion() } })).status, 401)
  assert.equal(textoDatos(), antes)
})

test('guardar: extiende el contrato (fin, valor, pagos con su reparto por RP, RP 2), sin tocar el contrato original ni el acta; Historial sin datos sensibles', async () => {
  await reiniciarLimites()
  const antes = datos()
  const c1 = antes.contratos.find((c) => c.id === T.c1.contratoId)
  assert.equal(c1.fecha_fin, '2041-10-03')
  const r = await guardar([filaAdicion('2026029001', '1000000001', 1, { contratoId: T.c1.contratoId })], T.tA)
  assert.equal(r.status, 200, r.text)
  const x = r.data.resultados[0]
  assert.equal(x.estado, 'creado', JSON.stringify(x))
  assert.equal(x.contratoId, T.c1.contratoId)
  assert.equal(x.nuevoFin, '2041-12-22')
  assert.equal(x.preguntarActivar, undefined)
  const d = datos()
  const c = d.contratos.find((y) => y.id === T.c1.contratoId)
  assert.equal(c.fecha_fin, '2041-12-22')
  assert.equal(c.fecha_fin_original, '2041-10-03')
  assert.equal(c.valor_adiciones, 2633333)
  assert.equal(c.fecha_inicio, '2041-02-02')
  assert.equal(c.ficha.valorTotal, 8000000) // el contrato original no se toca
  assert.equal(d.contrato_adiciones.length, 1)
  const a = d.contrato_adiciones[0]
  assert.deepEqual([a.numero_adicion, a.plazo_meses, a.plazo_dias, a.valor, a.fin_anterior, a.fin_nuevo, a.cargado_por], [1, 2, 19, 2633333, '2041-10-03', '2041-12-22', T.adminA.id])
  assert.deepEqual(a.rp2, { numero: '10027', valor: 2633333 })
  assert.equal(a.cdp.numero, '124')
  const pagos = d.contrato_pagos.filter((p) => p.contrato_id === T.c1.contratoId)
  assert.equal(pagos.length, 9 + 3)
  assert.equal(pagos.filter((p) => p.origen === 'acta').reduce((s, p) => s + p.valor, 0), 8000000) // los del acta, intactos
  const nuevos = pagos.filter((p) => p.origen === 'calculado').sort((p, q) => p.item - q.item)
  assert.deepEqual(nuevos.map((p) => [p.item, p.desde, p.hasta, p.valor]), [[10, '2041-10-04', '2041-10-31', 900000], [11, '2041-11-01', '2041-11-30', 1000000], [12, '2041-12-01', '2041-12-22', 733333]])
  assert.equal(nuevos.reduce((s, p) => s + p.valor, 0), 2633333)
  assert.deepEqual(nuevos[0].reparto, [{ rp: '456', valor: 100000, dias: 3, adicion: false }, { rp: '10027', valor: 900000, dias: 27, adicion: true }])
  assert.ok(pagos.filter((p) => p.origen === 'acta').every((p) => p.reparto.length === 0))
  assert.equal(d.contrato_actas.length, antes.contrato_actas.length)
  // «primer-ingreso» y la vigencia de la cuenta leen el fin del contrato: ahora llega hasta el nuevo fin
  const { vigenciaDeCuenta } = await import('../server/src/datos.js')
  assert.equal((await vigenciaDeCuenta(c.user_id)).fin, '2041-12-22')
  // Historial: solo «Cargó la adición N del contrato N»
  await new Promise((ok) => setTimeout(ok, 300))
  const mov = (datos().historial ?? []).filter((m) => m.modulo === 'Contratos' && /adici/.test(m.accion))
  assert.deepEqual(mov.map((m) => m.accion), ['Cargó la adición 1 del contrato 2026029001'])
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión' && m.modulo !== 'Usuarios'))
  for (const prohibido of ['1000000001', '2633333', '8000000', 'Prueba Uno', 'PRUEBA UNO', '10027', '2041-12-22', 'SUPERVISORA']) assert.equal(todo.includes(prohibido), false, prohibido)
})

test('guardar es idempotente: reenviar o enviar dos veces a la vez no duplica; varias adiciones en orden; la de un número anterior es un error', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  const dos = await guardar([filaAdicion('2026029001', '1000000001', 1, { contratoId: T.c1.contratoId })], T.tA)
  assert.equal(dos.data.resultados[0].estado, 'ya-existia')
  assert.equal(textoDatos(), antes)
  // sin contratoId (por el número)
  assert.equal((await guardar([filaAdicion('2026029001', '1000000001', 1)], T.tA)).data.resultados[0].estado, 'ya-existia')
  // dos envíos a la vez de la adición 2: gana uno
  const f2 = () => filaAdicion('2026029001', '1000000001', 2, { contratoId: T.c1.contratoId, rp2: { numero: '10028', valor: 1000000 }, plazoMeses: 1, plazoDias: 0, valorAdicion: 1000000, valorTotal: 11633333 }, { valorAdicion: 1000000 })
  const [a, b] = await Promise.all([guardar([f2()], T.tA), guardar([f2()], T.tA)])
  const estados = [a.data.resultados[0].estado, b.data.resultados[0].estado].sort()
  assert.deepEqual(estados, ['creado', 'ya-existia'])
  const d = datos()
  assert.equal(d.contrato_adiciones.filter((x) => x.contrato_id === T.c1.contratoId).length, 2)
  const c = d.contratos.find((y) => y.id === T.c1.contratoId)
  assert.equal(c.fecha_fin, '2042-01-22') // desde el nuevo fin de la adición 1 + 1 mes
  assert.equal(c.fecha_fin_original, '2041-10-03') // se conserva el ORIGINAL
  assert.equal(c.valor_adiciones, 3633333)
  const nuevos = d.contrato_pagos.filter((p) => p.contrato_id === T.c1.contratoId && p.origen === 'calculado').sort((p, q) => p.item - q.item)
  assert.equal(nuevos.length, 5)
  assert.deepEqual(nuevos.slice(3).map((p) => [p.item, p.desde, p.hasta, p.valor]), [[13, '2041-12-23', '2041-12-31', 266667], [14, '2042-01-01', '2042-01-22', 733333]])
  assert.deepEqual(nuevos[3].reparto.map((r) => [r.rp, r.dias, r.valor]), [['10027', 22, 733333], ['10028', 8, 266667]]) // el mes compartido: 22 días de la adición 1 y 8 de la 2
  assert.equal(nuevos.slice(3).reduce((s, p) => s + p.valor, 0), 1000000)
  // la adición 1 de nuevo (anterior a la 2): ya existía; una adición 1 nueva en otro contrato no se mezcla
  assert.equal((await guardar([filaAdicion('2026029001', '1000000001', 1)], T.tA)).data.resultados[0].estado, 'ya-existia')
  // no consecutiva (la 5 después de la 2): se permite (en la vista previa solo avisa)
  const salto = await guardar([filaAdicion('2026029001', '1000000001', 5, { rp2: { numero: '10029', valor: 266667 }, plazoMeses: 0, plazoDias: 8, valorAdicion: 266667, valorTotal: 11900000 }, { valorAdicion: 266667 })], T.tA)
  assert.equal(salto.data.resultados[0].estado, 'creado', JSON.stringify(salto.data))
  // y la 3 DESPUÉS de la 5 es un error de orden
  const atras = await guardar([filaAdicion('2026029001', '1000000001', 3, { rp2: { numero: '10030', valor: 266667 }, plazoMeses: 0, plazoDias: 8, valorAdicion: 266667 }, { valorAdicion: 266667 })], T.tA)
  assert.equal(atras.data.resultados[0].estado, 'error')
  assert.match(atras.data.resultados[0].motivo, /en orden/)
})

test('fin en el día 29 o 30 de febrero: una adición posterior NO pierde días (finLogico360, cuenta desde el fin original)', () => {
  const sumas = (fin0, trozos) => {
    // encadenando adición por adición, con el día lógico derivado desde el fin original
    let fin = fin0
    let prev = 0
    for (const d of trozos) {
      const dia = finLogico360(fin, fin0, prev)
      fin = sumarPlazo30(fin, 0, d, dia ?? undefined)
      prev += d
    }
    return fin
  }
  // año NO bisiesto: 2027-01-30 + 29 días = día lógico 29 de febrero (guardado 28-feb); + 1 día = día 30 (28-feb); + 2 = 1-mar... debe dar lo mismo que sumar todo de una vez
  for (const trozos of [[29, 1], [30, 1], [29, 2], [29, 29], [30, 30], [29, 1, 1], [28, 1, 1, 1]]) {
    const junto = sumarPlazo30('2027-01-30', 0, trozos.reduce((a, b) => a + b, 0))
    assert.equal(sumas('2027-01-30', trozos), junto, `no bisiesto ${trozos}`)
  }
  // año bisiesto (2028): febrero tiene 29; el 29-feb real es el día lógico 29 (no 30)
  for (const trozos of [[29, 1], [29, 2], [28, 1, 1], [30, 30], [29, 29]]) {
    assert.equal(sumas('2028-01-30', trozos), sumarPlazo30('2028-01-30', 0, trozos.reduce((a, b) => a + b, 0)), `bisiesto ${trozos}`)
  }
  // el caso concreto: fin vigente 2027-02-28 que es día lógico 29 → el siguiente día pagado es el 30 de febrero (1 día lógico), no el 1 de marzo
  assert.equal(sumarPlazo30('2027-01-30', 0, 29), '2027-02-28')
  assert.equal(finLogico360('2027-02-28', '2027-01-30', 29), 29)
  assert.equal(finLogico360('2027-02-28', '2027-01-30', 30), 30) // día 30: igual que hoy
  assert.equal(sumarPlazo30('2027-02-28', 0, 1, 29), '2027-02-28') // lógico 29 + 1 = día 30 de febrero (fin de mes)
  assert.equal(sumarPlazo30('2027-02-28', 0, 1), '2027-03-01') // SIN el día lógico se perdía el día (comportamiento viejo)
  assert.equal(finLogico360('2028-02-29', '2028-01-30', 29), 29) // bisiesto: 29-feb real = día lógico 29
  assert.equal(finLogico360('2027-02-28', '2027-01-30', 28), 28) // día lógico 28 (el 28-feb real, no es 29 ni 30)
  assert.equal(finLogico360('2027-02-28', '2027-01-30', 5), null) // no reproduce el fin guardado: se ignora
  assert.equal(finLogico360('2027-02-28', '', 29), null)
  assert.equal(finLogico360('2027-02-28', '2027-01-30', 0), null)
  // calcularAdicion con día lógico 29: el primer pago es de 1 día (el 30 de febrero) + el resto de marzo; el total de días siempre cuadra
  for (const [fin, o] of [['2027-02-28', '2027-01-30'], ['2028-02-29', '2028-01-30']]) {
    const dia = finLogico360(fin, o, fin.startsWith('2027') ? 29 : 29)
    assert.equal(dia, 29)
    const c = calcularAdicion({ finOriginal: fin, diaFin: dia, meses: 1, dias: 0, valorAdicion: 1000000, mensualidad: 1000000, rp1: '1', rp2: '2' })
    assert.equal(c.ok, true)
    assert.equal(c.totalDias, 30)
    assert.equal(c.filas.reduce((s, f) => s + f.dias, 0), 30)
    assert.equal(c.filas[0].dias, 1)
    assert.equal(c.filas[0].desde, fin) // el día lógico 30 de febrero cae en el último día real de febrero
    assert.equal(c.suma, 1000000)
    assert.equal(c.finNuevo, sumarPlazo30(fin, 1, 0, 29))
    assert.deepEqual(c.filas[0].reparto.map((r) => [r.rp, r.dias]), [['1', 29], ['2', 1]])
  }
  // sin día lógico (o con día 30) todo queda exactamente como antes
  const antes = calcularAdicion({ finOriginal: '2027-02-28', meses: 1, dias: 0, valorAdicion: 1000000, mensualidad: 1000000, rp1: '1', rp2: '2' })
  assert.deepEqual(antes.filas.map((f) => [f.desde, f.hasta, f.dias]), [['2027-03-01', '2027-03-31', 30]])
})

test('guardar revalida todo en el servidor: contrato inexistente, sin acta, cédula distinta, pagos que no suman, datos malos, claves peligrosas; máximo 5 filas', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  const caso = async (fila, patron, token = T.tA) => {
    const r = await guardar([fila], token)
    assert.equal(r.status, 200, r.text)
    assert.equal(r.data.resultados[0].estado, 'error', JSON.stringify(r.data))
    assert.match(r.data.resultados[0].motivo, patron)
  }
  await caso(filaAdicion('2026029999', '1000000001', 1), /Carga primero el contrato 2026029999/)
  await caso(filaAdicion('2026029003', '1000000003', 1, { contratoId: T.c3.contratoId }), /acta de inicio/) // contrato sin acta
  await caso(filaAdicion('2026029004', '1000000077', 1, { contratoId: T.c4.contratoId }), /cédula/)
  await caso(filaAdicion('2026029004', '1000000004', 1, { contratoId: T.c1.contratoId }), /no es del contrato elegido/)
  await caso(filaAdicion('2026029004', '1000000004', 1, { contratoId: 'x' }), /no es válido/)
  await caso(filaAdicion('2026029004', '1000000004', 1, { valorAdicion: 9999999, valorTotal: null, rp2: { numero: '1', valor: 9999999 } }), /no es el valor de la adición/) // los pagos no suman
  await caso(filaAdicion('2026029004', '1000000004', 1, { plazoMeses: 0, plazoDias: 0 }), /plazo/)
  await caso(filaAdicion('2026029004', '1000000004', 0), /número de la adición/)
  await caso(filaAdicion('2026029004', '1000000004', 1, { valorAdicion: -5 }), /valor|número entero/)
  await caso(JSON.parse('{"__proto__":{"x":1},"numeroAdicion":1,"numeroContrato":"2026029004"}'), /formato esperado/)
  const rr = await guardar([5, null, 'x', []], T.tA)
  assert.equal(rr.status, 200)
  assert.ok(rr.data.resultados.every((x) => x.estado === 'error'))
  assert.equal((await guardar([], T.tA)).status, 400)
  assert.equal((await call('POST', '/api/contratos/adiciones/guardar', { body: {}, token: T.tA })).status, 400)
  assert.equal((await guardar(Array(6).fill(filaAdicion('2026029004', '1000000004', 1)), T.tA)).status, 400)
  assert.equal(textoDatos(), antes)
})

test('permisos y alcance: solo en el componente del contrato; sin permiso o sin sesión no entra nadie', async () => {
  await reiniciarLimites()
  const antes = textoDatos()
  // B (con el permiso, de Vigilancia) intenta el contrato 4 (Salud Ambiental), por su id o por su número
  for (const extra of [{ contratoId: T.c4.contratoId }, {}]) {
    const r = await guardar([filaAdicion('2026029004', '1000000004', 1, extra)], T.tB)
    assert.equal(r.data.resultados[0].estado, 'error')
    assert.match(r.data.resultados[0].motivo, /otro componente/)
  }
  // y A, el contrato de Vigilancia
  const a2 = await guardar([filaAdicion('2026029002', '1000000002', 1, { contratoId: T.c2.contratoId })], T.tA)
  assert.match(a2.data.resultados[0].motivo, /otro componente/)
  assert.equal(textoDatos(), antes)
  // sin el permiso: quien solo ve contratos y quien solo envía enlaces; y sin sesión
  assert.equal((await call('PUT', `/api/permisos/${T.p2.id}`, { body: { permisos: ['contratos.ver'] }, token: T.admin })).status, 200)
  const t2 = (await entrar('persona.vsp', 'Clave-12345')).data.token
  for (const [ruta, token] of [['analizar', t2], ['guardar', t2], ['analizar', T.t3.token], ['guardar', T.t3.token], ['analizar', undefined], ['guardar', undefined]]) {
    const r = await call('POST', `/api/contratos/adiciones/${ruta}`, { body: { texto: adicion(), filas: [filaAdicion('2026029004', '1000000004', 1)] }, token })
    assert.equal(r.status, token ? 403 : 401, ruta)
    if (token) assert.equal(r.data.code, 'NO_PERM')
  }
  // el permiso de «cargar actas» o de «cargar contratos» no basta
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  assert.equal((await analizar(adicion(), (await entrar('admin.vsp', 'Clave-12345')).data.token)).status, 403)
  assert.equal((await call('PUT', `/api/usuarios/${T.adminB.id}`, { body: { permisos: ['contratos.cargar', 'contratos.adiciones', 'permisos.componente', 'usuarios.componente'] }, token: T.admin })).status, 200)
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  // la persona de Salud Ambiental con el permiso (se lo dio A) carga en su componente
  const p1 = await guardar([filaAdicion('2026029004', '1000000004', 1, { contratoId: T.c4.contratoId })], T.tp1)
  assert.equal(p1.data.resultados[0].estado, 'creado', JSON.stringify(p1.data))
})

test('la cuenta: si la desactivó el SISTEMA por vencimiento se reactiva sola; si la desactivó una persona a mano, se pregunta (nunca es automático)', async () => {
  await reiniciarLimites()
  const usuarioDe = (c) => datos().users.find((u) => u.id === datos().contratos.find((x) => x.id === c.contratoId).user_id)
  // el contrato 4 ya tiene su adición 1 (de la prueba anterior); la cuenta del contrato 5 la inactiva el SISTEMA al vencer; la del contrato 2, una persona a mano
  editarDatos((d) => {
    Object.assign(d.users.find((u) => u.usuario === '1000000005'), { acceso: 'activa', activo: true })
    d.contratos.find((c) => c.id === T.c5.contratoId).fecha_fin = '2020-01-01'
    Object.assign(d.users.find((u) => u.usuario === '1000000002'), { acceso: 'activa', activo: false })
  })
  // el sistema, al ver el contrato vencido, la desactiva Y deja su marca (ahora que la novedad está aprobada)
  const { cuentaVencida } = await import('../server/src/activacion.js')
  const { usuarioPorId } = await import('../server/src/datos.js')
  assert.equal(await cuentaVencida(await usuarioPorId(usuarioDe(T.c5).id)), '2020-01-01')
  assert.equal(usuarioDe(T.c5).activo, false)
  assert.equal(usuarioDe(T.c5).desactivada_por_vencimiento, '2020-01-01')
  // una persona inactiva a mano (contrato 2: cuenta activa, inactiva, SIN marca) y otra inactiva a mano en el contrato 5
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c5.contratoId).fecha_fin = '2041-10-03' }) // el acta dice 3 de octubre de 2041
  // contrato 5 (por vencimiento): llega una adición hasta el 22 de diciembre de 2041 → se reactiva sola
  const r5 = await guardar([filaAdicion('2026029005', '1000000005', 1, { contratoId: T.c5.contratoId })], T.tA)
  assert.equal(r5.data.resultados[0].estado, 'creado', JSON.stringify(r5.data))
  assert.equal(r5.data.resultados[0].reactivada, true)
  assert.equal(r5.data.resultados[0].preguntarActivar, undefined)
  assert.equal(usuarioDe(T.c5).activo, true)
  assert.equal(usuarioDe(T.c5).desactivada_por_vencimiento ?? null, null)
  // contrato 2 (a mano): NO se toca y se pregunta
  const r2 = await guardar([filaAdicion('2026029002', '1000000002', 1, { contratoId: T.c2.contratoId })], T.admin)
  const x2 = r2.data.resultados[0]
  assert.equal(x2.estado, 'creado', JSON.stringify(r2.data))
  assert.equal(x2.reactivada, false)
  assert.deepEqual(x2.preguntarActivar, { contratoId: T.c2.contratoId, numeroContrato: '2026029002', nuevoFin: '2041-12-22' })
  assert.equal(usuarioDe(T.c2).activo, false)
  // una cuenta que nunca se activó por su enlace (completa) no pregunta nada ni se toca
  const r4 = datos().users.find((u) => u.usuario === '1000000004')
  assert.equal(r4.activo, false)
  assert.equal(r4.acceso, 'completa')
  // la ficha, para quien puede, ofrece activarla; para quien no, nada
  const f = await call('GET', `/api/contratos/${T.c2.contratoId}`, { token: T.admin })
  assert.deepEqual(f.data.contrato.activarCuenta, { puede: true, nuevoFin: '2041-12-22', desactivadaPor: 'persona' })
  assert.equal((await call('GET', `/api/contratos/${T.c2.contratoId}`, { token: T.tB })).data.contrato.activarCuenta?.puede, true) // B es de ese componente y tiene el permiso
  assert.equal((await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })).data.contrato.activarCuenta, undefined)
  // POST /api/contratos/:id/activar-cuenta: permisos y alcance
  const url = `/api/contratos/${T.c2.contratoId}/activar-cuenta`
  assert.equal((await call('POST', url, { body: {} })).status, 401)
  assert.equal((await call('POST', url, { body: {}, token: T.t3.token })).status, 403) // «enviar enlaces» no basta
  assert.equal((await call('POST', url, { body: {}, token: T.tA })).status, 404) // A es de otro componente
  assert.equal((await call('POST', '/api/contratos/99999/activar-cuenta', { body: {}, token: T.admin })).status, 404)
  assert.equal(usuarioDe(T.c2).activo, false) // «No, dejarla inactiva»: no se llama al endpoint y se queda inactiva
  const si = await call('POST', url, { body: {}, token: T.tB })
  assert.equal(si.status, 200, si.text)
  assert.equal(si.data.estado, 'activada')
  assert.equal(usuarioDe(T.c2).activo, true)
  // idempotente
  const otra = await call('POST', url, { body: {}, token: T.admin })
  assert.equal(otra.data.estado, 'ya-activa')
  // la ficha ya no la ofrece
  assert.equal((await call('GET', url.replace('/activar-cuenta', ''), { token: T.admin })).data.contrato.activarCuenta, undefined)
  // revalida: si el contrato ya terminó no se activa; si la cuenta nunca se activó por enlace, tampoco
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c2.contratoId).fecha_fin = '2020-01-01'; Object.assign(d.users.find((u) => u.usuario === '1000000002'), { activo: false }) })
  const pasado = await call('POST', url, { body: {}, token: T.admin })
  assert.equal(pasado.status, 409)
  assert.match(pasado.data.error, /terminó el 01\/01\/2020/)
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c2.contratoId).fecha_fin = '2041-12-22' })
  const noAplica = await call('POST', `/api/contratos/${T.c4.contratoId}/activar-cuenta`, { body: {}, token: T.admin })
  assert.equal(noAplica.status, 409)
  // Historial: «Activó la cuenta del contrato N», sin datos sensibles
  await new Promise((ok) => setTimeout(ok, 300))
  const acts = (datos().historial ?? []).filter((m) => /Activó la cuenta/.test(m.accion))
  assert.deepEqual(acts.map((m) => m.accion), ['Activó la cuenta del contrato 2026029002'])
  assert.equal(JSON.stringify(acts).includes('1000000002'), false)
  // una activación manual (el administrador en Usuarios) borra la marca de «desactivada por vencimiento»
  editarDatos((d) => { Object.assign(d.users.find((u) => u.usuario === '1000000005'), { activo: false, desactivada_por_vencimiento: '2020-01-01' }) })
  const { actualizarUsuario } = await import('../server/src/datos.js')
  await actualizarUsuario(usuarioDe(T.c5).id, { activo: true })
  assert.equal(usuarioDe(T.c5).desactivada_por_vencimiento ?? null, null)
})

test('la ficha: adiciones, fechas inicio / fin original / fin vigente, pagos «calculado» con su reparto; los montos solo para quien ya ve montos', async () => {
  await reiniciarLimites()
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  const c = f.data.contrato
  assert.equal(f.status, 200)
  assert.deepEqual(c.adiciones.map((a) => [a.numeroAdicion, a.valor, a.finAnterior, a.finNuevo, a.rp2.numero]), [[1, 2633333, '2041-10-03', '2041-12-22', '10027'], [2, 1000000, '2041-12-22', '2042-01-22', '10028'], [5, 266667, '2042-01-22', '2042-01-31', '10029']])
  assert.deepEqual([c.fechas.inicio, c.fechas.finOriginal, c.fechas.fin], ['2041-02-02', '2041-10-03', '2042-01-31'])
  assert.deepEqual(c.cronograma.filter((p) => p.origen === 'calculado').map((p) => p.item), [10, 11, 12, 13, 14, 15])
  assert.equal(c.cronograma.find((p) => p.item === 10).reparto.length, 2)
  assert.equal(c.cronograma.find((p) => p.item === 1).reparto, undefined)
  assert.equal(c.vigente.campos.plazo.valor, '11 meses y 27 días') // 8 meses + 2m19d + 1m + 8d = 11 meses 27 días
  assert.equal(c.vigente.campos.plazo.origen, 'adicion')
  assert.equal(c.vigente.campos.valorTotal.valor, 8000000 + 2633333 + 1000000 + 266667)
  assert.equal(c.vigente.campos.fechaFin.valor, '2042-01-31')
  assert.equal(c.ficha.valorTotal, 8000000) // el valor guardado del contrato no cambia
  // quien solo manda enlaces (ve el contrato, no los montos): ninguna cifra
  const g = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.t3.token })
  assert.equal(g.status, 200)
  const s = g.data.contrato
  assert.equal(s.adiciones.length, 3)
  assert.ok(s.adiciones.every((a) => a.valor === null && a.rp2.valor === null))
  assert.ok(s.cronograma.every((p) => p.valor === null && (p.reparto ?? []).every((r) => r.valor === null)))
  assert.equal(s.vigente.campos.valorTotal, undefined)
  assert.equal(s.ficha.valorTotal, undefined)
  for (const prohibido of ['2633333', '900000', '733333', '266667']) assert.equal(g.text.includes(prohibido), false, prohibido)
  assert.equal(s.vigente.campos.plazo.valor, '11 meses y 27 días') // el plazo no es dinero
})

test('dos adiciones DISTINTAS del mismo contrato a la vez: el RP 1 del mes compartido es el RP 2 de la anterior, no el del acta', async () => {
  await reiniciarLimites()
  const mk = (n, rp, extra) => filaAdicion('2026029001', '1000000001', n, { contratoId: T.c1.contratoId, rp2: { numero: rp, valor: 166667 }, plazoMeses: 0, plazoDias: 5, valorAdicion: 166667, ...extra }, { valorAdicion: 166667 })
  const [a, b] = await Promise.all([guardar([mk(6, '10061')], T.tA), guardar([mk(7, '10071')], T.tA)])
  assert.equal(a.data.resultados[0].estado, 'creado', JSON.stringify(a.data))
  assert.equal(b.data.resultados[0].estado, 'creado', JSON.stringify(b.data))
  const d = datos()
  const pagos = d.contrato_pagos.filter((p) => p.contrato_id === T.c1.contratoId && p.origen === 'calculado' && p.reparto?.some((r) => r.rp === '10071'))
  assert.equal(pagos.length, 1)
  const rp1 = pagos[0].reparto.find((r) => !r.adicion)
  assert.equal(rp1?.rp, '10061') // el RP 2 de la adición 6, no el RP del acta
})

test('al quitar la aprobación todo vuelve a ser como hoy: rutas 403, el permiso guardado no se ejerce y no aparece en ninguna lista', async () => {
  await aprobar('contratos-adiciones', false)
  await reiniciarLimites()
  const antes = textoDatos()
  for (const [m, p, body] of [['POST', '/api/contratos/adiciones/analizar', { texto: adicion() }], ['POST', '/api/contratos/adiciones/guardar', { filas: [filaAdicion('2026029004', '1000000004', 2)] }], ['POST', `/api/contratos/${T.c2.contratoId}/activar-cuenta`, {}]]) {
    for (const token of [T.admin, T.tA, T.tp1]) {
      const r = await call(m, p, { body, token })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NOVELTY_PENDING')
    }
  }
  assert.equal(textoDatos(), antes)
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  assert.equal(JSON.stringify(pm.data).includes('contratos.adiciones'), false)
  const a = await entrar('persona.sa', 'Clave-12345')
  assert.equal(a.data.usuario.permisos.includes('contratos.adiciones'), false)
  // la ficha no trae adiciones ni reparto ni la opción de activar
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.admin })
  for (const k of ['adiciones', 'reparto', 'finOriginal', 'activarCuenta']) assert.equal(f.text.includes(k), false, k)
  assert.equal(f.data.contrato.vigente.campos.plazo.origen, 'acta') // como antes: el del acta
  // al vencer, la cuenta se desactiva sin la marca
  const { cuentaVencida } = await import('../server/src/activacion.js')
  const { usuarioPorId } = await import('../server/src/datos.js')
  const uid = datos().contratos.find((c) => c.id === T.c5.contratoId).user_id
  editarDatos((d) => { d.contratos.find((c) => c.id === T.c5.contratoId).fecha_fin = '2020-01-01'; Object.assign(d.users.find((u) => u.id === uid), { acceso: 'activa', activo: true }); delete d.users.find((u) => u.id === uid).desactivada_por_vencimiento })
  assert.equal(await cuentaVencida(await usuarioPorId(uid)), '2020-01-01')
  assert.equal('desactivada_por_vencimiento' in datos().users.find((u) => u.id === uid), false)
})
