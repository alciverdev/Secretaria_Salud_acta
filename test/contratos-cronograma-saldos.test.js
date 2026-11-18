import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion, calcularAdicion, calcularSaldos, camposAdicionVacios, evaluarCdpAdicion, plazoOriginalDias, rpTexto, unirPagosAdiciones } from '../shared/contratos/index.js'

// NOVEDAD:contratos-cronograma-saldos — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contratos 2026029001…): nunca datos de personas reales.
// Los valores del ejemplo del dueño (CDP 234, RP 1370 y RP 10027) son solo números de prueba.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cronograma-saldos-'))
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

// ---------- el ejemplo: CDP 234 $48.123.724 · RP 1370 $30.893.408 (8 mensualidades de $3.861.676) · RP 10027 $10.169.080 (la adición) ----------
const M = 3861676
const ultimo = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const mm = (m) => String(m).padStart(2, '0')
/** El cronograma del acta: primer mes parcial, siete meses completos y los 3 días de octubre: suman EXACTO las 8 mensualidades del RP 1. */
const pagosActa = () => [
  { id: 1, item: 1, fecha: '2026-02-28', desde: '2026-02-04', hasta: '2026-02-28', valor: 3475508, descripcion: 'PAGO 1', origen: 'acta', reparto: [] },
  ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => ({ id: i + 2, item: i + 2, fecha: `2026-${mm(m)}-${ultimo(2026, m)}`, desde: `2026-${mm(m)}-01`, hasta: `2026-${mm(m)}-${ultimo(2026, m)}`, valor: M, descripcion: `PAGO ${i + 2}`, origen: 'acta', reparto: [] })),
  { id: 9, item: 9, fecha: '2026-10-03', desde: '2026-10-01', hasta: '2026-10-03', valor: 386168, descripcion: 'INFORME DE ACTIVIDAD INVENTADO', origen: 'acta', reparto: [] },
]
const AD = { finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 10169080, mensualidad: M, rp1: '1370', numeroAdicion: 1 }
/** Lo que se guarda: los pagos del acta y los calculados de la adición (con su reparto), numerados a continuación. */
function guardados(o = {}, marcados = []) {
  const c = calcularAdicion({ ...AD, rp2: '10027', ...o })
  assert.equal(c.ok, true)
  let item = 9
  const lista = [...pagosActa(), ...c.filas.map((f) => ({ id: ++item, item, fecha: '', desde: f.desde, hasta: f.hasta, valor: f.valor, descripcion: f.descripcion, origen: 'calculado', reparto: f.reparto }))]
  return lista.map((p) => (marcados.includes(p.id) ? { ...p, pagadoEn: '2026-11-20T10:00:00.000Z', pagadoPor: 7 } : p))
}
const ENTRADA = (extra = {}) => ({
  rp1: { numero: '1370', valor: 30893408 }, cdp: { numero: '234', valor: 48123724 },
  adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '10027', valor: 10169080 }, cdp: { numero: '234', valor: null } }],
  mensualidad: M, plazoOriginalDias: plazoOriginalDias(8, 0), ...extra,
})
const leidos = (g) => unirPagosAdiciones(g, { rpActa: '1370', saldos: true })

test('el ejemplo del dueño: CDP 234 comprometido $41.062.488 y disponible $7.061.236; cada RP asignado exacto, sin avisos', () => {
  const s = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA() })
  const [r1, r2] = s.rps
  assert.deepEqual([r1.clave, r1.numero, r1.valor, r1.asignado, r1.pagado, r1.pendientePorPagar, r1.sinAsignar, r1.estado], ['RP 1', '1370', 30893408, 30893408, 0, 30893408, 0, 'ok'])
  assert.deepEqual([r2.clave, r2.numero, r2.valor, r2.asignado, r2.pagado, r2.pendientePorPagar, r2.sinAsignar, r2.estado], ['RP 2', '10027', 10169080, 10169080, 0, 10169080, 0, 'ok'])
  assert.equal(s.cdps.length, 1)
  const c = s.cdps[0]
  assert.deepEqual([c.numero, c.valor, c.rps, c.comprometido, c.disponible, c.completo, c.identificado], ['234', 48123724, ['RP 1', 'RP 2'], 41062488, 7061236, true, true])
  assert.deepEqual(s.avisos, [])
  assert.ok(s.periodos.every((p) => p.cuadra))
  assert.deepEqual(s.verificacionRp1, { diasPorValor: 240, diasPorFecha: 240, valorEsperado: 30893408, cuadra: true })
  // octubre es UN solo pago repartido: 3 días del RP 1 y 27 del RP 2 (lo del dueño: $386.168 + $3.475.508)
  const oct = leidos(guardados())[8]
  assert.deepEqual(oct.reparto.map((r) => [r.rp, r.valor, r.dias]), [['1370', 386168, 3], ['10027', 3475508, 27]])
})

test('lo pagado sale de los pagos marcados: por RP, con el pago repartido contado por partes y «pendiente por pagar» = asignado − pagado', () => {
  // pagos 1 a 8 pagados
  const s = calcularSaldos({ pagos: leidos(guardados({}, [1, 2, 3, 4, 5, 6, 7, 8])), ...ENTRADA() })
  assert.equal(s.rps[0].pagado, 3475508 + 7 * M)
  assert.equal(s.rps[0].pendientePorPagar, 386168)
  assert.equal(s.rps[1].pagado, 0)
  assert.equal(s.cdps[0].pagado, 3475508 + 7 * M)
  // marcado solo el parcial de octubre (la fila del acta): el pago unido queda a medias y cada parte cuenta por lo suyo
  const lista = leidos(guardados({}, [9]))
  const oct = lista[8]
  assert.equal(oct.pagado, false)
  assert.equal(oct.pagadoParcial, true)
  assert.deepEqual(oct.ids, [9, 10])
  const s2 = calcularSaldos({ pagos: lista, ...ENTRADA() })
  assert.equal(s2.rps[0].pagado, 386168) // la parte del RP 1 ya estaba pagada
  assert.equal(s2.rps[1].pagado, 0) // la del RP 2 no
  // pagado todo el pago unido
  const s3 = calcularSaldos({ pagos: leidos(guardados({}, [9, 10])), ...ENTRADA() })
  assert.equal(s3.rps[0].pagado, 386168)
  assert.equal(leidos(guardados({}, [9, 10]))[8].pagado, true)
  assert.equal(leidos(guardados({}, [9, 10]))[8].pagadoParcial, false)
  assert.equal(s3.rps[1].pagado, 3475508)
})

test('un RP con más asignado que su valor: aviso «Revisar» y saldo sin asignar negativo (no se bloquea nada)', () => {
  const s = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ rp1: { numero: '1370', valor: 30000000 } }) })
  assert.equal(s.rps[0].estado, 'revisar')
  assert.equal(s.rps[0].sinAsignar, 30000000 - 30893408)
  assert.ok(s.avisos.some((a) => a.nivel === 'revisar' && /RP 1 \(1370\).*más que su valor/.test(a.mensaje)), JSON.stringify(s.avisos))
  // la regla de oro también para el RP 2
  const s2 = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '10027', valor: 10000000 }, cdp: { numero: '234', valor: null } }] }) })
  assert.equal(s2.rps[1].estado, 'revisar')
  assert.ok(s2.avisos.some((a) => /RP 2 \(10027\)/.test(a.mensaje)))
  // y el CDP que queda corto frente a lo comprometido
  const s3 = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ cdp: { numero: '234', valor: 40000000 } }) })
  assert.ok(s3.avisos.some((a) => a.campo === 'cdp'))
  assert.equal(s3.cdps[0].disponible, 40000000 - 41062488)
})

test('un periodo cuya suma por RP no cuadra con su valor: aviso «Revisar» con el número del pago', () => {
  const pagos = [{ item: 1, desde: '2026-01-01', hasta: '2026-01-31', valor: 1000, origen: 'calculado', unido: true, reparto: [{ rp: '1', valor: 400, dias: 10, adicion: false }, { rp: '2', valor: 500, dias: 20, adicion: true }] }]
  const s = calcularSaldos({ pagos, rp1: { numero: '1', valor: 5000 }, cdp: { numero: '9', valor: 20000 }, adiciones: [{ numeroAdicion: 1, finAnterior: '2026-01-10', rp2: { numero: '2', valor: 5000 }, cdp: { numero: '', valor: null } }] })
  assert.deepEqual(s.periodos, [{ item: 1, suma: 900, valor: 1000, cuadra: false }])
  assert.ok(s.avisos.some((a) => /pago 1/.test(a.mensaje) && /no es el valor del periodo/.test(a.mensaje)))
  // el mismo periodo, si cuadra, no avisa
  pagos[0].reparto[1].valor = 600
  assert.deepEqual(calcularSaldos({ pagos, rp1: { numero: '1', valor: 5000 }, cdp: { numero: '9', valor: 20000 }, adiciones: [{ numeroAdicion: 1, finAnterior: '2026-01-10', rp2: { numero: '2', valor: 5000 }, cdp: { numero: '', valor: null } }] }).avisos, [])
})

test('sin el valor de un RP o del CDP no se inventa ningún saldo: queda «sin valor» (null), nunca cero', () => {
  const s = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '10027', valor: null }, cdp: { numero: '234', valor: null } }] }) })
  assert.equal(s.rps[1].valor, null)
  assert.equal(s.rps[1].sinAsignar, null)
  assert.equal(s.rps[1].estado, 'sin-valor')
  assert.equal(s.rps[1].asignado, 10169080) // lo asignado sí se conoce: sale del cronograma
  assert.equal(s.cdps[0].completo, false)
  assert.equal(s.cdps[0].disponible, null)
  const sinCdp = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ cdp: { numero: '234', valor: null } }) })
  assert.equal(sinCdp.cdps[0].valor, null)
  assert.equal(sinCdp.cdps[0].disponible, null)
  // sin RP 1 en el acta
  assert.equal(calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ rp1: {} }) }).rps[0].valor, null)
  // entradas raras no lanzan
  for (const x of [undefined, null, {}, { pagos: 'x' }, { pagos: [null, 3, {}] }]) assert.doesNotThrow(() => calcularSaldos(x))
})

test('verificación por saldo: los días que alcanza el RP 1 según su valor deben coincidir con el plazo; si no, «Revisar» (el cambio de RP no se recalcula)', () => {
  const ok = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA() })
  assert.equal(ok.verificacionRp1.cuadra, true)
  // un RP 1 de 7 mensualidades alcanza para 210 días, pero el contrato es de 240
  const corto = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ rp1: { numero: '1370', valor: 7 * M } }) })
  assert.deepEqual(corto.verificacionRp1, { diasPorValor: 210, diasPorFecha: 240, valorEsperado: 30893408, cuadra: false })
  assert.ok(corto.avisos.some((a) => a.campo === 'rp1' && /210 días/.test(a.mensaje) && /240 días/.test(a.mensaje)))
  // sin adición no hay cambio de RP que verificar; sin mensualidad tampoco se inventa
  assert.equal(calcularSaldos({ pagos: pagosActa(), ...ENTRADA({ adiciones: [] }) }).verificacionRp1.cuadra, true) // C5: se verifica aunque no haya adiciones
  // tolerancia en PESOS (redondeo), no un día completo: 5 pesos de diferencia pasan, un día (128.722 pesos) no
  assert.equal(calcularSaldos({ pagos: pagosActa(), ...ENTRADA({ adiciones: [], rp1: { numero: '1370', valor: 30893408 + 5 } }) }).verificacionRp1.cuadra, true)
  assert.equal(calcularSaldos({ pagos: pagosActa(), ...ENTRADA({ adiciones: [], rp1: { numero: '1370', valor: 30893408 + 128722 } }) }).verificacionRp1.cuadra, false)
  assert.equal(calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ mensualidad: null }) }).verificacionRp1, null)
})

test('¿el CDP alcanza para la adición? alcanza, no alcanza, CDP nuevo con y sin valor; siempre «según los RP cargados»', () => {
  const cdps = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA() }).cdps // disponible 7.061.236
  const alcanza = evaluarCdpAdicion({ cdps, cdp: { numero: '234', valor: null }, valorAdicion: 5000000 })
  assert.equal(alcanza.alcanza, true)
  assert.equal(alcanza.nivel, 'info')
  assert.match(alcanza.mensaje, /El CDP 234 alcanza \(quedaría \$ 2\.061\.236\)/)
  assert.match(alcanza.mensaje, /según los RP cargados/)
  const justo = evaluarCdpAdicion({ cdps, cdp: { numero: '234' }, valorAdicion: 7061236 })
  assert.equal(justo.alcanza, true) // el que cabe exacto alcanza (quedaría $ 0)
  const no = evaluarCdpAdicion({ cdps, cdp: { numero: '234' }, valorAdicion: 7061237 })
  assert.equal(no.alcanza, false)
  assert.equal(no.nivel, 'revisar')
  assert.match(no.mensaje, /El CDP 234 no alcanza/)
  assert.match(no.mensaje, /Solicita un CDP nuevo/)
  assert.match(no.mensaje, /número, su valor y su fecha/)
  // CDP nuevo (otro número): se compara con SU valor
  assert.equal(evaluarCdpAdicion({ cdps, cdp: { numero: '300', valor: 12000000 }, valorAdicion: 10169080 }).alcanza, true)
  assert.match(evaluarCdpAdicion({ cdps, cdp: { numero: '300', valor: 12000000 }, valorAdicion: 10169080 }).mensaje, /El CDP nuevo 300 alcanza \(quedaría \$ 1\.830\.920\)/)
  const corto = evaluarCdpAdicion({ cdps, cdp: { numero: '300', valor: 1000000 }, valorAdicion: 10169080 })
  assert.equal(corto.alcanza, false)
  assert.match(corto.mensaje, /El CDP nuevo 300 no alcanza/)
  const sinValor = evaluarCdpAdicion({ cdps, cdp: { numero: '300', valor: null }, valorAdicion: 10169080 })
  assert.equal(sinValor.alcanza, null)
  assert.match(sinValor.mensaje, /Escribe el valor del CDP nuevo 300/)
  // un CDP conocido pero sin valor: no se inventa
  const cdpSinValor = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ cdp: { numero: '234', valor: null } }) }).cdps
  assert.equal(evaluarCdpAdicion({ cdps: cdpSinValor, cdp: { numero: '234' }, valorAdicion: 1000 }).alcanza, null)
  // sin número de CDP, sin valor de adición o con basura: nada que decir y nunca lanza
  assert.equal(evaluarCdpAdicion({ cdps, cdp: { numero: '' }, valorAdicion: 1000 }), null)
  assert.equal(evaluarCdpAdicion({ cdps, cdp: { numero: '234' }, valorAdicion: null }), null)
  for (const x of [undefined, {}, { cdps: 3, cdp: 4 }]) assert.doesNotThrow(() => evaluarCdpAdicion(x ?? {}))
})

test('adición sin número de RP 2: sus días son «RP 2 (sin número)» (no «RP 1»), el mes del cambio se une igual y «unido» solo sale donde se unió', () => {
  const g = guardados({ rp2: '' })
  // SIN la opción (como hoy): todo del RP 1 y nada se une; sin campos nuevos
  const hoy = unirPagosAdiciones(g, { rpActa: '1370' })
  assert.equal(hoy.length, 12)
  assert.ok(hoy.slice(9).every((p) => p.rp === 'RP 1 (1370)'))
  assert.ok(hoy.every((p) => !('unido' in p) && !('ids' in p) && !('pagado' in p)))
  // CON la opción
  const con = leidos(g)
  assert.equal(con.length, 11)
  assert.equal(con[8].rp, 'RP 1 (1370) y RP 2 (sin número)')
  assert.equal(con[8].unido, true)
  assert.equal(con[8].valor, M)
  assert.deepEqual(con[8].ids, [9, 10])
  assert.deepEqual(con.slice(9).map((p) => [p.item, p.rp, p.unido]), [[10, 'RP 2 (sin número)', false], [11, 'RP 2 (sin número)', false]])
  assert.ok(con.slice(0, 8).every((p) => p.unido === false && p.ids.length === 1))
  // con número de RP 2 todo sigue igual que antes y solo suma las marcas nuevas
  const conNumero = leidos(guardados())
  assert.equal(conNumero[8].rp, 'RP 1 (1370) y RP 2 (10027)')
  assert.deepEqual(conNumero.map((p) => p.valor), unirPagosAdiciones(guardados(), { rpActa: '1370' }).map((p) => p.valor))
  // los saldos de esa adición: el RP 2 sin número igual se calcula
  const s = calcularSaldos({ pagos: con, ...ENTRADA({ adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '', valor: 10169080 }, cdp: { numero: '', valor: null } }] }) })
  assert.equal(s.rps[1].asignado, 10169080)
  assert.equal(s.cdps[0].comprometido, 41062488)
  // rpTexto
  assert.equal(rpTexto([{ rp: '', adicion: true, valor: 1, dias: 1 }]), 'RP 2')
  assert.equal(rpTexto([{ rp: '', adicion: true, valor: 1, dias: 1 }], { sinNumero: true }), 'RP 2 (sin número)')
  assert.equal(rpTexto([{ rp: '1370', adicion: false, valor: 1, dias: 1 }, { rp: '', adicion: true, valor: 1, dias: 1 }], { sinNumero: true }), 'RP 1 (1370) y RP 2 (sin número)')
})

test('vista previa: con la opción, el primer pago de una adición sin RP 2 se une al parcial y dice «RP 2 (sin número)»; sin ella, idéntica a hoy', () => {
  const ultimoPago = { item: 9, desde: '2026-10-01', hasta: '2026-10-03', fecha: '2026-10-03', descripcion: 'INFORME', valor: 386168 }
  const hoy = calcularAdicion({ ...AD, rp2: '', pagoUnico: true, ultimoPago })
  assert.ok(hoy.filas.every((f) => f.rp === 'RP 1 (1370)' && !f.pago))
  assert.deepEqual(hoy.filas.map((f) => f.item), [10, 11, 12])
  const con = calcularAdicion({ ...AD, rp2: '', pagoUnico: true, saldos: true, ultimoPago })
  assert.deepEqual(con.filas.map((f) => f.item), [9, 10, 11])
  assert.equal(con.filas[0].rp, 'RP 1 (1370) y RP 2 (sin número)')
  assert.equal(con.filas[0].pago.valor, M)
  assert.equal(con.filas[1].rp, 'RP 2 (sin número)')
  assert.equal(con.suma, 10169080) // la suma de la adición no cambia
  // sin la opción de pago único, `saldos` no hace nada
  assert.deepEqual(calcularAdicion({ ...AD, rp2: '', saldos: true }).filas.map((f) => f.reparto), calcularAdicion({ ...AD, rp2: '' }).filas.map((f) => f.reparto))
})

// ---------- el servidor: con y sin la novedad ----------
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
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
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

const pesosTxt = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
/** El anexo de la adición (inventado). `cdp`: 'la del contrato' (123 del 20 de enero) o 'nuevo' (124 del 5 de septiembre). */
function textoAdicion({ numero = '2026 02 9001', cedula = '1.000.000.001', cdp = 'nuevo' } = {}) {
  const cd = cdp === 'nuevo' ? '124 del 05 de septiembre de 2041' : '123 del 20 de enero de 2041'
  const rubro = 'con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20'
  return [
    `SECRETARÍA DE SALUD\nADICIÓN Y PRORROGA\nANEXO ADICIÓN Y PRORROGA No. 1 AL CONTRATO ELECTRÓNICO No. ${numero} DE\nPRESTACIÓN DE SERVICIOS PROFESIONALES CELEBRADO ENTRE EL DEPARTAMENTO\nDEL CESAR Y PRUEBA UNO PRUEBA DOS,IDENTIFICADO CON CEDULA DE\nCIUDADANÍA No. ${cedula} EXPEDIDA EN VALLEDUPAR.`,
    'PROCESO NO. CD-SSA-9999-2026',
    `CONTRATO NO. ${numero}`,
    'MODALIDAD DE\nCONTRATACIÓN: CONTRATACIÓN DIRECTA',
    'JUSTIFICACIÓN DE LA\nMODALIDAD: PRESTACIÓN DE SERVICIOS PROFESIONALES',
    'CONTRATANTE: DEPARTAMENTO DEL CESAR',
    `CONTRATISTA: PRUEBA UNO PRUEBA DOS, IDENTIFICADO(A) CON CEDULA DE\nCIUDADANÍA No. ${cedula} EXPEDIDA EN VALLEDUPAR.`,
    'OBJETO: PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE INGENIERIA, PARA ASISTIR EN LOS PROCESOS\nDEL COMPONENTE DE SALUD AMBIENTAL DE LA SECRETARÍA DE SALUD DEL DEPARTAMENTO DEL CESAR, VIGENCIA 2026',
    `VALOR INICIAL DEL\nCONTRATO:\nOCHO MILLONES DE PESOS (${pesosTxt(8000000)}) ML`,
    `VALOR ADICIONAL OCHO MILLONES DE PESOS (${pesosTxt(2633333)}) ML.`,
    `VALOR TOTAL DEL\nCONTRATO\nDIEZ MILLONES DE PESOS (${pesosTxt(10633333)}) ML.`,
    'PLAZO INICIAL: OCHO (8) MESES.',
    'PLAZO ADICIONAL: DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'PLAZO TOTAL: DIEZ (10) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'Entre los suscritos, PERSONA DE EJEMPLO UNO, identificada con la cédula de ciudadanía No. 1.000.000.099 expedida en Ninguna, en su condición de Secretaria de Salud del Departamento del Cesar, hemos decidido celebrar la presente adición y prorroga al Contrato en mención, previas las siguientes consideraciones:',
    'PRIMERO: PRORROGAR al PLAZO inicial del Contrato DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO y, en consecuencia, MODIFICAR la Cláusula 2 – plazo, la cual quedará así:',
    `SEGUNDO: ADICIONAR al valor inicial del Contrato en la suma de OCHO MILLONES DE PESOS (${pesosTxt(2633333)}) ML, y, en consecuencia, MODIFICAR la Cláusula 3 – Valor del Contrato y Forma de pago, la cual quedará así:`,
    'Cláusula 3 – Valor del Contrato y Forma de pago',
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesosTxt(10633333)}) ML, Soportado en el Certificado de Disponibilidad Presupuestal No 123 del 20 de enero de 2041 ${rubro} y ${cd}, ${rubro} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesosTxt(1000000)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al Certificado de Disponibilidad Presupuestal .   ${cd}, ${rubro} por concepto de talento humano.`,
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].join('\n')
}
const CRONO = [[1, '2041-02-02', '2041-02-28', 900000], ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => [i + 2, `2041-0${m}-01`, `2041-0${m}-${m === 4 || m === 6 || m === 9 ? '30' : '31'}`, 1000000]), [9, '2041-10-01', '2041-10-03', 100000]]
const filaActa = (numero, cedula, n, cdpValor = 10000000) => ({
  numeroActa: `AIC-SSA-${n}-2041`, numeroContrato: numero, identificacionContratista: cedula, valorContrato: 8000000, fechaSuscripcion: '2041-01-29', fechaInicio: '2041-02-02', fechaFin: '2041-10-03', plazoMeses: 8, plazoDias: 0,
  cdp: { numero: '123', valor: cdpValor, fecha: '2041-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2041-01-30' },
  supervisores: [{ identificacion: '2000000002', nombre: 'PERSONA SUPERVISORA INVENTADA', fechaDesignacion: '2041-02-02' }],
  cronograma: CRONO.map(([item, d, h, valor]) => ({ item, fecha: h, descripcion: `PERIODO ${d} AL ${h}`, desde: d, hasta: h, valor })),
})
const T = {}
async function crearContrato(numero, cedula, n, cdpValor) {
  const c = (await call('POST', '/api/contratos/guardar', { body: { filas: [{ numeroContrato: numero, numeroDocumento: cedula, tipoDocumento: 'CC', nombres: 'Prueba Uno', apellidos: 'Prueba Dos', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE SALUD AMBIENTAL', componenteTexto: 'SALUD AMBIENTAL', plazoMeses: 8, plazoDias: 0, valorTotal: 8000000, mensualidad: 1000000, baseFraccion: 30, cdpNumero: '123', componenteId: T.comp }] }, token: T.admin })).data.resultados[0]
  assert.equal(c.estado, 'creado', JSON.stringify(c))
  const a = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [{ ...filaActa(numero, cedula, n, cdpValor), contratoId: c.contratoId }] }, token: T.admin })
  assert.equal(a.data.resultados[0].estado, 'creado', JSON.stringify(a.data))
  return c.contratoId
}
const ficha = async (id, token = T.admin) => (await call('GET', `/api/contratos/${id}`, { token })).data.contrato
const previa = async (texto, token = T.admin) => (await call('POST', '/api/contratos/adiciones/analizar', { body: { texto }, token })).data
const sinCampoNuevo = (p) => { const q = { ...p }; delete q.unido; return q }

test('servidor: SIN la novedad la ficha y la vista previa son idénticas a hoy (sin saldos, sin «unido», pago unido como antes)', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones', 'contratos-adiciones-pago-unico']) await aprobar(id)
  await reiniciarLimites()
  T.admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  T.comp = (await call('POST', '/api/componentes', { body: { nombre: 'Salud Ambiental', sigla: 'SA' }, token: T.admin })).data.componente.id
  T.a = await crearContrato('2026029001', '1000000001', 9001, 10000000) // CDP de $ 10.000.000
  T.b = await crearContrato('2026029002', '1000000002', 9002, 12000000) // CDP de $ 12.000.000
  const f = await ficha(T.a)
  assert.equal('saldos' in f, false)
  assert.equal('saldosNovedad' in f, false)
  assert.ok(f.cronograma.every((p) => !('unido' in p) && !('pagado' in p)))
  const p = await previa(textoAdicion())
  assert.equal('saldos' in p, false)
  assert.equal('saldosNovedad' in p, false)
  assert.equal('saldos' in p.calculo, false)
  T.fichaAntes = f
  T.previaAntes = p
  // la ficha y la vista previa de hoy se conservan al aprobar y volver a quitar (ver la prueba del final)
})

test('servidor: CON la novedad la ficha trae los saldos de este contrato «según los RP cargados» y la vista previa dice si el CDP alcanza o no', async () => {
  await aprobar('contratos-cronograma-saldos')
  await reiniciarLimites()
  const f = await ficha(T.a)
  assert.equal(f.saldosNovedad, true)
  assert.equal(f.saldos.rps.length, 1)
  assert.deepEqual([f.saldos.rps[0].numero, f.saldos.rps[0].valor, f.saldos.rps[0].asignado, f.saldos.rps[0].sinAsignar], ['456', 8000000, 8000000, 0])
  assert.deepEqual([f.saldos.cdps[0].numero, f.saldos.cdps[0].valor, f.saldos.cdps[0].comprometido, f.saldos.cdps[0].disponible], ['123', 10000000, 8000000, 2000000])
  assert.deepEqual(f.saldos.avisos, [])
  // el cronograma es el de hoy (solo se agrega «unido»)
  assert.deepEqual(f.cronograma.map(sinCampoNuevo), T.fichaAntes.cronograma)
  // contrato A: el CDP 123 tiene $ 2.000.000 disponibles y la adición pide $ 2.633.333: no alcanza
  const pa = await previa(textoAdicion({ cdp: 'contrato' }))
  assert.equal(pa.saldosNovedad, true)
  assert.equal(pa.saldos.cdpAdicion.alcanza, false)
  assert.match(pa.saldos.cdpAdicion.mensaje, /El CDP 123 no alcanza: tiene \$ 2\.000\.000 disponibles y la adición pide \$ 2\.633\.333\. Solicita un CDP nuevo/)
  assert.equal(pa.saldos.cdps[0].disponible, 2000000)
  assert.equal(pa.advertencias.some((a) => /Solicita un CDP nuevo/.test(a.mensaje)), false) // el aviso lo arma la pantalla al editar; el servidor no duplica ni bloquea
  // contrato B: CDP de $ 12.000.000: quedan $ 4.000.000 y la adición cabe (quedaría $ 1.366.667)
  const pb = await previa(textoAdicion({ numero: '2026 02 9002', cedula: '1.000.000.002', cdp: 'contrato' }))
  assert.equal(pb.saldos.cdpAdicion.alcanza, true)
  assert.match(pb.saldos.cdpAdicion.mensaje, /El CDP 123 alcanza \(quedaría \$ 1\.366\.667\)/)
  // CDP nuevo (el anexo dice 124) sin valor: pide el valor; no se inventa
  const pn = await previa(textoAdicion({ cdp: 'nuevo' }))
  assert.equal(pn.saldos.cdpAdicion.alcanza, null)
  assert.match(pn.saldos.cdpAdicion.mensaje, /Escribe el valor del CDP nuevo 124/)
  // nada impide guardar: no hay ningún aviso nuevo de nivel «error»
  // con la novedad la adición exige su RP 2 (R3): los únicos errores son los del RP 2 (el anexo inventado no trae su número)
  assert.deepEqual(pa.advertencias.filter((x) => x.nivel === 'error').map((x) => x.campo).sort(), ['rp2.numero', 'rp2.valor'])
})

test('servidor: una adición sin número de RP 2 se ve como «RP 2 (sin número)» y se une en octubre; «Se paga todo junto» (unido) solo en ese pago; lo guardado no cambia', async () => {
  await aprobar('contratos-cronograma-saldos', false)
  await reiniciarLimites()
  const adicion = { ...camposAdicionVacios(), ...analizarAdicion(textoAdicion({ cdp: 'contrato' })).campos, rp2: { numero: '', valor: 2633333 } }
  const g = await call('POST', '/api/contratos/adiciones/guardar', { body: { filas: [{ ...adicion, contratoId: T.a }] }, token: T.admin })
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  const guardado = () => JSON.stringify(datos().contrato_pagos.filter((p) => p.contrato_id === T.a).map((p) => { const q = { ...p }; delete q.id; delete q.creado; return q }))
  const antes = guardado()
  const hoy = await ficha(T.a) // sin la novedad de saldos: todo del RP 1 y dos pagos separados (octubre parcial y octubre calculado)
  assert.equal(hoy.cronograma.length, 12)
  assert.ok(hoy.cronograma.slice(9).every((p) => p.rp === 'RP 1 (456)'))
  await aprobar('contratos-cronograma-saldos')
  await reiniciarLimites()
  const con = await ficha(T.a)
  assert.equal(con.cronograma.length, 11)
  const oct = con.cronograma[8]
  assert.equal(oct.rp, 'RP 1 (456) y RP 2 (sin número)')
  assert.equal(oct.unido, true)
  assert.equal(oct.valor, 1000000)
  assert.deepEqual(con.cronograma.slice(9).map((p) => [p.item, p.rp, p.unido]), [[10, 'RP 2 (sin número)', false], [11, 'RP 2 (sin número)', false]])
  assert.ok(con.cronograma.slice(0, 8).every((p) => p.unido === false))
  assert.equal(guardado(), antes)
  // saldos con la adición: el RP 2 (sin número, valor $ 2.633.333) y el CDP 123 con los dos RP
  assert.deepEqual(con.saldos.rps.map((r) => [r.clave, r.numero, r.valor, r.asignado]), [['RP 1', '456', 8000000, 8000000], ['RP 2', '', 2633333, 2633333]])
  assert.deepEqual([con.saldos.cdps[0].numero, con.saldos.cdps[0].comprometido, con.saldos.cdps[0].disponible], ['123', 10633333, -633333])
  assert.ok(con.saldos.avisos.some((a) => a.campo === 'cdp'), 'el CDP quedó corto: aviso «Revisar»')
  assert.equal(con.saldos.verificacionRp1.cuadra, true)
  // al quitar la aprobación todo vuelve a ser como hoy
  await aprobar('contratos-cronograma-saldos', false)
  await reiniciarLimites()
  assert.deepEqual((await ficha(T.a)).cronograma, hoy.cronograma)
  assert.equal(guardado(), antes)
})

test('servidor: quien no ve montos no recibe saldos ni cifras (pero el cronograma sí sale con sus etiquetas)', async () => {
  await aprobar('contratos-cronograma-saldos')
  for (const id of ['admin-componente-permisos', 'permisos-modulo', 'historial', 'primer-ingreso-cedula']) await aprobar(id)
  await aprobar('contratos-cronograma-saldos')
  await reiniciarLimites()
  const crear = await call('POST', '/api/usuarios', { body: { usuario: 'activador.sa', nombre: 'Activador SA', clave: 'Clave-12345', componenteId: T.comp }, token: T.admin })
  assert.equal(crear.status, 201, crear.text)
  assert.equal((await call('PUT', `/api/usuarios/${crear.data.usuario.id}`, { body: { permisos: ['contratos.activar'] }, token: T.admin })).status, 200)
  const t = (await call('POST', '/api/session', { body: { usuario: 'activador.sa', clave: 'Clave-12345' } })).data.token
  const f = await call('GET', `/api/contratos/${T.a}`, { token: t })
  assert.equal(f.status, 200, f.text)
  const c = f.data.contrato
  assert.equal('saldos' in c, false)
  assert.equal(c.saldosNovedad, true)
  assert.equal(c.cronograma[8].rp, 'RP 1 (456) y RP 2 (sin número)')
  assert.ok(c.cronograma.every((p) => p.valor === null && (p.reparto ?? []).every((r) => r.valor === null)))
  for (const prohibido of ['10000000', '8000000', '2633333', '10633333', '633333']) assert.equal(new RegExp(String.raw`(?<!\d)${prohibido}(?!\d)`).test(f.text), false, prohibido) // la cédula inventada 1000000001 contiene ceros: se busca el número entero
})

test('servidor: cada vez que se aprueba y se quita, la ficha y la vista previa de hoy se conservan idénticas (sin la novedad no hay nada nuevo)', async () => {
  await aprobar('contratos-cronograma-saldos', false)
  await reiniciarLimites()
  const f = await ficha(T.b)
  assert.equal('saldos' in f, false)
  assert.ok(f.cronograma.every((p) => !('unido' in p)))
  const p = await previa(textoAdicion({ numero: '2026 02 9002', cedula: '1.000.000.002' }))
  assert.equal('saldos' in p, false)
  assert.equal('saldosNovedad' in p, false)
  // la vista previa del contrato A antes de cualquier adición, comparada con la de ahora para el mismo texto, es la de hoy (misma forma que al principio)
  assert.deepEqual(Object.keys(p).sort(), Object.keys(T.previaAntes).sort())
})

test('la novedad está registrada: nueva, no interna, con su guía solo a quien ve montos o carga adiciones, después de «contratos-adiciones-rp2-valor» y antes de «contratos-pagos-marcados»', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-cronograma-saldos')
  assert.ok(n && !n.interna && !n.retro && !n.funcional)
  assert.ok(n.corto.split(' ').length <= 8)
  assert.deepEqual(n.requiere, ['contratos-adiciones', 'contratos-adiciones-pago-unico'])
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'contratos-adiciones-rp2-valor')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'contratos-pagos-marcados')
  assert.equal(novedadAprobada({}, 'contratos-cronograma-saldos'), false)
  assert.ok(n.perm.includes('usuarios.admin') && n.perm.includes('contratos.ver'))
  const pasos = GUIA.find((m) => m.modulo === 'contratos').pasos.filter((p) => p.novedad === 'contratos-cronograma-saldos')
  assert.equal(pasos.length, 3)
  assert.equal(pasos[1].objetivo, 'adiciones-cdp-alcanza') // C8: objetivo propio
  assert.deepEqual(pasos[1].perm, ['usuarios.admin', 'contratos.adiciones']) // «¿Alcanza el CDP?» solo a quien carga adiciones
  assert.ok(!pasos.flatMap((p) => p.perm).includes('contratos.activar')) // quien solo manda enlaces (sin montos) no la recibe
  for (const p of pasos) assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-cronograma-saldos\.test\.js/)
  // lo condicionado está marcado y la pantalla no usa ventanas del navegador
  for (const f of ['server/src/routes/contratos.js', 'src/pages/contratos/Ficha.tsx', 'src/pages/contratos/Adiciones.tsx', 'shared/contratos/adiciones.js']) assert.match(fs.readFileSync(f, 'utf8'), /NOVEDAD:contratos-cronograma-saldos/, f)
  assert.match(fs.readFileSync('server/src/gestion.js', 'utf8'), /cronogramaSaldosActivo[\s\S]*'contratos-cronograma-saldos'/)
  for (const f of ['src/pages/contratos/Ficha.tsx', 'src/pages/contratos/Adiciones.tsx']) assert.equal(/\b(alert|confirm|prompt)\(/.test(fs.readFileSync(f, 'utf8')), false, f)
  // lo que se guarda no cambia: el guardado de adiciones no usa la opción de saldos
  assert.equal(/pagoUnico/.test(fs.readFileSync('server/src/datos.js', 'utf8')), false)
  assert.match(fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8'), /data-guia="adiciones-cdp-alcanza"/)
})
