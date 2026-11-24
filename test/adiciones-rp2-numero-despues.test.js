import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion, camposAdicionVacios } from '../shared/contratos/index.js'

// NOVEDAD:contratos-pagos-marcados — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contratos 2026029001…): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp2-numero-'))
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
function textoAdicion({ numero = '2026 02 9001', cedula = '1.000.000.001' } = {}) {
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
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesosTxt(10633333)}) ML, Soportado en el Certificado de Disponibilidad Presupuestal No 123 del 20 de enero de 2041 ${rubro} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesosTxt(1000000)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al Certificado de Disponibilidad Presupuestal .   123 del 20 de enero de 2041, ${rubro} por concepto de talento humano.`,
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].join('\n')
}
const CRONO = [[1, '2041-02-02', '2041-02-28', 900000], ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => [i + 2, `2041-0${m}-01`, `2041-0${m}-${m === 4 || m === 6 || m === 9 ? '30' : '31'}`, 1000000]), [9, '2041-10-01', '2041-10-03', 100000]]
const filaActa = (numero, cedula, n) => ({
  numeroActa: `AIC-SSA-${n}-2041`, numeroContrato: numero, identificacionContratista: cedula, valorContrato: 8000000, fechaSuscripcion: '2041-01-29', fechaInicio: '2041-02-02', fechaFin: '2041-10-03', plazoMeses: 8, plazoDias: 0,
  cdp: { numero: '123', valor: 12000000, fecha: '2041-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2041-01-30' },
  supervisores: [{ identificacion: '2000000002', nombre: 'PERSONA SUPERVISORA INVENTADA', fechaDesignacion: '2041-02-02' }],
  cronograma: CRONO.map(([item, d, h, valor]) => ({ item, fecha: h, descripcion: `PERIODO ${d} AL ${h}`, desde: d, hasta: h, valor })),
})
const T = {}
async function crearContrato(numero, cedula, n, componenteId = T.sa) {
  const c = (await call('POST', '/api/contratos/guardar', { body: { filas: [{ numeroContrato: numero, numeroDocumento: cedula, tipoDocumento: 'CC', nombres: 'Prueba Uno', apellidos: 'Prueba Dos', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE SALUD AMBIENTAL', componenteTexto: 'SALUD AMBIENTAL', plazoMeses: 8, plazoDias: 0, valorTotal: 8000000, mensualidad: 1000000, baseFraccion: 30, cdpNumero: '123', componenteId }] }, token: T.admin })).data.resultados[0]
  assert.equal(c.estado, 'creado', JSON.stringify(c))
  const a = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [{ ...filaActa(numero, cedula, n), contratoId: c.contratoId }] }, token: T.admin })
  assert.equal(a.data.resultados[0].estado, 'creado', JSON.stringify(a.data))
  return c.contratoId
}
// una adición del contrato: con `rp2` vacío se guarda sin número del RP 2 (el valor siempre va); n = 1 es la del texto, n = 2 es de un mes más
const cargarAdicion = async (contratoId, numero, cedula, { n = 1, rp2 = '' } = {}) => {
  const base = { ...camposAdicionVacios(), ...analizarAdicion(textoAdicion({ numero, cedula })).campos }
  const adicion = n === 1 ? { ...base, rp2: { numero: rp2, valor: 2633333 } } : { ...base, numeroAdicion: String(n), plazoMeses: 1, plazoDias: 0, valorAdicion: 1000000, rp2: { numero: rp2, valor: 1000000 } }
  return call('POST', '/api/contratos/adiciones/guardar', { body: { filas: [{ ...adicion, contratoId }] }, token: T.admin })
}
const ficha = async (id, token = T.admin) => (await call('GET', `/api/contratos/${id}`, { token })).data.contrato
const escribir = (id, n, body, token = T.adic) => call('PUT', `/api/contratos/${id}/adiciones/${n}/rp2`, { body, token })
const mesSiguiente = (f) => { let y = Number(f.slice(0, 4)); let m = Number(f.slice(5, 7)) + 1; if (m === 13) [y, m] = [y + 1, 1]; return `${y}-${String(m).padStart(2, '0')}` }
const marcar = async (id, item) => {
  const p = (await ficha(id))?.cronograma?.find((x) => x.item === item)
  const { fijarHoyVentana } = await import('../server/src/relojVentana.js')
  fijarHoyVentana(`${mesSiguiente(p.hasta)}-05`)
  return call('PUT', `/api/contratos/${id}/pagos`, { body: { item, pagado: true, ref: p.ref }, token: T.admin })
}
const filasPago = (id) => datos().contrato_pagos.filter((p) => p.contrato_id === id).sort((a, b) => a.id - b.id)
const adicionesFila = (id) => datos().contrato_adiciones.filter((a) => a.contrato_id === id).sort((a, b) => a.numero_adicion - b.numero_adicion)
const movimientos = async () => { await new Promise((ok) => setTimeout(ok, 300)); return (datos().historial ?? []).filter((m) => m.modulo === 'Contratos' && /número del RP 2/.test(m.accion)).map((m) => m.accion) }

test('preparación: dos componentes, dos contratos con acta (uno con adición con número) y los usuarios', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones', 'contratos-adiciones-pago-unico', 'contratos-cronograma-saldos', 'admin-componente-permisos', 'permisos-modulo', 'historial', 'primer-ingreso-cedula']) await aprobar(id)
  await reiniciarLimites()
  T.admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.admin })).data.componente.id
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vsp = await comp('Vigilancia en Salud Pública', 'VSP')
  T.a = await crearContrato('2026039001', '1000000001', 9101) // con adición que SÍ tiene número (10027)
  T.b = await crearContrato('2026039002', '1000000002', 9102) // sus adiciones se guardan sin número
  const g = await cargarAdicion(T.a, '2026 03 9001', '1.000.000.001', { rp2: '10027' })
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  const crear = async (usuario, nombre, componenteId) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', componenteId }, token: T.admin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  T.uAdic = await crear('adicion.sa', 'Adiciones SA', T.sa)
  T.uOtro = await crear('adicion.vsp', 'Adiciones VSP', T.vsp)
  T.uVer = await crear('ver.sa', 'Solo ver SA', T.sa)
  T.uPagos = await crear('pagos.sa', 'Pagos SA', T.sa)
})

test('SIN la novedad: la ruta responde 403 NOVELTY_PENDING (con o sin sesión), guardar sin número sigue bloqueado y la ficha no trae nada nuevo', async () => {
  const r = await escribir(T.a, 1, { numero: '555' }, T.admin)
  assert.equal(r.status, 403, r.text)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  assert.equal((await escribir(T.a, 1, { numero: '555' }, undefined)).data.code, 'NOVELTY_PENDING')
  assert.equal((await call('PUT', `/api/contratos/${T.a}/ADICIONES/1/RP2`, { body: { numero: '555' } })).data.code, 'NOVELTY_PENDING') // sin distinguir mayúsculas
  const sin = await cargarAdicion(T.b, '2026 03 9002', '1.000.000.002')
  assert.equal(sin.data.resultados[0].estado, 'error', 'sin la novedad el número sigue siendo obligatorio')
  assert.equal(adicionesFila(T.b).length, 0)
  assert.equal('puedeEscribirRp2' in (await ficha(T.a)), false)
})

test('CON la novedad: las adiciones se guardan sin número y la ficha ofrece escribirlo solo a quien puede', async () => {
  await aprobar('contratos-pagos-marcados')
  await aprobar('adiciones-rp2-numero-despues')
  await reiniciarLimites()
  for (const [u, permisos] of [[T.uAdic, ['contratos.adiciones']], [T.uOtro, ['contratos.adiciones']], [T.uVer, ['contratos.ver']], [T.uPagos, ['contratos.pagos']]]) assert.equal((await call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.admin })).status, 200)
  const entrar = async (u) => (await call('POST', '/api/session', { body: { usuario: u, clave: 'Clave-12345' } })).data.token
  T.adic = await entrar('adicion.sa')
  T.otro = await entrar('adicion.vsp')
  T.ver = await entrar('ver.sa')
  T.pagos = await entrar('pagos.sa')
  const g1 = await cargarAdicion(T.b, '2026 03 9002', '1.000.000.002')
  assert.equal(g1.data.resultados[0].estado, 'creado', JSON.stringify(g1.data))
  assert.equal(adicionesFila(T.b)[0].rp2.numero, '')
  assert.equal((await ficha(T.b, T.adic)).puedeEscribirRp2, true)
  assert.equal((await ficha(T.b, T.admin)).puedeEscribirRp2, true)
  for (const token of [T.ver, T.pagos, T.otro]) assert.equal((await ficha(T.b, token))?.puedeEscribirRp2, undefined)
  assert.equal((await ficha(T.a, T.adic)).puedeEscribirRp2, undefined, 'si todas las adiciones tienen número no hay nada que escribir')
})

test('escribir el número: formato inválido 400, sin permiso 403, otro componente 404, adición inexistente 404 y no se toca nada', async () => {
  const antes = JSON.stringify([adicionesFila(T.b), filasPago(T.b)])
  for (const body of [{ numero: 'abc' }, { numero: '' }, { numero: '  ' }, { numero: '1234567890123' }, { numero: '12 3' }, { numero: 10027 }, { numero: ['1'] }, { numero: { a: 1 } }, {}]) {
    const r = await escribir(T.b, 1, body)
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.text}`)
  }
  for (const token of [T.ver, T.pagos]) {
    const r = await escribir(T.b, 1, { numero: '10027' }, token)
    assert.deepEqual([r.status, r.data.code], [403, 'NO_PERM'])
  }
  assert.equal((await escribir(T.b, 1, { numero: '10027' }, T.otro)).status, 404) // otro componente: ni sabe que existe
  assert.equal((await escribir(T.b, 9, { numero: '10027' })).status, 404)
  assert.equal((await call('PUT', `/api/contratos/${T.b}/adiciones/x/rp2`, { body: { numero: '10027' }, token: T.adic })).status, 404)
  assert.equal((await call('PUT', '/api/contratos/99999/adiciones/1/rp2', { body: { numero: '10027' }, token: T.adic })).status, 404)
  assert.equal((await call('PUT', `/api/contratos/${T.b}/adiciones/1/rp2`, { body: { numero: '10027' } })).status, 401) // sin sesión: la novedad está aprobada y pide sesión
  assert.equal(JSON.stringify([adicionesFila(T.b), filasPago(T.b)]), antes)
  assert.deepEqual(await movimientos(), [])
})

test('un número que ya es de otro RP del contrato (el del acta o el de otra adición) se rechaza con 409', async () => {
  const g2 = await cargarAdicion(T.b, '2026 03 9002', '1.000.000.002', { n: 2 })
  assert.equal(g2.data.resultados[0].estado, 'creado', JSON.stringify(g2.data))
  const antes = JSON.stringify(adicionesFila(T.b))
  const r = await escribir(T.b, 1, { numero: '456' }) // el RP del acta
  assert.deepEqual([r.status, r.data.code], [409, 'RP2_REPETIDO'])
  assert.equal(JSON.stringify(adicionesFila(T.b)), antes)
})

test('escribir el número: se guarda una vez, los pagos y los saldos lo muestran y lo ya pagado no cambia', async () => {
  // el pago 9 (el mes donde cambia el RP) se paga ANTES de escribir el número
  assert.equal((await marcar(T.b, 9)).status, 200)
  const antes = await ficha(T.b, T.admin)
  assert.match(antes.cronograma[8].rp, /RP 2 \(sin número\)/)
  assert.equal(antes.saldos.rps[1].numero, '')
  const filasAntes = JSON.stringify(filasPago(T.b))
  const r = await escribir(T.b, 1, { numero: ' 10027 ' })
  assert.deepEqual([r.status, r.data.ok, r.data.estado], [200, true, 'escrito'], r.text)
  // la adición lleva el número (columna y copia de sus datos); los pagos guardados NO se tocaron (ni valores, ni reparto, ni marcas)
  assert.equal(adicionesFila(T.b)[0].rp2.numero, '10027')
  assert.equal(adicionesFila(T.b)[0].datos.rp2.numero, '10027')
  assert.equal(JSON.stringify(filasPago(T.b)), filasAntes)
  // la ficha, el cronograma y los saldos pasan a mostrar el número
  const f = await ficha(T.b, T.admin)
  assert.equal(f.adiciones[0].rp2.numero, '10027')
  assert.equal(f.puedeEscribirRp2, true, 'la adición 2 sigue sin número')
  assert.match(f.cronograma[8].rp, /RP 1 \(456\) y RP 2 \(10027\)/)
  assert.equal(f.cronograma[8].reparto[1].rp, '10027')
  assert.equal(f.saldos.rps[1].numero, '10027')
  // lo pagado sigue pagado, con su fecha, quién y valor; y los saldos lo siguen contando
  assert.deepEqual([antes.cronograma[8].pagado, f.cronograma[8].pagado], [true, true])
  for (const campo of ['pagadoEn', 'pagadoPor', 'fechaPagoReal', 'valor', 'desde', 'hasta']) assert.equal(f.cronograma[8][campo], antes.cronograma[8][campo], campo)
  assert.equal(f.saldos.rps[1].pagado, antes.saldos.rps[1].pagado)
  assert.equal(f.saldos.rps[0].pagado, antes.saldos.rps[0].pagado)
  assert.equal(f.saldos.cdps[0].pagado, antes.saldos.cdps[0].pagado)
  // los pagos siguientes de la adición 1 (guardados con el número vacío) ya dicen su número
  assert.ok(f.cronograma.filter((p) => p.item > 9 && p.hasta <= '2041-12-31').every((p) => p.rp.includes('RP 2 (10027)')), JSON.stringify(f.cronograma.map((p) => [p.item, p.hasta, p.rp])))
  // se escribe UNA vez: la segunda, aunque sea otro número o el mismo, es 409 y no cambia nada
  for (const numero of ['10099', '10027']) {
    const otra = await escribir(T.b, 1, { numero })
    assert.deepEqual([otra.status, otra.data.code], [409, 'RP2_YA_TIENE'])
  }
  assert.equal(adicionesFila(T.b)[0].rp2.numero, '10027')
  // la adición 2: no puede repetir el de la adición 1
  const dup = await escribir(T.b, 2, { numero: '10027' })
  assert.deepEqual([dup.status, dup.data.code], [409, 'RP2_REPETIDO'])
  assert.equal((await escribir(T.b, 2, { numero: '10028' }, T.admin)).status, 200) // el administrador general también puede
  const f2 = await ficha(T.b, T.admin)
  assert.deepEqual(f2.adiciones.map((a) => a.rp2.numero), ['10027', '10028'])
  assert.equal(f2.puedeEscribirRp2, undefined)
  assert.deepEqual(f2.saldos.rps.map((x) => x.numero), ['456', '10027', '10028'])
  assert.equal(f2.cronograma[8].pagado, true)
})

test('la adición que ya tenía número (contrato A) no se puede cambiar desde aquí', async () => {
  const r = await escribir(T.a, 1, { numero: '777' })
  assert.deepEqual([r.status, r.data.code], [409, 'RP2_YA_TIENE'])
  assert.equal(adicionesFila(T.a)[0].rp2.numero, '10027')
})

test('Historial: solo «Escribió el número del RP 2 de la adición N del contrato N», sin el número, montos, cédulas ni nombres', async () => {
  const mov = await movimientos()
  assert.deepEqual(mov, ['Escribió el número del RP 2 de la adición 1 del contrato 2026039002', 'Escribió el número del RP 2 de la adición 2 del contrato 2026039002'])
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo === 'Contratos'))
  for (const prohibido of ['10027', '10028', '1000000002', '2633333', '1000000', 'Prueba Uno', 'PRUEBA UNO']) assert.equal(todo.includes(prohibido), false, prohibido)
})

test('la carga normal de una adición también rechaza un número de RP 2 que ya es el del acta o el de otra adición (con la novedad), sin guardar nada', async () => {
  const antes = JSON.stringify([adicionesFila(T.b), filasPago(T.b)])
  for (const rp2 of ['10027', '10028', '456']) {
    const r = await cargarAdicion(T.b, '2026 03 9002', '1.000.000.002', { n: 3, rp2 })
    assert.equal(r.data.resultados[0].estado, 'error', `${rp2}: ${JSON.stringify(r.data)}`)
    assert.match(r.data.resultados[0].motivo, /ya es el de otro RP/)
  }
  assert.equal(JSON.stringify([adicionesFila(T.b), filasPago(T.b)]), antes)
})

test('retirar la aprobación de la novedad devuelve la lectura de antes: la ficha y el marcado de pagos no rellenan el número', async () => {
  await aprobar('adiciones-rp2-numero-despues', false)
  await reiniciarLimites()
  const f = await ficha(T.b, T.admin)
  assert.equal('puedeEscribirRp2' in f, false)
  assert.match(f.cronograma[8].rp, /RP 2 \(sin número\)/) // el pago se guardó sin número y sin la novedad se lee igual que antes
  assert.equal(f.cronograma[8].reparto[1].rp, '')
  assert.equal((await marcar(T.b, 10)).status, 200) // marcar sigue funcionando con la lectura de antes
  assert.equal(f.cronograma[8].pagado, true)
  assert.equal((await escribir(T.b, 1, { numero: '555' }, T.admin)).data.code, 'NOVELTY_PENDING')
  await aprobar('adiciones-rp2-numero-despues')
  await reiniciarLimites()
  assert.match((await ficha(T.b, T.admin)).cronograma[8].rp, /RP 2 \(10027\)/)
})

test('un id fuera de rango o mal escrito da 404 limpio, y sin permiso se responde 403 antes de revelar si el contrato existe', async () => {
  for (const id of ['99999999999999999999', '2147483648', '0', '-1', '1.5', 'abc']) {
    const r = await call('PUT', `/api/contratos/${id}/adiciones/1/rp2`, { body: { numero: '10027' }, token: T.admin })
    assert.equal(r.status, 404, `${id}: ${r.text}`)
  }
  for (const id of [T.b, 99999, '99999999999999999999']) assert.equal((await call('PUT', `/api/contratos/${id}/adiciones/1/rp2`, { body: { numero: '10027' }, token: T.ver })).status, 403)
})

test('dos escrituras a la vez en la misma adición: solo una gana y la otra recibe 409', async () => {
  const c = await crearContrato('2026039003', '1000000003', 9103)
  const g = await cargarAdicion(c, '2026 03 9003', '1.000.000.003')
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  const rs = await Promise.all([escribir(c, 1, { numero: '20001' }), escribir(c, 1, { numero: '20002' })])
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409])
  assert.ok(['20001', '20002'].includes(adicionesFila(c)[0].rp2.numero))
})

test('saldos con dos adiciones del mismo número de RP 2 en un pago unido: cada una conserva lo suyo (100 y 100), y con números distintos es lo mismo', async () => {
  const { unirPagosAdiciones, calcularSaldos } = await import('../shared/contratos/index.js')
  const caso = (n1, n2, conOpcion) => {
    const pagos = [
      { id: 1, item: 1, desde: '2041-01-01', hasta: '2041-01-31', valor: 1000, descripcion: 'PERIODO', origen: 'acta', reparto: [] },
      { id: 2, item: 2, desde: '2041-02-01', hasta: '2041-02-15', valor: 100, descripcion: 'Adición 1: del 01/02/2041 al 15/02/2041 (15 días)', origen: 'calculado', reparto: [{ rp: n1, valor: 100, dias: 15, adicion: true }] },
      { id: 3, item: 3, desde: '2041-02-16', hasta: '2041-02-28', valor: 100, descripcion: 'Adición 2: del 16/02/2041 al 28/02/2041 (13 días)', origen: 'calculado', reparto: [{ rp: n1, valor: 0, dias: 0, adicion: false }, { rp: n2, valor: 100, dias: 13, adicion: true }] },
    ]
    const adiciones = [{ numeroAdicion: 1, finAnterior: '2041-01-31', rp2: { numero: n1, valor: 100 } }, { numeroAdicion: 2, finAnterior: '2041-02-15', rp2: { numero: n2, valor: 100 } }]
    const lista = unirPagosAdiciones(pagos, { rpActa: '456', saldos: true, ...(conOpcion ? { adiciones } : {}) })
    assert.equal(lista.length, 2)
    assert.equal(lista[1].unido, true)
    const s = calcularSaldos({ pagos: lista, rp1: { numero: '456', valor: 1000 }, cdp: { numero: '1', valor: 5000 }, adiciones })
    return s.rps.map((r) => r.asignado)
  }
  for (const conOpcion of [false, true]) {
    assert.deepEqual(caso('777', '777', conOpcion), [1000, 100, 100], `repetidos, opción ${conOpcion}`)
    assert.deepEqual(caso('777', '888', conOpcion), [1000, 100, 100], `distintos, opción ${conOpcion}`)
  }
})

test('la referencia del pago es la misma en la ficha y en el marcado, con la novedad aprobada y sin ella; y la revisión del CDP lee con el mismo relleno', async () => {
  const c = await crearContrato('2026039004', '1000000004', 9104)
  const g = await cargarAdicion(c, '2026 03 9004', '1.000.000.004')
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  assert.equal((await escribir(c, 1, { numero: '30001' })).status, 200)
  const conNov = (await ficha(c)).cronograma[8]
  assert.match(conNov.rp, /RP 2 \(30001\)/)
  // marcar con la referencia de la ficha (con la novedad) funciona: el marcado arma el pago con el mismo relleno
  assert.equal((await marcar(c, 9)).status, 200)
  await aprobar('adiciones-rp2-numero-despues', false)
  await reiniciarLimites()
  const sinNov = (await ficha(c)).cronograma[9]
  assert.equal(sinNov.reparto[0].rp, '') // sin la novedad se lee como antes
  assert.equal((await marcar(c, 10)).status, 200) // y el marcado, con la referencia de esa lectura, también
  await aprobar('adiciones-rp2-numero-despues')
  await reiniciarLimites()
  // la revisión del CDP de una adición nueva usa el mismo relleno que la ficha (no falla ni cambia lo guardado)
  const antes = JSON.stringify(filasPago(c))
  const r = await cargarAdicion(c, '2026 03 9004', '1.000.000.004', { n: 2, rp2: '30001' })
  assert.equal(r.data.resultados[0].estado, 'error') // número repetido
  assert.equal(JSON.stringify(filasPago(c)), antes)
})

test('una adición previa sin número de RP no desplaza a las demás: con la 2 y la 3 repetidas salen 50, 80 y 120, con la opción y sin ella', async () => {
  const { unirPagosAdiciones, calcularSaldos } = await import('../shared/contratos/index.js')
  const pagos = [
    { id: 1, item: 1, desde: '2041-01-01', hasta: '2041-01-31', valor: 1000, descripcion: 'PERIODO', origen: 'acta', reparto: [] },
    { id: 2, item: 2, desde: '2041-02-01', hasta: '2041-02-28', valor: 50, descripcion: 'Adición 1: del 01/02/2041 al 28/02/2041 (28 días)', origen: 'calculado', reparto: [{ rp: '', valor: 50, dias: 28, adicion: true }] },
    { id: 3, item: 3, desde: '2041-03-01', hasta: '2041-03-31', valor: 80, descripcion: 'Adición 2: del 01/03/2041 al 31/03/2041 (30 días)', origen: 'calculado', reparto: [{ rp: '777', valor: 80, dias: 30, adicion: true }] },
    { id: 4, item: 4, desde: '2041-04-01', hasta: '2041-04-30', valor: 120, descripcion: 'Adición 3: del 01/04/2041 al 30/04/2041 (30 días)', origen: 'calculado', reparto: [{ rp: '777', valor: 120, dias: 30, adicion: true }] },
  ]
  const adiciones = [{ numeroAdicion: 1, finAnterior: '2041-01-31', rp2: { numero: '', valor: 50 } }, { numeroAdicion: 2, finAnterior: '2041-02-28', rp2: { numero: '777', valor: 80 } }, { numeroAdicion: 3, finAnterior: '2041-03-31', rp2: { numero: '777', valor: 120 } }]
  for (const conOpcion of [false, true]) {
    const lista = unirPagosAdiciones(pagos, { rpActa: '456', saldos: true, ...(conOpcion ? { adiciones } : {}) })
    const s = calcularSaldos({ pagos: lista, rp1: { numero: '456', valor: 1000 }, cdp: { numero: '1', valor: 5000 }, adiciones })
    assert.deepEqual(s.rps.map((r) => r.asignado), [1000, 50, 80, 120], `opción ${conOpcion}`)
  }
})
