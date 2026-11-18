import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { calcularAdicion, calcularSaldos, camposAdicionVacios, cdpInicial, evaluarCdpAdicion, hoyEnBogota, MENSAJE_DOS_ADICIONES, pagoMezclaDosAdiciones, plazoOriginalDias, resolverCdpAdicion, unirPagosAdiciones, validarAdicion, valorDelContrato, ventanaDePago, verificarAdicion, VENTANA_MARCADO } from '../shared/contratos/index.js'

// Reglas del dueño (17-nov-2026) sobre RP, CDP, adiciones y marcado de pagos — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…). Los valores del ejemplo (CDP 234, RP 1370, RP 10027) son números de prueba.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reglas-rp-cdp-'))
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

const M = 3861676
const ultimo = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const mm = (m) => String(m).padStart(2, '0')
const pagosActa = () => [
  { id: 1, item: 1, fecha: '2026-02-28', desde: '2026-02-04', hasta: '2026-02-28', valor: 3475508, descripcion: 'PAGO 1', origen: 'acta', reparto: [] },
  ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => ({ id: i + 2, item: i + 2, fecha: `2026-${mm(m)}-${ultimo(2026, m)}`, desde: `2026-${mm(m)}-01`, hasta: `2026-${mm(m)}-${ultimo(2026, m)}`, valor: M, descripcion: `PAGO ${i + 2}`, origen: 'acta', reparto: [] })),
  { id: 9, item: 9, fecha: '2026-10-03', desde: '2026-10-01', hasta: '2026-10-03', valor: 386168, descripcion: 'INFORME', origen: 'acta', reparto: [] },
]
const AD = { finOriginal: '2026-10-03', meses: 2, dias: 19, valorAdicion: 10169080, mensualidad: M, rp1: '1370', rp2: '10027', numeroAdicion: 1 }
function guardados(marcados = {}) {
  const c = calcularAdicion(AD)
  let item = 9
  const lista = [...pagosActa(), ...c.filas.map((f) => ({ id: ++item, item, fecha: '', desde: f.desde, hasta: f.hasta, valor: f.valor, descripcion: f.descripcion, origen: 'calculado', reparto: f.reparto }))]
  return lista.map((p) => (marcados[p.id] ? { ...p, pagadoEn: marcados[p.id], pagadoPor: 7 } : p))
}
const leidos = (g) => unirPagosAdiciones(g, { rpActa: '1370', saldos: true })
const ENTRADA = (extra = {}) => ({
  rp1: { numero: '1370', valor: 30893408 }, cdp: { numero: '234', valor: 48123724 },
  adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '10027', valor: 10169080 }, cdp: { numero: '234', valor: null } }],
  mensualidad: M, plazoOriginalDias: plazoOriginalDias(8, 0), ...extra,
})

// ---------- R4: la ventana de marcado ----------
test('R4 ventana: los pagos de un mes se marcan del día 1 al 10 del mes SIGUIENTE (hora de Bogotá); el pago unido de octubre se marca en noviembre; una sola constante', () => {
  assert.deepEqual(VENTANA_MARCADO, { desde: 1, hasta: 10 })
  const v = (hasta, hoy) => ventanaDePago({ hasta, hoy })
  assert.equal(v('2026-10-31', '2026-11-01').abierta, true)
  assert.equal(v('2026-10-31', '2026-11-10').abierta, true)
  assert.equal(v('2026-10-31', '2026-11-11').abierta, false)
  assert.equal(v('2026-10-31', '2026-10-31').abierta, false) // todavía es octubre: se marca septiembre, no octubre
  assert.equal(v('2026-09-30', '2026-10-05').abierta, true) // en octubre, primeros 10 días, se marca septiembre
  assert.equal(v('2026-12-31', '2027-01-05').abierta, true) // cambio de año
  assert.equal(v('2026-10-31', '2026-11-05').fechaSugerida, '2026-11-05') // propuesta: el día 10, o hoy si todavía no llega (nunca futura)
  assert.equal(v('2026-10-31', '2026-11-20').fechaSugerida, '2026-11-10')
  assert.match(v('2026-10-31', '2026-11-20').mensaje, /cerró el 10\/11\/2026/)
  assert.match(v('2026-10-31', '2026-10-20').mensaje, /del 01\/11\/2026 al 10\/11\/2026/)
  // el pago unido de octubre termina el 31-oct: su mes es el del fin
  const oct = leidos(guardados())[8]
  assert.equal(oct.hasta, '2026-10-31')
  assert.equal(v(oct.hasta, '2026-11-03').abierta, true)
  // zona horaria: 03:00 UTC del 11-nov son las 22:00 del 10-nov en Bogotá
  assert.equal(hoyEnBogota(new Date('2026-11-11T03:00:00Z')), '2026-11-10')
  assert.equal(v('2026-10-31', hoyEnBogota(new Date('2026-11-11T03:00:00Z'))).abierta, true)
  assert.equal(v('2026-10-31', hoyEnBogota(new Date('2026-11-11T05:00:00Z'))).abierta, false)
  assert.equal(v('', '2026-11-01').abierta, false) // sin fecha de fin no se inventa nada
})

// ---------- R6: el RP nuevo y el CDP ----------
const cdps234 = () => calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA() }).cdps
test('R6 el RP nuevo cabe en el disponible del CDP existente: no se pregunta nada', () => {
  const r = resolverCdpAdicion({ cdps: cdps234(), cdpVigente: '234', cdp: { numero: '234' }, valorRp: 5000000 })
  assert.deepEqual([r.pregunta, r.ok, r.reparto], [false, true, [{ numero: '234', parte: 5000000, nuevo: false }]])
  // justo el disponible también cabe
  assert.equal(resolverCdpAdicion({ cdps: cdps234(), cdpVigente: '234', cdp: { numero: '234' }, valorRp: 7061236 }).pregunta, false)
  // una elección vieja se ignora si ya cabe
  assert.equal(resolverCdpAdicion({ cdps: cdps234(), cdpVigente: '234', cdp: { numero: '300', valor: 1, fecha: '2026-11-01' }, valorRp: 5000000, modo: 'dividir' }).ok, true)
})
test('R6 el RP ($ 10.169.080) NO cabe en el disponible ($ 7.061.236): se pregunta; (a) cubre todo exige CDP nuevo con número, valor ≥ RP y fecha; el existente no se toca', () => {
  const base = { cdps: cdps234(), cdpVigente: '234', valorRp: 10169080 }
  const sin = resolverCdpAdicion({ ...base, cdp: { numero: '234' } })
  assert.equal(sin.pregunta, true)
  assert.equal(sin.ok, false)
  assert.equal(sin.errores[0].campo, 'cdp.numero')
  assert.match(sin.errores[0].mensaje, /no alcanza: tiene \$ 7\.061\.236 disponibles y el RP nuevo pide \$ 10\.169\.080/)
  const nuevoSinModo = resolverCdpAdicion({ ...base, cdp: { numero: '300', valor: 12000000, fecha: '2026-11-02' } })
  assert.equal(nuevoSinModo.ok, false)
  assert.equal(nuevoSinModo.errores[0].campo, 'cdpModo')
  assert.match(nuevoSinModo.errores[0].mensaje, /¿El CDP nuevo cubrirá todo el RP o se dividen los gastos\?/)
  const ok = resolverCdpAdicion({ ...base, cdp: { numero: '300', valor: 12000000, fecha: '2026-11-02' }, modo: 'cubre-todo' })
  assert.deepEqual([ok.ok, ok.reparto], [true, [{ numero: '300', parte: 10169080, nuevo: true, valorCdp: 12000000, fecha: '2026-11-02' }]])
  assert.equal(resolverCdpAdicion({ ...base, cdp: { numero: '300', valor: 10000000, fecha: '2026-11-02' }, modo: 'cubre-todo' }).errores[0].campo, 'cdp.valor') // no cubre todo
  assert.equal(resolverCdpAdicion({ ...base, cdp: { numero: '300', valor: 12000000 }, modo: 'cubre-todo' }).errores[0].campo, 'cdp.fecha')
  assert.equal(resolverCdpAdicion({ ...base, cdp: { numero: '300', fecha: '2026-11-02' }, modo: 'cubre-todo' }).errores[0].campo, 'cdp.valor')
})
test('R6 (b) se dividen los gastos: por defecto todo el disponible del existente ($ 7.061.236) y el resto ($ 3.107.844) del CDP nuevo; la parte nunca pasa del disponible', () => {
  const base = { cdps: cdps234(), cdpVigente: '234', valorRp: 10169080, modo: 'dividir', cdp: { numero: '300', valor: 3107844, fecha: '2026-11-02' } }
  const r = resolverCdpAdicion(base)
  assert.equal(r.ok, true, JSON.stringify(r.errores))
  assert.deepEqual(r.reparto, [{ numero: '234', parte: 7061236, nuevo: false }, { numero: '300', parte: 3107844, nuevo: true, valorCdp: 3107844, fecha: '2026-11-02' }])
  assert.equal(r.restoSugerido, 3107844)
  const menos = resolverCdpAdicion({ ...base, existente: { parte: 5000000 }, cdp: { numero: '300', valor: 5169080, fecha: '2026-11-02' } })
  assert.deepEqual(menos.reparto.map((x) => [x.numero, x.parte]), [['234', 5000000], ['300', 5169080]])
  assert.match(resolverCdpAdicion({ ...base, existente: { parte: 7061237 } }).errores[0].mensaje, /solo se pueden usar \$ 7\.061\.236/)
  assert.equal(resolverCdpAdicion({ ...base, cdp: { numero: '300', valor: 1000, fecha: '2026-11-02' } }).errores[0].campo, 'cdp.valor') // el CDP nuevo no cubre el resto
  assert.equal(resolverCdpAdicion({ ...base, existente: { parte: 10169080 } }).errores[0].campo, 'cdpExistente.parte') // si el existente cubre todo, no hace falta CDP nuevo
})
test('R6 orden de consumo: los pagos consumen PRIMERO la parte del CDP existente y DESPUÉS la del nuevo; cada CDP conserva su valor y su parte (comprometido, pagado, por pagar, disponible)', () => {
  const reparto = [{ numero: '234', parte: 7061236, valorCdp: null }, { numero: '300', parte: 3107844, valorCdp: 12000000, nuevo: true }]
  const ent = (marcados) => calcularSaldos({ pagos: leidos(guardados(marcados)), ...ENTRADA({ adiciones: [{ ...ENTRADA().adiciones[0], repartoCdp: reparto }] }) })
  const t = '2026-11-20T10:00:00.000Z'
  const sin = ent({})
  const c234 = sin.cdps.find((c) => c.numero === '234')
  const c300 = sin.cdps.find((c) => c.numero === '300')
  assert.deepEqual([c234.comprometido, c234.disponible, c300.comprometido, c300.valor, c300.disponible], [30893408 + 7061236, 48123724 - 37954644, 3107844, 12000000, 12000000 - 3107844])
  assert.deepEqual([c234.asignado, c300.asignado], [30893408 + 7061236, 3107844]) // lo asignado al RP 2 (10.169.080) llena primero el existente
  assert.deepEqual([c234.pagado, c234.porPagar, c300.pagado, c300.porPagar], [0, 37954644, 0, 3107844])
  // pagados los pagos 1 a 9: el RP 2 lleva $ 3.475.508 pagados, todo dentro de la parte del CDP existente
  const hasta9 = ent(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => [i, t])))
  assert.equal(hasta9.rps[1].pagado, 3475508)
  assert.deepEqual([hasta9.cdps.find((c) => c.numero === '300').pagado], [0])
  // todo pagado: el RP 2 ($ 10.169.080) llena la parte del existente ($ 7.061.236) y el resto ($ 3.107.844) cae en el nuevo
  const todo = ent(Object.fromEntries(guardados().map((p) => [p.id, t])))
  assert.equal(todo.rps[1].pagado, 10169080)
  assert.deepEqual([todo.cdps.find((c) => c.numero === '234').pagado, todo.cdps.find((c) => c.numero === '300').pagado, todo.cdps.find((c) => c.numero === '300').porPagar], [30893408 + 7061236, 3107844, 0])
  // pagar solo mueve pagado / por pagar: el disponible no cambia
  assert.equal(todo.cdps.find((c) => c.numero === '234').disponible, c234.disponible)
})
test('R6 «cubre todo»: el CDP existente conserva su valor y el nuevo respalda SOLO al RP nuevo (nunca se cruzan los valores)', () => {
  const s = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ adiciones: [{ ...ENTRADA().adiciones[0], repartoCdp: [{ numero: '300', parte: 10169080, valorCdp: 12000000 }] }] }) })
  const [a, b] = s.cdps
  assert.deepEqual([a.numero, a.valor, a.comprometido, a.disponible], ['234', 48123724, 30893408, 17230316])
  assert.deepEqual([b.numero, b.valor, b.comprometido, b.disponible, b.rps], ['300', 12000000, 10169080, 1830920, ['RP 2']])
})

// ---------- R2 ----------
test('R2 el valor del contrato antes y después: $ 30.893.408 + $ 10.169.080 = $ 41.062.488; el valor de cada RP va aparte', () => {
  assert.deepEqual(valorDelContrato({ valorOriginal: 30893408, valoresPrevios: [], valorAdicion: 10169080 }), { inicial: 30893408, adicionesPrevias: 0, antes: 30893408, adicion: 10169080, despues: 41062488 })
  assert.equal(valorDelContrato({ valorOriginal: 100, valoresPrevios: [10, 5], valorAdicion: 20 }).despues, 135)
  assert.equal(valorDelContrato({ valorOriginal: null, valorAdicion: 5 }), null) // sin valor inicial no se inventa
})

// ---------- R3 ----------
test('R3 una adición exige su RP 2 con número y valor (error); sin la regla, solo «Revisar» como hoy', () => {
  const ad = { ...camposAdicionVacios(), numeroAdicion: '1', numeroContrato: '2026029001', identificacion: '1000000001', plazoMeses: 2, plazoDias: 19, valorAdicion: 10169080, rp2: { numero: '', valor: null }, cdp: { numero: '234', valor: null, fecha: '' } }
  const contrato = { numeroDocumento: '1000000001', valorOriginal: 30893408, valorAdiciones: 0, plazoMeses: 8, plazoDias: 0, plazoAdicionalDias: 0, mensualidad: M, cdpNumero: '234', finActual: '2026-10-03', tieneActa: true, numerosAdiciones: [] }
  const con = verificarAdicion(ad, contrato, calcularAdicion(AD), { rp2Exigido: true })
  assert.deepEqual(con.filter((a) => a.nivel === 'error').map((a) => a.campo).sort(), ['rp2.numero', 'rp2.valor'])
  const sin = verificarAdicion(ad, contrato, calcularAdicion(AD))
  assert.deepEqual(sin.filter((a) => a.campo === 'rp2.numero').map((a) => a.nivel), ['revisar'])
  assert.equal(sin.some((a) => a.campo === 'rp2.valor' && a.nivel === 'error'), false)
  assert.deepEqual(verificarAdicion({ ...ad, rp2: { numero: '10027', valor: 10169080 } }, contrato, calcularAdicion(AD), { rp2Exigido: true }).filter((a) => a.nivel === 'error'), [])
})

// ---------- R1 / C2 / C6 ----------
const M1 = 1000000
const tramoUno = () => ({ finOriginal: '2026-10-03', meses: 0, dias: 10, valorAdicion: 333333, mensualidad: M1, rp1: '1370', rp2: '10027', numeroAdicion: 1 })
function pagosDosAdiciones() {
  const a1 = calcularAdicion(tramoUno())
  const base = [{ id: 1, item: 1, fecha: '2026-10-03', desde: '2026-10-01', hasta: '2026-10-03', valor: 100000, descripcion: 'INFORME', origen: 'acta', reparto: [] }]
  const filas1 = a1.filas.map((f, i) => ({ id: 2 + i, item: 2 + i, fecha: '', desde: f.desde, hasta: f.hasta, valor: f.valor, descripcion: f.descripcion, origen: 'calculado', reparto: f.reparto }))
  const a2 = calcularAdicion({ ...tramoUno(), finOriginal: a1.finNuevo, dias: 20, valorAdicion: 666667, rp1: '10027', rp2: '10028', numeroAdicion: 2 })
  const filas2 = a2.filas.map((f, i) => ({ id: 2 + filas1.length + i, item: 2 + filas1.length + i, fecha: '', desde: f.desde, hasta: f.hasta, valor: f.valor, descripcion: f.descripcion, origen: 'calculado', reparto: f.reparto }))
  return { a1, a2, base, filas1, filas2 }
}
test('R1 un pago no puede tener dos adiciones: una segunda adición que empieza en el mismo mes donde terminó la primera (que ya se unió al RP 1) se detecta; una que no mezcla pasa', () => {
  const { a1, base, filas1 } = pagosDosAdiciones()
  assert.equal(a1.finNuevo, '2026-10-13')
  const antes = leidos([...base, ...filas1]).at(-1)
  assert.equal(antes.reparto.length, 2) // octubre: RP 1 + RP 2 de la primera adición
  const unida = calcularAdicion({ finOriginal: '2026-10-13', meses: 0, dias: 20, valorAdicion: 666667, mensualidad: M1, rp1: '10027', rp2: '10028', numeroAdicion: 2, pagoUnico: true, saldos: true, ultimoPago: antes })
  const m = pagoMezclaDosAdiciones(antes, unida.filas)
  assert.deepEqual(m, { item: 1 })
  assert.match(MENSAJE_DOS_ADICIONES(m.item), /un pago solo puede mezclar el RP anterior con el RP de UNA adición/)
  // una segunda adición que empieza en el mes siguiente no mezcla nada
  const aparte = calcularAdicion({ finOriginal: '2026-10-31', meses: 0, dias: 30, valorAdicion: 1000000, mensualidad: M1, rp1: '10027', rp2: '10028', numeroAdicion: 2, pagoUnico: true, saldos: true, ultimoPago: antes })
  assert.equal(pagoMezclaDosAdiciones(antes, aparte.filas), null)
  // la primera adición sola (une el parcial del acta con la adición: dos partes) tampoco es problema
  assert.equal(pagoMezclaDosAdiciones({ item: 1, reparto: [] }, calcularAdicion({ ...tramoUno(), pagoUnico: true, saldos: true, ultimoPago: { item: 1, desde: '2026-10-01', hasta: '2026-10-03', valor: 100000 } }).filas), null)
  assert.equal(pagoMezclaDosAdiciones(null, []), null)
})
test('C2 / C6 por robustez, con tres partes en un pago (datos viejos): cada parte se acumula por su tramo de origen; pagado y pagadoParcial salen de TODAS las filas y la metadata es la de la fila que completó el pago', () => {
  const { base, filas1, filas2 } = pagosDosAdiciones()
  const t1 = '2026-11-02T10:00:00.000Z'
  const t2 = '2026-11-05T10:00:00.000Z'
  const marcar = (lista, marcas) => lista.map((p) => (marcas[p.id] ? { ...p, pagadoEn: marcas[p.id], pagadoPor: 9, fechaPagoReal: marcas[p.id].slice(0, 10) } : p))
  const todas = (marcas) => marcar([...base, ...filas1, ...filas2], marcas)
  const l = leidos(todas({}))
  const oct = l.find((p) => p.hasta >= '2026-10-31' || p.reparto?.length === 3) // el pago del mes compartido
  const tres = l.find((p) => p.reparto?.length === 3)
  assert.ok(tres, JSON.stringify(l.map((p) => [p.item, p.reparto?.length])))
  assert.deepEqual(tres.reparto.map((r) => r.rp), ['1370', '10027', '10028'])
  assert.deepEqual(tres.reparto.map((r) => r.tramo), [0, 1, 2])
  assert.ok(oct)
  const s = calcularSaldos({ pagos: l, rp1: { numero: '1370', valor: 1000000 }, cdp: { numero: '9', valor: 20000000 }, adiciones: [{ numeroAdicion: 1, finAnterior: '2026-10-03', rp2: { numero: '10027', valor: 333333 }, cdp: { numero: '9', valor: null } }, { numeroAdicion: 2, finAnterior: '2026-10-13', rp2: { numero: '10028', valor: 666667 }, cdp: { numero: '9', valor: null } }], mensualidad: M1, plazoOriginalDias: 30 })
  const parteDe = (rp) => l.flatMap((p) => p.reparto ?? []).filter((r) => r.rp === rp).reduce((a, r) => a + r.valor, 0)
  assert.equal(s.rps[1].asignado, parteDe('10027')) // la parte de la 1.ª adición va al RP 2 y no al RP 3 (acumulada por origen)
  assert.equal(s.rps[2].asignado, parteDe('10028'))
  // C6: marcada solo la primera y la tercera fila → incompleto, sin metadata; con las tres → completo con la metadata de la que lo completó
  const ids = tres.ids
  assert.equal(ids.length, 3)
  const parcial = leidos(todas({ [ids[0]]: t1, [ids[2]]: t2 })).find((p) => p.ids?.length === 3)
  assert.deepEqual([parcial.pagado, parcial.pagadoParcial, 'pagadoEn' in parcial, 'fechaPagoReal' in parcial], [false, true, false, false])
  assert.deepEqual(parcial.reparto.map((r) => r.pagado), [true, false, true])
  const completo = leidos(todas({ [ids[0]]: t1, [ids[1]]: t2, [ids[2]]: '2026-11-03T10:00:00.000Z' })).find((p) => p.ids?.length === 3)
  assert.deepEqual([completo.pagado, completo.pagadoParcial, completo.pagadoEn, completo.fechaPagoReal], [true, false, t2, '2026-11-05'])
})

// ---------- C4 / C5 / R5 ----------
test('C4 el CDP existe sin valor registrado pero todos sus RP tienen valor: la disponibilidad provisional usa el valor digitado; si falta el valor de algún RP, sigue indeterminada', () => {
  const sinValor = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ cdp: { numero: '234', valor: null } }) }).cdps
  const e = evaluarCdpAdicion({ cdps: sinValor, cdp: { numero: '234', valor: 48123724 }, valorAdicion: 5000000 })
  assert.equal(e.alcanza, true)
  assert.match(e.mensaje, /quedaría \$ 2\.061\.236/)
  assert.match(e.mensaje, /Se usó el valor que escribiste/)
  assert.equal(evaluarCdpAdicion({ cdps: sinValor, cdp: { numero: '234', valor: 45000000 }, valorAdicion: 5000000 }).alcanza, false)
  const sinRp = calcularSaldos({ pagos: leidos(guardados()), ...ENTRADA({ cdp: { numero: '234', valor: null }, adiciones: [{ ...ENTRADA().adiciones[0], rp2: { numero: '10027', valor: null } }] }) }).cdps
  assert.equal(evaluarCdpAdicion({ cdps: sinRp, cdp: { numero: '234', valor: 48123724 }, valorAdicion: 5000000 }).alcanza, null)
  // y el resolvedor del RP nuevo usa lo mismo
  assert.equal(resolverCdpAdicion({ cdps: sinValor, cdpVigente: '234', cdp: { numero: '234', valor: 48123724 }, valorRp: 5000000 }).pregunta, false)
})
test('C5 la verificación del RP 1 se hace desde que existen su valor, la mensualidad y el plazo (con o sin adiciones) y compara en pesos con tolerancia de redondeo, no un día', () => {
  const s = (rp1v, extra = {}) => calcularSaldos({ pagos: pagosActa(), ...ENTRADA({ adiciones: [], rp1: { numero: '1370', valor: rp1v }, ...extra }) }).verificacionRp1
  assert.deepEqual(s(30893408), { diasPorValor: 240, diasPorFecha: 240, valorEsperado: 30893408, cuadra: true })
  assert.equal(s(30893408 + 9).cuadra, true)
  assert.equal(s(30893408 + 11).cuadra, false)
  assert.equal(s(30893408 + 128722).cuadra, false) // un día completo ya no pasa
  assert.equal(s(null), null)
  assert.equal(s(30893408, { mensualidad: null }), null)
})
test('R5 los valores de cada CDP nunca se cruzan: número y valor salen del MISMO CDP', () => {
  assert.deepEqual(cdpInicial({ cdpNumero: '234' }, { cdp: { numero: '234', valor: 48123724 } }), { numero: '234', valor: 48123724, aviso: null })
  // el contrato dice 234 y el acta 300: vale el del acta con su valor, y queda el aviso
  const x = cdpInicial({ cdpNumero: '234' }, { cdp: { numero: '300', valor: 1000 } })
  assert.deepEqual([x.numero, x.valor], ['300', 1000])
  assert.match(x.aviso, /el contrato dice CDP 234 y el acta dice CDP 300/i)
  // el acta no trae número: el del contrato con valor desconocido (nunca el valor de otro CDP)
  const y = cdpInicial({ cdpNumero: '234' }, { cdp: { valor: 5555 } })
  assert.deepEqual([y.numero, y.valor], ['234', null])
  assert.ok(y.aviso)
  assert.deepEqual(cdpInicial({ cdpNumero: '234' }, {}), { numero: '234', valor: null, aviso: null })
  assert.deepEqual(cdpInicial({}, {}), { numero: '', valor: null, aviso: null })
})
test('validarAdicion deja pasar cdpModo y cdpExistente solo si vienen y los revisa', () => {
  const base = { ...camposAdicionVacios(), numeroAdicion: '1', numeroContrato: '2026029001', identificacion: '1000000001', plazoMeses: 1, valorAdicion: 1000 }
  assert.equal('cdpModo' in validarAdicion(base).adicion, false)
  const v = validarAdicion({ ...base, cdpModo: 'dividir', cdpExistente: { numero: '123', parte: 500 } })
  assert.deepEqual([v.ok, v.adicion.cdpModo, v.adicion.cdpExistente], [true, 'dividir', { numero: '123', parte: 500 }])
  assert.equal(validarAdicion({ ...base, cdpModo: 'otra' }).ok, false)
  assert.equal(validarAdicion({ ...base, cdpExistente: { numero: 'x', parte: 1 } }).ok, false)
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

const CRONO = [[1, '2041-02-02', '2041-02-28', 900000], ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => [i + 2, `2041-0${m}-01`, `2041-0${m}-${m === 4 || m === 6 || m === 9 ? '30' : '31'}`, 1000000]), [9, '2041-10-01', '2041-10-03', 100000]]
const filaActa = (numero, cedula, n, cdpValor) => ({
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
const adicion = (numeroContrato, cedula, n, extra = {}) => ({ ...camposAdicionVacios(), numeroAdicion: String(n), numeroContrato, identificacion: cedula, contratista: 'PRUEBA UNO PRUEBA DOS', plazoMeses: 0, plazoDias: 10, valorAdicion: 333333, cdp: { numero: '123', valor: null, fecha: '2041-01-20' }, rp2: { numero: '10027', valor: 333333 }, ...extra })
const guardar = (contratoId, ad) => call('POST', '/api/contratos/adiciones/guardar', { body: { filas: [{ ...ad, contratoId }] }, token: T.admin })

test('servidor: preparación con la novedad de saldos y tres contratos (CDP de $ 10.000.000, $ 12.000.000 y $ 10.000.000)', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones', 'contratos-adiciones-pago-unico', 'contratos-cronograma-saldos']) await aprobar(id)
  await reiniciarLimites()
  T.admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  T.comp = (await call('POST', '/api/componentes', { body: { nombre: 'Salud Ambiental', sigla: 'SA' }, token: T.admin })).data.componente.id
  T.a = await crearContrato('2026029001', '1000000001', 9001, 10000000)
  T.b = await crearContrato('2026029002', '1000000002', 9002, 12000000)
  T.c = await crearContrato('2026029003', '1000000003', 9003, 10000000)
})

test('R3 servidor: sin número o sin valor del RP 2 la adición se rechaza y no se guarda nada', async () => {
  const antes = (await ficha(T.a)).fechas.fin
  for (const rp2 of [{ numero: '', valor: 333333 }, { numero: '10027', valor: null }]) {
    const r = (await guardar(T.a, adicion('2026029001', '1000000001', 1, { rp2 }))).data.resultados[0]
    assert.equal(r.estado, 'error', JSON.stringify(r))
    assert.match(r.motivo, /RP 2/)
  }
  assert.equal((await ficha(T.a)).fechas.fin, antes)
  assert.equal(datos().contrato_adiciones?.length ?? 0, 0)
})

test('R6 servidor: el RP no cabe en el disponible del CDP ($ 2.000.000): sin CDP nuevo no se guarda; con CDP nuevo y «dividir» el reparto por CDP queda guardado y los saldos lo reflejan', async () => {
  const ad = (extra) => adicion('2026029001', '1000000001', 1, { plazoMeses: 2, plazoDias: 19, valorAdicion: 2633333, rp2: { numero: '10027', valor: 2633333 }, ...extra })
  const no = (await guardar(T.a, ad())).data.resultados[0]
  assert.equal(no.estado, 'error')
  assert.match(no.motivo, /El CDP 123 no alcanza: tiene \$ 2\.000\.000 disponibles/)
  const sinModo = (await guardar(T.a, ad({ cdp: { numero: '300', valor: 5000000, fecha: '2041-09-05' } }))).data.resultados[0]
  assert.equal(sinModo.estado, 'error')
  assert.match(sinModo.motivo, /¿El CDP nuevo cubrirá todo el RP o se dividen los gastos\?/)
  const pocoValor = (await guardar(T.a, ad({ cdp: { numero: '300', valor: 100, fecha: '2041-09-05' }, cdpModo: 'dividir' }))).data.resultados[0]
  assert.equal(pocoValor.estado, 'error')
  assert.match(pocoValor.motivo, /debe cubrir el resto del RP/)
  assert.equal(datos().contrato_adiciones?.length ?? 0, 0)
  // la vista previa le dice a la pantalla que hay que preguntar (el RP 2 no cabe)
  const ok = (await guardar(T.a, ad({ cdp: { numero: '300', valor: 5000000, fecha: '2041-09-05' }, cdpModo: 'dividir' }))).data.resultados[0]
  assert.equal(ok.estado, 'creado', JSON.stringify(ok))
  const guardada = datos().contrato_adiciones.at(-1)
  assert.deepEqual(guardada.datos.repartoCdp, [{ numero: '123', parte: 2000000, nuevo: false }, { numero: '300', parte: 633333, nuevo: true, valorCdp: 5000000, fecha: '2041-09-05' }])
  const f = await ficha(T.a)
  const c123 = f.saldos.cdps.find((c) => c.numero === '123')
  const c300 = f.saldos.cdps.find((c) => c.numero === '300')
  assert.deepEqual([c123.valor, c123.comprometido, c123.disponible], [10000000, 10000000, 0])
  assert.deepEqual([c300.valor, c300.comprometido, c300.disponible], [5000000, 633333, 4366667])
  // R2 en la ficha: antes y después del valor del contrato
  assert.deepEqual(f.adiciones[0].valorContrato, { inicial: 8000000, adicionesPrevias: 0, antes: 8000000, adicion: 2633333, despues: 10633333 })
  assert.deepEqual(f.valorContrato, { inicial: 8000000, adicionesPrevias: 2633333, antes: 10633333, adicion: null, despues: null })
  assert.equal(f.adiciones[0].repartoCdp.length, 2)
})

test('R6 servidor: «cubre todo» exige el CDP nuevo con valor ≥ el RP; el CDP existente no se toca', async () => {
  const ad = (extra) => adicion('2026029003', '1000000003', 1, { plazoMeses: 2, plazoDias: 19, valorAdicion: 2633333, rp2: { numero: '10027', valor: 2633333 }, cdpModo: 'cubre-todo', ...extra })
  const corto = (await guardar(T.c, ad({ cdp: { numero: '300', valor: 2000000, fecha: '2041-09-05' } }))).data.resultados[0]
  assert.equal(corto.estado, 'error')
  assert.match(corto.motivo, /debe cubrir todo el RP/)
  const ok = (await guardar(T.c, ad({ cdp: { numero: '300', valor: 3000000, fecha: '2041-09-05' } }))).data.resultados[0]
  assert.equal(ok.estado, 'creado', JSON.stringify(ok))
  assert.deepEqual(datos().contrato_adiciones.at(-1).datos.repartoCdp, [{ numero: '300', parte: 2633333, nuevo: true, valorCdp: 3000000, fecha: '2041-09-05' }])
  const f = await ficha(T.c)
  assert.deepEqual(f.saldos.cdps.map((c) => [c.numero, c.valor, c.comprometido, c.disponible]), [['123', 10000000, 8000000, 2000000], ['300', 3000000, 2633333, 366667]])
})

test('R6 servidor: si el RP nuevo cabe en el disponible del CDP existente no se pregunta nada (y R1: una segunda adición que haría un pago con dos adiciones se rechaza con su mensaje)', async () => {
  const uno = (await guardar(T.b, adicion('2026029002', '1000000002', 1))).data.resultados[0] // 10 días: $ 333.333 caben en los $ 4.000.000 del CDP 123
  assert.equal(uno.estado, 'creado', JSON.stringify(uno))
  assert.deepEqual(datos().contrato_adiciones.at(-1).datos.repartoCdp, [{ numero: '123', parte: 333333, nuevo: false }])
  // la 2.ª adición (20 días) empieza el 14-oct, el mismo mes en que terminó la 1.ª: ese pago tendría RP 1 + RP 2 + RP 3
  const previa = await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: 'x' }, token: T.admin }) // sin texto válido: solo comprueba que la ruta responde
  assert.ok([200, 400].includes(previa.status))
  const dos = (await guardar(T.b, adicion('2026029002', '1000000002', 2, { plazoDias: 20, valorAdicion: 666667, rp2: { numero: '10028', valor: 666667 } }))).data.resultados[0]
  assert.equal(dos.estado, 'error', JSON.stringify(dos))
  assert.match(dos.motivo, /un pago solo puede mezclar el RP anterior con el RP de UNA adición/)
  assert.equal(datos().contrato_adiciones.filter((x) => x.contrato_id === T.b).length, 1)
})

test('R7 / C7 servidor: quien no ve montos no recibe cifras (ni en la lista, aunque la ronda de seguridad no esté aprobada, ni en las descripciones de los pagos); sin pagos marcados no hay claves de pagado en ningún pago ni reparto', async () => {
  for (const id of ['admin-componente-permisos', 'permisos-modulo', 'historial', 'primer-ingreso-cedula']) await aprobar(id)
  await aprobar('contratos-cronograma-saldos')
  await reiniciarLimites()
  const crear = await call('POST', '/api/usuarios', { body: { usuario: 'activador.sa', nombre: 'Activador SA', clave: 'Clave-12345', componenteId: T.comp }, token: T.admin })
  assert.equal(crear.status, 201, crear.text)
  assert.equal((await call('PUT', `/api/usuarios/${crear.data.usuario.id}`, { body: { permisos: ['contratos.activar'] }, token: T.admin })).status, 200)
  const t = (await call('POST', '/api/session', { body: { usuario: 'activador.sa', clave: 'Clave-12345' } })).data.token
  const lista = await call('GET', '/api/contratos', { token: t })
  assert.equal(lista.status, 200, lista.text)
  assert.ok(lista.data.contratos.length >= 3)
  assert.ok(lista.data.contratos.every((c) => c.valorTotal === null && c.mensualidad === null))
  const ver = await call('GET', `/api/contratos/${T.b}`, { token: t })
  const c = ver.data.contrato
  assert.ok(c.cronograma.filter((p) => p.origen !== 'calculado').every((p) => /^Pago \d+: del \d{2}\/\d{2}\/\d{4} al \d{2}\/\d{2}\/\d{4}$/.test(p.descripcion)), JSON.stringify(c.cronograma.map((p) => p.descripcion)))
  assert.equal('valorContrato' in c && c.valorContrato !== null, false)
  assert.ok(c.adiciones.every((a) => a.valorContrato === null && a.repartoCdp.every((r) => r.parte === null && r.valorCdp === null)))
  for (const prohibido of ['8000000', '12000000', '333333', '10000000']) assert.equal(new RegExp(String.raw`(?<!\d)${prohibido}(?!\d)`).test(ver.text), false, prohibido)
  // C7: con solo los saldos aprobados, ni un pago ni un elemento de reparto trae claves de «pagos marcados» ni internas
  const g = await ficha(T.b)
  for (const p of g.cronograma) {
    for (const k of ['pagado', 'pagadoEn', 'pagadoPor', 'fechaPagoReal', 'pagadoParcial', 'ref', 'ventana', 'ids', 'tramo']) assert.equal(k in p, false, `pago ${p.item}: ${k}`)
    for (const r of p.reparto ?? []) assert.deepEqual(Object.keys(r).sort(), ['adicion', 'dias', 'rp', 'valor'])
  }
  assert.ok(g.cronograma.some((p) => p.reparto?.length > 1))
})
