import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Novedad «historial-paginado»: sin aprobarla el Historial responde como siempre (50 por página); aprobada, de 10 en 10 (máx. 100).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-histpag-'))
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
let u
let admin
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null }
}
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar({ 'usuarios-acceso': true, historial: true })
  admin = (await call('POST', '/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  // movimientos de sobra: 27 inicios de sesión
  for (let i = 0; i < 26; i++) await call('POST', '/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })
  await esperar(500)
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('sin aprobar «historial-paginado» el Historial responde como hoy: 50 por página, sin «paginas» y sin hacer caso a por_pagina', async () => {
  const r = (await call('GET', '/historial?por_pagina=5', { token: admin })).data
  assert.equal(r.porPagina, 50)
  assert.equal(r.paginas, undefined)
  assert.ok(r.total >= 27)
  assert.equal(r.movimientos.length, Math.min(50, r.total))
})

test('con la novedad: 10 por defecto, total/pagina/paginas, límites y filtros que se combinan con la paginación', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'historial-paginado')
  assert.ok(n.pasos.length && n.perm.length && n.corto.split(' ').length <= 8)
  await aprobar({ 'usuarios-acceso': true, historial: true, 'historial-paginado': true })
  const p1 = (await call('GET', '/historial', { token: admin })).data
  assert.equal(p1.porPagina, 10)
  assert.equal(p1.movimientos.length, 10)
  assert.equal(p1.pagina, 1)
  assert.equal(p1.paginas, Math.ceil(p1.total / 10))
  const p2 = (await call('GET', '/historial?pagina=2', { token: admin })).data
  assert.equal(p2.pagina, 2)
  assert.equal(p2.total, p1.total)
  assert.ok(!p2.movimientos.some((m) => p1.movimientos.some((x) => x.id === m.id)), 'las páginas no se repiten')
  // última página: lo que sobra; más allá: se ajusta a la última
  const ult = (await call('GET', `/historial?pagina=${p1.paginas}`, { token: admin })).data
  assert.equal(ult.movimientos.length, p1.total - 10 * (p1.paginas - 1))
  const pasada = (await call('GET', '/historial?pagina=999', { token: admin })).data
  assert.equal(pasada.pagina, p1.paginas)
  assert.equal(pasada.movimientos.length, ult.movimientos.length)
  assert.equal((await call('GET', '/historial?pagina=-3&por_pagina=abc', { token: admin })).data.pagina, 1)
  // por_pagina: respetado, máximo 100
  assert.equal((await call('GET', '/historial?por_pagina=5', { token: admin })).data.movimientos.length, 5)
  const grande = (await call('GET', '/historial?por_pagina=5000', { token: admin })).data
  assert.equal(grande.porPagina, 100)
  assert.equal(grande.movimientos.length, Math.min(100, grande.total))
  // filtros + paginación: el total es el filtrado
  const f = (await call('GET', '/historial?modulo=Sesi%C3%B3n&q=sesi%C3%B3n&por_pagina=10', { token: admin })).data
  assert.ok(f.total <= p1.total)
  assert.ok(f.movimientos.every((m) => m.modulo === 'Sesión'))
  assert.equal(f.paginas, Math.max(1, Math.ceil(f.total / 10)))
  const vacio = (await call('GET', '/historial?q=zzzz-no-existe&pagina=3', { token: admin })).data
  assert.equal(vacio.total, 0)
  assert.equal(vacio.pagina, 1)
  assert.equal(vacio.paginas, 1)
  assert.deepEqual(vacio.movimientos, [])
})

test('la guía de «historial-paginado»: el objetivo existe en la pantalla y, si no se pinta (pocos movimientos), el paso se salta (sin ejemplo que muestre)', async () => {
  const { GUIA } = await import('../shared/guia.js')
  const paso = GUIA.find((m) => m.modulo === 'historial').pasos.find((p) => p.novedad === 'historial-paginado')
  assert.equal(paso.objetivo, 'historial-paginas')
  assert.equal(paso.ejemplo, undefined, 'sin ejemplo: el motor salta el paso si el objetivo no está')
  const pantalla = fs.readFileSync(new URL('../src/pages/Historial.tsx', import.meta.url), 'utf8')
  assert.ok(pantalla.includes("'historial-paginas'"))
  assert.ok(/d\.total > d\.porPagina/.test(pantalla), 'la barra solo se pinta con más de una página')
  assert.ok(/paginado \? 'Página anterior del historial' : undefined/.test(pantalla), 'lo nuevo del marcado va condicionado a la novedad')
})

test('«guia-no-tapa»: novedad registrada y la lógica de lado y desplazamiento nunca deja el cuadro tapando lo señalado', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { planificar } = await import('../shared/guia-posicion.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-no-tapa')
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(/s+/).length <= 8)
  const cuadro = (p, lado, alto, zA, zB) => (lado === 'arriba' ? [zA + 12, zA + 12 + alto] : [zB - 12 - alto, zB - 12])
  const tapa = (p, r, dy) => {
    const [c1, c2] = cuadro(p, r.lado, p.alto, p.zonaArriba, p.zonaAbajo)
    return Math.max(0, Math.min(p.elAbajo - dy, c2) - Math.max(p.elArriba - dy, c1))
  }
  // 320x568 con encabezado de 56 y barra inferior de 64: zona 56..504; 1280x800 sin ellos: zona 0..800
  for (const [pantalla, zonaArriba, zonaAbajo] of [[568, 56, 504], [800, 0, 800], [844, 56, 780]]) {
    for (let top = -100; top < pantalla + 100; top += 17) {
      const p = { elArriba: top, elAbajo: top + 44, alto: 170, zonaArriba, zonaAbajo, dyMin: -2000, dyMax: 2000 }
      const r = planificar(p)
      assert.equal(r.tapa, 0, `tapa en ${pantalla} con top ${top}`)
      assert.equal(tapa(p, r, r.dy), 0)
      const e = { top: top - r.dy, bottom: top + 44 - r.dy }
      assert.ok(e.top >= zonaArriba - 0.5 && e.bottom <= zonaAbajo + 0.5, 'queda a la vista, fuera de encabezado y barra')
    }
  }
  // sin sitio para desplazar (elemento al fondo de la página, p. ej. los botones de página): el cuadro va arriba, sin desplazar
  const fondo = planificar({ elArriba: 419, elAbajo: 461, alto: 170, zonaArriba: 56, zonaAbajo: 504, dyMin: -300, dyMax: 0 })
  assert.deepEqual([fondo.lado, fondo.tapa], ['arriba', 0])
  // al principio de la página, arriba y sin poder bajar: el cuadro va abajo
  assert.equal(planificar({ elArriba: 70, elAbajo: 110, alto: 170, zonaArriba: 56, zonaAbajo: 504, dyMin: 0, dyMax: 900 }).lado, 'abajo')
  // el lado con más espacio libre gana aunque el elemento esté en la otra mitad
  assert.equal(planificar({ elArriba: 100, elAbajo: 340, alto: 170, zonaArriba: 56, zonaAbajo: 504, dyMin: 0, dyMax: 0 }).lado, 'abajo' )
  // más alto que el espacio libre: se ve su comienzo (su parte de arriba queda justo bajo el encabezado o bajo el cuadro)
  const alto = planificar({ elArriba: 300, elAbajo: 1500, alto: 170, zonaArriba: 56, zonaAbajo: 504, dyMin: -2000, dyMax: 2000 })
  assert.ok(300 - alto.dy >= 56 && 300 - alto.dy < 504 - 100, 'el inicio queda visible')
  // el código: condicionado a la novedad, con tope de alto, botones fuera del área que se desplaza, espacio al final y sin animación si se pide
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes("novedadAprobada(content, 'guia-no-tapa')"))
  assert.ok(guia.includes('max-h-[45vh]') && guia.includes('shrink-0') && guia.includes('prefers-reduced-motion') && guia.includes('paddingBottom'))
  assert.ok(guia.includes("conEjemplos ? 'max-h-[80vh] overflow-y-auto' : ''"), 'sin la novedad queda igual que hoy')
})
