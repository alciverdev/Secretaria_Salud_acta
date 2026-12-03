import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { test } from 'node:test'
import { NOVEDADES, novedadAprobada } from '../shared/control.js'
import { ESPERAS, ESPERA_TOPE, ID_FOTOS, MAX_FOTOS, MAX_INTENTOS, NO_SE_SABE, SIN_ACTA, crearColaFotos, subirSinCola } from '../shared/sinSenalFotos.js'
import { crearCola } from '../shared/sinSenalActas.js'
import { banco } from './fixtures/banco.js'

// Novedad «sin-senal-fotos»: las fotos de evidencia en cola en el celular. Archivos temporales; nunca la base real.
const b = banco('sin-senal-fotos')
const leer = (f) => fs.readFileSync(f, 'utf8')
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x37, 0xff, 0xd9]).toString('base64')

async function finalizada() {
  const a = (await b.call('POST', '/actas', { token: b.uno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const r = await b.call('POST', `/actas/${a.id}/finalizar`, { token: b.uno, body: { datos: { ...b.DATOS(), fecha: a.datos.fecha ?? b.DATOS().fecha } } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.acta
}
const subir = (actaId, extra = {}, token) => b.call('POST', '/evidencias', { token: token ?? b.uno, body: { actaId, imagen: JPG, ...extra } })
const conId = (id) => ({ idFoto: id, cuenta: b.unoId })
const fotosDe = (acta) => (b.enDisco().evidencias ?? []).filter((x) => x.acta_id === acta)
const movimientos = () => JSON.stringify(b.enDisco().historial ?? []).split('Cargó una foto de evidencia').length - 1
const rato = () => new Promise((ok) => setTimeout(ok, 150))

// ---------- sin aprobar ----------
test('sin aprobar: el identificador se rechaza (403) y la carga de siempre responde igual, sin guardar nada nuevo', async () => {
  assert.equal((await b.aprobar({ 'visitas-mapa': true, evidencias: true, 'app-abrir-archivos': true, 'sin-senal-lectura': true, 'sin-senal-actas': true })).status, 200)
  const a = await finalizada()
  const r = await subir(a.id, conId(crypto.randomUUID()))
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  assert.equal(fotosDe(a.id).length, 0)
  const normal = await subir(a.id)
  assert.equal(normal.status, 201, JSON.stringify(normal.data))
  assert.deepEqual(Object.keys(normal.data), ['evidencia'])
  assert.ok(!('origen_id' in fotosDe(a.id)[0]))
})

test('aprobar exige «sin-senal-actas»', async () => {
  const { aplicarNovedades } = await import('../server/src/novedades.js')
  assert.throws(() => aplicarNovedades({}, { [ID_FOTOS]: true }), { code: 'NEEDS' })
  assert.equal((await b.aprobar({ [ID_FOTOS]: true })).status, 200)
})

// ---------- servidor ----------
test('respuesta perdida: repetir la misma foto no la guarda otra vez ni la anota otra vez', async () => {
  const a = await finalizada()
  const id = crypto.randomUUID()
  const antes = movimientos()
  const r = await subir(a.id, conId(id))
  assert.equal(r.status, 201, JSON.stringify(r.data))
  for (let i = 0; i < 3; i++) {
    const otra = await subir(a.id, conId(id))
    assert.equal(otra.status, 200)
    assert.equal(otra.data.repetida, true)
    assert.equal(otra.data.evidencia.id, r.data.evidencia.id)
  }
  assert.equal(fotosDe(a.id).length, 1)
  await rato()
  assert.equal(movimientos() - antes, 1)
  // si la persona la quitó en el servidor, la repetida no la revive
  assert.equal((await b.call('DELETE', `/evidencias/${r.data.evidencia.id}`, { token: b.uno })).status, 204)
  const tras = await subir(a.id, conId(id))
  assert.equal(tras.status, 200)
  assert.equal(tras.data.evidencia, null)
  assert.equal(fotosDe(a.id).filter((x) => !x.eliminado).length, 0)
})

test('dos subidas iguales a la vez: una sola foto', async () => {
  const a = await finalizada()
  const id = crypto.randomUUID()
  const r = await Promise.all([subir(a.id, conId(id)), subir(a.id, conId(id)), subir(a.id, conId(id))])
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 200, 201], JSON.stringify(r.map((x) => x.data)))
  assert.equal(fotosDe(a.id).length, 1)
})

test('tope de fotos: con el acta llena no entra otra, pero la repetida de una que ya está se confirma', async () => {
  const a = await finalizada()
  const ids = Array.from({ length: MAX_FOTOS }, () => crypto.randomUUID())
  for (const id of ids) assert.equal((await subir(a.id, conId(id))).status, 201)
  const llena = await subir(a.id, conId(crypto.randomUUID()))
  assert.equal(llena.status, 409)
  assert.match(llena.data.error, /hasta 20 fotos/)
  assert.equal((await subir(a.id, conId(ids.at(-1)))).data.repetida, true)
  assert.equal(fotosDe(a.id).length, MAX_FOTOS)
})

test('el servidor revalida al recibir: otra cuenta, otra acta, identificador malo, borrador, imagen dañada y acta ajena', async () => {
  const a = await finalizada()
  const otra = await finalizada()
  const id = crypto.randomUUID()
  assert.equal((await subir(a.id, { idFoto: id, cuenta: b.unoId + 99 })).data.code, 'OTRA_CUENTA')
  assert.equal((await subir(a.id, conId('x'))).status, 400)
  assert.equal((await subir(a.id, conId(5))).status, 400)
  assert.equal((await subir(999999, conId(crypto.randomUUID()))).status, 404)
  assert.equal((await subir(a.id, { ...conId(crypto.randomUUID()), imagen: 'data:image/jpeg;base64,AAAA' })).status, 400)
  const borrador = (await b.call('POST', '/actas', { token: b.uno, body: { tipo: 'diligencia-ivc' } })).data.acta
  assert.equal((await subir(borrador.id, conId(crypto.randomUUID()))).status, 409)
  assert.equal((await subir(a.id, conId(id))).status, 201)
  assert.equal((await subir(otra.id, conId(id))).status, 409)
  await b.call('POST', '/usuarios', { token: b.admin, body: { usuario: 'prueba.dos', nombre: 'PRUEBA DOS', clave: 'Prueba-1234' } })
  const dos = await b.entrar('prueba.dos', 'Prueba-1234')
  const ajena = await subir(a.id, { idFoto: id, cuenta: b.unoId }, dos)
  assert.ok([404, 409].includes(ajena.status))
  assert.equal(fotosDe(a.id).length, 1)
  assert.equal(fotosDe(otra.id).length, 0)
})

// ---------- la cola del celular ----------
const memoria = (campo = 'clave') => {
  const m = new Map()
  const img = new Map()
  return {
    m,
    img,
    lleno: false,
    listar: async () => [...m.values()].map((x) => structuredClone(x)),
    leer: async (k) => structuredClone(m.get(k)),
    async poner(x, imagen) {
      if (this.lleno) throw new Error('QuotaExceededError')
      m.set(x[campo], structuredClone(x))
      if (imagen) img.set(x[campo], imagen)
    },
    quitar: async (k) => {
      m.delete(k)
      img.delete(k)
    },
    imagen: async (k) => img.get(k),
  }
}
function celular(responder, { pendiente } = {}) {
  const almacen = memoria()
  const pedidos = []
  let t = 1000
  const nuevo = () => crearColaFotos({ almacen, ahora: () => t++, pendiente, enviar: async (x, imagen) => { pedidos.push({ ...x, imagen }); return responder(x) } })
  return { almacen, pedidos, cola: nuevo(), reabrir: nuevo, pasar: (ms) => (t += ms) }
}
const bien = () => ({ status: 201, data: { evidencia: { id: 1 } } })
const campos = (extra = {}) => ({ actaId: 5, numero: 'SSD-CP-2026-001', tipo: 'diligencia-ivc', tomada: '2026-12-03T10:00:00.000Z', lat: null, lng: null, precision: null, municipio: null, marca: null, ...extra })

test('cola: sin red espera con el mismo identificador; al volver sube una vez, de a una y solo con su cuenta', async () => {
  let red = false
  const c = celular(() => (red ? bien() : { status: 0 }))
  const uno = await c.cola.encolar(1, campos(), 'img-1')
  await c.cola.encolar(1, campos(), 'img-2')
  assert.equal(await c.cola.procesar(1, 't'), 'conexion')
  await c.cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 2, 'cada una se intentó una vez: sin bucles, esperan')
  await c.cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 2)
  await c.cola.procesar(2, 't', { volvio: true })
  assert.equal(c.pedidos.length, 2, 'otra cuenta no la ve ni la sube')
  assert.deepEqual(await c.cola.listar(2), [])
  assert.equal(await c.cola.imagen(2, uno.clave), null)
  assert.equal(await c.cola.quitar(2, uno.clave), false)
  red = true
  await Promise.all([c.cola.procesar(1, 't', { volvio: true }), c.cola.procesar(1, 't', { volvio: true })])
  assert.equal(c.pedidos.length, 4, 'dos disparos, cada foto una sola vez')
  assert.equal(c.pedidos[2].clave, uno.clave)
  assert.equal(c.almacen.m.size, 0)
  assert.equal(c.almacen.img.size, 0)
})

test('cola: si la app se cierra a la mitad, la foto sigue y se reintenta con el mismo identificador; la cola no vence', async () => {
  let soltar
  const c = celular(() => new Promise((ok) => (soltar = ok)))
  const x = await c.cola.encolar(1, campos(), 'img')
  const p = c.cola.procesar(1, 't')
  while (!soltar) await new Promise((ok) => setTimeout(ok, 1))
  assert.equal(c.almacen.m.get(x.clave).sinRespuesta, true)
  assert.equal(await c.cola.quitar(1, x.clave), false, 'subiendo no se quita')
  soltar({ status: 200, data: null }) // respondió algo que no confirma nada
  await p
  assert.equal(c.almacen.m.size, 1, 'sin confirmación no se borra')
  c.pasar(365 * 86400000)
  const otra = c.reabrir()
  void otra.procesar(1, 't')
  while (c.pedidos.length < 2) await new Promise((ok) => setTimeout(ok, 1))
  assert.equal(c.pedidos[1].clave, x.clave)
})

test('cola: pasajero espera y tiene tope; definitivo «No subió» y nunca se borra solo', async () => {
  let r = { status: 429, data: { error: 'Demasiados intentos.' } }
  const c = celular(() => r)
  const x = await c.cola.encolar(1, campos(), 'img')
  await c.cola.encolar(1, campos(), 'img-2')
  assert.equal(await c.cola.procesar(1, 't'), 'espera')
  assert.equal(c.pedidos.length, 1, 'con el tope del servidor no se piden las demás')
  assert.ok(c.almacen.m.get(x.clave).proximo >= 1000 + ESPERA_TOPE)
  r = { status: 502, data: null }
  for (let i = 0; i < MAX_INTENTOS * 2 + 5; i++) {
    c.pasar(ESPERAS.at(-1))
    await c.cola.procesar(1, 't')
  }
  assert.ok(c.pedidos.length <= MAX_INTENTOS * 2)
  assert.equal(c.almacen.m.get(x.clave).estado, 'fallido')
  r = { status: 403, data: { error: 'No tienes permiso.', code: 'SIN_PERMISO' } }
  await c.cola.reintentar(1, x.clave)
  await c.cola.procesar(1, 't')
  const f = await c.cola.leer(1, x.clave)
  assert.equal(f.estado, 'fallido')
  assert.match(f.motivo, /No tienes permiso/)
  assert.equal(c.almacen.m.size, 2)
  r = { status: 200, data: { repetida: true, evidencia: null } }
  await c.cola.reintentar(1, x.clave)
  await c.cola.procesar(1, 't')
  assert.equal(c.almacen.m.size, 1, 'el servidor confirmó que ya la tenía')
  assert.equal(await c.cola.quitar(1, [...c.almacen.m.keys()][0]), true)
})

test('cola: sin espacio no se da por guardada, y cada acta no pasa de 20', async () => {
  const c = celular(bien)
  c.almacen.lleno = true
  await assert.rejects(c.cola.encolar(1, campos(), 'img'), { code: 'SIN_ESPACIO' })
  assert.equal(c.almacen.m.size, 0)
  c.almacen.lleno = false
  await c.cola.encolar(1, campos(), 'img', MAX_FOTOS - 1)
  await assert.rejects(c.cola.encolar(1, campos(), 'img', MAX_FOTOS - 1), { code: 'TOPE' })
})

test('acta sin subir: primero sube el acta y después sus fotos; rechazada «No subió» sin perderlas; descartar y subir aparte', async () => {
  const actas = memoria('id')
  let respuesta = null
  let cola
  const deActas = crearCola({
    almacen: actas,
    enviar: async () => {
      if (respuesta) throw respuesta
      return { acta: { id: 7, numero: 'SSD-CP-2026-007', estado: 'finalizada', datos: {} } }
    },
    ganchos: { enlazar: (p, a) => cola.actaSubida(p, a), alRechazar: (p, m) => cola.actaRechazada(p, m), alDescartar: (p) => cola.actaDescartada(p), enlazarAparte: (p, o) => cola.actaAparte(p, o) },
  })
  const c = celular(bien, { pendiente: (cuenta, id) => deActas.leer(cuenta, id) })
  cola = c.cola
  const p = await deActas.crear(1, { tipo: 'diligencia-ivc', formulario: 'Diligencia' })
  await deActas.finalizar(1, p.id, {})
  const sinNumero = campos({ actaId: null, numero: null, local: p.id, marca: { establecimiento: 'Establecimiento de Ejemplo', origen: null, quien: 'PRUEBA UNO' } })
  const x = await cola.encolar(1, sinNumero, 'img')
  respuesta = Object.assign(new Error('sin red'), { status: 0 })
  await deActas.subir(1, 't')
  await cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 0, 'sin el acta arriba no sube')
  respuesta = Object.assign(new Error('Cambió en el servidor.'), { status: 409, code: 'BORRADOR_CAMBIO' })
  await deActas.subir(1, 't')
  assert.equal((await cola.leer(1, x.clave)).estado, 'fallido')
  assert.match((await cola.leer(1, x.clave)).motivo, /Cambió en el servidor/)
  const aparte = await deActas.comoNueva(1, p.id)
  assert.equal((await cola.leer(1, x.clave)).local, aparte.id)
  assert.equal((await cola.leer(1, x.clave)).estado, 'cola')
  respuesta = null
  await deActas.subir(1, 't')
  await cola.procesar(1, 't')
  assert.equal(c.pedidos[0].actaId, 7)
  assert.equal(c.pedidos[0].numero, 'SSD-CP-2026-007', 'la marca de agua ya puede llevar el número')
  assert.equal(c.pedidos[0].tomada, sinNumero.tomada)
  // una foto guardada justo cuando el acta acaba de subir no queda suelta
  const tarde = await cola.encolar(1, { ...sinNumero, local: aparte.id }, 'img')
  assert.equal(tarde.actaId, 7)
  assert.equal(tarde.local, null)
  await cola.quitar(1, tarde.clave)
  // descartar: la cola no borra sola; solo lo que la persona confirmó
  const q = await deActas.crear(1, { tipo: 'diligencia-ivc', formulario: 'Diligencia' })
  const y = await cola.encolar(1, { ...sinNumero, local: q.id }, 'img')
  await deActas.descartar(1, q.id)
  assert.equal((await cola.leer(1, y.clave)).motivo, SIN_ACTA)
  await cola.reintentar(1, y.clave)
  await cola.procesar(1, 't')
  assert.equal(c.pedidos.length, 1)
  assert.equal(await cola.quitarDeActa(2, q.id), 0)
  assert.equal(await cola.quitarDeActa(1, q.id), 1)
  assert.equal(c.almacen.m.size, 0)
})

test('celular lleno al subir el acta: el pendiente no se quita hasta enlazar sus fotos, y tras reiniciar no quedan sueltas', async () => {
  const actas = memoria('id')
  const creadas = new Set()
  let fotosCola
  const deActas = crearCola({
    almacen: actas,
    enviar: async (cuerpo) => {
      creadas.add(cuerpo.id)
      return { acta: { id: 7, numero: 'SSD-CP-2026-007', estado: 'finalizada', datos: {} } }
    },
    ganchos: { enlazar: (p, a) => fotosCola.actaSubida(p, a), enlazarAparte: (p, o) => fotosCola.actaAparte(p, o) },
  })
  let red = false
  const c = celular(() => (red ? bien() : { status: 0 }), { pendiente: (cuenta, id) => deActas.leer(cuenta, id) })
  fotosCola = c.cola
  const p = await deActas.crear(1, { tipo: 'diligencia-ivc', formulario: 'Diligencia' })
  await deActas.finalizar(1, p.id, {})
  const x = await fotosCola.encolar(1, campos({ actaId: null, numero: null, local: p.id }), 'img')
  c.almacen.lleno = true
  // separar sin poder pasar las fotos: se deshace, sin copias
  await assert.rejects(deActas.comoNueva(1, p.id), /No se pudo separar/)
  assert.deepEqual([...actas.m.keys()], [p.id])
  await deActas.subir(1, 't')
  assert.ok(actas.m.has(p.id), 'sin enlace no se quita el pendiente')
  assert.equal(fotosCola.faltaEnlazar(p.id), true)
  assert.equal((await fotosCola.leer(1, x.clave)).actaId, 7)
  assert.equal(c.almacen.m.get(x.clave).local, p.id)
  // con el celular lleno la foto en cola igual se intenta subir
  await fotosCola.procesar(1, 't')
  assert.equal(c.pedidos.at(-1).actaId, 7)
  assert.equal(c.pedidos.at(-1).clave, x.clave)
  // reinicio: sigue lleno y luego se libera
  fotosCola = c.reabrir()
  await deActas.subir(1, 't')
  assert.ok(actas.m.has(p.id))
  c.almacen.lleno = false
  await deActas.subir(1, 't')
  assert.equal(actas.m.size, 0)
  assert.equal(c.almacen.m.get(x.clave).actaId, 7)
  assert.equal(c.almacen.m.get(x.clave).local, null)
  assert.equal(creadas.size, 1, 'siempre el mismo identificador: el acta no se duplica')
  fotosCola = c.reabrir()
  red = true
  await fotosCola.procesar(1, 't', { volvio: true })
  assert.equal(c.almacen.m.size, 0)
})

test('subida directa sin espacio: repite con el mismo envío, dice el motivo real y es honesta cuando no se sabe', async () => {
  let n = 0
  assert.equal(await subirSinCola(async () => { if (!n++) throw { status: 0 }; return 'ok' }), 'ok')
  await assert.rejects(subirSinCola(async () => { throw Object.assign(new Error('No tienes permiso.'), { status: 403 }) }), (e) => !e.dudosa && /No tienes permiso/.test(e.message))
  await assert.rejects(subirSinCola(async () => { throw Object.assign(new Error('x'), { status: 0 }) }), (e) => e.dudosa && e.message === NO_SE_SABE)
  assert.match(leer('src/components/EvidenciasActa.tsx'), /idFoto, cuenta: usuario!\.id/)
})

// ---------- registro, guía y pantallas ----------
test('registro y guía: antes de «primera-apertura», requiere la parte 2, solo en Android, con data-guia que existen', async () => {
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const x = NOVEDADES.find((y) => y.id === ID_FOTOS)
  assert.ok(x && x.soloAndroid && !x.interna && !x.retro && x.pasos.length === 2)
  assert.deepEqual(x.requiere, ['sin-senal-actas'])
  assert.equal(ids.indexOf(ID_FOTOS) + 2, ids.indexOf('primera-apertura')) // entre ellas, los botones pequeños de «toque-44px-acta»
  assert.ok(x.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, ID_FOTOS), false)
  assert.ok(leer('src/components/FotosEnCola.tsx').includes('data-guia="fotos-cola"'))
  assert.ok(leer('src/components/EvidenciasActa.tsx').includes("'acta-fotos-cola'"))
  for (const g of [GUIA, GUIA_ORDENADA]) {
    const m = g.find((y) => y.modulo === 'actas')
    const ve = (si, ruta = true) => pasosDeModulo(m, { aprobada: (id) => (id === ID_FOTOS ? si : true), permitido: () => true, ruta: () => ruta }).filter((p) => p.novedad === ID_FOTOS)
    assert.equal(ve(true).length, 1)
    assert.ok(ve(true)[0].ejemplo.etiqueta.includes('Ejemplo'))
    assert.equal(ve(false).length, 0)
    assert.equal(ve(true, false).length, 0)
  }
})

test('pantallas y privacidad: detrás de la novedad, sin ventanas del navegador y con botones de 44 px', () => {
  assert.match(leer('src/lib/colaFotos.ts'), /return useNovedad\(ID_FOTOS\) && evidencias && actas/)
  assert.match(leer('src/lib/colaFotos.ts'), /const BASE = 'sin-senal-fotos'/)
  assert.match(leer('src/components/EvidenciasActa.tsx'), /conCola \? encolar\(lista, conCamara\) : subir\(lista, conCamara\)/)
  assert.match(leer('src/pages/ActasDigitales.tsx'), /\{conFotos && usuario && <FotosPendientes/)
  assert.match(leer('src/components/AvisoSinSenal.tsx'), /\{conFotos && <AvisoFotos/)
  assert.match(leer('src/pages/Legal.tsx'), /conFotos=\{novedadAprobada\(content, 'sin-senal-fotos'\)\}/)
  assert.match(leer('src/components/FotosEnCola.tsx'), /no se puede recuperar|NO_SE_RECUPERA/)
  assert.match(leer('src/components/FotosEnCola.tsx'), /min-h-\[44px\]/)
  assert.match(leer('src/components/PendientesActas.tsx'), /avisoAlDescartar/)
  for (const f of ['src/components/FotosEnCola.tsx', 'src/lib/colaFotos.ts', 'src/components/EvidenciasActa.tsx']) assert.ok(!/\b(window\.)?(alert|confirm|prompt)\(/.test(leer(f)), f)
  assert.match(leer('server/src/routes/evidencias.js'), /router\.post\('\/', soloConNovedadDeFotos/)
})
