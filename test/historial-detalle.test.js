import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Novedad «historial-detalle-completo»: sin aprobarla el Historial guarda y responde como siempre; aprobada, cada movimiento nuevo
// dice qué cambió (de qué a qué, con nombres), sobre qué, con qué resultado, desde dónde y, si se escribió, por qué.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-histdet-'))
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
let carla
let pedro
let vero
let sa
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const esperar = () => new Promise((ok) => setTimeout(ok, 350)) // el historial se guarda al terminar la respuesta
const historial = async (token, q = '') => (await call('GET', `/historial?por_pagina=100${q ? `&q=${encodeURIComponent(q)}` : ''}`, { token })).data
const ultimo = async (token, modulo, q) => (await historial(token, q)).movimientos.find((m) => m.modulo === modulo)

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar({ 'usuarios-acceso': true, componentes: true, historial: true, 'permisos-modulo': true, 'visitas-mapa': true, 'visitas-ver-equipo': true, 'admin-componente': true, 'buscadores-usuarios': true, 'historial-quien-a-quien': true })
  await call('PUT', '/control/permisos', { body: { permisos: { 'visitas-mapa': true } }, headers: DEV })
  admin = await entrar('admin', 'Admin-1234')
  sa = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  const ve = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Vigilancia Epidemiológica', sigla: 'VE' } })).data.componente
  const crear = async (usuario, nombre, extra) => (await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: `${usuario}-12345`, ...extra } })).data.usuario
  carla = await crear('carla', 'Carla Admin', { rol: 'admin-componente', adminComponentes: [sa.id] })
  pedro = await crear('pedro', 'Pedro Salud', { componenteId: sa.id })
  vero = await crear('vero', 'Vero Vigilancia', { componenteId: ve.id })
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('la novedad está registrada con su guía, sus permisos como la de «quién y a quién» y un corto de 8 palabras o menos', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'historial-detalle-completo')
  const q = NOVEDADES.find((x) => x.id === 'historial-quien-a-quien')
  assert.ok(n.pasos.length && n.corto.split(' ').length <= 8)
  assert.deepEqual(n.perm, q.perm)
  assert.deepEqual(n.requiere, ['historial'])
  assert.equal(novedadAprobada({}, 'historial-detalle-completo'), false)
  const i = NOVEDADES.findIndex((x) => x.id === 'historial-detalle-completo')
  assert.ok(['acta-correo-varios', 'primera-apertura'].includes(NOVEDADES[i + 1].id)) // otras novedades nuevas van justo antes de «primera-apertura»
})

test('sin aprobarla: se guarda y se responde igual que antes (sin detalle nuevo) y los rechazados no se anotan', async () => {
  const antes = (await historial(admin)).total
  const dbg = await call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  assert.equal(dbg.status, 200)
  const tokenPedro = await entrar('pedro', 'pedro-12345')
  assert.equal((await call('PUT', `/permisos/${vero.id}`, { token: tokenPedro, body: { permisos: ['visitas.ver'] } })).status, 403)
  await esperar()
  const h = await historial(admin)
  assert.equal(h.total, antes + 2, 'el cambio de permisos y la entrada de Pedro; el rechazo no')
  for (const m of h.movimientos) assert.equal(m.detalle.completo, undefined)
  const cambio = h.movimientos.find((m) => m.modulo === 'Permisos')
  assert.equal(cambio.accion, 'Cambió sus permisos')
  assert.deepEqual(cambio.detalle.permisos, ['visitas.registrar'])
})

test('aprobada: permisos agregados y quitados con su nombre, a quién, resultado y desde dónde; sin texto de búsqueda hacia afuera', async () => {
  assert.equal((await aprobar({ 'historial-detalle-completo': true })).status, 200)
  assert.equal((await call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.ver'] } })).status, 200)
  await esperar()
  const m = await ultimo(admin, 'Permisos')
  const c = m.detalle.completo
  assert.equal(c.que, 'Quitó el permiso «Registrar visitas» y agregó «Ver visitas de todos»')
  assert.deepEqual(c.quitados, [{ campo: 'Permisos', valores: ['Registrar visitas'] }])
  assert.deepEqual(c.agregados, [{ campo: 'Permisos', valores: ['Ver visitas de todos'] }])
  assert.equal(c.objeto.tipo, 'Persona')
  assert.equal(c.objeto.nombre, 'Pedro Salud')
  assert.equal(c.resultado, 'hecho')
  assert.equal(c.dispositivo, 'Chrome 120 · Windows')
  assert.equal(c.buscable, undefined)
  assert.equal(m.objetivo, 'Pedro Salud')
  // la búsqueda también mira dentro del detalle
  assert.ok((await historial(admin, 'Ver visitas de todos')).movimientos.some((x) => x.id === m.id))
  assert.ok((await historial(admin, 'Chrome 120')).movimientos.some((x) => x.id === m.id))
  assert.ok(!(await historial(admin, 'Evidencias del cielo')).movimientos.length)
})

test('usuarios: nombre, componente y activo con antes → después; la contraseña nunca se guarda y el motivo se recorta a 300', async () => {
  const clave = 'Nueva-Clave-9999'
  const motivo = 'por error del equipo '.repeat(40)
  assert.equal((await call('PUT', `/usuarios/${pedro.id}`, { token: admin, body: { nombre: 'Pedro Renombrado', clave, motivo } })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${pedro.id}`, { token: admin, body: { activo: false, motivo: 'Se fue de vacaciones' } })).status, 200)
  await esperar()
  const movs = (await historial(admin)).movimientos.filter((m) => m.modulo === 'Usuarios')
  const nombre = movs.find((m) => m.detalle.completo?.cambios?.some((x) => x.campo === 'Nombre'))
  const cs = nombre.detalle.completo.cambios
  assert.deepEqual(cs.find((x) => x.campo === 'Nombre'), { campo: 'Nombre', antes: 'Pedro Salud', despues: 'Pedro Renombrado' })
  assert.deepEqual(cs.find((x) => x.campo === 'Contraseña'), { campo: 'Contraseña', despues: 'cambiada (no se guarda)' })
  assert.ok(nombre.detalle.completo.motivo.length <= 300 && nombre.detalle.completo.motivo.startsWith('por error'))
  const act = movs.find((m) => m.detalle.completo?.cambios?.some((x) => x.campo === 'Activo'))
  assert.deepEqual(act.detalle.completo.cambios.find((x) => x.campo === 'Activo'), { campo: 'Activo', antes: 'Sí', despues: 'No' })
  assert.equal(act.detalle.completo.motivo, 'Se fue de vacaciones')
  assert.ok((await historial(admin, 'vacaciones')).movimientos.some((x) => x.id === act.id), 'el motivo se busca')
  // la clave no está en ninguna parte del historial ni del archivo
  assert.ok(!JSON.stringify(await historial(admin)).includes(clave))
  assert.ok(!fs.readFileSync(process.env.DATOS_FILE, 'utf8').includes(clave))
  await call('PUT', `/usuarios/${pedro.id}`, { token: admin, body: { activo: true } })
})

test('rechazos: quien no tiene permiso queda anotado como «rechazado», con a quién intentó tocar y qué permisos pedía', async () => {
  const tokenVero = await entrar('vero', 'vero-12345')
  assert.equal((await call('PUT', `/permisos/${pedro.id}`, { token: tokenVero, body: { permisos: ['visitas.registrar', 'visitas.ver'] } })).status, 403)
  await esperar()
  const m = (await historial(admin)).movimientos.find((x) => x.detalle.completo?.resultado === 'rechazado' && x.nombre === 'Vero Vigilancia')
  assert.ok(m, 'el intento rechazado quedó')
  assert.equal(m.accion, 'Intento rechazado: Cambió sus permisos')
  assert.equal(m.objetivo, 'Pedro Renombrado')
  assert.ok(m.detalle.completo.razon)
  assert.deepEqual(m.detalle.completo.agregados, [{ campo: 'Permisos', valores: ['Registrar visitas'] }])
  assert.equal(m.detalle.fallido, true)
  // los 403 de «novedad pendiente» o de rutas inexistentes no se anotan
  const total = (await historial(admin)).total
  await call('GET', '/lo-que-no-existe', { token: tokenVero })
  await esperar()
  assert.equal((await historial(admin)).total, total)
})

test('componentes, evidencias, visitas, sesión y datos de la entidad dicen qué y sobre qué', async () => {
  await aprobar({ 'legal-datos-entidad': true })
  assert.equal((await call('PUT', `/componentes/${sa.id}`, { token: admin, body: { sigla: 'SAM' } })).status, 200)
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { nombre: 'Secretaría de Salud', ciudad: 'Valledupar' } })).status, 200)
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { nombre: 'Secretaría de Salud del Cesar', ciudad: 'Valledupar' } })).status, 200)
  await entrar('admin', 'Admin-1234')
  assert.equal((await call('POST', '/session', { body: { usuario: 'admin', clave: 'mala-clave-que-no-va' } })).status, 401)
  await esperar()
  const h = (await historial(admin)).movimientos
  const comp = h.find((m) => m.modulo === 'Componentes' && m.detalle.completo?.cambios?.some((x) => x.campo === 'Sigla'))
  assert.deepEqual(comp.detalle.completo.cambios.find((x) => x.campo === 'Sigla'), { campo: 'Sigla', antes: 'SA', despues: 'SAM' })
  assert.equal(comp.detalle.completo.objeto.tipo, 'Componente')
  const ent = h.find((m) => m.modulo === 'Ajustes' && m.detalle.completo?.cambios?.length)
  assert.deepEqual(ent.detalle.completo.cambios.find((x) => x.campo === 'Nombre de la entidad'), { campo: 'Nombre de la entidad', antes: 'Secretaría de Salud', despues: 'Secretaría de Salud del Cesar' })
  const ses = h.find((m) => m.modulo === 'Sesión' && m.detalle.completo?.resultado === 'rechazado')
  assert.ok(ses, 'el intento de entrada fallido queda como rechazado')
  assert.ok(!JSON.stringify(ses).includes('mala-clave'))
  const entro = h.find((m) => m.modulo === 'Sesión' && m.detalle.completo?.resultado === 'hecho')
  assert.equal(entro.detalle.completo.dispositivo, 'Chrome 120 · Windows')
})

test('alcance por rol: el administrador de componente ve el detalle solo de lo de su componente', async () => {
  carla = await entrar('carla', 'carla-12345')
  assert.equal((await call('PUT', `/permisos/${vero.id}`, { token: admin, body: { permisos: ['visitas.ver'] } })).status, 200)
  const dbg = await call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  assert.equal(dbg.status, 200)
  await esperar()
  const h = await historial(carla)
  const permisos = h.movimientos.filter((m) => m.modulo === 'Permisos')
  assert.ok(permisos.length && permisos.every((m) => m.objetivo !== 'Vero Vigilancia') && h.movimientos.every((m) => m.objetivo !== 'Vero Vigilancia'), 'no ve lo de otro componente')
  assert.ok(permisos.some((m) => m.objetivo === 'Pedro Renombrado' && m.detalle.completo?.quitados?.length))
  assert.equal((await call('GET', '/historial', { token: await entrar('vero', 'vero-12345') })).status, 403)
})

test('los movimientos antiguos (sin detalle) se ven con su texto de hoy; y retirar la novedad oculta el detalle', async () => {
  const viejo = (await historial(admin)).movimientos.find((m) => m.modulo === 'Permisos' && !m.detalle.completo)
  assert.ok(viejo, 'el de antes de aprobarla')
  assert.equal(viejo.accion, 'Cambió sus permisos')
  assert.equal(viejo.detalle.completo, undefined)
  await aprobar({ 'historial-detalle-completo': false })
  const h = await historial(admin)
  assert.ok(h.movimientos.every((m) => m.detalle.completo === undefined))
  assert.ok(!JSON.stringify(h).includes('buscable'))
})

test('seguridad del detalle: recorta valores, redacta nombres sensibles, omite imágenes y limita el total a 4 KB', async () => {
  const { recortar, valorSeguro, motivoDe, ajustar, comparar, dispositivo, nombrePermiso } = await import('../server/src/historialDetalle.js')
  assert.equal(recortar('ab cd '.repeat(100)).length, 200)
  assert.equal(recortar('data:image/png;base64,AAAA'), '[omitido]')
  assert.equal(recortar('A'.repeat(300)), '[omitido]', 'un texto codificado largo no se guarda')
  assert.equal(recortar('uno\n\n   dos'), 'uno dos')
  for (const campo of ['clave', 'Contraseña', 'hash', 'token', 'firma', 'foto', 'cédula', 'documento', 'password']) assert.equal(valorSeguro(campo, 'secreto'), '[no se guarda]', campo)
  assert.equal(valorSeguro('Nombre', 'Ana'), 'Ana')
  assert.equal(motivoDe({ motivo: 'ab '.repeat(500) }).length, 300)
  assert.equal(motivoDe({ motivo: 5 }), null)
  assert.equal(motivoDe({}), null)
  assert.equal(nombrePermiso('visitas.ver'), 'Ver visitas de todos')
  assert.equal(nombrePermiso('no.existe'), 'no.existe')
  const campos = { Permisos: Array.from({ length: 150 }, (_, i) => `Permiso número ${i} con un nombre bastante largo para llenar`) }
  const { agregados } = comparar({ campos: { Permisos: [] } }, { campos })
  const c = ajustar({ que: 'x', cambios: [], agregados, quitados: [], buscable: 'b'.repeat(700) })
  assert.ok(JSON.stringify(c).length <= 4096)
  assert.ok(c.recortado > 0)
  assert.equal(dispositivo('Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36; wv)'), 'App del celular · Android')
  assert.equal(dispositivo(''), 'Dispositivo desconocido')
  assert.ok(dispositivo('x'.repeat(5000)).length < 40)
})

test('actas y visitas: el acta con su número y formato, crear y borrar el borrador, y la visita con su municipio', async () => {
  const ap = await aprobar({ 'historial-detalle-completo': true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, 'actas-borrar-borradores': true, papelera: true })
  assert.equal(ap.status, 200, JSON.stringify(ap.data))
  await call('PUT', '/control/permisos', { body: { permisos: { 'visitas-mapa': true } }, headers: DEV })
  const tokenPedro = await entrar('pedro', 'Nueva-Clave-9999')
  const creada = await call('POST', '/actas', { token: tokenPedro, body: { tipo: 'inspeccion-preparacion' } })
  assert.equal(creada.status, 201, JSON.stringify(creada.data))
  const idActa = creada.data.acta.id
  assert.equal((await call('PUT', `/actas/${idActa}`, { token: tokenPedro, body: { datos: { ...creada.data.acta.datos, ciudad: 'Valledupar' } } })).status, 200)
  const v = await call('POST', '/visitas', { token: tokenPedro, body: { lat: 10.47, lng: -73.24, tipo: 'Restaurante', nota: 'x' } })
  await esperar()
  const h = (await historial(admin)).movimientos
  const nueva = h.find((m) => m.modulo === 'Actas' && m.accion === 'Creó un acta')
  assert.equal(nueva.detalle.completo.objeto.tipo, 'Acta')
  assert.match(nueva.detalle.completo.objeto.descripcion, /Pedro|Preparaci|Inspecci|Formato|·/i)
  assert.ok(nueva.detalle.completo.cambios.some((x) => x.campo === 'Estado' && x.despues === 'Borrador'))
  const edit = h.find((m) => m.modulo === 'Actas' && m.accion === 'Llenó o cambió un acta')
  assert.ok(edit.detalle.completo.cambios.some((x) => x.campo === 'Campos del acta' && /ciudad/.test(x.despues)))
  assert.ok(!JSON.stringify(edit).includes('Valledupar'), 'el contenido del acta no se guarda, solo qué campos cambiaron')
  if (v.status === 201) assert.ok(h.some((m) => m.modulo === 'Visitas' && m.detalle.completo?.objeto?.tipo === 'Visita'))
  assert.equal((await call('DELETE', `/actas/${idActa}`, { token: tokenPedro })).status, 403, 'sin el permiso')
  await call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.borrar'] } })
  assert.equal((await call('DELETE', `/actas/${idActa}`, { token: tokenPedro })).status, 204)
  await esperar()
  const borrada = (await historial(admin)).movimientos.find((m) => m.modulo === 'Actas' && m.accion.startsWith('Borró un borrador'))
  assert.ok(borrada.detalle.completo.cambios.some((x) => x.campo === 'Estado' && x.despues === 'En la papelera'))
})

test('a prueba de fallos: si falla el «antes» o el «después», la petición responde exactamente igual y el movimiento se guarda sin el cambio', async () => {
  const { fallosParaPruebas } = await import('../server/src/historialDetalle.js')
  const pedir = () => call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  const normal = await pedir()
  assert.equal(normal.status, 200)
  for (const fallo of ['lectura', 'despues']) {
    fallosParaPruebas.fallar = fallo
    try {
      const antes = (await historial(admin)).total
      const r = await pedir()
      assert.equal(r.status, normal.status, fallo)
      assert.deepEqual(r.data, normal.data, fallo)
      await esperar()
      const h = await historial(admin)
      assert.equal(h.total, antes + 1, `${fallo}: el movimiento se guarda igual`)
      const m = h.movimientos.find((x) => x.modulo === 'Permisos')
      assert.equal(m.accion, 'Cambió sus permisos')
      assert.ok(!m.detalle.completo?.cambios?.length && !m.detalle.completo?.agregados?.length, `${fallo}: sin inventar cambios`)
    } finally {
      fallosParaPruebas.fallar = null
    }
  }
})

test('privacidad: con varios destinatarios, todos los correos salen tapados y solo hasta cinco', async () => {
  const { taparLista } = await import('../server/src/historialDetalle.js')
  assert.equal(taparLista('ana@correo.co; luis@otro.com, maria@x.org  pedro@y.net'), 'a**@correo.co, l***@otro.com, m****@x.org, p****@y.net')
  const siete = taparLista('a1@x.co,b2@x.co,c3@x.co,d4@x.co,e5@x.co,f6@x.co,g7@x.co')
  assert.ok(siete.endsWith('y 2 más') && !/[a-g]\d@/.test(siete))
  assert.equal(taparLista('esto-no-es-correo'), '***')
  assert.equal(taparLista(''), '')
})

test('sensibles: dev_key, api_key, apikey, private, llave, pin, otp, codigo, key y las anteriores no se guardan', async () => {
  const { esSensible, valorSeguro } = await import('../server/src/historialDetalle.js')
  for (const campo of ['key', 'dev_key', 'DEV_KEY', 'api_key', 'apiKey', 'apikey', 'private_key', 'privateKey', 'llave', 'Llave de acceso', 'pin', 'PIN', 'otp', 'codigo', 'Código', 'codigoOtp', 'clave', 'token']) {
    assert.ok(esSensible(campo), campo)
    assert.equal(valorSeguro(campo, 'valor-secreto'), '[no se guarda]', campo)
  }
  for (const campo of ['Nombre', 'Permisos', 'Componente', 'Subcomponente principal', 'Estado', 'Campos del acta', 'Nombre de la entidad', 'Correo', 'Líder']) assert.ok(!esSensible(campo), campo)
})

test('rendimiento: sin la novedad ninguna lectura extra; con ella, antes liviano y después de responder (nunca la imagen ni el acta completa)', async () => {
  const det = await import('../server/src/historialDetalle.js')
  const his = await import('../server/src/historial.js')
  const pedir = () => call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  // sin la novedad (retirada en una prueba anterior)
  await aprobar({ 'historial-detalle-completo': false })
  await pedir() // calienta lo recordado
  const a0 = [det.lecturas.n, his.estadoDetalle.lecturas]
  for (let i = 0; i < 6; i++) await pedir()
  await call('GET', '/usuarios', { token: admin })
  await esperar()
  assert.equal(det.lecturas.n, a0[0], 'sin la novedad: cero lecturas del detalle')
  assert.equal(his.estadoDetalle.lecturas, a0[1], 'sin la novedad: el estado de la novedad no se relee en cada petición')
  // con la novedad: un cambio de permisos = 1 lectura antes (la persona) y, ya respondida, otra de la persona más las de nombres
  await aprobar({ 'historial-detalle-completo': true })
  await pedir()
  await esperar()
  const b0 = det.lecturas.n
  await pedir()
  await esperar()
  assert.ok(det.lecturas.n - b0 <= 4, 'en total: persona antes, persona después y los nombres de componentes y subcomponentes')
  // el «antes», que es lo que espera la petición, es UNA sola lectura liviana (nunca la imagen ni el acta con sus firmas)
  for (const ruta of [`/permisos/${pedro.id}`, '/componentes/1', '/actas/1', '/evidencias/1', '/legal/entidad']) {
    const x = det.lecturas.n
    await det.capturarAntes(ruta === '/legal/entidad' ? 'PUT' : 'DELETE', ruta)
    assert.ok(det.lecturas.n - x <= 1, `${ruta}: una lectura como máximo`)
  }
  // ni el PDF ni ninguna consulta (GET) toman el «antes»
  const y = det.lecturas.n
  await det.capturarAntes('GET', '/actas/1/pdf')
  assert.equal(det.lecturas.n, y)
  // un GET (como el PDF) no lee nada del detalle
  const g0 = det.lecturas.n
  await call('GET', '/usuarios', { token: admin })
  await esperar()
  assert.equal(det.lecturas.n, g0)
})
