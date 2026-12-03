import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

// NOVEDAD:arranque-recuperable (interna del proveedor) — un fallo del arranque NO se queda guardado. Sin base real: la «caída» es un puerto cerrado (ECONNREFUSED).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arranque-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  DATABASE_URL: 'postgres://nadie:nada@127.0.0.1:1/nada', // nada escucha en el puerto 1
  DATABASE_SSL: 'off',
  ARRANQUE_ESPERA_MS: '300',
})

test('la novedad está registrada: interna, sin guía, entre autoguardado-reintento y primera-apertura', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((n) => n.id)
  const i = ids.indexOf('arranque-recuperable')
  assert.ok(i > 0)
  assert.equal(ids[i - 1], 'autoguardado-reintento')
  assert.equal(ids[i + 1], 'almacen-pdf-neutro') // las dos novedades del almacén de PDF van entre ella y «primera-apertura»
  assert.equal(ids[i + 20], 'primera-apertura')
  assert.equal(NOVEDADES[i].interna, true)
  assert.ok(!NOVEDADES[i].pasos, 'sin guía')
})

test('store y datos: un fallo del arranque no queda guardado y el siguiente intento es una promesa nueva', async () => {
  const { ensureStoreReady } = await import('../server/src/store.js')
  const { ensureDatosReady } = await import('../server/src/datos.js')
  for (const f of [ensureStoreReady, ensureDatosReady]) {
    const p1 = f()
    p1.catch(() => {})
    await assert.rejects(p1)
    const p2 = f()
    p2.catch(() => {})
    assert.notEqual(p2, p1, 'no se reutiliza la promesa rechazada')
    await assert.rejects(p2)
  }
})

test('ensureReady: reintenta tras la espera, y dentro de ella responde el mismo error sin tocar la base', async () => {
  const { ensureReady } = await import('../server/src/app.js')
  const e1 = await ensureReady().then(() => null, (e) => e)
  assert.ok(e1, 'la primera falla')
  const e2 = await ensureReady().then(() => null, (e) => e)
  assert.equal(e2, e1, 'dentro de la espera: el mismo error, sin nuevo intento')
  await new Promise((r) => setTimeout(r, 400))
  const e3 = await ensureReady().then(() => null, (e) => e)
  assert.ok(e3 && e3 !== e1, 'pasada la espera: un intento nuevo (otro error, no el guardado)')
})

test('con todo bien (modo archivo) el arranque es el de siempre: una sola promesa, sin espera ni estado extra', async () => {
  const { spawnSync } = await import('node:child_process')
  const code = `
    process.env.DATABASE_URL = ''
    const { ensureStoreReady } = await import('./server/src/store.js')
    const { ensureDatosReady } = await import('./server/src/datos.js')
    const { ensureReady } = await import('./server/src/app.js')
    const a = ensureStoreReady(), b = ensureDatosReady(), c = ensureReady()
    await Promise.all([a, b, c])
    if (ensureStoreReady() !== a || ensureDatosReady() !== b || ensureReady() !== c) throw new Error('no reutiliza la promesa cumplida')
    console.log('ok')`
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, DATABASE_URL: '', STATE_FILE: path.join(dir, 'e2.json'), DATOS_FILE: path.join(dir, 'd2.json') }, encoding: 'utf8' })
  assert.equal(r.stdout.trim(), 'ok', r.stderr)
})
