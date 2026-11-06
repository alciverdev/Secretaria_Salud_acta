import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { formulario } from '../shared/formularios/index.js'

// Cumplimiento legal: datos de la entidad, correo del acta (aceptación y baja con un clic), aviso de privacidad en el correo
// y eliminación de datos personales. Cada novedad apagada no cambia nada. Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-legal-'))
const CORREOS = path.join(dir, 'correos.json')
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: CORREOS,
  DATABASE_URL: '',
})

let server
let u
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const ANIO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const ultimoCorreo = () => JSON.parse(fs.readFileSync(CORREOS, 'utf8')).at(-1)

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
let idAna
const preparacion = formulario('inspeccion-preparacion')
const datosPrep = (base) => ({
  ...base,
  ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Restaurante', nit: '900.123.456-7', inscripcion: 'INS-1', nombreComercial: 'Asadero El Fogón', direccion: 'Cra 9 # 5-10', municipio: 'Valledupar',
  representante: 'Ana', representanteDocTipo: 'C.C.', representanteDoc: '49111222', direccionNotificacion: 'Cra 9', municipioNotificacion: 'Valledupar', horario: 'L-S', trabajadores: '5',
  motivo: 'PROGRAMACIÓN', medida: 'NO', correo: 'Asadero@Correo.co',
  respuestas: Object.fromEntries(preparacion.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }]))),
  firmas: { funcionarios: base.firmas.funcionarios, establecimiento: [{ nombre: 'Ana', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }] },
})
const actaFinalizada = async () => {
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion' } })
  const f = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos) } })
  assert.equal(f.status, 200, f.data?.error)
  return f.data.acta
}

test('preparación: Ana en Salud Ambiental, con su firma', async () => {
  await aprobar({ 'usuarios-acceso': true, 'componentes': true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, notificaciones: true })
  admin = await entrar('admin', 'Admin-1234')
  const comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  idAna = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'ana', nombre: 'Ana Ríos', clave: 'ana-12345' } })).data.usuario.id
  await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { componenteId: comp.id } })
  ana = await entrar('ana', 'ana-12345')
  assert.equal((await call('PUT', '/perfil/firma', { token: ana, body: { imagen: FIRMA } })).status, 200)
})

test('sin aprobar las novedades legales, nada cambia', async () => {
  const e = await call('GET', '/legal')
  assert.equal(e.status, 200)
  assert.deepEqual(e.data.entidad, { nombre: 'Secretaría de Salud Departamental del Cesar', entidadMayor: 'Gobernación del Cesar', ciudad: 'Valledupar, Cesar' })
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { nit: '1' } })).status, 403)
  assert.equal((await call('POST', '/mis-datos/borrado', { token: ana })).status, 403)
  assert.equal((await call('POST', `/usuarios/${idAna}/borrar-datos`, { token: admin, body: { confirmo: true } })).status, 403)
  const a = await actaFinalizada()
  const r = await call('POST', `/actas/${a.id}/enviar`, { token: ana, body: {} })
  assert.equal(r.status, 200, 'el correo sale como antes, sin pedir la aceptación')
  const c = ultimoCorreo()
  assert.equal(c.para, 'asadero@correo.co')
  assert.ok(!/privacidad|baja/.test(c.texto), 'sin pie legal')
  assert.equal(c.encabezados, undefined)
})

test('«Datos de la entidad»: el administrador los guarda y salen en lo público', async () => {
  await aprobar({ 'legal-datos-entidad': true })
  assert.equal((await call('PUT', '/legal/entidad', { token: ana, body: { nit: '1' } })).status, 403, 'solo el administrador')
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { correo: 'no-es-correo' } })).status, 400)
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { web: 'gobcesar.gov.co' } })).status, 400)
  const r = await call('PUT', '/legal/entidad', { token: admin, body: { nit: '800.000.000-1', correo: 'datos@ejemplo.gov.co', telefono: '605 000 0000', nombre: '  Secretaría   de Salud  ' } })
  assert.equal(r.status, 200, r.data?.error)
  const e = (await call('GET', '/legal')).data.entidad
  assert.equal(e.nit, '800.000.000-1')
  assert.equal(e.correo, 'datos@ejemplo.gov.co')
  assert.equal(e.nombre, 'Secretaría de Salud')
  assert.equal(e.entidadMayor, 'Gobernación del Cesar', 'lo que no se llena queda con lo que se sabe')
  // la opción apagada en el Centro (devSettings.entidad = false) no se puede usar
  assert.equal((await call('PUT', '/control', { body: { settings: { entidad: false } }, headers: DEV })).status, 200)
  assert.equal((await call('PUT', '/legal/entidad', { token: admin, body: { nit: '2' } })).status, 403)
  assert.equal((await call('PUT', '/control', { body: { settings: { entidad: true } }, headers: DEV })).status, 200)
})

test('«Correo del acta»: pide la aceptación, lleva la baja con un clic y no vuelve a enviar a quien se dio de baja', async () => {
  await aprobar({ 'correo-acepta-baja': true, 'legal-privacidad': true })
  const a = await actaFinalizada()
  const sin = await call('POST', `/actas/${a.id}/enviar`, { token: ana, body: {} })
  assert.equal(sin.status, 400)
  assert.equal(sin.data.code, 'SIN_ACEPTACION')
  const r = await call('POST', `/actas/${a.id}/enviar`, { token: ana, body: { acepta: true } })
  assert.equal(r.status, 200, r.data?.error)
  assert.equal(r.data.envio.acepta, true, 'la aceptación queda en el registro del envío')
  const c = ultimoCorreo()
  assert.match(c.texto, /Tratamiento de datos personales: .*Ley 1581 de 2012/)
  assert.match(c.texto, /\/#\/privacidad/)
  const t = /#\/baja\?t=([\w.-]+)/.exec(c.texto)?.[1]
  assert.ok(t, 'el pie trae el enlace de baja')
  assert.match(c.encabezados['List-Unsubscribe'], /\/api\/legal\/baja\?t=/)
  assert.equal(c.encabezados['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  // la página de baja: el correo tapado; con el enlace alterado no sirve
  const g = await call('GET', `/legal/baja?t=${t}`)
  assert.equal(g.status, 200)
  assert.equal(g.data.deBaja, false)
  assert.match(g.data.correo, /^a\*+@correo\.co$/)
  const falso = t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')
  assert.equal((await call('POST', `/legal/baja?t=${falso}`)).status, 400)
  // un clic (como los programas de correo: POST al enlace del encabezado)
  assert.equal((await call('POST', `/legal/baja?t=${t}`)).status, 200)
  assert.equal((await call('GET', `/legal/baja?t=${t}`)).data.deBaja, true)
  const otra = await call('POST', `/actas/${a.id}/enviar`, { token: ana, body: { acepta: true } })
  assert.equal(otra.status, 409)
  assert.equal(otra.data.code, 'CORREO_DE_BAJA')
  // a otro correo sí
  assert.equal((await call('POST', `/actas/${a.id}/enviar`, { token: ana, body: { acepta: true, para: 'otro@correo.co' } })).status, 200)
})

test('«Eliminación de datos personales»: la persona lo pide, al administrador le llega el aviso y los borra', async () => {
  await aprobar({ 'borrar-mis-datos': true })
  const p = await call('POST', '/mis-datos/borrado', { token: ana })
  assert.equal(p.status, 201)
  assert.ok(p.data.pedido)
  assert.equal((await call('POST', '/mis-datos/borrado', { token: admin })).status, 400, 'el administrador no')
  const avisos = (await call('GET', '/avisos', { token: admin })).data.avisos
  assert.ok(avisos.some((x) => x.titulo === 'Ana Ríos pidió borrar sus datos personales' && x.ruta === '/usuarios'))
  const enLista = (await call('GET', '/usuarios', { token: admin })).data.usuarios.find((x) => x.id === idAna)
  assert.ok(enLista.borradoPedido)
  // puede arrepentirse
  assert.equal((await call('DELETE', '/mis-datos/borrado', { token: ana })).data.pedido, null)
  await call('POST', '/mis-datos/borrado', { token: ana })
  const actasAntes = (await call('GET', '/actas', { token: admin })).data.actas.filter((x) => x.autor === 'Ana Ríos').length
  assert.equal((await call('POST', `/usuarios/${idAna}/borrar-datos`, { token: admin, body: {} })).status, 400, 'hay que confirmar')
  const r = await call('POST', `/usuarios/${idAna}/borrar-datos`, { token: admin, body: { confirmo: true } })
  assert.equal(r.status, 200, r.data?.error)
  assert.equal(r.data.usuario.activo, false)
  assert.equal(r.data.usuario.email, null)
  assert.equal(r.data.usuario.usuario, `borrado-${idAna}`)
  assert.ok(r.data.usuario.borradoHecho)
  // ya no entra, su firma ya no está y sus actas se conservan
  assert.equal(await entrar('ana', 'ana-12345'), undefined)
  const datos = JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
  assert.ok(!Object.keys(datos.archivos ?? {}).some((k) => k.startsWith(`${idAna}:`)), 'sin archivos de Ana')
  assert.ok(!(datos.avisos ?? []).some((x) => x.user_id === idAna), 'sin sus avisos')
  assert.equal((await call('GET', '/actas', { token: admin })).data.actas.filter((x) => x.autor === 'Ana Ríos').length, actasAntes, 'las actas se conservan')
  assert.equal((await call('POST', '/usuarios/1/borrar-datos', { token: admin, body: { confirmo: true } })).status, 400, 'el administrador no se borra')
})
