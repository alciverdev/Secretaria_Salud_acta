import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// NOVEDAD:contratos-carga — lecturas de la configuración (Centro) por petición en requireAuth. SOLO datos inventados.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-contratos-lec-'))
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
let estadoNovedadCache
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, text, data }
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  ;({ estadoNovedadCache } = await import('../server/src/novedadCache.js'))
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: { 'usuarios-acceso': true } }, headers: DEV })
  assert.equal(r.status, 200, r.text)
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('requireAuth: el administrador general usa la lectura corta compartida (como mucho una lectura por ventana) y no una caché propia', async () => {
  const admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  assert.ok(admin)
  const antes = estadoNovedadCache.lecturas
  for (let i = 0; i < 20; i++) assert.equal((await call('GET', '/api/session', { token: admin })).status, 200)
  assert.ok(estadoNovedadCache.lecturas - antes <= 1, `lecturas de más: ${estadoNovedadCache.lecturas - antes}`)
  const auth = await import('../server/src/auth.js')
  assert.equal(auth.refrescarAprobado, undefined, 'no debe haber una segunda caché en auth.js')
})

test('requireAuth: el administrador de componente queda como siempre (lectura directa del Centro, sin caché) y los demás no leen nada', () => {
  const src = fs.readFileSync(new URL('../server/src/auth.js', import.meta.url), 'utf8')
  assert.match(src, /esAdminComponente\(u\)\s*\?\s*readContent\(\)/, 'el administrador de componente debe seguir leyendo el Centro directamente')
  assert.match(src, /contenidoCorto\(\)\s*:\s*Promise\.resolve\(\)/, 'los demás roles no leen nada extra')
  assert.doesNotMatch(src, /VIGENCIA_APROBADO_MS|aprobadoHasta/, 'no debe quedar la caché duplicada')
})
