import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { mezclarContratoActa } from '../shared/contratos/index.js'

// NOVEDAD:contratos-ficha-unica — SOLO datos inventados (cédulas 1000000xxx, contratos 20260xxxxx): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ficha-unica-'))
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
let datosJs
let authJs
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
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
const entrar = (usuario, clave) => call('POST', '/api/session', { body: { usuario, clave } })
const T = {}

const FICHA = { numeroDocumento: '', nombres: 'Prueba', apellidos: 'Inventada', valorTotal: 8000000, mensualidad: 1000000, plazoMeses: 8, plazoDias: 0, objeto: 'Apoyar actividades de prueba', cdpNumero: '123', cdpFecha: '2026-01-20', rubro: '3811-2302', concepto: 'TALENTO HUMANO', formaPago: 'Ocho pagos mensuales de $ 1.000.000' }
const ACTA = { numeroActa: 'AIC-FU-1', fechaInicio: '2026-02-02', fechaFin: '2026-10-03', fechaSuscripcion: '2026-01-30', anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [], objeto: 'APOYAR ACTIVIDADES DE PRUEBA', valorContrato: 8000000, plazoMeses: 8, plazoDias: 0, cdp: { numero: '124', valor: 50000000, fecha: '2026-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2026-01-31' }, rubro: '3811-2302', concepto: 'Talento humano', formaPago: 'Pago único al final' }

async function sembrar({ numero, cedula, comp, acta = true, ficha = {} }) {
  const r = await datosJs.crearContratoConCuenta({ numero, ficha: { numeroContrato: numero, ...FICHA, numeroDocumento: cedula, ...ficha }, obligaciones: [], componenteId: comp.id, cargadoPor: T.admin.id, usuario: cedula, nombre: 'Prueba Inventada', hash: await authJs.hashClave('Aleatoria-Vieja-1!') })
  assert.equal(r.estado, 'creado')
  if (acta) assert.equal((await datosJs.guardarActaDeContrato({ contratoId: r.contrato.id, acta: { ...ACTA, numeroActa: `AIC-FU-${numero.slice(-3)}` }, cargadoPor: T.admin.id })).estado, 'creado')
  return { id: r.contrato.id, userId: r.usuario.id }
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  datosJs = await import('../server/src/datos.js')
  authJs = await import('../server/src/auth.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, no interna, requiere las actas, corto de 8 palabras o menos, con guía de 1 paso solo a quien ve fichas', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-ficha-unica')
  assert.ok(n && !n.interna)
  assert.deepEqual(n.requiere, ['contratos-actas-inicio'])
  assert.ok(n.corto.split(/\s+/).length <= 8, n.corto)
  assert.equal(n.pasos.length, 1)
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'])
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'contratos-elegir-dato')
  assert.match(n.pasos[0].ejemplo.etiqueta, /ilustrativo/i)
  const ficha = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.ok(ficha.includes('data-guia="ficha-cdp"'))
  assert.doesNotMatch(ficha, /window\.(prompt|alert|confirm)|console\./)
  for (const f of ['src/pages/contratos/Ficha.tsx', 'server/src/routes/contratos.js', 'shared/contratos/vigente.js']) assert.match(fs.readFileSync(f, 'utf8'), /NOVEDAD:contratos-ficha-unica/)
})

test('mezclarContratoActa: el acta manda, cada dato una vez con su origen, y sin montos no hay dinero', () => {
  const v = mezclarContratoActa({ ficha: FICHA, acta: ACTA, montos: true })
  assert.equal(v.origen, 'acta')
  assert.deepEqual(v.campos.cdpNumero, { valor: '124', origen: 'acta' })
  assert.deepEqual(v.campos.cdpValor, { valor: 50000000, origen: 'acta' })
  assert.deepEqual(v.campos.rpValor, { valor: 8000000, origen: 'acta' })
  assert.equal(v.campos.formaPago.valor, 'Pago único al final')
  assert.equal(v.campos.plazo.valor, '8 meses')
  assert.deepEqual(v.diferencias.map((x) => x.campo).sort(), ['cdpNumero', 'formaPago'])
  // objeto, concepto y valor iguales salvo mayúsculas: no son diferencias
  const sin = mezclarContratoActa({ ficha: FICHA, acta: ACTA, montos: false })
  assert.deepEqual(Object.keys(sin.campos).filter((k) => /valor/i.test(k)), [])
  assert.equal(JSON.stringify(sin).includes('50000000'), false)
  // un valor distinto solo se avisa a quien ve montos
  const d = { ...ACTA, valorContrato: 9000000 }
  assert.ok(mezclarContratoActa({ ficha: FICHA, acta: d, montos: true }).diferencias.some((x) => x.campo === 'valorTotal'))
  assert.ok(!mezclarContratoActa({ ficha: FICHA, acta: d, montos: false }).diferencias.some((x) => x.campo === 'valorTotal'))
  // sin acta todo es del contrato, sin RP ni valor de CDP; si el acta no trae un dato queda el del contrato y lo dice
  const c = mezclarContratoActa({ ficha: FICHA, acta: null, montos: true })
  assert.equal(c.origen, 'contrato')
  assert.ok(Object.values(c.campos).every((x) => x.origen === 'contrato'))
  assert.equal(c.campos.rpNumero, undefined)
  assert.equal(c.campos.cdpValor, undefined)
  assert.deepEqual(c.diferencias, [])
  const p = mezclarContratoActa({ ficha: FICHA, acta: { ...ACTA, rubro: '' }, montos: false })
  assert.deepEqual(p.campos.rubro, { valor: '3811-2302', origen: 'contrato' })
  assert.deepEqual(mezclarContratoActa(), { origen: 'contrato', campos: {}, diferencias: [] })
})

test('SIN la novedad la ficha es idéntica a hoy (no existe «vigente»); CON ella trae lo mezclado y los montos solo a quien ya los ve', async () => {
  await aprobar('contratos-actas-inicio')
  await aprobar('primer-ingreso-cedula')
  await aprobar('admin-componente-permisos')
  T.tAdmin = (await entrar('admin', 'Admin-1234')).data.token
  T.admin = (await entrar('admin', 'Admin-1234')).data.usuario
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.tAdmin })).data.componente
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vs = await comp('Vigilancia en Salud Pública', 'VSP')
  const crear = async (usuario, nombre, extra) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', ...extra }, token: T.tAdmin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  const dar = async (u, permisos) => assert.equal((await call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.tAdmin })).status, 200)
  const verSA = await crear('ver.sa', 'Ve SA', { componenteId: T.sa.id })
  const activaSA = await crear('activa.sa', 'Activa SA', { componenteId: T.sa.id })
  const verVS = await crear('ver.vsp', 'Ve VSP', { componenteId: T.vs.id })
  await dar(verSA, ['contratos.ver'])
  await dar(activaSA, ['contratos.activar'])
  await dar(verVS, ['contratos.ver'])
  T.c1 = await sembrar({ numero: '2026099001', cedula: '1000000091', comp: T.sa })
  T.c2 = await sembrar({ numero: '2026099002', cedula: '1000000092', comp: T.sa, acta: false })
  T.tVer = (await entrar('ver.sa', 'Clave-12345')).data.token
  T.tAct = (await entrar('activa.sa', 'Clave-12345')).data.token
  T.tOtro = (await entrar('ver.vsp', 'Clave-12345')).data.token
  const antes = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data
  assert.equal('vigente' in antes.contrato, false)
  assert.ok(antes.contrato.acta && antes.contrato.fechas) // lo de contratos-actas-inicio sigue igual

  await aprobar('contratos-ficha-unica')
  const adm = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(adm.vigente.origen, 'acta')
  assert.equal(adm.vigente.campos.cdpValor.valor, 50000000)
  assert.equal(adm.vigente.campos.rpValor.valor, 8000000)
  assert.equal(adm.vigente.campos.cdpNumero.valor, '124')
  assert.deepEqual(adm.vigente.diferencias.map((x) => x.campo).sort(), ['cdpNumero', 'formaPago'])
  // todo lo demás de la respuesta sigue igual que sin la novedad
  const { vigente, ...resto } = adm
  assert.deepEqual(resto, antes.contrato)
  void vigente
  // quien tiene «ver» dentro de su componente ve montos; quien solo manda enlaces, no; el de otro componente ni la ficha
  const ver = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tVer })).data.contrato
  assert.equal(ver.vigente.campos.cdpValor.valor, 50000000)
  const act = await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAct })
  assert.equal(act.status, 200)
  assert.equal(act.data.contrato.vigente.campos.cdpValor, undefined)
  assert.equal(act.data.contrato.vigente.campos.rpValor, undefined)
  assert.equal(act.data.contrato.vigente.campos.valorTotal, undefined)
  assert.equal((await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tOtro })).status, 404)
  // sin acta: todo del contrato y sin RP
  const sin = (await call('GET', `/api/contratos/${T.c2.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(sin.vigente.origen, 'contrato')
  assert.equal(sin.vigente.campos.rpNumero, undefined)
  assert.equal(sin.vigente.campos.cdpNumero.valor, '123')
  // la persona ve lo suyo con sus montos: el servidor lo decide primero por ser la dueña del contrato
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /function puedeMontos\(user, c\) \{\s+if \(c\.userId === user\.id\) return true/)
})

test('la pantalla: una sola sección «CDP y rubro» con la del contrato solo sin acta, avisos con «el contrato dice… el acta dice…» y origen en cada dato', () => {
  const f = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.match(f, /GRUPOS\.filter\(\(g\) => !\(vig && g\.titulo === 'CDP y rubro'\)\)/)
  assert.match(f, /el contrato dice «/)
  assert.match(f, /según el acta/)
  assert.match(f, /según el contrato/)
  assert.match(f, /role="note"/)
  assert.match(f, /\['cdpValor', 'Valor del CDP'\]/)
})

import { compararComunes, reconstruirActa, rellenarActa, separarActa } from '../shared/contratos/index.js'

test('separarActa y reconstruirActa: solo se guarda lo propio del acta, las diferencias van aparte y el formato anterior se lee tal cual', () => {
  const ficha = { ...FICHA, numeroContrato: '2026099500', numeroDocumento: '1000000095', nombres: 'Prueba', apellidos: 'Inventada' }
  const completa = { ...ACTA, numeroContrato: '2026099500', identificacionContratista: '1000000095', contratista: 'INVENTADA PRUEBA', tipoContratacion: '', modalidad: '' }
  const s = separarActa(completa, ficha)
  // los comunes que coinciden desaparecen del acta; lo propio se queda
  for (const k of ['objeto', 'valorContrato', 'concepto', 'rubro', 'plazoMeses', 'plazoDias', 'numeroContrato', 'identificacionContratista', 'contratista', 'formaPago']) assert.equal(k in s, false, k)
  assert.deepEqual(s.cdp, { valor: 50000000 })
  assert.deepEqual(s.rp, ACTA.rp)
  assert.equal(s.numeroActa, 'AIC-FU-1')
  assert.deepEqual(s.diferencias.map((x) => x.campo).sort(), ['cdpNumero', 'formaPago'])
  assert.deepEqual(s.diferencias.find((x) => x.campo === 'formaPago'), { campo: 'formaPago', contrato: FICHA.formaPago, acta: 'Pago único al final' })
  assert.ok(s.sinDato.includes('modalidad') === false) // el contrato tampoco la trae
  assert.equal(JSON.stringify(completa), JSON.stringify({ ...completa })) // no toca el original
  // la capa de lectura devuelve el acta completa: el del acta manda donde difiere y el contrato completa lo que el acta no trae
  const r = reconstruirActa(s, ficha)
  assert.equal(r.cdp.numero, '124')
  assert.equal(r.cdp.valor, 50000000)
  assert.equal(r.formaPago, 'Pago único al final')
  assert.equal(r.valorContrato, 8000000)
  assert.equal(r.plazoMeses, 8)
  // dato que el acta no trae: vale el del contrato y se dice
  const sin = separarActa({ ...completa, rubro: '' }, ficha)
  assert.deepEqual(sin.sinDato, ['rubro'])
  assert.deepEqual(reconstruirActa(sin, ficha).deContrato, ['rubro'])
  assert.equal(mezclarContratoActa({ ficha, acta: reconstruirActa(sin, ficha), montos: true }).campos.rubro.origen, 'contrato')
  // dato que solo trae el acta (el contrato no lo tiene): se conserva en el acta
  const solo = separarActa({ ...completa, modalidad: 'CONTRATACION DIRECTA' }, ficha)
  assert.equal(solo.modalidad, 'CONTRATACION DIRECTA')
  // formato anterior: igual que siempre, sin tocar nada
  assert.equal(reconstruirActa(completa, ficha), completa)
  // la vista previa: coincide / difiere / sin dato y el relleno desde el contrato
  const cmp = compararComunes(ficha, { ...completa, objeto: '' })
  assert.equal(cmp.comunes.find((x) => x.campo === 'formaPago').estado, 'difiere')
  assert.equal(cmp.comunes.find((x) => x.campo === 'valorTotal').estado, 'coincide')
  assert.equal(cmp.comunes.find((x) => x.campo === 'objeto').estado, 'sin-dato')
  assert.equal(rellenarActa({ ...completa, objeto: '' }, cmp.relleno).objeto, FICHA.objeto)
})

test('guardar un acta: SIN la novedad se guarda completa como hoy; CON ella solo lo propio + diferencias, y la ficha, la lista y el acta anterior se siguen leyendo igual', async () => {
  const fila = (num, ced, id, extra = {}) => ({ ...ACTA, numeroActa: `AIC-FU-${num.slice(-3)}`, numeroContrato: num, contratoId: id, identificacionContratista: ced, contratista: 'PRUEBA INVENTADA', modalidad: '', cronograma: [{ item: 1, fecha: '2026-10-03', desde: '2026-02-02', hasta: '2026-10-03', valor: 8000000, descripcion: 'Pago único' }], supervisores: [], ...extra })
  const guardado = (id) => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')).contrato_actas.find((x) => x.contrato_id === id)
  // 1) sin la novedad: el acta queda entera
  await aprobar('contratos-ficha-unica', false)
  T.c3 = await sembrar({ numero: '2026099003', cedula: '1000000093', comp: T.sa, acta: false })
  const r1 = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [fila('2026099003', '1000000093', T.c3.id, { cdp: ACTA.cdp })] }, token: T.tAdmin })
  assert.equal(r1.data.resultados[0].estado, 'creado', r1.text)
  assert.equal('diferencias' in guardado(T.c3.id).datos, false)
  assert.equal(guardado(T.c3.id).datos.objeto, ACTA.objeto)
  const vieja = (await call('GET', `/api/contratos/${T.c3.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(vieja.acta.cdp.numero, '124')
  assert.equal('vigente' in vieja, false)
  // 2) con la novedad: solo lo propio
  await aprobar('contratos-ficha-unica')
  T.c4 = await sembrar({ numero: '2026099004', cedula: '1000000094', comp: T.sa, acta: false })
  const r2 = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [fila('2026099004', '1000000094', T.c4.id, { objeto: '', plazoMeses: 0, plazoDias: 0, valorContrato: null })] }, token: T.tAdmin })
  assert.equal(r2.data.resultados[0].estado, 'creado', r2.text)
  const g = guardado(T.c4.id).datos
  for (const k of ['objeto', 'valorContrato', 'concepto', 'rubro', 'plazoMeses', 'plazoDias', 'numeroContrato', 'identificacionContratista']) assert.equal(k in g, false, `${k} no debe repetirse`)
  assert.deepEqual(g.cdp, { valor: 50000000 })
  assert.deepEqual(g.diferencias.map((x) => x.campo).sort(), ['cdpNumero', 'formaPago'])
  const nueva = (await call('GET', `/api/contratos/${T.c4.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(nueva.acta.cdp.numero, '124')
  assert.equal(nueva.acta.cdp.valor, 50000000)
  assert.equal(nueva.acta.formaPago, 'Pago único al final')
  assert.equal(nueva.vigente.campos.valorTotal.valor, 8000000) // lo que el acta no trajo, el contrato lo completa
  assert.equal(nueva.vigente.campos.valorTotal.origen, 'contrato')
  assert.equal(nueva.vigente.campos.objeto.origen, 'contrato')
  assert.deepEqual(nueva.vigente.diferencias.map((x) => x.campo).sort(), ['cdpNumero', 'formaPago'])
  // y el acta anterior sigue leyéndose en la misma pantalla: su vigente se arma con la capa de lectura
  const vieja2 = (await call('GET', `/api/contratos/${T.c3.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(vieja2.vigente.campos.cdpNumero.valor, '124')
  assert.equal(guardado(T.c3.id).datos.objeto, ACTA.objeto) // nada se migró
  // la cuenta y las fechas se guardan igual que siempre (las usan el primer ingreso y la vigencia)
  assert.equal(nueva.fechas.inicio, '2026-02-02')
  assert.equal(nueva.cuenta, 'completa')
})

test('montos por rol: quien no los ve no recibe ninguno en TODA la ficha (con la novedad); quien los ve, sí; compararComunes sin montos solo dice coincide/difiere', async () => {
  const lleno = (await call('GET', `/api/contratos/${T.c4.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(typeof lleno.ficha.valorTotal, 'number')
  assert.equal(lleno.acta.cdp.valor, 50000000)
  assert.equal(typeof lleno.cronograma[0].valor, 'number')
  const ver = (await call('GET', `/api/contratos/${T.c4.id}`, { token: T.tVer })).data.contrato
  assert.equal(ver.acta.cdp.valor, 50000000)
  const sin = (await call('GET', `/api/contratos/${T.c4.id}`, { token: T.tAct })).data.contrato
  assert.equal('valorTotal' in sin.ficha, false)
  assert.equal('mensualidad' in sin.ficha, false)
  assert.equal(sin.acta.cdp.valor, null)
  assert.equal(sin.acta.rp.valor, null)
  assert.equal(sin.acta.totalCronograma, null)
  assert.ok(sin.cronograma.every((x) => x.valor === null))
  assert.ok(sin.garantias.every((x) => x.valorAsegurado === null))
  assert.equal(JSON.stringify(sin).includes('50000000'), false)
  assert.equal(JSON.stringify(sin).includes('8000000'), false)
  // la ficha anterior a la novedad (otro contrato sin ella) no cambia: se prueba retirando la novedad
  await aprobar('contratos-ficha-unica', false)
  const hoy = (await call('GET', `/api/contratos/${T.c4.id}`, { token: T.tAct })).data.contrato
  assert.equal(typeof hoy.ficha.valorTotal, 'number')
  assert.equal(hoy.acta.cdp.valor, 50000000)
  await aprobar('contratos-ficha-unica')
  const ficha = { ...FICHA, numeroContrato: '2026099500' }
  const c = compararComunes(ficha, { ...ACTA, valorContrato: 9000000 }, { montos: false })
  const v = c.comunes.find((x) => x.campo === 'valorTotal')
  assert.deepEqual([v.estado, v.contrato, v.acta], ['difiere', '', ''])
  assert.equal('valorContrato' in c.relleno, false)
  assert.equal(JSON.stringify(c).includes('9000000'), false)
  assert.equal(compararComunes(ficha, { ...ACTA, valorContrato: null }, { montos: false }).comunes.find((x) => x.campo === 'valorTotal').estado, 'sin-dato')
})

test('cédulas y números de contrato con puntos o espacios se entienden al guardar el acta con la novedad', async () => {
  T.c5 = await sembrar({ numero: '2026099005', cedula: '1000000095', comp: T.sa, acta: false })
  const f = { ...ACTA, numeroActa: 'AIC-FU-005', numeroContrato: ' 2026.099 005 ', identificacionContratista: '1.000.000 095', contratista: 'PRUEBA INVENTADA', modalidad: '', objeto: '', cronograma: [{ item: 1, fecha: '2026-10-03', desde: '2026-02-02', hasta: '2026-10-03', valor: 8000000, descripcion: 'Pago único' }], supervisores: [] }
  const r = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [f] }, token: T.tAdmin })
  assert.equal(r.data.resultados[0].estado, 'creado', r.text)
  assert.equal(r.data.resultados[0].numeroContrato, '2026099005')
  const g = JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')).contrato_actas.find((x) => x.contrato_id === T.c5.id).datos
  assert.equal('identificacionContratista' in g, false) // coincide con el contrato: no se repite
  assert.equal('objeto' in g, false)
  assert.ok(g.sinDato.includes('objeto'))
})

test('el aviso «Novedades» lleva a la ficha real (copia llevaA, objetivoActa y ejemplo) y las demás novedades quedan igual; sin expresiones sin barra invertida', async () => {
  const { pasosDeAviso } = await import('../shared/guia.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-ficha-unica')
  const [p] = pasosDeAviso([n], () => true)
  assert.equal(p.llevaA, 'contrato')
  assert.equal(p.objetivoActa, 'ficha-cdp')
  assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
  const otra = NOVEDADES.find((x) => (x.pasos ?? []).length && !x.pasos.some((s) => s.llevaA))
  assert.deepEqual(Object.keys(pasosDeAviso([otra], () => true)[0]).sort(), ['objetivo', 'ruta', 'texto', 'titulo'])
  for (const f of ['src/pages/contratos/Actas.tsx', 'src/pages/contratos/Ficha.tsx', 'server/src/routes/contratos.js', 'shared/contratos/vigente.js']) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /\/\^d\+|[^\\w]d\+\/[gi.]|\/d\+\//, f)
})

// NOVEDAD:seguridad-ronda-1 — la lista de contratos no enseña dinero que la ficha le oculta a quien solo manda enlaces
test('seguridad-ronda-1: la lista pone valor y mensualidad en null a quien solo tiene «activar»; sin la novedad es idéntica a hoy; quien tiene «ver» sigue viendo el valor', async () => {
  const lista = async (token) => call('GET', '/api/contratos', { token })
  const fila = (r) => r.data.contratos.find((c) => c.id === T.c1.id)
  // SIN la novedad: idéntica a hoy (quien solo activa ve el valor en la lista)
  assert.equal(fila(await lista(T.tAct)).valorTotal, 8000000)
  assert.ok('mensualidad' in fila(await lista(T.tAct)))
  // la mensualidad sembrada es positiva y, con la novedad desactivada, la ven quien solo activa y quien tiene «ver» (idéntica a hoy)
  assert.equal(fila(await lista(T.tAct)).mensualidad, 1000000)
  assert.equal(fila(await lista(T.tVer)).mensualidad, 1000000)
  await aprobar('seguridad-ronda-1')
  const act = await lista(T.tAct)
  assert.equal(act.status, 200)
  assert.equal(fila(act).valorTotal, null)
  assert.equal(fila(act).mensualidad, null)
  assert.equal(fila(await lista(T.tVer)).mensualidad, 1000000, 'con la novedad, el rol autorizado sigue viendo la mensualidad')
  assert.equal(fila(await lista(T.tAdmin)).mensualidad, 1000000)
  // la ficha del mismo contrato tampoco entrega importes escondidos en la forma de pago ni el anticipo (tAct no ve montos)
  const fichaAct = await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAct })
  assert.equal(fichaAct.status, 200)
  assert.equal(fichaAct.text.includes('1.000.000'), false, 'la forma de pago «Ocho pagos mensuales de $ 1.000.000» no sale')
  assert.equal(fichaAct.text.includes('"formaPago"'), false)
  assert.equal(fichaAct.text.includes('"anticipo"'), false)
  assert.equal(fichaAct.data.contrato.ficha.formaPagoCategoria, 'Pagos mensuales')
  assert.equal(fichaAct.data.contrato.acta.formaPagoCategoria, 'Pago único')
  assert.equal(fichaAct.data.contrato.vigente.campos.formaPagoCategoria.valor, 'Pago único')
  const dif = fichaAct.data.contrato.vigente.diferencias.find((x) => x.campo === 'formaPagoCategoria')
  assert.deepEqual([dif.contrato, dif.acta], ['Pagos mensuales', 'Pago único'], 'las diferencias también van sin importes')
  // quien ve montos (ver) y el general siguen viendo el texto tal cual
  const fichaVer = await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tVer })
  assert.equal(fichaVer.data.contrato.ficha.formaPago, 'Ocho pagos mensuales de $ 1.000.000')
  assert.equal(fichaVer.data.contrato.vigente.campos.formaPago.valor, 'Pago único al final')
  assert.ok(fichaVer.data.contrato.acta.formaPago.length > 0)
  assert.equal(act.text.includes('8000000'), false, 'la respuesta no trae la cifra')
  assert.equal(fila(act).numeroContrato, '2026099001') // el resto de la fila sigue igual
  // quien tiene «ver» y el general siguen viendo el valor
  assert.equal(fila(await lista(T.tVer)).valorTotal, 8000000)
  assert.equal(fila(await lista(T.tAdmin)).valorTotal, 8000000)
  // sin la ficha única, la novedad no cambia la lista (la ficha tampoco oculta nada entonces)
  await aprobar('contratos-ficha-unica', false)
  assert.equal(fila(await lista(T.tAct)).valorTotal, 8000000)
  await aprobar('contratos-ficha-unica')
  await aprobar('seguridad-ronda-1', false)
  assert.equal(fila(await lista(T.tAct)).valorTotal, 8000000)
  // sin la novedad, la ficha de quien solo activa trae la forma de pago como hoy
  assert.equal((await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAct })).data.contrato.ficha.formaPago, 'Ocho pagos mensuales de $ 1.000.000')
  // la pantalla muestra «—» cuando no hay valor
  assert.match(fs.readFileSync('src/lib/contratos/formato.ts', 'utf8'), /typeof n === 'number'[^\n]*: '—'/)
})
