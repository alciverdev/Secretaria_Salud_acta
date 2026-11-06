import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Validación de identidad, campana y correo — contra archivos temporales (nunca la base real) y con el correo simulado.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-id-'))
const CORREOS = path.join(dir, 'correos.json')
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: CORREOS,
  DATABASE_URL: '', // vacía: dotenv no la vuelve a cargar del .env
})

let server
let u
let base
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null, buf: tipo.includes('json') ? null : Buffer.from(await r.arrayBuffer()), tipo }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const correos = () => JSON.parse(fs.readFileSync(CORREOS, 'utf8'))
const huella = (semilla, ruido = 0) => Array.from({ length: 128 }, (_, i) => Math.sin(semilla * 7 + i) * 0.1 + (ruido ? Math.cos(i * 13 + semilla) * ruido : 0))
const PDF = Buffer.from('%PDF-1.4\n% cédula de prueba 1085123456\n%%EOF').toString('base64')
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]).toString('base64')
const reiniciar = async () => (await import('../server/src/security.js')).reiniciarLimites()

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  u = `${base}/api`
  await call('PUT', '/control/novedades', { body: { novedades: { 'usuarios-acceso': true, 'visitas-mapa': true, 'notificaciones': true } }, headers: DEV })
  await call('PUT', '/control/permisos', { body: { permisos: { 'visitas-mapa': true } }, headers: DEV })
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

let admin
let pepe
let pepeId

test('sin aprobar la novedad, no se pide nada (como antes)', async () => {
  admin = await entrar('admin', 'Admin-1234')
  const r = await call('POST', '/usuarios', { token: admin, body: { usuario: 'pepe', nombre: 'Pepe Pérez', clave: 'pepe-1234' } })
  pepeId = r.data.usuario.id
  pepe = await entrar('pepe', 'pepe-1234')
  assert.equal((await call('GET', '/visitas', { token: pepe })).status, 200)
  assert.equal((await call('GET', '/identidad', { token: pepe })).status, 403)
})

test('con la novedad, quien no ha validado su identidad no usa nada más', async () => {
  await call('PUT', '/control/novedades', { body: { novedades: { 'identidad-verificacion': true } }, headers: DEV })
  const v = await call('GET', '/visitas', { token: pepe })
  assert.equal(v.status, 403)
  assert.equal(v.data.code, 'IDENTIDAD_PENDIENTE')
  assert.equal((await call('GET', '/identidad', { token: pepe })).data.estado, 'pendiente')
  assert.equal((await call('GET', '/session', { token: pepe })).data.usuario.identidad, 'pendiente')
})

test('paso 1: cédula, contraseña segura y correo, cada uno dos veces', async () => {
  const datos = { cedula: '1.085.123.456', cedula2: '1085123456', clave: 'Segura#2026', clave2: 'Segura#2026', email: 'Pepe@Correo.co', email2: 'pepe@correo.co', acepto: true }
  const intento = (cambio) => call('PUT', '/identidad/datos', { token: pepe, body: { ...datos, ...cambio } })
  assert.equal((await intento({ cedula2: '1085123457' })).status, 400, 'cédulas distintas')
  assert.equal((await intento({ cedula: '12', cedula2: '12' })).status, 400, 'cédula muy corta')
  assert.equal((await intento({ clave: 'segura2026', clave2: 'segura2026' })).status, 400, 'sin mayúscula ni especial')
  assert.equal((await intento({ clave: 'Segura#2026', clave2: 'Segura#2027' })).status, 400, 'contraseñas distintas')
  assert.equal((await intento({ email2: 'otro@correo.co' })).status, 400, 'correos distintos')
  assert.equal((await intento({ acepto: false })).status, 400, 'sin autorización de datos')
  const r = await intento({})
  assert.equal(r.status, 200)
  assert.equal(r.data.usuario.usuario, '1085123456', 'el usuario pasa a ser la cédula')
  assert.equal(r.data.estado, 'correo')
  pepe = r.data.token
  await reiniciar()
  assert.equal((await call('POST', '/session', { body: { usuario: 'pepe', clave: 'pepe-1234' } })).status, 401, 'el usuario viejo ya no sirve')
  assert.ok(await entrar('1085123456', 'Segura#2026'), 'entra con la cédula y la contraseña nueva')
})

test('paso 2: el enlace del correo confirma el correo', async () => {
  const m = correos().at(-1)
  assert.equal(m.para, 'pepe@correo.co')
  const enlace = m.texto.match(/https?:\/\/\S+/)[0]
  assert.ok(enlace.startsWith(base + '/api/identidad/correo/verificar?t='))
  assert.equal((await call('POST', '/identidad/cedula', { token: pepe, body: { pdf: PDF } })).status, 409, 'sin confirmar el correo no se puede seguir')
  const r = await fetch(enlace)
  assert.equal(r.status, 200)
  assert.match(await r.text(), /Correo confirmado/)
  assert.equal((await fetch(enlace)).status, 400, 'el enlace sirve una sola vez')
  assert.equal((await call('GET', '/identidad', { token: pepe })).data.estado, 'cedula')
})

test('paso 3 y 4: cédula y foto que coinciden → en revisión (nunca se aprueba sola); el administrador aprueba y llega el aviso', async () => {
  assert.equal((await call('POST', '/identidad/cedula', { token: pepe, body: { pdf: Buffer.from('no es pdf').toString('base64') } })).status, 400)
  assert.equal((await call('POST', '/identidad/cedula', { token: pepe, body: { pdf: PDF, cara: Buffer.from('no es imagen').toString('base64') } })).status, 400, 'la cara debe ser una imagen sana')
  const c = await call('POST', '/identidad/cedula', { token: pepe, body: { pdf: PDF, numeroCoincide: true, metodo: 'texto', cara: JPG, huella: huella(1) } })
  assert.equal(c.data.estado, 'foto')
  assert.equal((await call('POST', '/identidad/foto', { token: pepe, body: { foto: JPG, fondoBlanco: false, huella: huella(1) } })).status, 400, 'sin fondo blanco no')
  const rota = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]).toString('base64')
  assert.equal((await call('POST', '/identidad/foto', { token: pepe, body: { foto: rota, fondoBlanco: true, huella: huella(1) } })).status, 400, 'una foto dañada no')
  // aunque el celular diga que todo coincide (número, rostro, fondo), lo decide el administrador
  const f = await call('POST', '/identidad/foto', { token: pepe, body: { foto: JPG, fondoBlanco: true, tomada: true, huella: huella(1, 0.01) } })
  assert.equal(f.data.estado, 'en_revision')
  assert.equal((await call('GET', '/visitas', { token: pepe })).status, 403, 'en revisión todavía no usa la app')
  const det = await call('GET', `/identidad/${pepeId}`, { token: admin })
  assert.equal(det.data.estado, 'en_revision')
  assert.ok(det.data.distancia <= det.data.umbral, 'la distancia queda como referencia para el revisor')
  assert.equal(det.data.numeroCoincide, true)
  assert.deepEqual(det.data.revision, [], 'sin diferencias encontradas por el celular')
  assert.ok((await call('GET', '/avisos', { token: admin })).data.avisos.some((a) => a.titulo.includes('Pepe Pérez')), 'al administrador le llega el aviso')
  assert.equal((await call('PUT', `/identidad/${pepeId}/decision`, { token: admin, body: { aprobar: true } })).status, 200)
  assert.equal((await call('GET', '/visitas', { token: pepe })).status, 200, 'aprobada por el administrador, ya usa la app')
  const av = await call('GET', '/avisos', { token: pepe })
  assert.equal(av.data.sinLeer, 1)
  assert.match(av.data.avisos[0].titulo, /verificada/)
  await call('PUT', '/avisos/leidos', { token: pepe })
  assert.equal((await call('GET', '/avisos', { token: pepe })).data.sinLeer, 0)
  const foto = await call('GET', '/identidad/mi-foto', { token: pepe })
  assert.equal(foto.status, 200)
  assert.equal(foto.buf.toString('base64'), JPG)
})

test('los archivos quedan cifrados en el almacenamiento', () => {
  const crudo = fs.readFileSync(process.env.DATOS_FILE, 'utf8')
  const d = JSON.parse(crudo)
  const pdf = Buffer.from(d.archivos[`${pepeId}:cedula_pdf`].datos, 'base64')
  assert.ok(!pdf.includes(Buffer.from('%PDF')), 'el PDF no se guarda tal cual')
  assert.ok(!crudo.includes('1085123456 '), 'el contenido del PDF no aparece')
  const u = d.users.find((x) => x.id === pepeId)
  assert.equal(typeof u.identidad_info.huellaCedula, 'string', 'la huella facial se guarda cifrada (texto), no como lista de números')
  assert.throws(() => JSON.parse(Buffer.from(u.identidad_info.huellaCedula, 'base64').toString()), 'y no se puede leer sin la llave')
})

test('rostro que no se parece → en revisión; el administrador ve todo y decide', async () => {
  await reiniciar()
  const r = await call('POST', '/usuarios', { token: admin, body: { usuario: 'lola', nombre: 'Lola Ruiz', clave: 'lola-1234' } })
  const id = r.data.usuario.id
  let lola = await entrar('lola', 'lola-1234')
  lola = (await call('PUT', '/identidad/datos', { token: lola, body: { cedula: '52123456', cedula2: '52123456', clave: 'Clave$2026', clave2: 'Clave$2026', email: 'lola@correo.co', email2: 'lola@correo.co', acepto: true } })).data.token
  await fetch(correos().at(-1).texto.match(/https?:\/\/\S+/)[0])
  await call('POST', '/identidad/cedula', { token: lola, body: { pdf: PDF, numeroCoincide: false, metodo: 'ocr', cara: JPG, huella: huella(2) } })
  const f = await call('POST', '/identidad/foto', { token: lola, body: { foto: JPG, fondoBlanco: true, huella: huella(9) } })
  assert.equal(f.data.estado, 'en_revision')
  assert.equal((await call('GET', '/visitas', { token: lola })).status, 403, 'en revisión todavía no usa la app')
  const av = await call('GET', '/avisos', { token: admin })
  assert.ok(av.data.avisos.some((a) => a.titulo.includes('Lola Ruiz')), 'el administrador recibe el aviso')
  const det = await call('GET', `/identidad/${id}`, { token: admin })
  assert.equal(det.data.estado, 'en_revision')
  assert.ok(det.data.distancia > det.data.umbral)
  assert.ok(det.data.revision.length >= 2)
  const pdf = await call('GET', `/identidad/${id}/archivo/cedula_pdf`, { token: admin })
  assert.equal(pdf.buf.toString('base64'), PDF, 'el administrador ve la cédula original')
  assert.equal((await call('GET', `/identidad/${id}/archivo/cedula_pdf`, { token: lola })).status, 403, 'nadie más la ve')
  assert.equal((await call('PUT', `/identidad/${id}/decision`, { token: admin, body: { aprobar: false } })).status, 400, 'rechazar exige motivo')
  await call('PUT', `/identidad/${id}/decision`, { token: admin, body: { aprobar: false, motivo: 'La cédula está borrosa' } })
  const est = await call('GET', '/identidad', { token: lola })
  assert.equal(est.data.estado, 'rechazada')
  assert.equal(est.data.motivo, 'La cédula está borrosa')
  assert.equal((await call('POST', '/identidad/cedula', { token: lola, body: { pdf: PDF, numeroCoincide: true, huella: huella(2) } })).data.estado, 'foto', 'puede volver a cargar')
  await call('POST', '/identidad/foto', { token: lola, body: { foto: JPG, fondoBlanco: true, huella: huella(9) } })
  await call('PUT', `/identidad/${id}/decision`, { token: admin, body: { aprobar: true } })
  assert.equal((await call('GET', '/visitas', { token: lola })).status, 200, 'aprobada por el administrador')
})

test('modo desarrollador: correo de la app con la clave del desarrollador; la contraseña nunca vuelve', async () => {
  assert.equal((await call('GET', '/control/correo')).status, 403)
  assert.equal((await call('PUT', '/control/correo', { body: { host: 'smtp.gmail.com', port: 999 }, headers: DEV })).status, 400)
  assert.equal((await call('PUT', '/control/correo', { body: { host: 'smtp.gmail.com', port: 587, user: 'app@gmail.com', pass: 'secreta-123', from: 'Secretaría <app@gmail.com>' }, headers: DEV })).status, 200)
  const g = await call('GET', '/control/correo', { headers: DEV })
  assert.equal(g.data.host, 'smtp.gmail.com')
  assert.equal(g.data.tieneClave, true)
  assert.equal(g.data.pass, undefined)
  assert.ok(!JSON.stringify(await call('GET', '/config')).includes('smtp.gmail.com'), 'no sale en la configuración pública')
  assert.ok(!fs.readFileSync(process.env.STATE_FILE, 'utf8').includes('secreta-123'), 'la contraseña se guarda cifrada')
  assert.equal((await call('POST', '/control/correo/prueba', { body: { para: 'yo@correo.co' }, headers: DEV })).status, 200)
  assert.equal(correos().at(-1).para, 'yo@correo.co')
})
