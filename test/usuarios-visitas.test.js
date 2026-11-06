import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Usuarios, sesiones y visitas contra archivos temporales (no toca ninguna base real).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-uv-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
})
// vacía (no borrada): dotenv no pisa una variable que ya existe, así la prueba nunca llega a la base real del .env
process.env.DATABASE_URL = ''

let server
let u
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: await r.json().catch(() => null) }
}
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const permiso = (permisos) => call('PUT', '/control/permisos', { body: { permisos }, headers: DEV })
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

let admin
let ana
let anaId
let luis

test('sin aprobar en el Centro, nada de esto existe', async () => {
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).status, 403)
  assert.equal((await call('GET', '/visitas')).status, 403)
  // no se puede aprobar visitas sin usuarios (dependencia)
  assert.equal((await aprobar({ 'visitas-mapa': true })).status, 400)
})

test('el administrador sale de las variables y entra', async () => {
  assert.equal((await aprobar({ 'usuarios-acceso': true })).status, 200)
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: 'mala-clave' } })).status, 401)
  admin = await entrar('ADMIN', 'Admin-1234')
  assert.ok(admin)
  const me = await call('GET', '/session', { token: admin })
  assert.equal(me.data.usuario.rol, 'admin')
  assert.ok(me.data.usuario.permisos.includes('usuarios.admin'))
  assert.equal(me.data.usuario.hash, undefined, 'nunca se manda el hash')
  assert.equal((await call('GET', '/session', { token: admin + 'x' })).status, 401)
})

test('el administrador crea usuarios y les da permisos', async () => {
  const r = await call('POST', '/usuarios', { token: admin, body: { usuario: 'ana', nombre: 'Ana Pérez', clave: 'ana-12345', permisos: ['visitas.registrar'] } })
  assert.equal(r.status, 201)
  anaId = r.data.usuario.id
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'ana', nombre: 'Otra', clave: 'otra-12345' } })).status, 409)
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'Con Espacio', nombre: 'X Y', clave: 'otra-12345' } })).status, 400)
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'corta', nombre: 'X Y Z', clave: '123' } })).status, 400)
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'luis', nombre: 'Luis Gómez', clave: 'luis-12345', permisos: ['visitas.registrar'] } })).status, 201)
  ana = await entrar('ana', 'ana-12345')
  luis = await entrar('luis', 'luis-12345')
  // una persona normal no entra al panel
  assert.equal((await call('GET', '/usuarios', { token: ana })).status, 403)
  // el tope del plan se respeta
  await call('PUT', '/control/limits', { body: { limits: { users: 3 } }, headers: DEV })
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'pedro', nombre: 'Pedro', clave: 'pedro-12345' } })).data.code, 'PLAN_LIMIT')
  await call('PUT', '/control/limits', { body: { limits: { users: null } }, headers: DEV })
})

test('visitas: funcional, hace falta aprobarla y darle permiso de uso', async () => {
  await aprobar({ 'visitas-mapa': true })
  assert.equal((await call('GET', '/visitas', { token: ana })).status, 403, 'sin permiso de uso todavía')
  await permiso({ 'visitas-mapa': true })
  assert.equal((await call('GET', '/visitas', { token: ana })).status, 200)
})

test('cada quien registra sus visitas; nombre, fecha y hora las pone el servidor', async () => {
  const antes = Date.now()
  const r = await call('POST', '/visitas', { token: ana, body: { lat: 1.2136, lng: -77.2811, precision: 12, tipo: 'ivc', establecimiento: 'expendio-carne', nota: 'Todo en orden', nombre: 'Falso', at: '2000-01-01' } })
  assert.equal(r.status, 201)
  assert.equal(r.data.visita.nombre, 'Ana Pérez')
  assert.ok(Date.parse(r.data.visita.at) >= antes - 1000, 'la hora no la manda el celular')
  assert.equal((await call('POST', '/visitas', { token: ana, body: { lat: 200, lng: 0, tipo: 'ivc' } })).status, 400)
  assert.equal((await call('POST', '/visitas', { token: ana, body: { lat: 1, lng: 1, tipo: 'nada' } })).status, 400)
  assert.equal((await call('POST', '/visitas', { token: luis, body: { lat: 1.22, lng: -77.29, tipo: 'capacitacion' } })).status, 201)
  // Ana solo ve la suya aunque pida todas
  const l = await call('GET', '/visitas?todos=1', { token: ana })
  assert.equal(l.data.todos, false)
  assert.deepEqual(l.data.visitas.map((v) => v.nombre), ['Ana Pérez'])
})

test('ver las del equipo: novedad aprobada + permiso que da el administrador', async () => {
  await aprobar({ 'visitas-ver-equipo': true })
  assert.equal((await call('GET', '/visitas?todos=1', { token: ana })).data.visitas.length, 1, 'sin el permiso, solo las suyas')
  assert.equal((await call('PUT', `/usuarios/${anaId}`, { token: admin, body: { permisos: ['visitas.registrar', 'visitas.ver'] } })).status, 200)
  const l = await call('GET', '/visitas?todos=1', { token: ana })
  assert.equal(l.data.todos, true)
  assert.deepEqual(l.data.visitas.map((v) => v.nombre).sort(), ['Ana Pérez', 'Luis Gómez'])
  assert.equal((await call('GET', '/visitas?todos=1&tipo=capacitacion', { token: ana })).data.visitas.length, 1)
  const admTodas = await call('GET', '/visitas?todos=1', { token: admin })
  assert.equal(admTodas.data.visitas.length, 2, 'el administrador ve todo')
})

test('desactivar a alguien corta su sesión; cambiar contraseña también', async () => {
  await call('PUT', `/usuarios/${anaId}`, { token: admin, body: { activo: false } })
  assert.equal((await call('GET', '/session', { token: ana })).status, 401)
  assert.equal((await call('POST', '/session', { body: { usuario: 'ana', clave: 'ana-12345' } })).status, 403)
  const r = await call('PUT', '/session/clave', { token: luis, body: { actual: 'luis-12345', nueva: 'nueva-clave-1' } })
  assert.equal(r.status, 200)
  assert.equal((await call('GET', '/session', { token: luis })).status, 401, 'la sesión vieja ya no sirve')
  assert.equal((await call('GET', '/session', { token: r.data.token })).status, 200)
})

test('el módulo Visitas apagado desde el Centro se rechaza en el servidor', async () => {
  await call('PUT', '/control', { body: { modules: { visitas: false } }, headers: DEV })
  assert.equal((await call('GET', '/visitas', { token: admin })).status, 403)
  await call('PUT', '/control', { body: { modules: { visitas: true } }, headers: DEV })
  assert.equal((await call('GET', '/visitas', { token: admin })).status, 200)
})

test('usuario y contraseña del administrador se cambian desde las variables (Centro → Variables)', async () => {
  const { asegurarAdmin } = await import('../server/src/auth.js')
  ;(await import('../server/src/security.js')).reiniciarLimites() // las pruebas anteriores ya hicieron muchos intentos de entrada
  // sin la novedad «Administrador desde las variables»: cambiar la variable NO toca al administrador (como antes)
  process.env.ADMIN_PASSWORD = 'otra-clave-1'
  await asegurarAdmin()
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: 'otra-clave-1' } })).status, 401, 'sin aprobar, la variable no cambia la contraseña')
  assert.equal((await aprobar({ 'admin-desde-variables': true })).status, 200)
  // cambia ADMIN_PASSWORD: en el siguiente arranque queda la nueva y la vieja ya no sirve
  process.env.ADMIN_PASSWORD = '123456789'
  await asegurarAdmin()
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).status, 401)
  let t = await entrar('admin', '123456789')
  assert.ok(t, 'entra con la contraseña nueva de las variables')
  // el administrador cambia la suya en «Mi cuenta»: si las variables no cambian, se respeta la suya
  assert.equal((await call('PUT', '/session/clave', { token: t, body: { actual: '123456789', nueva: 'mi-clave-propia' } })).status, 200)
  await asegurarAdmin()
  assert.ok(await entrar('admin', 'mi-clave-propia'), 'arrancar otra vez no pisa la de «Mi cuenta»')
  // cambia ADMIN_USER: el administrador queda con el usuario nuevo (y la contraseña de las variables)
  process.env.ADMIN_USER = 'jefe'
  await asegurarAdmin()
  const jefe = await entrar('jefe', '123456789')
  assert.ok(jefe, 'entra con el usuario nuevo')
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: '123456789' } })).status, 401)
  const lista = (await call('GET', '/usuarios', { token: jefe })).data.usuarios
  assert.equal(lista.filter((u) => u.rol === 'admin').length, 1, 'sigue habiendo un solo administrador')
})

test('la entrada /admin es solo para el administrador', async () => {
  ;(await import('../server/src/security.js')).reiniciarLimites() // esta prueba ya hizo muchos intentos de entrada
  // sin la novedad «Entrada propia del administrador», /admin deja entrar a cualquiera (como antes)
  assert.ok((await call('POST', '/session', { body: { usuario: 'luis', clave: 'nueva-clave-1', admin: true } })).data.token, 'sin aprobar, entra como antes')
  await aprobar({ 'admin-entrada-propia': true })
  const r = await call('POST', '/session', { body: { usuario: 'luis', clave: 'nueva-clave-1', admin: true } })
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'NOT_ADMIN')
  assert.equal(r.data.token, undefined, 'no recibe sesión')
  assert.ok((await call('POST', '/session', { body: { usuario: 'jefe', clave: '123456789', admin: true } })).data.token, 'el administrador sí entra')
})

test('módulo Permisos: solo con su novedad, independiente del módulo Usuarios', async () => {
  ;(await import('../server/src/security.js')).reiniciarLimites()
  const jefe = await entrar('jefe', '123456789')
  assert.equal((await call('GET', '/permisos', { token: jefe })).status, 403, 'sin aprobar no existe')
  await aprobar({ 'permisos-modulo': true })
  const r = await call('GET', '/permisos', { token: jefe })
  assert.equal(r.status, 200)
  assert.deepEqual(r.data.permisos.map((p) => p.id), ['visitas.registrar', 'visitas.ver'])
  const luis = r.data.usuarios.find((u) => u.usuario === 'luis')
  const p = await call('PUT', `/permisos/${luis.id}`, { token: jefe, body: { permisos: ['visitas.registrar', 'visitas.ver'] } })
  assert.equal(p.status, 200)
  assert.deepEqual(p.data.usuario.permisos.sort(), ['visitas.registrar', 'visitas.ver'])
  assert.equal((await call('PUT', `/permisos/${luis.id}`, { token: jefe, body: { permisos: ['usuarios.admin'] } })).status, 400, 'no se puede dar el de administrador')
  const admin = r.data.usuarios.find((u) => u.rol === 'admin')
  assert.equal((await call('PUT', `/permisos/${admin.id}`, { token: jefe, body: { permisos: [] } })).status, 400)
  // el Centro apaga Usuarios pero no Permisos: Permisos sigue funcionando
  await call('PUT', '/control', { body: { modules: { usuarios: false } }, headers: DEV })
  assert.equal((await call('GET', '/usuarios', { token: jefe })).status, 403)
  assert.equal((await call('GET', '/permisos', { token: jefe })).status, 200)
  await call('PUT', '/control', { body: { modules: { usuarios: true, permisos: false } }, headers: DEV })
  assert.equal((await call('GET', '/permisos', { token: jefe })).status, 403)
  assert.equal((await call('GET', '/usuarios', { token: jefe })).status, 200)
  // una persona normal no entra
  const luisT = await entrar('luis', 'nueva-clave-1')
  await call('PUT', '/control', { body: { modules: { permisos: true } }, headers: DEV })
  assert.equal((await call('GET', '/permisos', { token: luisT })).status, 403)
})

test('seguridad: 8 entradas fallidas bloquean el usuario 15 minutos (aunque luego ponga bien la clave), y el contador se guarda', async () => {
  const seg = await import('../server/src/security.js')
  await seg.reiniciarLimites()
  for (let i = 0; i < 8; i++) assert.equal((await call('POST', '/session', { body: { usuario: 'luis', clave: `mala-${i}` } })).status, 401)
  const r = await call('POST', '/session', { body: { usuario: 'luis', clave: 'nueva-clave-1' } })
  assert.equal(r.status, 429)
  assert.equal(r.data.code, 'USUARIO_BLOQUEADO')
  assert.equal(r.data.token, undefined, 'bloqueado no recibe sesión aunque la clave esté bien')
  // el bloqueo es de ese usuario: el administrador sigue entrando
  assert.ok(await entrar('jefe', '123456789'))
  // queda guardado (no solo en memoria): sobrevive a un reinicio del servidor
  const guardado = JSON.parse(fs.readFileSync(path.join(dir, 'intentos.json'), 'utf8'))
  assert.equal(guardado['login-usuario|luis'].cuenta, 8)
  // un usuario que no existe se bloquea igual (no se revela cuáles existen)
  await seg.reiniciarLimites()
  for (let i = 0; i < 8; i++) await call('POST', '/session', { body: { usuario: 'nadie-asi', clave: `mala-${i}` } })
  assert.equal((await call('POST', '/session', { body: { usuario: 'nadie-asi', clave: 'otra' } })).data.code, 'USUARIO_BLOQUEADO')
  // al pasar el tiempo (aquí: reiniciar los contadores) vuelve a entrar; y entrar bien borra los fallos
  await seg.reiniciarLimites()
  for (let i = 0; i < 7; i++) await call('POST', '/session', { body: { usuario: 'luis', clave: `mala-${i}` } })
  assert.ok(await entrar('luis', 'nueva-clave-1'))
  assert.equal((await call('POST', '/session', { body: { usuario: 'luis', clave: 'mala' } })).status, 401, 'tras entrar bien, los fallos empiezan de cero')
  assert.ok(await entrar('luis', 'nueva-clave-1'))
})

test('seguridad: la IP para el límite es la de Express, no una cabecera que escribe quien llama', async () => {
  const seg = await import('../server/src/security.js')
  await seg.reiniciarLimites()
  // cambiar x-vercel-forwarded-for en cada intento ya no salta el límite por IP (10 cada 15 minutos)
  const estados = []
  for (let i = 0; i < 12; i++) estados.push((await call('POST', '/session', { body: { usuario: `otro${i}`, clave: 'x' }, headers: { 'x-vercel-forwarded-for': `10.0.0.${i}` } })).status)
  assert.equal(estados.at(-1), 429)
  await seg.reiniciarLimites()
})
