import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { FORMULARIOS, camposIdentificacion, formulario } from '../shared/formularios/index.js'

// Tres novedades internas que cierran lo que halló la auditoría de seguridad: «actas-datos-validados», «historial-campos-seguros» y
// «permisos-delegados-acotados». Sin aprobarlas el servidor se comporta como siempre (incluido guardar el dato malo); aprobadas, rechaza.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-seg-'))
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
let maria
let mariaId
let carla
let carlaId
let pedroId
let sa
let datosMod
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, raw, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) })
  return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const esperar = () => new Promise((ok) => setTimeout(ok, 350))
const reiniciar = async () => (await import('../server/src/security.js')).reiniciarLimites()
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 0xff, 0xd9]).toString('base64')
const movimientos = async (q = '') => (await call('GET', `/historial?por_pagina=100${q ? `&q=${encodeURIComponent(q)}` : ''}`, { token: admin })).data.movimientos

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  datosMod = await import('../server/src/datos.js')
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar({
    'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, evidencias: true, 'permisos-modulo': true,
    papelera: true, historial: true, 'visitas-mapa': true, 'visitas-ver-equipo': true, 'visitas-establecimiento': true, 'admin-componente': true, 'permisos-por-modulo': true,
    'actas-ver-todas': true, 'buscadores-usuarios': true,
  })
  await call('PUT', '/control/permisos', { body: { permisos: { 'visitas-mapa': true } }, headers: DEV })
  admin = await entrar('admin', 'Admin-1234')
  sa = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  const crear = async (usuario, nombre, extra) => (await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: `${usuario}-12345`, ...extra } })).data.usuario
  mariaId = (await crear('maria', 'María Pérez', { componenteId: sa.id, permisos: ['visitas.registrar', 'actas.usar'] })).id
  carlaId = (await crear('carla', 'Carla Admin', { rol: 'admin-componente', adminComponentes: [sa.id] })).id
  pedroId = (await crear('pedro', 'Pedro Salud', { componenteId: sa.id })).id
  await call('PUT', `/componentes/usuario/${mariaId}`, { token: admin, body: { componenteId: sa.id } })
  maria = await entrar('maria', 'maria-12345')
  carla = await entrar('carla', 'carla-12345')
  await call('PUT', '/perfil/firma', { token: maria, body: { imagen: FIRMA } })
  await call('PUT', '/perfil', { token: maria, body: { documento: '49.789.123', cargo: 'Técnico', institucion: 'Secretaría de Salud' } })
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

// ---------- las tres novedades están registradas ----------
test('las tres novedades son nuevas y van antes de «primera-apertura»; las dos de servidor son internas y la de permisos lleva guía', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const ids = ['actas-datos-validados', 'historial-campos-seguros', 'permisos-delegados-acotados']
  const pos = NOVEDADES.findIndex((x) => x.id === 'primera-apertura')
  for (const id of ids) {
    const n = NOVEDADES.find((x) => x.id === id)
    if (id === 'permisos-delegados-acotados') {
      assert.ok(!n.interna && n.pasos[0].ruta === '/permisos' && n.pasos[0].objetivo === 'permisos-delegables' && n.corto.split(' ').length <= 8 && n.perm.includes('permisos.componente'))
    } else assert.ok(n?.interna && !n.pasos, id)
    assert.ok(NOVEDADES.findIndex((x) => x.id === id) < pos, `${id} va antes de primera-apertura`)
    assert.equal(novedadAprobada({}, id), false)
  }
})

// ---------- 1. actas-datos-validados ----------
let mala // acta con un dato mal tipado y una firma de internet, guardada sin la novedad
let visitaId
test('sin aprobarla: el dato mal tipado y la firma externa se guardan y la lista del administrador falla (como hoy)', async () => {
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal(c.status, 201, JSON.stringify(c.data))
  mala = c.data.acta
  const datos = { ...mala.datos, establecimiento: { toString: 1 }, firmas: { ...mala.datos.firmas, establecimiento: [{ nombre: 'X', firma: 'https://evil.test/x.png' }] } }
  const g = await call('PUT', `/actas/${mala.id}`, { token: maria, body: { datos } })
  assert.equal(g.status, 200)
  assert.deepEqual(g.data.acta.datos.establecimiento, { toString: 1 })
  assert.equal(g.data.acta.datos.firmas.establecimiento[0].firma, 'https://evil.test/x.png')
  // una visita con esa acta, para la lista de Visitas
  visitaId = (await call('POST', '/visitas', { token: maria, body: { lat: 10.46, lng: -73.25, tipo: 'ivc' } })).data.visita.id
  await datosMod.ponerVisitaActa(mala.id, visitaId)
  assert.equal((await call('GET', '/actas', { token: admin })).status, 500, 'hoy tumba la lista del administrador')
  assert.equal((await call('GET', '/visitas?todos=1', { token: admin })).status, 500)
  // una copia en la papelera
  const b = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  await call('PUT', `/actas/${b.data.acta.id}`, { token: maria, body: { datos: { ...b.data.acta.datos, establecimiento: { toString: 1 } } } })
  assert.equal((await call('DELETE', `/actas/${b.data.acta.id}`, { token: maria })).status, 204)
  assert.equal((await call('GET', '/papelera', { token: admin })).status, 500)
})

test('aprobada: lo ya guardado mal no tumba a nadie (lista, Visitas, Papelera, PDF) y el borrador con firma de internet no se finaliza', async () => {
  assert.equal((await aprobar({ 'actas-datos-validados': true })).status, 200)
  const l = await call('GET', '/actas', { token: admin })
  assert.equal(l.status, 200)
  assert.equal(l.data.actas.find((a) => a.id === mala.id).establecimiento, '')
  assert.equal((await call('GET', '/visitas?todos=1', { token: admin })).status, 200)
  assert.equal((await call('GET', '/papelera', { token: admin })).status, 200)
  const ver = await call('GET', `/actas/${mala.id}`, { token: admin })
  assert.equal(ver.status, 200)
  assert.deepEqual(ver.data.acta.datos.establecimiento, { toString: 1 }, 'se entrega exactamente lo guardado')
  assert.equal(ver.data.acta.datos.firmas.establecimiento[0].firma, undefined, 'la firma externa ya no llega a la pantalla')
  assert.equal((await call('GET', `/actas/${mala.id}/pdf`, { token: admin })).status, 200)
  const f = await call('POST', `/actas/${mala.id}/finalizar`, { token: maria })
  assert.equal(f.status, 400)
  assert.equal(f.data.code, 'DATOS_INVALIDOS')
  // y un borrador con un campo mal tipado (sin firma de internet) tampoco da error del servidor al finalizar
  const m2 = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  await call('PUT', `/actas/${m2.data.acta.id}`, { token: maria, body: { datos: { ...m2.data.acta.datos, establecimiento: { toString: 1 }, firmas: 'x' } } })
  const f2 = await call('POST', `/actas/${m2.data.acta.id}/finalizar`, { token: maria })
  assert.equal(f2.status, 400, JSON.stringify(f2.data))
  assert.equal((await call('GET', `/actas/${m2.data.acta.id}/pdf`, { token: admin })).status, 200)
})

test('aprobada: se rechaza solo lo peligroso (claves, firmas de internet o dañadas); lo mal tipado se guarda como texto, sin perder nada', async () => {
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  const { id, datos } = { id: c.data.acta.id, datos: c.data.acta.datos }
  const put = (d) => call('PUT', `/actas/${id}`, { token: maria, body: { datos: d } })
  const malo = async (d, motivo, codigo = 'DATOS_INVALIDOS') => {
    const r = await put(d)
    assert.equal(r.status, 400, motivo)
    assert.equal(r.data.code, codigo, motivo)
    return r
  }
  await malo({ ...datos, firmas: { ...datos.firmas, establecimiento: [{ nombre: 'X', firma: 'https://evil.test/x.png' }] } }, 'firma de internet')
  await malo({ ...datos, firmas: { ...datos.firmas, establecimiento: [{ nombre: 'X', firma: 'data:image/gif;base64,R0lGODlh' }] } }, 'firma gif (se pide firmar de nuevo)', 'FIRMA_DANADA')
  await malo({ ...datos, firmas: { ...datos.firmas, establecimiento: [{ nombre: 'X', firma: 'data:image/png;base64,AAAA' }] } }, 'firma dañada', 'FIRMA_DANADA')
  assert.equal((await call('PUT', `/actas/${id}`, { token: maria, raw: JSON.stringify({ datos }).replace('{"entidad"', '{"__proto__":{"admin":true},"entidad"') })).status, 400, '__proto__')
  assert.equal((await call('PUT', `/actas/${id}`, { token: maria, raw: JSON.stringify({ datos: { ...datos, otro: { constructor: { prototype: {} } } } }) })).status, 400, 'constructor')
  assert.equal(({}).admin, undefined, 'nada contaminó los objetos')
  // lo mal tipado no se rechaza ni se pierde: queda como su texto equivalente
  const r1 = await put({ ...datos, establecimiento: { toString: 1 }, correo: ['a@b.co'], firmas: { ...datos.firmas, establecimiento: [{ nombre: { toString: 1 }, firma: FIRMA }] } })
  assert.equal(r1.status, 200, JSON.stringify(r1.data))
  assert.deepEqual(r1.data.acta.datos.establecimiento, { toString: 1 }, 'se guarda tal cual')
  assert.deepEqual(r1.data.acta.datos.correo, ['a@b.co'])
  assert.deepEqual(r1.data.acta.datos.firmas.establecimiento[0].nombre, { toString: 1 })
  await malo({ ...datos, texto: 'x'.repeat(100001) }, 'texto desmedido')
  assert.equal((await call('GET', '/actas', { token: admin })).status, 200)
  // lo bueno sigue pasando: firma PNG y JPG hechas en la app, textos, números y sí/no
  const bueno = { ...datos, establecimiento: 'Restaurante El Buen Sabor', ciudad: 'Valledupar', extra: 5, otro: true, firmas: { ...datos.firmas, establecimiento: [{ nombre: 'Carlos', documento: '1065', firma: FIRMA }, { nombre: 'Ana', firma: JPG }] } }
  const ok = await put(bueno)
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(ok.data.acta.datos.firmas.establecimiento[0].firma, FIRMA)
})

test('aprobada: un acta antigua con datos atípicos se abre, se edita otro campo y se guarda y vuelve a abrir IDÉNTICA', async () => {
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'capacitacion' } })
  assert.equal(c.status, 201)
  const id = c.data.acta.id
  const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  const base = c.data.acta.datos
  const legado = {
    ...base,
    desarrollo: 'texto largo '.repeat(4200).slice(0, 50000),
    legado: { a: { b: { c: { d: { e: 'profundo' } } } } },
    asistencia: 'Ana, Luis y Pedro', // tabla guardada como texto
    componentes: 'Salud ambiental', // casillas guardadas como texto
    temas: null,
    firmas: { ...base.firmas, funcionarios: ['no es un objeto'], establecimiento: [{ nombre: 'Carlos', firma: GIF }] },
  }
  await datosMod.guardarDatosActa(id, legado) // como lo dejó una versión anterior
  const abierta = (await call('GET', `/actas/${id}`, { token: maria })).data.acta
  assert.deepEqual(abierta.datos, legado, 'al abrir llega exactamente lo guardado')
  assert.equal((await call('GET', '/actas', { token: admin })).status, 200)
  assert.equal((await call('GET', `/actas/${id}/pdf`, { token: admin })).status, 200, 'el PDF tolera los datos mal formados')
  // se edita otro campo, sin tocar nada más; la firma gif de una app vieja sigue como hoy (hay que firmar de nuevo)
  const conGif = await call('PUT', `/actas/${id}`, { token: maria, body: { datos: { ...abierta.datos, fecha: '2026-11-05' } } })
  assert.equal(conGif.status, 400)
  assert.equal(conGif.data.code, 'FIRMA_DANADA')
  const sinGif = { ...abierta.datos, fecha: '2026-11-05', firmas: { ...abierta.datos.firmas, establecimiento: [{ nombre: 'Carlos' }] } }
  assert.equal((await call('PUT', `/actas/${id}`, { token: maria, body: { datos: sinGif } })).status, 200)
  const guardada = (await datosMod.actaPorId(id)).datos
  assert.deepEqual(guardada, sinGif, 'se guardó tal cual')
  assert.deepEqual((await call('GET', `/actas/${id}`, { token: maria })).data.acta.datos, sinGif, 'se vuelve a abrir idéntica')
})

test('el paso de guía de permisos señala una línea acotada que existe en PermisosEquipo, solo con la novedad', () => {
  const f = fs.readFileSync(new URL('../src/components/PermisosEquipo.tsx', import.meta.url), 'utf8')
  const i = f.indexOf('data-guia="permisos-delegables"')
  assert.ok(i > 0)
  assert.ok(f.slice(i - 120, i).includes('acotado && ('), 'solo con la novedad')
  assert.ok(f.slice(i, i + 250).includes('</p>'), 'es una línea corta, no un contenedor')
})

test('aprobada: solo los errores de tipo o forma de los datos pasan a 400; un fallo de base de datos, de red o un HttpError no', async () => {
  const { esErrorDeForma } = await import('../server/src/datosActa.js')
  const { HttpError } = await import('../server/src/security.js')
  assert.equal(esErrorDeForma(new TypeError('x.slice is not a function')), true)
  assert.equal(esErrorDeForma(new RangeError('x')), true)
  assert.equal(esErrorDeForma(new Error('connection terminated unexpectedly')), false, 'base de datos')
  assert.equal(esErrorDeForma(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })), false, 'red')
  assert.equal(esErrorDeForma(new HttpError(404, 'x')), false)
  // y en el servidor: el finalizar con un dato de forma mala sigue dando 400 claro
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  await call('PUT', `/actas/${c.data.acta.id}`, { token: maria, body: { datos: { ...c.data.acta.datos, firmas: { funcionarios: { no: 'lista' } } } } })
  assert.equal((await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria })).status, 400)
})

test('aprobada: lo que la app siempre manda (los datos iniciales de cada formato y cada campo con su tipo) sigue guardándose', async () => {
  for (const def of FORMULARIOS) {
    const c = await call('POST', '/actas', { token: maria, body: { tipo: def.id } })
    assert.equal(c.status, 201, def.id)
    const datos = { ...c.data.acta.datos }
    const campos = [...(def.secciones ?? []).flatMap((s) => s.campos), ...(def.familia === 'inspeccion' ? camposIdentificacion(def) : [])]
    for (const k of campos) datos[k.id] = k.tipo === 'tabla' ? [{ a: 'x', b: '1' }] : k.tipo === 'casillas' ? [k.opciones?.[0] ?? 'x'] : k.tipo === 'numero' ? 5 : k.tipo === 'sino' ? 'Sí' : 'Texto de prueba'
    if (def.familia === 'inspeccion') datos.respuestas = Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A', hallazgos: 'ok', critico: false }])))
    const r = await call('PUT', `/actas/${c.data.acta.id}`, { token: maria, body: { datos } })
    assert.equal(r.status, 200, `${def.id}: ${JSON.stringify(r.data)}`)
    await call('DELETE', `/actas/${c.data.acta.id}`, { token: maria })
  }
  assert.ok(formulario('diligencia-ivc'))
})

// ---------- 2. historial-campos-seguros ----------
const intentoFallido = async (extra) => {
  await reiniciar()
  return call('POST', '/session', { body: { usuario: 'maria', clave: 'incorrecta-1', ...extra } })
}
test('sin aprobarla: un intento fallido anónimo guarda los campos extra tal cual (como hoy)', async () => {
  const r = await intentoFallido({ nombre: { grande: 'x'.repeat(5000) }, motivo: 'm'.repeat(500), email: 'a@b.co', permisos: [{ x: 1 }] })
  assert.equal(r.status, 401)
  await esperar()
  const m = (await movimientos()).find((x) => x.modulo === 'Sesión' && x.detalle.fallido && x.detalle.motivo)
  assert.ok(m, 'quedó guardado')
  assert.equal(m.detalle.motivo.length, 500)
  assert.equal(typeof m.detalle.nombre, 'object')
})

test('aprobada: el intento fallido solo guarda el usuario (si existe, recortado) y el resultado; nada extra ni objetos', async () => {
  assert.equal((await aprobar({ 'historial-campos-seguros': true })).status, 200)
  const r = await intentoFallido({ nombre: { grande: 'x'.repeat(5000) }, motivo: 'm'.repeat(500), email: 'a@b.co', permisos: [{ x: 1 }], rol: 'admin' })
  assert.equal(r.status, 401)
  await esperar()
  const ms = await movimientos()
  const m = ms.find((x) => x.modulo === 'Sesión' && x.detalle.resultado === 'rechazado')
  assert.ok(m)
  assert.deepEqual(m.detalle, { usuario: 'maria', resultado: 'rechazado', fallido: true })
  // un usuario que no existe (o una contraseña escrita en su lugar) no se guarda
  await intentoFallido({ usuario: 'Clave-Secreta-Escrita-Aqui-1' })
  await esperar()
  const x = (await movimientos()).find((y) => y.modulo === 'Sesión' && y.objetivo === 'Un usuario que no existe')
  assert.deepEqual(x.detalle, { resultado: 'rechazado', fallido: true })
  assert.ok(!JSON.stringify(await movimientos()).includes('Clave-Secreta'))
})

test('aprobada: en los demás movimientos solo escalares cortos (≤ 200) y listas cortas, con tope de tamaño; los viejos se ven igual', async () => {
  const motivo = 'por error '.repeat(100)
  const r = await call('PUT', `/usuarios/${pedroId}`, { token: admin, body: { nombre: 'Pedro Renombrado', motivo, formatos: { a: 'b'.repeat(9000) }, permisos: ['visitas.registrar'] } })
  assert.equal(r.status, 200)
  await esperar()
  const m = (await movimientos()).find((x) => x.modulo === 'Usuarios' && x.detalle.nombre === 'Pedro Renombrado')
  assert.ok(m)
  assert.equal(m.detalle.motivo.length, 200)
  assert.equal(m.detalle.formatos, undefined, 'un objeto del cliente nunca se guarda')
  assert.deepEqual(m.detalle.permisos, ['visitas.registrar'])
  assert.ok(JSON.stringify(m.detalle).length <= 4300)
  // el movimiento anterior (sin la novedad) sigue visible con todo lo que tenía
  assert.ok((await movimientos()).some((x) => x.detalle.motivo?.length === 500))
})

test('aprobada: compatible con «historial-detalle-completo» (el detalle sigue saliendo y la aprobación de uno no afecta al otro)', async () => {
  assert.equal((await aprobar({ 'historial-detalle-completo': true })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: admin, body: { activo: false, motivo: { x: 1 } } })).status, 200)
  await esperar()
  const m = (await movimientos()).find((x) => x.modulo === 'Usuarios' && x.accion === 'La desactivó' && x.detalle.completo)
  assert.ok(m, 'el detalle completo se guarda')
  assert.equal(m.detalle.motivo, undefined)
  assert.equal(m.detalle.completo.resultado, 'hecho')
  await call('PUT', `/usuarios/${pedroId}`, { token: admin, body: { activo: true } })
  await aprobar({ 'historial-detalle-completo': false })
})

// ---------- 3. permisos-delegados-acotados ----------
test('sin aprobarla: el administrador de componente da cualquier permiso de la lista, incluso los que él no tiene (como hoy)', async () => {
  // el general le deja solo algunos permisos a Carla
  assert.equal((await aprobar({ 'admin-componente-permisos': true })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['usuarios.componente', 'permisos.componente', 'visitas.registrar'] } })).status, 200)
  carla = await entrar('carla', 'carla-12345')
  const r = await call('PUT', `/usuarios/${pedroId}`, { token: carla, body: { permisos: ['visitas.registrar', 'actas.borrar', 'visitas.ver'] } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(r.data.usuario.permisos.sort(), ['actas.borrar', 'visitas.registrar', 'visitas.ver'])
})

test('aprobada: solo permisos que se ofrecen y que ella tiene; el general no cambia; se conserva lo que la persona ya tenía', async () => {
  assert.equal((await aprobar({ 'permisos-delegados-acotados': true })).status, 200)
  const pon = (token, id, permisos) => call('PUT', `/usuarios/${id}`, { token, body: { permisos } })
  // pedro ya tenía actas.borrar y visitas.ver (de antes): Carla puede dejarlos, aunque no sean suyos
  assert.equal((await pon(carla, pedroId, ['visitas.registrar', 'actas.borrar', 'visitas.ver'])).status, 200, 'conservar lo que ya tenía')
  // actas.borrar no se ofrece (su novedad no está aprobada) y no es suyo: no se puede dar a otra persona
  const mia = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'nuevo1', nombre: 'Nuevo Uno', clave: 'nuevo1-12345', componenteId: sa.id } })).data.usuario
  const r = await pon(carla, mia.id, ['actas.borrar'])
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'PERMISO_NO_DELEGABLE')
  assert.match(r.data.error, /tú mismo tienes/)
  // se ofrece (actas.usar) pero ella no lo tiene
  assert.equal((await pon(carla, mia.id, ['actas.usar'])).status, 403)
  // lo que sí tiene y se ofrece
  assert.equal((await pon(carla, mia.id, ['visitas.registrar'])).status, 200)
  // al crear a alguien también
  const nueva = await call('POST', '/usuarios', { token: carla, body: { usuario: 'nuevo2', nombre: 'Nuevo Dos', clave: 'nuevo2-12345', componenteId: sa.id, permisos: ['actas.usar'] } })
  assert.equal(nueva.status, 403)
  assert.equal((await call('POST', '/usuarios', { token: carla, body: { usuario: 'nuevo2', nombre: 'Nuevo Dos', clave: 'nuevo2-12345', componenteId: sa.id, permisos: ['visitas.registrar'] } })).status, 201)
  // también por el módulo Permisos
  assert.equal((await call('PUT', `/permisos/${mia.id}`, { token: carla, body: { permisos: ['visitas.registrar', 'actas.usar'] } })).status, 403)
  // el administrador general sigue pudiendo dar cualquiera
  assert.equal((await pon(admin, mia.id, ['actas.borrar', 'actas.usar'])).status, 200)
})

test('aprobada: sin «Equipo por subcomponente» no reparte «ver lo de todos» (daría la vista de toda la entidad); con él, sí', async () => {
  // Carla tiene «ver visitas de todos» (se lo dio el general) y se ofrece
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['usuarios.componente', 'permisos.componente', 'visitas.registrar', 'visitas.ver'] } })).status, 200)
  carla = await entrar('carla', 'carla-12345')
  const { id } = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'nuevo3', nombre: 'Nuevo Tres', clave: 'nuevo3-12345', componenteId: sa.id } })).data.usuario
  const r = await call('PUT', `/usuarios/${id}`, { token: carla, body: { permisos: ['visitas.ver'] } })
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'PERMISO_NO_DELEGABLE')
  assert.equal((await aprobar({ 'equipo-subcomponentes': true })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${id}`, { token: carla, body: { permisos: ['visitas.ver'] } })).status, 200)
})
