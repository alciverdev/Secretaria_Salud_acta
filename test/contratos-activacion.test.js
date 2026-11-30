import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// NOVEDAD:primer-ingreso-cedula — SOLO datos inventados (cédulas 1000000011…, contratos 2026039001…, correos @example.com): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'primer-ingreso-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: path.join(dir, 'correos.json'),
  APP_URL: 'https://app.prueba.example',
  DATABASE_URL: '',
})
const CORREO = process.env.CORREO_SIMULADO

let server
let base
let reiniciarLimites
let datosJs
let authJs
let activacionJs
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
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
const guardarDatos = (d) => fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2))
const correos = () => { try { return JSON.parse(fs.readFileSync(CORREO, 'utf8')) } catch { return [] } }
const tokenDe = (c) => c.texto.match(/#\/primer-ingreso\?token=([A-Za-z0-9_-]{43})/)?.[1]
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))
const dia = (n) => {
  const d = new Date(`${activacionJs.hoyColombia()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const CLAVE_NUEVA = 'Nueva-Clave-9!'
const T = {}

// un contrato con su cuenta (usuario = cédula) y, si se pide, su acta con fechas; la contraseña vieja es conocida para probar que ya no sirve
async function sembrar({ numero, cedula, comp, correo = 'persona@example.com', acta = true, inicio = dia(-10), fin = dia(60), nombre = 'Prueba Uno' }) {
  const r = await datosJs.crearContratoConCuenta({
    numero,
    ficha: { numeroContrato: numero, numeroDocumento: cedula, nombres: nombre, apellidos: 'Inventada', ...(correo ? { correo } : {}), valorTotal: 8000000, plazoMeses: 8, plazoDias: 0 },
    obligaciones: [],
    componenteId: comp.id,
    cargadoPor: T.admin.id,
    usuario: cedula,
    nombre: `${nombre} Inventada`,
    hash: await authJs.hashClave('Aleatoria-Vieja-1!'),
  })
  assert.equal(r.estado, 'creado')
  if (acta) {
    const g = await datosJs.guardarActaDeContrato({ contratoId: r.contrato.id, acta: { numeroActa: `AIC-9${numero.slice(-3)}`, fechaInicio: inicio, fechaFin: fin, fechaSuscripcion: inicio, anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [] }, cargadoPor: T.admin.id })
    assert.equal(g.estado, 'creado')
    assert.equal(g.cuentaCompleta, true)
  }
  return { contratoId: r.contrato.id, userId: r.usuario.id, cedula, numero }
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  ;({ reiniciarLimites } = await import('../server/src/security.js'))
  datosJs = await import('../server/src/datos.js')
  authJs = await import('../server/src/auth.js')
  activacionJs = await import('../server/src/activacion.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, con su guía de 3 pasos, solo para quien manda enlaces, sin datos reales y con sus data-guia', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'primer-ingreso-cedula')
  assert.ok(n)
  assert.ok(!n.interna)
  assert.deepEqual(n.requiere, ['contratos-actas-inicio'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.activar'])
  assert.equal(n.pasos.length, 3)
  assert.ok(n.corto.split(/\s+/).length <= 8, n.corto)
  assert.equal(NOVEDADES.indexOf(n) - 1, NOVEDADES.findIndex((x) => x.id === 'contratos-actas-inicio'))
  assert.equal(NOVEDADES.indexOf(n) + 28, NOVEDADES.findIndex((x) => x.id === 'primera-apertura')) // «eliminar-logico», «contratos-ficha-unica», «contratos-elegir-dato», «contratos-adiciones», «contratos-adiciones-fechas», «seguridad-ronda-1», «contratos-adiciones-pago-unico» y «contratos-adiciones-rp2-valor» van entre las dos
  assert.deepEqual(n.pasos.map((p) => p.ruta), ['/contratos', '/contratos', '/contratos'])
  assert.equal(new Set(n.pasos.map((p) => p.objetivo)).size, 3)
  // los tres objetivos existen en las pantallas reales; los dos que viven en la ficha de un contrato real traen su ejemplo rotulado
  const fuente = ['src/pages/Contratos.tsx', 'src/pages/contratos/Ficha.tsx'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  for (const p of n.pasos) assert.ok(fuente.includes(`data-guia="${p.objetivo}"`), `falta data-guia ${p.objetivo}`)
  assert.equal(n.pasos[0].ejemplo, undefined)
  for (const p of n.pasos.slice(1)) assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
  assert.doesNotMatch(JSON.stringify(n.pasos), /\d{7,}/)
  const { PERMISOS, permisosOfrecidos } = await import('../shared/visitas.js')
  assert.equal(PERMISOS.find((p) => p.id === 'contratos.activar')?.novedad, 'primer-ingreso-cedula')
  assert.equal(PERMISOS.find((p) => p.id === 'contratos.activar').label, 'Enviar el enlace de primer ingreso')
  assert.equal(permisosOfrecidos({}).some((p) => p.id === 'contratos.activar'), false)
  // la de actas sola no deja ver el permiso de activar
  assert.equal(permisosOfrecidos({ devNovedades: { 'usuarios-acceso': '1', 'admin-componente': '1', 'contratos-carga': '1', 'contratos-actas-inicio': '1' } }).some((p) => p.id === 'contratos.activar'), false)
})

test('SIN la novedad: rutas 403 NOVELTY_PENDING, permiso oculto, página inexistente, ficha y lista idénticas y el login igual', async () => {
  await aprobar('contratos-actas-inicio')
  await aprobar('admin-componente-permisos')
  await aprobar('permisos-modulo')
  await aprobar('historial')
  await reiniciarLimites()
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
  T.adminA = await crear('admin.sa', 'Administrador SA', { rol: 'admin-componente', adminComponentes: [T.sa.id] })
  T.adminB = await crear('admin.vsp', 'Administrador VSP', { rol: 'admin-componente', adminComponentes: [T.vs.id] })
  T.p1 = await crear('persona.sa', 'Persona SA', { componenteId: T.sa.id })
  T.p2 = await crear('persona.vsp', 'Persona VSP', { componenteId: T.vs.id })
  const dar = (u, permisos) => call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.tAdmin })
  assert.equal((await dar(T.adminA, ['contratos.cargar', 'contratos.ver', 'permisos.componente', 'usuarios.componente'])).status, 200)
  assert.equal((await dar(T.adminB, ['contratos.cargar', 'contratos.ver', 'permisos.componente', 'usuarios.componente'])).status, 200)
  // contratos sembrados: c1 (SA, completa), c2 (SA, pendiente sin acta), c3 (VSP, completa, sin correo)
  T.c1 = await sembrar({ numero: '2026039001', cedula: '1000000011', comp: T.sa, correo: 'prueba.uno@example.com' })
  T.c2 = await sembrar({ numero: '2026039002', cedula: '1000000012', comp: T.sa, acta: false })
  T.c3 = await sembrar({ numero: '2026039003', cedula: '1000000013', comp: T.vs, correo: '' })
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token

  const antes = JSON.stringify(datos())
  const nCorreos = correos().length
  await reiniciarLimites()
  for (const [m, p, body] of [['POST', '/api/contratos/activacion/lote', { ids: [1] }], ['POST', `/api/contratos/${T.c1.contratoId}/activacion`, {}], ['POST', '/api/primer-ingreso/validar', { token: 'x'.repeat(43) }], ['POST', '/api/primer-ingreso/completar', { token: 'x'.repeat(43) }]]) {
    for (const token of [T.tAdmin, T.tA, undefined]) {
      const r = await call(m, p, { body, token })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NOVELTY_PENDING')
    }
  }
  assert.equal(JSON.stringify(datos()), antes)
  assert.equal(correos().length, nCorreos)
  // el permiso no aparece ni se puede dar
  assert.equal(JSON.stringify((await call('GET', '/api/permisos', { token: T.tAdmin })).data).includes('contratos.activar'), false)
  assert.deepEqual((await entrar('admin', 'Admin-1234')).data.usuario.permisos.filter((x) => x.startsWith('contratos.')), ['contratos.cargar', 'contratos.ver', 'contratos.actas'])
  assert.equal((await call('PUT', `/api/usuarios/${T.p1.id}`, { body: { permisos: ['contratos.activar'] }, token: T.tAdmin })).status, 400)
  assert.equal((await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.activar'] }, token: T.tAdmin })).status, 400)
  // ficha y lista: las de hoy (sin la marca ni el bloque de activación)
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.tAdmin })
  assert.equal(f.status, 200)
  assert.equal('activacion' in f.data.contrato, false)
  assert.equal(f.data.contrato.cuenta, 'completa')
  const l = await call('GET', '/api/contratos', { token: T.tAdmin })
  assert.equal('puedeActivar' in l.data, false)
  // la cuenta «completa» sigue sin poder entrar y el login responde como hoy
  for (const clave of ['1000000011', 'Aleatoria-Vieja-1!']) {
    const r = await entrar('1000000011', clave)
    assert.ok(r.status === 401 || r.status === 403)
    assert.equal(r.data.token, undefined)
    assert.notEqual(r.data.code, 'CONTRATO_TERMINADO')
  }
  assert.equal(datos().users.find((u) => u.usuario === '1000000011').acceso, 'completa')
})

test('CON la novedad: el permiso aparece, el general lo tiene, al administrador de componente NO le llega por defecto y se reparte con las reglas de siempre', async () => {
  await aprobar('primer-ingreso-cedula')
  await reiniciarLimites()
  const pm = await call('GET', '/api/permisos', { token: T.tAdmin })
  const p = pm.data.permisos.find((x) => x.id === 'contratos.activar')
  assert.ok(p)
  assert.equal(p.label, 'Enviar el enlace de primer ingreso')
  assert.deepEqual((await entrar('admin', 'Admin-1234')).data.usuario.permisos.filter((x) => x.startsWith('contratos.')), ['contratos.cargar', 'contratos.ver', 'contratos.actas', 'contratos.activar'])
  // administrador de componente sin asignación: no lo tiene (aunque tenga «cargar» y «ver»)
  assert.equal((await entrar('admin.sa', 'Clave-12345')).data.usuario.permisos.includes('contratos.activar'), false)
  const sin = await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: {}, token: T.tA })
  assert.equal(sin.status, 403)
  assert.equal(sin.data.code, 'NO_PERM')
  assert.equal((await call('POST', '/api/contratos/activacion/lote', { body: { ids: [T.c1.contratoId] }, token: T.tA })).status, 403)
  // el general se lo da a A; A lo reparte en su componente y no fuera de él; B (que no lo tiene) no lo reparte
  assert.equal((await call('PUT', `/api/usuarios/${T.adminA.id}`, { body: { permisos: ['contratos.cargar', 'contratos.ver', 'contratos.activar', 'permisos.componente', 'usuarios.componente'] }, token: T.tAdmin })).status, 200)
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  const dar = (u, permisos, token) => call('PUT', `/api/permisos/${u.id}`, { body: { permisos }, token })
  const ok = await dar(T.p1, ['contratos.activar'], T.tA)
  assert.equal(ok.status, 200, ok.text)
  assert.ok(ok.data.usuario.permisos.includes('contratos.activar'))
  assert.ok([403, 404].includes((await dar(T.p2, ['contratos.activar'], T.tA)).status))
  const nodel = await dar(T.p2, ['contratos.activar'], T.tB)
  assert.equal(nodel.status, 403)
  assert.equal(nodel.data.code, 'PERMISO_NO_DELEGABLE')
  assert.equal((await dar(T.p1, ['contratos.activar.todo'], T.tAdmin)).status, 400)
  // la persona con el permiso individual ve y manda solo lo de su componente
  T.tp1 = (await entrar('persona.sa', 'Clave-12345')).data.token
  assert.equal((await call('POST', `/api/contratos/${T.c3.contratoId}/activacion`, { body: {}, token: T.tp1 })).status, 404) // contrato de otro componente
  const lista = await call('GET', '/api/contratos', { token: T.tp1 })
  assert.equal(lista.data.puedeActivar, true)
  assert.deepEqual(lista.data.contratos.map((c) => c.numeroContrato).sort(), ['2026039001', '2026039002'])
})

test('enviar el enlace: valida todo, solo sale con contrato Y acta, guarda solo el hash, deja la cuenta «invitada» y el Historial sin datos sensibles', async () => {
  await reiniciarLimites()
  // sin acta (cuenta pendiente): no sale nada
  const pend = await call('POST', `/api/contratos/${T.c2.contratoId}/activacion`, { body: { correo: 'otra@example.com' }, token: T.tA })
  assert.equal(pend.status, 409)
  assert.match(pend.data.error, /acta de inicio/)
  assert.equal(correos().length, 0)
  assert.equal(datos().users.find((u) => u.usuario === '1000000012').acceso, 'pendiente')
  // entradas hostiles y correos mal escritos
  for (const correo of [5, ['a@example.com'], { x: 1 }]) assert.equal((await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: { correo }, token: T.tA })).status, 400)
  for (const correo of ['sin-arroba', 'a@b', `${'x'.repeat(300)}@example.com`, 'con espacio@example.com', '']) {
    const r = await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: { correo }, token: T.tA })
    assert.equal(r.status, 400, correo.slice(0, 20))
  }
  for (const id of ['abc', '0', '-1', '1.5', '99999']) assert.equal((await call('POST', `/api/contratos/${id}/activacion`, { body: {}, token: T.tA })).status, 404, id)
  assert.equal(correos().length, 0)
  // sin sesión
  assert.equal((await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: {} })).status, 401)
  // el bueno: el correo que viene del contrato se confirma y se puede corregir
  const r = await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: { correo: 'Prueba.Uno@Example.com ' }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.data.enviado, true)
  assert.equal(r.data.cuenta, 'invitada')
  assert.equal(r.data.enlace, undefined) // solo el general puede copiarlo, y solo sin correo
  assert.equal(r.text.includes('primer-ingreso?token'), false)
  const c = correos()
  assert.equal(c.length, 1)
  assert.equal(c[0].para, 'prueba.uno@example.com')
  assert.equal(c[0].asunto, 'Activa tu cuenta — Secretaría de Salud')
  assert.equal(c[0].asunto.includes('1000000011'), false)
  assert.equal(c[0].texto.includes('1000000011'), false)
  const token = tokenDe(c[0])
  assert.ok(token && Buffer.from(token, 'base64url').length >= 32)
  assert.match(c[0].texto, /^Hola, Prueba Uno Inventada\./)
  assert.ok(c[0].texto.includes('https://app.prueba.example/#/primer-ingreso?token='))
  assert.match(c[0].texto, /una sola vez y vence en 7 días/)
  // queda solo el HASH, con vencimiento a 7 días; la cuenta pasa a «invitada» y la ficha guarda el correo confirmado
  const d = datos()
  assert.equal(d.users.find((u) => u.usuario === '1000000011').acceso, 'invitada')
  assert.equal(d.users.find((u) => u.usuario === '1000000011').activo, false)
  assert.equal(d.activaciones.length, 1)
  const a = d.activaciones[0]
  assert.equal(a.token_hash, crypto.createHash('sha256').update(token).digest('hex'))
  assert.equal(a.estado, 'vigente')
  const dias = (Date.parse(a.vence) - Date.parse(a.creado)) / 86400000
  assert.ok(dias > 6.99 && dias < 7.01, String(dias))
  assert.equal(JSON.stringify(d).includes(token), false)
  assert.equal(d.contratos.find((x) => x.id === T.c1.contratoId).ficha.correo, 'prueba.uno@example.com')
  T.token1 = token
  // la ficha lo dice (a quien puede mandar) y ya se puede reenviar; sin permiso no ve el bloque
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.tA })
  assert.equal(f.data.contrato.cuenta, 'invitada')
  assert.deepEqual(Object.keys(f.data.contrato.activacion).sort(), ['correo', 'enviado', 'estado', 'puede', 'vence'])
  assert.equal(f.data.contrato.activacion.estado, 'vigente')
  assert.equal(f.data.contrato.activacion.puede, true)
  assert.equal(f.text.includes(token), false)
  assert.equal(f.text.includes(a.token_hash), false)
  assert.equal((await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.tB })).status, 404) // otro componente: ni la ve
  // la cuenta sigue sin poder entrar con la contraseña aleatoria de antes ni con la cédula
  await reiniciarLimites()
  for (const clave of ['1000000011', 'Aleatoria-Vieja-1!', token]) assert.notEqual((await entrar('1000000011', clave)).status, 200)
  // Historial: solo «Envió el enlace de primer ingreso del contrato N»
  await esperar(300)
  const mov = (datos().historial ?? []).filter((m) => m.modulo === 'Contratos' && /enlace/.test(m.accion))
  assert.equal(mov.length, 1)
  assert.equal(mov[0].accion, 'Envió el enlace de primer ingreso del contrato 2026039001')
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión')) // (los intentos de entrada fallidos nombran al usuario existente: así ya era)
  for (const prohibido of ['1000000011', 'prueba.uno@example.com', token, a.token_hash, 'primer-ingreso?token', '8000000']) assert.equal(todo.includes(prohibido), false, prohibido)
  const h = await call('GET', '/api/historial?modulo=Contratos', { token: T.tAdmin })
  assert.ok(h.data.movimientos.some((m) => /Envió el enlace de primer ingreso/.test(m.accion)))
})

test('reenviar invalida el anterior y todo enlace que no sirve (inventado, anterior, vencido) responde exactamente igual', async () => {
  await reiniciarLimites()
  const viejo = T.token1
  const r = await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: {}, token: T.tA }) // el correo ya está en la ficha
  assert.equal(r.status, 200, r.text)
  const c = correos()
  assert.equal(c.length, 2)
  T.token2 = tokenDe(c[1])
  assert.notEqual(T.token2, viejo)
  const d = datos()
  assert.deepEqual(d.activaciones.map((x) => x.estado), ['reemplazado', 'vigente'])
  assert.equal(d.users.find((u) => u.usuario === '1000000011').acceso, 'invitada')
  await reiniciarLimites()
  const inventado = await call('POST', '/api/primer-ingreso/validar', { body: { token: crypto.randomBytes(32).toString('base64url') } })
  const anterior = await call('POST', '/api/primer-ingreso/validar', { body: { token: viejo } })
  assert.equal(inventado.status, 400)
  assert.equal(inventado.data.code, 'ENLACE_INVALIDO')
  assert.equal(anterior.status, 400)
  assert.equal(anterior.text, inventado.text) // idénticas
  // formas que no son de un enlace nuestro: la misma respuesta (y nunca un 500)
  for (const token of [undefined, null, 5, {}, [], '', 'corto', 'x'.repeat(5000), '../../etc/passwd'.padEnd(43, 'a')]) {
    const x = await call('POST', '/api/primer-ingreso/validar', { body: { token } })
    assert.equal(x.status, 400, JSON.stringify(token)?.slice(0, 30))
    assert.equal(x.text, inventado.text)
  }
  assert.equal((await call('POST', '/api/primer-ingreso/completar', { body: { token: viejo, clave: CLAVE_NUEVA, clave2: CLAVE_NUEVA, correo: 'prueba.uno@example.com', acepto: true } })).text, inventado.text)
  // vencido: igual
  const d2 = datos()
  d2.activaciones[1].vence = new Date(Date.now() - 1000).toISOString()
  guardarDatos(d2)
  await reiniciarLimites()
  const vencido = await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token2 } })
  assert.equal(vencido.status, 400)
  assert.equal(vencido.text, inventado.text)
  // se manda otro (el vencido queda reemplazado) y ese sí sirve
  assert.equal((await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: {}, token: T.tA })).status, 200)
  T.token3 = tokenDe(correos()[2])
  await reiniciarLimites()
  const bueno = await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token3 } })
  assert.equal(bueno.status, 200, bueno.text)
  assert.deepEqual(Object.keys(bueno.data).sort(), ['correo', 'nombre', 'ok'])
  assert.equal(bueno.data.correo, 'prueba.uno@example.com')
  assert.equal(bueno.data.nombre, 'Prueba Uno Inventada')
  // validar no gasta nada
  assert.equal((await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token3 } })).status, 200)
})

test('completar: reglas de contraseña y correo sin gastar el enlace; las fechas del acta mandan (antes del inicio y después del fin no entra, sin borrar nada)', async () => {
  await reiniciarLimites()
  const completar = (body) => call('POST', '/api/primer-ingreso/completar', { body: { token: T.token3, clave: CLAVE_NUEVA, clave2: CLAVE_NUEVA, correo: 'prueba.uno@example.com', acepto: true, ...body } })
  const casos = [
    [{ clave2: 'Otra-Clave-9!' }, /no son iguales/],
    [{ clave: 'Ab1!xyz', clave2: 'Ab1!xyz' }, /mínimo 8/],
    [{ clave: 'sinmayuscula9!', clave2: 'sinmayuscula9!' }, /mayúscula/],
    [{ clave: 'SinNumero!!', clave2: 'SinNumero!!' }, /número/],
    [{ clave: '', clave2: '' }, /no son iguales|mínimo/],
    [{ clave: 5, clave2: 5 }, /no son iguales|mínimo/],
    [{ correo: 'no-es-correo' }, /correo válido/],
    [{ correo: 5 }, /correo válido/],
    [{ correo: `${'y'.repeat(260)}@example.com` }, /correo válido/],
    [{ acepto: false }, /autorizar/],
    [{ acepto: 'true' }, /autorizar/],
  ]
  for (const [cambio, patron] of casos) {
    const r = await completar(cambio)
    assert.equal(r.status, 400, JSON.stringify(cambio).slice(0, 40))
    if (patron) assert.match(r.data.error, patron)
    assert.equal(r.data.token, undefined)
  }
  await reiniciarLimites()
  assert.equal(datos().activaciones.at(-1).estado, 'vigente') // nada de eso gastó el enlace
  assert.equal(datos().users.find((u) => u.usuario === '1000000011').acceso, 'invitada')
  // el contrato todavía no empieza: no entra, se explica y NO se gasta el enlace
  const d = datos()
  const ct = d.contratos.find((x) => x.id === T.c1.contratoId)
  Object.assign(ct, { fecha_inicio: dia(5), fecha_fin: dia(90) })
  guardarDatos(d)
  const v = await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token3 } })
  assert.equal(v.status, 200)
  assert.match(v.data.bloqueo, /empieza el \d\d\/\d\d\/\d{4}/)
  const antes = await completar({})
  assert.equal(antes.status, 403)
  assert.equal(antes.data.code, 'CONTRATO_NO_EMPIEZA')
  assert.match(antes.data.error, /Podrás activar tu cuenta desde ese día/)
  assert.equal(datos().activaciones.at(-1).estado, 'vigente')
  assert.equal(datos().users.find((u) => u.usuario === '1000000011').acceso, 'invitada')
  assert.equal(datos().users.find((u) => u.usuario === '1000000011').activo, false)
  // el contrato ya terminó: tampoco, y nada se borra
  const d2 = datos()
  Object.assign(d2.contratos.find((x) => x.id === T.c1.contratoId), { fecha_inicio: dia(-90), fecha_fin: dia(-1) })
  guardarDatos(d2)
  const despues = await completar({})
  assert.equal(despues.status, 403)
  assert.equal(despues.data.code, 'CONTRATO_TERMINADO')
  assert.match(despues.data.error, /terminó el/)
  assert.match((await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token3 } })).data.bloqueo, /terminó el/)
  const d3 = datos()
  assert.ok(d3.users.some((u) => u.usuario === '1000000011'))
  assert.ok(d3.contratos.some((x) => x.id === T.c1.contratoId))
  assert.equal(d3.activaciones.at(-1).estado, 'vigente')
  // las fechas del último día cuentan: fin = hoy todavía entra; con fechas vigentes (inicio ≤ hoy ≤ fin) entra
  Object.assign(d3.contratos.find((x) => x.id === T.c1.contratoId), { fecha_inicio: dia(0), fecha_fin: dia(0) })
  guardarDatos(d3)
  await reiniciarLimites()
  const ok = await completar({ correo: 'prueba.uno@example.com' })
  assert.equal(ok.status, 200, ok.text)
  assert.ok(ok.data.token)
  assert.equal(ok.data.usuario.usuario, '1000000011')
  assert.equal(ok.data.usuario.acceso, 'activa')
  assert.equal(ok.data.usuario.activo, true)
  assert.equal(ok.data.usuario.email, 'prueba.uno@example.com')
  assert.equal(ok.data.usuario.hash, undefined)
  T.tok1 = ok.data.token
  const u = datos().users.find((x) => x.usuario === '1000000011')
  assert.equal(u.acceso, 'activa')
  assert.equal(u.activo, true)
  assert.equal(u.identidad ?? null, null) // sin «identidad-verificacion» no se toca
  assert.equal(JSON.stringify(u).includes(CLAVE_NUEVA), false)
  assert.equal(datos().activaciones.at(-1).estado, 'usado')
  // la sesión devuelta sirve; la contraseña nueva entra; la cédula y la aleatoria anterior ya no sirven
  assert.equal((await call('GET', '/api/session', { token: ok.data.token })).data.usuario.usuario, '1000000011')
  await reiniciarLimites()
  assert.equal((await entrar('1000000011', CLAVE_NUEVA)).status, 200)
  for (const clave of ['1000000011', '1.000.000.011', 'Aleatoria-Vieja-1!']) assert.equal((await entrar('1000000011', clave)).status, 401, clave)
  // un solo uso: el mismo enlace otra vez responde como uno inválido
  const dos = await completar({})
  assert.equal(dos.status, 400)
  assert.equal(dos.data.code, 'ENLACE_INVALIDO')
  assert.equal((await call('POST', '/api/primer-ingreso/validar', { body: { token: T.token3 } })).status, 400)
  // Historial: «Activó su cuenta» sin cédula, correo, enlace ni contraseña
  await esperar(300)
  const mov = (datos().historial ?? []).filter((m) => m.accion === 'Activó su cuenta')
  assert.equal(mov.length, 1)
  assert.equal(mov[0].modulo, 'Contratos')
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión'))
  for (const prohibido of ['1000000011', 'prueba.uno@example.com', T.token1, T.token2, T.token3, CLAVE_NUEVA, 'primer-ingreso?token']) assert.equal(todo.includes(prohibido), false, prohibido)
  // la persona ve su propia ficha, pero no el bloque de mandar enlaces
  const mia = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: ok.data.token })
  assert.equal(mia.status, 200)
  assert.equal('activacion' in mia.data.contrato, false)
  assert.equal(mia.data.contrato.cuenta, 'activa')
  // y la cuenta activa ya no recibe más enlaces
  const otra = await call('POST', `/api/contratos/${T.c1.contratoId}/activacion`, { body: {}, token: T.tA })
  assert.equal(otra.status, 409)
  assert.match(otra.data.error, /ya está activa/)
})

test('el enlace sin respuesta distinta por tiempo: todas las respuestas tardan lo mismo como mínimo', async () => {
  await reiniciarLimites()
  for (const token of [crypto.randomBytes(32).toString('base64url'), 'corto', undefined]) {
    const t0 = Date.now()
    await call('POST', '/api/primer-ingreso/validar', { body: { token } })
    assert.ok(Date.now() - t0 >= 380, `tardó ${Date.now() - t0} ms`)
  }
})

test('carrera: dos envíos a la vez con el mismo enlace activan UNA sola vez', async () => {
  await reiniciarLimites()
  T.c4 = await sembrar({ numero: '2026039004', cedula: '1000000014', comp: T.sa, correo: 'carrera@example.com', nombre: 'Prueba Cuatro' })
  assert.equal((await call('POST', `/api/contratos/${T.c4.contratoId}/activacion`, { body: {}, token: T.tA })).status, 200)
  const token = tokenDe(correos().at(-1))
  await reiniciarLimites()
  const pedir = (clave) => call('POST', '/api/primer-ingreso/completar', { body: { token, clave, clave2: clave, correo: 'carrera@example.com', acepto: true } })
  const rs = await Promise.all([pedir('Clave-Uno-9!x'), pedir('Clave-Dos-9!y'), pedir('Clave-Tres-9!z'), pedir('Clave-Uno-9!x')])
  const buenos = rs.filter((r) => r.status === 200)
  assert.equal(buenos.length, 1, rs.map((r) => r.status).join())
  for (const r of rs.filter((x) => x.status !== 200)) assert.equal(r.data.code, 'ENLACE_INVALIDO')
  assert.equal(datos().activaciones.filter((a) => a.user_id === T.c4.userId && a.estado === 'usado').length, 1)
  assert.equal(datos().users.find((u) => u.usuario === '1000000014').acceso, 'activa')
  // solo sirve la contraseña de quien ganó
  await reiniciarLimites()
  const claves = ['Clave-Uno-9!x', 'Clave-Dos-9!y', 'Clave-Tres-9!z']
  const entradas = []
  for (const k of claves) entradas.push((await entrar('1000000014', k)).status)
  assert.equal(entradas.filter((s) => s === 200).length, 1)
})

test('límite de intentos: por enlace (exista o no) y por IP, con el mismo mensaje para todos', async () => {
  await reiniciarLimites()
  const token = crypto.randomBytes(32).toString('base64url')
  const estados = []
  for (let i = 0; i < 22; i++) estados.push((await call('POST', '/api/primer-ingreso/validar', { body: { token } })).status)
  assert.deepEqual(estados.slice(0, 20), Array(20).fill(400))
  assert.deepEqual(estados.slice(20), [429, 429])
  // por IP: más de 40 peticiones en 15 minutos
  await reiniciarLimites()
  const rs = await Promise.all(Array.from({ length: 45 }, (_, i) => call('POST', '/api/primer-ingreso/validar', { body: { token: `t${i}` } })))
  assert.ok(rs.some((r) => r.status === 429))
  await reiniciarLimites()
})

test('al vencer la fecha de fin la cuenta se desactiva (no se borra): el login lo dice claro y la sesión deja de servir', async () => {
  await reiniciarLimites()
  const sesion = (await entrar('1000000011', CLAVE_NUEVA)).data.token
  assert.equal((await call('GET', '/api/session', { token: sesion })).status, 200)
  const d = datos()
  Object.assign(d.contratos.find((x) => x.id === T.c1.contratoId), { fecha_fin: dia(-1) })
  guardarDatos(d)
  // la sesión que ya existía deja de servir
  const r = await call('GET', '/api/session', { token: sesion })
  assert.equal(r.status, 401)
  assert.equal(r.data.code, 'NO_SESSION')
  const u = datos().users.find((x) => x.usuario === '1000000011')
  assert.equal(u.activo, false)
  assert.equal(u.acceso, 'activa')
  assert.ok(datos().contratos.some((x) => x.id === T.c1.contratoId)) // no se borra nada
  // el login, con la contraseña buena, dice por qué
  await reiniciarLimites()
  const l = await entrar('1000000011', CLAVE_NUEVA)
  assert.equal(l.status, 403)
  assert.equal(l.data.code, 'CONTRATO_TERMINADO')
  assert.match(l.data.error, /Tu contrato terminó el \d\d\/\d\d\/\d{4}.*desactivada/)
  assert.equal(l.data.token, undefined)
  // con la contraseña mala no se dice nada del contrato
  const mala = await entrar('1000000011', 'Mala-Clave-9!')
  assert.equal(mala.status, 401)
  // el administrador y las cuentas de siempre no se tocan
  assert.equal((await entrar('admin', 'Admin-1234')).status, 200)
  assert.equal((await entrar('persona.sa', 'Clave-12345')).status, 200)
  // si el contrato se extiende (la adición del futuro) y alguien la reactiva, vuelve a entrar
  const d2 = datos()
  Object.assign(d2.contratos.find((x) => x.id === T.c1.contratoId), { fecha_fin: dia(30) })
  guardarDatos(d2)
  assert.equal((await call('PUT', `/api/usuarios/${T.c1.userId}`, { body: { activo: true }, token: T.tAdmin })).status, 200)
  assert.equal((await entrar('1000000011', CLAVE_NUEVA)).status, 200)
})

test('sin correo configurado: lo dice claro (503) y no deja nada a medias; solo el administrador general copia el enlace, una vez', async () => {
  await reiniciarLimites()
  T.c5 = await sembrar({ numero: '2026039005', cedula: '1000000015', comp: T.sa, correo: 'sincorreo@example.com', nombre: 'Prueba Cinco' })
  const guardado = process.env.CORREO_SIMULADO
  const nCorreos = correos().length
  delete process.env.CORREO_SIMULADO
  try {
    // quien no es administrador general: error claro; la cuenta sigue «completa» y no hay enlace guardado
    const r = await call('POST', `/api/contratos/${T.c5.contratoId}/activacion`, { body: {}, token: T.tA })
    assert.equal(r.status, 503)
    assert.equal(r.data.code, 'NO_MAIL')
    assert.match(r.data.error, /correo de la app no está configurado/)
    assert.equal(datos().users.find((u) => u.usuario === '1000000015').acceso, 'completa')
    assert.equal((datos().activaciones ?? []).filter((a) => a.user_id === T.c5.userId).length, 0)
    // en lote: igual, sin tocar nada
    const lote = await call('POST', '/api/contratos/activacion/lote', { body: { ids: [T.c5.contratoId] }, token: T.tA })
    assert.equal(lote.status, 503)
    assert.equal(lote.data.code, 'NO_MAIL')
    // el administrador general: lo dice y le da el enlace una vez para copiarlo
    const g = await call('POST', `/api/contratos/${T.c5.contratoId}/activacion`, { body: {}, token: T.tAdmin })
    assert.equal(g.status, 200, g.text)
    assert.equal(g.data.enviado, false)
    assert.equal(g.data.code, 'NO_MAIL')
    assert.match(g.data.mensaje, /no está configurado.*no se vuelve a mostrar/)
    assert.match(g.data.enlace, /^https:\/\/app\.prueba\.example\/#\/primer-ingreso\?token=[A-Za-z0-9_-]{43}$/)
    T.tokenCopiado = g.data.enlace.split('token=')[1]
    assert.equal(datos().users.find((u) => u.usuario === '1000000015').acceso, 'invitada')
    // no se vuelve a mostrar: ni la ficha ni la lista traen el enlace ni el hash
    const f = await call('GET', `/api/contratos/${T.c5.contratoId}`, { token: T.tAdmin })
    assert.equal(f.text.includes(T.tokenCopiado), false)
    assert.equal(JSON.stringify(datos()).includes(T.tokenCopiado), false)
    // Historial: dice que se generó, sin el enlace
    await esperar(300)
    const todo = JSON.stringify(datos().historial)
    assert.equal(todo.includes(T.tokenCopiado), false)
    assert.ok((datos().historial ?? []).some((m) => m.accion === 'Generó el enlace de primer ingreso del contrato 2026039005'))
  } finally {
    process.env.CORREO_SIMULADO = guardado
  }
  assert.equal(correos().length, nCorreos)
  // el enlace copiado sirve igual
  await reiniciarLimites()
  assert.equal((await call('POST', '/api/primer-ingreso/validar', { body: { token: T.tokenCopiado } })).status, 200)
})

test('un correo que el servidor rechaza: quien no es general recibe el error y no queda nada; el general recibe el enlace', async () => {
  await reiniciarLimites()
  T.c6 = await sembrar({ numero: '2026039006', cedula: '1000000016', comp: T.sa, correo: 'rechazado@example.com', nombre: 'Prueba Seis' })
  process.env.CORREO_SIMULADO_FALLA = 'rechazado@example.com'
  try {
    const r = await call('POST', `/api/contratos/${T.c6.contratoId}/activacion`, { body: {}, token: T.tA })
    assert.equal(r.status, 502)
    assert.equal(r.data.code, 'CORREO_NO_ENVIADO')
    assert.equal(datos().users.find((u) => u.usuario === '1000000016').acceso, 'completa')
    const g = await call('POST', `/api/contratos/${T.c6.contratoId}/activacion`, { body: {}, token: T.tAdmin })
    assert.equal(g.status, 200)
    assert.equal(g.data.enviado, false)
    assert.ok(g.data.enlace)
  } finally {
    delete process.env.CORREO_SIMULADO_FALLA
  }
})

test('en lote: hasta 30, solo cuentas «completas» de su alcance, con resultado por fila y sin tocar a quien no corresponde', async () => {
  await reiniciarLimites()
  const l1 = await sembrar({ numero: '2026039011', cedula: '1000000021', comp: T.sa, correo: 'lote1@example.com', nombre: 'Lote Uno' })
  const l2 = await sembrar({ numero: '2026039012', cedula: '1000000022', comp: T.sa, correo: '', nombre: 'Lote Dos' }) // sin correo
  const l3 = await sembrar({ numero: '2026039013', cedula: '1000000023', comp: T.sa, correo: 'lote3@example.com', acta: false, nombre: 'Lote Tres' }) // pendiente
  const l4 = await sembrar({ numero: '2026039014', cedula: '1000000024', comp: T.vs, correo: 'lote4@example.com', nombre: 'Lote Cuatro' }) // otro componente
  const antes = correos().length
  const r = await call('POST', '/api/contratos/activacion/lote', { body: { ids: [l1.contratoId, l2.contratoId, l3.contratoId, l4.contratoId, l1.contratoId, 99999, T.c1.contratoId] }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  const por = Object.fromEntries(r.data.resultados.map((x) => [x.contratoId, x]))
  assert.equal(r.data.resultados.length, 6) // el repetido cuenta una vez
  assert.equal(por[l1.contratoId].estado, 'enviado')
  assert.equal(por[l2.contratoId].estado, 'sin-correo')
  assert.match(por[l2.contratoId].mensaje, /Falta el correo/)
  assert.equal(por[l3.contratoId].estado, 'no-aplica')
  assert.match(por[l3.contratoId].mensaje, /acta de inicio/)
  assert.equal(por[l4.contratoId].estado, 'error') // fuera de su componente: como si no existiera
  assert.equal(por[99999].estado, 'error')
  assert.equal(por[T.c1.contratoId].estado, 'no-aplica') // ya activa
  assert.equal(correos().length, antes + 1)
  assert.equal(datos().users.find((u) => u.usuario === '1000000021').acceso, 'invitada')
  assert.equal(datos().users.find((u) => u.usuario === '1000000022').acceso, 'completa')
  assert.equal(datos().users.find((u) => u.usuario === '1000000024').acceso, 'completa')
  assert.equal(r.text.includes('lote1@example.com'), false) // la respuesta no repite el correo ni da enlaces
  assert.equal(r.text.includes('primer-ingreso'), false)
  // quien ya tiene enlace no se reenvía en lote (para eso está la ficha)
  const otra = await call('POST', '/api/contratos/activacion/lote', { body: { ids: [l1.contratoId] }, token: T.tA })
  assert.equal(otra.data.resultados[0].estado, 'no-aplica')
  // topes y formas
  assert.equal((await call('POST', '/api/contratos/activacion/lote', { body: { ids: Array.from({ length: 31 }, (_, i) => i + 1) }, token: T.tA })).status, 400)
  for (const ids of [undefined, [], 'x', [1.5], ['1'], [0], [-3], [null], { 0: 1 }]) assert.equal((await call('POST', '/api/contratos/activacion/lote', { body: { ids }, token: T.tA })).status, 400, JSON.stringify(ids))
  assert.equal((await call('POST', '/api/contratos/activacion/lote', { body: { ids: Array.from({ length: 30 }, (_, i) => i + 90000) }, token: T.tA })).status, 200) // 30 sí
  // el general también (de todos los componentes) y el límite por contrato (5 por hora) no se pasa
  const g = await call('POST', '/api/contratos/activacion/lote', { body: { ids: [l4.contratoId] }, token: T.tAdmin })
  assert.equal(g.data.resultados[0].estado, 'enviado')
  T.l1 = l1
})

test('no más de 5 envíos por hora para el mismo contrato (no sirve para llenar de correos a alguien)', async () => {
  await reiniciarLimites()
  const estados = []
  for (let i = 0; i < 7; i++) estados.push((await call('POST', `/api/contratos/${T.l1.contratoId}/activacion`, { body: {}, token: T.tA })).status)
  assert.deepEqual(estados.slice(0, 5), Array(5).fill(200))
  assert.deepEqual(estados.slice(5), [429, 429])
  await reiniciarLimites()
})

test('identidad: con «validación de identidad» aprobada, el correo igual sigue en la cédula y el correo cambiado pide confirmar (reutiliza el correo de siempre)', async () => {
  await reiniciarLimites()
  const l6 = await sembrar({ numero: '2026039021', cedula: '1000000031', comp: T.sa, correo: 'igual@example.com', nombre: 'Id Uno' })
  const l7 = await sembrar({ numero: '2026039022', cedula: '1000000032', comp: T.sa, correo: 'viejo@example.com', nombre: 'Id Dos' })
  assert.equal((await call('POST', '/api/contratos/activacion/lote', { body: { ids: [l6.contratoId, l7.contratoId] }, token: T.tA })).status, 200)
  const t6 = tokenDe(correos().find((c) => c.para === 'igual@example.com'))
  const t7 = tokenDe(correos().find((c) => c.para === 'viejo@example.com'))
  await aprobar('identidad-verificacion')
  await reiniciarLimites()
  const antes = correos().length
  const a = await call('POST', '/api/primer-ingreso/completar', { body: { token: t6, clave: CLAVE_NUEVA, clave2: CLAVE_NUEVA, correo: 'igual@example.com', acepto: true } })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.data.usuario.identidad, 'cedula')
  assert.equal(datos().users.find((u) => u.usuario === '1000000031').identidad_info.correoVerificado != null, true)
  assert.equal(correos().length, antes) // no hace falta confirmar el mismo correo
  const b = await call('POST', '/api/primer-ingreso/completar', { body: { token: t7, clave: CLAVE_NUEVA, clave2: CLAVE_NUEVA, correo: 'nuevo@example.com', acepto: true } })
  assert.equal(b.status, 200, b.text)
  assert.equal(b.data.usuario.identidad, 'correo')
  assert.equal(b.data.usuario.email, 'nuevo@example.com')
  const nuevos = correos().slice(antes)
  assert.equal(nuevos.length, 1)
  assert.equal(nuevos[0].para, 'nuevo@example.com')
  assert.match(nuevos[0].asunto, /Confirma tu correo/)
  // la validación de identidad de siempre sigue desde ahí: no se le pide otra vez la cédula ni la contraseña
  const est = await call('GET', '/api/identidad', { token: a.data.token })
  assert.equal(est.status, 200)
  assert.equal(est.data.estado, 'cedula')
  assert.equal(est.data.cuenta, '1000000031')
  // mientras no valide su identidad, el resto de lo suyo sigue pidiéndola (como cualquier persona nueva)
  const bloqueo = await call('GET', '/api/contratos', { token: a.data.token })
  assert.equal(bloqueo.status, 403)
  assert.equal(bloqueo.data.code, 'IDENTIDAD_PENDIENTE')
  await aprobar('identidad-verificacion', false)
})

test('al quitar la aprobación todo vuelve a ser como hoy: rutas 403, página sin efecto, el permiso guardado no se ejerce y no aparece', async () => {
  await aprobar('primer-ingreso-cedula', false)
  await reiniciarLimites()
  const antes = JSON.stringify(datos().users.map((u) => [u.usuario, u.acceso, u.activo]))
  for (const [m, p, body] of [['POST', '/api/contratos/activacion/lote', { ids: [T.c1.contratoId] }], ['POST', `/api/contratos/${T.c1.contratoId}/activacion`, {}], ['POST', '/api/primer-ingreso/validar', { token: 'x'.repeat(43) }], ['POST', '/api/primer-ingreso/completar', { token: 'x'.repeat(43) }]]) {
    for (const token of [T.tAdmin, T.tA, T.tp1, undefined]) {
      const r = await call(m, p, { body, token })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NOVELTY_PENDING')
    }
  }
  assert.equal(JSON.stringify((await call('GET', '/api/permisos', { token: T.tAdmin })).data).includes('contratos.activar'), false)
  // quien tenía el permiso guardado ya no lo tiene; la ficha y la lista vuelven a ser las de hoy
  assert.equal((await entrar('persona.sa', 'Clave-12345')).data.usuario.permisos.includes('contratos.activar'), false)
  const f = await call('GET', `/api/contratos/${T.c1.contratoId}`, { token: T.tAdmin })
  assert.equal('activacion' in f.data.contrato, false)
  assert.equal('puedeActivar' in (await call('GET', '/api/contratos', { token: T.tAdmin })).data, false)
  assert.equal(JSON.stringify(datos().users.map((u) => [u.usuario, u.acceso, u.activo])), antes)
  // la cuenta ya activada entra como siempre y la de fin vencido no recibe el mensaje nuevo (sin la novedad no se mira)
  assert.equal((await entrar('1000000011', CLAVE_NUEVA)).status, 200)
  const d = datos()
  Object.assign(d.contratos.find((x) => x.id === T.c1.contratoId), { fecha_fin: dia(-1) })
  guardarDatos(d)
  assert.equal((await entrar('1000000011', CLAVE_NUEVA)).status, 200)
})

test('las pantallas: la página pública existe solo con la novedad, no usa ventanas del navegador ni consola, y respeta lo táctil', () => {
  const app = fs.readFileSync('src/App.tsx', 'utf8')
  assert.match(app, /ruta === '\/primer-ingreso' && novedadAprobada\(content, 'primer-ingreso-cedula'\)\) return <PrimerIngreso \/>/)
  // está ANTES de pedir sesión: es pública
  assert.ok(app.indexOf("ruta === '/primer-ingreso'") < app.indexOf('if (conAcceso && !usuario)'))
  const pag = fs.readFileSync('src/pages/PrimerIngreso.tsx', 'utf8')
  const ficha = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  const lista = fs.readFileSync('src/pages/Contratos.tsx', 'utf8')
  for (const t of [pag, ficha, lista]) {
    assert.doesNotMatch(t, /window\.(alert|confirm|prompt)|\b(alert|confirm|prompt)\(|console\./)
    assert.doesNotMatch(t, /min-h-11(?![\w[])/)
  }
  assert.match(pag, /NOVEDAD:primer-ingreso-cedula/)
  assert.match(pag, /min-h-\[44px\]/)
  assert.match(pag, /role="alert"/)
  assert.match(pag, /replaceState/) // el enlace sale de la dirección
  assert.doesNotMatch(pag, /localStorage|sessionStorage/)
  assert.match(ficha, /Enviar enlace de primer ingreso/)
  assert.match(ficha, /Reenviar enlace de primer ingreso/)
  assert.match(ficha, /aria-live="polite"/)
  assert.match(lista, /d\?\.puedeActivar \?/)
  assert.match(lista, /ConfirmarGuardar/)
  const fmt = fs.readFileSync('src/lib/contratos/formato.ts', 'utf8')
  assert.match(fmt, /invitada: 'Enlace enviado'/)
  assert.match(fmt, /activa: 'Cuenta activa'/)
  assert.match(fs.readFileSync('src/lib/acceso-rutas.ts', 'utf8'), /puede\(u, 'contratos\.activar'\)/)
})
