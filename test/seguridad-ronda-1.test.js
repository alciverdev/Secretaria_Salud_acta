import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { after, before, test } from 'node:test'

// NOVEDAD:seguridad-ronda-1 — SOLO datos inventados (cédulas 1000000xxx, contratos 2026088xxx, correos @example.com): nunca datos reales.
// Interna: sin aprobarla el servidor se comporta como siempre; aprobada (o con la clave del desarrollador) aplica los cinco endurecimientos.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ronda1-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: path.join(dir, 'correos.json'),
  APP_URL: 'https://app.prueba.example',
  DATABASE_URL: '',
})

let server
let u
let datosJs
let authJs
let actJs
let reiniciar
let admin
let sa
let vsp
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, tipo, data: tipo.includes('json') ? await r.json() : null }
}
const aprobar = async (id, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  add(id)
  const r = await call('PUT', '/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200)
}
const ronda = (v = true) => aprobar('seguridad-ronda-1', v)
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))

// PNG gris de ancho x alto (todo en cero): pesa muy poco comprimido y se infla a ancho*alto bytes
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
const bloque = (tipo, d) => { const t = Buffer.concat([Buffer.from(tipo), d]); const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]) }
function png(ancho, alto) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 0
  const fila = Buffer.alloc(ancho + 1)
  const crudo = Buffer.concat(Array.from({ length: alto }, () => fila))
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloque('IHDR', ihdr), bloque('IDAT', zlib.deflateSync(crudo)), bloque('IEND', Buffer.alloc(0))]).toString('base64')
}
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  ;({ reiniciarLimites: reiniciar } = await import('../server/src/security.js'))
  datosJs = await import('../server/src/datos.js')
  authJs = await import('../server/src/auth.js')
  actJs = await import('../server/src/activacion.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar('usuarios-acceso')
  await aprobar('componentes')
  await aprobar('admin-componente')
  await aprobar('actas-digitales')
  await aprobar('firma-usuario')
  admin = await entrar('admin', 'Admin-1234')
  sa = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  vsp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Vigilancia en Salud Pública', sigla: 'VSP' } })).data.componente
})
after(() => {
  server.close()
  server.closeAllConnections?.() // no esperar a que venzan las conexiones abiertas: el archivo termina antes del tope de 60 s de la suite
  fs.rmSync(dir, { recursive: true, force: true })
})
const crear = async (usuario, nombre, extra) => {
  const r = await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: 'Clave-12345', ...extra } })
  assert.equal(r.status, 201, JSON.stringify(r.data))
  return r.data.usuario
}

test('la novedad está registrada: nueva, interna (sin pantalla ni guía), justo después de contratos-adiciones-fechas y antes de primera-apertura', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const i = NOVEDADES.findIndex((x) => x.id === 'seguridad-ronda-1')
  assert.ok(i > 0)
  assert.equal(NOVEDADES[i - 1].id, 'contratos-adiciones-fechas')
  assert.equal(NOVEDADES[i + 1].id, 'contratos-adiciones-pago-unico') // las dos novedades de adiciones posteriores van entre ella y «primera-apertura»
  assert.equal(NOVEDADES[i + 14].id, 'primera-apertura')
  assert.equal(NOVEDADES[i].interna, true)
  assert.equal(NOVEDADES[i].pasos, undefined)
  assert.equal(novedadAprobada({}, 'seguridad-ronda-1'), false)
})

// ---------- 1. token ----------
test('token: sin la novedad todo sigue como hoy; con ella, solo valen tokens con 2 segmentos y «Salir» revoca la forma canónica', async () => {
  await aprobar('sesion-cierre-real')
  await crear('pedro', 'Pedro Prueba', { componenteId: sa.id })
  await crear('maria', 'María Prueba', { componenteId: sa.id })
  // SIN la novedad: un token con un segmento de más todavía vale (y esquiva la revocación): idéntico a hoy
  const P = await entrar('pedro', 'Clave-12345')
  assert.equal((await call('GET', '/session', { token: `${P}.x` })).status, 200)
  assert.equal((await call('POST', '/session/salir', { token: P })).status, 200)
  assert.equal((await call('GET', '/session', { token: P })).status, 401)
  assert.equal((await call('GET', '/session', { token: `${P}.x` })).status, 200, 'hoy: el texto de más esquiva la revocación')
  // CON la novedad
  await ronda()
  const T = await entrar('maria', 'Clave-12345')
  assert.equal((await call('GET', '/session', { token: T })).status, 200)
  assert.equal((await call('GET', '/session', { token: `${T}.x` })).status, 401, '3 segmentos: no vale ni sin revocar')
  assert.equal((await call('GET', '/session', { token: `${T}.` })).status, 401)
  assert.equal((await call('GET', '/session', { token: `${T}.a.b` })).status, 401)
  assert.equal((await call('GET', '/session', { token: `.${T}` })).status, 401)
  assert.equal((await call('GET', '/session', { token: T })).status, 200, 'el bueno sigue valiendo')
  assert.equal((await call('POST', '/session/salir', { token: T })).status, 200)
  for (const t of [T, `${T}.x`, `${T}.`]) assert.equal((await call('GET', '/session', { token: t })).status, 401)
  assert.equal((await call('POST', '/session/salir', { token: `${T}.x` })).status, 401)
  // la forma canónica es lo que se revoca
  assert.equal(authJs.tokenCanonico('a.b.c'), 'a.b')
  assert.equal(authJs.tokenCanonico('a.b'), 'a.b')
  assert.equal(authJs.claveRevocado(authJs.tokenCanonico(`${T}.x`)), authJs.claveRevocado(T))
  await ronda(false)
})

// ---------- 2. identidad ----------
test('identidad: con la novedad, quien revisa debe tener la suya verificada (3 rutas); el administrador general no; no se aprueba a quien no cargó su foto', async () => {
  await aprobar('identidad-verificacion')
  const carla = await crear('carla', 'Carla Admin', { rol: 'admin-componente', adminComponentes: [sa.id] })
  const pedro = await datosJs.usuarioPorNombre('pedro')
  const lucia = await crear('lucia', 'Lucía Otra', { componenteId: vsp.id })
  const C = await entrar('carla', 'Clave-12345')
  const decidirV = async (id, token, body) => call('PUT', `/identidad/${id}/decision`, { token, body: { ...body, version: (await call('GET', `/identidad/${id}`, { token })).data.version } })
  const rutas = (id) => [['GET', `/identidad/${id}`], ['GET', `/identidad/${id}/archivo/foto`], ['PUT', `/identidad/${id}/decision`, { aprobar: true }]]
  const ir = (id) => Promise.all(rutas(id).map(([m, p, body]) => call(m, p, { token: C, body })))
  await datosJs.actualizarUsuario(pedro.id, { identidad: 'en_revision' })
  await datosJs.actualizarUsuario(carla.id, { identidad: 'pendiente' })
  // SIN la novedad: la administradora con la identidad pendiente todavía puede (hoy)
  assert.equal((await call('GET', `/identidad/${pedro.id}`, { token: C })).status, 200)
  await ronda()
  for (const estado of ['pendiente', 'correo', 'cedula', 'foto', 'en_revision', 'rechazada']) {
    await datosJs.actualizarUsuario(carla.id, { identidad: estado })
    for (const r of await ir(pedro.id)) {
      assert.equal(r.status, 403, estado)
      assert.equal(r.data.code, 'IDENTIDAD_PENDIENTE', estado)
    }
  }
  // verificada → pasa en su componente; en otro componente, 404
  await datosJs.actualizarUsuario(carla.id, { identidad: 'verificada' })
  assert.equal((await call('GET', `/identidad/${pedro.id}`, { token: C })).status, 200)
  assert.equal((await call('GET', `/identidad/${pedro.id}/archivo/foto`, { token: C })).status, 404, 'sin archivo: 404 de siempre, ya no 403')
  assert.equal((await call('GET', `/identidad/${lucia.id}`, { token: C })).status, 404)
  assert.equal((await call('GET', `/identidad/${lucia.id}/archivo/foto`, { token: C })).status, 404)
  assert.equal((await call('PUT', `/identidad/${lucia.id}/decision`, { token: C, body: { aprobar: true } })).status, 404)
  // el administrador general no necesita validar su identidad
  assert.equal((await call('GET', `/identidad/${pedro.id}`, { token: admin })).status, 200)
  // quien aún no cargó su foto (estado «foto») no se aprueba ni se rechaza
  await datosJs.actualizarUsuario(pedro.id, { identidad: 'foto' })
  const f = await decidirV(pedro.id, C, { aprobar: true })
  assert.equal(f.status, 409)
  assert.equal((await datosJs.usuarioPorId(pedro.id)).identidad, 'foto')
  await datosJs.actualizarUsuario(pedro.id, { identidad: 'en_revision' })
  // no se aprueba una revisión sin su foto (409), ni siquiera si el estado es «en revisión»
  const sinFoto = await decidirV(pedro.id, C, { aprobar: true })
  assert.equal(sinFoto.status, 409)
  assert.equal(sinFoto.data.code, 'SIN_FOTO')
  assert.equal((await datosJs.usuarioPorId(pedro.id)).identidad, 'en_revision')
  await datosJs.guardarArchivo(pedro.id, 'foto', 'image/jpeg', Buffer.from('foto de prueba'))
  assert.equal((await decidirV(pedro.id, C, { aprobar: true })).status, 200)
  assert.equal((await datosJs.usuarioPorId(pedro.id)).identidad, 'verificada')
  // las rutas de la propia persona (datos, cédula, foto, mi-foto) no cambian: una persona con la identidad pendiente puede completarla
  const L = await entrar('lucia', 'Clave-12345')
  assert.equal((await call('GET', '/identidad', { token: L })).status, 200)
  // sin la novedad: «foto» se podía aprobar (hoy)
  await ronda(false)
  await datosJs.actualizarUsuario(carla.id, { identidad: 'pendiente' })
  await datosJs.actualizarUsuario(pedro.id, { identidad: 'foto' })
  assert.equal((await call('PUT', `/identidad/${pedro.id}/decision`, { token: C, body: { aprobar: true } })).status, 200)
  await aprobar('identidad-verificacion', false)
})

// ---------- 3. borrar datos ----------
test('borrar datos: con la novedad los enlaces vigentes dejan de servir, la cuenta queda «borrada» y no se reactiva; la ficha del contrato se conserva; sin ella, como hoy', async () => {
  await aprobar('contratos-carga')
  await aprobar('contratos-actas-inicio')
  await aprobar('primer-ingreso-cedula')
  await aprobar('borrar-mis-datos')
  const dia = (n) => { const d = new Date(`${actJs.hoyColombia()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
  let n = 0
  const sembrar = async () => {
    const numero = `2026088${String(++n).padStart(3, '0')}`
    const cedula = `10000008${String(n).padStart(2, '0')}`
    const r = await datosJs.crearContratoConCuenta({ numero, ficha: { numeroContrato: numero, numeroDocumento: cedula, nombres: 'Prueba', apellidos: 'Inventada', correo: 'prueba@example.com', valorTotal: 8000000, plazoMeses: 8, plazoDias: 0 }, obligaciones: [], componenteId: sa.id, cargadoPor: 1, usuario: cedula, nombre: `Prueba ${n} Inventada`, hash: await authJs.hashClave('Aleatoria-Vieja-1!') })
    assert.equal(r.estado, 'creado')
    assert.equal((await datosJs.guardarActaDeContrato({ contratoId: r.contrato.id, acta: { numeroActa: `AIC-88${n}`, fechaInicio: dia(-10), fechaFin: dia(60), fechaSuscripcion: dia(-10), anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [] }, cargadoPor: 1 })).estado, 'creado')
    const token = actJs.nuevoToken()
    assert.equal((await datosJs.crearActivacion({ contratoId: r.contrato.id, tokenHash: actJs.sha(token), correo: 'prueba@example.com', vence: Date.now() + 7 * 86400000, creadoPor: 1 })).estado, 'creado')
    return { userId: r.usuario.id, contratoId: r.contrato.id, token }
  }
  const completar = (token) => call('POST', '/primer-ingreso/completar', { body: { token, clave: 'Nueva-Clave-9!', clave2: 'Nueva-Clave-9!', correo: 'prueba@example.com', acepto: true } })
  const borrar = (id) => call('POST', `/usuarios/${id}/borrar-datos`, { token: admin, body: { confirmo: true } })
  const fichaDe = (id) => JSON.stringify(datos().contratos.find((c) => c.id === id).ficha)

  // CON la novedad
  await ronda()
  await reiniciar()
  const a = await sembrar()
  const antes = fichaDe(a.contratoId)
  assert.equal((await borrar(a.userId)).status, 200)
  const d = datos()
  assert.ok(d.activaciones.filter((x) => x.user_id === a.userId).every((x) => x.estado !== 'vigente'), 'ningún enlace vigente')
  assert.equal(d.users.find((x) => x.id === a.userId).acceso, 'borrada')
  assert.equal(d.users.find((x) => x.id === a.userId).activo, false)
  const v = await call('POST', '/primer-ingreso/validar', { body: { token: a.token } })
  assert.equal(v.status, 400)
  const r = await completar(a.token)
  assert.equal(r.status, 400)
  assert.equal(r.data.code, 'ENLACE_INVALIDO')
  assert.equal(r.data.token, undefined)
  assert.equal(datos().users.find((x) => x.id === a.userId).activo, false, 'no se reactivó')
  assert.equal(fichaDe(a.contratoId), antes, 'la ficha del contrato se conserva intacta')
  assert.equal(JSON.parse(antes).valorTotal, 8000000)
  // una cuenta borrada ANTES de la novedad (acceso «invitada» y enlace vigente) tampoco se reactiva, ni siquiera llamando directo a activarCuenta
  const b = await sembrar()
  await datosJs.actualizarUsuario(b.userId, { borrado: { hecho: new Date().toISOString(), por: 1 } })
  assert.equal((await completar(b.token)).status, 400)
  assert.equal((await datosJs.activarCuenta({ tokenHash: actJs.sha(b.token), hash: await authJs.hashClave('Nueva-Clave-9!'), correo: 'x@example.com', hoy: actJs.hoyColombia(), rechazarBorrados: true })).estado, 'invalido')
  assert.equal((await datosJs.usuarioPorId(b.userId)).activo, false)
  // la persona sin borrar sigue activándose con normalidad
  const c = await sembrar()
  const ok = await completar(c.token)
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.ok(ok.data.token)

  // SIN la novedad: idéntico a hoy (el enlace vigente de una cuenta borrada todavía la reactiva)
  await ronda(false)
  await reiniciar()
  const e = await sembrar()
  assert.equal((await borrar(e.userId)).status, 200)
  assert.equal(datos().users.find((x) => x.id === e.userId).acceso, 'invitada', 'sin la novedad el acceso no cambia')
  assert.ok(datos().activaciones.some((x) => x.user_id === e.userId && x.estado === 'vigente'))
  assert.equal((await completar(e.token)).status, 200)
})

// ---------- 4. PDF de actas ----------
test('actas: sin la novedad se acepta todo como hoy; con ella, firmas de hasta 1200 px, tope de cantidad y de peso, texto libre acotado, y lo ya guardado se sigue generando', async () => {
  await call('PUT', `/usuarios/${(await datosJs.usuarioPorNombre('maria')).id}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.usar'] } })
  const M = await entrar('maria', 'Clave-12345')
  const GRANDE = png(4000, 4000)
  const MEDIA = png(1200, 600)
  const nueva = async () => { const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } }); assert.equal(c.status, 201, JSON.stringify(c.data)); return c.data.acta }
  const guardar = (a, extra) => call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...a.datos, ...extra } } })
  const conFirmas = (a, lista) => ({ firmas: { ...a.datos.firmas, establecimiento: lista.map((firma) => ({ nombre: 'X', firma })) } })
  const a = await nueva()
  // SIN la novedad: todo se guarda (como hoy), incluida una firma de 4000x4000 y un texto de 100 000 caracteres sin espacios
  const gr = await guardar(a, conFirmas(a, [GRANDE]))
  assert.equal(gr.status, 200, JSON.stringify(gr.data))
  const largo = 'a'.repeat(100000)
  assert.equal((await guardar(a, { notaLarga: largo })).status, 200)
  // CON la novedad
  await ronda()
  const r1 = await guardar(a, conFirmas(a, [GRANDE]))
  assert.equal(r1.status, 400)
  assert.equal(r1.data.code, 'FIRMA_DEMASIADO_GRANDE')
  assert.match(r1.data.error, /1200/)
  assert.equal((await guardar(a, conFirmas(a, [MEDIA, FIRMA]))).status, 200, 'una firma normal sí')
  // cantidad
  const muchas = await guardar(a, conFirmas(a, Array.from({ length: 41 }, () => FIRMA)))
  assert.equal(muchas.status, 400)
  assert.equal(muchas.data.code, 'FIRMA_DEMASIADO_GRANDE')
  assert.equal((await guardar(a, conFirmas(a, Array.from({ length: 40 }, () => FIRMA)))).status, 200)
  // peso acumulado: 20 firmas de 1200x1200 (28,8 millones de píxeles)
  const cuadrada = png(1200, 1200)
  const pesado = await guardar(a, conFirmas(a, Array.from({ length: 20 }, () => cuadrada)))
  assert.equal(pesado.status, 400)
  assert.match(pesado.data.error, /entre todas/)
  // textos libres
  const t1 = await guardar(a, { notaLarga: largo })
  assert.equal(t1.status, 400)
  assert.equal(t1.data.code, 'DATOS_INVALIDOS')
  assert.equal((await guardar(a, { notaLarga: 'a'.repeat(5001) })).status, 400)
  assert.equal((await guardar(a, { notaLarga: 'a'.repeat(5000) })).status, 200)
  // un campo que el formato NO declara como tabla no recibe el tope de celda: es texto (5 000); el de 2 000 es solo para las columnas de una tabla real del formato (ver la prueba de formatos reales)
  assert.equal((await guardar(a, { tabla: [{ c: 'b'.repeat(2001) }] })).status, 200, 'sin tabla declarada: texto de 5 000')
  assert.equal((await guardar(a, { tabla: [{ c: 'b'.repeat(5001) }] })).status, 400)
  // lo que ya estaba guardado sin la novedad se sigue abriendo y generando (el PDF parte las palabras larguísimas)
  const b = await nueva()
  await ronda(false)
  assert.equal((await guardar(b, { ...conFirmas(b, [GRANDE]), notaLarga: largo, establecimiento: 'W'.repeat(30000) })).status, 200)
  await ronda()
  const ver = await call('GET', `/actas/${b.id}`, { token: M })
  assert.equal(ver.status, 200)
  assert.equal(ver.data.acta.datos.notaLarga.length, 100000, 'lo guardado no cambia')
  const pdf = await fetch(`${u}/actas/${b.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })
  assert.equal(pdf.status, 200)
  assert.equal((await pdf.arrayBuffer()).byteLength > 1000, true)
  // cortarPalabras: nada se pierde y ninguna palabra pasa del tope
  const { cortarPalabras, PALABRA_MAX } = await import('../server/src/rondaSeguridad.js')
  const cortado = cortarPalabras('z'.repeat(1000) + ' hola mundo')
  assert.equal(cortado.replace(/ /g, ''), 'z'.repeat(1000) + 'holamundo')
  assert.ok(Math.max(...cortado.split(' ').map((x) => x.length)) <= PALABRA_MAX)
  assert.equal(cortarPalabras('texto normal con espacios'), 'texto normal con espacios')
  // la firma guardada en «Mi firma»: con la novedad, de hasta 1200 px
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: GRANDE } })).status, 400)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: MEDIA } })).status, 200)
  await ronda(false)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: GRANDE } })).status, 200, 'sin la novedad, como hoy')
})

test('PDF: con la novedad, cada persona puede pedir hasta 60 PDF por hora; sin ella, sin tope', async () => {
  const M = await entrar('maria', 'Clave-12345')
  await reiniciar()
  const pedir = () => call('GET', '/actas/999999/pdf', { token: M })
  await ronda(false)
  for (let i = 0; i < 65; i++) assert.equal((await pedir()).status, 404)
  await reiniciar()
  await ronda()
  for (let i = 0; i < 60; i++) assert.equal((await pedir()).status, 404, `pedido ${i + 1}`)
  const r = await pedir()
  assert.equal(r.status, 429)
  assert.equal(r.data.code, 'DEMASIADOS_PDF')
  // el tope es por persona: otra no lo siente
  const P = await entrar('pedro', 'Clave-12345')
  assert.equal((await call('GET', '/actas/999999/pdf', { token: P })).status, 404)
  await ronda(false)
  await reiniciar()
  assert.equal((await pedir()).status, 404)
})

test('con la clave del desarrollador la novedad se activa aunque no esté aprobada (como las demás)', async () => {
  await ronda(false)
  const { rondaActiva } = await import('../server/src/rondaSeguridad.js')
  assert.equal(await rondaActiva({ headers: {} }), false)
  assert.equal(await rondaActiva({ headers: { 'x-dev-key': process.env.DEV_KEY } }), true)
})


// =====================================================================================================================================================
// Correcciones tras la revisión independiente (Codex): A1..A11, B, C, D, E, F y G. Todo con la novedad aprobada; cada punto prueba también «sin la novedad, idéntico a hoy».
// =====================================================================================================================================================
const IVC = {
  ciudad: 'Valledupar', fecha: '2026-11-05', funcionarios: 'María Prueba', entidad: 'Secretaría de Salud Departamental del Cesar', establecimiento: 'Restaurante El Buen Sabor', direccion: 'Calle 16 # 12-34',
  correo: 'contacto@example.com', fin: 'verificar condiciones sanitarias', atendido: 'Carlos López', atendidoCc: '1000000111', atendidoCalidad: 'administrador', objetivo: 'Inspección sanitaria', antecedentes: 'NO', desarrollo: 'Se recorrieron las áreas.',
}
const diaDe = (n) => { const d = new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
let nContrato = 200
/** Un contrato (con su cuenta, su acta y, si se pide, un enlace de primer ingreso vigente). Datos inventados. */
async function sembrarContrato({ ficha = {}, acta = {}, enlace = false, comp = null } = {}) {
  const n = ++nContrato
  const numero = `2026088${String(n).padStart(3, '0')}`
  const cedula = `1000009${String(n).padStart(3, '0')}`
  const r = await datosJs.crearContratoConCuenta({ numero, ficha: { numeroContrato: numero, numeroDocumento: cedula, nombres: 'Prueba', apellidos: 'Inventada', correo: `p${n}@example.com`, valorTotal: 8000000, mensualidad: 1000000, plazoMeses: 8, plazoDias: 0, ...ficha }, obligaciones: [], componenteId: (comp ?? sa).id, cargadoPor: 1, usuario: cedula, nombre: `Prueba ${n} Inventada`, hash: await authJs.hashClave('Aleatoria-Vieja-1!') })
  assert.equal(r.estado, 'creado')
  assert.equal((await datosJs.guardarActaDeContrato({ contratoId: r.contrato.id, acta: { numeroActa: `AIC-R${n}`, fechaInicio: diaDe(-10), fechaFin: diaDe(60), fechaSuscripcion: diaDe(-10), anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [], ...acta }, cargadoPor: 1 })).estado, 'creado')
  const out = { userId: r.usuario.id, contratoId: r.contrato.id, numero, cedula }
  if (enlace) {
    out.token = actJs.nuevoToken()
    assert.equal((await datosJs.crearActivacion({ contratoId: r.contrato.id, tokenHash: actJs.sha(out.token), correo: `p${n}@example.com`, vence: Date.now() + 7 * 86400000, creadoPor: 1 })).estado, 'creado')
  }
  return out
}
const vigentesDe = (userId) => (datos().activaciones ?? []).filter((x) => x.user_id === userId && x.estado === 'vigente').length
const correosEnviados = () => { try { return JSON.parse(fs.readFileSync(process.env.CORREO_SIMULADO, 'utf8')) } catch { return [] } }
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms))
// JPEG mínimo con (o sin) bloque de medidas
const jpegCon = (ancho, alto) => 'data:image/jpeg;base64,' + Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00'),
  Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]),
  Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, 0xff, 0xd9]),
]).toString('base64')
const JPEG_SIN_MEDIDAS = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\x00\x00\x01\x00\x01\x00\x00'), Buffer.alloc(8), Buffer.from([0xff, 0xd9])]).toString('base64')

// ---------- A1 + A2: borrar datos, junto y una sola vez; una cuenta borrada no vuelve ----------
test('A1 borrar datos: con la novedad todo se confirma JUNTO (una sola escritura), dos a la vez dan un solo borrado y uno nuevo se rechaza; sin ella, como hoy', async () => {
  await aprobar('borrar-mis-datos')
  const borrar = (id) => call('POST', `/usuarios/${id}/borrar-datos`, { token: admin, body: { confirmo: true } })
  const persona = async () => {
    const c = await sembrarContrato({ enlace: true })
    await datosJs.guardarArchivo(c.userId, 'foto', 'image/jpeg', Buffer.from('foto de prueba'))
    await datosJs.guardarArchivo(c.userId, 'firma', 'image/png', Buffer.from('firma de prueba'))
    await datosJs.crearAviso(c.userId, { titulo: 'Aviso de prueba' })
    return c
  }
  await ronda()
  await reiniciar()
  const a = await persona()
  const [r1, r2] = await Promise.all([borrar(a.userId), borrar(a.userId)])
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409], 'un reenvío a la vez no vuelve a borrar')
  const d = datos()
  assert.equal(Object.keys(d.archivos ?? {}).filter((k) => k.startsWith(`${a.userId}:`)).length, 0, 'sin archivos')
  assert.equal((d.avisos ?? []).filter((x) => x.user_id === a.userId).length, 0, 'sin avisos')
  assert.equal(vigentesDe(a.userId), 0, 'sin enlaces vigentes')
  const cuenta = d.users.find((x) => x.id === a.userId)
  assert.equal(cuenta.acceso, 'borrada')
  assert.equal(cuenta.activo, false)
  assert.ok(cuenta.borrado.hecho)
  assert.equal((await borrar(a.userId)).data.code, 'YA_BORRADA')
  // todo en UNA escritura del archivo de datos
  const b = await persona()
  let escrituras = 0
  const renombrar = fs.renameSync
  fs.renameSync = (x, y) => { if (path.resolve(String(y)) === path.resolve(process.env.DATOS_FILE)) escrituras++; return renombrar(x, y) }
  try { assert.equal((await datosJs.borrarDatosDePersona({ id: b.userId, hash: 'hash-de-prueba', por: 1 })).estado, 'ok') } finally { fs.renameSync = renombrar }
  assert.equal(escrituras, 1, 'archivos, avisos, enlaces y cuenta en una sola escritura')
  assert.equal((await datosJs.borrarDatosDePersona({ id: b.userId, hash: 'otro', por: 1 })).estado, 'ya-borrada')
  assert.equal((await datosJs.borrarDatosDePersona({ id: 987654, hash: 'x', por: 1 })).estado, 'sin-persona')
  // SIN la novedad: como hoy (se puede repetir el borrado y el acceso no cambia)
  await ronda(false)
  const c = await persona()
  assert.equal((await borrar(c.userId)).status, 200)
  assert.equal((await borrar(c.userId)).status, 200)
  assert.equal(datos().users.find((x) => x.id === c.userId).acceso, 'invitada')
})

test('A2 una cuenta borrada no se reactiva ni se le pone clave nueva, no inicia sesión, su sesión no vale y una adición tampoco la activa; sin la novedad, como hoy', async () => {
  await ronda()
  await reiniciar()
  const k = await sembrarContrato()
  assert.equal((await call('POST', `/usuarios/${k.userId}/borrar-datos`, { token: admin, body: { confirmo: true } })).status, 200)
  const put = (b) => call('PUT', `/usuarios/${k.userId}`, { token: admin, body: b })
  const a1 = await put({ activo: true })
  assert.equal(a1.status, 409)
  assert.equal(a1.data.code, 'CUENTA_BORRADA')
  assert.equal((await put({ clave: 'Clave-Nueva-1234' })).status, 409)
  assert.equal((await put({ activo: true, clave: 'Clave-Nueva-1234' })).status, 409)
  assert.equal(datos().users.find((x) => x.id === k.userId).activo, false)
  assert.equal((await put({ nombre: 'Nombre Corregido Prueba' })).status, 200, 'otros cambios siguen pudiéndose')
  assert.equal((await put({ activo: false })).status, 200)
  // la actualización es CONDICIONAL: aunque se llame directo, no reactiva
  assert.equal(await datosJs.actualizarUsuario(k.userId, { activo: true }, { sinBorradas: true }), null)
  assert.equal(datos().users.find((x) => x.id === k.userId).activo, false)
  // una cuenta borrada ANTES de la novedad y reactivada a mano (clave conocida): ni entra, ni su sesión vale
  const zoe = await crear('zoe', 'Zoe Prueba', { componenteId: sa.id })
  await ronda(false)
  const Z = await entrar('zoe', 'Clave-12345')
  assert.ok(Z)
  await datosJs.actualizarUsuario(zoe.id, { borrado: { hecho: new Date().toISOString(), por: 1 } })
  assert.equal((await call('GET', '/session', { token: Z })).status, 200, 'sin la novedad, como hoy: la cuenta sigue sirviendo')
  assert.ok(await entrar('zoe', 'Clave-12345'))
  await ronda()
  assert.equal((await call('GET', '/session', { token: Z })).status, 401)
  const l = await call('POST', '/session', { body: { usuario: 'zoe', clave: 'Clave-12345' } })
  assert.equal(l.status, 401)
  assert.equal(l.data.error, 'Usuario o contraseña incorrectos.')
  // la reactivación por adiciones: ni la automática ni la que se pide a mano
  const j = await sembrarContrato()
  await datosJs.actualizarUsuario(j.userId, { acceso: 'activa', activo: false, borrado: { hecho: new Date().toISOString() } })
  assert.equal((await datosJs.activarCuentaDeContrato({ contratoId: j.contratoId, hoy: actJs.hoyColombia(), ronda: true })).estado, 'no-aplica')
  assert.equal((await datosJs.usuarioPorId(j.userId)).activo, false)
  // SIN la novedad: idéntico a hoy (se puede reactivar y ponerle clave)
  await ronda(false)
  assert.equal((await put({ activo: true })).status, 200)
  assert.equal(datos().users.find((x) => x.id === k.userId).activo, true)
  assert.equal((await datosJs.activarCuentaDeContrato({ contratoId: j.contratoId, hoy: actJs.hoyColombia(), ronda: false })).estado, 'activada')
})

// ---------- A4: UNA decisión por petición con x-dev-key ----------
test('A4 token: con la novedad DESAPROBADA y una clave del desarrollador válida, la petición usa una sola decisión (3 segmentos no valen y «Salir» lee y escribe la forma canónica); sin clave, como hoy', async () => {
  await aprobar('sesion-cierre-real')
  await ronda(false)
  await crear('tomas', 'Tomás Prueba', { componenteId: sa.id })
  const T = await entrar('tomas', 'Clave-12345')
  const conClave = { 'x-dev-key': process.env.DEV_KEY }
  assert.equal((await call('GET', '/session', { token: `${T}.x` })).status, 200, 'sin clave y sin la novedad: como hoy')
  assert.equal((await call('GET', '/session', { token: `${T}.x`, headers: conClave })).status, 401, 'con la clave la novedad vale: 3 segmentos no sirven')
  assert.equal((await call('GET', '/session', { token: T, headers: conClave })).status, 200)
  assert.equal((await call('POST', '/session/salir', { token: `${T}.x`, headers: conClave })).status, 401)
  assert.equal((await call('POST', '/session/salir', { token: T, headers: conClave })).status, 200)
  // se revocó la forma canónica: el token bueno ya no sirve ni con ni sin clave
  assert.equal((await call('GET', '/session', { token: T })).status, 401)
  assert.equal((await call('GET', '/session', { token: T, headers: conClave })).status, 401)
  // la decisión queda recordada en la petición (una sola por petición)
  const { rondaActiva } = await import('../server/src/rondaSeguridad.js')
  const req = { headers: {} }
  assert.equal(await rondaActiva(req), false)
  await ronda()
  assert.equal(await rondaActiva(req), false, 'dentro de la misma petición no cambia de idea')
  assert.equal(await rondaActiva({ headers: {} }), true)
  await ronda(false)
})

// ---------- A5: identidad ----------
test('A5 identidad: no se aprueba sin foto, la decisión se guarda solo si la revisión sigue siendo la misma (409 si cambió) y una «rechazada» sin foto no se aprueba', async () => {
  await aprobar('identidad-verificacion')
  await ronda()
  const ivan = await crear('ivan', 'Iván Prueba', { componenteId: sa.id })
  const decidir = async (aprobar, motivo, version) => call('PUT', `/identidad/${ivan.id}/decision`, { token: admin, body: { aprobar, motivo, version: version ?? (await call('GET', `/identidad/${ivan.id}`, { token: admin })).data.version } })
  await datosJs.actualizarUsuario(ivan.id, { identidad: 'rechazada', identidadInfo: { motivo: 'foto borrosa' } })
  const sin = await decidir(true)
  assert.equal(sin.status, 409)
  assert.equal(sin.data.code, 'SIN_FOTO')
  assert.equal((await datosJs.usuarioPorId(ivan.id)).identidad, 'rechazada')
  assert.equal((await decidir(false, 'sigue sin foto')).status, 200, 'rechazar no pide foto')
  // la versión de la revisión: estado, fecha en que se envió la foto y fecha de la última decisión
  await datosJs.guardarArchivo(ivan.id, 'foto', 'image/jpeg', Buffer.from('foto'))
  await datosJs.actualizarUsuario(ivan.id, { identidad: 'en_revision', identidadInfo: { decidido: '2026-11-01T10:00:00.000Z' } })
  const leida = await datosJs.usuarioPorId(ivan.id)
  const version = { identidad: leida.identidad, decidido: leida.identidadInfo.decidido, revisado: leida.identidadInfo.revisado }
  const ganador = await datosJs.actualizarUsuario(ivan.id, { identidad: 'verificada', identidadInfo: { ...leida.identidadInfo, revisado: '2026-11-02T10:00:00.000Z' } }, { version })
  assert.equal(ganador.identidad, 'verificada')
  // otra persona leyó lo mismo antes y decide después: no pisa
  const perdedor = await datosJs.actualizarUsuario(ivan.id, { identidad: 'rechazada', identidadInfo: { ...leida.identidadInfo, revisado: '2026-11-02T11:00:00.000Z' } }, { version })
  assert.equal(perdedor, null)
  assert.equal((await datosJs.usuarioPorId(ivan.id)).identidad, 'verificada')
  // la persona volvió a enviar su foto (otra fecha de envío) mientras se decidía: tampoco se aplica
  await datosJs.actualizarUsuario(ivan.id, { identidad: 'en_revision', identidadInfo: { decidido: '2026-11-03T10:00:00.000Z' } })
  assert.equal(await datosJs.actualizarUsuario(ivan.id, { identidad: 'verificada' }, { version: { identidad: 'en_revision', decidido: '2026-11-01T10:00:00.000Z', revisado: undefined } }), null)
  // por HTTP: la decisión exige la versión de la revisión que VIO el administrador (GET) y 409 si ya es otra
  const visto = (await call('GET', `/identidad/${ivan.id}`, { token: admin })).data.version
  assert.match(visto, /^[0-9a-f]{32}$/)
  assert.equal((await call('PUT', `/identidad/${ivan.id}/decision`, { token: admin, body: { aprobar: true } })).data.code, 'REVISION_CAMBIO', 'sin versión no se decide')
  await datosJs.actualizarUsuario(ivan.id, { identidad: 'en_revision', identidadInfo: { decidido: '2026-11-04T10:00:00.000Z' } }) // otra revisión B mientras la ficha A sigue abierta
  const vieja = await decidir(true, undefined, visto)
  assert.equal(vieja.status, 409)
  assert.equal(vieja.data.code, 'REVISION_CAMBIO')
  assert.equal((await datosJs.usuarioPorId(ivan.id)).identidad, 'en_revision', 'la revisión B no se aprobó')
  await ronda(false)
  assert.equal((await call('GET', `/identidad/${ivan.id}`, { token: admin })).data.version, undefined, 'sin la novedad la ficha no trae versión')
  await ronda()
  // por HTTP, el camino feliz sigue igual
  assert.equal((await decidir(true)).status, 200)
  assert.equal((await datosJs.usuarioPorId(ivan.id)).identidad, 'verificada')
  // sin la novedad: «rechazada» sin foto se aprobaba (hoy)
  await ronda(false)
  await datosJs.actualizarUsuario(ivan.id, { identidad: 'rechazada' })
  await datosJs.borrarArchivo(ivan.id, 'foto', { fisico: true })
  assert.equal((await decidir(true)).status, 200)
  await aprobar('identidad-verificacion', false)
})

// ---------- A7: un solo analizador de cabecera, antes de abrir nada ----------
test('A7 firmas: el analizador lee la cabecera (formato y medidas) ANTES de abrir nada; medidas desconocidas = dañada; cada cuerpo se abre una sola vez', async () => {
  const { cabeceraDe, analizarFirmas, estadoImagenes } = await import('../server/src/imagenes.js')
  const bufDe = (s) => Buffer.from(s.split(',')[1], 'base64')
  assert.deepEqual(cabeceraDe(bufDe(png(1200, 600))), { formato: 'png', ancho: 1200, alto: 600 })
  assert.deepEqual(cabeceraDe(bufDe(jpegCon(800, 500))), { formato: 'jpeg', ancho: 800, alto: 500 })
  assert.equal(cabeceraDe(bufDe(JPEG_SIN_MEDIDAS)), null, 'JPG sin medidas: desconocido')
  const malo = bufDe(png(10, 10))
  malo[25] = 9 // tipo de color que no existe
  assert.equal(cabeceraDe(malo), null)
  const sinIhdr = bufDe(png(10, 10))
  sinIhdr.write('XXXX', 12, 'latin1')
  assert.equal(cabeceraDe(sinIhdr), null)
  assert.equal(cabeceraDe(Buffer.alloc(40)), null)
  assert.equal(cabeceraDe(Buffer.from('basura')), null)
  // se rechaza por lado, cantidad o peso SIN abrir ninguna imagen (el contador de aperturas no se mueve)
  const antes = estadoImagenes.infladas
  assert.equal(analizarFirmas({ x: [png(4000, 4000)] }).codigo, 'FIRMA_DEMASIADO_GRANDE')
  assert.equal(analizarFirmas({ x: Array.from({ length: 41 }, () => png(8, 8)) }).codigo, 'FIRMA_DEMASIADO_GRANDE')
  assert.equal(analizarFirmas({ x: Array.from({ length: 20 }, () => png(1200, 1200)) }).codigo, 'FIRMA_DEMASIADO_GRANDE')
  assert.equal(analizarFirmas({ x: [JPEG_SIN_MEDIDAS] }).codigo, 'FIRMA_DANADA')
  assert.equal(estadoImagenes.infladas, antes, 'nada se abrió')
  // lo que pasa los topes se abre UNA vez por cuerpo distinto (40 firmas iguales = una apertura)
  assert.equal(analizarFirmas({ x: Array.from({ length: 40 }, () => png(8, 8)) }), null)
  assert.equal(estadoImagenes.infladas, antes + 1)
  // una cabecera que dice 1x1 pero esconde una «bomba»: pasa la cabecera y la apertura con tope la rechaza (una sola apertura)
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 0
  const bomba = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloque('IHDR', ihdr), bloque('IDAT', zlib.deflateSync(Buffer.alloc(5_000_000))), bloque('IEND', Buffer.alloc(0))]).toString('base64')
  assert.equal(analizarFirmas({ x: [bomba] }).codigo, 'FIRMA_DANADA')
  // por HTTP: sin la novedad un JPG sin medidas se acepta (como hoy); con ella, no
  const M = await entrar('maria', 'Clave-12345')
  const nueva = async () => (await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })).data.acta
  const guardar = (a, lista) => call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...a.datos, firmas: { ...a.datos.firmas, establecimiento: lista.map((firma) => ({ nombre: 'X', firma })) } } } })
  const a = await nueva()
  await ronda(false)
  assert.equal((await guardar(a, [JPEG_SIN_MEDIDAS])).status, 200)
  await ronda()
  const b = await nueva()
  const r = await guardar(b, [JPEG_SIN_MEDIDAS])
  assert.equal(r.status, 400)
  assert.equal(r.data.code, 'FIRMA_DANADA')
  assert.equal((await guardar(b, [jpegCon(1300, 10)])).data.code, 'FIRMA_DEMASIADO_GRANDE')
  assert.equal((await guardar(b, [jpegCon(100, 80)])).status, 200)
  const antesHttp = estadoImagenes.infladas
  assert.equal((await guardar(b, [png(4000, 4000)])).status, 400)
  assert.equal(estadoImagenes.infladas, antesHttp, 'rechazada por tamaño sin abrirla')
  await ronda(false)
})

// ---------- A6: un borrador anterior se sigue corrigiendo y finalizando ----------
test('A6 un borrador anterior con una firma de 1600 px y un texto largo se guarda con una corrección menor, se finaliza y genera su PDF; lo NUEVO sí se limita (conjunto efectivo)', async () => {
  const M = await entrar('maria', 'Clave-12345')
  await ronda(false)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: FIRMA } })).status, 200, 'firma de perfil normal')
  const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  const a = c.data.acta
  const FIRMA_1600 = png(1600, 1600)
  const largo = 'texto del desarrollo '.repeat(300) // 6 300 caracteres con espacios
  const base = { ...a.datos, ...IVC, desarrollo: largo, firmas: { funcionarios: a.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: FIRMA_1600 }] } }
  assert.equal((await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: base } })).status, 200, 'sin la novedad se guarda (hoy)')
  await ronda()
  // corrección menor: lo heredado (la firma de 1600 px y el texto largo) viaja sin cambios y se conserva
  const menor = await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...base, fin: 'verificar condiciones sanitarias (corregido)' } } })
  assert.equal(menor.status, 200, JSON.stringify(menor.data))
  assert.equal(menor.data.acta.datos.desarrollo.length, largo.length, 'lo heredado no se cambia')
  // lo NUEVO o reemplazado sí se limita
  const nuevaFirma = await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...base, firmas: { ...base.firmas, establecimiento: [{ ...base.firmas.establecimiento[0], firma: png(1601, 1600) }] } } } })
  assert.equal(nuevaFirma.status, 400)
  assert.equal(nuevaFirma.data.code, 'FIRMA_DEMASIADO_GRANDE')
  const nuevoTexto = await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...base, desarrollo: `${largo} y más` } } })
  assert.equal(nuevoTexto.status, 400)
  assert.equal(nuevoTexto.data.code, 'DATOS_INVALIDOS')
  // no crece por encima de lo que ya había: otra firma (nueva) de tamaño normal sí cabe; repetir la heredada 41 veces no
  const mas = await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...base, firmas: { ...base.firmas, establecimiento: Array.from({ length: 41 }, () => ({ nombre: 'X', firma: FIRMA_1600 })) } } } })
  assert.equal(mas.status, 400, 'la cantidad no puede crecer por encima del tope aunque la imagen sea heredada')
  // finalizar el borrador anterior
  const fin = await call('POST', `/actas/${a.id}/finalizar`, { token: M })
  assert.equal(fin.status, 200, JSON.stringify(fin.data))
  assert.ok(fin.data.acta.numero)
  const pdf = await fetch(`${u}/actas/${a.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })
  assert.equal(pdf.status, 200)
  // también finalizando con el borrador enviado de nuevo en el cuerpo (con una firma del establecimiento distinta a la del borrador, pero normal)
  const d = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  const e = d.data.acta
  const enCuerpo = { ...e.datos, ...IVC, firmas: { funcionarios: e.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: png(600, 300) }] } }
  assert.equal((await call('POST', `/actas/${e.id}/finalizar`, { token: M, body: { datos: enCuerpo } })).status, 200)
  // una firma de PERFIL antigua y grande (guardada sin la novedad) entra en el conjunto efectivo y se rechaza al finalizar: hay que volver a subirla
  await ronda(false)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: png(3000, 3000) } })).status, 200)
  await ronda()
  const f = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  const g = f.data.acta
  await call('PUT', `/actas/${g.id}`, { token: M, body: { datos: { ...g.datos, ...IVC, firmas: { funcionarios: g.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: FIRMA }] } } } })
  const grande = await call('POST', `/actas/${g.id}/finalizar`, { token: M })
  assert.equal(grande.status, 400)
  assert.equal(grande.data.code, 'FIRMA_DEMASIADO_GRANDE')
  assert.match(grande.data.error, /Tu firma guardada en Ajustes → Mi firma es demasiado grande: súbela de nuevo./) // R9: el exceso viene de la firma de perfil
  await ronda(false)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: FIRMA } })).status, 200)
})

// ---------- G(i): presupuesto en el renderizador común ----------
test('G(i) PDF: el renderizador común (descarga y correo) revisa el presupuesto de firmas ANTES de dar imágenes a pdfkit (firma de perfil antigua + acta anterior); el exceso nombra el acta y no abre nada', async () => {
  const { estadoImagenes, problemaDePresupuestoPdf } = await import('../server/src/imagenes.js')
  assert.equal(problemaDePresupuestoPdf({ f: Array.from({ length: 41 }, () => png(8, 8)) }), 'lleva más de 40 firmas')
  assert.match(problemaDePresupuestoPdf({ f: [png(3000, 3000), png(3000, 3000), png(3000, 3000)] }), /pesan demasiado/)
  assert.equal(problemaDePresupuestoPdf({ f: [png(1200, 600)] }), null)
  const M = await entrar('maria', 'Clave-12345')
  await ronda(false)
  // «antiguo»: firma de perfil de 4000 px y una del establecimiento de 4000 px, finalizada sin la novedad (31 millones de píxeles entre las dos)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: png(4000, 4000) } })).status, 200)
  const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  const a = c.data.acta
  const datosA = { ...a.datos, ...IVC, firmas: { funcionarios: a.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: png(4000, 4000) }] } }
  assert.equal((await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: datosA } })).status, 200)
  const f = await call('POST', `/actas/${a.id}/finalizar`, { token: M })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  // sin la novedad el PDF se genera como hoy
  assert.equal((await fetch(`${u}/actas/${a.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })).status, 200)
  await ronda()
  await reiniciar()
  const antes = estadoImagenes.infladas
  const r = await call('GET', `/actas/${a.id}/pdf`, { token: M })
  assert.equal(r.status, 422)
  assert.equal(r.data.code, 'FIRMAS_PDF_EXCEDEN')
  assert.ok(r.data.error.includes(f.data.acta.numero), 'identifica el acta')
  assert.match(r.data.error, /Corrige las firmas/)
  assert.equal(estadoImagenes.infladas, antes, 'el exceso se detectó antes de llamar al decodificador')
  const m = await call('POST', `/actas/${a.id}/enviar`, { token: M, body: { para: 'destino@example.com' } })
  assert.equal(m.status, 422)
  assert.equal(m.data.code, 'FIRMAS_PDF_EXCEDEN')
  assert.equal(estadoImagenes.infladas, antes)
  // un acta normal sigue generándose
  const d = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  await ronda(false)
  assert.equal((await call('PUT', '/perfil/firma', { token: M, body: { imagen: FIRMA } })).status, 200)
  await ronda()
  const e = d.data.acta
  await call('PUT', `/actas/${e.id}`, { token: M, body: { datos: { ...e.datos, ...IVC, firmas: { funcionarios: e.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: FIRMA }] } } } })
  assert.equal((await call('POST', `/actas/${e.id}/finalizar`, { token: M })).status, 200)
  assert.equal((await fetch(`${u}/actas/${e.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })).status, 200)
  await ronda(false)
})

// ---------- A8 + A10: correo del acta y presupuesto de PDF ----------
test('A8/A10 correo: el destinatario sale del dato ORIGINAL (nunca partido), el texto del cuerpo sí lleva la palabra partida, el PDF del correo cuenta contra los 60 por hora y el envío a varios no genera PDF si nadie lo necesita', async () => {
  const { verIntento } = await import('../server/src/intentos.js')
  const M = await entrar('maria', 'Clave-12345')
  const mariaId = (await datosJs.usuarioPorNombre('maria')).id
  const direccion = `${'a'.repeat(60)}@example.com` // 72 caracteres y válida: el corte de 60 la partiría
  const nombreLargo = 'E'.repeat(70)
  const finalizada = async (extra = {}) => {
    const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
    const a = c.data.acta
    const datosA = { ...a.datos, ...IVC, correo: direccion, establecimiento: nombreLargo, firmas: { funcionarios: a.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: FIRMA }] }, ...extra }
    assert.equal((await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: datosA } })).status, 200)
    const f = await call('POST', `/actas/${a.id}/finalizar`, { token: M })
    assert.equal(f.status, 200, JSON.stringify(f.data))
    return f.data.acta
  }
  const A = await finalizada()
  const ultimo = () => correosEnviados().at(-1)
  // el nombre del establecimiento va tal cual en la copia de presentación (sin la novedad no se parte nada)
  await ronda(false)
  await reiniciar()
  assert.equal((await call('POST', `/actas/${A.id}/enviar`, { token: M, body: {} })).status, 200)
  assert.equal(ultimo().para, direccion)
  assert.ok(ultimo().texto.includes(nombreLargo), 'sin la novedad, el cuerpo lleva el nombre entero')
  // CON la novedad: el destinatario NO se parte; el texto del cuerpo sí
  await ronda()
  await reiniciar()
  const B = await finalizada()
  assert.equal((await call('POST', `/actas/${B.id}/enviar`, { token: M, body: {} })).status, 200)
  assert.equal(ultimo().para, direccion, 'destinatario intacto')
  assert.ok(ultimo().texto.includes(`${'E'.repeat(60)} ${'E'.repeat(10)}`), 'el cuerpo lleva la palabra partida (campo real)')
  assert.equal(ultimo().adjuntos[0].inicio, '%PDF-')
  // varios destinatarios: por defecto el correo del acta, también sin partir
  await aprobar('acta-correo-varios')
  const C = await finalizada()
  const multi = await call('POST', `/actas/${C.id}/enviar`, { token: M, body: { acepta: true } })
  assert.equal(multi.status, 200, JSON.stringify(multi.data))
  assert.equal(ultimo().para, direccion)
  const quedaron = await call('POST', `/actas/${C.id}/enviar`, { token: M, body: { acepta: true } })
  assert.equal(quedaron.data.resultados[0].estado, 'ya-enviado')
  // el envío a varios no genera el PDF si todos ya constan como enviados (el presupuesto no se gasta)
  await reiniciar()
  const claveBolsa = `acta-pdf|${mariaId}`
  const D = await finalizada()
  assert.equal((await call('POST', `/actas/${D.id}/enviar`, { token: M, body: { para: ['uno@example.com', 'dos@example.com'], acepta: true } })).status, 200)
  assert.equal((await verIntento(claveBolsa)).cuenta, 1, 'un PDF para todos los destinatarios')
  const otra = await call('POST', `/actas/${D.id}/enviar`, { token: M, body: { para: ['uno@example.com', 'dos@example.com'], acepta: true } })
  assert.deepEqual(otra.data.resultados.map((r) => r.estado), ['ya-enviado', 'ya-enviado'])
  assert.equal((await verIntento(claveBolsa)).cuenta, 1, 'nadie lo necesitaba: no se generó otro PDF')
  await aprobar('acta-correo-varios', false)
  await aprobar('correo-acepta-baja', false)
  // el MISMO presupuesto de 60 por hora: descargas válidas con actas reales + correo
  await reiniciar()
  for (let i = 0; i < 58; i++) {
    const r = await fetch(`${u}/actas/${A.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })
    assert.equal(r.status, 200, `descarga ${i + 1}`)
    await r.arrayBuffer()
  }
  assert.equal((await call('POST', `/actas/${A.id}/enviar`, { token: M, body: { para: 'otro@example.com' } })).status, 200, 'el PDF 59 es el del correo')
  const sexagesima = await fetch(`${u}/actas/${A.id}/pdf`, { headers: { authorization: `Bearer ${M}` } })
  assert.equal(sexagesima.status, 200, 'el 60 todavía es válido en el límite')
  await sexagesima.arrayBuffer()
  const pasada = await call('GET', `/actas/${A.id}/pdf`, { token: M })
  assert.equal(pasada.status, 429)
  assert.equal(pasada.data.code, 'DEMASIADOS_PDF')
  const correoPasado = await call('POST', `/actas/${A.id}/enviar`, { token: M, body: { para: 'tercero@example.com' } })
  assert.equal(correoPasado.status, 429, 'el correo también cuenta')
  assert.equal(correoPasado.data.code, 'DEMASIADOS_PDF')
  await reiniciar()
  await ronda(false)
})

// ---------- A9: formatos reales ----------
test('A9 límites según el FORMATO REAL: 2 000 solo en las columnas de una tabla del formato, 5 000 en los demás textos, la imagen solo se exceptúa en la firma; el corte del PDF con la misma distinción', async () => {
  const { problemaDeTextoLargo, conPalabrasCortas, valoresHeredados } = await import('../server/src/datosActa.js')
  const { cortarPalabras } = await import('../server/src/rondaSeguridad.js')
  const { formulario } = await import('../shared/formularios/index.js')
  const def = formulario('capacitacion')
  // unidad
  assert.match(problemaDeTextoLargo({ asistencia: [{ texto: 'b'.repeat(2001) }] }, { def }), /asistencia/)
  assert.equal(problemaDeTextoLargo({ asistencia: [{ texto: 'b'.repeat(2000) }] }, { def }), null)
  assert.equal(problemaDeTextoLargo({ objetivo: 'o'.repeat(3000) }, { def }), null, 'un texto que no es de tabla llega a 5 000')
  assert.match(problemaDeTextoLargo({ objetivo: 'o'.repeat(5001) }, { def }), /objetivo/)
  assert.match(problemaDeTextoLargo({ objetivo: `data:image/png;base64,${'A'.repeat(6000)}` }, { def }), /objetivo/, 'una imagen en un campo de texto NO se exceptúa')
  assert.equal(problemaDeTextoLargo({ firmas: { funcionarios: [{ nombre: 'X', firma: `data:image/png;base64,${'A'.repeat(6000)}` }] } }, { def }), null, 'en la firma sí (la mide el analizador de imágenes)')
  assert.match(problemaDeTextoLargo({ firmas: { funcionarios: [{ nombre: 'n'.repeat(5001) }] } }, { def }), /firmas/)
  // lo heredado (igual que lo guardado) no se vuelve a medir
  const previo = { objetivo: 'o'.repeat(6000) }
  assert.equal(problemaDeTextoLargo({ objetivo: 'o'.repeat(6000) }, { def, heredadas: valoresHeredados(previo) }), null)
  assert.match(problemaDeTextoLargo({ objetivo: 'o'.repeat(6001) }, { def, heredadas: valoresHeredados(previo) }), /objetivo/)
  // el corte del PDF: la imagen de la firma intacta; una cadena «data:» en un campo de texto se corta como cualquier texto
  const imagen = `data:image/png;base64,${'A'.repeat(200)}`
  const cortado = conPalabrasCortas({ objetivo: imagen, firmas: { funcionarios: [{ nombre: 'z'.repeat(100), firma: imagen }] } }, cortarPalabras, def)
  assert.equal(cortado.firmas.funcionarios[0].firma, imagen)
  assert.notEqual(cortado.objetivo, imagen)
  assert.equal(cortado.firmas.funcionarios[0].nombre, `${'z'.repeat(60)} ${'z'.repeat(40)}`)
  assert.equal(conPalabrasCortas({ x: imagen }, cortarPalabras).x, imagen, 'sin la definición, como antes')
  // por HTTP, con un formato que sí tiene tablas
  await aprobar('actas-formatos-completos')
  const M = await entrar('maria', 'Clave-12345')
  const c = await call('POST', '/actas', { token: M, body: { tipo: 'capacitacion' } })
  assert.equal(c.status, 201, JSON.stringify(c.data))
  const a = c.data.acta
  const guardar = (extra) => call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...a.datos, ...extra } } })
  await ronda(false)
  const hoyG = await guardar({ asistencia: [{ texto: 'b'.repeat(2500) }] })
  assert.equal(hoyG.status, 200, JSON.stringify(hoyG.data))
  await ronda()
  assert.equal((await guardar({ asistencia: [{ texto: 'b'.repeat(2001) }] })).data.code, 'DATOS_INVALIDOS')
  assert.equal((await guardar({ asistencia: [{ texto: 'b'.repeat(2000) }] })).status, 200)
  assert.equal((await guardar({ objetivo: 'o'.repeat(3000) })).status, 200)
  assert.equal((await guardar({ objetivo: 'o'.repeat(5001) })).status, 400)
  assert.equal((await guardar({ objetivo: `data:image/png;base64,${'A'.repeat(6000)}` })).status, 400)
  await ronda(false)
  await aprobar('actas-formatos-completos', false)
})

// ---------- B: consecutivo ----------
test('B finalizar: un acta eliminada no gasta el consecutivo y da 409 (con la novedad); sin ella, como hoy', async () => {
  const { formulario, numeroActa } = { ...(await import('../shared/formularios/index.js')) }
  void formulario
  const M = await entrar('maria', 'Clave-12345')
  const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
  const a = c.data.acta
  const marcarEliminada = () => { const d = datos(); d.actas.find((x) => x.id === a.id).eliminado = new Date().toISOString(); fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2)) }
  marcarEliminada()
  const consecutivos = () => JSON.stringify(datos().consecutivos ?? {})
  const antes = consecutivos()
  await assert.rejects(datosJs.finalizarActa(a.id, { anio: 2026, numerar: numeroActa, datos: a.datos, estricto: true }), (e) => e.status === 409)
  assert.equal(consecutivos(), antes, 'el consecutivo no se gastó')
  assert.equal(datos().actas.find((x) => x.id === a.id).estado, 'borrador')
  // sin el modo estricto (sin la novedad) todo sigue como hoy: el camino de archivo la finalizaba
  const hoy = await datosJs.finalizarActa(a.id, { anio: 2026, numerar: numeroActa, datos: a.datos })
  assert.equal(hoy.estado, 'finalizada')
})

// ---------- C(i): enlaces de primer ingreso ----------
test('C(i) enlaces: desactivar o cambiar la clave desde Usuarios, y restaurar un contrato, dejan sin servir los enlaces vigentes (con la novedad); sin ella, como hoy', async () => {
  const intentar = (token) => call('POST', '/primer-ingreso/validar', { body: { token } })
  const put = (id, b) => call('PUT', `/usuarios/${id}`, { token: admin, body: b })
  await aprobar('contratos-carga')
  await aprobar('primer-ingreso-cedula')
  await ronda()
  const a = await sembrarContrato({ enlace: true })
  const b = await sembrarContrato({ enlace: true })
  assert.equal((await intentar(a.token)).status, 200)
  assert.equal((await put(a.userId, { activo: false })).status, 200)
  assert.equal(vigentesDe(a.userId), 0, 'desactivar deja sin servir el enlace')
  assert.equal((await intentar(a.token)).status, 400)
  assert.equal((await put(b.userId, { clave: 'Clave-Nueva-1234' })).status, 200)
  assert.equal(vigentesDe(b.userId), 0, 'cambiar la clave también')
  assert.equal((await intentar(b.token)).status, 400)
  // otros cambios no tocan el enlace
  const c = await sembrarContrato({ enlace: true })
  assert.equal((await put(c.userId, { nombre: 'Nombre Corregido Otro' })).status, 200)
  assert.equal(vigentesDe(c.userId), 1)
  // SIN la novedad: como hoy (el enlace sigue vigente)
  await ronda(false)
  const d = await sembrarContrato({ enlace: true })
  assert.equal((await put(d.userId, { activo: false })).status, 200)
  assert.equal(vigentesDe(d.userId), 1)
  // restaurar un contrato: el enlace que estaba vigente no revive
  await aprobar('eliminar-logico')
  assert.equal((await call('PUT', '/control/permisos', { body: { permisos: { 'eliminar-logico': true } }, headers: DEV })).status, 200)
  const restaurarCon = async (ronda_) => {
    await ronda(ronda_)
    const k = await sembrarContrato({ enlace: true })
    const previa = await call('GET', `/eliminados/previa?tipo=contrato&id=${k.contratoId}`, { token: admin })
    assert.equal(previa.status, 200, JSON.stringify(previa.data))
    const el = await call('POST', '/eliminados/eliminar', { token: admin, body: { tipo: 'contrato', id: k.contratoId, confirmacion: previa.data.escribir } })
    assert.equal(el.status, 200, JSON.stringify(el.data))
    const re = await call('POST', '/eliminados/restaurar', { token: admin, body: { tipo: 'contrato', id: k.contratoId } })
    assert.equal(re.status, 200, JSON.stringify(re.data))
    return k
  }
  const sin = await restaurarCon(false)
  assert.equal(vigentesDe(sin.userId), 1, 'sin la novedad el enlace revive (hoy)')
  const con = await restaurarCon(true)
  assert.equal(vigentesDe(con.userId), 0, 'con la novedad no revive')
  assert.equal((await intentar(con.token)).status, 400)
  assert.ok(datos().contratos.find((x) => x.id === con.contratoId && !x.eliminado), 'el contrato volvió y sigue vivo')
  await ronda(false)
  await aprobar('eliminar-logico', false)
})

// ---------- C(ii): el correo del enlace ----------
test('C(ii) enlace de primer ingreso: quien solo tiene «activar» manda ÚNICAMENTE al correo de la ficha; escribir o cambiar el correo es del administrador general o del de ESE componente; sin la novedad, como hoy', async () => {
  await aprobar('contratos-carga')
  await aprobar('primer-ingreso-cedula')
  const ana = await crear('ana.activa', 'Ana Activa', { componenteId: sa.id })
  const rosa = await crear('rosa.activa', 'Rosa Otra', { componenteId: vsp.id })
  assert.equal((await call('PUT', `/usuarios/${ana.id}`, { token: admin, body: { permisos: ['contratos.activar'] } })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${rosa.id}`, { token: admin, body: { permisos: ['contratos.activar'] } })).status, 200)
  const carla = await datosJs.usuarioPorNombre('carla')
  await datosJs.actualizarUsuario(carla.id, { permisos: ['contratos.activar'], identidad: 'verificada' })
  const T_ana = await entrar('ana.activa', 'Clave-12345')
  const T_rosa = await entrar('rosa.activa', 'Clave-12345')
  const T_carla = await entrar('carla', 'Clave-12345')
  const enviar = (token, id, body = {}) => call('POST', `/contratos/${id}/activacion`, { token, body })
  const fichaCorreo = (id) => datos().contratos.find((x) => x.id === id).ficha.correo
  await ronda()
  await reiniciar()
  // a) correo distinto al de la ficha: se rechaza sin correo, sin invitación y sin cambiar la ficha
  const k1 = await sembrarContrato({ ficha: { correo: 'guardado@example.com' } })
  const n0 = correosEnviados().length
  const a = await enviar(T_ana, k1.contratoId, { correo: 'otro@example.com' })
  assert.equal(a.status, 403)
  assert.equal(a.data.code, 'CORREO_SOLO_ADMIN')
  assert.equal(correosEnviados().length, n0, 'no salió ningún correo')
  assert.equal(vigentesDe(k1.userId), 0, 'sin invitación')
  assert.equal(datos().users.find((x) => x.id === k1.userId).acceso, 'completa')
  assert.equal(fichaCorreo(k1.contratoId), 'guardado@example.com', 'la ficha no cambió')
  // b) el mismo correo de la ficha (o ninguno) sí, y la ficha queda igual
  const b = await enviar(T_ana, k1.contratoId, { correo: ' GUARDADO@example.com ' })
  assert.equal(b.status, 200, JSON.stringify(b.data))
  assert.equal(correosEnviados().at(-1).para, 'guardado@example.com')
  assert.equal(fichaCorreo(k1.contratoId), 'guardado@example.com')
  const k2 = await sembrarContrato({ ficha: { correo: 'guardado2@example.com' } })
  assert.equal((await enviar(T_ana, k2.contratoId)).status, 200)
  assert.equal(correosEnviados().at(-1).para, 'guardado2@example.com')
  // c) sin correo en la ficha: quien solo activa no puede enviar y recibe un mensaje claro
  const k3 = await sembrarContrato({ ficha: { correo: '' } })
  const c = await enviar(T_ana, k3.contratoId)
  assert.equal(c.status, 400)
  assert.equal(c.data.code, 'SIN_CORREO')
  assert.equal(c.data.error, 'El contrato no tiene correo; pídele a un administrador que lo escriba.')
  const c2 = await enviar(T_ana, k3.contratoId, { correo: 'nuevo@example.com' })
  assert.equal(c2.status, 403, 'tampoco puede escribirlo')
  assert.equal(fichaCorreo(k3.contratoId), '')
  // d) el lote hace lo mismo
  const lote = await call('POST', '/contratos/activacion/lote', { token: T_ana, body: { ids: [k3.contratoId] } })
  assert.equal(lote.status, 200)
  assert.equal(lote.data.resultados[0].estado, 'sin-correo')
  assert.match(lote.data.resultados[0].mensaje, /pídele a un administrador que lo escriba/)
  assert.equal(vigentesDe(k3.userId), 0)
  // e) el administrador de ESE componente y el general sí pueden escribirlo o cambiarlo (y se guarda en la ficha)
  const e1 = await enviar(T_carla, k3.contratoId, { correo: 'escrito.por.admin@example.com' })
  assert.equal(e1.status, 200, JSON.stringify(e1.data))
  assert.equal(fichaCorreo(k3.contratoId), 'escrito.por.admin@example.com')
  const k4 = await sembrarContrato({ ficha: { correo: 'viejo@example.com' } })
  assert.equal((await enviar(admin, k4.contratoId, { correo: 'cambiado.por.general@example.com' })).status, 200)
  assert.equal(fichaCorreo(k4.contratoId), 'cambiado.por.general@example.com')
  // f) un administrador de OTRO componente ni alcanza el contrato
  const k5 = await sembrarContrato({ ficha: { correo: 'g5@example.com' } })
  assert.equal((await enviar(T_rosa, k5.contratoId, { correo: 'x@example.com' })).status, 404)
  // g) SIN la novedad: como hoy (quien solo activa podía elegir el correo y se guardaba en la ficha)
  await ronda(false)
  await reiniciar()
  const k6 = await sembrarContrato({ ficha: { correo: 'viejo6@example.com' } })
  const h = await enviar(T_ana, k6.contratoId, { correo: 'elegido.por.quien.envia@example.com' })
  assert.equal(h.status, 200)
  assert.equal(correosEnviados().at(-1).para, 'elegido.por.quien.envia@example.com')
  assert.equal(fichaCorreo(k6.contratoId), 'elegido.por.quien.envia@example.com')
  await datosJs.actualizarUsuario(carla.id, { permisos: [] })
})

// ---------- D: compuertas por patrón de texto ----------
test('D las compuertas de contratos no se esquivan cambiando mayúsculas ni con barra final (con la novedad); con cada novedad activa, el permiso y el alcance siguen aplicándose; sin la novedad, como hoy', async () => {
  await aprobar('contratos-carga')
  await aprobar('contratos-adiciones', false)
  await aprobar('primer-ingreso-cedula', false)
  await aprobar('contratos-elegir-dato', false)
  const variantes = [
    ['PUT', '/contratos/1/eleccion', 'contratos-elegir-dato'], ['PUT', '/contratos/1/ELECCION', 'contratos-elegir-dato'], ['PUT', '/contratos/1/Eleccion/', 'contratos-elegir-dato'], ['PUT', '/contratos/1/eleccion/', 'contratos-elegir-dato'],
    ['POST', '/contratos/1/activar-cuenta', 'contratos-adiciones'], ['POST', '/contratos/1/ACTIVAR-CUENTA', 'contratos-adiciones'], ['POST', '/contratos/1/Activar-Cuenta/', 'contratos-adiciones'],
    ['POST', '/contratos/Activacion', 'primer-ingreso-cedula'], ['POST', '/contratos/ACTIVACION/lote', 'primer-ingreso-cedula'], ['POST', '/contratos/activacion/Lote/', 'primer-ingreso-cedula'],
    ['POST', '/contratos/1/ACTIVACION', 'primer-ingreso-cedula'], ['POST', '/contratos/1/Activacion/', 'primer-ingreso-cedula'],
  ]
  const ir = (token) => Promise.all(variantes.map(([m, p]) => call(m, p, { token, body: {} })))
  await ronda()
  // CON la novedad: todas dan 403 NOVELTY_PENDING, incluso con la sesión del administrador general
  for (const r of await ir(admin)) {
    assert.equal(r.status, 403)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  for (const r of await ir(undefined)) assert.equal(r.data?.code, 'NOVELTY_PENDING', 'antes de pedir sesión')
  // SIN la novedad: lo que se escribe con otra capitalización o barra final esquivaba la compuerta (como hoy)
  await ronda(false)
  const hoy = await ir(admin)
  assert.ok(hoy.some((r) => r.data?.code !== 'NOVELTY_PENDING'), 'sin la novedad, alguna variante pasa la compuerta (hoy)')
  assert.equal(hoy[1].data?.code === 'NOVELTY_PENDING', false, 'PUT /1/ELECCION esquiva la compuerta sin la novedad')
  // con cada novedad activa, los permisos y el alcance se siguen aplicando
  await ronda()
  await aprobar('contratos-adiciones')
  await aprobar('primer-ingreso-cedula')
  await aprobar('contratos-elegir-dato')
  const sinPermiso = await entrar('pedro', 'Clave-12345')
  const k = await sembrarContrato()
  for (const [m, p, body] of [['PUT', `/contratos/${k.contratoId}/ELECCION`, { campo: 'objeto', valor: 'acta' }], ['POST', `/contratos/${k.contratoId}/ACTIVAR-CUENTA`, {}], ['POST', `/contratos/${k.contratoId}/Activacion/`, {}], ['POST', '/contratos/ACTIVACION/lote', { ids: [k.contratoId] }]]) {
    const r = await call(m, p, { token: sinPermiso, body })
    assert.notEqual(r.data?.code, 'NOVELTY_PENDING', p)
    assert.equal(r.status, m === 'PUT' ? 404 : 403, `${p}: sin permiso, el permiso se aplica`)
    assert.equal((await call(m, p, { body })).status, 401, `${p}: sin sesión`)
  }
  await aprobar('contratos-adiciones', false)
  await aprobar('contratos-elegir-dato', false)
  await aprobar('primer-ingreso-cedula', false)
  await ronda(false)
})

// ---------- E: cupo por IP del control ----------
test('E /api/control: el cupo de 60 por IP es solo para quien no trae clave válida; la clave buena pasa sin tocar el contador; una mala bajo el cupo da 403', async () => {
  await reiniciar()
  await ronda()
  const mala = { 'x-dev-key': 'esta-clave-no-es-la-buena-0123456789abcdef' }
  const intento = (headers) => call('GET', '/control', { headers })
  assert.equal((await intento(mala)).status, 403, 'una mala bajo el cupo: 403')
  // (la petición que aprobó la novedad, hecha con la clave cuando AÚN no estaba aprobada, sí gastó un cupo: así es, como en HEAD)
  for (let i = 0; i < 58; i++) assert.equal((await intento(mala)).status, 403)
  assert.equal((await intento(mala)).status, 429, 'agotado el cupo de las inválidas de esa IP')
  // la reanudación con la clave buena, desde la misma IP, funciona (y no gasta cupo)
  const reanudar = await call('PUT', '/control/service', { body: { paused: false }, headers: DEV })
  assert.equal(reanudar.status, 200)
  for (let i = 0; i < 70; i++) assert.equal((await call('GET', '/control', { headers: DEV })).status, 200, `buena ${i + 1}`)
  assert.equal((await intento(mala)).status, 429, 'las buenas no limpiaron ni gastaron el contador de las malas')
  // sin clave: igual que una mala
  assert.equal((await call('GET', '/control')).status, 429)
  await reiniciar()
  assert.equal((await intento(mala)).status, 403)
  await ronda(false)
})

// ---------- F: login por /64 ----------
test('F ingreso: con la novedad las direcciones IPv6 se agrupan por su red /64 en los límites de ingreso (IPv4 por dirección); el texto del catálogo dice 3 segundos como la implementación', async () => {
  const { redDe } = await import('../server/src/security.js')
  const { retardoLogin } = await import('../server/src/routes/session.js')
  const { NOVEDADES } = await import('../shared/control.js')
  assert.equal(redDe('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64')
  assert.equal(redDe('2001:0DB8:0001:0002::1'), '2001:db8:1:2::/64')
  assert.equal(redDe('2001:db8:1:2::'), '2001:db8:1:2::/64')
  assert.equal(redDe('2001:db8:1:3::1'), '2001:db8:1:3::/64')
  assert.equal(redDe('::1'), '0:0:0:0::/64')
  assert.equal(redDe('fe80::1%eth0'), 'fe80:0:0:0::/64')
  assert.equal(redDe('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(redDe('203.0.113.7'), '203.0.113.7')
  assert.equal(redDe('desconocida'), 'desconocida')
  // el texto de la novedad ya aprobada NO se toca (decía «hasta 5 segundos»; corregirlo iría como novedad aparte); la implementación sigue en 3 s
  const justo = NOVEDADES.find((x) => x.id === 'acceso-bloqueo-justo')
  assert.match(justo.desc, /hasta 5 segundos/)
  assert.equal(retardoLogin(1000), 3000)
  // por HTTP: Express toma la IP de X-Forwarded-For (un salto de proxy)
  let nUsuarioF = 0
  const entrarDesde = (ip) => call('POST', '/session', { body: { usuario: `nadie.existe${++nUsuarioF}`, clave: 'mala-clave-1' }, headers: { 'x-forwarded-for': ip } })
  await ronda(false)
  await reiniciar()
  for (let i = 1; i <= 12; i++) assert.equal((await entrarDesde(`2001:db8:5:6::${i}`)).status, 401, `sin la novedad cada dirección cuenta aparte (${i})`)
  await ronda()
  await reiniciar()
  for (let i = 1; i <= 10; i++) assert.equal((await entrarDesde(`2001:db8:5:6:${i}::${i}`)).status, 401, `intento ${i}`)
  assert.equal((await entrarDesde('2001:db8:5:6:ffff::1')).status, 429, 'otra dirección de la misma /64: ya no cuenta como alguien nuevo')
  assert.equal((await entrarDesde('2001:db8:5:7::1')).status, 401, 'otra /64 sí es otra red')
  assert.equal((await entrarDesde('203.0.113.9')).status, 401, 'IPv4 por dirección')
  await reiniciar()
  await ronda(false)
})

// ---------- G(iii): historial de intentos fallidos ----------
test('G(iii) historial: con la novedad un intento de entrada fallido es UNA fila por IP y persona cada 10 minutos con su contador, el 429 no se registra y lo ya guardado se conserva; sin ella, una fila por intento', async () => {
  const filas = () => (datos().historial ?? []).filter((x) => x.accion === 'Intento de entrada fallido')
  const fallar = (ip, usuario) => call('POST', '/session', { body: { usuario, clave: 'mala-clave-1' }, headers: { 'x-forwarded-for': ip } })
  // como en producción: «quién y a quién» y «campos seguros» aprobadas
  await aprobar('historial-quien-a-quien')
  await aprobar('historial-campos-seguros')
  await reiniciar()
  await ronda(false)
  const base = filas().length
  for (let i = 0; i < 3; i++) assert.equal((await fallar('198.51.100.10', 'pedro')).status, 401)
  await pausa(150)
  assert.equal(filas().length - base, 3, 'sin la novedad, una fila por intento (hoy)')
  // CON la novedad
  await ronda()
  await reiniciar()
  const antes = filas().length
  for (let i = 0; i < 5; i++) assert.equal((await fallar('198.51.100.20', 'pedro')).status, 401)
  assert.equal((await fallar('198.51.100.20', 'maria')).status, 401, 'otra persona desde la misma IP: otra fila')
  assert.equal((await fallar('198.51.100.21', 'pedro')).status, 401, 'otra IP: otra fila')
  for (let i = 0; i < 2; i++) assert.equal((await fallar('198.51.100.22', 'nadie.existe')).status, 401)
  await pausa(250)
  const nuevas = filas().slice(antes)
  assert.equal(nuevas.length, 4, 'pedro desde .20, maria desde .20, pedro desde .21 y el que no existe desde .22 ' + JSON.stringify(nuevas.map((x) => [x.ip, x.objetivo, x.detalle, x.ruta])))
  const deIp = (ip, quien) => nuevas.find((x) => x.ip === ip && (x.objetivo ?? '').includes(quien))
  assert.equal(nuevas.find((x) => x.ip?.includes('198.51.100.20') && x.detalle.intentos === 5).detalle.fallido, true)
  assert.equal(nuevas.filter((x) => x.ip?.includes('198.51.100.22'))[0].detalle.intentos, 2)
  void deIp
  // lo ya guardado se conserva: ninguna fila anterior desapareció ni cambió
  assert.equal(filas().length, antes + 4)
  // los 429 no se registran: la IP pasa el límite de ingreso (10 por 15 minutos) y los rechazados no suman al contador
  await reiniciar()
  let rechazados = 0
  for (let i = 0; i < 14; i++) if ((await fallar('198.51.100.30', `fantasma${i}`)).status === 429) rechazados++
  await pausa(300)
  assert.equal(rechazados, 4)
  const f30 = filas().filter((x) => x.ip?.includes('198.51.100.30'))
  assert.equal(f30.length, 1)
  assert.equal(f30[0].detalle.intentos, 10, 'solo los 10 intentos que de verdad se probaron; los 4 rechazados no cuentan')
  // lo que se guarda sigue la lógica de historial-campos-seguros: nada de lo escrito si el usuario no existe
  assert.equal(JSON.stringify(filas().find((x) => x.ip?.includes('198.51.100.22')).detalle).includes('nadie.existe'), false)
  // pasados 10 minutos, una fila nueva (la ventana): la fila vencida queda intacta y aparece una NUEVA con contador 1
  const d = datos()
  const vencida = d.historial.find((x) => x.ip?.includes('198.51.100.20') && x.detalle.intentos === 5)
  vencida.en = new Date(Date.now() - 11 * 60000).toISOString()
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2))
  await reiniciar()
  const deLaIp = () => filas().filter((x) => x.ip?.includes('198.51.100.20'))
  const totalAntes = deLaIp().length
  const idsAntes = new Set(deLaIp().map((x) => x.id))
  assert.equal((await fallar('198.51.100.20', 'pedro')).status, 401)
  await pausa(200)
  assert.equal(deLaIp().length, totalAntes + 1, 'se creó exactamente una fila nueva')
  const creada = deLaIp().find((x) => !idsAntes.has(x.id))
  assert.equal(creada.detalle.intentos, 1)
  const quedo = deLaIp().find((x) => x.id === vencida.id)
  assert.equal(quedo.detalle.intentos, 5, 'la fila vencida no se tocó')
  // y las filas de antes de la ronda (sin la marca ultimoIntento) nunca se suman
  const previa = datos()
  previa.historial.push({ id: 99999, en: new Date().toISOString(), user_id: null, nombre: '', rol: null, componente_id: null, objetivo: creada.objetivo, objetivo_componente_id: creada.objetivo_componente_id, modulo: creada.modulo, accion: creada.accion, detalle: { fallido: true, usuario: creada.detalle.usuario ?? null }, metodo: creada.metodo, ruta: creada.ruta, ip: String(creada.ip).replace('198.51.100.20', '198.51.100.99') })
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(previa, null, 2))
  await reiniciar()
  await fallar('198.51.100.99', 'pedro')
  await pausa(200)
  assert.equal(filas().find((x) => x.id === 99999).detalle.intentos, undefined, 'una fila anterior a la ronda no se modifica')
  await ronda(false)
})

// ---------- G(ii): evidencias ----------
test('G(ii) evidencias: el tope de 20 por acta es atómico (cargas a la vez no lo pasan) y no hay purga ni borrado; sin la novedad, como hoy', async () => {
  await aprobar('evidencias')
  const M = await entrar('maria', 'Clave-12345')
  const crearFinalizada = async () => {
    await ronda(false)
    await call('PUT', '/perfil/firma', { token: M, body: { imagen: FIRMA } })
    const c = await call('POST', '/actas', { token: M, body: { tipo: 'diligencia-ivc' } })
    const a = c.data.acta
    await call('PUT', `/actas/${a.id}`, { token: M, body: { datos: { ...a.datos, ...IVC, firmas: { funcionarios: a.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1000000111', cargo: 'Administrador', firma: FIRMA }] } } } })
    assert.equal((await call('POST', `/actas/${a.id}/finalizar`, { token: M })).status, 200)
    return a
  }
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]).toString('base64')
  const subir = (id) => call('POST', '/evidencias', { token: M, body: { actaId: id, imagen: jpeg } })
  const a = await crearFinalizada()
  await ronda()
  await reiniciar()
  const resultados = await Promise.all(Array.from({ length: 28 }, () => subir(a.id)))
  assert.equal(resultados.filter((r) => r.status === 201).length, 20)
  assert.equal(resultados.filter((r) => r.status === 409).length, 8)
  assert.equal((datos().evidencias ?? []).filter((x) => x.acta_id === a.id && !x.eliminado).length, 20)
  assert.equal((datos().evidencias ?? []).filter((x) => x.acta_id === a.id && x.eliminado).length, 0, 'nada se borra')
  // a nivel de datos: crearEvidencia con tope devuelve null cuando ya está llena
  const lleno = await datosJs.crearEvidencia({ actaId: a.id, userId: 1, lat: null, lng: null, precision: null, municipio: null, tomada: new Date().toISOString(), mime: 'image/jpeg', datos: Buffer.from('x') }, { max: 20 })
  assert.equal(lleno, null)
  // sin la novedad: el tope se comprueba antes de insertar, como hoy (cargas una tras otra)
  await reiniciar()
  const b = await crearFinalizada()
  for (let i = 0; i < 20; i++) assert.equal((await subir(b.id)).status, 201)
  assert.equal((await subir(b.id)).status, 409)
  await aprobar('evidencias', false)
})

// ---------- Segunda corrección (revisión de Codex) ----------
test('R2 envío del enlace: lo que se vio al empezar se comprueba bajo el bloqueo (correo de la ficha, clave, «activo»); con soloFicha nunca se reescribe el correo', async () => {
  await aprobar('contratos-carga')
  await aprobar('primer-ingreso-cedula')
  await ronda()
  await reiniciar()
  const k = await sembrarContrato({ ficha: { correo: 'vigente@example.com' } })
  const u = await datosJs.usuarioPorId(k.userId)
  const fichaCorreo = () => datos().contratos.find((x) => x.id === k.contratoId).ficha.correo
  const mandar = (observado, correo = 'viejo@example.com') => datosJs.crearActivacion({ contratoId: k.contratoId, tokenHash: actJs.sha(actJs.nuevoToken()), correo, vence: Date.now() + 86400000, creadoPor: 1, observado })
  // un administrador cambió el correo mientras el envío al correo anterior estaba pendiente: 409, no repone el correo ni deja enlace
  const perdido = await mandar({ soloFicha: true, correo: 'viejo@example.com', hash: u.hash, activo: u.activo })
  assert.equal(perdido.estado, 'cambio')
  assert.equal(fichaCorreo(), 'vigente@example.com', 'el correo vigente no se pisó')
  assert.equal(vigentesDe(k.userId), 0)
  // con el correo que de verdad está guardado, crea el enlace y la ficha no se toca (soloFicha)
  const bien = await mandar({ soloFicha: true, correo: ' VIGENTE@example.com ', hash: u.hash, activo: u.activo }, 'vigente@example.com')
  assert.equal(bien.estado, 'creado')
  assert.equal(vigentesDe(k.userId), 1)
  // la cuenta se desactivó (o cambió de clave) después de que el envío la leyó: no nace ningún enlace vigente nuevo
  await datosJs.actualizarUsuario(k.userId, { activo: false }, { revocarActivaciones: true })
  assert.equal(vigentesDe(k.userId), 0, 'cuenta y enlaces en el mismo paso')
  assert.equal((await mandar({ soloFicha: false, hash: u.hash, activo: true })).estado, 'cambio')
  assert.equal(vigentesDe(k.userId), 0)
  // un administrador (sin soloFicha) sí escribe el correo en la ficha
  await datosJs.actualizarUsuario(k.userId, { activo: true })
  const v = await datosJs.usuarioPorId(k.userId)
  assert.equal((await mandar({ soloFicha: false, hash: v.hash, activo: v.activo }, 'nuevo@example.com')).estado, 'creado')
  assert.equal(fichaCorreo(), 'nuevo@example.com')
  await ronda(false)
})

test('R2 borrar datos: incluye el avatar y sus copias, repetirlo limpia lo suelto, y nada de lo que escribe la propia persona repone datos en una cuenta borrada', async () => {
  await aprobar('contratos-carga')
  await ronda()
  await reiniciar()
  const k = await sembrarContrato({})
  await datosJs.guardarArchivo(k.userId, 'avatar', 'image/png', Buffer.from('av'))
  await datosJs.guardarArchivo(k.userId, 'firma', 'image/png', Buffer.from('fi'))
  await datosJs.borrarArchivo(k.userId, 'avatar', { por: k.userId }) // queda una copia «avatar:borrado:…»
  await datosJs.guardarArchivo(k.userId, 'avatar', 'image/png', Buffer.from('av2'))
  const llaves = () => Object.keys(datos().archivos ?? {}).filter((x) => x.startsWith(`${k.userId}:`))
  assert.ok(llaves().some((x) => x.includes('avatar:borrado')))
  const hash = await authJs.hashClave('Inservible-9!aZ')
  assert.equal((await datosJs.borrarDatosDePersona({ id: k.userId, hash, por: 1 })).estado, 'ok')
  assert.deepEqual(llaves(), [], 'ni avatar, ni copias, ni firma')
  // una escritura que ya traía la autorización llega después del borrado: el borrado gana
  assert.equal(await datosJs.guardarArchivo(k.userId, 'avatar', 'image/png', Buffer.from('tarde'), { sinBorradas: true }), false)
  assert.equal(await datosJs.guardarArchivo(k.userId, 'firma', 'image/png', Buffer.from('tarde'), { sinBorradas: true }), false)
  assert.deepEqual(llaves(), [])
  assert.equal(await datosJs.actualizarUsuario(k.userId, { perfil: { cargo: 'x' } }, { sinBorradas: true }), null)
  assert.equal(await datosJs.actualizarUsuario(k.userId, { hash: 'otra' }, { sinBorradas: true }), null)
  // un avatar suelto de antes: el segundo borrado responde «ya borrada» pero lo limpia
  const d = datos()
  d.archivos[`${k.userId}:avatar`] = { mime: 'image/png', datos: 'AA==' }
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2))
  await reiniciar()
  assert.equal((await datosJs.borrarDatosDePersona({ id: k.userId, hash, por: 1 })).estado, 'ya-borrada')
  assert.deepEqual(llaves(), [])
  // sin la opción, guardarArchivo sigue como antes (devuelve true y guarda)
  assert.equal(await datosJs.guardarArchivo(k.userId, 'avatar', 'image/png', Buffer.from('x')), true)
  await ronda(false)
})

test('R2 recuperar una foto de la papelera respeta el tope de 20 por acta (con la novedad); sin ella, como hoy', async () => {
  await ronda()
  await reiniciar()
  const d = datos()
  const base = { acta_id: 7777, user_id: 1, lat: 0, lng: 0, precision: null, municipio: null, tomada: null, mime: 'image/jpeg', datos: 'AA==', creado: new Date().toISOString(), eliminado: null, eliminado_por: null }
  d.evidencias = [...(d.evidencias ?? []), ...Array.from({ length: 20 }, (_, i) => ({ ...base, id: 9000 + i })), { ...base, id: 9100, eliminado: new Date().toISOString(), eliminado_por: 1 }]
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2))
  await reiniciar()
  assert.equal(await datosJs.recuperarEvidencia(9100, { max: 20 }), 'llena')
  assert.ok(datos().evidencias.find((x) => x.id === 9100).eliminado, 'sigue en la papelera')
  assert.equal(await datosJs.recuperarEvidencia(9100), true, 'sin tope (como hoy) vuelve')
  await ronda(false)
})

test('R2 PDF: un solo análisis presupuesta y decide qué imagen recibe el renderizador (la que no se puede medir no se dibuja); la excepción de texto heredado es por ubicación', async () => {
  const { presupuestoPdf } = await import('../server/src/imagenes.js')
  const r = presupuestoPdf({ firmas: { funcionarios: [{ firma: png(10, 10) }, { firma: JPEG_SIN_MEDIDAS }] } })
  assert.equal(r.problema, null)
  assert.equal(r.datos.firmas.funcionarios[1].firma, '', 'la no medible no llega al renderizador')
  assert.equal(r.datos.firmas.funcionarios[0].firma, png(10, 10))
  assert.match(presupuestoPdf({ f: [png(3000, 3000), png(3000, 3000), png(3000, 3000)] }).problema, /pesan demasiado/)
  const { problemaDeTextoLargo, valoresHeredados } = await import('../server/src/datosActa.js')
  const largo = 'q'.repeat(6000)
  const previo = { objetivo: largo, tabla: [{ a: 'x' }] }
  const heredadas = valoresHeredados(previo)
  assert.equal(problemaDeTextoLargo({ objetivo: largo }, { heredadas }), null, 'en su sitio se conserva')
  assert.match(problemaDeTextoLargo({ objetivo: 'corto', otro: largo }, { heredadas }), /otro/, 'copiado a otro campo se mide')
  assert.match(problemaDeTextoLargo({ objetivo: 'c', tabla: [{ a: largo }] }, { heredadas }), /demasiado largo/, 'copiado a una celda se mide')
})

test('R2 /api/control: con la novedad DESAPROBADA una clave válida no se salta el contador (como HEAD)', async () => {
  await ronda(false)
  await reiniciar()
  const mala = { 'x-dev-key': 'esta-clave-no-es-la-buena-0123456789abcdef' }
  for (let i = 0; i < 60; i++) await call('GET', '/control', { headers: mala })
  assert.equal((await call('GET', '/control', { headers: DEV })).status, 429, 'la clave buena también cuenta y se agotó')
  await reiniciar()
})

// ---------- Ronda de revisión 8 (Codex) ----------
test('R8 PNG: un IHDR repetido o contradictorio se rechaza antes de guardar, finalizar o renderizar', async () => {
  const { cabeceraDe, imagenSana, presupuestoPdf } = await import('../server/src/imagenes.js')
  const bueno = Buffer.from(png(10, 10).split(',')[1], 'base64')
  assert.ok(cabeceraDe(bueno))
  assert.equal(imagenSana(bueno), true)
  // se inserta un segundo IHDR (con otras medidas) justo después del primero
  const ihdr2 = Buffer.alloc(13)
  ihdr2.writeUInt32BE(3000, 0); ihdr2.writeUInt32BE(3000, 4); ihdr2[8] = 8
  const doble = Buffer.concat([bueno.subarray(0, 33), bloque('IHDR', ihdr2), bueno.subarray(33)])
  assert.equal(cabeceraDe(doble), null)
  assert.equal(imagenSana(doble), false)
  const url = 'data:image/png;base64,' + doble.toString('base64')
  assert.equal(presupuestoPdf({ firmas: { f: url } }).datos.firmas.f, '', 'el renderizador no la recibe')
})

test('R8 identidad: la versión de la revisión cambia si cambian los archivos y la decisión no se guarda con archivos distintos a los vistos', async () => {
  await ronda()
  await reiniciar()
  const k = await sembrarContrato({})
  await datosJs.actualizarUsuario(k.userId, { identidad: 'en_revision', identidadInfo: { decidido: 'd1' } })
  await datosJs.guardarArchivo(k.userId, 'foto', 'image/jpeg', Buffer.from('foto-1'))
  const h1 = await datosJs.huellaArchivos(k.userId)
  assert.match(h1, /^foto:/)
  const u0 = await datosJs.usuarioPorId(k.userId)
  const version = (h) => ({ identidad: u0.identidad, decidido: 'd1', revisado: '', archivos: h })
  // la persona subió otra foto después de que el administrador la vio
  await datosJs.guardarArchivo(k.userId, 'foto', 'image/jpeg', Buffer.from('foto-2'))
  assert.notEqual(await datosJs.huellaArchivos(k.userId), h1)
  assert.equal(await datosJs.actualizarUsuario(k.userId, { identidad: 'verificada' }, { version: version(h1) }), null, 'no se aprueba lo que no se vio')
  assert.equal((await datosJs.usuarioPorId(k.userId)).identidad, 'en_revision')
  const ok = await datosJs.actualizarUsuario(k.userId, { identidad: 'verificada' }, { version: version(await datosJs.huellaArchivos(k.userId)) })
  assert.equal(ok.identidad, 'verificada')
  await ronda(false)
})

test('R8 enlace: el correo observado se compara siempre y una revocación posterior gana a un reenvío en curso', async () => {
  await ronda()
  await reiniciar()
  const k = await sembrarContrato({ ficha: { correo: 'vigente@example.com' } })
  const u = await datosJs.usuarioPorId(k.userId)
  const mandar = (observado) => datosJs.crearActivacion({ contratoId: k.contratoId, tokenHash: actJs.sha(actJs.nuevoToken()), correo: 'nuevo@example.com', vence: Date.now() + 86400000, creadoPor: 1, observado })
  // sin soloFicha, si el correo de la ficha ya no es el que se vio: 409
  assert.equal((await mandar({ soloFicha: false, correo: 'otro@example.com', hash: u.hash, activo: u.activo })).estado, 'cambio')
  assert.equal(vigentesDe(k.userId), 0)
  // una revocación (aunque la cuenta ya estuviera desactivada y nada más cambie) invalida el envío que empezó antes
  await datosJs.actualizarUsuario(k.userId, { activo: false }, { revocarActivaciones: true })
  await datosJs.actualizarUsuario(k.userId, { activo: false }, { revocarActivaciones: true })
  await datosJs.actualizarUsuario(k.userId, { activo: true })
  const v = await datosJs.usuarioPorId(k.userId)
  assert.equal(v.activacionRev, 2)
  assert.equal((await mandar({ soloFicha: false, correo: 'vigente@example.com', hash: v.hash, activo: v.activo, rev: 0 })).estado, 'cambio')
  assert.equal((await mandar({ soloFicha: false, correo: 'vigente@example.com', hash: v.hash, activo: v.activo, rev: 2 })).estado, 'creado')
  await ronda(false)
})

test('R8 restaurar un acta con sus fotos cuenta el estado posterior a la restauración', async () => {
  await ronda()
  await reiniciar()
  const { restaurar } = await import('../server/src/datosEliminar.js')
  const d = datos()
  const lote = 'acta-8801-0123456789ab'
  const dueno = d.users.find((x) => !x.eliminado)
  const ahora = new Date().toISOString()
  d.actas = [...(d.actas ?? []), { id: 8801, user_id: dueno.id, estado: 'borrador', datos: {}, eliminado: ahora, eliminado_por: 1, eliminado_motivo: 'x', eliminado_lote: lote }]
  const base = { acta_id: 8801, user_id: dueno.id, lat: 0, lng: 0, precision: null, municipio: null, tomada: null, mime: 'image/jpeg', datos: 'AA==', creado: ahora }
  d.evidencias = [...(d.evidencias ?? []), ...Array.from({ length: 21 }, (_, i) => ({ ...base, id: 88000 + i, eliminado: ahora, eliminado_por: 1, eliminado_motivo: 'x', eliminado_lote: lote }))]
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d, null, 2))
  await reiniciar()
  await assert.rejects(restaurar({ tipo: 'acta', id: 8801, maxFotos: 20 }), (e) => e.code === 'EVIDENCIAS_TOPE' || /pasaría de 20/.test(e.message))
  assert.ok(datos().actas.find((x) => x.id === 8801).eliminado, 'no se restauró nada')
  await ronda(false)
})

test('R8 Actas: con la novedad desaprobada y una clave de desarrollo válida, Actas se comporta como antes (la aprobación efectiva ignora la clave)', async () => {
  await ronda(false)
  await reiniciar()
  const { rondaActiva, rondaEfectiva } = await import('../server/src/rondaSeguridad.js')
  const req = () => ({ headers: { 'x-dev-key': process.env.DEV_KEY } })
  assert.equal(await rondaActiva(req()), true, 'las demás rutas siguen viendo la clave')
  assert.equal(await rondaEfectiva(req()), false)
  await ronda()
  assert.equal(await rondaEfectiva(req()), true)
  assert.equal(await rondaEfectiva({ headers: {} }), true)
  await ronda(false)
})
