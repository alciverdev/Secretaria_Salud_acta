import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { before, test } from 'node:test'

// NOVEDAD:cdp-rp-tablas — las tablas de CDP y RP contra una base PostgreSQL REAL (la corre el job «postgres» de CI con DATABASE_URL de un servicio efímero; nunca contra producción).
// Sin DATABASE_URL se salta limpiamente. PRUEBA_ARCHIVO=1 corre el mismo escenario en modo archivo para validarlo en local. SOLO datos inventados.
const conPg = Boolean(process.env.DATABASE_URL) && !process.env.PRUEBA_ARCHIVO
const saltar = !conPg && !process.env.PRUEBA_ARCHIVO ? 'sin DATABASE_URL: se corre en CI con un servicio PostgreSQL' : false
if (process.env.PRUEBA_ARCHIVO) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdprp-pg-'))
  Object.assign(process.env, { DATABASE_URL: '', STATE_FILE: path.join(dir, 'estado.json'), DATOS_FILE: path.join(dir, 'datos.json') })
}
Object.assign(process.env, { DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro', JWT_SECRET: 'x'.repeat(40), ARCHIVOS_KEY: 'k'.repeat(40), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Admin-1234', ...(process.env.PRUEBA_ARCHIVO ? { DATABASE_URL: '' } : {}) })

let cr
let store
const sufijo = String(Date.now()).slice(-9) // números únicos por corrida (la base de CI es efímera, pero así se puede repetir)
const num = (n) => `${n}${sufijo}`.slice(0, 12)

before(async () => {
  if (saltar) return
  const { ensureReady } = await import('../server/src/app.js')
  cr = await import('../server/src/cdpRp.js')
  store = await import('../server/src/store.js')
  await ensureReady()
})

test('las tablas se crean una sola vez, son idempotentes (dos veces seguidas) y traen las columnas del diseño', { skip: saltar }, async () => {
  await cr.asegurarTablasCdpRp()
  await cr.asegurarTablasCdpRp()
  const db = await store.pg()
  if (!db) return // modo archivo: no hay tablas
  const cols = async (t) => (await db.query('SELECT column_name FROM information_schema.columns WHERE table_name = $1', [t])).rows.map((r) => r.column_name)
  for (const c of ['id', 'numero', 'vigencia', 'fecha', 'valor', 'rubro', 'bpin', 'mga', 'cuipo', 'proyecto', 'concepto', 'origenes', 'avisos', 'cargado_por', 'componente_id', 'creado']) assert.ok((await cols('app_cdp')).includes(c), `app_cdp.${c}`)
  for (const c of ['cdp_id', 'contrato_id', 'origen', 'aviso']) assert.ok((await cols('app_cdp_contrato')).includes(c), `app_cdp_contrato.${c}`)
  for (const c of ['numero', 'fecha', 'valor', 'cdp_numero', 'tipo', 'programacion', 'reparto', 'codigos', 'origenes', 'avisos', 'contrato_id', 'origen', 'aviso']) assert.ok((await cols('app_rp')).includes(c), `app_rp.${c}`)
  // sin llaves foráneas: nada de lo existente queda bloqueado por estas tablas
  const fk = (await db.query("SELECT conname FROM pg_constraint WHERE contype = 'f' AND conrelid IN ('app_cdp'::regclass, 'app_cdp_contrato'::regclass, 'app_rp'::regclass)")).rows
  assert.equal(fk.length, 0)
})

test('el número es la llave: crear dos veces el mismo no duplica ni sobrescribe; dos creaciones a la vez dejan una sola fila', { skip: saltar }, async () => {
  const n = num('9')
  const datos = { numero: n, vigencia: '2026', fecha: '2026-01-20', valor: 1000, rubro: '2.3.2', bpin: '202600000000099', mga: '1999999', cuipo: '2.3.2.02', proyecto: '', concepto: '' }
  const [a, b] = await Promise.all([cr.crearCdp(datos, { cargadoPor: 1, origenes: { valor: 'documento' } }), cr.crearCdp({ ...datos, valor: 2000 }, { cargadoPor: 1 })])
  assert.deepEqual([a.estado, b.estado].sort(), ['creado', 'ya-existia'])
  const lista = (await cr.listarCdp()).filter((c) => c.numero === n)
  assert.equal(lista.length, 1)
  assert.equal(lista[0].contratos.length, 0) // sin asignar
  const rp = { numero: n, fecha: '2026-01-25', valor: 500, cdpNumero: n, tipo: 'inicial', programacion: [{ mes: 'enero', anio: 2026, valor: 500 }] }
  assert.equal((await cr.crearRp(rp, { cargadoPor: 1, codigos: { contratoNumero: '2026000000', nit: '1000000099' } })).estado, 'creado')
  assert.equal((await cr.crearRp(rp, { cargadoPor: 1 })).estado, 'ya-existia')
  const guardado = await cr.rpPorNumero(n)
  assert.equal(guardado.contratoId, null)
  assert.equal(guardado.codigos.nit, '1000000099')
  assert.equal(guardado.programacion[0].valor, 500)
  assert.equal((await cr.cdpPorNumero(`00${n}`))?.numero, n) // «0234» y «234» son el mismo número (la llave se compara sin ceros a la izquierda)
})

test('asignar sin contratos que lo citen no cambia nada y es idempotente; el catálogo trae lo ya confirmado', { skip: saltar }, async () => {
  const antes = await cr.asignar({ tipo: 'cdp', numero: num('9') })
  assert.deepEqual(antes, { cdps: 0, rps: 0 })
  assert.deepEqual(await cr.asignar({ tipo: 'cdp', numero: num('9') }), { cdps: 0, rps: 0 })
  const cat = await cr.catalogoConocido()
  assert.ok(cat.bpin.includes('202600000000099'))
  assert.ok(cat.cuipo.includes('2.3.2.02'))
})

test('recarga: un número que ya existe solo se completa en lo vacío (CDP y RP), sin sobrescribir; las diferencias se avisan', { skip: saltar }, async () => {
  const n = num('8')
  const base = { numero: n, vigencia: '', fecha: '2026-02-01', valor: 1000000, rubro: '', bpin: '', mga: '', cuipo: '', proyecto: '', concepto: '' }
  assert.equal((await cr.crearCdp(base, { cargadoPor: 1 })).estado, 'creado')
  const otra = await cr.crearCdp({ ...base, vigencia: '2026', fecha: '2026-03-09', valor: 999, bpin: '202600000000099' }, { cargadoPor: 1 })
  assert.equal(otra.estado, 'ya-existia')
  assert.deepEqual([...otra.completados].sort(), ['bpin', 'vigencia'])
  assert.deepEqual([...otra.diferencias].sort(), ['fecha', 'valor'])
  const c = await cr.cdpPorNumero(n)
  assert.equal(c.valor, 1000000)
  assert.equal(c.fecha, '2026-02-01')
  assert.equal(c.bpin, '202600000000099')
  assert.equal(c.origenes.bpin, 'documento')
  const rp = { numero: n, fecha: '2026-02-02', valor: 500, cdpNumero: n, tipo: '', programacion: [] }
  assert.equal((await cr.crearRp(rp, { cargadoPor: 1, codigos: { bpin: '202600000000099' } })).estado, 'creado')
  const r2 = await cr.crearRp({ ...rp, valor: 77, tipo: 'inicial', programacion: [{ mes: 'febrero', anio: 2026, valor: 500 }] }, { cargadoPor: 1, codigos: { bpin: 'OTRO', mga: '1999999' } })
  assert.equal(r2.estado, 'ya-existia')
  assert.ok(r2.completados.includes('tipo') && r2.completados.includes('programacion') && r2.completados.includes('codigos'))
  assert.deepEqual(r2.diferencias, ['valor'])
  const g = await cr.rpPorNumero(n)
  assert.equal(g.valor, 500)
  assert.equal(g.tipo, 'inicial')
  assert.equal(g.programacion.length, 1)
  assert.deepEqual(g.codigos, { bpin: '202600000000099', mga: '1999999' })
})
