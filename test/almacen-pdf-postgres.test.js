import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { before, test } from 'node:test'

// NOVEDAD:almacen-pdf-neutro — el almacén contra una base PostgreSQL REAL (la corre el job «postgres» de CI con DATABASE_URL de un servicio efímero; nunca contra producción).
// Sin DATABASE_URL se salta limpiamente. PRUEBA_ARCHIVO=1 corre el mismo escenario en modo archivo para validarlo en local. SOLO datos inventados.
const conPg = Boolean(process.env.DATABASE_URL) && !process.env.PRUEBA_ARCHIVO
const saltar = !conPg && !process.env.PRUEBA_ARCHIVO ? 'sin DATABASE_URL: se corre en CI con un servicio PostgreSQL' : false
if (process.env.PRUEBA_ARCHIVO) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfpg-'))
  Object.assign(process.env, { DATABASE_URL: '', STATE_FILE: path.join(dir, 'estado.json'), DATOS_FILE: path.join(dir, 'datos.json') })
}
Object.assign(process.env, { DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro', JWT_SECRET: 'x'.repeat(40), ARCHIVOS_KEY: 'k'.repeat(40), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Admin-1234', DATABASE_SSL: 'off' })

let al
let store
const sufijo = `${Date.now()}${Math.floor(Math.random() * 1000)}`
const pdf = (marca, relleno = 0) => Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /M (${marca} ${sufijo}) >>\nendobj\n`), crypto.randomBytes(relleno), Buffer.from('\n%%EOF\n')])

before(async () => {
  if (saltar) return
  const { ensureReady } = await import('../server/src/app.js')
  al = await import('../server/src/almacen.js')
  store = await import('../server/src/store.js')
  await ensureReady()
})

test('la tabla se crea una sola vez, es idempotente y trae las columnas del diseño', { skip: saltar }, async () => {
  await al.asegurarTablaPdf()
  await al.asegurarTablaPdf()
  const db = await store.pg()
  if (!db) return // modo archivo: no hay tabla
  const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'app_archivos_pdf'")).rows.map((r) => r.column_name)
  for (const c of ['id', 'tipo', 'referencia', 'contrato_id', 'nombre', 'tamano', 'sha256', 'subido_por', 'subido_en', 'version', 'reemplaza_id', 'componente_id']) assert.ok(cols.includes(c), c)
})

test('guardar y leer devuelven los mismos bytes (incluidos los que no son texto); el mismo PDF no se repite', { skip: saltar }, async () => {
  const ref = `pg-${sufijo}`
  const bytes = pdf('uno', 4096)
  const a = await al.guardar({ tipo: 'cdp', referencia: ref, nombre: 'cdp inventado.pdf', bytes, subidoPor: 1, componenteId: null })
  assert.equal(a.duplicado, false)
  assert.equal(a.version, 1)
  assert.equal(a.tamano, bytes.length)
  assert.equal(a.sha256, crypto.createHash('sha256').update(bytes).digest('hex'))
  const l = await al.leer(a.id)
  assert.deepEqual(l.bytes, bytes)
  assert.equal(await al.existe(a.id), true)
  assert.equal(await al.existe(a.id + 100000), false)
  assert.equal((await al.metadatos(a.id)).contenido, undefined) // los datos nunca traen los bytes
  const otra = await al.guardar({ tipo: 'cdp', referencia: ref, nombre: 'otra.pdf', bytes, subidoPor: 2 })
  assert.equal(otra.duplicado, true)
  assert.equal(otra.id, a.id)
})

test('versiones: reemplazar crea la siguiente y deja la anterior; dos reemplazos del mismo PDF no se bifurcan', { skip: saltar }, async () => {
  const ref = `ver-${sufijo}`
  const v1 = await al.guardar({ tipo: 'rp', referencia: ref, nombre: 'v1.pdf', bytes: pdf('v1', 512), subidoPor: 1 })
  const v2 = await al.guardar({ tipo: 'rp', referencia: ref, nombre: 'v2.pdf', bytes: pdf('v2', 512), subidoPor: 1, reemplazaId: v1.id })
  assert.equal(v2.version, 2)
  assert.equal(v2.reemplazaId, v1.id)
  await assert.rejects(() => al.guardar({ tipo: 'rp', referencia: ref, nombre: 'v3.pdf', bytes: pdf('v3', 512), subidoPor: 1, reemplazaId: v1.id }), (e) => e.status === 409 && e.code === 'YA_REEMPLAZADO')
  const todas = await al.versionesDe('rp', ref)
  assert.deepEqual(todas.map((x) => x.version), [2, 1])
  assert.deepEqual((await al.leer(v1.id)).bytes.subarray(0, 8), Buffer.from('%PDF-1.4'))
  await assert.rejects(() => al.guardar({ tipo: 'cdp', referencia: ref, nombre: 'x.pdf', bytes: pdf('x'), subidoPor: 1, reemplazaId: v1.id }), (e) => e.status === 400) // otra carga
})

test('rechazos: tope de 5 MB, no es PDF y tipo falso', { skip: saltar }, async () => {
  const { TOPE_PDF_BYTES } = await import('../shared/almacenPdf.js')
  await assert.rejects(() => al.guardar({ tipo: 'cdp', referencia: 'x', nombre: 'g.pdf', bytes: Buffer.concat([pdf('g'), Buffer.alloc(TOPE_PDF_BYTES)]), subidoPor: 1 }), (e) => e.status === 413 && /5 MB/.test(e.message))
  await assert.rejects(() => al.guardar({ tipo: 'cdp', referencia: 'x', nombre: 'h.pdf', bytes: Buffer.from('no soy un pdf'), subidoPor: 1 }), (e) => e.status === 400)
  await assert.rejects(() => al.guardar({ tipo: 'foto', referencia: 'x', nombre: 'h.pdf', bytes: pdf('f'), subidoPor: 1 }), (e) => e.status === 400)
})

test('dos primeras cargas a la vez (y arranques simultáneos de la migración) no dejan dos «versión 1» ni chocan', { skip: saltar }, async () => {
  const ref = `conc-${sufijo}`
  const ev = (n) => ({ userId: 1, nombre: 'Persona n.º 1', rol: 'admin', componenteId: null, objetivo: null, objetivoComponenteId: null, modulo: 'Contratos', accion: `prueba v${n.version} ${sufijo}`, detalle: {}, metodo: 'POST', ruta: '/archivos-pdf', ip: '' })
  const r = await Promise.all([1, 2, 3].map((i) => al.guardar({ tipo: 'cdp', referencia: ref, nombre: `c${i}.pdf`, bytes: pdf(`c${i}`, 64), subidoPor: 1, evento: ev })))
  assert.deepEqual(r.map((x) => x.version).sort(), [1, 2, 3])
  assert.equal((await al.versionesDe('cdp', ref)).length, 3)
  // varias migraciones a la vez: ninguna falla
  await Promise.all([1, 2, 3, 4].map(() => al.asegurarTablaPdf()))
  const db = await store.pg()
  if (!db) return
  const hist = (await db.query('SELECT nombre FROM app_historial WHERE accion LIKE $1', [`prueba v%${sufijo}`])).rows
  assert.equal(hist.length, 3) // la constancia quedó con cada versión
  assert.ok(hist.every((x) => x.nombre === 'Persona n.º 1'))
  await assert.rejects(() => db.query("INSERT INTO app_archivos_pdf (tipo, referencia, nombre, tamano, sha256, subido_por, version) VALUES ('cdp', $1, 'x', 1, 'zz', 1, 1)", [ref]), (e) => e.code === '23505') // restricción única (tipo, referencia, version)
})

test('un PDF se guarda UNA vez: el mismo contenido desde otras referencias (y a la vez) es un solo blob', { skip: saltar }, async () => {
  const bytes = pdf('compartido', 256)
  const sha = crypto.createHash('sha256').update(bytes).digest('hex')
  const refs = [1, 2, 3, 4, 5].map((i) => `blob-${sufijo}-${i}`)
  const r = await Promise.all(refs.map((ref) => al.guardar({ tipo: 'cdp', referencia: ref, nombre: 'cdp.pdf', bytes, subidoPor: 1 })))
  assert.equal(new Set(r.map((x) => x.id)).size, 5) // cinco referencias
  assert.ok(r.every((x) => x.duplicado === false && x.version === 1))
  for (const x of r) assert.deepEqual((await al.leer(x.id)).bytes, bytes)
  const db = await store.pg()
  if (!db) return
  assert.equal(Number((await db.query('SELECT count(*) FROM app_archivos_blobs WHERE sha256 = $1', [sha])).rows[0].count), 1)
  assert.equal(Number((await db.query('SELECT count(*) FROM app_archivos_pdf WHERE sha256 = $1', [sha])).rows[0].count), 5)
  const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'app_archivos_pdf'")).rows.map((x) => x.column_name)
  assert.ok(!cols.includes('contenido')) // los bytes viven solo en la tabla de blobs
  const v = await al.guardar({ tipo: 'cdp', referencia: refs[0], nombre: 'cdp2.pdf', bytes: pdf('nueva-version', 64), subidoPor: 1 })
  assert.equal(v.version, 2)
  assert.equal((await al.pdfDeCdp(refs[0])).id, v.id) // la versión vigente para todos; la anterior se conserva
  assert.equal((await al.versionesDe('cdp', refs[0])).length, 2)
})
