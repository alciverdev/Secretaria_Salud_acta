import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import zlib from 'node:zlib'
import { crearMotor } from '../shared/sinSenal.js'
import { faltantes, firmasDe, formulario } from '../shared/formularios/index.js'
import { claseDeFallo, crearCola, crearSerie, estable, faltantesLocales, huellaDatos, momentoCreible, momentoDelTelefono, paraEnviar, RUTA_LOCAL, ID_ENVIO } from '../shared/sinSenalActas.js'
import { sellar } from '../server/src/selloHora.js'
import { diaCO } from '../shared/fechaActa.js'

// Novedad «sin-senal-actas»: parte 2 del trabajo sin señal (crear, llenar, firmar y finalizar). Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-ssa-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: path.join(dir, 'correos.json'),
  DATABASE_URL: '', // vacía: dotenv no la vuelve a cargar del .env
})
const leer = (f) => fs.readFileSync(f, 'utf8')
const ANIO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const DEV = { 'x-dev-key': process.env.DEV_KEY }

let server
let u
let uno
let dos
let unoId
let dosId
let tokenUno
let tokenDos
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const enDisco = () => JSON.parse(leer(process.env.DATOS_FILE))
const actas = () => enDisco().actas ?? []
const consecutivos = () => Object.values(enDisco().consecutivos ?? {}).reduce((s, n) => s + n, 0)

const DATOS = () => ({
  ciudad: 'Valledupar', fecha: diaCO(hace(180)), funcionarios: 'PRUEBA UNO', entidad: 'Secretaría de Salud Departamental del Cesar', establecimiento: 'Establecimiento de Ejemplo', direccion: 'Calle 1 # 2-3',
  correo: 'persona@ejemplo.com', fin: 'verificar condiciones', atendido: 'PRUEBA ATIENDE', atendidoCc: '1000000009', atendidoCalidad: 'administrador', objetivo: 'Inspección', antecedentes: 'NO', desarrollo: 'Recorrido.',
  firmas: { funcionarios: [{ nombre: 'PRUEBA UNO', firma: FIRMA }], establecimiento: [{ nombre: 'PRUEBA ATIENDE', documento: '1000000009', cargo: 'Administrador', firma: FIRMA }] },
})
const hace = (min) => new Date(Date.now() - min * 60000).toISOString()
// la hora que el servidor le firmó a esa persona en su última conexión
const sello = (cuenta, min = 200) => sellar(cuenta, Date.now() - min * 60000)
const envio = (cuenta, extra = {}) => {
  const creadoEn = extra.creadoEn ?? hace(180)
  const dia = Number.isFinite(Date.parse(creadoEn)) ? diaCO(creadoEn) : diaCO()
  return { id: crypto.randomUUID(), cuenta, tipo: 'diligencia-ivc', subcomponenteId: null, creadoEn, sello: sello(cuenta), selloFin: sello(cuenta), finalizar: false, datos: { ...DATOS(), fecha: dia }, ...extra }
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar({ 'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, 'app-abrir-archivos': true })
  const admin = await entrar('admin', 'Admin-1234')
  const comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Componente de Prueba', sigla: 'CP' } })).data.componente.id
  for (const [usuario, nombre] of [['prueba.uno', 'PRUEBA UNO'], ['prueba.dos', 'PRUEBA DOS']]) {
    const id = (await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: 'Prueba-1234' } })).data.usuario.id
    await call('PUT', `/componentes/usuario/${id}`, { token: admin, body: { componenteId: comp } })
    if (usuario === 'prueba.uno') unoId = id
    else dosId = id
  }
  tokenUno = await entrar('prueba.uno', 'Prueba-1234')
  tokenDos = await entrar('prueba.dos', 'Prueba-1234')
  uno = (body, headers) => call('POST', '/actas/sin-senal', { token: tokenUno, body, headers })
  dos = (body) => call('POST', '/actas/sin-senal', { token: tokenDos, body })
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

// ---------- sin aprobar: idéntico a hoy ----------
test('sin aprobar: la subida no existe (403) y crear un acta ignora el identificador del celular', async () => {
  await aprobar({ 'sin-senal-lectura': true })
  assert.ok(!('asignacion' in (await call('GET', '/actas/formularios', { token: tokenUno })).data), 'la lista de formatos no cambia')
  assert.equal((await call('GET', '/actas/sello', { token: tokenUno })).status, 403)
  const r = await uno(envio(unoId))
  assert.equal(r.status, 403)
  assert.equal(r.data.code, 'NOVELTY_PENDING')
  assert.equal(actas().length, 0)
  const origenId = crypto.randomUUID()
  const a = await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc', origenId } })
  const b = await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc', origenId } })
  assert.equal(a.status, 201)
  assert.notEqual(a.data.acta.id, b.data.acta.id, 'como hoy: dos peticiones, dos borradores')
  assert.ok(actas().every((x) => !('origen_id' in x) && !('subida_id' in x)), 'no queda ninguna marca nueva')
  assert.deepEqual(Object.keys(a.data.acta).sort(), ['componenteId', 'creado', 'datos', 'envios', 'estado', 'finalizadoEn', 'id', 'numero', 'subcomponenteId', 'tipo', 'actualizado', 'userId', 'visitaId'].sort())
})

test('aprobar exige «sin-senal-lectura»', async () => {
  const { aplicarNovedades } = await import('../server/src/novedades.js')
  assert.throws(() => aplicarNovedades({}, { 'sin-senal-actas': true }), { code: 'NEEDS' })
  assert.equal((await aprobar({ 'sin-senal-actas': true })).status, 200)
})

// ---------- servidor ----------
test('acta hecha sin señal: el número lo pone el servidor, se conserva la fecha de la visita y reintentar no duplica ni gasta otro número', async () => {
  const antes = actas().length
  const gastados = consecutivos()
  const finalizadoEn = hace(120)
  const cuerpo = envio(unoId, { finalizar: true, finalizadoEn, numero: 'SSD-XX-1999-999' })
  const r = await uno(cuerpo)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.acta.estado, 'finalizada')
  assert.match(r.data.acta.numero, new RegExp(`^SSD-CP-${ANIO}-\\d+$`), 'el número del teléfono se ignora')
  assert.equal(r.data.acta.finalizadoEn, finalizadoEn)
  assert.equal(r.data.acta.creado, cuerpo.creadoEn)
  assert.equal(r.data.acta.datos.firmas.funcionarios[0].nombre, 'PRUEBA UNO')
  for (let i = 0; i < 3; i++) {
    const otra = await uno(cuerpo)
    assert.equal(otra.status, 200)
    assert.equal(otra.data.repetida, true)
    assert.equal(otra.data.acta.numero, r.data.acta.numero)
  }
  assert.equal(actas().length, antes + 1)
  assert.equal(consecutivos(), gastados + 1)
})

test('dos envíos iguales a la vez: una sola acta y un solo número', async () => {
  const antes = actas().length
  const gastados = consecutivos()
  const cuerpo = envio(unoId, { finalizar: true, finalizadoEn: hace(60) })
  const r = await Promise.all([uno(cuerpo), uno(cuerpo), uno(cuerpo)])
  assert.deepEqual(r.map((x) => x.status), [200, 200, 200], JSON.stringify(r.map((x) => x.data?.error)))
  assert.equal(new Set(r.map((x) => x.data.acta.numero)).size, 1)
  assert.equal(actas().length, antes + 1)
  assert.equal(consecutivos(), gastados + 1)
})

test('la misma identificación con otro contenido sobre un acta ya finalizada no la cambia', async () => {
  const cuerpo = envio(unoId, { finalizar: true, finalizadoEn: hace(30) })
  const r = await uno(cuerpo)
  const otra = await uno({ ...cuerpo, datos: { ...DATOS(), establecimiento: 'Otro de Ejemplo' } })
  assert.equal(otra.status, 409)
  assert.equal(otra.data.code, 'YA_FINALIZADA')
  assert.equal(actas().find((a) => a.id === r.data.acta.id).datos.establecimiento, 'Establecimiento de Ejemplo')
})

test('una fecha que no se puede comprobar se rechaza con su motivo: no se cambia en silencio ni se crea nada', async () => {
  const [n, g] = [actas().length, consecutivos()]
  const ayer = diaCO(Date.now() - 86400000)
  for (const [que, cambio] of [
    ['sin hora firmada', { sello: undefined }],
    ['hora firmada falsa', { sello: `${Date.now()}.abc` }],
    ['hora de otra persona', { sello: sello(dosId) }],
    ['anterior a la última conexión', { creadoEn: hace(300), datos: { ...DATOS(), fecha: diaCO(hace(300)) } }],
    ['más de un día después', { sello: sello(unoId, 60 * 40) }],
    ['en el futuro', { creadoEn: new Date(Date.now() + 3600000).toISOString() }],
    ['no es una hora', { creadoEn: 'ayer' }],
    ['una fecha elegida, anterior', { datos: { ...DATOS(), fecha: '2020-01-01' } }],
    ['finalizada antes de crearse', { finalizar: true, finalizadoEn: hace(195), creadoEn: hace(100), datos: { ...DATOS(), fecha: diaCO(hace(100)) } }],
    ['finalizada sin hora firmada', { finalizar: true, finalizadoEn: hace(10), selloFin: undefined }],
  ]) {
    const r = await uno(envio(unoId, cambio))
    assert.equal(r.status, 409, `${que}: ${r.status} ${JSON.stringify(r.data?.error)}`)
    assert.equal(r.data.code, 'FECHA_NO_CREIBLE', que)
    assert.match(r.data.error, /sigue guardado en este celular/, que)
  }
  assert.ok(ayer)
  assert.deepEqual([actas().length, consecutivos()], [n, g])
})

test('hecha sin señal hace días y subida hoy: el PDF y el correo llevan el día de la visita, nunca el de subida', async () => {
  const hecha = Date.now() - 3 * 86400000
  const dia = diaCO(hecha)
  const creadoEn = new Date(hecha).toISOString()
  // finalizada de noche (en hora universal ya es el día siguiente): se imprime igual el día de la visita
  const noche = new Date(`${dia}T20:30:00-05:00`)
  const base = Math.min(hecha, noche.getTime())
  const cuerpo = envio(unoId, { creadoEn: new Date(base).toISOString(), sello: sellar(unoId, base - 60000), selloFin: sellar(unoId, base - 60000), finalizar: true, finalizadoEn: noche.toISOString(), datos: { ...DATOS(), fecha: dia } })
  assert.ok(creadoEn)
  const r = await uno(cuerpo)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(diaCO(r.data.acta.finalizadoEn), dia)
  assert.ok(!/subida|nacida|diaVisita|dia_visita|origen/i.test(Object.keys(r.data.acta).join()), 'la fecha de subida es solo interna')
  assert.ok(actas().find((a) => a.id === r.data.acta.id).subida_en, 'pero queda guardada')
  const texto = await textoPdf(r.data.acta.id)
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  const [anio, mes, d] = dia.split('-').map(Number)
  assert.ok(texto.includes(`el día ${d} del mes de ${MESES[mes - 1]} de ${anio}`), texto.slice(-600))
  const hoy = diaCO()
  const [ha, hm, hd] = hoy.split('-').map(Number)
  assert.ok(!texto.includes(`el día ${hd} del mes de ${MESES[hm - 1]} de ${ha}`))
  for (const forma of [`${String(hd).padStart(2, '0')}/${String(hm).padStart(2, '0')}/${ha}`, hoy]) assert.ok(!texto.includes(forma), forma)
  // el correo: ni en el asunto ni en el texto hay fecha alguna
  assert.equal((await call('POST', `/actas/${r.data.acta.id}/enviar`, { token: tokenUno, body: { para: 'persona@ejemplo.com' } })).status, 200)
  const correo = JSON.parse(leer(process.env.CORREO_SIMULADO)).at(-1)
  assert.ok(![hoy, `${hd} de ${MESES[hm - 1]}`].some((x) => `${correo.asunto} ${correo.texto}`.includes(x)))
})

test('la copia aparte de un borrador conserva el día de su original, sin hora del teléfono', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const cuerpo = envio(unoId, { copiaDe: a.id, sello: undefined, datos: { ...DATOS(), fecha: diaCO(a.creado) } })
  const r = await uno(cuerpo)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.acta.creado, a.creado)
  assert.equal((await uno({ ...envio(unoId, { copiaDe: a.id }), datos: { ...DATOS(), fecha: '2020-01-01' } })).data.code, 'FECHA_NO_CREIBLE')
  assert.equal((await dos({ ...cuerpo, id: crypto.randomUUID(), cuenta: dosId })).data.code, 'FECHA_NO_CREIBLE', 'no se copia el día de un acta ajena')
})

test('la hora del teléfono se cuenta desde la del servidor; un reloj atrasado o más de un día sin conexión no sirven', () => {
  const r = { t: Date.parse('2026-11-20T15:00:00Z'), local: 1e12, sello: 's' }
  assert.equal(momentoDelTelefono(r, 1e12 + 3600000).iso, '2026-11-20T16:00:00.000Z', 'aunque el reloj del teléfono diga otro año')
  assert.match(momentoDelTelefono(r, 1e12 - 3600000).motivo, /atrasada/)
  assert.match(momentoDelTelefono(r, 1e12 + 3600000, 1e12 + 8 * 3600000).motivo, /atrasada/)
  assert.match(momentoDelTelefono(r, 1e12 + 30 * 3600000).motivo, /más de un día/)
  assert.match(momentoDelTelefono(null).motivo, /conectado antes/)
  const s = Date.now() - 3600000
  assert.ok(momentoCreible(new Date(s + 1000).toISOString(), { sello: s }))
  assert.equal(momentoCreible(new Date(s - 3600000).toISOString(), { sello: s }), null)
  assert.equal(momentoCreible(new Date().toISOString(), { sello: null }), null)
})

test('rechazo: dice el motivo, no crea nada ni gasta número; corregido, el mismo pendiente sube', async () => {
  const antes = actas().length
  const gastados = consecutivos()
  const cuerpo = envio(unoId, { finalizar: true, finalizadoEn: hace(10), datos: { ...DATOS(), atendido: '', establecimiento: '' } })
  const r = await uno(cuerpo)
  assert.equal(r.status, 400)
  assert.equal(r.data.code, 'INCOMPLETA')
  assert.match(r.data.error, /^Falta: /)
  assert.equal(actas().length, antes)
  assert.equal(consecutivos(), gastados)
  const bien = await uno({ ...cuerpo, datos: DATOS() })
  assert.equal(bien.status, 200, JSON.stringify(bien.data))
  assert.equal(consecutivos(), gastados + 1)
})

test('otra cuenta no puede subir ni tocar lo ajeno', async () => {
  const antes = actas().length
  const r = await dos(envio(unoId))
  assert.equal(r.status, 409)
  assert.equal(r.data.code, 'OTRA_CUENTA')
  assert.equal(actas().length, antes)
  const mia = await uno(envio(unoId))
  const robo = await dos({ id: crypto.randomUUID(), cuenta: dosId, actaId: mia.data.acta.id, datos: { ciudad: 'X' }, bases: [await huellaDatos(mia.data.acta.datos)], finalizar: false })
  assert.equal(robo.status, 404)
  // el mismo identificador en otra cuenta es otra acta (no ve la primera)
  const mismo = envio(unoId)
  const a = await uno(mismo)
  const b = await dos({ ...mismo, cuenta: dosId, sello: sello(dosId), selloFin: sello(dosId) })
  assert.equal(b.status, 200)
  assert.notEqual(a.data.acta.id, b.data.acta.id)
  assert.equal((await call('POST', '/actas/sin-senal', { body: envio(unoId) })).status, 401)
})

test('un borrador que cambió en el servidor no se sobrescribe; si no cambió, sí', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const base = await huellaDatos((await call('GET', `/actas/${a.id}`, { token: tokenUno })).data.acta.datos)
  // cambia por otro lado
  await call('PUT', `/actas/${a.id}`, { token: tokenUno, body: { datos: { ...a.datos, ciudad: 'Aguachica' } } })
  const cuerpo = { id: crypto.randomUUID(), cuenta: unoId, actaId: a.id, bases: [base], finalizar: false, selloFin: sellar(unoId, Date.now() - 60000), datos: { ...a.datos, ciudad: 'Valledupar' } }
  const r = await uno(cuerpo)
  assert.equal(r.status, 409)
  assert.equal(r.data.code, 'BORRADOR_CAMBIO')
  assert.equal(actas().find((x) => x.id === a.id).datos.ciudad, 'Aguachica')
  assert.equal((await uno({ ...cuerpo, finalizar: true, finalizadoEn: hace(5), datos: DATOS() })).data.code, 'BORRADOR_CAMBIO')
  // con la base correcta sí entra, y repetirlo no cambia nada
  const bien = { ...cuerpo, bases: [await huellaDatos((await call('GET', `/actas/${a.id}`, { token: tokenUno })).data.acta.datos)] }
  assert.equal((await uno(bien)).status, 200)
  assert.equal((await uno(bien)).status, 200)
  assert.equal(actas().find((x) => x.id === a.id).datos.ciudad, 'Valledupar')
  // se finaliza desde el celular el mismo borrador, sin crear otro
  const antes = actas().length
  const fin = await uno({ ...bien, bases: [await huellaDatos(actas().find((x) => x.id === a.id).datos)], datos: DATOS(), finalizar: true, finalizadoEn: new Date().toISOString() })
  assert.equal(fin.status, 200, JSON.stringify(fin.data))
  assert.equal(fin.data.acta.id, a.id)
  assert.equal(actas().length, antes)
})

test('creada con señal pero sin respuesta: el mismo identificador la encuentra, no hace otra', async () => {
  const origenId = crypto.randomUUID()
  const antes = actas().length
  const a = await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc', origenId } })
  assert.equal((await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc', origenId } })).data.acta.id, a.data.acta.id)
  const r = await uno(envio(unoId, { id: origenId, finalizar: true, finalizadoEn: new Date().toISOString() }))
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.acta.id, a.data.acta.id)
  assert.equal(actas().length, antes + 1)
})

test('borrador subido y luego seguido en el celular: se actualiza el mismo; si alguien lo cambió, no', async () => {
  const cuerpo = envio(unoId)
  const a = (await uno(cuerpo)).data.acta
  const v2 = await uno({ ...cuerpo, datos: { ...cuerpo.datos, ciudad: 'Codazzi' } })
  assert.equal(v2.status, 200, JSON.stringify(v2.data))
  assert.equal(v2.data.acta.id, a.id)
  assert.equal(v2.data.acta.datos.ciudad, 'Codazzi')
  await call('PUT', `/actas/${a.id}`, { token: tokenUno, body: { datos: { ...v2.data.acta.datos, ciudad: 'Curumaní' } } })
  const v3 = await uno({ ...cuerpo, datos: { ...cuerpo.datos, ciudad: 'Becerril' } })
  assert.equal(v3.data.code, 'BORRADOR_CAMBIO')
  await call('DELETE', `/actas/${a.id}`, { token: tokenUno })
  assert.equal((await uno(cuerpo)).data.code, 'ACTA_ELIMINADA')
})

test('entrada hostil: se rechaza sin romper el servidor', async () => {
  let hondo = {}
  for (let i = 0; i < 400; i++) hondo = { x: hondo }
  const antes = actas().length
  for (const [cambio, estado] of [
    [{ id: '../../x' }, 400], [{ id: 5 }, 400], [{ cuenta: String(unoId) }, 409], [{ datos: [] }, 400], [{ datos: 'x' }, 400], [{ datos: hondo }, 400],
    [{ tipo: 'no-existe' }, 400], [{ actaId: 'uno' }, 400], [{ actaId: 999999 }, 404], [{ datos: { fecha: diaCO(hace(180)), firmas: { funcionarios: [{ firma: 'data:image/png;base64,AAAA' }] } } }, 400],
  ]) {
    const r = await uno({ ...envio(unoId), ...cambio })
    assert.equal(r.status, estado, `${Object.keys(cambio)}: ${JSON.stringify(r.data)}`)
  }
  assert.equal(actas().length, antes)
})

test('la visita marcada sin señal queda con el día en que se creó el acta, y el aviso de evidencias sale una vez', async () => {
  assert.equal((await aprobar({ 'visitas-mapa': true, evidencias: true })).status, 200)
  const visitas = () => enDisco().visits.length
  const n = visitas()
  const cuerpo = envio(unoId, { finalizar: true, finalizadoEn: hace(100), visita: { lat: 10.4, lng: -73.2, precision: 8, municipio: 'Valledupar' } })
  const r = await uno(cuerpo)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  await uno(cuerpo)
  assert.equal(visitas(), n + 1)
  assert.equal(enDisco().visits.at(-1).at, cuerpo.creadoEn)
  assert.equal(enDisco().avisos.filter((a) => a.ruta === `/actas/${r.data.acta.id}`).length, 1)
  assert.equal((await uno(envio(unoId, { visita: { lat: 999, lng: 0, municipio: 'Valledupar' } }))).status, 400)
  assert.equal((await aprobar({ evidencias: false })).status, 200)
})

test('Historial: queda el movimiento sin nombres, cédulas, correos ni montos', async () => {
  await new Promise((ok) => setTimeout(ok, 150))
  const filas = (enDisco().historial ?? []).filter((h) => /sin señal/.test(h.accion))
  assert.ok(filas.length)
  const texto = JSON.stringify(filas.map((h) => ({ accion: h.accion, detalle: h.detalle })))
  for (const dato of ['PRUEBA ATIENDE', '1000000009', 'persona@ejemplo.com', 'Establecimiento de Ejemplo']) assert.ok(!texto.includes(dato), dato)
})

// una firma distinta de la de siempre (PNG de 2x2)
const otraFirma = () => {
  const trozo = (tipo, datos) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo), datos])
    const n = Buffer.alloc(4)
    n.writeUInt32BE(datos.length)
    const c = Buffer.alloc(4)
    c.writeUInt32BE(zlib.crc32(cuerpo))
    return Buffer.concat([n, cuerpo, c])
  }
  const ihdr = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0])
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', zlib.deflateSync(Buffer.from([0, 9, 9, 9, 9, 9, 9, 0, 9, 9, 9, 9, 9, 9]))), trozo('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}
const conFuncionario = (datos, cambio) => ({ ...datos, firmas: { ...datos.firmas, funcionarios: [{ ...datos.firmas.funcionarios[0], ...cambio }] } })

test('finalizada en otro equipo y aquí solo cambió la firma o un dato del primer funcionario: no se da por guardada', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const bases = [await huellaDatos(a.datos)]
  const fin = await call('POST', `/actas/${a.id}/finalizar`, { token: tokenUno, body: { datos: DATOS() } })
  assert.equal(fin.status, 200, JSON.stringify(fin.data))
  const cuerpo = { id: crypto.randomUUID(), cuenta: unoId, actaId: a.id, bases, finalizar: false, datos: DATOS() }
  // cambiado, vaciado o quitado: todo cuenta como diferencia
  for (const cambio of [{ firma: otraFirma() }, { cargo: 'Otro cargo de prueba' }, { firma: undefined }, { firma: '' }, { nombre: '' }]) {
    for (const finalizar of [false, true]) {
      const r = await uno({ ...cuerpo, finalizar, datos: conFuncionario(DATOS(), cambio) })
      assert.equal(r.status, 409, `${Object.keys(cambio)}: ${JSON.stringify(r.data)}`)
      assert.equal(r.data.code, 'YA_FINALIZADA')
    }
  }
  for (const datos of [{ ...DATOS(), correo: undefined }, { ...DATOS(), desarrollo: '' }]) assert.equal((await uno({ ...cuerpo, datos })).data.code, 'YA_FINALIZADA')
  // exactamente lo mismo sí está guardado
  assert.equal((await uno({ ...cuerpo, datos: (await call('GET', `/actas/${a.id}`, { token: tokenUno })).data.acta.datos })).data.repetida, true)
  // y en el teléfono, un rechazo no quita nada; una respuesta sin finalizar tampoco
  const b = banco({ enviar: async (c) => ({ acta: { id: 1, datos: c.datos, estado: 'borrador' } }) })
  const p = await b.cola.crear(1, base)
  await b.cola.finalizar(1, p.id, { ciudad: 'A' })
  await b.cola.subir(1, 't')
  assert.equal(b.datos.size, 1)
})

test('quitar la firma sin señal y finalizar: no se da por subido si otro equipo la finalizó con la firma anterior', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  await call('PUT', `/actas/${a.id}`, { token: tokenUno, body: { datos: DATOS() } })
  const bases = [await huellaDatos(DATOS())]
  assert.equal((await call('PUT', '/perfil/firma', { token: tokenUno, body: { imagen: FIRMA } })).status, 200)
  assert.equal((await call('POST', `/actas/${a.id}/finalizar`, { token: tokenUno, body: { datos: DATOS() } })).status, 200)
  const r = await uno({ id: crypto.randomUUID(), cuenta: unoId, actaId: a.id, bases, finalizar: true, finalizadoEn: new Date().toISOString(), selloFin: sello(unoId), datos: conFuncionario(DATOS(), { firma: undefined }) })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data.code, 'YA_FINALIZADA')
  assert.equal((await call('DELETE', '/perfil/firma', { token: tokenUno })).status, 204)
})

test('finalizada con señal y sin respuesta: el mismo identificador la reconoce; con otro contenido, no', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const envioId = crypto.randomUUID()
  const f = await call('POST', `/actas/${a.id}/finalizar`, { token: tokenUno, body: { datos: DATOS(), envioId } })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  const cuerpo = { id: envioId, cuenta: unoId, actaId: a.id, bases: [], finalizar: true, finalizadoEn: new Date().toISOString(), selloFin: sello(unoId), datos: DATOS() }
  const [n, g] = [actas().length, consecutivos()]
  const r = await uno(cuerpo)
  assert.equal(r.data.repetida, true, JSON.stringify(r.data))
  assert.equal(r.data.acta.numero, f.data.acta.numero)
  assert.equal((await uno({ ...cuerpo, datos: conFuncionario(DATOS(), { firma: undefined }) })).data.code, 'YA_FINALIZADA')
  assert.equal((await uno({ ...cuerpo, id: crypto.randomUUID() })).data.code, 'YA_FINALIZADA')
  assert.deepEqual([actas().length, consecutivos()], [n, g])
})

test('de «sin subcomponente» a uno asignado antes de subir: se rechaza, no se mueve en silencio', async () => {
  assert.equal((await aprobar({ 'visitas-mapa': true, evidencias: true })).status, 200)
  const admin = await entrar('admin', 'Admin-1234')
  const yo = () => enDisco().users.find((x) => x.id === unoId)
  const mover = async (cambio) => assert.equal((await call('PUT', `/componentes/usuario/${unoId}`, { token: admin, body: cambio })).status, 200)
  await mover({ subcomponenteId: null })
  const cuerpo = envio(unoId, { componenteId: yo().componente_id, subcomponenteId: null })
  assert.equal(paraEnviar({ ...base, id: 'x', cuenta: 1, subcomponenteId: null, datos: {} }).subcomponenteId, null)
  const sub = (await call('POST', `/componentes/${yo().componente_id}/subcomponentes`, { token: admin, body: { nombre: 'Sub asignado después' } })).data.subcomponente.id
  await mover({ subcomponenteId: sub })
  const n = actas().length
  const r = await uno(cuerpo)
  assert.equal(r.data.code, 'CAMBIO_ASIGNACION', JSON.stringify(r.data))
  assert.equal(actas().length, n)
  await mover({ subcomponenteId: null })
  assert.equal((await uno(cuerpo)).status, 200)
  assert.equal((await aprobar({ evidencias: false })).status, 200)
})

test('cargo escrito y luego vaciado en un borrador hecho sin señal: queda vacío, no vuelve el de «Mi firma»', async () => {
  assert.equal((await call('PUT', '/perfil', { token: tokenUno, body: { documento: '1000000001', cargo: 'Técnico de prueba', institucion: 'Institución de prueba' } })).status, 200)
  const cuerpo = envio(unoId, { datos: { ...conFuncionario(DATOS(), { cargo: '', calidad: '', firma: undefined }), fecha: diaCO(hace(180)) } })
  const r = await uno(cuerpo)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const yo = () => actas().find((x) => x.id === r.data.acta.id).datos.firmas.funcionarios[0]
  // lo vaciado queda vacío; lo que nunca se escribió se completa
  assert.deepEqual([yo().cargo, yo().calidad, yo().documento, yo().institucion], ['', '', '1000000001', 'Institución de prueba'])
  assert.equal((await uno(cuerpo)).status, 200)
  assert.equal(yo().cargo, '')
  assert.match(leer('src/pages/ActasDigitales.tsx'), /for \(const k of \['documento', 'cargo', 'institucion', 'calidad'\]\) if \(!yo\[k\]\) delete yo\[k\]/)
})

test('sin saber el subcomponente (formatos guardados antes de aprobar) no se sube a ciegas: la asignación viene con la hora firmada', async () => {
  const n = actas().length
  const r = await uno(envio(unoId, { subcomponenteId: undefined }))
  assert.equal(r.data.code, 'CAMBIO_ASIGNACION', JSON.stringify(r.data))
  assert.equal(actas().length, n)
  assert.deepEqual((await call('GET', '/actas/sello', { token: tokenUno })).data.asignacion, { subcomponenteId: null })
  assert.match(leer('src/lib/colaActas.ts'), /return m\.asignacion \? m : \{ motivo: SIN_HORA \}/)
  assert.match(leer('src/pages/ActasDigitales.tsx'), /subcomponenteId: sub\?\.id \?\? momento\.asignacion!\.subcomponenteId/)
})

test('guardados en serie: uno en camino a la vez, lo pendiente espera y todo lo enviado cuenta como conocido', async () => {
  const serie = crearSerie()
  const llegadas = []
  let soltar
  const a = serie.encolar(5, { v: 1 }, () => new Promise((ok) => (soltar = () => (llegadas.push(1), ok()))))
  const b = serie.encolar(5, { v: 2 }, async () => llegadas.push(2))
  const falla = serie.encolar(5, { v: 3 }, async () => { throw new Error('sin red') })
  const d = serie.encolar(5, { v: 4 }, async () => llegadas.push(4))
  assert.ok(serie.enCamino(5) && !serie.enCamino(6))
  assert.deepEqual(serie.versiones(5).map((x) => x.v), [1, 2, 3, 4])
  const almacen = new Map()
  const enviados = []
  const cola = crearCola({ almacen: { listar: async () => [...almacen.values()], leer: async (k) => almacen.get(k), poner: async (p) => void almacen.set(p.id, p), quitar: async (k) => void almacen.delete(k) }, enviar: async (c) => (enviados.push(c), { acta: { id: 5, datos: c.datos, estado: 'borrador' } }), enCamino: serie.enCamino })
  let libre = 0
  serie.alLiberar(() => libre++)
  const p = await cola.editarServidor(1, { actaId: 5, ...base, datos: { v: 9 }, bases: ['x'] })
  await cola.anotarBases(1, 5, ['y'])
  await cola.subir(1, 't')
  await cola.subir(1, 't', { solo: p.id })
  assert.equal(enviados.length, 0, 'mientras haya un guardado en camino no se sube')
  await new Promise((ok) => setTimeout(ok, 5))
  assert.deepEqual(llegadas, [], 'el segundo no sale antes de que termine el primero')
  soltar()
  await Promise.all([a, b, d, falla.catch(() => {})])
  await new Promise((ok) => setTimeout(ok, 5))
  assert.deepEqual(llegadas, [1, 2, 4])
  assert.ok(!serie.enCamino(5) && libre === 1)
  await cola.subir(1, 't')
  assert.deepEqual([enviados.length, enviados[0].bases], [1, ['x', 'y']])
  assert.match(leer('src/pages/EditorActa.tsx'), /if \(tel\.activa\) await tel\.enSerie\(enviar, /)
})

test('borrador antiguo con otra fecha guardada: con la fecha fija se sube sin falso «cambió en el servidor»', async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  await call('PUT', `/actas/${a.id}`, { token: tokenUno, body: { datos: { ...DATOS(), fecha: '2020-01-01' } } })
  assert.equal((await aprobar({ 'acta-fecha-del-dia': true })).status, 200)
  const recibido = (await call('GET', `/actas/${a.id}`, { token: tokenUno })).data.acta.datos
  assert.notEqual(recibido.fecha, '2020-01-01')
  const r = await uno({ id: crypto.randomUUID(), cuenta: unoId, actaId: a.id, bases: [await huellaDatos(recibido)], finalizar: false, datos: { ...recibido, ciudad: 'Codazzi' } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.acta.datos.ciudad, 'Codazzi')
  assert.equal((await aprobar({ 'acta-fecha-del-dia': false })).status, 200)
})

test('la lista no enseña la hora de subida de un borrador; si se edita después, vuelve a la de siempre', async () => {
  const cuerpo = envio(unoId)
  const a = (await uno(cuerpo)).data.acta
  const fila = async () => (await call('GET', '/actas', { token: tokenUno })).data.actas.find((x) => x.id === a.id)
  assert.equal((await fila()).fechaFila, cuerpo.creadoEn)
  await call('PUT', `/actas/${a.id}`, { token: tokenUno, body: { datos: a.datos } })
  assert.ok(!('fechaFila' in (await fila())))
  assert.match(leer('src/pages/ActasDigitales.tsx'), /fechaCO\(a\.finalizadoEn \?\? a\.fechaFila \?\? a\.actualizado\)/)
})

test('una respuesta tardía de la subida de una cuenta no escribe en las copias de otra', async () => {
  const datos = new Map()
  const motor = crearMotor({
    respaldo: {
      leer: async (k) => (datos.has(k) ? structuredClone(datos.get(k)) : undefined),
      poner: async (e) => void datos.set(e.clave, structuredClone(e)),
      quitar: async (k) => void datos.delete(k),
      listar: async () => [...datos.values()].map(({ clave, cuenta, fecha, bytes }) => ({ clave, cuenta, fecha, bytes })),
      vaciar: async () => datos.clear(),
    },
    huella: async (t) => `h:${t}`,
  })
  await motor.pedir('/session', 'token-dos', async () => ({ usuario: { id: 2 } }))
  await motor.pedir('/actas/5', 'token-dos', async () => ({ acta: { id: 5, estado: 'borrador', datos: { ciudad: 'de dos' } } }))
  await motor.escrito('/actas/5', 'PUT', { datos: { ciudad: 'de uno' } }, {}, 'token-uno', 1)
  await motor.escrito('/actas/5/finalizar', 'POST', {}, { acta: { id: 5, estado: 'finalizada' } }, 'token-uno', 1)
  assert.deepEqual(datos.get('2|/actas/5').datos.acta, { id: 5, estado: 'borrador', datos: { ciudad: 'de dos' } })
  await motor.escrito('/actas/5', 'PUT', { datos: { ciudad: 'cambio propio' } }, {}, 'token-dos', 2)
  assert.equal(datos.get('2|/actas/5').datos.acta.datos.ciudad, 'cambio propio')
  const tokens = []
  const c = crearCola({ almacen: { listar: async () => [...m.values()], leer: async (k) => m.get(k), poner: async (p) => void m.set(p.id, p), quitar: async (k) => void m.delete(k) }, enviar: async (x) => ({ acta: { id: 1, datos: x.datos, estado: 'borrador' } }), alSubir: async (p, _a, token) => void tokens.push([p.cuenta, token]) })
  const m = new Map()
  await c.crear(1, base)
  await c.subir(1, 'token-uno')
  assert.deepEqual(tokens, [[1, 'token-uno']])
})

test('el funcionario conserva documento, cargo y calidad, también al seguir escribiendo después de subir', async () => {
  assert.equal((await call('PUT', '/perfil', { token: tokenUno, body: { documento: '1000000001', cargo: 'Técnico de prueba', institucion: 'Institución de prueba' } })).status, 200)
  const datos = () => conFuncionario(DATOS(), { firma: undefined })
  const cuerpo = envio(unoId, { datos: datos() })
  const a = (await uno(cuerpo)).data.acta
  const revisar = (x) => {
    const yo = x.datos.firmas.funcionarios[0]
    assert.deepEqual([yo.documento, yo.cargo, yo.calidad], ['1000000001', 'Técnico de prueba', 'Técnico de prueba'])
  }
  revisar(a)
  const r = await uno({ id: cuerpo.id, cuenta: unoId, actaId: a.id, bases: [await huellaDatos(a.datos)], finalizar: false, datos: { ...datos(), ciudad: 'Codazzi' } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.acta.datos.ciudad, 'Codazzi')
  revisar(r.data.acta)
  // si el teléfono sí tenía esos datos y la persona los vacía, quedan vacíos
  const vacio = await uno({ id: cuerpo.id, cuenta: unoId, actaId: a.id, bases: [await huellaDatos(r.data.acta.datos)], finalizar: false, datos: conFuncionario(r.data.acta.datos, { cargo: '' }) })
  assert.equal(vacio.data.acta.datos.firmas.funcionarios[0].cargo, '', JSON.stringify(vacio.data))
})

test('crear dos veces a la vez con el mismo identificador no deja visitas sueltas; si se eliminó, no se vuelve a crear', async () => {
  assert.equal((await aprobar({ 'visitas-mapa': true, evidencias: true })).status, 200)
  const visitas = () => enDisco().visits.length
  const body = { tipo: 'diligencia-ivc', origenId: crypto.randomUUID(), visita: { lat: 10.4, lng: -73.2, precision: 8, municipio: 'Valledupar' } }
  const [n, v] = [actas().length, visitas()]
  const r = await Promise.all([1, 2, 3].map(() => call('POST', '/actas', { token: tokenUno, body })))
  assert.deepEqual(r.map((x) => x.status), [201, 201, 201], JSON.stringify(r.map((x) => x.data?.error)))
  assert.equal(new Set(r.map((x) => x.data.acta.id)).size, 1)
  assert.deepEqual([actas().length, visitas()], [n + 1, v + 1])
  assert.equal((await call('DELETE', `/actas/${r[0].data.acta.id}`, { token: tokenUno })).status, 204)
  const otra = await call('POST', '/actas', { token: tokenUno, body })
  assert.equal(otra.status, 409)
  assert.equal(otra.data.code, 'ACTA_ELIMINADA')
  assert.deepEqual([actas().length, visitas()], [n + 1, v + 1])
  assert.equal((await aprobar({ evidencias: false })).status, 200)
})

test('si reasignan a la persona antes de subir, se rechaza con el motivo y no se crea con otro componente ni subcomponente', async () => {
  assert.equal((await aprobar({ 'visitas-mapa': true, evidencias: true })).status, 200)
  const admin = await entrar('admin', 'Admin-1234')
  const mia = () => enDisco().users.find((x) => x.id === unoId)
  const comp = mia().componente_id
  const nuevoSub = async (c, nombre) => (await call('POST', `/componentes/${c}/subcomponentes`, { token: admin, body: { nombre } })).data.subcomponente.id
  const [s1, s2] = [await nuevoSub(comp, 'Sub de prueba uno'), await nuevoSub(comp, 'Sub de prueba dos')]
  const mover = async (cambio) => assert.equal((await call('PUT', `/componentes/usuario/${unoId}`, { token: admin, body: cambio })).status, 200)
  await mover({ subcomponenteId: s1 })
  assert.deepEqual((await call('GET', '/actas/sello', { token: tokenUno })).data.asignacion, { subcomponenteId: s1 })
  const cuerpo = envio(unoId, { componenteId: comp, subcomponenteId: s1, finalizar: true, finalizadoEn: hace(5) })
  const [n, g] = [actas().length, consecutivos()]
  const rechazo = async () => {
    const r = await uno(cuerpo)
    assert.equal(r.status, 409, JSON.stringify(r.data))
    assert.equal(r.data.code, 'CAMBIO_ASIGNACION')
    assert.match(r.data.error, /cambió tu componente o subcomponente/)
    assert.deepEqual([actas().length, consecutivos()], [n, g])
  }
  await mover({ subcomponenteId: s2 })
  await rechazo()
  const otro = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Otro de Prueba', sigla: 'OP' } })).data.componente.id
  await mover({ componenteId: otro })
  await rechazo()
  await mover({ componenteId: comp })
  await mover({ subcomponenteId: s1 })
  const bien = await uno(cuerpo)
  assert.equal(bien.status, 200, JSON.stringify(bien.data))
  assert.equal(bien.data.acta.subcomponenteId, s1)
  await mover({ subcomponenteId: null })
  assert.equal((await aprobar({ evidencias: false })).status, 200)
  assert.deepEqual(Object.keys(paraEnviar({ ...base, id: 'x', cuenta: 1, componenteId: 3, subcomponenteId: 4, datos: {} })).filter((k) => /componente/i.test(k)), ['componenteId', 'subcomponenteId'])
})

test('identificadores mal formados: 400, nunca un error del servidor', async () => {
  const raro = { toString: 1, valueOf: 1 }
  const punto = { lat: 10, lng: -73, municipio: 'Valledupar' }
  for (const cambio of [{ actaId: raro }, { actaId: [[1]] }, { actaId: null }, { actaId: '1' }, { visitaId: raro }, { componenteId: raro }, { subcomponenteId: raro }, { tipo: raro }, { visita: { ...punto, lat: raro } }, { visita: { ...punto, municipio: raro } }, { visita: 'x' }]) {
    const r = await uno({ ...envio(unoId), ...cambio })
    assert.equal(r.status, 400, `${Object.keys(cambio)}: ${r.status}`)
  }
})

test('retirada la novedad, vuelve a no existir', async () => {
  await aprobar({ 'sin-senal-actas': false })
  assert.equal((await uno(envio(unoId))).data.code, 'NOVELTY_PENDING')
})

// el texto que de verdad se imprime en el PDF
async function textoPdf(id) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const r = await fetch(`${u}/actas/${id}/pdf`, { headers: { authorization: `Bearer ${tokenUno}` } })
  assert.equal(r.status, 200)
  const doc = await getDocument({ data: new Uint8Array(await r.arrayBuffer()), verbosity: 0 }).promise
  let texto = ''
  for (let i = 1; i <= doc.numPages; i++) texto += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + ' '
  return texto.replace(/\s+/g, ' ')
}

// ---------- año del número ----------
const ANTES = Number(ANIO) - 1
const FIN_DE_ANIO = `${ANTES}-12-30T15:00:00.000Z`
const ponerCreado = (id, creado) => {
  const d = enDisco()
  d.actas.find((a) => a.id === id).creado = creado
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
}
const ponerConsecutivo = (anio, n) => {
  const d = enDisco()
  const comp = d.users.find((x) => x.id === unoId).componente_id
  d.consecutivos[`${comp}:${anio}`] = n
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
}
const consecutivoDe = (numero) => Number(numero.split('-').at(-1))
const finalizarEnLinea = async () => {
  const a = (await call('POST', '/actas', { token: tokenUno, body: { tipo: 'diligencia-ivc' } })).data.acta
  ponerCreado(a.id, FIN_DE_ANIO)
  const f = await call('POST', `/actas/${a.id}/finalizar`, { token: tokenUno, body: { datos: DATOS() } })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  return f.data.acta.numero
}

test('el número es del año en que se creó: acta del 30 de diciembre subida después, sin repetir ni reutilizar, también a la vez', async () => {
  assert.equal((await aprobar({ 'sin-senal-actas': true })).status, 200)
  ponerConsecutivo(ANTES, 7)
  const deAnoViejo = () => envio(unoId, { creadoEn: FIN_DE_ANIO, sello: sellar(unoId, Date.parse(FIN_DE_ANIO) - 60000), selloFin: sellar(unoId, Date.parse(FIN_DE_ANIO) - 60000), finalizar: true, finalizadoEn: FIN_DE_ANIO })
  const esteAno = (await uno(envio(unoId, { finalizar: true, finalizadoEn: hace(5) }))).data.acta.numero
  assert.match(esteAno, new RegExp(`^SSD-CP-${ANIO}-`))
  const varias = [1, 2, 3, 4].map(deAnoViejo)
  const r = await Promise.all([...varias, ...varias].map((c) => uno(c)))
  assert.ok(r.every((x) => x.status === 200), JSON.stringify(r.map((x) => x.data?.error)))
  const numeros = [...new Set(r.map((x) => x.data.acta.numero))]
  assert.ok(numeros.every((n) => n.startsWith(`SSD-CP-${ANTES}-`)), numeros.join())
  assert.deepEqual(numeros.map(consecutivoDe).sort((a, b) => a - b), [8, 9, 10, 11])
  // con señal, un borrador del año anterior sigue la misma serie
  const enLinea = await finalizarEnLinea()
  assert.ok(enLinea.startsWith(`SSD-CP-${ANTES}-`) && consecutivoDe(enLinea) === 12, enLinea)
  // y el año actual no se movió
  const otra = (await uno(envio(unoId, { finalizar: true, finalizadoEn: hace(5) }))).data.acta.numero
  assert.equal(consecutivoDe(otra), consecutivoDe(esteAno) + 1)
})

// ---------- permiso para descartar ----------
test('«Descartar» es un permiso individual: nadie por defecto, el general siempre, el de componente solo si lo tiene', async () => {
  const admin = await entrar('admin', 'Admin-1234')
  const permisos = async (t) => (await call('GET', '/session', { token: t })).data.usuario.permisos
  assert.ok((await permisos(admin)).includes('actas.descartar'))
  assert.ok(!(await permisos(tokenUno)).includes('actas.descartar'))
  assert.equal((await aprobar({ 'buscadores-usuarios': true, 'permisos-modulo': true, 'admin-componente': true })).status, 200)
  const comp = enDisco().users.find((x) => x.id === unoId).componente_id
  const creado = await call('POST', '/usuarios', { token: admin, body: { usuario: 'jefe.prueba', nombre: 'PRUEBA JEFE', clave: 'Prueba-1234', rol: 'admin-componente', adminComponentes: [comp] } })
  assert.equal(creado.status, 201, JSON.stringify(creado.data))
  const jefe = await entrar('jefe.prueba', 'Prueba-1234')
  assert.ok(!(await permisos(jefe)).includes('actas.descartar'), 'el de componente no lo recibe por defecto')
  const dar = (t) => call('PUT', `/permisos/${unoId}`, { token: t, body: { permisos: ['actas.descartar'] } })
  const sin = await dar(jefe)
  assert.equal(sin.status, 403, JSON.stringify(sin.data))
  assert.equal(sin.data.code, 'PERMISO_NO_DELEGABLE')
  assert.equal((await dar(admin)).status, 200)
  assert.ok((await permisos(tokenUno)).includes('actas.descartar'))
  assert.match(leer('src/components/PendientesActas.tsx'), /\{puedeDescartar && \(rechazada \|\| !p\.finalizar\) && \(/)
})

test('sin la novedad el permiso no existe en ningún rol ni se puede dar', async () => {
  assert.equal((await aprobar({ 'sin-senal-actas': false })).status, 200)
  const admin = await entrar('admin', 'Admin-1234')
  for (const t of [admin, tokenUno]) assert.ok(!(await call('GET', '/session', { token: t })).data.usuario.permisos.includes('actas.descartar'))
  assert.ok(!(await call('GET', '/permisos', { token: admin })).data.permisos.some((p) => p.id === 'actas.descartar'))
  assert.equal((await call('PUT', `/permisos/${dosId}`, { token: admin, body: { permisos: ['actas.descartar'] } })).status, 400)
  // y un borrador del año anterior toma el número del año en que se finaliza, como siempre
  assert.ok((await finalizarEnLinea()).startsWith(`SSD-CP-${ANIO}-`))
  assert.equal((await aprobar({ 'sin-senal-actas': true })).status, 200)
})

// ---------- la cola del teléfono ----------
function banco({ enviar } = {}) {
  const datos = new Map()
  const enviados = []
  let n = 0
  let responder = enviar ?? (async (c) => ({ acta: { id: 100 + enviados.length, datos: c.datos, estado: c.finalizar ? 'finalizada' : 'borrador' } }))
  const almacen = {
    listar: async () => [...datos.values()].map((x) => structuredClone(x)),
    leer: async (k) => (datos.has(k) ? structuredClone(datos.get(k)) : undefined),
    poner: async (p) => void datos.set(p.id, structuredClone(p)),
    quitar: async (k) => void datos.delete(k),
  }
  const crear = () => crearCola({ almacen, nuevoId: () => `id-de-prueba-numero-${++n}`, enviar: async (c, token) => (enviados.push({ ...structuredClone(c), token }), responder(c, token)) })
  return { cola: crear(), crear, datos, enviados, responder: (f) => (responder = f) }
}
const falla = (status, code, message = 'No.') => async () => {
  throw Object.assign(new Error(message), { status, code })
}
const base = { tipo: 'diligencia-ivc', formulario: 'Diligencia' }

test('cola: lo pendiente es de una cuenta; otra no lo ve, no lo cambia, no lo quita ni lo sube', async () => {
  const b = banco()
  const p = await b.cola.crear(1, { ...base, datos: { ciudad: 'A' } })
  assert.deepEqual(await b.cola.listar(2), [])
  assert.equal(await b.cola.leer(2, p.id), null)
  assert.equal(await b.cola.guardar(2, p.id, { ciudad: 'robo' }), null)
  assert.equal(await b.cola.descartar(2, p.id), false)
  await b.cola.subir(2, 'token-dos')
  await b.cola.subir(2, 'token-dos', { solo: p.id })
  assert.equal(b.enviados.length, 0)
  assert.equal((await b.cola.listar(1))[0].datos.ciudad, 'A')
  await b.cola.subir(1, 'token-uno')
  assert.equal(b.enviados[0].cuenta, 1)
  assert.equal(b.datos.size, 0)
})

test('cola: sobrevive a cerrar la app; si la sesión cambia a mitad, se detiene', async () => {
  const b = banco()
  await b.cola.crear(1, base)
  await b.cola.crear(1, base)
  assert.equal((await b.crear().listar(1)).length, 2, 'otra apertura de la app los encuentra')
  let dentro = true
  b.responder(async (c) => {
    dentro = false
    return { acta: { id: 7, datos: c.datos, estado: 'borrador' } }
  })
  assert.equal(await b.cola.subir(1, 't', { sigue: () => dentro }), 'sesion')
  assert.equal(b.enviados.length, 1)
  assert.equal(b.datos.size, 1)
})

test('cola: sin señal se espera con el mismo identificador; un rechazo muestra el motivo, no borra nada y solo sale con «Reintentar»', async () => {
  const b = banco()
  const p = await b.cola.crear(1, { ...base, datos: { ciudad: 'A' } })
  await b.cola.finalizar(1, p.id, { ciudad: 'A' })
  const fecha = (await b.cola.leer(1, p.id)).finalizadoEn
  b.responder(falla(0))
  assert.equal(await b.cola.subir(1, 't'), 'conexion')
  assert.equal((await b.cola.leer(1, p.id)).estado, 'pendiente')
  b.responder(falla(400, 'INCOMPLETA', 'Falta: Ciudad.'))
  await b.cola.subir(1, 't')
  let q = await b.cola.leer(1, p.id)
  assert.deepEqual([q.estado, q.motivo, q.code, q.datos.ciudad], ['rechazada', 'Falta: Ciudad.', 'INCOMPLETA', 'A'])
  const veces = b.enviados.length
  await b.cola.subir(1, 't')
  assert.equal(b.enviados.length, veces, 'no se reintenta a ciegas')
  b.responder(async (c) => ({ acta: { id: 9, datos: c.datos, estado: 'finalizada' } }))
  await b.cola.finalizar(1, p.id, { ciudad: 'B' })
  q = await b.cola.leer(1, p.id)
  assert.equal(q.finalizadoEn, fecha, 'se conserva la fecha de la primera vez')
  await b.cola.subir(1, 't', { solo: p.id })
  assert.deepEqual([...new Set(b.enviados.map((x) => x.id))], [p.id])
  assert.equal(b.datos.size, 0)
})

test('cola: lo abierto no sube solo (salvo finalizado) y lo escrito mientras subía no se pierde', async () => {
  const b = banco()
  const p = await b.cola.crear(1, { ...base, datos: { ciudad: 'A' } })
  b.cola.ocupar(p.id)
  await b.cola.subir(1, 't')
  assert.equal(b.enviados.length, 0)
  b.cola.liberar(p.id)
  b.responder(async (c) => {
    await b.cola.guardar(1, p.id, { ciudad: 'escrito mientras subía' })
    return { acta: { id: 33, datos: c.datos, estado: 'borrador' } }
  })
  await b.cola.subir(1, 't')
  const q = await b.cola.leer(1, p.id)
  assert.equal(q.datos.ciudad, 'escrito mientras subía')
  assert.equal(q.actaId, 33)
  assert.deepEqual(q.bases, [await huellaDatos({ ciudad: 'A' })])
  assert.equal(paraEnviar(q).tipo, undefined)
})

test('cola: borrador del servidor, acta aparte y lo que viaja', async () => {
  const b = banco()
  await b.cola.editarServidor(1, { actaId: 5, ...base, datos: { a: 1 }, bases: ['h1'] })
  await b.cola.editarServidor(1, { actaId: 5, ...base, datos: { a: 2 }, bases: ['h1', 'h2'] })
  const [p] = await b.cola.listar(1)
  assert.equal(b.datos.size, 1)
  assert.deepEqual([p.datos.a, p.bases], [2, ['h1', 'h2']])
  const otro = await b.cola.comoNueva(1, p.id)
  assert.ok(otro.id !== p.id && !('actaId' in otro) && b.datos.size === 1)
  assert.deepEqual(Object.keys(paraEnviar(otro)).sort(), ['copiaDe', 'creadoEn', 'cuenta', 'datos', 'finalizar', 'id', 'tipo'])
  assert.equal(otro.copiaDe, 5)
  assert.equal(b.cola.estaSubiendo(otro.id), false)
})

test('reglas puras: huella sin importar el orden, fechas creíbles, fallos y faltantes', async () => {
  assert.equal(estable({ b: 1, a: [{ d: 2, c: undefined }] }), estable({ a: [{ d: 2 }], b: 1 }))
  assert.equal(await huellaDatos({ a: 1, b: 2 }), await huellaDatos({ b: 2, a: 1 }))
  for (const e of [{ status: 0 }, { status: 503 }, { status: 429 }, { status: 403, code: 'NOVELTY_PENDING' }]) assert.equal(claseDeFallo(e), 'conexion')
  assert.equal(claseDeFallo({ status: 401 }), 'sesion')
  for (const status of [400, 403, 404, 409, 413, 500]) assert.equal(claseDeFallo({ status }), 'rechazo')
  const def = formulario('diligencia-ivc')
  const sinFirma = DATOS()
  delete sinFirma.firmas.funcionarios[0].firma
  const comun = { def, faltantes, firmasDe, nombre: 'PRUEBA UNO', hallazgosObligatorios: false }
  assert.deepEqual(faltantesLocales({ ...comun, datos: sinFirma, tieneFirma: true }), [])
  assert.deepEqual(faltantesLocales({ ...comun, datos: sinFirma, tieneFirma: null }), [])
  assert.match(faltantesLocales({ ...comun, datos: sinFirma, tieneFirma: false }).join(), /Tu firma/)
  assert.ok(ID_ENVIO.test(crypto.randomUUID()))
  assert.ok(RUTA_LOCAL.test(`/actas/local-${crypto.randomUUID()}`) && !RUTA_LOCAL.test('/actas/12'))
})

// ---------- registro, guía y pantallas ----------
test('registro y guía: antes de «primera-apertura», requiere la parte 1, solo en Android y con data-guia que existen', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === 'sin-senal-actas')
  assert.ok(n && !n.interna && n.soloAndroid && !n.retro)
  assert.deepEqual(n.requiere, ['sin-senal-lectura'])
  assert.equal(ids.indexOf(n.id) + 1, ids.indexOf('acta-fecha-del-dia'))
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, n.id), false)
  assert.equal(n.pasos.length, 2)
  const pantallas = leer('src/pages/ActasDigitales.tsx') + leer('src/components/PendientesActas.tsx')
  for (const p of n.pasos) assert.ok(pantallas.includes(`data-guia="${p.objetivo}"`), p.objetivo)
  for (const guia of [GUIA, GUIA_ORDENADA]) {
    const m = guia.find((x) => x.modulo === 'actas')
    // dos variantes del mismo paso: la de quien puede descartar y la de quien no; nunca juntas
    const mios = m.pasos.filter((p) => p.novedad === n.id)
    assert.equal(mios.length, 2)
    for (const tiene of [true, false]) {
      const vistos = pasosDeModulo(m, { aprobada: () => true, permitido: (x) => tiene || x !== 'actas.descartar', ruta: () => true }).filter((p) => p.novedad === n.id)
      assert.equal(vistos.length, 1)
      assert.equal(vistos[0].texto.includes('«Descartar»'), tiene)
    }
    const ctx = { aprobada: (id) => id !== n.id, permitido: () => true, ruta: () => true }
    assert.ok(!pasosDeModulo(m, ctx).some((p) => p.novedad === n.id), 'sin aprobar no sale')
    // «para cambiarlas necesita conexión» solo se dice mientras la parte 2 no está aprobada
    const viejo = (c) => pasosDeModulo(m, c).filter((p) => p.novedad === 'sin-senal-lectura').length
    assert.equal(viejo(ctx), 1)
    assert.equal(viejo({ ...ctx, aprobada: () => true }), 0)
  }
})

test('pantallas: todo va detrás de la novedad, sin ventanas del navegador y con botones de 44 px', () => {
  assert.match(leer('src/lib/colaActas.ts'), /return useNovedad\(ID_ACTAS\) && lectura/)
  assert.match(leer('src/lib/colaActas.ts'), /const BASE = 'sin-senal-cola'/)
  assert.ok(!/sin-senal-cola|colaActas/.test(leer('src/lib/sinSenal.ts')), 'borrar las copias no toca lo pendiente')
  assert.match(leer('src/lib/actaEnTelefono.ts'), /const activa = disponible && !practica && cuenta !== null/)
  assert.match(leer('src/pages/ActasDigitales.tsx'), /\{sinSenalActas && usuario && <PendientesActas/)
  assert.match(leer('src/pages/ActasDigitales.tsx'), /if \(sinSenalActas\) return await crearConOSinSenal/)
  assert.match(leer('src/App.tsx'), /const local = sinSenalActas \? RUTA_LOCAL/)
  assert.match(leer('src/pages/EditorActa.tsx'), /const enTelefono = tel\.activa && /)
  assert.match(leer('server/src/routes/actas.js'), /router\.post\('\/sin-senal', requireNovedad\(ID_ACTAS\)/)
  for (const f of ['src/components/PendientesActas.tsx', 'src/lib/actaEnTelefono.ts', 'src/lib/colaActas.ts']) assert.ok(!/\b(window\.)?(alert|confirm|prompt)\(/.test(leer(f)), f)
  assert.match(leer('src/components/PendientesActas.tsx'), /min-h-\[44px\]/)
  // mientras haya algo sin subir, se avisa que solo está en este celular (lista y acta abierta)
  assert.match(leer('shared/sinSenalActas.js'), /'Esta acta solo está en este celular\. No desinstales la aplicación hasta que se suba\.'/)
  assert.match(leer('src/components/PendientesActas.tsx'), /\{Boolean\(items\?\.length\) && <p[^>]*>\{items!\.length === 1 \? SOLO_EN_ESTE_CELULAR/)
  assert.match(leer('src/pages/EditorActa.tsx'), /\{tel\.pendiente && <p[^>]*>\{SOLO_EN_ESTE_CELULAR\}<\/p>\}/)
  assert.match(leer('src/pages/Legal.tsx'), /conPendientes=\{novedadAprobada\(content, 'sin-senal-actas'\)\}/)
  assert.match(leer('src/lib/colaActas.ts'), /if \(leerToken\(\) !== token \|\| cuentaActual !== p\.cuenta\) return/)
  assert.match(leer('src/lib/guia.tsx'), /p\.sinNovedad && c && novedadAprobada\(c, p\.sinNovedad\)/)
  // un cambio normal que responde tras cambiar de sesión no escribe en las copias (solo con la parte 2 aprobada)
  assert.match(leer('src/lib/api.ts'), /const deCuenta = actasSinSenalAprobada\(\) \? motor\.cuenta\(\) : undefined[\s\S]*if \(deCuenta !== undefined && leerToken\(\) !== token\) return r/)
  // salir con un guardado en camino o trabajando en el celular
  assert.match(leer('src/pages/EditorActa.tsx'), /if \(editable && lo !== enCelular\.current\) void alTelefono\(lo\)/)
  assert.ok(!/guardado !== 'pendiente' && guardado !== 'sinconexion'/.test(leer('src/pages/EditorActa.tsx')))
  assert.match(leer('src/pages/EditorActa.tsx'), /useEffect\(\(\) => \(\) => alSalir\.current\(\), \[\]\)/)
  assert.ok(!/fecha de hoy de la visita/.test(leer('src/pages/EditorActa.tsx')))
  // la consulta tras deshacer usa la misma conexión: pedir otra sin soltar la que se tiene traba el grupo
  const crear = leer('server/src/datos.js').split('export async function crearActaDeOrigen')[1].split('versión en archivo')[0]
  assert.ok(!/await (actaDeOrigen|actaPorId|db\.query)\(/.test(crear))
})
