import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { unaPorCuenta } from '../shared/unaPorCuenta.js'

// Novedad «sin-senal-formatos»: la lista de formatos se vuelve a pedir hasta tenerla. Sin ella, todo como antes.
process.env.DATABASE_URL = ''
const leer = (f) => fs.readFileSync(f, 'utf8')

test('registro y guía: solo Android, un paso en «+ Nueva acta»', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'sin-senal-formatos')
  assert.ok(n.soloAndroid && !n.interna && n.pasos.length === 1)
  assert.deepEqual(n.requiere, ['sin-senal-actas'])
  assert.ok(n.corto.split(' ').length <= 8)
  assert.equal(novedadAprobada({}, n.id), false)
  assert.ok(leer('src/pages/ActasDigitales.tsx').includes('data-guia="actas-nueva"'))
  for (const g of [GUIA, GUIA_ORDENADA]) {
    const m = g.find((x) => x.modulo === 'actas')
    const ve = (si) => pasosDeModulo(m, { aprobada: (id) => (id === n.id ? si : true), permitido: () => true, ruta: () => true }).filter((p) => p.novedad === n.id).length
    assert.equal(ve(true), 1)
    assert.equal(ve(false), 0)
  }
})

test('el panel reintenta con la señal, la red y al tocar «+ Nueva acta»; sin la novedad pide una sola vez', () => {
  const s = leer('src/pages/ActasDigitales.tsx')
  assert.match(s, /useNovedad\('sin-senal-formatos'\) && formatosVuelven/)
  assert.match(s, /const reintento = conReintento \? `\$\{vuelta\}\|\$\{red\}\|\$\{intento\}` : ''/)
  assert.match(s, /if \(cargados\.current\) return/)
  assert.match(s, /addEventListener\('online'/)
  assert.match(s, /setElegir\(true\); setToques/)
})

test('la precarga pide primero los formatos, antes de mirar si ya hay otra corriendo', () => {
  const s = leer('src/lib/precarga.ts')
  assert.match(s, /novedadAprobada\(content, 'sin-senal-formatos'\)/)
  assert.ok(s.indexOf('await asegurarFormatos(usuario.id)') > 0 && s.indexOf('await asegurarFormatos(usuario.id)') < s.indexOf('if (corriendo) return'))
  assert.ok(s.indexOf('await traer(FORMATOS)') < s.indexOf("('/actas')"))
  assert.match(s, /await motor\.fechaCopia\(FORMATOS\)/)
  assert.match(s, /if \(!formatosPrimero\) await traer\('\/actas\/formularios'\)/)
})

// el motor real: tras perder la señal, la siguiente respuesta avisa la «vuelta», que es cuando la precarga lo intenta de nuevo
test('el motor avisa cada vez que vuelve la señal y solo entonces quedan guardados los formatos', async () => {
  const { crearMotor } = await import('../shared/sinSenal.js')
  const m = new Map()
  const motor = crearMotor({ respaldo: { leer: async (k) => m.get(k), poner: async (e) => m.set(e.clave, e), quitar: async (k) => m.delete(k), listar: async () => [...m.values()], vaciar: async () => m.clear() }, huella: async (t) => t, esperas: { entreVueltas: 0 } })
  await motor.guardarSesion({ id: 1 }, 't', Date.now())
  let vueltas = 0
  motor.alVolver(() => vueltas++)
  const falla = async () => {
    throw Object.assign(new Error('x'), { status: 0 })
  }
  for (const n of [1, 2]) {
    await assert.rejects(motor.pedir('/actas/formularios', 't', falla))
    await motor.pedir('/avisos', 't', async () => ({}))
    await new Promise((ok) => setTimeout(ok, 5))
    assert.equal(vueltas, n)
  }
  assert.equal(await motor.fechaCopia('/actas/formularios'), null)
  await motor.pedir('/actas/formularios', 't', async () => ({ formularios: [] }))
  assert.ok(await motor.fechaCopia('/actas/formularios'))
})

// 7) la descarga en camino de una cuenta (o de antes de borrar las copias) no le sirve a otra
test('la descarga en camino se comparte solo dentro de la misma cuenta y generación', async () => {
  const una = unaPorCuenta()
  const llegan = []
  const tarea = (nombre) => () => new Promise((ok) => llegan.push(() => ok(nombre)))
  const a = una('1|0', tarea('A'))
  assert.equal(una('1|0', tarea('A bis')), a)
  const b = una('2|1', tarea('B'))
  assert.notEqual(a, b)
  llegan[0]() // termina la de A: no suelta la de B
  assert.equal(await a, 'A')
  assert.equal(una('2|1', tarea('B bis')), b)
  llegan[1]()
  assert.equal(await b, 'B')
  const otra = una('2|1', tarea('B de nuevo'))
  assert.notEqual(otra, b)
  llegan[2]()
  assert.equal(await otra, 'B de nuevo')
  assert.match(leer('src/lib/precarga.ts'), /trayendo\(`\$\{cuenta\}\|\$\{motor\.generacion\(\)\}`/)
})
