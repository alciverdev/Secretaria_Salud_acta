import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Novedad «consola-limpia»: sin aprobarla, la foto que no existe responde 404 y /assets inexistente cae en index.html (como hoy);
// aprobada, responde 204, /assets inexistente es 404 real y las cabeceras de caché quedan bien. Más el auto-reintento del cliente.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-consola-'))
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
let admin
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, headers: r.headers, text: await r.text() }
}
// aprueba también todo lo que cada novedad requiere
const cierre = async (ids) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (id) => { if (out[id]) return; out[id] = true; (NOVEDADES.find((n) => n.id === id)?.requiere ?? []).forEach(add) }
  ids.forEach(add)
  return out
}
const aprobar = async (novedades) => call('PUT', '/api/control/novedades', { body: { novedades: await cierre(Object.keys(novedades)) }, headers: DEV })

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  const { montarWeb } = await import('../server/src/web.js')
  await ensureReady()
  const dist = path.join(dir, 'dist')
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body>inicio</body></html>')
  fs.writeFileSync(path.join(dist, 'assets', 'index-ABC123.css'), 'body{}')
  montarWeb(app, dist)
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar({ 'firma-usuario': true, 'perfil-completo': true, 'identidad-verificacion': true })
  admin = JSON.parse((await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).text).token
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('sin la novedad: foto sin imagen = 404 y /assets viejo cae en index.html (como hoy)', async () => {
  for (const ruta of ['/api/perfil/foto', '/api/identidad/mi-foto', '/api/perfil/firma']) {
    const r = await call('GET', ruta, { token: admin })
    assert.equal(r.status, 404, ruta)
  }
  const a = await call('GET', '/assets/index-VIEJO.css')
  assert.equal(a.status, 200)
  assert.match(a.headers.get('content-type'), /text\/html/)
})

test('con la novedad: 204 sin cuerpo, /assets inexistente = 404 de verdad, caché correcta', async () => {
  await aprobar({ 'perfil-completo': true, 'identidad-verificacion': true, 'consola-limpia': true })
  for (const ruta of ['/api/perfil/foto', '/api/identidad/mi-foto', '/api/perfil/firma']) {
    // cliente viejo (sin la cabecera): 404 como siempre, aunque la novedad esté aprobada
    assert.equal((await call('GET', ruta, { token: admin })).status, 404, 'viejo ' + ruta)
    // cliente nuevo: 204 sin cuerpo
    const r = await call('GET', ruta, { token: admin, headers: { 'x-sin-404': '1' } })
    assert.equal(r.status, 204, ruta)
    assert.equal(r.text, '')
  }
  // el preflight acepta la cabecera nueva y sigue sirviendo a quien no la manda
  const pre = await fetch(base + '/api/perfil/foto', { method: 'OPTIONS', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization,x-sin-404' } })
  assert.ok(pre.status < 400)
  assert.match(pre.headers.get('access-control-allow-headers') ?? '', /X-Sin-404/i)
  const a = await call('GET', '/assets/index-VIEJO.css')
  assert.equal(a.status, 404)
  assert.doesNotMatch(a.headers.get('content-type'), /html/)
  const ok = await call('GET', '/assets/index-ABC123.css')
  assert.equal(ok.status, 200)
  assert.match(ok.headers.get('cache-control'), /immutable/)
  const inicio = await call('GET', '/inicio')
  assert.equal(inicio.status, 200)
  assert.equal(inicio.headers.get('cache-control'), 'no-cache')
})

test('con la novedad, sin sesión sigue siendo 401 (no se abre nada)', async () => {
  assert.equal((await call('GET', '/api/perfil/foto')).status, 401)
})

// ---- cliente: auto-reintento ----
const { esAssetPropio, recargarUnaVez, instalarRecargaAssets, CLAVE_MARCA, marcarSucio, marcarLimpio, haySucio } = await import('../shared/recargaAssets.js')
const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const ventana = () => {
  const l = {}
  return { location: { origin: 'https://x.test' }, addEventListener: (t, f) => (l[t] ??= []).push(f), emitir: (t, e) => (l[t] ?? []).forEach((f) => f(e)) }
}
const hoja = { tagName: 'LINK', rel: 'stylesheet', href: 'https://x.test/assets/index-1.css' }

test('esAssetPropio: solo hojas y módulos propios de /assets', () => {
  assert.equal(esAssetPropio(hoja, 'https://x.test'), true)
  assert.equal(esAssetPropio({ tagName: 'SCRIPT', type: 'module', src: 'https://x.test/assets/a.js' }, 'https://x.test'), true)
  assert.equal(esAssetPropio({ tagName: 'SCRIPT', type: 'module', src: 'https://otro.test/assets/a.js' }, 'https://x.test'), false)
  assert.equal(esAssetPropio({ tagName: 'IMG', src: 'https://x.test/assets/a.png' }, 'https://x.test'), false)
  assert.equal(esAssetPropio({ tagName: 'LINK', rel: 'icon', href: 'https://x.test/assets/a.css' }, 'https://x.test'), false)
})

test('el auto-reintento recarga una sola vez y no hace bucle', () => {
  const w = ventana(); const storage = memoria(); let n = 0
  instalarRecargaAssets(w, { activa: () => true, storage, recargar: () => n++ })
  w.emitir('error', { target: hoja })
  w.emitir('error', { target: hoja })
  w.emitir('vite:preloadError', { preventDefault() {} })
  w.emitir('unhandledrejection', { reason: new Error('Failed to fetch dynamically imported module: x') })
  assert.equal(n, 1)
  assert.ok(storage.getItem(CLAVE_MARCA))
})

test('sin la novedad no recarga; sin almacenamiento tampoco; un error ajeno no cuenta', () => {
  const w = ventana(); let n = 0
  instalarRecargaAssets(w, { activa: () => false, storage: memoria(), recargar: () => n++ })
  w.emitir('error', { target: hoja })
  w.emitir('vite:preloadError', { preventDefault() {} })
  assert.equal(n, 0)
  const roto = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') } }
  assert.equal(recargarUnaVez({ storage: roto, recargar: () => n++ }), false)
  const w2 = ventana()
  instalarRecargaAssets(w2, { activa: () => true, storage: memoria(), recargar: () => n++ })
  w2.emitir('error', { target: { tagName: 'IMG', src: 'https://x.test/a.png' } })
  assert.equal(n, 0)
})

test('pasado el minuto puede volver a recargar una vez', () => {
  const s = memoria(); let n = 0
  recargarUnaVez({ storage: s, ahora: 1_000_000, recargar: () => n++ })
  recargarUnaVez({ storage: s, ahora: 1_030_000, recargar: () => n++ })
  recargarUnaVez({ storage: s, ahora: 1_100_000, recargar: () => n++ })
  assert.equal(n, 2)
})

test('con cambios sin guardar no recarga: espera a que no los haya (o a salir de la pantalla)', () => {
  const w = ventana(); const storage = memoria(); let n = 0
  instalarRecargaAssets(w, { activa: () => true, storage, recargar: () => n++ })
  marcarSucio('acta')
  w.emitir('error', { target: hoja })
  assert.equal(n, 0)
  assert.equal(storage.getItem(CLAVE_MARCA), null)
  assert.equal(haySucio(), true)
  marcarSucio('usuarios-crear')
  marcarLimpio('acta')
  assert.equal(n, 0)
  marcarLimpio('usuarios-crear')
  assert.equal(n, 1)
  marcarLimpio('usuarios-crear')
  assert.equal(n, 1)
})
