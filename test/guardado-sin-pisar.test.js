import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { crearGuardado, recargarSeguro } from '../shared/guardadoSeguro.js'
import { crearRetencion, debeAvisarAlSalir } from '../shared/retenerRuta.js'
import { huellaDatos } from '../shared/sinSenalActas.js'
import { banco } from './fixtures/banco.js'

// Novedad «guardado-sin-pisar». Archivos temporales; nunca la base real.
const T = banco('guardado')
const leer = (f) => fs.readFileSync(f, 'utf8')

const nueva = async () => (await T.call('POST', '/actas', { token: T.uno, body: { tipo: 'diligencia-ivc' } })).data.acta
const guardar = (id, datos, bases) => T.call('PUT', `/actas/${id}`, { token: T.uno, body: { datos, ...(bases ? { bases } : {}) } })
const abrir = async (id) => (await T.call('GET', `/actas/${id}`, { token: T.uno })).data.acta
const con = (a, t) => ({ ...a, desarrollo: t })
const consecutivos = () => Object.values(T.enDisco().consecutivos ?? {}).reduce((s, n) => s + n, 0)

test('sin aprobar: gana el último, aunque lleguen las huellas', async () => {
  const a = await nueva()
  const vista = [await huellaDatos(a.datos)]
  assert.equal((await guardar(a.id, con(a.datos, 'equipo A'), vista)).status, 200)
  assert.equal((await guardar(a.id, con(a.datos, 'equipo B'), vista)).status, 200)
  assert.equal((await abrir(a.id)).datos.desarrollo, 'equipo B')
})

test('registro: exige lo suyo, con guía de un paso', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'guardado-sin-pisar')
  assert.deepEqual(n.requiere, ['actas-digitales', 'autoguardado-reintento'])
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivoActa, 'acta-autoguardado')
  assert.ok(n.corto.split(' ').length <= 8)
  assert.equal((await T.aprobar({ 'autoguardado-reintento': true, 'guardado-sin-pisar': true })).status, 200)
})

test('con ella: quien escribió sobre una versión vieja recibe 409 y no pisa nada', async () => {
  const a = await nueva()
  const vista = [await huellaDatos((await abrir(a.id)).datos)]
  assert.equal((await guardar(a.id, con(a.datos, 'equipo A'), vista)).status, 200)
  const r = await guardar(a.id, con(a.datos, 'equipo B'), vista)
  assert.equal(r.status, 409)
  assert.equal(r.data.code, 'ACTA_CAMBIO')
  assert.equal((await abrir(a.id)).datos.desarrollo, 'equipo A')
  // lo mismo que ya está guardado no es un cambio de otro (la respuesta se perdió)
  assert.equal((await guardar(a.id, con(a.datos, 'equipo A'), vista)).status, 200)
  // huellas hostiles: no valen como «sin huellas»
  assert.equal((await guardar(a.id, con(a.datos, 'otra'), ['x', 5, null])).status, 409)
  // una app anterior (sin huellas) sigue guardando
  assert.equal((await guardar(a.id, con(a.datos, 'app vieja'))).status, 200)
  assert.equal((await abrir(a.id)).datos.desarrollo, 'app vieja')
})

test('la fila del cliente: de a uno, y un reintento tras perder la respuesta no da falso conflicto', async () => {
  const a = await nueva()
  const g = crearGuardado()
  await g.cargada(a.id, (await abrir(a.id)).datos)
  let enCamino = 0
  let maximo = 0
  const enviar = (datos, { perder = false } = {}) =>
    g.guardar(a.id, datos, async (bases) => {
      maximo = Math.max(maximo, ++enCamino)
      const r = await guardar(a.id, datos, bases)
      enCamino--
      if (r.status !== 200) throw Object.assign(new Error(r.data.error), { status: r.status, code: r.data.code })
      if (perder) throw Object.assign(new Error('se perdió'), { status: 0 })
      return r.data
    })
  await Promise.all([enviar(con(a.datos, 'uno')), enviar(con(a.datos, 'dos')), enviar(con(a.datos, 'tres'))])
  assert.equal(maximo, 1)
  await assert.rejects(enviar(con(a.datos, 'cuatro'), { perder: true }))
  await enviar(con(a.datos, 'cuatro y más')) // el servidor tenía «cuatro», que fue nuestro
  assert.equal((await abrir(a.id)).datos.desarrollo, 'cuatro y más')
  // otro equipo cambia: ahora sí hay conflicto
  await guardar(a.id, con(a.datos, 'otro equipo'))
  await assert.rejects(enviar(con(a.datos, 'cinco')), { code: 'ACTA_CAMBIO' })
  assert.equal((await abrir(a.id)).datos.desarrollo, 'otro equipo')
  // recargar: se vuelve a poder
  g.olvidar(a.id)
  await g.cargada(a.id, (await abrir(a.id)).datos)
  await enviar(con(a.datos, 'seis'))
})

test('sin haber leído el acta no se mandan huellas (se guarda como siempre)', async () => {
  const g = crearGuardado()
  let visto = 'x'
  await g.guardar(1, { a: 1 }, async (bases) => ((visto = bases), { acta: { datos: { a: 1 } } }))
  assert.equal(visto, null)
  await g.guardar(1, { a: 2 }, async (bases) => ((visto = bases), { acta: null }))
  assert.deepEqual(visto, [await huellaDatos({ a: 1 }), await huellaDatos({ a: 2 })])
})

test('finalizar: con versión vieja no se finaliza ni se gasta número; al día, sí (con firmas)', async () => {
  const a = await nueva()
  const vieja = [await huellaDatos((await abrir(a.id)).datos)]
  await guardar(a.id, { ...T.DATOS(), desarrollo: 'lo de otro equipo' })
  const antes = consecutivos()
  const r = await T.call('POST', `/actas/${a.id}/finalizar`, { token: T.uno, body: { datos: T.DATOS(), bases: vieja } })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data.code, 'ACTA_CAMBIO')
  assert.equal(consecutivos(), antes)
  assert.equal((await abrir(a.id)).estado, 'borrador')
  const alDia = [await huellaDatos((await abrir(a.id)).datos)]
  const ok = await T.call('POST', `/actas/${a.id}/finalizar`, { token: T.uno, body: { datos: T.DATOS(), bases: alDia } })
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(consecutivos(), antes + 1)
})

test('con la fecha del día impuesta, lo leído sigue valiendo como base', async () => {
  await T.aprobar({ 'acta-fecha-del-dia': true })
  const a = await nueva()
  await guardar(a.id, { ...a.datos, fecha: '2020-01-01' })
  const leida = (await abrir(a.id)).datos
  assert.equal((await guardar(a.id, con(leida, 'con fecha'), [await huellaDatos(leida)])).status, 200)
})

test('pantallas: todo detrás de la bandera, aviso sin ventanas del navegador y botones de 44 px', () => {
  for (const f of ['src/pages/EditorActa.tsx', 'src/pages/v1/EditorActa.tsx']) {
    const s = leer(f)
    assert.match(s, /useNovedad\(ID_GUARDADO\)/)
    assert.match(s, /guardadoActa\.guardar\(id, lo,/)
    assert.match(s, /<ConflictoActa estado=\{conf\.recarga\} alRecargar=\{conf\.recargar\} alSeguir=\{conf\.seguir\} \/>/)
    // 1) recargando: ni se edita, ni se autoguarda, ni se finaliza; otra lectura no pisa lo escrito
    assert.match(s, /if \(conf\.quieto\.current\) return \/\/ NOVEDAD:guardado-sin-pisar: recargando/)
    assert.match(s, /if \(conf\.quieto\.current \|\| /)
    assert.match(s, /if \(conf\.hay\.current\) return/)
    assert.ok(!s.includes('guardadoActa.olvidar'), 'ninguna pantalla borra la base por su cuenta')
    // 4) encender o apagar con el acta abierta: el temporizador se rehace y lo no seguro también anota la base
    assert.match(s, /conflicto, SEGURO\]\)/)
    assert.match(s, /guardadoActa\.anotar\(id, /)
    assert.ok(!s.includes('alApagar'), 'apagar no deja nada pendiente de envío')
    // salir con cambios sin guardar
    assert.match(s, /useAvisoAlSalir\(\{ conflicto: SEGURO && conflicto/)
    assert.match(s, /<SalirSinGuardar alSeguir=\{salida\.seguir\} alSalir=\{salida\.salir\} \/>/)
  }
  const h = leer('src/lib/conflictoActa.ts')
  assert.match(h, /setAttribute\('inert', ''\)/)
  assert.match(h, /if \(!o\.activo && conflicto\) void recargar\(\)/)
  const d = leer('src/components/SalirSinGuardar.tsx')
  assert.ok(d.includes('Hay cambios sin guardar. ¿Salir de todos modos?') && d.includes('role="alertdialog"') && !/\b(alert|confirm|prompt)\(/.test(d))
  assert.equal(d.match(/<button/g).length, d.match(/min-h-\[44px\]/g).length)
  const c = leer('src/components/ConflictoActa.tsx')
  assert.ok(!/\b(alert|confirm|prompt)\(/.test(c))
  assert.equal(c.match(/<button/g).length, c.match(/min-h-\[44px\]/g).length)
})

// 1) «Sí, recargar»: nada cambia hasta que llega la lectura nueva, y si falla todo queda como estaba
test('recargar: lectura lenta, fallida o desde la copia del celular no cambia la base', async () => {
  const g = crearGuardado({ huella: async (x) => JSON.stringify(x) })
  await g.cargada(1, { v: 'vieja' })
  const bases = async () => {
    let b
    await assert.rejects(g.guardar(1, { v: 'mia' }, async (x) => { b = x; throw Object.assign(new Error('no'), { status: 409 }) }))
    return b
  }
  const antes = [JSON.stringify({ v: 'vieja' }), JSON.stringify({ v: 'mia' })]
  let llegar
  const lenta = recargarSeguro({ guardado: g, id: 1, leer: () => new Promise((ok) => (llegar = ok)) })
  await new Promise((ok) => setTimeout(ok, 10))
  assert.deepEqual(await bases(), antes)
  llegar({ acta: { datos: { v: 'nueva' } } })
  assert.equal((await lenta).acta.datos.v, 'nueva')
  assert.equal((await bases())[0], JSON.stringify({ v: 'nueva' }))
  await g.cargada(1, { v: 'vieja' })
  await assert.rejects(recargarSeguro({ guardado: g, id: 1, leer: async () => { throw new Error('sin señal') } }))
  await assert.rejects(recargarSeguro({ guardado: g, id: 1, leer: async () => ({ acta: { datos: { v: 'copia' } } }), vale: () => false }))
  assert.equal(await recargarSeguro({ guardado: g, id: 1, leer: async () => ({ acta: { datos: { v: 'tarde' } } }), sigue: () => false }), null)
  assert.deepEqual(await bases(), antes)
})

// 2) muchísimos fallos sin red no expulsan lo que el servidor sí guardó
test('tras más de 60 fallos sin red, el guardado que sí llegó al servidor sigue valiendo', async () => {
  const a = await nueva()
  const g = crearGuardado()
  await g.cargada(a.id, (await abrir(a.id)).datos)
  const sinRed = async () => { throw Object.assign(new Error('sin red'), { status: 0 }) }
  const enviar = (datos) => g.guardar(a.id, datos, async (bases) => {
    const r = await guardar(a.id, datos, bases)
    if (r.status !== 200) throw Object.assign(new Error(r.data.error), { status: r.status, code: r.data.code })
    return r.data
  })
  // este SÍ queda en el servidor, pero la respuesta se pierde
  await assert.rejects(g.guardar(a.id, con(a.datos, 'sí llegó'), async (bases) => { await guardar(a.id, con(a.datos, 'sí llegó'), bases); return sinRed() }))
  for (let i = 0; i < 130; i++) await assert.rejects(g.guardar(a.id, con(a.datos, 'sin red ' + i), sinRed))
  await enviar(con(a.datos, 'volvió la red'))
  assert.equal((await abrir(a.id)).datos.desarrollo, 'volvió la red')
  // y si lo que llegó fue lo ÚLTIMO confirmado, tampoco se pierde
  for (let i = 0; i < 70; i++) await assert.rejects(g.guardar(a.id, con(a.datos, 'otra vez ' + i), sinRed))
  await enviar(con(a.datos, 'al final'))
  assert.equal((await abrir(a.id)).datos.desarrollo, 'al final')
})

test('lo que el servidor rechazó no se recuerda; lo guardado sin la novedad sí queda como base', async () => {
  const g = crearGuardado({ huella: async (x) => JSON.stringify(x) })
  const ver = async () => {
    let b
    await g.guardar(2, { n: 'x' }, async (x) => ((b = x), { acta: null }))
    return b
  }
  await g.cargada(2, { n: 0 })
  await assert.rejects(g.guardar(2, { n: 'rechazado' }, async () => { throw Object.assign(new Error('no'), { status: 400 }) }))
  assert.ok(!(await ver()).includes(JSON.stringify({ n: 'rechazado' })))
  // 4) sin la novedad: el envío es el mismo (la misma promesa) y al encenderla ya se sabe sobre qué se escribe
  const envio = Promise.resolve({ acta: { datos: { n: 'apagada' } } })
  assert.equal(g.anotar(2, { n: 'apagada' }, envio), envio)
  await new Promise((ok) => setTimeout(ok, 5))
  assert.equal((await ver())[0], JSON.stringify({ n: 'apagada' }))
  const perdido = Promise.reject(Object.assign(new Error('red'), { status: 0 }))
  await assert.rejects(g.anotar(2, { n: 'quizá' }, perdido))
  assert.ok((await ver()).includes(JSON.stringify({ n: 'quizá' })))
})

test('salir del acta: se pregunta solo en la web, con el aviso y cambios sin guardar', () => {
  const si = { web: true, conflicto: true, guardado: 'rechazado' }
  assert.equal(debeAvisarAlSalir(si), true)
  assert.equal(debeAvisarAlSalir({ ...si, guardado: 'pendiente' }), true)
  for (const no of [{ web: false }, { conflicto: false }, { enTelefono: true }, { guardado: 'guardado' }, { guardado: 'listo' }]) assert.equal(debeAvisarAlSalir({ ...si, ...no }), false, JSON.stringify(no))

  const oyentes = new Map()
  const w = {
    location: { hash: '#/actas/7', pathname: '/', search: '' },
    history: { state: null, replaceState: (_s, _t, url) => (w.location.hash = url.slice(url.indexOf('#'))) },
    addEventListener: (e, f) => oyentes.set(e, f),
    removeEventListener: (e) => oyentes.delete(e),
  }
  const r = crearRetencion(() => w.location.hash.slice(1), () => w)
  assert.equal(r.actual(), '/actas/7')
  assert.equal(oyentes.size, 0) // sin retener, nada escucha
  let pedido
  const h = r.retener((d) => (pedido = d))
  w.location.hash = '#/inicio'
  assert.equal(r.actual(), '/actas/7') // la pantalla no cambia
  oyentes.get('hashchange')()
  assert.equal(pedido, '#/inicio')
  assert.equal(w.location.hash, '#/actas/7')
  const cierre = { preventDefault: () => (cierre.parado = true) }
  oyentes.get('beforeunload')(cierre)
  assert.ok(cierre.parado)
  h.salir(pedido)
  assert.equal(oyentes.size, 0)
  assert.equal(r.actual(), '/inicio')
})

/** El estado del aviso, con un React mínimo: sin navegador. */
function montarAviso(opciones) {
  const celdas = []
  let i = 0
  let efectos = []
  const react = {
    useState: (v) => {
      const k = i++
      celdas[k] ??= { v }
      return [celdas[k].v, (n) => (celdas[k].v = n)]
    },
    useRef: (v) => (celdas[i++] ??= { current: v }),
    useEffect: (f, deps) => {
      const k = i++
      if (!celdas[k] || deps.some((d, j) => d !== celdas[k].deps[j])) efectos.push(f)
      celdas[k] = { deps }
    },
  }
  const mod = {}
  const js = ts.transpileModule(leer('src/lib/conflictoActa.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const piezas = { react, '../../shared/guardadoSeguro.js': { recargarSeguro }, './guardadoActa.ts': { guardadoActa: crearGuardado() } }
  new Function('require', 'exports', js)((m) => piezas[m], mod)
  return () => {
    i = 0
    efectos = []
    const r = mod.useConflictoActa(opciones)
    efectos.forEach((f) => f())
    return r
  }
}

test('apagar con el aviso en pantalla: no se envía nada, se lee lo guardado; si no se puede leer, sigue sin guardarse', async () => {
  const turno = () => new Promise((ok) => setTimeout(ok, 10))
  for (const falla of [false, true]) {
    const puesto = []
    const leerlo = async () => {
      if (falla) throw new Error('sin señal')
      return { acta: { datos: { v: 'del otro equipo' } } }
    }
    const o = { id: 9, activo: true, leer: leerlo, aplicar: (d) => puesto.push(d.acta.datos.v) }
    const pintar = montarAviso(o)
    pintar().setConflicto(true)
    pintar()
    o.activo = false
    assert.equal(pintar().quieto.current, true) // mientras llega: ni se edita ni se finaliza
    assert.equal(pintar().conflicto, true) // y el autoguardado sigue frenado
    await turno()
    const luego = pintar()
    assert.deepEqual(puesto, falla ? [] : ['del otro equipo'])
    assert.equal(luego.conflicto, falla)
    assert.equal(luego.recarga, falla ? 'fallo' : 'no')
  }
})

test('sin la novedad, dos envíos solapados: la primera respuesta no borra la huella del segundo', async () => {
  const espera = () => new Promise((ok) => setTimeout(ok, 5))
  for (const alReves of [false, true]) {
    const g = crearGuardado({ huella: async (x) => JSON.stringify(x) })
    await g.cargada(3, { n: 0 })
    const llega = []
    const anotar = (n) => g.anotar(3, { n }, new Promise((ok) => llega.push(() => ok({ acta: { datos: { n } } }))))
    const dos = [anotar(1), anotar(2)]
    await espera()
    for (const k of alReves ? [1, 0] : [0, 1]) {
      llega[k]()
      await dos[k]
      await espera()
    }
    let bases
    await g.guardar(3, { n: 3 }, async (b) => ((bases = b), { acta: { datos: { n: 3 } } })) // al encender
    for (const n of [1, 2]) assert.ok(bases.includes(JSON.stringify({ n })), `${alReves}: ${bases}`)
    await g.guardar(3, { n: 4 }, async (b) => ((bases = b), { acta: null }))
    assert.deepEqual(bases, [JSON.stringify({ n: 3 }), JSON.stringify({ n: 4 })]) // ya sin nada en camino, se limpia
  }
})

/** Historial de navegador de mentira: entradas, posición, `go` y enlaces. */
function navegador(entradas) {
  const oyentes = new Map()
  const pila = [...entradas]
  let i = pila.length - 1
  const avisar = () => oyentes.get('hashchange')?.()
  return {
    pila,
    navigation: { get currentEntry() { return { index: i } } },
    location: {
      pathname: '/',
      search: '',
      get hash() { return pila[i] },
      set hash(h) {
        pila.splice(++i, pila.length, h)
        avisar()
      },
    },
    history: {
      state: null,
      go: (n) => {
        if (pila[i + n] === undefined) return
        i += n
        avisar()
      },
      replaceState: () => assert.fail('no se reemplaza ninguna entrada'),
    },
    addEventListener: (e, f) => oyentes.set(e, f),
    removeEventListener: (e) => oyentes.delete(e),
  }
}

test('«atrás» o un enlace en conflicto: el historial queda como estaba y salir no deja el acta detrás', () => {
  const montar = () => {
    const w = navegador(['#/inicio', '#/actas', '#/actas/7'])
    const r = crearRetencion(() => w.location.hash.slice(1), () => w)
    let pedido
    return { w, h: r.retener((d) => (pedido = d)), pedido: () => pedido }
  }
  const a = montar()
  for (let veces = 0; veces < 2; veces++) { // «Atrás», seguir aquí y «Atrás» otra vez
    a.w.history.go(-1)
    assert.equal(a.pedido(), '#/actas')
    assert.equal(a.w.location.hash, '#/actas/7')
    assert.deepEqual(a.w.pila, ['#/inicio', '#/actas', '#/actas/7'])
  }
  a.h.salir(a.pedido())
  assert.equal(a.w.location.hash, '#/actas')
  a.w.history.go(-1)
  assert.equal(a.w.location.hash, '#/inicio') // no vuelve al acta

  const b = montar()
  b.w.location.hash = '#/usuarios' // un enlace
  assert.equal(b.w.location.hash, '#/actas/7')
  b.h.salir(b.pedido())
  assert.equal(b.w.location.hash, '#/usuarios')
  assert.deepEqual(b.w.pila, ['#/inicio', '#/actas', '#/actas/7', '#/usuarios'])
})
