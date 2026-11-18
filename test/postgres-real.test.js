import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { before, test } from 'node:test'

// Pruebas contra una base PostgreSQL REAL (las corre el job «postgres» de CI con DATABASE_URL de un servicio efímero; nunca contra producción).
// Sin DATABASE_URL se saltan limpiamente (`npm test` sigue en modo archivo). PRUEBA_ARCHIVO=1 corre el mismo escenario en modo archivo para validarlo en local.
// SOLO datos inventados (cédulas 1000xxxxxx, contratos 2026077xxx, @example.com).
const conPg = Boolean(process.env.DATABASE_URL) && !process.env.PRUEBA_ARCHIVO
const saltar = !conPg && !process.env.PRUEBA_ARCHIVO ? 'sin DATABASE_URL: se corre en CI con un servicio PostgreSQL' : false
if (process.env.PRUEBA_ARCHIVO) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgreal-'))
  Object.assign(process.env, { DATABASE_URL: '', STATE_FILE: path.join(dir, 'estado.json'), DATOS_FILE: path.join(dir, 'datos.json') })
}
Object.assign(process.env, { DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro', JWT_SECRET: 'x'.repeat(40), ARCHIVOS_KEY: 'k'.repeat(40), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Admin-1234', DATABASE_SSL: 'off' })

let datosJs
let elim
let store
const T = {}
const sufijo = String(Date.now()).slice(-5)

before(async () => {
  if (saltar) return
  const { ensureReady } = await import('../server/src/app.js')
  datosJs = await import('../server/src/datos.js')
  elim = await import('../server/src/datosEliminar.js')
  store = await import('../server/src/store.js')
  await ensureReady()
  T.admin = await datosJs.crearUsuario({ usuario: `admin${sufijo}`, nombre: 'Admin Prueba', rol: 'admin', permisos: [], hash: 'x' })
  T.comp = await datosJs.crearComponente({ nombre: `Componente ${sufijo}`, sigla: `P${sufijo}` })
})

async function contrato(k) {
  const numero = `2026077${sufijo}${k}`
  const cedula = `1000${sufijo}${k}`
  const r = await datosJs.crearContratoConCuenta({
    numero,
    ficha: { numeroContrato: numero, numeroDocumento: cedula, nombres: 'Prueba', apellidos: 'Inventada', valorTotal: 6000000 },
    obligaciones: [],
    componenteId: T.comp.id,
    cargadoPor: T.admin.id,
    usuario: cedula,
    nombre: 'Prueba Inventada',
    hash: 'x',
  })
  assert.equal(r.estado, 'creado')
  const g = await datosJs.guardarActaDeContrato({
    contratoId: r.contrato.id,
    acta: { numeroActa: `AIC-${sufijo}${k}`, fechaInicio: '2026-01-01', fechaFin: '2026-06-30', fechaSuscripcion: '2026-01-01', anticipo: 0, impuestos: [], garantias: [], cronograma: [{ item: 1, fecha: '2026-02-01', desde: '2026-01-01', hasta: '2026-01-30', valor: 1000000, descripcion: 'Pago 1' }], supervisores: [] },
    cargadoPor: T.admin.id,
  })
  assert.equal(g.estado, 'creado')
  return { contratoId: r.contrato.id, userId: r.usuario.id, numero }
}

test('el esquema es idempotente: arrancar dos veces (un proceso nuevo contra la misma base) no falla ni cambia nada', { skip: saltar }, async () => {
  if (!conPg) return // en modo archivo no hay esquema
  const cuenta = async () => {
    const c = await store.pg()
    return (await c.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'public'")).rows[0].n
  }
  const antes = await cuenta()
  assert.ok(antes > 50, 'el esquema existe')
  // un proceso aparte arranca de cero contra la MISMA base: todas las sentencias CREATE/ALTER IF NOT EXISTS corren otra vez
  const { spawnSync } = await import('node:child_process')
  const code = "const { ensureReady } = await import('./server/src/app.js'); await ensureReady(); await ensureReady(); console.log('ok'); process.exit(0)"
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: path.join(import.meta.dirname, '..'), env: process.env, encoding: 'utf8' })
  assert.equal(r.stdout.trim(), 'ok', r.stderr)
  assert.equal(await cuenta(), antes, 'ninguna columna nueva ni perdida')
})

test('finalizar un acta: el consecutivo se gasta una vez y finalizar otra vez da 409', { skip: saltar }, async () => {
  const numerar = (s, a, c) => `SSD-${s}-${a}-${c}`
  const a = await datosJs.crearActa({ tipo: 'inspeccion', userId: T.admin.id, componenteId: T.comp.id, datos: { x: 1 } })
  const f = await datosJs.finalizarActa(a.id, { anio: 2026, numerar, datos: { x: 1, fin: true } })
  assert.equal(f.estado, 'finalizada')
  assert.ok(f.numero?.startsWith(`SSD-P${sufijo}-2026-`))
  await assert.rejects(datosJs.finalizarActa(a.id, { anio: 2026, numerar, datos: {} }), (e) => e.status === 409)
  const b = await datosJs.crearActa({ tipo: 'inspeccion', userId: T.admin.id, componenteId: T.comp.id, datos: {} })
  const g = await datosJs.finalizarActa(b.id, { anio: 2026, numerar, datos: {} })
  assert.notEqual(g.numero, f.numero, 'el consecutivo avanza')
})

test('cargar una adición: crea los pagos, mueve el fin del contrato y repetirla es idempotente', { skip: saltar }, async () => {
  const c = await contrato(1)
  const adicion = { numeroAdicion: 1, plazoMeses: 2, plazoDias: 0, valorAdicion: 2000000, rp2: { numero: '22', valor: 2000000 }, cdp: {}, fechaSuscripcion: '2026-06-20', supervisor: '' }
  const r = await datosJs.guardarAdicionDeContrato({ contratoId: c.contratoId, adicion, mensualidad: 1000000, rpActa: '11', cargadoPor: T.admin.id, hoy: '2026-06-21' })
  assert.equal(r.estado, 'creado', JSON.stringify(r))
  assert.equal(r.adicion.numeroAdicion, 1)
  assert.ok(r.contrato.fechaFin > '2026-06-30', 'el fin se corrió')
  const otra = await datosJs.guardarAdicionDeContrato({ contratoId: c.contratoId, adicion, mensualidad: 1000000, rpActa: '11', cargadoPor: T.admin.id, hoy: '2026-06-21' })
  assert.equal(otra.estado, 'ya-existia')
  assert.equal((await datosJs.adicionesDeContrato(c.contratoId)).length, 1)
})

test('eliminar y restaurar un acta: vuelve exactamente igual y restaurar dos veces es igual a una', { skip: saltar }, async () => {
  const a = await datosJs.crearActa({ tipo: 'inspeccion', userId: T.admin.id, componenteId: T.comp.id, datos: { y: 2 } })
  const previa = await elim.previaEliminar({ tipo: 'acta', id: a.id, por: T.admin.id })
  const e = await elim.eliminar({ tipo: 'acta', id: a.id, por: T.admin.id, confirmacion: previa.escribir, razon: 'prueba de CI' })
  assert.equal(e.ok, true)
  assert.equal((await elim.eliminar({ tipo: 'acta', id: a.id, por: T.admin.id, confirmacion: previa.escribir })).ya, true, 'eliminar dos veces = una')
  const r = await elim.restaurar({ tipo: 'acta', id: a.id })
  assert.equal(r.ok, true)
  assert.equal(r.ya, false)
  assert.equal((await elim.restaurar({ tipo: 'acta', id: a.id })).ya, true)
  assert.deepEqual((await datosJs.actaPorId(a.id)).datos, { y: 2 })
})
