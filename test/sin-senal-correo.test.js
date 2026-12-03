import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { test } from 'node:test'
import { NOVEDADES, novedadAprobada } from '../shared/control.js'
import { DUDA, ESPERAS, ID_CORREO, MAX_INTENTOS, VENCE, VENCIDO, crearColaCorreo, revisarEnvio } from '../shared/sinSenalCorreo.js'
import { crearCola } from '../shared/sinSenalActas.js'
import { banco } from './fixtures/banco.js'

// Novedad «sin-senal-correo»: el correo del acta en cola en el celular. Archivos temporales y correo simulado; nunca la base real.
const b = banco('sin-senal-correo')
const leer = (f) => fs.readFileSync(f, 'utf8')
const correosEnviados = () => {
  try {
    return JSON.parse(leer(process.env.CORREO_SIMULADO))
  } catch {
    return []
  }
}
const aCuantos = (para) => correosEnviados().filter((c) => c.para === para).length
let n = 0
const direccion = () => `persona${++n}@ejemplo.com`

/** Un acta finalizada de «PRUEBA UNO». */
async function finalizada() {
  const a = (await b.call('POST', '/actas', { token: b.uno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const r = await b.call('POST', `/actas/${a.id}/finalizar`, { token: b.uno, body: { datos: { ...b.DATOS(), fecha: a.datos.fecha ?? b.DATOS().fecha } } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.acta
}
const enviar = (acta, para, extra = {}, token) => b.call('POST', `/actas/${acta}/enviar`, { token: token ?? b.uno, body: { para, ...extra } })
const conId = (id, extra = {}) => ({ idCorreo: id, cuenta: b.unoId, ...extra })
const enviosDe = (acta) => b.enDisco().actas.find((x) => x.id === acta).envios
const marcas = (id) => (b.enDisco().correos_unicos ?? []).filter((x) => x.id === id)
const cambiarDisco = (f) => {
  const d = b.enDisco()
  f(d)
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
}

// ---------- sin aprobar ----------
test('sin aprobar: el identificador se rechaza (403) y el envío de siempre responde igual, sin guardar nada nuevo', async () => {
  assert.equal((await b.aprobar({ 'app-abrir-archivos': true, 'sin-senal-lectura': true, 'sin-senal-actas': true })).status, 200)
  const a = await finalizada()
  const para = direccion()
  const r = await enviar(a.id, para, conId(crypto.randomUUID()))
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  assert.equal(aCuantos(para), 0)
  const normal = await enviar(a.id, para)
  assert.equal(normal.status, 200)
  assert.deepEqual(Object.keys(normal.data).sort(), ['envio', 'ok'])
  assert.deepEqual(Object.keys(normal.data.envio).sort(), ['en', 'para', 'por'])
  assert.ok(!('correos_unicos' in b.enDisco()))
})

test('aprobar exige «sin-senal-actas»', async () => {
  const { aplicarNovedades } = await import('../server/src/novedades.js')
  assert.throws(() => aplicarNovedades({}, { [ID_CORREO]: true }), { code: 'NEEDS' })
  assert.equal((await b.aprobar({ [ID_CORREO]: true })).status, 200)
})

// ---------- servidor ----------
test('respuesta perdida: repetir el mismo envío no manda otro correo ni repite «Enviado a», y la dirección no se guarda aparte', async () => {
  const a = await finalizada()
  const para = direccion()
  const id = crypto.randomUUID()
  const r = await enviar(a.id, para, conId(id))
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.resultados[0].estado, 'enviado')
  for (let i = 0; i < 3; i++) {
    const otra = await enviar(a.id, para, conId(id))
    assert.equal(otra.status, 200)
    assert.equal(otra.data.repetido, true)
    assert.equal(otra.data.resultados[0].estado, 'ya-enviado')
  }
  assert.equal(aCuantos(para), 1)
  assert.equal(enviosDe(a.id).length, 1)
  assert.equal(marcas(id).length, 1)
  assert.ok(!JSON.stringify(b.enDisco().correos_unicos).includes('@'), 'solo una huella')
})

test('dos envíos iguales a la vez: un solo correo', async () => {
  const a = await finalizada()
  const para = direccion()
  const id = crypto.randomUUID()
  process.env.CORREO_SIMULADO_ESPERA = '300'
  try {
    const r = await Promise.all([enviar(a.id, para, conId(id)), enviar(a.id, para, conId(id)), enviar(a.id, para, conId(id))])
    assert.equal(r.filter((x) => x.status === 200).length >= 1, true)
    assert.ok(r.every((x) => x.status === 200 || x.data.code === 'ENVIO_EN_CURSO'), JSON.stringify(r.map((x) => x.data)))
  } finally {
    delete process.env.CORREO_SIMULADO_ESPERA
  }
  assert.equal(aCuantos(para), 1)
  assert.equal(enviosDe(a.id).length, 1)
})

test('si no se puede saber si salió (corte a la mitad, o el servidor se cayó enviando), no se reenvía solo', async () => {
  const a = await finalizada()
  const para = direccion()
  const id = crypto.randomUUID()
  process.env.CORREO_SIMULADO_SIN_SABER = para
  const r = await enviar(a.id, para, conId(id))
  delete process.env.CORREO_SIMULADO_SIN_SABER
  assert.equal(r.status, 409)
  assert.equal(r.data.code, 'ENVIO_DUDOSO')
  const otra = await enviar(a.id, para, conId(id))
  assert.equal(otra.data.code, 'ENVIO_DUDOSO')
  assert.equal(aCuantos(para), 1)
  // quedó «enviando» (proceso cortado): primero «en curso», pasado el rato «no se sabe»
  cambiarDisco((d) => Object.assign(d.correos_unicos.find((x) => x.id === id), { estado: 'enviando', en: new Date().toISOString() }))
  assert.equal((await enviar(a.id, para, conId(id))).data.code, 'ENVIO_EN_CURSO')
  cambiarDisco((d) => Object.assign(d.correos_unicos.find((x) => x.id === id), { en: new Date(Date.now() - 600000).toISOString() }))
  assert.equal((await enviar(a.id, para, conId(id))).data.code, 'ENVIO_DUDOSO')
  assert.equal(aCuantos(para), 1)
})

test('fallo seguro: se puede reintentar con el mismo identificador; el rechazo de la dirección es definitivo', async () => {
  const a = await finalizada()
  const para = direccion()
  const id = crypto.randomUUID()
  process.env.CORREO_SIMULADO_FALLA = para
  const r = await enviar(a.id, para, conId(id))
  delete process.env.CORREO_SIMULADO_FALLA
  assert.equal(r.status, 422)
  assert.equal(r.data.resultados[0].definitivo, true)
  assert.equal(marcas(id)[0].estado, 'fallo')
  assert.equal((await enviar(a.id, para, conId(id))).status, 200)
  assert.equal(aCuantos(para), 1)
})

test('qué fallos del correo aseguran que no salió', async () => {
  const { queFallo } = await import('../server/src/correoUnico.js')
  assert.deepEqual(queFallo({ code: 'NO_MAIL', expose: true }), { seguro: true, definitivo: false })
  assert.deepEqual(queFallo({ code: 'EAUTH', responseCode: 535 }), { seguro: true, definitivo: false })
  assert.deepEqual(queFallo({ code: 'EENVELOPE', responseCode: 550, command: 'RCPT TO' }), { seguro: true, definitivo: true })
  assert.deepEqual(queFallo({ code: 'ETIMEDOUT', timeoutType: 'CONNECT_TIMEOUT', command: 'CONN' }), { seguro: true, definitivo: false })
  assert.deepEqual(queFallo({ code: 'ESOCKET', message: 'connect ECONNREFUSED 127.0.0.1:587', command: 'CONN' }), { seguro: true, definitivo: false })
  assert.equal(queFallo({ code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT', command: 'CONN' }).seguro, false)
  assert.equal(queFallo({ code: 'ECONNECTION', message: 'Connection closed unexpectedly', command: 'CONN' }).seguro, false)
})

test('el servidor revalida al salir: otra cuenta, otra acta, identificador malo, acta ajena y baja', async () => {
  const a = await finalizada()
  const otra = await finalizada()
  const para = direccion()
  const id = crypto.randomUUID()
  assert.equal((await enviar(a.id, para, { idCorreo: id, cuenta: b.unoId + 99 })).data.code, 'OTRA_CUENTA')
  assert.equal((await enviar(a.id, para, conId('x'))).status, 400)
  assert.equal((await enviar(a.id, '', conId(crypto.randomUUID()))).status, 400)
  assert.equal((await enviar(999999, para, conId(crypto.randomUUID()))).status, 404)
  assert.equal((await enviar(a.id, para, conId(id))).status, 200)
  assert.equal((await enviar(otra.id, para, conId(id))).status, 409)
  const { darDeBaja } = await import('../server/src/datos.js')
  const baja = direccion()
  assert.equal((await b.aprobar({ 'correo-acepta-baja': true, 'legal-privacidad': true })).status, 200)
  await darDeBaja(baja)
  assert.equal((await enviar(a.id, baja, conId(crypto.randomUUID()))).data.code, 'SIN_ACEPTACION')
  assert.equal((await enviar(a.id, baja, conId(crypto.randomUUID(), { acepta: true }))).data.code, 'CORREO_DE_BAJA')
  assert.equal(aCuantos(baja), 0)
})

test('varios correos: al reintentar salen solo los que no salieron', async () => {
  assert.equal((await b.aprobar({ 'acta-correo-varios': true })).status, 200)
  const a = await finalizada()
  const [uno, dos, tres] = [direccion(), direccion(), direccion()]
  const id = crypto.randomUUID()
  process.env.CORREO_SIMULADO_FALLA = dos
  process.env.CORREO_SIMULADO_SIN_SABER = tres
  const r = await enviar(a.id, `${uno}, ${dos}, ${tres}`, conId(id, { acepta: true }))
  delete process.env.CORREO_SIMULADO_FALLA
  delete process.env.CORREO_SIMULADO_SIN_SABER
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(r.data.resultados.map((x) => x.estado), ['enviado', 'fallo', 'dudoso'])
  const otra = await enviar(a.id, `${uno}, ${dos}, ${tres}`, conId(id, { acepta: true }))
  assert.deepEqual(otra.data.resultados.map((x) => x.estado), ['ya-enviado', 'enviado', 'dudoso'])
  assert.deepEqual([aCuantos(uno), aCuantos(dos), aCuantos(tres)], [1, 1, 1])
  assert.equal(enviosDe(a.id).map((e) => e.para).join(','), `${uno},${dos}`)
  assert.equal((await enviar(a.id, tres, conId(id, { acepta: true }))).data.code, 'ENVIO_DUDOSO')
})

// ---------- la cola del celular ----------
const almacenEnMemoria = (campo = 'clave') => {
  const m = new Map()
  return { m, listar: async () => [...m.values()].map((x) => structuredClone(x)), leer: async (k) => structuredClone(m.get(k)), poner: async (x) => void m.set(x[campo], structuredClone(x)), quitar: async (k) => void m.delete(k) }
}
function celular(responder, { pendiente } = {}) {
  const almacen = almacenEnMemoria()
  const pedidos = []
  let t = 1000
  const nuevo = () => crearColaCorreo({ almacen, ahora: () => t, pendiente, enviar: async (cuerpo, actaId) => { pedidos.push({ ...cuerpo, actaId }); return responder(cuerpo, actaId) } })
  return { almacen, pedidos, cola: nuevo(), reabrir: nuevo, pasar: (ms) => (t += ms) }
}
const bien = (cuerpo) => ({ status: 200, data: { ok: true, resultados: cuerpo.para.split(', ').map((para) => ({ para, estado: 'enviado' })) } })

test('antes de encolar se valida como al enviar', () => {
  assert.ok(revisarEnvio({ para: 'mal' }).error)
  assert.ok(revisarEnvio({ para: 'a@ejemplo.com, b@ejemplo.com' }).error, 'sin «varios», uno solo')
  assert.deepEqual(revisarEnvio({ para: '', respaldo: 'A@ejemplo.com' }).lista, ['a@ejemplo.com'])
  assert.equal(revisarEnvio({ para: 'a@ejemplo.com', conAceptacion: true }).falta, 'acepta')
  assert.deepEqual(revisarEnvio({ para: 'a@ejemplo.com, b@ejemplo.com', varios: true }).lista, ['a@ejemplo.com', 'b@ejemplo.com'])
  assert.ok(revisarEnvio({ para: Array.from({ length: 6 }, (_, i) => `a${i}@ejemplo.com`).join(','), varios: true }).error)
})

test('cola: sin red espera con el mismo identificador; al volver sale una vez y solo con su cuenta', async () => {
  let red = false
  const c = celular((x) => (red ? bien(x) : { status: 0 }))
  const { item } = await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com'] })
  assert.equal((await c.cola.encolar(1, { actaId: 5, para: ['b@ejemplo.com'] })).nuevo, false, 'uno por acta')
  assert.deepEqual(Object.keys(item).sort(), ['acepta', 'actaId', 'clave', 'confirmado', 'creado', 'cuenta', 'destinos', 'estado', 'id', 'intentos', 'local', 'motivo', 'numero', 'proximo', 'red', 'sinRespuesta', 'tipo'])
  assert.equal(await c.cola.procesar(1, 't'), 'conexion')
  await c.cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 1, 'sin bucles: espera')
  await c.cola.procesar(2, 't', { volvio: true })
  assert.equal(c.pedidos.length, 1, 'otra cuenta no lo ve')
  red = true
  await Promise.all([c.cola.procesar(1, 't', { volvio: true }), c.cola.procesar(1, 't', { volvio: true })])
  assert.equal(c.pedidos.length, 2, 'dos disparos, un envío')
  assert.equal(c.pedidos[0].idCorreo, c.pedidos[1].idCorreo)
  assert.equal(c.almacen.m.size, 0)
  assert.deepEqual(c.cola.salidos(1)[0].para, ['a@ejemplo.com'])
})

test('cola: si la app se cierra a la mitad queda anotado, y al abrir pregunta con el mismo identificador', async () => {
  let soltar
  const c = celular(() => new Promise((ok) => (soltar = ok)))
  const { item } = await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com'] })
  const p = c.cola.procesar(1, 't')
  while (!soltar) await new Promise((ok) => setTimeout(ok, 1))
  assert.equal(c.almacen.m.get(item.clave).sinRespuesta, true)
  assert.equal(await c.cola.cancelar(1, item.clave), false, 'saliendo no se cancela')
  soltar({ status: 0 })
  await p
  const otra = c.reabrir()
  void otra.procesar(1, 't', { volvio: true })
  while (c.pedidos.length < 2) await new Promise((ok) => setTimeout(ok, 1))
  assert.equal(c.pedidos[1].idCorreo, item.id)
})

test('cola: pasajero reintenta con espera y tope; definitivo «No salió»; dudoso solo sale si la persona decide, como envío nuevo', async () => {
  let r = { status: 503, data: { error: 'El correo no está configurado.', code: 'NO_MAIL' } }
  const c = celular((x) => r ?? bien(x))
  const { item } = await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com'] })
  for (let i = 0; i < MAX_INTENTOS + 5; i++) {
    await c.cola.procesar(1, 't')
    await c.cola.procesar(1, 't')
    c.pasar(ESPERAS.at(-1))
  }
  assert.equal(c.pedidos.length, MAX_INTENTOS)
  assert.equal((await c.cola.leer(1, item.clave)).estado, 'fallido')
  r = { status: 409, data: { error: 'No se sabe.', code: 'ENVIO_DUDOSO' } }
  await c.cola.reintentar(1, item.clave)
  await c.cola.procesar(1, 't')
  assert.equal((await c.cola.leer(1, item.clave)).estado, 'dudoso')
  const antes = c.pedidos.length
  c.pasar(ESPERAS.at(-1))
  await c.cola.procesar(1, 't', { volvio: true })
  assert.equal(c.pedidos.length, antes, 'no se reenvía solo')
  r = { status: 403, data: { error: 'No tienes permiso.', code: 'SIN_PERMISO' } }
  await c.cola.reintentar(1, item.clave)
  await c.cola.procesar(1, 't')
  assert.notEqual(c.pedidos.at(-1).idCorreo, item.id)
  const f = await c.cola.leer(1, item.clave)
  assert.equal(f.estado, 'fallido')
  assert.match(f.motivo, /No tienes permiso/)
  assert.equal(await c.cola.cancelar(1, item.clave), true)
})

test('cola: con varios, solo se reintentan los que no salieron', async () => {
  let vez = 0
  const c = celular((x) => (++vez === 1 ? { status: 200, data: { ok: true, resultados: [{ para: 'a@ejemplo.com', estado: 'enviado' }, { para: 'b@ejemplo.com', estado: 'fallo', definitivo: false, motivo: 'ocupado' }] } } : bien(x)))
  await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com', 'b@ejemplo.com'], acepta: true })
  await c.cola.procesar(1, 't')
  c.pasar(ESPERAS[0] + 1)
  await c.cola.procesar(1, 't')
  assert.equal(c.pedidos[1].para, 'b@ejemplo.com')
  assert.equal(c.pedidos[1].acepta, true)
  assert.equal(c.almacen.m.size, 0)
})

test('cola: al agotar los intentos con uno en duda, queda en duda y muestra la advertencia', async () => {
  const c = celular(() => ({ status: 200, data: { ok: true, resultados: [{ para: 'a@ejemplo.com', estado: 'dudoso' }, { para: 'b@ejemplo.com', estado: 'fallo', definitivo: false, motivo: 'ocupado' }] } }))
  const { item } = await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com', 'b@ejemplo.com'] })
  for (let i = 0; i < MAX_INTENTOS; i++) {
    await c.cola.procesar(1, 't')
    c.pasar(ESPERAS.at(-1))
  }
  const x = await c.cola.leer(1, item.clave)
  assert.equal(x.estado, 'dudoso')
  assert.equal(x.motivo, DUDA)
})

test('cola: lo que lleva más de 3 días no sale solo; con «Reintentar» sale con el mismo identificador', async () => {
  const c = celular(bien)
  const { item } = await c.cola.encolar(1, { actaId: 5, para: ['a@ejemplo.com'] })
  c.pasar(VENCE + 1)
  await c.cola.procesar(1, 't', { volvio: true })
  assert.equal(c.pedidos.length, 0)
  assert.equal((await c.cola.leer(1, item.clave)).motivo, VENCIDO)
  await c.cola.reintentar(1, item.clave)
  await c.cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 1)
  assert.equal(c.pedidos[0].idCorreo, item.id)
})

test('acta sin subir: primero sube y recibe número; si la subida falla no sale; al descartar se borra', async () => {
  const actas = almacenEnMemoria('id')
  let respuesta = null
  let correo
  const deActas = crearCola({
    almacen: actas,
    enviar: async () => {
      if (respuesta) throw respuesta
      return { acta: { id: 7, numero: 'SSD-CP-2026-001', estado: 'finalizada', datos: {} } }
    },
    ganchos: { antesDeQuitar: (p, a) => correo.actaSubida(p, a), alRechazar: (p, m) => correo.actaRechazada(p, m), alDescartar: (p) => correo.actaDescartada(p), alPasarAparte: (p, o) => correo.actaAparte(p, o) },
  })
  const c = celular(bien, { pendiente: (cuenta, id) => deActas.leer(cuenta, id) })
  correo = c.cola
  const p = await deActas.crear(1, { tipo: 'diligencia-ivc', formulario: 'Diligencia' })
  await deActas.finalizar(1, p.id, {})
  const { item } = await correo.encolar(1, { local: p.id, para: ['a@ejemplo.com'] })
  respuesta = Object.assign(new Error('sin red'), { status: 0 })
  await deActas.subir(1, 't')
  await correo.procesar(1, 't')
  assert.equal(c.pedidos.length, 0, 'sin subir no sale')
  respuesta = Object.assign(new Error('Cambió en el servidor.'), { status: 409, code: 'BORRADOR_CAMBIO' })
  await deActas.subir(1, 't')
  assert.equal((await correo.leer(1, item.clave)).estado, 'fallido')
  respuesta = null
  await deActas.subir(1, 't', { solo: p.id })
  await correo.procesar(1, 't', { volvio: true })
  assert.equal(c.pedidos.length, 0, 'tras un fallo de la subida no sale sin que la persona lo pida')
  await correo.reintentar(1, item.clave)
  await correo.procesar(1, 't')
  assert.equal(c.pedidos[0].actaId, 7)
  const q = await deActas.crear(1, { tipo: 'diligencia-ivc', formulario: 'Diligencia' })
  await correo.encolar(1, { local: q.id, para: ['a@ejemplo.com'] })
  await deActas.descartar(1, q.id)
  assert.equal(c.almacen.m.size, 0)
})

// ---------- registro, guía y pantallas ----------
test('registro y guía: antes de «primera-apertura», requiere la parte 2, solo en Android, con data-guia que existen', async () => {
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const x = NOVEDADES.find((y) => y.id === ID_CORREO)
  assert.ok(x && x.soloAndroid && !x.interna && !x.retro && x.pasos.length === 2)
  assert.deepEqual(x.requiere, ['sin-senal-actas'])
  assert.equal(ids.indexOf(ID_CORREO) + 2, ids.indexOf('primera-apertura')) // entre ellas, las fotos en cola
  assert.ok(x.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, ID_CORREO), false)
  assert.ok(leer('src/components/CorreoEnCola.tsx').includes('data-guia="correos-cola"'))
  assert.ok(leer('src/pages/EditorActa.tsx').includes("'acta-enviar-cola'"))
  for (const g of [GUIA, GUIA_ORDENADA]) {
    const m = g.find((y) => y.modulo === 'actas')
    const ve = (si) => pasosDeModulo(m, { aprobada: (id) => (id === ID_CORREO ? si : true), permitido: () => true, ruta: () => true }).filter((p) => p.novedad === ID_CORREO)
    assert.equal(ve(true).length, 1)
    assert.equal(ve(false).length, 0)
  }
})

test('pantallas y privacidad: detrás de la novedad, sin ventanas del navegador y con botones de 44 px', () => {
  assert.match(leer('src/lib/colaCorreo.ts'), /return useNovedad\(ID_CORREO\) && actas/)
  assert.match(leer('src/lib/colaCorreo.ts'), /const BASE = 'sin-senal-correos'/)
  assert.match(leer('src/pages/EditorActa.tsx'), /if \(conCola\) return enviarPorCola\(para\)/)
  assert.match(leer('src/pages/ActasDigitales.tsx'), /\{conCorreo && usuario && <CorreosEnCola/)
  assert.match(leer('src/components/AvisoSinSenal.tsx'), /\{conCorreo && <AvisoCorreos/)
  assert.match(leer('src/pages/Legal.tsx'), /conCorreos=\{novedadAprobada\(content, 'sin-senal-correo'\)\}/)
  assert.match(leer('src/components/CorreoEnCola.tsx'), /min-h-\[44px\]/)
  for (const f of ['src/components/CorreoEnCola.tsx', 'src/lib/colaCorreo.ts']) assert.ok(!/\b(window\.)?(alert|confirm|prompt)\(/.test(leer(f)), f)
  assert.match(leer('server/src/routes/actas.js'), /router\.post\('\/:id\/enviar', soloConNovedadDeCola/)
})
