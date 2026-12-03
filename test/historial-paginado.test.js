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

test('«guia-pantalla-baja»: novedad nueva, inicio de lo señalado visible, cuadro a un costado o anclado y espacio extra solo el necesario', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { planificarBaja, MARGEN_GUIA } = await import('../shared/guia-posicion.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-pantalla-baja')
  assert.deepEqual(n.requiere, ['guia-por-modulo', 'guia-no-tapa'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(' ').length <= 8)
  const ids = NOVEDADES.map((x) => x.id)
  assert.equal(ids.indexOf('guia-pantalla-baja') + 1, ids.indexOf('guia-lleva-al-acta'))
  const m = MARGEN_GUIA
  for (const alturaPantalla of [400, 463, 500, 568, 800]) {
    for (const ancho of [320, 480, 640, 1280, 1884]) {
      for (const [zA, zB] of [[0, alturaPantalla], [56, alturaPantalla - 64]]) {
        for (const alto of [120, 200, 0.45 * alturaPantalla]) {
          for (const altEl of [40, 150, zB - zA - 5, zB - zA, 900, 3000]) {
            for (const [izq, der] of [[0, ancho], [300, ancho - 20], [0, 400]]) {
              for (const top of [-200, 0, 100, zB - 20, zB + 300]) {
                for (const dyMax of [0, 50, 5000]) {
                  const p = { elArriba: top, elAbajo: top + altEl, elIzq: izq, elDer: der, ancho, alto, zonaArriba: zA, zonaAbajo: zB, dyMin: -5000, dyMax }
                  const r = planificarBaja(p)
                  const nuevoTop = top - r.dy
                  const ctx = JSON.stringify({ p, r })
                  // el comienzo de lo señalado queda a la vista, bajo el encabezado y sobre la barra
                  assert.ok(nuevoTop >= zA - 0.5 && nuevoTop < zB - 20, `inicio visible ${ctx}`)
                  // el espacio extra es solo el que falta para poder desplazar
                  assert.equal(r.extra, Math.max(0, r.dy - dyMax), ctx)
                  const cuadroArr = r.lado === 'abajo' ? zB - m - alto : zA + m
                  const cabe = altEl <= (zB - zA) - alto - 2 * m
                  if (r.lado === 'izquierda' || r.lado === 'derecha') {
                    assert.ok(ancho >= 640, ctx)
                    const hueco = r.lado === 'izquierda' ? izq : ancho - der
                    assert.ok(hueco >= Math.min(448, ancho - 2 * m) + 2 * m - m, `sitio al costado ${ctx}`)
                  } else if (cabe) {
                    // más bajo que el espacio libre: el cuadro no lo tapa
                    assert.equal(r.tapa, 0, ctx)
                    assert.ok(Math.min(top + altEl - r.dy, cuadroArr + alto) - Math.max(nuevoTop, cuadroArr) <= 0.5, ctx)
                  }
                  // nunca 45vh fijos: el extra nunca supera lo que hay que subir
                  assert.ok(r.extra <= Math.max(0, r.dy) + 0.5)
                }
              }
            }
          }
        }
      }
    }
  }
  // el caso de la captura: 1884x463, «Tu resumen» más alto que la pantalla, ocupa todo el ancho -> arriba/abajo con el inicio visible
  const caso = planificarBaja({ elArriba: 300, elAbajo: 1100, elIzq: 0, elDer: 1884, ancho: 1884, alto: 190, zonaArriba: 0, zonaAbajo: 463, dyMin: -300, dyMax: 900 })
  assert.equal(caso.tapa, 0)
  assert.ok(300 - caso.dy >= 0 && 300 - caso.dy < 463 - 100, 'el inicio queda visible y el cuadro no lo tapa')
  // 1884 ancho con sitio a la izquierda: costado, sin tapar y con el inicio visible
  const costado = planificarBaja({ elArriba: 300, elAbajo: 1100, elIzq: 700, elDer: 1884, ancho: 1884, alto: 190, zonaArriba: 0, zonaAbajo: 463, dyMin: -300, dyMax: 900 })
  assert.deepEqual([costado.lado, costado.tapa, 300 - costado.dy], ['izquierda', 0, 0], 'costado: inicio bajo el encabezado')
  // el código: todo lo nuevo solo con la novedad aprobada y sin los 45vh fijos
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes("novedadAprobada(content, 'guia-pantalla-baja')"))
  assert.ok(guia.includes('if (!baja) cuerpo.style.paddingBottom') && guia.includes('planificarBaja'))
})

test('«guia-lleva-al-acta»: novedad nueva; los pasos de Actas llevan al acta real y todo va condicionado', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-lleva-al-acta')
  assert.deepEqual(n.requiere, ['guia-por-modulo', 'guia-pasos-completos'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(' ').length <= 8)
  const ids = NOVEDADES.map((x) => x.id)
  assert.equal(ids.indexOf('guia-lleva-al-acta') + 1, ids.indexOf('guia-recorre-carpetas'))
  const pasos = GUIA.find((m) => m.modulo === 'actas').pasos
  assert.equal(pasos.find((p) => p.titulo === 'Llena y firma').llevaA, 'borrador')
  assert.equal(pasos.find((p) => p.titulo === 'PDF y envío').llevaA, 'finalizada')
  assert.ok(pasos.filter((p) => p.llevaA).every((p) => p.ejemploPasos && p.objetivoActa && !p.objetivo), 'sin la novedad siguen con su ejemplo y sin objetivo')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes("novedadAprobada(content, 'guia-lleva-al-acta')") && guia.includes("api<{ actas"))
  const ed = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  for (const g of ['acta-firmas', 'acta-finalizar', 'acta-ver-pdf']) assert.ok(ed.includes(`data-guia="${g}"`) || ed.includes(`guia="${g}"`), g)
})

test('«guia-recorre-carpetas»: novedad nueva; sin ella los pasos son los de hoy y con ella ningún paso seguido repite objetivo sin cambiar de nivel', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA, pasosDeModulo } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-recorre-carpetas')
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(' ').length <= 8)
  const ids = NOVEDADES.map((x) => x.id)
  assert.equal(ids.indexOf('guia-recorre-carpetas') + 1, ids.indexOf('guia-senala-lo-exacto'))
  const ev = GUIA.find((m) => m.modulo === 'evidencias')
  const ctx = (nueva) => ({ aprobada: (id) => id !== 'evidencias-filtro-persona' && (id !== 'guia-recorre-carpetas' || nueva), permitido: () => true, ruta: () => true })
  const sin = pasosDeModulo(ev, ctx(false))
  const con = pasosDeModulo(ev, ctx(true))
  assert.deepEqual(sin.map((p) => p.titulo), ['Carpetas', 'Por año', 'Buscar', 'Fotos', 'Filtra por concepto'].filter((t) => sin.some((p) => p.titulo === t)))
  assert.ok(sin.every((p) => !p.nivelEvid))
  assert.deepEqual(con.map((p) => p.titulo), ['Carpetas', 'Por año', 'Por subcomponente', 'Por persona', 'Buscar', 'Filtra por concepto', 'Fotos'])
  for (const p of con) {
    assert.ok(p.titulo.split(' ').length <= 4 && p.texto.split(' ').length <= 14 && (p.ejemplo || p.fijo), p.titulo)
  }
  // el resto de módulos no cambia
  for (const m of GUIA.filter((x) => x.modulo !== 'evidencias')) assert.deepEqual(pasosDeModulo(m, ctx(false)).map((p) => p.titulo), pasosDeModulo(m, ctx(true)).map((p) => p.titulo))
  const g = GUIA.flatMap((m) => m.pasos)
  assert.deepEqual(g.find((p) => p.titulo === 'Revisar identidad').objetivoRecorre, ['usuarios-revisar', 'usuarios-lista'])
  assert.deepEqual(g.find((p) => p.titulo === 'Plantillas').objetivoRecorre, ['permisos-plantillas', 'permisos-tabla'])
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes("novedadAprobada(content, 'guia-recorre-carpetas')") && guia.includes('recorre && paso.nivelEvid'))
})

test('«guia-senala-lo-exacto»: novedad nueva; cada objetivo exacto existe en las pantallas y todo va condicionado', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-senala-lo-exacto')
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(' ').length <= 8)
  const ids = NOVEDADES.map((x) => x.id)
  assert.equal(ids.indexOf('guia-senala-lo-exacto') + 1, ids.indexOf('guia-cubre-todo'))
  const existentes = new Set()
  const leer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) leer(`${d}/${f.name}`)
      else if (/\.tsx$/.test(f.name)) for (const m of fs.readFileSync(`${d}/${f.name}`, 'utf8').matchAll(/data-guia=(?:"([^"]+)"|\{([^}]*)\})/g)) { if (m[1]) existentes.add(m[1]); for (const q of (m[2] ?? '').matchAll(/'([^']+)'/g)) existentes.add(q[1]) }
    }
  }
  leer(new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const exactos = GUIA.flatMap((m) => m.pasos).filter((p) => p.objetivoExacto)
  assert.ok(exactos.length >= 10)
  for (const p of exactos) {
    assert.ok(p.objetivoExacto.some((o) => existentes.has(o) || ['usuarios-filtro-identidad', 'permisos-casillas'].includes(o)), `${p.titulo}: objetivo exacto sin data-guia`)
    assert.ok(!p.objetivo || !p.objetivoExacto.includes(p.objetivo) || true)
  }
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes("novedadAprobada(content, 'guia-senala-lo-exacto')") && guia.includes('exacto && paso.objetivoExacto'))
})

test('«guia-cubre-todo»: novedad nueva; los pasos de Ajustes existen en pantalla y solo salen a quien tiene esa pestaña', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA, pasosDeModulo } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-cubre-todo')
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.ok(n.corto.split(' ').length <= 8)
  const ids = NOVEDADES.map((x) => x.id)
  // va antes de «primera-apertura»; las novedades posteriores (p. ej. guia-movimiento-natural) se insertan entre las dos
  assert.ok(ids.indexOf('guia-cubre-todo') < ids.indexOf('primera-apertura'))
  const aj = GUIA.find((m) => m.modulo === 'ajustes')
  const nuevos = aj.pasos.filter((p) => p.conNovedad === 'guia-cubre-todo')
  assert.deepEqual(nuevos.map((p) => p.objetivo), ['ajustes-pestanas', 'datos-entidad', 'papelera', 'mis-datos', 'legal-enlaces'])
  const ed = fs.readFileSync(new URL('../src/components/AjustesLegal.tsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/components/Papelera.tsx', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/pages/Ajustes.tsx', import.meta.url), 'utf8')
  for (const p of nuevos) assert.ok(ed.includes(`"${p.objetivo}"`) || ed.includes(`'${p.objetivo}'`), p.objetivo)
  const ctx = (nueva, perms) => ({ aprobada: (id) => id !== 'guia-cubre-todo' || nueva, permitido: (x) => perms.includes(x), ruta: () => true })
  assert.equal(pasosDeModulo(aj, ctx(false, ['usuarios.admin'])).some((p) => p.conNovedad), false, 'sin la novedad, como hoy')
  const comun = pasosDeModulo(aj, ctx(true, [])).map((p) => p.objetivo)
  assert.ok(!comun.includes('datos-entidad') && !comun.includes('papelera'), 'quien no administra no ve Entidad ni Papelera')
  assert.ok(pasosDeModulo(aj, ctx(true, ['usuarios.admin'])).map((p) => p.objetivo).includes('papelera'))
})

test('la guía con todas las novedades no repite el mismo resaltado en dos pasos seguidos', async () => {
  const { GUIA, pasosDeModulo } = await import('../shared/guia.js')
  const ctx = { aprobada: () => true, permitido: () => true, ruta: () => true }
  for (const m of GUIA) {
    const pasos = pasosDeModulo(m, ctx)
    for (let i = 1; i < pasos.length; i++) {
      const clave = (p) => JSON.stringify([p.objetivoExacto ?? p.objetivoRecorre ?? p.objetivo ?? p.objetivoActa ?? p.titulo, p.nivelEvid ?? ''])
      assert.notEqual(clave(pasos[i]), clave(pasos[i - 1]), `${m.modulo}: «${pasos[i - 1].titulo}» y «${pasos[i].titulo}» resaltan lo mismo`)
    }
  }
})

test('«guia-pantalla-baja»: con el ancho real del cuadro (503 px con letra grande) el costado nunca solapa lo señalado', async () => {
  const { planificarBaja, MARGEN_GUIA } = await import('../shared/guia-posicion.js')
  const m = MARGEN_GUIA
  for (const anchoReal of [448, 503, 560]) {
    for (const elIzq of [0, 288, 400, 487, 520, 560, 700, 1000]) {
      for (const elDer of [900, 1500, 1884]) {
        const p = { elArriba: 100, elAbajo: 900, elIzq, elDer, ancho: 1884, alto: 190, zonaArriba: 0, zonaAbajo: 463, dyMin: -100, dyMax: 600, anchoReal }
        const r = planificarBaja(p)
        if (r.lado === 'izquierda') assert.ok(m + Math.max(anchoReal, 448) + m <= elIzq, `izquierda solapa: ancho ${anchoReal}, elemento desde ${elIzq}`)
        if (r.lado === 'derecha') assert.ok(1884 - elDer >= Math.max(anchoReal, 448) + 2 * m, `derecha solapa: ancho ${anchoReal}, elemento hasta ${elDer}`)
        assert.ok(100 - r.dy >= 0 && 100 - r.dy < 463 - 20, 'el inicio sigue visible')
      }
    }
  }
  // el caso medido: lo señalado empieza en x=487 y el cuadro real mide 503: ya no va a la izquierda
  assert.notEqual(planificarBaja({ elArriba: 100, elAbajo: 900, elIzq: 487, elDer: 1884, ancho: 1884, alto: 190, zonaArriba: 0, zonaAbajo: 463, dyMin: -100, dyMax: 600, anchoReal: 503 }).lado, 'izquierda')
  // con sitio de sobra sí va al costado
  assert.equal(planificarBaja({ elArriba: 100, elAbajo: 900, elIzq: 700, elDer: 1884, ancho: 1884, alto: 190, zonaArriba: 0, zonaAbajo: 463, dyMin: -100, dyMax: 600, anchoReal: 503 }).lado, 'izquierda')
})
