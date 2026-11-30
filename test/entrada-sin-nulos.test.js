import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { test } from 'node:test'
import { diaCO } from '../shared/fechaActa.js'
import { crearCola } from '../shared/sinSenalActas.js'
import { banco } from './fixtures/banco.js'

// Novedad «entrada-sin-nulos». Archivos temporales; nunca la base real.
const T = banco('sinnulos')
const NULO = String.fromCharCode(0)
const actas = () => T.enDisco().actas ?? []

test('detecta el nulo en textos y nombres de campo; lo muy anidado ni desborda ni se rechaza', async () => {
  const { textoNoValido } = await import('../server/src/entradaLimpia.js')
  assert.equal(textoNoValido({ a: ['bien', { b: 'también' }], n: 3, v: null }), false)
  assert.equal(textoNoValido({ a: [{ b: `x${NULO}y` }] }), true)
  assert.equal(textoNoValido({ [`k${NULO}`]: 1 }), true)
  let hondo = 'fin'
  for (let i = 0; i < 100000; i++) hondo = [hondo]
  assert.equal(textoNoValido(hondo), false)
  let hondoMalo = `x${NULO}`
  for (let i = 0; i < 100000; i++) hondoMalo = { a: hondoMalo }
  assert.equal(textoNoValido(hondoMalo), true)
  assert.equal(textoNoValido(Array.from({ length: 600000 }, () => 1)), false)
})

test('sin aprobar no cambia nada', async () => {
  const r = await T.call('POST', '/session', { body: { usuario: `nadie${NULO}`, clave: 'x' } })
  assert.notEqual(r.data.code, 'TEXTO_INVALIDO')
  // ni con la clave del Centro
  const k = await T.call('POST', '/session', { body: { usuario: `nadie${NULO}`, clave: 'x' }, headers: { 'x-dev-key': process.env.DEV_KEY } })
  assert.notEqual(k.data.code, 'TEXTO_INVALIDO')
})

test('aprobada: 400 «Texto no válido» en cuerpo, consulta y ruta', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  assert.equal(NOVEDADES.find((x) => x.id === 'entrada-sin-nulos').interna, true)
  assert.equal((await T.aprobar({ 'entrada-sin-nulos': true })).status, 200)
  for (const [m, p, body] of [['POST', '/session', { usuario: `a${NULO}`, clave: 'x' }], ['GET', '/historial?q=a%00b'], ['GET', '/actas/1%00']]) {
    const r = await T.call(m, p, { token: T.admin, body })
    assert.equal(r.status, 400, p)
    assert.deepEqual(r.data, { error: 'Texto no válido', code: 'TEXTO_INVALIDO' })
  }
  assert.equal((await T.call('GET', '/actas', { token: T.uno })).status, 200)
  // JSON válido muy anidado, sin nulos: se entra normal
  let extra = 1
  for (let i = 0; i < 1000; i++) extra = [extra]
  const hondo = await T.call('POST', '/session', { body: { usuario: 'prueba.uno', clave: 'Prueba-1234', extra } })
  assert.equal(hondo.status, 200, JSON.stringify(hondo.data))
})

test('subida sin señal: el rechazo muestra el motivo y no borra lo del celular', async () => {
  await T.aprobar({ 'app-abrir-archivos': true, 'sin-senal-lectura': true, 'sin-senal-actas': true })
  const { sellar } = await import('../server/src/selloHora.js')
  const antes = actas().length
  const creadoEn = new Date(Date.now() - 3600000).toISOString()
  const guardados = new Map()
  const cola = crearCola({
    almacen: { listar: async () => [...guardados.values()], leer: async (id) => guardados.get(id), poner: async (p) => guardados.set(p.id, p), quitar: async (id) => guardados.delete(id) },
    enviar: async (cuerpo) => {
      const r = await T.call('POST', '/actas/sin-senal', { token: T.uno, body: cuerpo })
      if (r.status !== 200) throw Object.assign(new Error(r.data.error), { status: r.status, code: r.data.code })
      return r.data
    },
  })
  const p = await cola.crear(T.unoId, { id: crypto.randomUUID(), tipo: 'diligencia-ivc', formulario: 'Diligencia', subcomponenteId: null, creado: creadoEn, sello: sellar(T.unoId, Date.now() - 4000000), datos: { ...T.DATOS(), fecha: diaCO(creadoEn), desarrollo: `con nulo ${NULO}` } })
  assert.equal(await cola.subir(T.unoId, 'x'), 'bien')
  const q = await cola.leer(T.unoId, p.id)
  assert.equal(q.estado, 'rechazada')
  assert.equal(q.motivo, 'Texto no válido')
  assert.ok(q.datos.desarrollo.startsWith('con nulo'))
  assert.equal(actas().length, antes)
})
