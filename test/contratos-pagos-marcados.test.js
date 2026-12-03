import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion, camposAdicionVacios } from '../shared/contratos/index.js'

// NOVEDAD:contratos-pagos-marcados — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contratos 2026029001…): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagos-marcados-'))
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
const cargarAdicion = async (contratoId, numero, cedula) => {
  const adicion = { ...camposAdicionVacios(), ...analizarAdicion(textoAdicion({ numero, cedula })).campos, rp2: { numero: '10027', valor: 2633333 } }
  return call('POST', '/api/contratos/adiciones/guardar', { body: { filas: [{ ...adicion, contratoId }] }, token: T.admin })
}
const ficha = async (id, token = T.admin) => (await call('GET', `/api/contratos/${id}`, { token })).data.contrato
// el reloj simulado: cada marca se hace el día 5 del mes SIGUIENTE al del pago (dentro de la ventana) y con la referencia que muestra la ficha
const mesSiguiente = (f) => { let y = Number(f.slice(0, 4)); let m = Number(f.slice(5, 7)) + 1; if (m === 13) [y, m] = [y + 1, 1]; return `${y}-${String(m).padStart(2, '0')}` }
const marcar = async (id, body, token = T.marcador) => {
  if (body && body.ref === undefined && Number.isInteger(body.item)) {
    const p = (await ficha(id))?.cronograma?.find((x) => x.item === body.item)
    body = { ...body, ref: p?.ref ?? '0'.repeat(24) }
    if (p?.ref) {
      const { fijarHoyVentana } = await import('../server/src/relojVentana.js')
      fijarHoyVentana(`${mesSiguiente(p.hasta)}-05`)
    }
  }
  return call('PUT', `/api/contratos/${id}/pagos`, { body, token })
}
const filasPago = (id) => datos().contrato_pagos.filter((p) => p.contrato_id === id).sort((a, b) => a.id - b.id)
const historial = async () => { await new Promise((ok) => setTimeout(ok, 300)); return (datos().historial ?? []).filter((m) => m.modulo === 'Contratos' && /pago/i.test(m.accion)).map((m) => m.accion) }

test('preparación: dos componentes, tres contratos con acta (uno con adición ya cargada) y los usuarios', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones', 'contratos-adiciones-pago-unico', 'contratos-cronograma-saldos', 'admin-componente-permisos', 'permisos-modulo', 'historial', 'primer-ingreso-cedula']) await aprobar(id)
  await reiniciarLimites()
  T.admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.admin })).data.componente.id
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vsp = await comp('Vigilancia en Salud Pública', 'VSP')
  T.a = await crearContrato('2026029001', '1000000001', 9001) // con adición (RP 2 número 10027)
  T.b = await crearContrato('2026029002', '1000000002', 9002) // solo con acta: la adición llega después
  const g = await cargarAdicion(T.a, '2026 02 9001', '1.000.000.001')
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  const crear = async (usuario, nombre, componenteId) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', componenteId }, token: T.admin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  T.uMarca = await crear('marcador.sa', 'Marcador SA', T.sa)
  T.uOtro = await crear('marcador.vsp', 'Marcador VSP', T.vsp)
  T.uActivar = await crear('activador.sa', 'Activador SA', T.sa)
  assert.equal((await call('PUT', `/api/usuarios/${T.uActivar.id}`, { body: { permisos: ['contratos.activar'] }, token: T.admin })).status, 200)
})

test('SIN la novedad: la ruta responde 403 NOVELTY_PENDING, el permiso no se puede dar y la ficha no trae nada de pagos', async () => {
  const sesion = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  const r = await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 1, pagado: true }, token: sesion })
  assert.equal(r.status, 403, r.text)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  const sinSesion = await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 1, pagado: true } }) // antes de pedir sesión
  assert.equal(sinSesion.data.code, 'NOVELTY_PENDING')
  const dar = await call('PUT', `/api/usuarios/${T.uMarca.id}`, { body: { permisos: ['contratos.pagos'] }, token: T.admin })
  assert.equal(dar.status, 400, dar.text)
  const { permisosOfrecidos } = await import('../shared/visitas.js')
  assert.equal(permisosOfrecidos({}).some((p) => p.id === 'contratos.pagos'), false)
  const f = await ficha(T.a)
  assert.equal('puedePagos' in f, false)
  assert.ok(f.cronograma.every((p) => !('pagado' in p)))
  assert.equal(filasPago(T.a).every((p) => !p.pagado_en), true)
})

test('CON la novedad: el permiso se puede dar; quien lo tiene marca y desmarca dentro de su componente; el general siempre; el resto no', async () => {
  await aprobar('contratos-pagos-marcados')
  await reiniciarLimites()
  assert.equal((await call('PUT', `/api/usuarios/${T.uMarca.id}`, { body: { permisos: ['contratos.pagos'] }, token: T.admin })).status, 200)
  assert.equal((await call('PUT', `/api/usuarios/${T.uOtro.id}`, { body: { permisos: ['contratos.pagos'] }, token: T.admin })).status, 200)
  const entrar = async (u) => (await call('POST', '/api/session', { body: { usuario: u, clave: 'Clave-12345' } })).data.token
  T.marcador = await entrar('marcador.sa')
  T.otro = await entrar('marcador.vsp')
  T.activador = await entrar('activador.sa')
  // la ficha le ofrece el botón a quien tiene el permiso (y solo a él)
  assert.equal((await ficha(T.a, T.marcador)).puedePagos, true)
  assert.equal((await ficha(T.a, T.admin)).puedePagos, true) // el administrador general tiene el permiso implícito
})

test('marcar un pago: guarda quién y cuándo, la ficha lo muestra, los saldos lo consumen y el Historial solo dice «Marcó como pagado el pago N del contrato N»', async () => {
  const antes = filasPago(T.a).map((p) => JSON.stringify(p))
  // el pago 9 es el mes donde cambia el RP: un solo pago hecho de dos filas guardadas
  const r = await marcar(T.a, { item: 9, pagado: true })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.data.estado, r.data.pagado], ['cambiado', true])
  const filas = filasPago(T.a)
  const cambiadas = filas.filter((p) => p.pagado_en)
  assert.deepEqual(cambiadas.map((p) => p.item), [9, 10]) // el parcial del acta y el calculado de la adición
  assert.ok(cambiadas.every((p) => p.pagado_por === T.uMarca.id && !p.fecha_pago_real))
  // nada más cambió: ni valor, ni reparto, ni fechas, ni las demás filas
  const sinMarca = (p) => { const q = { ...p }; delete q.pagado_en; delete q.pagado_por; delete q.fecha_pago_real; return JSON.stringify(q) }
  assert.deepEqual(filas.map(sinMarca), antes.map((x) => sinMarca(JSON.parse(x))))
  const f = await ficha(T.a, T.marcador)
  const p9 = f.cronograma[8]
  assert.deepEqual([p9.item, p9.pagado, p9.pagadoPor, p9.fechaPagoReal], [9, true, 'Marcador SA', ''])
  assert.equal(p9.pagadoParcial, undefined)
  assert.ok(f.cronograma.filter((p) => p.item !== 9).every((p) => p.pagado === false))
  // los saldos consumen lo pagado: la parte del RP 1 ($ 100.000) y la del RP 2 ($ 900.000)
  assert.equal(f.saldos.rps[0].pagado, 100000)
  assert.equal(f.saldos.rps[0].pendientePorPagar, 7900000)
  assert.equal(f.saldos.rps[1].pagado, 900000)
  assert.equal(f.saldos.cdps[0].pagado, 1000000)
  // marcar de nuevo es idempotente: no cambia nada y no repite el movimiento
  const otra = await marcar(T.a, { item: 9, pagado: true })
  assert.equal(otra.data.estado, 'sin-cambio')
  assert.deepEqual(filasPago(T.a).map((p) => p.pagado_en), filas.map((p) => p.pagado_en))
  // un pago sin unir
  assert.equal((await marcar(T.a, { item: 1, pagado: true })).status, 200)
  assert.equal((await marcar(T.a, { item: 2, pagado: true, fechaPago: '2026-01-15' })).status, 200)
  const f2 = await ficha(T.a, T.marcador)
  assert.deepEqual([f2.cronograma[1].pagado, f2.cronograma[1].fechaPagoReal], [true, '2026-01-15'])
  // Historial: sin cédulas, nombres, montos ni fechas
  const mov = await historial()
  assert.deepEqual(mov, ['Marcó como pagado el pago 9 del contrato 2026029001', 'Marcó como pagado el pago 1 del contrato 2026029001', 'Marcó como pagado el pago 2 del contrato 2026029001'])
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo === 'Contratos'))
  for (const prohibido of ['1000000001', '900000', '8000000', 'Prueba Uno', 'PRUEBA UNO', '2026-01-15']) assert.equal(todo.includes(prohibido), false, prohibido)
})

test('quitar la marca: vuelve a «sin pagar», borra quién, cuándo y la fecha, y deja un movimiento; el resto no se toca', async () => {
  const r = await marcar(T.a, { item: 2, pagado: false })
  assert.deepEqual([r.status, r.data.estado, r.data.pagado], [200, 'cambiado', false])
  const f = await ficha(T.a, T.marcador)
  assert.deepEqual([f.cronograma[1].pagado, f.cronograma[1].fechaPagoReal], [false, undefined])
  const fila = filasPago(T.a).find((p) => p.item === 2)
  assert.deepEqual([fila.pagado_en, fila.pagado_por, fila.fecha_pago_real], [null, null, null])
  assert.equal((await marcar(T.a, { item: 2, pagado: false })).data.estado, 'sin-cambio')
  assert.equal(f.cronograma[0].pagado, true) // el pago 1 sigue marcado
  assert.deepEqual((await historial()).slice(-1), ['Quitó la marca de pagado del pago 2 del contrato 2026029001'])
})

test('permisos y entradas: sin el permiso 403, otro componente 404, sesión obligatoria, y el servidor valida el pago, el valor y la fecha', async () => {
  assert.equal((await marcar(T.a, { item: 3, pagado: true }, T.activador)).status, 403) // sin el permiso (aunque vea el contrato)
  assert.equal((await marcar(T.a, { item: 3, pagado: true }, T.otro)).status, 404) // el contrato es de otro componente
  assert.equal((await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 3, pagado: true } })).status, 401)
  assert.equal((await marcar(99999, { item: 3, pagado: true })).status, 404)
  for (const mal of [{}, { item: 0, pagado: true }, { item: 'x', pagado: true }, { item: 1.5, pagado: true }, { item: 99999, pagado: true }, { item: 3 }, { item: 3, pagado: 'si' }, { item: 3, pagado: 1 }]) {
    const r = await marcar(T.a, mal)
    assert.ok([400, 404].includes(r.status), `${JSON.stringify(mal)} → ${r.status}`)
  }
  assert.equal((await marcar(T.a, { item: 40, pagado: true })).status, 404) // un pago que no existe
  assert.equal((await marcar(T.a, { item: 3, pagado: true, fechaPago: '2026-02-31' })).status, 400) // fecha imposible
  assert.equal((await marcar(T.a, { item: 3, pagado: true, fechaPago: '15/01/2026' })).status, 400)
  assert.equal((await marcar(T.a, { item: 3, pagado: true, fechaPago: '2999-01-01' })).status, 400) // una fecha que todavía no llega
  assert.equal(filasPago(T.a).find((p) => p.item === 3).pagado_en, undefined) // nada de eso guardó nada
  assert.equal((await marcar(T.a, { item: 3, pagado: true, fechaPago: '' })).status, 200) // la fecha es opcional
  assert.equal((await marcar(T.a, { item: 3, pagado: false })).status, 200)
  // un administrador general (sin el permiso explícito) también puede
  assert.equal((await marcar(T.a, { item: 3, pagado: true }, T.admin)).status, 200)
  assert.equal((await marcar(T.a, { item: 3, pagado: false }, T.admin)).status, 200)
})

test('quien ve el cronograma pero no marca solo ve si está pagado; quien no ve montos no recibe ni una cifra; el permiso da ver los montos de su componente', async () => {
  const r = await call('GET', `/api/contratos/${T.a}`, { token: T.activador })
  const c = r.data.contrato
  assert.equal('puedePagos' in c, false)
  assert.equal('saldos' in c, false)
  assert.equal(c.cronograma[8].pagado, true)
  assert.equal('pagadoPor' in c.cronograma[8], false) // quién lo marcó solo lo ve quien puede marcar
  assert.ok(c.cronograma.every((p) => p.valor === null))
  for (const prohibido of ['900000', '8000000', '2633333']) assert.equal(new RegExp(String.raw`(?<!\d)${prohibido}(?!\d)`).test(r.text), false, prohibido)
  // el de otro componente no ve ese contrato
  assert.equal((await call('GET', `/api/contratos/${T.a}`, { token: T.otro })).status, 404)
  // el que marca ve los montos de su componente
  const m = await ficha(T.a, T.marcador)
  assert.ok(m.saldos && typeof m.cronograma[0].valor === 'number')
})

test('lo ya pagado NO se toca al cargar una adición: solo se agregan pagos; si el pago del mes del cambio de RP ya estaba pagado y se une, sale «Revisar» y se puede completar', async () => {
  // contrato B: solo acta; se marca el parcial de octubre (3 días) y después llega la adición
  assert.equal((await marcar(T.b, { item: 9, pagado: true, fechaPago: '2026-01-10' })).status, 200)
  assert.equal((await marcar(T.b, { item: 1, pagado: true })).status, 200)
  const antes = filasPago(T.b).map((p) => JSON.stringify(p))
  const pagados = filasPago(T.b).filter((p) => p.pagado_en).map((p) => p.id)
  // la vista previa avisa antes de guardar
  const pv = await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: textoAdicion({ numero: '2026 02 9002', cedula: '1.000.000.002' }) }, token: T.admin })
  assert.ok(pv.data.advertencias.some((a) => a.nivel === 'revisar' && a.campo === 'cronograma' && /ya está marcado como pagado/.test(a.mensaje)), JSON.stringify(pv.data.advertencias))
  const g = await cargarAdicion(T.b, '2026 02 9002', '1.000.000.002')
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  assert.equal(g.data.resultados[0].revisarPago, true)
  assert.match(g.data.resultados[0].aviso, /el pago 9 ya estaba pagado y ahora incluye días de la adición\. Lo ya pagado no se cambió/)
  // las filas que ya existían quedaron EXACTAS (valor, reparto, marca de pagado, quién, cuándo y la fecha real)
  const despues = filasPago(T.b)
  assert.deepEqual(despues.slice(0, antes.length).map((p) => JSON.stringify(p)), antes)
  assert.equal(despues.length, antes.length + 3)
  assert.deepEqual(despues.filter((p) => p.pagado_en).map((p) => p.id), pagados) // las nuevas filas nacen sin pagar
  // el pago unido queda a medias, en «Revisar»; los saldos cuentan cada parte por lo suyo
  const f = await ficha(T.b, T.marcador)
  const p9 = f.cronograma[8]
  assert.deepEqual([p9.item, p9.pagado, p9.pagadoParcial], [9, false, true])
  assert.equal(f.saldos.rps[0].pagado, 900000 + 100000) // pago 1 y la parte del RP 1 del pago 9
  assert.equal(f.saldos.rps[1].pagado, 0)
  // completarlo: marca solo lo que faltaba y conserva la fecha real del parcial
  const original = despues.find((p) => p.item === 9)
  assert.equal((await marcar(T.b, { item: 9, pagado: true })).data.estado, 'cambiado')
  const f2 = await ficha(T.b, T.marcador)
  assert.deepEqual([f2.cronograma[8].pagado, f2.cronograma[8].pagadoParcial], [true, undefined])
  assert.equal(f2.saldos.rps[1].pagado, 900000)
  const finales = filasPago(T.b)
  const parcial = finales.find((p) => p.id === original.id)
  assert.deepEqual([parcial.pagado_en, parcial.fecha_pago_real], [original.pagado_en, '2026-01-10']) // no se volvió a marcar
  assert.equal(finales.filter((p) => p.pagado_en).length, pagados.length + 1)
})

test('al quitar la aprobación todo vuelve a ser como hoy (las marcas guardadas se conservan y se ignoran); al volver a aprobar reaparecen', async () => {
  const guardadas = filasPago(T.a).filter((p) => p.pagado_en).map((p) => p.id)
  assert.ok(guardadas.length >= 2)
  await aprobar('contratos-pagos-marcados', false)
  await reiniciarLimites()
  const r = await marcar(T.a, { item: 4, pagado: true })
  assert.equal(r.status, 403, r.text)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  const f = await ficha(T.a, T.admin)
  assert.ok(f.cronograma.every((p) => !('pagado' in p)))
  assert.equal(f.saldos.rps[0].pagado, 0) // lo pagado no se cuenta sin la novedad
  assert.equal('puedePagos' in f, false)
  assert.deepEqual(filasPago(T.a).filter((p) => p.pagado_en).map((p) => p.id), guardadas) // nada se borró
  // el permiso deja de existir mientras no esté aprobada
  const { tiene } = await import('../shared/visitas.js')
  assert.equal(tiene({ rol: 'usuario', permisos: ['contratos.pagos'] }, 'contratos.pagos'), false)
  await aprobar('contratos-pagos-marcados')
  await reiniciarLimites()
  const otra = await ficha(T.a, T.marcador)
  assert.equal(otra.cronograma[8].pagado, true)
  assert.equal(otra.saldos.rps[0].pagado, 900000 + 100000) // el pago 1 y la parte del RP 1 del pago 9
})

test('inspección ESTÁTICA del código (no corre Postgres): el esquema es ADITIVO e idempotente (pagado_en, pagado_por, fecha_pago_real), sin la novedad no se escribe nada y el camino de archivo y el de Postgres comparten la misma regla. FALTA probar contra Neon: FOR UPDATE, la transacción y el re-armado del pago bajo bloqueo', () => {
  const src = fs.readFileSync('server/src/datos.js', 'utf8')
  const ddl = src.match(/ALTER TABLE app_contrato_pagos ADD COLUMN IF NOT EXISTS pagado_en[^']*'/)?.[0] ?? ''
  assert.match(ddl, /pagado_en timestamptz, ADD COLUMN IF NOT EXISTS pagado_por int, ADD COLUMN IF NOT EXISTS fecha_pago_real text/)
  assert.equal(/NOT NULL|DEFAULT|DROP|UPDATE/i.test(ddl), false) // columnas que aceptan vacío: ninguna fila existente cambia
  // el arranque no hace ningún UPDATE/DELETE/DROP sobre pagos
  assert.equal(/(UPDATE|DELETE FROM|DROP (TABLE|COLUMN)|TRUNCATE)[^;`']*app_contrato_pagos/i.test(src.split('export async function marcarPagosDeContrato')[0]), false)
  // la marca solo escribe las tres columnas (en Postgres con el contrato bloqueado; en archivo, síncrona)
  const marca = src.split('export async function marcarPagosDeContrato')[1].split('export async function supervisoresDeContrato')[0]
  assert.match(marca, /FOR UPDATE/)
  assert.match(marca, /BEGIN[\s\S]*COMMIT/)
  assert.match(marca, /SET pagado_en = now\(\), pagado_por = \$2, fecha_pago_real = \$3 WHERE id = ANY/)
  assert.match(marca, /SET pagado_en = NULL, pagado_por = NULL, fecha_pago_real = NULL WHERE id = ANY/)
  assert.equal(/valor\s*=[^=]|reparto\s*=[^=]|item\s*=[^=]/.test(marca.replace(/\bitem: /g, '')), false)
})

test('la novedad está registrada: nueva, no interna, con su permiso individual y su guía solo para quien tiene el permiso, justo antes de «primera-apertura»', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const { PERMISOS, PERMISOS_CONTRATOS, permisoActivo } = await import('../shared/visitas.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-pagos-marcados')
  assert.ok(n && !n.interna && !n.retro)
  assert.ok(n.corto.split(' ').length <= 8)
  assert.deepEqual(n.requiere, ['contratos-cronograma-saldos'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.pagos'])
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 26].id, 'primera-apertura')
  assert.equal(novedadAprobada({}, 'contratos-pagos-marcados'), false)
  // el permiso: individual, de función (no de módulo), ofrecido solo con la novedad
  assert.ok(PERMISOS_CONTRATOS.includes('contratos.pagos'))
  const p = PERMISOS.find((x) => x.id === 'contratos.pagos')
  assert.equal(p.novedad, 'contratos-pagos-marcados')
  assert.equal(permisoActivo({}, p), false)
  assert.equal(permisoActivo({ devNovedades: Object.fromEntries(NOVEDADES.map((x) => [x.id, '2026-01-01'])) }, p), true)
  const pasos = GUIA.find((m) => m.modulo === 'contratos').pasos.filter((x) => x.novedad === 'contratos-pagos-marcados')
  assert.equal(pasos.length, 1)
  assert.deepEqual(pasos[0].perm, ['usuarios.admin', 'contratos.pagos'])
  assert.equal(pasos[0].objetivo, 'ficha-pagar')
  assert.match(pasos[0].ejemplo.etiqueta, /ilustrativo/i)
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-pagos-marcados\.test\.js/)
  // la pantalla: botones de 44 px, sin ventanas del navegador, condicionada y señalada
  const f = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.match(f, /NOVEDAD:contratos-pagos-marcados/)
  assert.match(f, /data-guia="ficha-pagar"/)
  assert.match(f, /min-h-\[44px\] min-w-\[44px\] rounded-xl px-4 font-semibold disabled:opacity-60/) // botón de al menos 44 px
  assert.match(f, /type="date"[\s\S]{0,160}min-h-\[44px\]/) // y el campo de la fecha también
  assert.equal(/\b(alert|confirm|prompt)\(/.test(f), false)
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /NOVEDAD:contratos-pagos-marcados/)
  assert.match(fs.readFileSync('server/src/gestion.js', 'utf8'), /pagosMarcadosActivo[\s\S]*'contratos-pagos-marcados'/)
})

// ---------- reglas del 17-nov-2026: ventana de marcado (R4), referencia del pago (C1), compuerta sin distinguir mayúsculas (R8) ----------
test('R4 ventana de marcado con reloj simulado: del día 1 al 10 del mes siguiente; fuera, 403 FUERA_DE_VENTANA con su mensaje; el administrador general marca y desmarca fuera; la ficha trae el botón habilitado o no', async () => {
  const { fijarHoyVentana } = await import('../server/src/relojVentana.js')
  const p3 = (await ficha(T.a)).cronograma.find((p) => p.item === 3) // abril: su ventana es del 01/05 al 10/05 de 2041
  const crudo = (token, pagado = true) => call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 3, pagado, ref: p3.ref }, token })
  fijarHoyVentana('2041-05-11')
  const tarde = await crudo(T.marcador)
  assert.equal(tarde.status, 403)
  assert.equal(tarde.data.code, 'FUERA_DE_VENTANA')
  assert.match(tarde.data.error, /del día 1 al 10 del mes siguiente/)
  assert.match(tarde.data.error, /cerró el 10\/05\/2041/)
  const fm = (await ficha(T.a, T.marcador)).cronograma.find((p) => p.item === 3)
  assert.deepEqual([fm.ventana.abierta, fm.ventana.puede], [false, false]) // el botón sale deshabilitado con el texto de la ventana
  assert.match(fm.ventana.mensaje, /cerró el 10\/05\/2041/)
  const fa = (await ficha(T.a, T.admin)).cronograma.find((p) => p.item === 3)
  assert.deepEqual([fa.ventana.abierta, fa.ventana.puede], [false, true]) // el general puede igual
  fijarHoyVentana('2041-04-30') // todavía no abre
  assert.equal((await crudo(T.marcador)).data.code, 'FUERA_DE_VENTANA')
  fijarHoyVentana('2041-05-01')
  assert.equal((await crudo(T.marcador)).status, 200) // primer día de la ventana
  assert.equal(filasPago(T.a).find((p) => p.item === 3).pagado_en !== undefined, true)
  assert.equal((await ficha(T.a, T.marcador)).cronograma.find((p) => p.item === 3).ventana.fechaSugerida, '2041-05-01') // la fecha de pago real propuesta no es futura
  fijarHoyVentana('2041-05-20')
  assert.equal((await crudo(T.marcador, false)).data.code, 'FUERA_DE_VENTANA') // desmarcar sigue la misma ventana
  assert.equal((await crudo(T.admin, false)).status, 200) // el general puede desmarcar fuera de ella
  assert.equal((await crudo(T.admin, true)).status, 200) // y marcar
  assert.equal((await ficha(T.a, T.marcador)).cronograma.find((p) => p.item === 3).ventana.fechaSugerida, '2041-05-10')
  assert.equal((await crudo(T.admin, false)).status, 200)
  fijarHoyVentana('2041-05-10')
  assert.equal((await crudo(T.marcador)).status, 200) // último día
  assert.equal((await crudo(T.marcador, false)).status, 200)
  fijarHoyVentana(null)
})

test('C1 el pago se vuelve a armar con el contrato bloqueado y se compara con la referencia que la persona vio: otra referencia = 409 y no se marca nada; sin referencia = 400', async () => {
  const { fijarHoyVentana } = await import('../server/src/relojVentana.js')
  fijarHoyVentana('2041-05-05')
  const antes = filasPago(T.a).filter((p) => p.pagado_en).length
  const mala = await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 3, pagado: true, ref: 'a'.repeat(24) }, token: T.marcador })
  assert.equal(mala.status, 409)
  assert.equal(mala.data.code, 'PAGO_CAMBIO')
  assert.equal((await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 3, pagado: true }, token: T.marcador })).data.code, 'SIN_REFERENCIA')
  assert.equal((await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 3, pagado: true, ref: 'xyz' }, token: T.marcador })).status, 400)
  assert.equal(filasPago(T.a).filter((p) => p.pagado_en).length, antes)
  // la referencia cambia si cambia la composición del pago (el del mes del cambio de RP tiene dos filas) y no depende de si está pagado
  const r9 = (await ficha(T.a)).cronograma.find((p) => p.item === 9).ref
  fijarHoyVentana('2041-11-05')
  assert.equal((await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 9, pagado: true, ref: r9 }, token: T.marcador })).status, 200)
  assert.equal((await ficha(T.a)).cronograma.find((p) => p.item === 9).ref, r9)
  assert.equal((await call('PUT', `/api/contratos/${T.a}/pagos`, { body: { item: 9, pagado: false, ref: r9 }, token: T.marcador })).status, 200)
  // ni el código ni el pago de otro contrato sirven: la huella incluye las filas guardadas
  assert.notEqual((await ficha(T.b)).cronograma.find((p) => p.item === 3).ref, (await ficha(T.a)).cronograma.find((p) => p.item === 3).ref)
  fijarHoyVentana(null)
})

test('R8 la compuerta de /:id/pagos no distingue mayúsculas ni barra final (patrón de texto de Express, como las otras de la ronda): sin la novedad, /PAGOS y /pagos/ dan 403 NOVELTY_PENDING antes de pedir sesión', async () => {
  await aprobar('contratos-pagos-marcados', false)
  await reiniciarLimites()
  for (const ruta of ['pagos', 'PAGOS', 'Pagos', 'pagos/', 'PAGOS/']) {
    const r = await call('PUT', `/api/contratos/${T.a}/${ruta}`, { body: { item: 1, pagado: true } })
    assert.equal(r.status, 403, ruta)
    assert.equal(r.data.code, 'NOVELTY_PENDING', ruta)
  }
  await aprobar('contratos-pagos-marcados')
  await reiniciarLimites()
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /router\.use\('\/:id\/pagos', requireNovedad\('contratos-pagos-marcados'\)\)/)
})
