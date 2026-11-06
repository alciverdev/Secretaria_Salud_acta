import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { formulario } from '../shared/formularios/index.js'
import { NOMBRES_MUNICIPIOS } from '../shared/municipios.js'

// Tres novedades nuevas: «Ajustes a las actas» (hallazgos y rayas), «Mapa de visitas: alfileres, municipio…» y «Evidencias de las visitas»
// (visita del acta, fotos con georreferencia, subcomponentes y el módulo). Cada una apagada no cambia nada. Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-ev-'))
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
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null, buf: tipo.includes('json') ? null : Buffer.from(await r.arrayBuffer()), tipo }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const permiso = (permisos) => call('PUT', '/control/permisos', { body: { permisos }, headers: DEV })
const ANIO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const JPG = fs.readFileSync(new URL('./fixtures/evidencia.jpg', import.meta.url))
const FOTO = 'data:image/jpeg;base64,' + JPG.toString('base64')

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

let admin
let ana
let luis
let comp
const preparacion = formulario('inspeccion-preparacion')
/** acta de preparación lista para finalizar (todo Aceptable salvo lo que se pida) */
const datosPrep = (base, respuestas = {}) => ({
  ...base,
  ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Restaurante', nit: '900.123.456-7', inscripcion: 'INS-1', nombreComercial: 'Asadero El Fogón', direccion: 'Cra 9 # 5-10', municipio: 'Valledupar',
  representante: 'Ana', representanteDocTipo: 'C.C.', representanteDoc: '49111222', direccionNotificacion: 'Cra 9', municipioNotificacion: 'Valledupar', horario: 'L-S', trabajadores: '5',
  motivo: 'PROGRAMACIÓN', medida: 'NO',
  respuestas: { ...Object.fromEntries(preparacion.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }]))), ...respuestas },
  firmas: { funcionarios: base.firmas.funcionarios, establecimiento: [{ nombre: 'Ana', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }] },
})

test('preparación: Ana y Luis en Salud Ambiental, con su firma', async () => {
  await aprobar({ 'usuarios-acceso': true, 'componentes': true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, 'visitas-mapa': true, notificaciones: true })
  await permiso({ 'visitas-mapa': true })
  admin = await entrar('admin', 'Admin-1234')
  comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  for (const [usuario, nombre] of [['ana', 'Ana Ríos'], ['luis', 'Luis Díaz']]) {
    const id = (await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: `${usuario}-1234`, permisos: ['visitas.registrar'] } })).data.usuario.id
    await call('PUT', `/componentes/usuario/${id}`, { token: admin, body: { componenteId: comp.id } })
  }
  ana = await entrar('ana', 'ana-1234')
  luis = await entrar('luis', 'luis-1234')
  for (const t of [ana, luis]) assert.equal((await call('PUT', '/perfil/firma', { token: t, body: { imagen: FIRMA } })).status, 200)
})

test('sin aprobar las tres novedades nuevas, nada cambia', async () => {
  // visitas: el municipio no se pide ni se guarda
  const v = await call('POST', '/visitas', { token: ana, body: { lat: 10.46, lng: -73.25, tipo: 'ivc', municipio: 'Valledupar' } })
  assert.equal(v.status, 201)
  assert.equal(v.data.visita.municipio, null)
  // evidencias y subcomponentes no existen
  assert.equal((await call('GET', '/evidencias', { token: ana })).status, 403)
  assert.equal((await call('POST', `/componentes/${comp.id}/subcomponentes`, { token: admin, body: { nombre: 'Alimentos' } })).status, 403)
  assert.equal((await call('GET', '/componentes', { token: admin })).data.subcomponentes, undefined)
  // actas: el hallazgo sigue siendo opcional aunque el aspecto sea Inaceptable; la lista no habla de evidencias
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', visita: { lat: 10.4, lng: -73.2, municipio: 'Valledupar' } } })
  assert.equal(c.data.acta.visitaId, null, 'sin la novedad, el acta no crea visita')
  const r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos, { '1.1': { cal: 'I' } }) } })
  assert.equal(r.status, 200, r.data?.error)
  assert.equal((await call('GET', '/actas', { token: ana })).data.actas[0].evidencias, undefined)
  assert.equal((await call('PUT', `/actas/${c.data.acta.id}/visita`, { token: ana, body: { visita: { lat: 1, lng: 1, municipio: 'Valledupar' } } })).status, 403)
})

test('«Ajustes a las actas»: el hallazgo es obligatorio cuando el aspecto es Inaceptable o Aceptable con requerimiento', async () => {
  await aprobar({ 'actas-ajustes': true })
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion' } })
  let r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos, { '1.1': { cal: 'I' }, '1.2': { cal: 'AR' } }) } })
  assert.equal(r.status, 400)
  assert.match(r.data.error, /Hallazgo del aspecto 1\.1/)
  assert.match(r.data.error, /Hallazgo del aspecto 1\.2/)
  r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos, { '1.1': { cal: 'I', hallazgos: 'Paredes con humedad.' }, '1.2': { cal: 'AR', hallazgos: 'Grietas.' } }) } })
  assert.equal(r.status, 200, r.data?.error)
  // el PDF final sale (con las rayas en lo vacío)
  const pdf = await call('GET', `/actas/${c.data.acta.id}/pdf`, { token: ana })
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
})

test('«Mapa de visitas»: el municipio del Cesar es obligatorio y queda guardado', async () => {
  await aprobar({ 'visitas-mejoras': true })
  assert.equal((await call('POST', '/visitas', { token: ana, body: { lat: 10.46, lng: -73.25, tipo: 'ivc' } })).status, 400)
  assert.equal((await call('POST', '/visitas', { token: ana, body: { lat: 10.46, lng: -73.25, tipo: 'ivc', municipio: 'Bogotá' } })).status, 400)
  const v = await call('POST', '/visitas', { token: ana, body: { lat: 10.46, lng: -73.25, tipo: 'ivc', municipio: 'Pueblo Bello' } })
  assert.equal(v.status, 201)
  assert.equal(v.data.visita.municipio, 'Pueblo Bello')
  assert.equal((await call('GET', '/visitas', { token: ana })).data.visitas[0].municipio, 'Pueblo Bello')
  assert.equal(NOMBRES_MUNICIPIOS.length, 25)
})

let acta
let foto
test('«Evidencias»: el acta nace con su visita, al finalizar avisa que faltan las fotos y las fotos quedan cifradas con su ubicación', async () => {
  await aprobar({ evidencias: true })
  // subcomponentes: Alimentos dentro de Salud Ambiental; Ana queda en Alimentos
  const sub = await call('POST', `/componentes/${comp.id}/subcomponentes`, { token: admin, body: { nombre: 'Alimentos' } })
  assert.equal(sub.status, 201)
  const lista = (await call('GET', '/componentes', { token: admin })).data
  assert.equal(lista.subcomponentes.length, 1)
  const idAna = lista.usuarios.find((x) => x.usuario === 'ana').id
  assert.equal((await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { subcomponenteId: 999 } })).status, 400)
  assert.equal((await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { subcomponenteId: sub.data.subcomponente.id } })).status, 200)
  ana = await entrar('ana', 'ana-1234')
  // crear el acta con su visita (municipio y ubicación): la ciudad y el municipio del acta salen de la visita
  assert.equal((await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', visita: { lat: 10.47, lng: -73.24, municipio: 'Narnia' } } })).status, 400)
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', visita: { lat: 10.4701, lng: -73.2402, precision: 12, municipio: 'Valledupar' } } })
  assert.equal(c.status, 201)
  acta = c.data.acta
  assert.ok(acta.visitaId)
  assert.equal(acta.datos.ciudad, 'Valledupar')
  const det = await call('GET', `/actas/${acta.id}`, { token: ana })
  assert.equal(det.data.visita.municipio, 'Valledupar')
  assert.equal(det.data.visita.tipo, 'ivc')
  assert.equal(det.data.visita.establecimiento, 'preparacion')
  assert.deepEqual(det.data.evidencias, [])
  // finalizar: queda el aviso de las evidencias pendientes
  const f = await call('POST', `/actas/${acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(acta.datos) } })
  assert.equal(f.status, 200, f.data?.error)
  acta = f.data.acta
  const avisos = (await call('GET', '/avisos', { token: ana })).data.avisos
  assert.ok(avisos.some((a) => a.titulo === `Carga las evidencias del acta ${acta.numero}` && a.ruta === `/actas/${acta.id}`))
  assert.equal((await call('GET', '/actas', { token: ana })).data.actas.find((a) => a.id === acta.id).evidencias, 0, 'la lista dice que faltan')
  // cargar una foto (la marca de agua la pone la app): solo JPG sano y solo quien hizo el acta
  assert.equal((await call('POST', '/evidencias', { token: ana, body: { actaId: acta.id, imagen: FIRMA } })).status, 400, 'PNG no')
  const danada = Buffer.from(JPG)
  danada[danada.length - 1] = 0
  assert.equal((await call('POST', '/evidencias', { token: ana, body: { actaId: acta.id, imagen: 'data:image/jpeg;base64,' + danada.toString('base64') } })).status, 400)
  assert.equal((await call('POST', '/evidencias', { token: luis, body: { actaId: acta.id, imagen: FOTO } })).status, 404, 'Luis no ve el acta de Ana')
  const e = await call('POST', '/evidencias', { token: ana, body: { actaId: acta.id, imagen: FOTO, lat: 10.4702, lng: -73.2403, precision: 8, municipio: 'Valledupar', tomada: new Date().toISOString() } })
  assert.equal(e.status, 201)
  foto = e.data.evidencia
  assert.equal(foto.municipio, 'Valledupar')
  // guardada cifrada: en el archivo de datos no está la foto tal cual
  assert.ok(!fs.readFileSync(process.env.DATOS_FILE, 'utf8').includes(JPG.toString('base64').slice(0, 60)))
  const img = await call('GET', `/evidencias/${foto.id}/imagen`, { token: ana })
  assert.equal(img.status, 200)
  assert.ok(img.buf.equals(JPG), 'se devuelve la misma foto')
  assert.equal((await call('GET', `/evidencias/${foto.id}/imagen`, { token: luis })).status, 404)
  assert.equal((await call('GET', `/evidencias/${foto.id}/imagen`, { token: admin })).status, 200, 'el administrador ve todas')
})

test('módulo Evidencias: componente › subcomponente › persona › municipio › tipo, con lo necesario para buscar por número, establecimiento o NIT', async () => {
  const r = await call('GET', '/evidencias', { token: admin })
  assert.equal(r.status, 200)
  const a = r.data.actas.find((x) => x.id === acta.id)
  assert.equal(a.componente.sigla, 'SA')
  assert.equal(a.subcomponente.nombre, 'Alimentos')
  assert.equal(a.autor.nombre, 'Ana Ríos')
  assert.equal(a.municipio, 'Valledupar')
  assert.equal(a.formulario, 'Preparación de alimentos')
  assert.equal(a.establecimiento, 'Asadero El Fogón')
  assert.ok(a.documentos.includes('900.123.456-7'))
  assert.equal(a.evidencias.length, 1)
  // la persona ve solo las suyas
  assert.ok((await call('GET', '/evidencias', { token: luis })).data.actas.every((x) => x.autor.id !== a.autor.id))
  // visitas: «Info» trae las actas y las fotos de esa visita
  const info = await call('GET', `/visitas/${acta.visitaId}/info`, { token: ana })
  assert.equal(info.status, 200)
  assert.equal(info.data.actas[0].numero, acta.numero)
  assert.equal(info.data.actas[0].evidencias.length, 1)
  assert.equal((await call('GET', `/visitas/${acta.visitaId}/info`, { token: luis })).status, 404)
  // borrar la foto
  assert.equal((await call('DELETE', `/evidencias/${foto.id}`, { token: luis })).status, 404)
  assert.equal((await call('DELETE', `/evidencias/${foto.id}`, { token: ana })).status, 204)
  assert.equal((await call('GET', '/evidencias', { token: ana })).data.actas.find((x) => x.id === acta.id).evidencias.length, 0)
})

test('marcar después la visita de un acta, o usar una visita ya marcada', async () => {
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc' } })
  assert.equal(c.data.acta.visitaId, null)
  const m = await call('PUT', `/actas/${c.data.acta.id}/visita`, { token: ana, body: { visita: { lat: 10.1, lng: -73.1, municipio: 'Agustín Codazzi' } } })
  assert.equal(m.status, 200)
  assert.equal(m.data.visita.municipio, 'Agustín Codazzi')
  // otra acta en la misma visita
  const otra = await call('POST', '/actas', { token: ana, body: { tipo: 'congelamiento', visitaId: m.data.visita.id } })
  assert.equal(otra.data.acta.visitaId, m.data.visita.id)
  assert.equal((await call('POST', '/actas', { token: luis, body: { tipo: 'congelamiento', visitaId: m.data.visita.id } })).status, 404, 'la visita de otra persona no')
  // cambiar a Ana de componente le quita el subcomponente
  const sp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Pública', sigla: 'SP' } })).data.componente
  const lista = (await call('GET', '/componentes', { token: admin })).data
  const idAna = lista.usuarios.find((x) => x.usuario === 'ana').id
  const r = await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { componenteId: sp.id } })
  assert.equal(r.data.usuario.subcomponenteId, null)
  // las fotos se cargan con el acta finalizada (la marca de agua lleva su número)
  assert.equal((await call('POST', '/evidencias', { token: ana, body: { actaId: c.data.acta.id, imagen: FOTO } })).status, 409)
})

test('«Eliminar borradores»: sin aprobarla, como antes; aprobada, solo con el permiso y solo borradores propios', async () => {
  const b1 = await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc' } })
  assert.equal((await call('DELETE', `/actas/${b1.data.acta.id}`, { token: ana })).status, 204, 'sin la novedad, como antes')
  await aprobar({ 'permisos-modulo': true, 'actas-borrar-borradores': true })
  const b2 = await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc' } })
  const sin = await call('DELETE', `/actas/${b2.data.acta.id}`, { token: ana })
  assert.equal(sin.status, 403)
  assert.equal(sin.data.code, 'SIN_PERMISO')
  // el permiso sale en Permisos y lo da el administrador
  const per = (await call('GET', '/permisos', { token: admin })).data
  assert.ok(per.permisos.some((p) => p.id === 'actas.borrar'))
  const idAna = per.usuarios.find((x) => x.usuario === 'ana').id
  assert.equal((await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.borrar'] } })).status, 200)
  assert.equal((await call('DELETE', `/actas/${b2.data.acta.id}`, { token: ana })).status, 204)
  assert.equal((await call('GET', `/actas/${b2.data.acta.id}`, { token: ana })).status, 404)
  // las finalizadas nunca; las de otra persona, tampoco
  assert.equal((await call('DELETE', `/actas/${acta.id}`, { token: ana })).status, 409)
  const deLuis = await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc' } })
  assert.equal((await call('DELETE', `/actas/${deLuis.data.acta.id}`, { token: ana })).status, 404)
})

test('«Permiso para usar cada módulo»: Actas y Evidencias solo con su permiso; «Ver evidencias de todos»', async () => {
  assert.ok(!(await call('GET', '/permisos', { token: admin })).data.permisos.some((p) => p.id === 'actas.usar'))
  assert.equal((await call('GET', '/actas', { token: luis })).status, 200, 'sin aprobarla, como antes')
  await aprobar({ 'permisos-por-modulo': true })
  const per = (await call('GET', '/permisos', { token: admin })).data
  assert.ok(per.permisos.some((p) => p.id === 'actas.usar'))
  assert.ok(per.permisos.some((p) => p.id === 'evidencias.usar'))
  const r = await call('GET', '/actas', { token: luis })
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'SIN_PERMISO')
  assert.equal((await call('GET', '/evidencias', { token: luis })).status, 403)
  assert.equal((await call('POST', '/evidencias', { token: ana, body: { actaId: acta.id, imagen: FOTO } })).status, 403, 'cargar fotos es parte de Actas')
  assert.equal((await call('GET', '/actas', { token: admin })).status, 200, 'el administrador lo tiene todo')
  const idLuis = per.usuarios.find((x) => x.usuario === 'luis').id
  await call('PUT', `/permisos/${idLuis}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.usar', 'evidencias.usar'] } })
  assert.equal((await call('GET', '/actas', { token: luis })).status, 200)
  const ev = await call('GET', '/evidencias', { token: luis })
  assert.equal(ev.status, 200)
  assert.ok(!ev.data.actas.some((x) => x.autor.nombre === 'Ana Ríos'), 'solo las suyas')
  await call('PUT', `/permisos/${idLuis}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.usar', 'evidencias.usar', 'evidencias.todas'] } })
  assert.ok((await call('GET', '/evidencias', { token: luis })).data.actas.some((x) => x.autor.nombre === 'Ana Ríos'), 'con «Ver evidencias de todos», las de todo el equipo')
})
