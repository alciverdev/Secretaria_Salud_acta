import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

// NOVEDAD:eliminar-logico — SOLO datos inventados (cédulas 1000000xxx, contratos 2026099xxx): nunca datos reales. Camino con archivo local (DATABASE_URL vacía).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eliminar-logico-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  DATABASE_URL: '',
})

let server
let base
let datosJs
let authJs
let elim
let reiniciarLimites
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body) })
  const text = await r.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, text, data }
}
const aprobar = async (ids, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  for (const id of [].concat(ids)) add(id)
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200, r.text)
  // «eliminar-logico» es funcional: aprobarla la deja INACTIVA hasta darle el permiso de uso (estas pruebas la usan activa, salvo la que prueba lo contrario)
  if (valor && [].concat(ids).includes('eliminar-logico')) await permisoUso(true)
}
const permisoUso = async (v) => {
  const r = await call('PUT', '/api/control/permisos', { body: { permisos: { 'eliminar-logico': v } }, headers: DEV })
  assert.equal(r.status, 200, r.text)
}
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms))
const CLAVE = 'Clave-Prueba-9!'
const CONFIRM = (r) => ({ confirmacion: r, razon: 'prueba', confirmarCuelga: true })
const T = {}
let n = 0
const siguiente = () => ++n

async function entrar(usuario, clave = CLAVE) {
  reiniciarLimites() // los límites de intentos de ingreso no son lo que se prueba aquí
  const r = await call('POST', '/api/session', { body: { usuario, clave } })
  return r
}

// una persona con su contrato (y acta de inicio con 2 pagos y 1 supervisor), un acta de evaluación, una evidencia, una visita, un archivo y un enlace de primer ingreso
async function sembrarPersona({ cedula, comp, sub = null, conLogin = true }) {
  const k = siguiente()
  const numero = `2026099${String(k).padStart(3, '0')}`
  const r = await datosJs.crearContratoConCuenta({
    numero,
    ficha: { numeroContrato: numero, numeroDocumento: cedula, nombres: 'Prueba', apellidos: `Inventada${k}`, valorTotal: 8000000 },
    obligaciones: [],
    componenteId: comp.id,
    cargadoPor: T.admin.id,
    usuario: cedula,
    nombre: `Prueba Inventada${k}`,
    hash: await authJs.hashClave(CLAVE),
  })
  assert.equal(r.estado, 'creado')
  const g = await datosJs.guardarActaDeContrato({
    contratoId: r.contrato.id,
    acta: {
      numeroActa: `AIC-99${k}`, fechaInicio: '2026-01-01', fechaFin: '2026-12-30', fechaSuscripcion: '2026-01-01', anticipo: 0, impuestos: [], garantias: [],
      cronograma: [{ item: 1, fecha: '2026-02-01', desde: '2026-01-01', hasta: '2026-01-30', valor: 1000000, descripcion: 'Pago 1' }, { item: 2, fecha: '2026-03-01', desde: '2026-01-31', hasta: '2026-02-29', valor: 1000000, descripcion: 'Pago 2' }],
      supervisores: [{ nombre: 'Supervisor Inventado', identificacion: '9', fechaDesignacion: '2026-01-01' }],
    },
    cargadoPor: T.admin.id,
  })
  assert.equal(g.estado, 'creado')
  const userId = r.usuario.id
  if (conLogin) await datosJs.actualizarUsuario(userId, { activo: true, subcomponenteId: sub?.id ?? null })
  const act = await datosJs.crearActivacion({ contratoId: r.contrato.id, tokenHash: `hash-${k}-${Date.now()}`, correo: `persona${k}@example.com`, vence: Date.now() + 86400000, creadoPor: T.admin.id })
  const borrador = await datosJs.crearActa({ tipo: 'inspeccion', userId, componenteId: comp.id, datos: { nombreComercial: `Negocio Inventado ${k}` } })
  const final = await datosJs.crearActa({ tipo: 'inspeccion', userId, componenteId: comp.id, datos: {} })
  await datosJs.finalizarActa(final.id, { anio: 2026, numerar: (s, a, c) => `SSD-${s}-${a}-${c}`, datos: {} })
  const evid = await datosJs.crearEvidencia({ actaId: borrador.id, userId, lat: 10, lng: -73, precision: 5, municipio: 'Valledupar', tomada: new Date().toISOString(), mime: 'image/png', datos: Buffer.from('x') })
  const visita = await datosJs.crearVisita({ userId, nombre: 'Prueba', tipo: 'ivc', establecimiento: null, nota: '', lat: 10, lng: -73, precision: 5, municipio: 'Valledupar' })
  await datosJs.guardarArchivo(userId, 'foto', 'image/png', Buffer.from('foto'))
  return { k, cedula, numero, userId, contratoId: r.contrato.id, borrador: borrador.id, final: final.id, evid: evid.id, visita: visita.id, activacion: act.estado }
}

const previa = (tipo, id, token = T.tokenAdmin) => call('GET', `/api/eliminados/previa?tipo=${tipo}&id=${id}`, { token })
const eliminar = (tipo, id, confirmacion, extra = {}, token = T.tokenAdmin) => call('POST', '/api/eliminados/eliminar', { token, body: { tipo, id, confirmacion, ...extra } })
const restaurar = (tipo, id, token = T.tokenAdmin) => call('POST', '/api/eliminados/restaurar', { token, body: { tipo, id } })
const marcadas = (coleccion) => (datos()[coleccion] ?? []).filter((x) => x.eliminado)

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  datosJs = await import('../server/src/datos.js')
  authJs = await import('../server/src/auth.js')
  elim = await import('../server/src/datosEliminar.js')
  ;({ reiniciarLimites } = await import('../server/src/security.js'))
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar(['usuarios-acceso', 'componentes', 'papelera', 'contratos-carga', 'contratos-actas-inicio', 'primer-ingreso-cedula', 'historial'])
  T.admin = (await datosJs.usuarioPorNombre('admin'))
  T.tokenAdmin = (await entrar('admin', 'Admin-1234')).data.token
  T.comp = await datosJs.crearComponente({ nombre: 'Salud Ambiental Prueba', sigla: 'SAP' })
  T.sub = await datosJs.crearSubcomponente({ componenteId: T.comp.id, nombre: 'Alimentos Prueba' })
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, con su guía de 3 pasos solo para el administrador general, «corto» de máximo 8 palabras y con sus data-guia', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const nov = NOVEDADES.find((x) => x.id === 'eliminar-logico')
  assert.ok(nov)
  assert.ok(!nov.interna)
  assert.ok(nov.corto.split(/\s+/).length <= 8)
  assert.deepEqual(nov.requiere, ['usuarios-acceso'])
  assert.deepEqual(nov.perm, ['usuarios.admin'])
  assert.equal(nov.pasos.length, 3)
  // va después de primer-ingreso-cedula y justo antes de primera-apertura
  const ids = NOVEDADES.map((x) => x.id)
  assert.equal(ids.indexOf('eliminar-logico') + 31, ids.indexOf('primera-apertura')) // «contratos-ficha-unica», «contratos-elegir-dato», «contratos-adiciones», «contratos-adiciones-fechas», «seguridad-ronda-1», «contratos-adiciones-pago-unico» y «contratos-adiciones-rp2-valor» van entre las dos
  assert.equal(ids[ids.indexOf('eliminar-logico') + 1], 'contratos-ficha-unica')
  assert.ok(ids.indexOf('primer-ingreso-cedula') < ids.indexOf('eliminar-logico'))
  // los pasos de la GUIA: 3, todos con su novedad y solo para el administrador general
  const pasos = GUIA.flatMap((m) => m.pasos.filter((p) => p.novedad === 'eliminar-logico').map((p) => ({ ...p, modulo: m.modulo })))
  assert.equal(pasos.length, 3)
  assert.deepEqual(pasos.map((p) => p.modulo).sort(), ['eliminados', 'eliminados', 'eliminados'])
  for (const p of pasos) assert.equal(p.perm, 'usuarios.admin')
  assert.ok(GUIA.find((m) => m.modulo === 'eliminados').ruta === '/eliminados')
  // los data-guia que nombran existen en las pantallas
  const existentes = new Set()
  const leer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const ruta = path.join(d, f.name)
      if (f.isDirectory()) leer(ruta)
      else if (/\.tsx$/.test(f.name)) for (const x of fs.readFileSync(ruta, 'utf8').matchAll(/data-guia(?:=|=\{[^}]*?)["']([^"']+)["']/g)) existentes.add(x[1])
    }
  }
  leer(fileURLToPath(new URL('../src', import.meta.url)))
  for (const o of ['usuarios-eliminar', 'contrato-eliminar', 'eliminados-lista']) assert.ok(existentes.has(o), `falta data-guia="${o}"`)
  // los ejemplos van rotulados como ilustrativos
  for (const p of [...nov.pasos, ...pasos]) if (p.ejemplo) assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
})

test('SIN la novedad aprobada: todo idéntico a hoy (rutas 403 NOVELTY_PENDING, ningún filtro activo)', async () => {
  const a = await sembrarPersona({ cedula: '1000000101', comp: T.comp })
  T.sinNovedad = a
  for (const [m, p, body] of [['GET', '/api/eliminados', undefined], ['GET', `/api/eliminados/previa?tipo=persona&id=${a.userId}`, undefined], ['POST', '/api/eliminados/eliminar', { tipo: 'persona', id: a.userId, confirmacion: a.cedula }], ['POST', '/api/eliminados/restaurar', { tipo: 'persona', id: a.userId }]]) {
    const r = await call(m, p, { token: T.tokenAdmin, body })
    assert.equal(r.status, 403, `${m} ${p}`)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  // aunque en el archivo haya filas con la marca de eliminado (p. ej. de una vez que estuvo aprobada), sin la novedad NO se filtra nada
  const d = datos()
  d.users.find((u) => u.id === a.userId).eliminado = new Date().toISOString()
  d.contratos.find((c) => c.id === a.contratoId).eliminado = new Date().toISOString()
  d.visits.find((v) => v.id === a.visita).eliminado = new Date().toISOString()
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
  assert.ok((await datosJs.listarUsuarios()).some((u) => u.id === a.userId))
  assert.ok(await datosJs.usuarioPorNombre(a.cedula))
  assert.ok(await datosJs.contratoPorId(a.contratoId))
  assert.ok(await datosJs.visitaPorId(a.visita))
  assert.ok((await datosJs.listarContratos()).some((c) => c.id === a.contratoId))
  assert.equal((await entrar(a.cedula)).status, 200, 'sin la novedad, la cuenta con la marca entra como siempre')
  // se limpia
  const d2 = datos()
  for (const [col, id] of [['users', a.userId], ['contratos', a.contratoId], ['visits', a.visita]]) delete d2[col].find((x) => x.id === id).eliminado
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d2))
  // «Eliminados» no cambia la Papelera
  assert.equal((await call('GET', '/api/papelera', { token: T.tokenAdmin })).status, 200)
})

test('con la novedad: solo el administrador general (no el de componente aunque tenga permisos, no una persona, no sin sesión)', async () => {
  await aprobar('eliminar-logico')
  const ac = await datosJs.crearUsuario({ usuario: 'admincomp1', nombre: 'Admin Componente Prueba', rol: 'admin-componente', permisos: ['contratos.cargar', 'contratos.ver', 'contratos.actas', 'contratos.activar', 'actas.borrar', 'visitas.ver'], hash: await authJs.hashClave(CLAVE), componenteId: T.comp.id, adminComponentes: [T.comp.id] })
  const per = await datosJs.crearUsuario({ usuario: 'persona1x', nombre: 'Persona Prueba', permisos: ['actas.usar', 'contratos.cargar'], hash: await authJs.hashClave(CLAVE), componenteId: T.comp.id })
  assert.ok(ac && per)
  const tAc = (await entrar('admincomp1')).data.token
  const tPer = (await entrar('persona1x')).data.token
  for (const t of [tAc, tPer]) {
    for (const [m, p, body] of [['GET', '/api/eliminados', undefined], ['GET', `/api/eliminados/previa?tipo=persona&id=${per.id}`, undefined], ['POST', '/api/eliminados/eliminar', { tipo: 'persona', id: per.id, confirmacion: 'persona1x' }], ['POST', '/api/eliminados/restaurar', { tipo: 'persona', id: per.id }]]) {
      const r = await call(m, p, { token: t, body })
      assert.equal(r.status, 403, `${m} ${p}`)
      assert.equal(r.data.code, 'NO_PERM')
    }
  }
  for (const [m, p] of [['GET', '/api/eliminados'], ['POST', '/api/eliminados/eliminar']]) assert.equal((await call(m, p, { body: {} })).status, 401)
  assert.ok(await datosJs.usuarioPorId(per.id), 'nada se eliminó')
  assert.equal((await call('GET', '/api/eliminados', { token: T.tokenAdmin })).status, 200)
})

test('entradas no válidas: tipo fuera de la lista, ids no enteros, sin confirmación o con otra; nada cambia', async () => {
  const a = await sembrarPersona({ cedula: '1000000102', comp: T.comp })
  for (const tipo of ['usuarios', 'constructor', '__proto__', 'app_users; DROP TABLE app_users', '', undefined, ['persona']]) {
    assert.equal((await eliminar(tipo, a.userId, a.cedula)).status, 400, String(tipo))
    assert.equal((await restaurar(tipo, a.userId)).status, 400, String(tipo))
  }
  for (const id of ['1; DROP TABLE x', 0, -1, 1.5, 'abc', null, '0', 99999999999, [1], { a: 1 }]) assert.equal((await eliminar('persona', id, a.cedula)).status, 400, String(id))
  assert.equal((await call('GET', '/api/eliminados?tipo=zzz', { token: T.tokenAdmin })).status, 400)
  assert.equal((await call('GET', '/api/eliminados/previa?tipo=persona&id=abc', { token: T.tokenAdmin })).status, 400)
  assert.equal((await eliminar('persona', 99999)).status, 404)
  const sin = await eliminar('persona', a.userId, '')
  assert.equal(sin.status, 400)
  assert.equal(sin.data.code, 'CONFIRMACION')
  assert.equal((await eliminar('persona', a.userId, '1000000999')).status, 400)
  assert.ok(await datosJs.usuarioPorId(a.userId))
  assert.equal(marcadas('users').length, 0)
})

test('persona: resumen previo, cascada exacta, desaparece de todas las lecturas y del ingreso, y su sesión deja de valer', async () => {
  const a = await sembrarPersona({ cedula: '1000000103', comp: T.comp, sub: T.sub })
  const b = await sembrarPersona({ cedula: '1000000104', comp: T.comp })
  T.a = a
  T.b = b
  const tokenA = (await entrar(a.cedula)).data.token
  assert.equal((await call('GET', '/api/session', { token: tokenA })).status, 200)
  const vp = await previa('persona', a.userId)
  assert.equal(vp.status, 200)
  assert.equal(vp.data.escribir, a.cedula)
  const res = Object.fromEntries(vp.data.resumen.map((x) => [x.etiqueta, x.n]))
  assert.deepEqual(res, { cuenta: 1, contrato: 1, 'acta de contrato': 1, pagos: 2, supervisor: 1, 'enlace de primer ingreso': 1, 'actas de evaluación': 2, evidencia: 1, 'archivo de identidad': 1, visita: 1 })
  assert.equal(marcadas('users').length, 0, 'la vista previa no cambia nada')

  const e = await eliminar('persona', a.userId, a.cedula, { razon: 'duplicada' })
  assert.equal(e.status, 200, e.text)
  assert.equal(e.data.ya, false)
  const d = datos()
  const lotes = new Set()
  for (const col of ['users', 'contratos', 'contrato_actas', 'contrato_pagos', 'supervisores', 'activaciones', 'actas', 'evidencias', 'visits']) {
    const filas = d[col].filter((x) => x.eliminado)
    for (const f of filas) { lotes.add(f.eliminado_lote); assert.equal(f.eliminado_por, T.admin.id); assert.equal(f.eliminado_motivo, 'duplicada') }
  }
  assert.equal(lotes.size, 1, 'todo cayó en un solo lote')
  assert.match([...lotes][0], new RegExp(`^persona-${a.userId}-[0-9a-f]{12}$`))
  assert.equal(Object.values(d.archivos).filter((x) => x.eliminado_lote).length, 1)
  // lo de B sigue igual
  assert.ok(!d.users.find((u) => u.id === b.userId).eliminado)
  assert.equal(d.contrato_pagos.filter((p) => p.contrato_id === b.contratoId && p.eliminado).length, 0)

  // desaparece de todas las lecturas
  assert.ok(!(await datosJs.listarUsuarios()).some((u) => u.id === a.userId))
  assert.ok(!(await datosJs.usuarioPorId(a.userId)))
  assert.ok(!(await datosJs.usuarioPorNombre(a.cedula)))
  assert.ok(!(await datosJs.listarContratos()).some((c) => c.id === a.contratoId))
  assert.ok(!(await datosJs.contratoPorId(a.contratoId)))
  assert.ok(!(await datosJs.contratoPorNumero(a.numero)))
  assert.ok(!(await datosJs.actaDeContrato(a.contratoId)))
  assert.deepEqual(await datosJs.pagosDeContrato(a.contratoId), [])
  assert.deepEqual(await datosJs.supervisoresDeContrato(a.contratoId), [])
  assert.ok(!(await datosJs.ultimaActivacionDeUsuario(a.userId)))
  assert.ok(!(await datosJs.actaPorId(a.borrador)))
  assert.ok(!(await datosJs.actaPorId(a.final)))
  assert.deepEqual((await datosJs.listarActas({ userId: a.userId })), [])
  assert.deepEqual(await datosJs.listarEvidencias([a.borrador]), [])
  assert.ok(!(await datosJs.imagenEvidencia(a.evid)))
  assert.ok(!(await datosJs.visitaPorId(a.visita)))
  assert.ok(!(await datosJs.listarVisitas()).some((v) => v.id === a.visita))
  assert.ok(!(await datosJs.leerArchivo(a.userId, 'foto')))
  assert.ok(await datosJs.usuarioPorId(b.userId), 'B sigue')
  // por la API: lista de contratos y de usuarios
  const cs = await call('GET', '/api/contratos', { token: T.tokenAdmin })
  assert.ok(!cs.data.contratos.some((c) => c.id === a.contratoId) && cs.data.contratos.some((c) => c.id === b.contratoId))
  assert.equal((await call('GET', `/api/contratos/${a.contratoId}`, { token: T.tokenAdmin })).status, 404)
  const us = await call('GET', '/api/usuarios', { token: T.tokenAdmin })
  assert.ok(!us.data.usuarios.some((u) => u.id === a.userId) && us.data.usuarios.some((u) => u.id === b.userId))
  // conteos
  assert.ok((await datosJs.contarUsuariosActivos()) >= 1)
  // la cuenta no inicia sesión y su sesión deja de valer en la siguiente petición (401 como cuenta inactiva)
  assert.equal((await entrar(a.cedula)).status, 401)
  const s = await call('GET', '/api/session', { token: tokenA })
  assert.equal(s.status, 401)
  assert.equal(s.data.code, 'NO_SESSION')
  assert.equal((await entrar(b.cedula)).status, 200)
  // la previa de lo ya eliminado lo dice
  assert.equal((await previa('persona', a.userId)).data.yaEliminado, true)
})

test('idempotencia: eliminar dos veces es igual; dos envíos a la vez dejan un solo lote', async () => {
  const lote0 = datos().users.find((u) => u.id === T.a.userId).eliminado_lote
  const otra = await eliminar('persona', T.a.userId, T.a.cedula)
  assert.equal(otra.status, 200)
  assert.equal(otra.data.ya, true)
  assert.equal(datos().users.find((u) => u.id === T.a.userId).eliminado_lote, lote0, 'el lote no cambia')
  const c = await sembrarPersona({ cedula: '1000000105', comp: T.comp })
  const [x, y] = await Promise.all([eliminar('persona', c.userId, c.cedula), eliminar('persona', c.userId, c.cedula)])
  assert.deepEqual([x.status, y.status], [200, 200])
  assert.deepEqual([x.data.ya, y.data.ya].sort(), [false, true])
  assert.equal(new Set(datos().contratos.filter((k) => k.eliminado).map((k) => k.eliminado_lote)).size, 2) // el de A y el de C
  const [p, q] = await Promise.all([restaurar('persona', c.userId), restaurar('persona', c.userId)])
  assert.deepEqual([p.data.ya, q.data.ya].sort(), [false, true])
  assert.ok(await datosJs.usuarioPorId(c.userId))
})

test('lotes exactos: restaurar a la persona devuelve solo lo de su lote, sin resucitar lo borrado antes por otra causa', async () => {
  const p = await sembrarPersona({ cedula: '1000000106', comp: T.comp })
  // antes: un acta suelta por «eliminar» (su propio lote) y una foto en la papelera de siempre (sin lote)
  assert.equal((await eliminar('acta', p.final, `SSD-SAP-2026-${datos().actas.find((a) => a.id === p.final).numero.split('-').pop()}`)).status, 200)
  const d0 = datos()
  d0.evidencias.find((e) => e.id === p.evid).eliminado = new Date().toISOString() // papelera de siempre
  d0.evidencias.find((e) => e.id === p.evid).eliminado_por = T.admin.id
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d0))
  const loteActa = datos().actas.find((a) => a.id === p.final).eliminado_lote
  assert.match(loteActa, /^acta-\d+-[0-9a-f]{12}$/)
  const e = await eliminar('persona', p.userId, p.cedula)
  assert.equal(e.status, 200)
  const r = await restaurar('persona', p.userId)
  assert.equal(r.status, 200, r.text)
  assert.equal(r.data.ya, false)
  const d = datos()
  assert.ok(!d.users.find((u) => u.id === p.userId).eliminado)
  assert.ok(!d.contratos.find((c) => c.id === p.contratoId).eliminado)
  assert.ok(!d.actas.find((a) => a.id === p.borrador).eliminado)
  assert.equal(d.actas.find((a) => a.id === p.final).eliminado_lote, loteActa, 'el acta eliminada antes sigue eliminada en su propio lote')
  assert.ok(d.evidencias.find((x) => x.id === p.evid).eliminado && !d.evidencias.find((x) => x.id === p.evid).eliminado_lote, 'lo de la papelera de siempre sigue en la papelera')
  assert.ok(await datosJs.usuarioPorNombre(p.cedula))
  assert.ok(await datosJs.visitaPorId(p.visita))
  assert.equal(d.contrato_pagos.filter((x) => x.contrato_id === p.contratoId && !x.eliminado).length, 2)
  // el acta suelta sigue en «Eliminados» y se restaura por su lote; ahora que la persona está viva
  assert.equal((await restaurar('acta', p.final)).status, 200)
  assert.ok(await datosJs.actaPorId(p.final))
  // lo que cayó dentro del lote de otra cosa no se restaura suelto
  const e2 = await eliminar('persona', p.userId, p.cedula)
  assert.equal(e2.status, 200)
  const suelto = await restaurar('contrato', p.contratoId)
  assert.equal(suelto.status, 409)
  assert.equal(suelto.data.code, 'EN_LOTE')
  assert.equal((await restaurar('persona', p.userId)).status, 200)
})

test('un usuario eliminado NO bloquea volver a crear esa cédula; restaurar choca y lo dice claro; y vuelve a funcionar al quitar el choque', async () => {
  // T.a sigue eliminada (de la prueba de la cascada): se vuelve a crear su cédula y su número de contrato
  const nueva = await call('POST', '/api/usuarios', { token: T.tokenAdmin, body: { usuario: T.a.cedula, nombre: 'Persona Nueva Prueba', clave: CLAVE } })
  assert.equal(nueva.status, 201, nueva.text)
  const rc = await datosJs.crearContratoConCuenta({ numero: T.a.numero, ficha: {}, obligaciones: [], componenteId: T.comp.id, cargadoPor: T.admin.id, usuario: T.a.cedula, nombre: 'Persona Nueva', hash: 'x' })
  assert.equal(rc.estado, 'creado', 'el número de contrato eliminado tampoco bloquea')
  assert.notEqual(rc.contrato.id, T.a.contratoId)
  const r = await restaurar('persona', T.a.userId)
  assert.equal(r.status, 409)
  assert.equal(r.data.code, 'CHOQUE')
  assert.match(r.data.error, /cédula ya la tiene otra cuenta/)
  assert.ok(!datos().users.find((u) => u.id === T.a.userId).eliminado === false, 'sigue eliminada')
  // se elimina la nueva (su cuenta con su contrato) y entonces sí
  assert.equal((await eliminar('persona', nueva.data.usuario.id, T.a.cedula)).status, 200)
  const ok = await restaurar('persona', T.a.userId)
  assert.equal(ok.status, 200, ok.text)
  assert.equal((await datosJs.usuarioPorNombre(T.a.cedula)).id, T.a.userId)
  assert.equal((await entrar(T.a.cedula)).status, 200, 'su contraseña sigue igual')
  assert.equal(ok.data.resumen.find((x) => x.etiqueta === 'pagos').n, 2)
})

test('contrato (con su acta, pagos, supervisor y enlaces), acta de contrato suelta, evidencia, visita y acta de evaluación finalizada', async () => {
  const p = await sembrarPersona({ cedula: '1000000107', comp: T.comp })
  // contrato
  const vp = await previa('contrato', p.contratoId)
  assert.deepEqual(Object.fromEntries(vp.data.resumen.map((x) => [x.etiqueta, x.n])), { contrato: 1, 'acta de contrato': 1, pagos: 2, supervisor: 1, 'enlace de primer ingreso': 1 })
  assert.equal(vp.data.escribir, p.numero)
  assert.equal((await eliminar('contrato', p.contratoId, 'otro')).status, 400)
  assert.equal((await eliminar('contrato', p.contratoId, p.numero)).status, 200)
  assert.ok(!(await datosJs.contratoPorId(p.contratoId)))
  assert.ok(!(await datosJs.actaDeContrato(p.contratoId)))
  assert.ok(await datosJs.usuarioPorId(p.userId), 'la persona NO cae con su contrato')
  assert.ok(await datosJs.actaPorId(p.borrador))
  assert.equal((await restaurar('contrato', p.contratoId)).status, 200)
  assert.ok(await datosJs.actaDeContrato(p.contratoId))
  assert.equal((await datosJs.pagosDeContrato(p.contratoId)).length, 2)
  // acta de contrato suelta: cae con sus pagos y supervisor, y se puede cargar otra acta mientras tanto
  const acta = await datosJs.actaDeContrato(p.contratoId)
  const vpa = await previa('acta-contrato', acta.id)
  assert.equal(vpa.data.escribir, acta.numeroActa)
  assert.equal((await eliminar('acta-contrato', acta.id, acta.numeroActa)).status, 200)
  assert.ok(!(await datosJs.actaDeContrato(p.contratoId)))
  assert.deepEqual(await datosJs.pagosDeContrato(p.contratoId), [])
  assert.ok(await datosJs.contratoPorId(p.contratoId))
  const otra = await datosJs.guardarActaDeContrato({ contratoId: p.contratoId, acta: { numeroActa: `AIC-NUEVA-${p.k}`, fechaInicio: '2026-01-01', fechaFin: '2026-06-30', anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [] }, cargadoPor: T.admin.id })
  assert.equal(otra.estado, 'creado', 'tras eliminar el acta se puede cargar otra')
  assert.equal((await restaurar('acta-contrato', acta.id)).status, 409)
  assert.equal((await restaurar('acta-contrato', acta.id)).data.code, 'CHOQUE')
  // evidencia y visita
  assert.equal((await eliminar('evidencia', p.evid, String(p.evid))).status, 200)
  assert.ok(!(await datosJs.imagenEvidencia(p.evid)))
  assert.equal((await restaurar('evidencia', p.evid)).status, 200)
  assert.ok(await datosJs.imagenEvidencia(p.evid))
  assert.equal((await eliminar('visita', p.visita, String(p.visita))).status, 200)
  assert.ok(!(await datosJs.visitaPorId(p.visita)))
  assert.equal((await restaurar('visita', p.visita)).status, 200)
  assert.ok(await datosJs.visitaPorId(p.visita))
  // acta de evaluación finalizada (no solo borradores): cae con su evidencia
  const fin = datos().actas.find((a) => a.id === p.final)
  assert.equal(fin.estado, 'finalizada')
  assert.equal((await eliminar('acta', p.final, fin.numero)).status, 200)
  assert.ok(!(await datosJs.actaPorId(p.final)))
  const bor = await previa('acta', p.borrador)
  assert.deepEqual(Object.fromEntries(bor.data.resumen.map((x) => [x.etiqueta, x.n])), { 'acta de evaluación': 1, evidencia: 1 })
  assert.equal((await eliminar('acta', p.borrador, String(p.borrador))).status, 200)
  assert.ok(!(await datosJs.imagenEvidencia(p.evid)))
  // la evidencia cayó junto con el acta: no se restaura suelta; el acta sí, con su foto
  assert.equal((await restaurar('evidencia', p.evid)).status, 409)
  assert.equal((await restaurar('acta', p.borrador)).status, 200)
  assert.ok(await datosJs.imagenEvidencia(p.evid))
  // una evidencia eliminada suelta no se restaura si su acta está eliminada
  assert.equal((await eliminar('evidencia', p.evid, String(p.evid))).status, 200)
  assert.equal((await eliminar('acta', p.borrador, String(p.borrador))).status, 200)
  assert.equal((await restaurar('evidencia', p.evid)).status, 409)
  assert.equal((await restaurar('acta', p.borrador)).status, 200)
  assert.equal((await restaurar('evidencia', p.evid)).status, 200)
  // las que cayeron por «Eliminar» no aparecen en la Papelera ni se recuperan desde ella
  assert.equal((await eliminar('acta', p.borrador, String(p.borrador))).status, 200)
  const pap = await call('GET', '/api/papelera', { token: T.tokenAdmin })
  assert.ok(!pap.data.actas.some((a) => a.id === p.borrador))
  assert.equal((await call('POST', `/api/papelera/actas/${p.borrador}/recuperar`, { token: T.tokenAdmin })).status, 404)
  assert.equal((await restaurar('acta', p.borrador)).status, 200)
})

test('componente y subcomponente: avisa lo que cuelga y exige confirmar; los subcomponentes caen con el componente; la sigla eliminada se puede volver a usar', async () => {
  const comp = await datosJs.crearComponente({ nombre: 'Componente Efímero', sigla: 'CEF' })
  const sub = await datosJs.crearSubcomponente({ componenteId: comp.id, nombre: 'Sub Efímero' })
  const ya = await datosJs.crearComponente({ nombre: 'Otro Vacío', sigla: 'OVA' })
  const per = await sembrarPersona({ cedula: '1000000108', comp, sub })
  const vp = await previa('componente', comp.id)
  assert.equal(vp.data.escribir, 'Componente Efímero')
  assert.deepEqual(vp.data.cuelga.map((c) => `${c.n} ${c.et}`), ['1 personas', '2 actas de evaluación'])
  assert.deepEqual(vp.data.resumen.map((x) => x.texto), ['1 componente', '1 subcomponente'])
  const sin = await eliminar('componente', comp.id, 'Componente Efímero')
  assert.equal(sin.status, 409)
  assert.equal(sin.data.code, 'CUELGA')
  assert.match(sin.data.error, /1 personas y 2 actas/)
  assert.ok(await datosJs.componentePorId(comp.id), 'sin confirmar no se elimina')
  // sin nada colgando no pide confirmar
  assert.equal((await eliminar('componente', ya.id, 'otro vacio')).status, 200, 'la confirmación no distingue mayúsculas ni tildes')
  const ok = await eliminar('componente', comp.id, 'componente efimero', { confirmarCuelga: true })
  assert.equal(ok.status, 200, ok.text)
  assert.ok(!(await datosJs.componentePorId(comp.id)))
  assert.ok(!(await datosJs.subcomponentePorId(sub.id)))
  assert.ok(!(await datosJs.listarComponentes()).some((c) => c.id === comp.id))
  assert.ok(await datosJs.usuarioPorId(per.userId), 'las personas que colgaban NO caen')
  assert.ok(await datosJs.actaPorId(per.borrador), 'ni sus actas')
  const nuevo = await datosJs.crearComponente({ nombre: 'Componente Efímero Nuevo', sigla: 'CEF' })
  assert.ok(nuevo.id !== comp.id, 'la sigla eliminada se vuelve a usar')
  assert.equal((await restaurar('componente', comp.id)).status, 409)
  assert.match((await restaurar('componente', comp.id)).data.error, /sigla/)
  assert.equal((await eliminar('componente', nuevo.id, 'Componente Efímero Nuevo')).status, 200)
  const r = await restaurar('componente', comp.id)
  assert.equal(r.status, 200, r.text)
  assert.ok(await datosJs.subcomponentePorId(sub.id))
  // subcomponente suelto
  const vs = await previa('subcomponente', sub.id)
  assert.deepEqual(vs.data.cuelga.map((c) => `${c.n} ${c.et}`), ['1 personas'])
  assert.equal((await eliminar('subcomponente', sub.id, 'sub efimero')).status, 409)
  assert.equal((await eliminar('subcomponente', sub.id, 'sub efimero', { confirmarCuelga: true })).status, 200)
  assert.equal((await datosJs.crearSubcomponente({ componenteId: comp.id, nombre: 'Sub Efímero' })).nombre, 'Sub Efímero')
  assert.equal((await restaurar('subcomponente', sub.id)).status, 409)
})

test('no se elimina la propia cuenta ni la última cuenta de administrador general', async () => {
  const propia = await eliminar('persona', T.admin.id, 'admin')
  assert.equal(propia.status, 409)
  assert.equal(propia.data.code, 'BLOQUEADO')
  assert.match(propia.data.error, /propia cuenta/)
  assert.equal((await previa('persona', T.admin.id)).data.bloqueo, 'No puedes eliminar tu propia cuenta.')
  // otro administrador: puede eliminar al primero mientras quede alguno; la última cuenta no
  const otro = await datosJs.crearUsuario({ usuario: 'admin2', nombre: 'Administrador Dos', rol: 'admin', permisos: [], hash: await authJs.hashClave(CLAVE) })
  const t2 = (await entrar('admin2')).data.token
  assert.equal((await eliminar('persona', T.admin.id, 'admin', {}, t2)).status, 200, 'queda admin2 activa')
  assert.equal((await entrar('admin', 'Admin-1234')).status, 401)
  // ahora admin2 es la última: nadie (ni otra persona por el módulo) puede eliminarla
  const desde = await elim.eliminar({ tipo: 'persona', id: otro.id, por: 999999, confirmacion: 'admin2' }).catch((e) => e)
  assert.equal(desde.status, 409)
  assert.equal(desde.code, 'BLOQUEADO')
  assert.match(desde.message, /última cuenta de administrador general/)
  assert.equal((await eliminar('persona', otro.id, 'admin2', {}, t2)).status, 409)
  // se restaura al primero y queda todo como estaba
  assert.equal((await restaurar('persona', T.admin.id, t2)).status, 200)
  T.tokenAdmin = (await entrar('admin', 'Admin-1234')).data.token
  assert.equal((await eliminar('persona', otro.id, 'admin2')).status, 200, 'con dos, se puede eliminar a una')
  assert.equal((await call('GET', '/api/session', { token: t2 })).status, 401)
  assert.equal((await restaurar('persona', otro.id)).status, 200)
})

test('pantalla «Eliminados»: lista por tipo, con buscador, paginada, con quién y cuándo y lo que cayó; solo lo eliminado directamente', async () => {
  // se eliminan 3 visitas y una persona con su contenido
  const p = await sembrarPersona({ cedula: '1000000109', comp: T.comp })
  const v = [p.visita]
  for (let i = 0; i < 2; i++) v.push((await datosJs.crearVisita({ userId: p.userId, nombre: 'Prueba', tipo: 'seguimiento', establecimiento: null, nota: '', lat: 1, lng: 1, precision: 1, municipio: 'X' })).id)
  for (const id of v) assert.equal((await eliminar('visita', id, String(id))).status, 200)
  const l = await call('GET', '/api/eliminados?tipo=visita&limite=2&pagina=1', { token: T.tokenAdmin })
  assert.equal(l.status, 200)
  assert.equal(l.data.total, 3)
  assert.equal(l.data.paginas, 2)
  assert.equal(l.data.items.length, 2)
  assert.equal(l.data.items[0].por, 'Administrador')
  assert.ok(Date.parse(l.data.items[0].eliminado))
  assert.equal(l.data.conteos.visita, 3)
  const l2 = await call('GET', '/api/eliminados?tipo=visita&limite=2&pagina=2', { token: T.tokenAdmin })
  assert.equal(l2.data.items.length, 1)
  assert.equal((await call('GET', `/api/eliminados?tipo=visita&q=${v[1]}`, { token: T.tokenAdmin })).data.total >= 1, true)
  // la persona eliminada con su cascada: solo ella aparece como «persona»; sus contratos, no
  assert.equal((await eliminar('persona', p.userId, p.cedula)).status, 200)
  const lp = await call('GET', `/api/eliminados?tipo=persona&q=${p.cedula}`, { token: T.tokenAdmin })
  assert.equal(lp.data.total, 1)
  assert.equal(lp.data.items[0].id, p.userId)
  assert.match(lp.data.items[0].resumen.map((x) => x.texto).join(' | '), /1 contrato/)
  const lc = await call('GET', '/api/eliminados?tipo=contrato', { token: T.tokenAdmin })
  assert.ok(!lc.data.items.some((x) => x.id === p.contratoId), 'lo que cayó en cascada no se lista aparte')
  assert.equal((await restaurar('persona', p.userId)).status, 200)
  assert.equal((await call('GET', `/api/eliminados?tipo=persona&q=${p.cedula}`, { token: T.tokenAdmin })).data.total, 0)
  assert.equal((await call('GET', '/api/eliminados', { token: T.tokenAdmin })).data.tipo, 'persona')
})

test('Historial: «Eliminó a la persona N» y «Restauró…» solo con tipo y número, sin cédula, nombre, correo ni valores; el Historial no se oculta', async () => {
  await aprobar(['historial-detalle-completo', 'historial-campos-seguros', 'historial-quien-a-quien'])
  const p = await sembrarPersona({ cedula: '1000000110', comp: T.comp })
  const antes = datos().historial?.length ?? 0
  assert.equal((await eliminar('persona', p.userId, p.cedula, { razon: 'texto libre con cedula 1000000110' })).status, 200)
  assert.equal((await restaurar('persona', p.userId)).status, 200)
  assert.equal((await restaurar('persona', p.userId)).status, 200) // idempotente (también queda en el historial)
  await eliminar('persona', p.userId, 'incorrecta') // rechazado: 400
  await esperar(500)
  const nuevos = datos().historial.slice(antes)
  const textos = nuevos.map((h) => h.accion)
  assert.ok(textos.includes(`Eliminó a la persona ${p.userId}`), textos.join(' | '))
  assert.ok(textos.includes(`Restauró a la persona ${p.userId}`))
  const todo = JSON.stringify(nuevos)
  for (const prohibido of [p.cedula, 'Inventada', 'Prueba', 'example.com', 'texto libre', p.numero, 'incorrecta', 'confirmacion']) assert.ok(!todo.includes(prohibido), `el historial no debe llevar «${prohibido}»`)
  for (const h of nuevos) assert.equal(h.modulo, 'Eliminados')
  // el Historial mismo sigue viéndose por la API y no se ocultó nada
  const lista = await call('GET', '/api/historial?limite=50', { token: T.tokenAdmin })
  assert.equal(lista.status, 200)
  assert.ok(JSON.stringify(lista.data).includes('Eliminó a la persona'))
  // y también sin las novedades de detalle: igual
  await aprobar(['historial-detalle-completo', 'historial-campos-seguros', 'historial-quien-a-quien'], false)
  const antes2 = datos().historial.length
  assert.equal((await eliminar('persona', p.userId, p.cedula)).status, 200)
  assert.equal((await restaurar('persona', p.userId)).status, 200)
  await esperar(400)
  const t2 = JSON.stringify(datos().historial.slice(antes2))
  assert.ok(t2.includes('Eliminó a la persona') && !t2.includes(p.cedula) && !t2.includes('Inventada'))
})

test('quitar la novedad: los filtros se apagan y todo vuelve a verse igual que hoy; al aprobarla otra vez, vuelve a desaparecer', async () => {
  const p = await sembrarPersona({ cedula: '1000000111', comp: T.comp })
  assert.equal((await eliminar('persona', p.userId, p.cedula)).status, 200)
  assert.ok(!(await datosJs.usuarioPorId(p.userId)))
  await aprobar('eliminar-logico', false)
  await call('GET', '/api/control/novedades', { headers: DEV })
  const { readContent } = await import('../server/src/store.js')
  await readContent()
  assert.ok(await datosJs.usuarioPorId(p.userId), 'sin la novedad, los filtros están apagados')
  assert.equal((await call('GET', '/api/eliminados', { token: T.tokenAdmin })).data.code, 'NOVELTY_PENDING')
  await aprobar('eliminar-logico')
  await readContent()
  assert.ok(!(await datosJs.usuarioPorId(p.userId)))
  assert.equal((await restaurar('persona', p.userId)).status, 200)
})

test('esquema: el arranque SOLO agrega columnas (sin DROP ni índices nuevos); el cambio de llaves es perezoso, con candado y transaccional; los ON CONFLICT sirven con ambos esquemas', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../server/src/datos.js', import.meta.url)), 'utf8')
  const arranque = src.slice(src.indexOf('export function ensureDatosReady'), src.indexOf('// ---------- archivo local'))
  const migracion = arranque.slice(arranque.indexOf('export function asegurarLlavesParciales'))
  const solo = arranque.slice(0, arranque.indexOf('// NOVEDAD:eliminar-logico — las llaves únicas'))
  assert.ok(!/DROP\s+(CONSTRAINT|INDEX)/i.test(solo), 'el arranque no borra llaves ni índices')
  assert.ok(!/CREATE\s+UNIQUE\s+INDEX[^\n]*(_vivo|eliminado)/i.test(solo) && !/_lote ON/.test(solo), 'el arranque no crea índices del borrado')
  assert.match(solo, /ADD COLUMN IF NOT EXISTS eliminado timestamptz, ADD COLUMN IF NOT EXISTS eliminado_por int, ADD COLUMN IF NOT EXISTS eliminado_motivo text, ADD COLUMN IF NOT EXISTS eliminado_lote text/)
  assert.match(solo, /CREATE UNIQUE INDEX IF NOT EXISTS app_supervisores_actual ON app_supervisores \(contrato_id\) WHERE actual'/, 'el índice de supervisores queda como estaba')
  assert.ok(!/app_supervisores_actual_vivo/.test(src))
  for (const x of ['pg_advisory_xact_lock', "'BEGIN'", "'COMMIT'", "'ROLLBACK'", 'llaves = null', "SET LOCAL lock_timeout = '5s'", '55P03', '40P01', 'intento < 3']) assert.ok(migracion.includes(x), x)
  for (const x of ['pg_constraint', 'pg_indexes']) assert.ok(src.includes(x), x)
  const cuerpo = src.slice(src.indexOf('const LLAVES = ['), src.indexOf('// ---------- archivo local'))
  assert.ok(cuerpo.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS') < cuerpo.indexOf('DROP CONSTRAINT'), 'primero el índice parcial y luego se quita la restricción')
  assert.ok(!/DROP CONSTRAINT IF EXISTS/.test(cuerpo), 'solo se quitan las restricciones que existen (consultadas en pg_constraint)')
  // sin candados primero: la comprobación va antes de abrir la transacción con el candado de asesoría
  assert.ok(migracion.indexOf('faltaMigrar') < migracion.indexOf("'BEGIN'") && migracion.indexOf('.listo) return') < migracion.indexOf("'BEGIN'"))
  assert.ok(!/ON CONFLICT \(usuario\)/.test(src), 'ON CONFLICT sin destino: sirve antes y después de migrar')
  const el = fs.readFileSync(fileURLToPath(new URL('../server/src/datosEliminar.js', import.meta.url)), 'utf8')
  assert.ok(el.indexOf('asegurarLlavesParciales()') > 0 && el.includes('if (escribe) await asegurarLlavesParciales()'), 'solo al eliminar o restaurar')
})

test('filtro: desconocido filtra (no reaparece lo eliminado si falla la lectura) y apagado solo cuando se sabe que la novedad no está aprobada; las cuentas normales no traen «eliminado»', async () => {
  const f = await import(`../server/src/filtroEliminados.js?otra=${Date.now()}`)
  assert.equal(f.eliminarLogicoActivo(), true, 'sin saber, filtra')
  f.fijarEliminarLogico(false)
  assert.equal(f.eliminarLogicoActivo(), false)
  f.fijarEliminarLogico(true)
  assert.equal(f.eliminarLogicoActivo(), true)
  const u = await datosJs.usuarioPorNombre('admin')
  assert.ok(u && !('eliminado' in u))
})

test('restaurar avisa si el padre sigue eliminado (componente de la persona) y los supervisores recuperan su lugar', async () => {
  const comp = await datosJs.crearComponente({ nombre: 'Padre Prueba', sigla: 'PPR' })
  const p = await sembrarPersona({ cedula: '1000000112', comp })
  assert.equal((await eliminar('persona', p.userId, p.cedula)).status, 200)
  assert.equal((await eliminar('componente', comp.id, 'Padre Prueba', { confirmarCuelga: true })).status, 200)
  const r = await restaurar('persona', p.userId)
  assert.equal(r.status, 409)
  assert.match(r.data.error, /componente/)
  assert.equal((await restaurar('componente', comp.id)).status, 200)
  assert.equal((await restaurar('persona', p.userId)).status, 200)
  assert.equal((await datosJs.supervisoresDeContrato(p.contratoId)).filter((s) => s.actual).length, 1)
  assert.equal((await eliminar('contrato', p.contratoId, p.numero)).status, 200)
  assert.equal((await restaurar('contrato', p.contratoId)).status, 200)
  assert.equal((await datosJs.supervisoresDeContrato(p.contratoId)).filter((s) => s.actual).length, 1)
})

test('aprobada SIN permiso de uso (inactiva): lo eliminado sigue oculto, pero no se puede eliminar, restaurar ni listar; con permiso todo funciona; y la cuenta eliminada sigue sin entrar', async () => {
  const { NOVEDADES, novedadAprobada, entregada } = await import('../shared/control.js')
  assert.equal(NOVEDADES.find((x) => x.id === 'eliminar-logico').funcional, true)
  const p = await sembrarPersona({ cedula: '1000000113', comp: T.comp })
  const tokenP = (await entrar(p.cedula)).data.token
  assert.equal((await eliminar('persona', p.userId, p.cedula)).status, 200)
  const { readContent } = await import('../server/src/store.js')
  await permisoUso(false)
  const c = await readContent()
  assert.ok(entregada(c, 'eliminar-logico') && !novedadAprobada(c, 'eliminar-logico'), 'aprobada pero inactiva')
  // sigue oculto en todas las lecturas y la sesión no vale
  assert.ok(!(await datosJs.usuarioPorId(p.userId)))
  assert.ok(!(await datosJs.usuarioPorNombre(p.cedula)))
  assert.ok(!(await datosJs.contratoPorId(p.contratoId)))
  assert.ok(!(await datosJs.listarUsuarios()).some((u) => u.id === p.userId))
  assert.equal((await entrar(p.cedula)).status, 401)
  assert.equal((await call('GET', '/api/session', { token: tokenP })).status, 401)
  // pero nada de eliminar/restaurar/listar/previa
  for (const [m, u, body] of [['GET', '/api/eliminados'], ['GET', `/api/eliminados/previa?tipo=persona&id=${p.userId}`], ['POST', '/api/eliminados/eliminar', { tipo: 'persona', id: p.userId, confirmacion: p.cedula }], ['POST', '/api/eliminados/restaurar', { tipo: 'persona', id: p.userId }]]) {
    const r = await call(m, u, { token: T.tokenAdmin, body })
    assert.equal(r.status, 403, `${m} ${u}`)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  // el cliente recibe ambos estados (aprobada y permiso de uso) en el contenido público
  const pub = await call('GET', '/api/config')
  assert.ok(JSON.stringify(pub.data).includes('devNovedades'))
  // con el permiso: todo funciona otra vez
  await permisoUso(true)
  assert.equal((await restaurar('persona', p.userId)).status, 200)
  assert.ok(await datosJs.usuarioPorNombre(p.cedula))
  // retirar el permiso con algo eliminado: sigue oculto
  assert.equal((await eliminar('contrato', p.contratoId, p.numero)).status, 200)
  await permisoUso(false)
  await readContent()
  assert.ok(!(await datosJs.contratoPorId(p.contratoId)))
  await permisoUso(true)
  assert.equal((await restaurar('contrato', p.contratoId)).status, 200)
  // nunca aprobada: filtros apagados, todo idéntico a hoy
  await aprobar('eliminar-logico', false)
  await readContent()
  assert.ok(await datosJs.contratoPorId(p.contratoId))
  await aprobar('eliminar-logico')
})
