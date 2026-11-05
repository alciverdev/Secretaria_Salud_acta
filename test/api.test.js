import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Prueba la API real (rutas, clave, pausa) contra un archivo de estado temporal: no toca ningún estado existente.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-'))
process.env.STATE_FILE = path.join(dir, 'estado.json')
process.env.DEV_KEY = 'clave-de-prueba-larga-123'
// vacía (no borrada): dotenv no pisa una variable que ya existe, así la prueba nunca llega a la base real del .env
process.env.DATABASE_URL = ''
process.env.DESCARGAS_DIR = path.join(dir, 'descargas')
fs.mkdirSync(process.env.DESCARGAS_DIR)
fs.writeFileSync(path.join(process.env.DESCARGAS_DIR, 'demo.apk'), 'apk-falso')

let server
let u
const KEY = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const put = (p, body, headers = KEY) => fetch(u + p, { method: 'PUT', headers, body: JSON.stringify(body) })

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

test('el Centro exige la clave del desarrollador', async () => {
  assert.equal((await fetch(u + '/control')).status, 403)
  assert.equal((await fetch(u + '/control', { headers: { 'x-dev-key': 'otra-clave-equivocada' } })).status, 403)
  const r = await fetch(u + '/control', { headers: KEY })
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.equal(d.contract, 1)
  assert.equal(d.kind, 'actas')
  assert.deepEqual(d.groups.map((g) => g.id), ['modules', 'settings'])
})

test('apagar módulos/opciones se refleja en /api/config, sin topes', async () => {
  assert.equal((await put('/control', { modules: { nueva: false }, settings: { firmas: false } })).status, 200)
  assert.equal((await put('/control', { modules: { ajustes: false } })).status, 400) // fijo
  await put('/control/limits', { limits: { actas: 10 } })
  const c = (await (await fetch(u + '/config')).json()).content
  assert.deepEqual(c.devModules, { nueva: false })
  assert.deepEqual(c.devSettings, { firmas: false })
  assert.equal(c.devLimits, undefined)
  const lim = (await (await fetch(u + '/control', { headers: KEY })).json()).limits
  assert.equal(lim.find((l) => l.key === 'actas').value, 10)
})

test('en pausa todo responde 503 salvo config, health y el propio desarrollador', async () => {
  await put('/control/service', { paused: true, message: 'En mantenimiento' })
  assert.equal((await fetch(u + '/algo')).status, 503)
  assert.equal((await fetch(u + '/health')).status, 200)
  const c = (await (await fetch(u + '/config')).json()).content
  assert.deepEqual(c.devService, { paused: true, message: 'En mantenimiento' })
  assert.equal((await fetch(u + '/algo', { headers: KEY })).status, 404) // con clave pasa la pausa
  await put('/control/service', { paused: false })
  assert.equal((await fetch(u + '/algo')).status, 404)
})

test('novedades: formato y ids inexistentes se rechazan', async () => {
  assert.equal((await put('/control/novedades', { novedades: { nada: true } })).status, 400)
  assert.equal((await put('/control/novedades', {})).status, 400)
  const r = await put('/control/base', {})
  assert.equal(r.status, 200)
  assert.deepEqual((await r.json()).changed, ['usuarios-acceso', 'visitas-mapa', 'diseno-escudo', 'diseno-ajustes', 'entrada-celular-limpia', 'admin-entrada-propia', 'admin-desde-variables', 'apk-con-la-web', 'permisos-modulo', 'identidad-verificacion', 'identidad-mejoras', 'notificaciones', 'modo-desarrollador', 'visitas-ver-equipo'])
  assert.deepEqual((await (await put('/control/base', {})).json()).changed, [], 'la segunda vez no suma nada')
})

test('descargas: baja el APK por internet y no deja salir de la carpeta', async () => {
  const base = u.replace('/api', '')
  const r = await fetch(base + '/descargas/demo.apk')
  assert.equal(r.status, 200)
  assert.equal(await r.text(), 'apk-falso')
  assert.deepEqual((await (await fetch(u + '/config')).json()).apk, { file: 'demo.apk', size: 9 })
  assert.equal((await fetch(base + '/descargas/nada.apk')).status, 404)
  assert.equal((await fetch(base + '/descargas/..%2F..%2Fpackage.json')).status, 404)
  assert.equal((await fetch(base + '/descargas/demo.txt')).status, 404)
})
