import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// Segunda tanda de seguridad: acceso-bloqueo-justo, sesion-cierre-real, csp-estricta y consola-aviso (con y sin aprobar cada una).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-acceso-'))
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
let base
let reiniciarLimites
let sumarIntento
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, ip, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, headers: r.headers, text, data }
}
// el PUT aprueba (true) o retira (false) lo que se le diga; al aprobar se incluye lo que cada novedad requiere
const aprobar = async (id, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  add(id)
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200, r.text)
}
const entrar = (usuario, clave, ip) => call('POST', '/api/session', { body: { usuario, clave }, ip })

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  const { montarWeb } = await import('../server/src/web.js')
  ;({ reiniciarLimites } = await import('../server/src/security.js'))
  ;({ sumarIntento } = await import('../server/src/intentos.js'))
  await ensureReady()
  const dist = path.join(dir, 'dist')
  fs.mkdirSync(dist, { recursive: true })
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body>inicio</body></html>')
  montarWeb(app, dist)
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('las cuatro novedades son nuevas, internas, con «corto» de máximo 8 palabras y van antes de «primera-apertura»', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const pos = NOVEDADES.findIndex((x) => x.id === 'primera-apertura')
  for (const id of ['acceso-bloqueo-justo', 'sesion-cierre-real', 'csp-estricta', 'consola-aviso']) {
    const n = NOVEDADES.find((x) => x.id === id)
    assert.ok(n?.interna && !n.pasos && n.corto.split(' ').length <= 8, id)
    assert.ok(NOVEDADES.indexOf(n) < pos, id)
    assert.equal(novedadAprobada({}, id), false)
  }
})

// ---------- acceso-bloqueo-justo ----------
test('sin aprobarla: 8 fallos bloquean al usuario desde cualquier IP, aun con la clave buena (como hoy)', async () => {
  await reiniciarLimites()
  for (let i = 0; i < 8; i++) assert.equal((await entrar('admin', 'mala', '10.1.1.1')).status, 401)
  const r = await entrar('admin', 'Admin-1234', '10.2.2.2')
  assert.equal(r.status, 429)
  assert.equal(r.data.code, 'USUARIO_BLOQUEADO')
})

test('aprobada: 8 fallos bloquean solo a esa IP; la clave buena desde otra IP entra; usuarios que no existen se tratan igual', async () => {
  await aprobar('acceso-bloqueo-justo')
  await reiniciarLimites()
  for (let i = 0; i < 8; i++) assert.equal((await entrar('admin', 'mala', '10.1.1.1')).status, 401)
  const bloq = await entrar('admin', 'Admin-1234', '10.1.1.1')
  assert.equal(bloq.status, 429)
  assert.equal(bloq.data.code, 'USUARIO_BLOQUEADO')
  assert.ok(Number(bloq.headers.get('retry-after')) > 0)
  assert.equal((await entrar('admin', 'Admin-1234', '10.9.9.9')).status, 200, 'la clave buena desde otra IP sigue entrando')
  // usuario inexistente: mismos mensajes
  for (let i = 0; i < 8; i++) assert.equal((await entrar('fantasma', 'mala', '10.3.3.3')).status, 401)
  const f = await entrar('fantasma', 'mala', '10.3.3.3')
  assert.equal(f.status, 429)
  assert.equal(f.data.error, bloq.data.error)
  assert.equal((await entrar('fantasma', 'mala', '10.4.4.4')).status, 401)
})

test('aprobada: tras 30 fallos desde varias IP hay retardo creciente (máx. 3 s) pero la clave correcta nunca se rechaza', async () => {
  const { retardoLogin } = await import('../server/src/routes/session.js')
  assert.equal(retardoLogin(29), 0)
  assert.equal(retardoLogin(30), 250)
  assert.equal(retardoLogin(40), 2750)
  assert.equal(retardoLogin(500), 3000)
  await reiniciarLimites()
  for (let i = 0; i < 60; i++) await sumarIntento('login-global|admin', 900)
  // la clave CORRECTA no espera nunca; la equivocada sí (hasta 5 s)
  let t0 = Date.now()
  const r = await entrar('admin', 'Admin-1234', '10.7.7.7')
  assert.equal(r.status, 200)
  assert.ok(Date.now() - t0 < 1500, 'la clave buena responde sin retardo')
  t0 = Date.now()
  const mala = await entrar('admin', 'mala', '10.7.7.8')
  const ms = Date.now() - t0
  assert.equal(mala.status, 401)
  assert.ok(ms >= 2900 && ms < 4500, `retardo ${ms} ms`)
  await reiniciarLimites()
})

test('el límite por IP existente sigue vigente (10 intentos cada 15 minutos por IP)', async () => {
  await reiniciarLimites()
  const estados = []
  for (let i = 0; i < 12; i++) estados.push((await entrar(`otro${i}`, 'x', '10.5.5.5')).status)
  assert.equal(estados[11], 429)
  await reiniciarLimites()
})

// ---------- clave fuerte ----------
test('sin aprobarla: una clave de 9 dígitos seguidos todavía vale; aprobada, no', async () => {
  await aprobar('acceso-bloqueo-justo', false)
  const adminTok = (await entrar('admin', 'Admin-1234', '10.8.8.1')).data.token
  const crear = (usuario, clave) => call('POST', '/api/usuarios', { token: adminTok, body: { usuario, nombre: 'Persona Prueba', clave } })
  assert.equal((await crear('antes1', '123456789')).status, 201)
  await aprobar('acceso-bloqueo-justo')
  for (const mala of ['123456789', '1234567890', 'abcdefghij', 'Admin12345', 'password123', 'aaaaaaaaaaaa', 'corta']) {
    const r = await crear('nuevo1', mala)
    assert.equal(r.status, 400, mala)
    assert.match(r.data.error, /contraseña/i, mala)
  }
  assert.equal((await crear('nuevo2', 'mi gato come pescado los domingos')).status, 201)
  // quien ya tenía clave débil sigue entrando
  assert.equal((await entrar('antes1', '123456789', '10.8.8.2')).status, 200)
  // cambio de contraseña propio: débil o con el propio usuario -> 400 con el motivo; una buena -> 200
  const peor = await call('PUT', '/api/session/clave', { token: adminTok, body: { actual: 'Admin-1234', nueva: 'zzadminzz98765' } })
  assert.equal(peor.status, 400)
  assert.match(peor.data.error, /usuario/)
  const bien = await call('PUT', '/api/session/clave', { token: adminTok, body: { actual: 'Admin-1234', nueva: 'la lluvia cae sobre Valledupar' } })
  assert.equal(bien.status, 200)
  const tok = (await entrar('admin', 'la lluvia cae sobre Valledupar', '10.8.8.3')).data.token
  await aprobar('acceso-bloqueo-justo', false) // sin la novedad, la clave de antes vuelve a valer: se deja como estaba
  assert.equal((await call('PUT', '/api/session/clave', { token: tok, body: { actual: 'la lluvia cae sobre Valledupar', nueva: 'Admin-1234' } })).status, 200)
  await reiniciarLimites()
})

test('la política: lista de motivos y TRUST_PROXY', async () => {
  const { motivoClaveDebil } = await import('../server/src/politicaClave.js')
  const { confianzaProxy } = await import('../server/src/security.js')
  assert.ok(motivoClaveDebil('123456789'))
  assert.ok(motivoClaveDebil('9876543210'))
  assert.ok(motivoClaveDebil('Contraseña2024'))
  assert.ok(motivoClaveDebil('Secretaria1234'))
  assert.ok(motivoClaveDebil('juanperez1985!', { usuario: 'juanperez' }))
  assert.ok(motivoClaveDebil('Maria Lopez 2024', { nombre: 'María López' }))
  assert.equal(motivoClaveDebil('el rio crece en invierno', { usuario: 'ana' }), null)
  assert.equal(confianzaProxy(undefined), 1)
  assert.equal(confianzaProxy(''), 1)
  assert.equal(confianzaProxy('0'), false)
  assert.equal(confianzaProxy('false'), false)
  assert.equal(confianzaProxy('2'), 2)
  assert.equal(confianzaProxy('loopback, 10.0.0.0/8'), 'loopback,10.0.0.0/8')
})

test('TRUST_PROXY inválido nunca tumba el arranque: vuelve a 1 con un aviso, y Express lo acepta siempre', async () => {
  const { confianzaProxy } = await import('../server/src/security.js')
  const { default: express } = await import('express')
  const avisos = []
  const aviso = console.warn
  console.warn = (...a) => avisos.push(a.join(' '))
  try {
    const casos = { foo: 1, '-1': 1, '1.2.3': 1, '': 1, true: 1, '2': 2, '0': false, 'loopback,10.0.0.0/8': 'loopback,10.0.0.0/8', 'loopback, foo': 1, '10.0.0.0/99': 1, '1.1.1.1/8, ::1': '1.1.1.1/8,::1' }
    for (const [v, esperado] of Object.entries(casos)) {
      const r = confianzaProxy(v)
      assert.equal(r, esperado, v)
      assert.doesNotThrow(() => express().set('trust proxy', r), v)
    }
  } finally { console.warn = aviso }
  assert.equal(avisos.length, 6, avisos.join('|'))
})

// ---------- sesion-cierre-real ----------
test('sin aprobarla: /session/salir no existe y el token sigue sirviendo; aprobada: el token queda revocado', async () => {
  await reiniciarLimites()
  await aprobar('sesion-cierre-real', false)
  const t1 = (await entrar('admin', 'Admin-1234', '10.6.6.1')).data.token
  assert.equal((await call('POST', '/api/session/salir', { token: t1 })).status, 403)
  assert.equal((await call('GET', '/api/session', { token: t1 })).status, 200)
  await aprobar('sesion-cierre-real')
  await new Promise((ok) => setTimeout(ok, 1100)) // otro segundo: otro token
  const t2 = (await entrar('admin', 'Admin-1234', '10.6.6.2')).data.token
  assert.notEqual(t1, t2)
  assert.equal((await call('GET', '/api/session', { token: t2 })).status, 200)
  assert.equal((await call('POST', '/api/session/salir', { token: t2 })).status, 200)
  const despues = await call('GET', '/api/session', { token: t2 })
  assert.equal(despues.status, 401)
  assert.equal(despues.data.code, 'NO_SESSION')
  assert.equal((await call('GET', '/api/session', { token: t1 })).status, 200, 'otra sesión del mismo usuario sigue viva')
  assert.equal((await call('POST', '/api/session/salir', { token: t2 })).status, 401, 'sin token válido no hay nada que revocar')
  assert.equal((await call('POST', '/api/session/salir')).status, 401)
  // una sesión nueva después de salir funciona
  await new Promise((ok) => setTimeout(ok, 1100))
  const t3 = (await entrar('admin', 'Admin-1234', '10.6.6.3')).data.token
  assert.equal((await call('GET', '/api/session', { token: t3 })).status, 200)
})

test('sin aprobar las novedades: lecturas de contenido acotadas por la caché y ninguna consulta de sesiones revocadas', async () => {
  const { estadoNovedadCache } = await import('../server/src/novedadCache.js')
  const { claveRevocado } = await import('../server/src/auth.js')
  await reiniciarLimites()
  for (const id of ['sesion-cierre-real', 'csp-estricta', 'acceso-bloqueo-justo']) await aprobar(id, false)
  const tok = (await entrar('admin', 'Admin-1234', '10.11.1.1')).data.token
  const antes = estadoNovedadCache.lecturas
  for (let i = 0; i < 20; i++) {
    assert.equal((await call('GET', '/')).status, 200)
    assert.equal((await call('GET', '/api/session', { token: tok })).status, 200)
  }
  assert.ok(estadoNovedadCache.lecturas - antes <= 1, `lecturas ${estadoNovedadCache.lecturas - antes}`)
  // un token marcado como revocado no se mira sin la novedad (cero consultas a app_intentos); con ella, sí
  await sumarIntento(claveRevocado(tok), 600)
  assert.equal((await call('GET', '/api/session', { token: tok })).status, 200)
  await aprobar('sesion-cierre-real')
  assert.equal((await call('GET', '/api/session', { token: tok })).status, 401)
  await aprobar('sesion-cierre-real', false)
  await reiniciarLimites()
})

test('con la novedad, una clave nueva no puede contener el usuario ni el nombre (crear y cambiar por el administrador)', async () => {
  await reiniciarLimites()
  await aprobar('acceso-bloqueo-justo')
  const adminTok = (await entrar('admin', 'Admin-1234', '10.12.1.1')).data.token
  const nueva = await call('POST', '/api/usuarios', { token: adminTok, body: { usuario: 'rosario', nombre: 'Rosario Gómez', clave: 'xx-rosario-9087' } })
  assert.equal(nueva.status, 400)
  assert.match(nueva.data.error, /usuario/)
  const ok = await call('POST', '/api/usuarios', { token: adminTok, body: { usuario: 'rosario', nombre: 'Rosario Gómez', clave: 'el sol sale por oriente' } })
  assert.equal(ok.status, 201)
  const id = ok.data.usuario.id
  const nom = await call('PUT', `/api/usuarios/${id}`, { token: adminTok, body: { clave: 'clave de gomez 77777' } })
  assert.equal(nom.status, 400)
  assert.match(nom.data.error, /nombre/)
  assert.equal((await call('PUT', `/api/usuarios/${id}`, { token: adminTok, body: { clave: 'la luna sale por la noche' } })).status, 200)
  await aprobar('acceso-bloqueo-justo', false)
  await reiniciarLimites()
})

// ---------- csp-estricta ----------
test('CSP Report-Only solo con la novedad y la CSP actual intacta (sin COOP)', async () => {
  const { CSP_ESTRICTA } = await import('../shared/seguridad.js')
  const real = (await call('GET', '/')).headers.get('content-security-policy')
  assert.match(real, /style-src 'self' 'unsafe-inline'/)
  assert.equal((await call('GET', '/')).headers.get('content-security-policy-report-only'), null)
  await aprobar('csp-estricta')
  const r = await call('GET', '/')
  assert.equal(r.headers.get('content-security-policy-report-only'), CSP_ESTRICTA)
  assert.equal(r.headers.get('content-security-policy'), real)
  assert.doesNotMatch(CSP_ESTRICTA, /frame-ancestors|unsafe-inline/)
  assert.match(CSP_ESTRICTA, /script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data: blob: https:\/\/tile\.openstreetmap\.org/)
  assert.equal(r.headers.get('cross-origin-opener-policy'), null)
  const api = await call('GET', '/api/health')
  assert.equal(api.headers.get('content-security-policy-report-only'), null)
  assert.equal(api.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'")
  await aprobar('csp-estricta', false)
  assert.equal((await call('GET', '/')).headers.get('content-security-policy-report-only'), null)
})

// ---------- consola-aviso ----------
test('el aviso de consola se imprime una vez, con console.log, y solo si se llama (la marca la pone la novedad)', async () => {
  const { imprimirAviso, TITULO_AVISO, TEXTO_AVISO } = await import('../shared/avisoConsola.js')
  const llamadas = []
  const consola = { log: (...a) => llamadas.push(['log', ...a]), error: () => llamadas.push(['error']), warn: () => llamadas.push(['warn']) }
  const estado = {}
  assert.equal(imprimirAviso(consola, estado), true)
  assert.equal(imprimirAviso(consola, estado), false)
  assert.deepEqual(llamadas, [
    ['log', `%c${TITULO_AVISO}`, 'color:#d80018;font-size:48px;font-weight:800'],
    ['log', `%c${TEXTO_AVISO}`, 'font-size:16px'],
  ])
  assert.equal(TITULO_AVISO, '¡Detente!')
  // cableado: solo se imprime con la marca/novedad, nunca incondicional
  const src = fs.readFileSync(new URL('../src/lib/consolaLimpia.tsx', import.meta.url), 'utf8')
  assert.match(src, /if \(avisoActivo\(\)\) imprimirAviso/)
  assert.match(src, /useNovedad\('consola-aviso'\)/)
  assert.match(src, /if \(activa\) imprimirAviso/)
  assert.doesNotMatch(src, /console\.(error|warn)/)
})
