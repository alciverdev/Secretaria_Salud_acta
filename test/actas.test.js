import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { FORMULARIOS, calificar, camposIdentificacion, firmasDe, formulario, visible } from '../shared/formularios/index.js'

// Actas digitales: componentes, consecutivo SSD-SIGLA-AÑO-#, calificación, finalizar, PDF y envío. Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-ad-'))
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
  DATABASE_URL: '', // vacía: dotenv no la vuelve a cargar del .env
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
const ANIO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
// una firma de verdad pequeña (PNG 2x2)
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const reiniciar = async () => (await import('../server/src/security.js')).reiniciarLimites()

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

// ---------- calificación (pura) ----------
test('calificación: A completo, AR la mitad, I cero, NA como A; crítico inaceptable → DESFAVORABLE', () => {
  const def = formulario('inspeccion-preparacion')
  const todas = (cal) => Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal }])))
  let r = calificar(def, todas('A'))
  assert.equal(r.porcentaje, 100)
  assert.equal(r.concepto, 'FAVORABLE')
  r = calificar(def, { ...todas('A'), '1.4': { cal: 'AR' }, '2.2': { cal: 'I' } })
  assert.equal(r.porcentaje, 91) // 100 − 2 (AR de 4) − 7 (I de 7)
  assert.equal(r.concepto, 'FAVORABLE')
  r = calificar(def, { ...todas('A'), '2.2': { cal: 'I' }, '3.1': { cal: 'I' }, '3.3': { cal: 'I' } })
  assert.equal(r.porcentaje, 79)
  assert.equal(r.concepto, 'FAVORABLE CON REQUERIMIENTOS')
  r = calificar(def, { ...todas('NA') })
  assert.equal(r.porcentaje, 100, 'NA se califica como Aceptable')
  r = calificar(def, { ...todas('A'), '5.6': { cal: 'I', critico: true } })
  assert.equal(r.porcentaje, 98)
  assert.equal(r.concepto, 'DESFAVORABLE', 'un crítico inaceptable manda, sin importar el porcentaje')
  r = calificar(def, { '1.1': { cal: 'A' } })
  assert.equal(r.sinCalificar, 19)
})

let admin
let maria
let antonio
let mariaId
let antonioId
let sa

test('sin aprobar en el Centro, no existe', async () => {
  await call('PUT', '/control/novedades', { body: { novedades: { 'usuarios-acceso': true } }, headers: DEV })
  admin = await entrar('admin', 'Admin-1234')
  assert.equal((await call('GET', '/actas', { token: admin })).status, 403)
  assert.equal((await call('GET', '/componentes', { token: admin })).status, 403)
  await call('PUT', '/control/novedades', { body: { novedades: { 'componentes': true, 'firma-usuario': true, 'actas-digitales': true } }, headers: DEV })
  assert.equal((await call('GET', '/actas', { token: admin })).status, 200)
})

test('componentes: el administrador los crea con su sigla y asigna a cada persona', async () => {
  assert.equal((await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 's a' } })).status, 400, 'sigla con espacio no')
  const c = await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'sa' } })
  assert.equal(c.status, 201)
  assert.equal(c.data.componente.sigla, 'SA', 'la sigla queda en mayúsculas')
  sa = c.data.componente.id
  assert.equal((await call('POST', '/componentes', { token: admin, body: { nombre: 'Otro', sigla: 'SA' } })).status, 409, 'sigla repetida no')
  mariaId = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'maria', nombre: 'María Pérez', clave: 'maria-1234' } })).data.usuario.id
  antonioId = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'antonio', nombre: 'Antonio Ruiz', clave: 'antonio-1234' } })).data.usuario.id
  maria = await entrar('maria', 'maria-1234')
  antonio = await entrar('antonio', 'antonio-1234')
  assert.equal((await call('GET', '/componentes', { token: maria })).status, 403, 'una persona normal no administra componentes')
  // sin componente asignado no puede crear actas
  const sin = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal(sin.status, 409)
  assert.equal(sin.data.code, 'SIN_COMPONENTE')
  for (const id of [mariaId, antonioId]) assert.equal((await call('PUT', `/componentes/usuario/${id}`, { token: admin, body: { componenteId: sa } })).status, 200)
})

test('mi firma: dibujada o cargada, y los datos con que firmo', async () => {
  assert.equal((await call('PUT', '/perfil/firma', { token: maria, body: { imagen: 'data:image/gif;base64,R0lGODlh' } })).status, 400)
  assert.equal((await call('PUT', '/perfil/firma', { token: maria, body: { imagen: FIRMA } })).status, 200)
  assert.equal((await call('PUT', '/perfil', { token: maria, body: { documento: '49.789.123', cargo: 'Técnico área de la salud', institucion: 'Secretaría de Salud Departamental del Cesar' } })).status, 200)
  const p = await call('GET', '/perfil', { token: maria })
  assert.equal(p.data.tieneFirma, true)
  assert.equal(p.data.perfil.cargo, 'Técnico área de la salud')
  const f = await call('GET', '/perfil/firma', { token: maria })
  assert.equal(f.buf.toString('base64'), FIRMA.split(',')[1])
})

const DATOS_IVC = {
  ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, funcionarios: 'María Pérez', entidad: 'Secretaría de Salud Departamental del Cesar', establecimiento: 'Restaurante El Buen Sabor', direccion: 'Calle 16 # 12-34',
  correo: 'contacto@elbuensabor.co', fin: 'verificar condiciones sanitarias', atendido: 'Carlos López', atendidoCc: '1065000111', atendidoCalidad: 'administrador', objetivo: 'Inspección sanitaria', antecedentes: 'NO', desarrollo: 'Se recorrieron las áreas.',
}
const conFirmaEstablecimiento = (datos, actual) => ({ ...datos, firmas: { funcionarios: actual.firmas.funcionarios, establecimiento: [{ nombre: 'Carlos López', documento: '1065000111', cargo: 'Administrador', firma: FIRMA }] } })

let ivcMaria
test('María llena la Diligencia IVC: no se finaliza incompleta; al finalizar le sale SSD-SA-AÑO-01', async () => {
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal(c.status, 201)
  ivcMaria = c.data.acta
  assert.equal(ivcMaria.estado, 'borrador')
  assert.equal(ivcMaria.numero, null, 'el borrador no tiene número')
  assert.equal(ivcMaria.datos.firmas.funcionarios[0].cargo, 'Técnico área de la salud', 'trae los datos del funcionario')
  const inc = await call('POST', `/actas/${ivcMaria.id}/finalizar`, { token: maria })
  assert.equal(inc.status, 400)
  assert.equal(inc.data.code, 'INCOMPLETA')
  assert.match(inc.data.error, /Objetivo de la visita/)
  const datos = conFirmaEstablecimiento(DATOS_IVC, ivcMaria.datos)
  assert.equal((await call('PUT', `/actas/${ivcMaria.id}`, { token: maria, body: { datos } })).status, 200)
  const f = await call('POST', `/actas/${ivcMaria.id}/finalizar`, { token: maria })
  assert.equal(f.status, 200)
  assert.equal(f.data.acta.numero, `SSD-SA-${ANIO}-01`)
  assert.equal(f.data.acta.datos.firmas.funcionarios[0].firma, FIRMA, 'se pone sola la firma guardada del funcionario')
  ivcMaria = f.data.acta
  assert.equal((await call('PUT', `/actas/${ivcMaria.id}`, { token: maria, body: { datos } })).status, 409, 'finalizada ya no se cambia')
  assert.equal((await call('POST', `/actas/${ivcMaria.id}/finalizar`, { token: maria })).status, 409, 'no se finaliza dos veces')
})

test('Antonio, del mismo componente, sigue el consecutivo: SSD-SA-AÑO-02 (acta de inspección)', async () => {
  const c = await call('POST', '/actas', { token: antonio, body: { tipo: 'inspeccion-preparacion' } })
  const a = c.data.acta
  assert.equal((await call('POST', `/actas/${a.id}/finalizar`, { token: antonio })).data.code, 'SIN_FIRMA', 'sin firma guardada ni dibujada no')
  const def = formulario('inspeccion-preparacion')
  const respuestas = Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }])))
  respuestas['4.4'] = { cal: 'NA' }
  const base = {
    ...a.datos, ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Restaurante', nit: '900123456', inscripcion: 'INS-1', nombreComercial: 'Panadería La Espiga', direccion: 'Cra 9 # 5-10', municipio: 'Valledupar',
    representante: 'Ana Gómez', representanteDocTipo: 'C.C.', representanteDoc: '49111222', direccionNotificacion: 'Cra 9 # 5-10', municipioNotificacion: 'Valledupar', horario: 'L-S 6am-8pm', trabajadores: '5',
    motivo: 'PROGRAMACIÓN', medida: 'NO', respuestas, correo: 'espiga@correo.co',
  }
  const firmado = (d) => ({ ...d, firmas: { funcionarios: [{ ...a.datos.firmas.funcionarios[0], firma: FIRMA }], establecimiento: [{ nombre: 'Ana Gómez', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }] } })
  // el «No aplica» exige justificación
  let r = await call('POST', `/actas/${a.id}/finalizar`, { token: antonio, body: { datos: firmado(base) } })
  assert.equal(r.status, 400)
  assert.match(r.data.error, /Justificar el «No aplica» en 4\.4/)
  respuestas['4.4'].hallazgos = 'No almacena alimentos.'
  r = await call('POST', `/actas/${a.id}/finalizar`, { token: antonio, body: { datos: firmado({ ...base, respuestas }) } })
  assert.equal(r.status, 200)
  assert.equal(r.data.acta.numero, `SSD-SA-${ANIO}-02`)
})

test('finalizaciones al mismo tiempo nunca repiten número', async () => {
  const ids = []
  for (let i = 0; i < 6; i++) {
    const quien = i % 2 ? antonio : maria
    const c = await call('POST', '/actas', { token: quien, body: { tipo: 'diligencia-ivc' } })
    await call('PUT', `/actas/${c.data.acta.id}`, { token: quien, body: { datos: conFirmaEstablecimiento(DATOS_IVC, c.data.acta.datos) } })
    ids.push([c.data.acta.id, quien])
  }
  // Antonio no tiene firma guardada: se la ponemos en su perfil para este lote
  await call('PUT', '/perfil/firma', { token: antonio, body: { imagen: FIRMA } })
  const res = await Promise.all(ids.map(([id, t]) => call('POST', `/actas/${id}/finalizar`, { token: t })))
  const numeros = res.map((x) => x.data.acta.numero).sort()
  assert.deepEqual(numeros, [3, 4, 5, 6, 7, 8].map((n) => `SSD-SA-${ANIO}-${String(n).padStart(2, '0')}`))
})

test('otro componente lleva su propio consecutivo; cambiar la sigla no reinicia el número', async () => {
  await reiniciar()
  const sp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Pública', sigla: 'SP' } })).data.componente.id
  const luisId = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'luis', nombre: 'Luis Díaz', clave: 'luis-1234' } })).data.usuario.id
  await call('PUT', `/componentes/usuario/${luisId}`, { token: admin, body: { componenteId: sp } })
  const luis = await entrar('luis', 'luis-1234')
  await call('PUT', '/perfil/firma', { token: luis, body: { imagen: FIRMA } })
  const c = await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc' } })
  await call('PUT', `/actas/${c.data.acta.id}`, { token: luis, body: { datos: conFirmaEstablecimiento(DATOS_IVC, c.data.acta.datos) } })
  assert.equal((await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: luis })).data.acta.numero, `SSD-SP-${ANIO}-01`)
  // el administrador cambia la sigla de Salud Ambiental: lo emitido queda igual y el consecutivo sigue
  await call('PUT', `/componentes/${sa}`, { token: admin, body: { sigla: 'SAM' } })
  const m = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  await call('PUT', `/actas/${m.data.acta.id}`, { token: maria, body: { datos: conFirmaEstablecimiento(DATOS_IVC, m.data.acta.datos) } })
  assert.equal((await call('POST', `/actas/${m.data.acta.id}/finalizar`, { token: maria })).data.acta.numero, `SSD-SAM-${ANIO}-09`)
  assert.equal((await call('GET', `/actas/${ivcMaria.id}`, { token: maria })).data.acta.numero, `SSD-SA-${ANIO}-01`, 'lo ya emitido no cambia')
})

test('cada quien ve sus actas; el administrador, todas; los borradores se pueden borrar, las finalizadas no', async () => {
  assert.equal((await call('GET', `/actas/${ivcMaria.id}`, { token: antonio })).status, 404, 'Antonio no ve las de María')
  const mias = (await call('GET', '/actas', { token: maria })).data.actas
  assert.ok(mias.every((a) => a.autor === 'María Pérez'))
  const todas = (await call('GET', '/actas', { token: admin })).data.actas
  assert.ok(todas.length > mias.length)
  assert.equal((await call('DELETE', `/actas/${ivcMaria.id}`, { token: maria })).status, 409)
  const b = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal((await call('DELETE', `/actas/${b.data.acta.id}`, { token: maria })).status, 204)
})

test('PDF del acta y envío al correo del establecimiento con el PDF adjunto', async () => {
  const pdf = await call('GET', `/actas/${ivcMaria.id}/pdf`, { token: maria })
  assert.equal(pdf.status, 200)
  assert.match(pdf.tipo, /application\/pdf/)
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
  assert.ok(pdf.buf.length > 20000, 'lleva los logos y la firma')
  const e = await call('POST', `/actas/${ivcMaria.id}/enviar`, { token: maria, body: {} })
  assert.equal(e.status, 200)
  const m = JSON.parse(fs.readFileSync(CORREOS, 'utf8')).at(-1)
  assert.equal(m.para, 'contacto@elbuensabor.co', 'por defecto, al correo del establecimiento que quedó en el acta')
  assert.match(m.asunto, new RegExp(`SSD-SA-${ANIO}-01`))
  assert.equal(m.adjuntos[0].nombre, `SSD-SA-${ANIO}-01.pdf`)
  assert.equal(m.adjuntos[0].inicio, '%PDF-')
  assert.equal((await call('POST', `/actas/${ivcMaria.id}/enviar`, { token: maria, body: { para: 'no-es-correo' } })).status, 400)
  const borrador = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal((await call('POST', `/actas/${borrador.data.acta.id}/enviar`, { token: maria, body: {} })).status, 409, 'un borrador no se envía')
  const det = await call('GET', `/actas/${ivcMaria.id}`, { token: maria })
  assert.equal(det.data.acta.envios.length, 1, 'queda registrado el envío')
})

test('una imagen de firma dañada no se acepta ni traba el PDF', async () => {
  const { imagenSana } = await import('../server/src/imagenes.js')
  assert.equal(imagenSana(Buffer.from(FIRMA.split(',')[1], 'base64')), true)
  const danada = Buffer.from(FIRMA.split(',')[1], 'base64')
  danada.fill(7, 60, 200)
  assert.equal(imagenSana(danada), false)
  assert.equal((await call('PUT', '/perfil/firma', { token: maria, body: { imagen: 'data:image/png;base64,' + danada.toString('base64') } })).status, 400)
  // un acta con una firma dañada igual genera su PDF (sin esa imagen)
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  const datos = { ...DATOS_IVC, firmas: { funcionarios: c.data.acta.datos.firmas.funcionarios, establecimiento: [{ nombre: 'X', firma: 'data:image/png;base64,' + danada.toString('base64') }] } }
  const g = await call('PUT', `/actas/${c.data.acta.id}`, { token: maria, body: { datos } })
  assert.equal(g.status, 400, 'el borrador no guarda una firma dañada')
  assert.equal(g.data.code, 'FIRMA_DANADA')
  assert.equal((await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos } })).data.code, 'FIRMA_DANADA', 'ni al finalizar')
  const pdf = await call('GET', `/actas/${c.data.acta.id}/pdf`, { token: maria })
  assert.equal(pdf.status, 200)
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
})

test('seguridad: una «bomba» PNG (pequeña pero enorme al abrirla) no se acepta', async () => {
  const { imagenSana } = await import('../server/src/imagenes.js')
  const zlib = await import('node:zlib')
  const chunk = (tipo, datos) => {
    const b = Buffer.alloc(12 + datos.length)
    b.writeUInt32BE(datos.length, 0)
    b.write(tipo, 4, 'latin1')
    datos.copy(b, 8)
    return b
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(100, 0) // dice 100 × 100…
  ihdr.writeUInt32BE(100, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const bomba = zlib.deflateSync(Buffer.alloc(50 * 1048576)) // …pero trae 50 MB comprimidos
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', bomba), chunk('IEND', Buffer.alloc(0))])
  assert.equal(imagenSana(png), false)
  ihdr.writeUInt32BE(9000, 0)
  assert.equal(imagenSana(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc(10))), chunk('IEND', Buffer.alloc(0))])), false, 'ni una de más de 4000 px')
})

// ---------- los 22 formatos ----------
test('catálogo: los 22 formatos de documents/, cada uno con su grupo', () => {
  assert.equal(FORMULARIOS.length, 22)
  assert.equal(new Set(FORMULARIOS.map((f) => f.id)).size, 22, 'sin repetidos')
  const porGrupo = Object.groupBy(FORMULARIOS, (f) => f.grupo)
  assert.equal(porGrupo.inspeccion.length, 12)
  assert.equal(porGrupo.diligencias.length, 4)
  assert.equal(porGrupo.capacitacion.length, 1)
  assert.equal(porGrupo.fichas.length, 5)
  // todas las actas de inspección suman 100 puntos y sus bloques los porcentajes del formato
  for (const f of porGrupo.inspeccion) {
    const items = f.bloques.flatMap((b) => b.items)
    assert.equal(Math.round(items.reduce((n, it) => n + it.puntos.A, 0)), 100, f.id)
    for (const b of f.bloques) assert.equal(Math.round(b.items.reduce((n, it) => n + it.puntos.A, 0) * 10) / 10, b.peso, `${f.id} bloque ${b.codigo}`)
    assert.ok(items.every((it) => it.ayuda), `${f.id}: cada aspecto trae su «¿Qué revisar?» del instructivo`)
  }
})

test('vehículos de carne: favorable desde 80 % y sin «con requerimientos», como su formato', () => {
  const def = formulario('inspeccion-vehiculos-carne')
  assert.deepEqual(def.conceptos, ['FAVORABLE', 'DESFAVORABLE'])
  const todas = Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }])))
  const conI = (codigos) => ({ ...todas, ...Object.fromEntries(codigos.map((c) => [c, { cal: 'I' }])) })
  assert.equal(calificar(def, conI(['1.1', '2.1'])).concepto, 'DESFAVORABLE', '78 % → desfavorable')
  assert.equal(calificar(def, conI(['1.1'])).concepto, 'FAVORABLE', '89 % → favorable')
  assert.equal(formulario('inspeccion-bebidas').conceptos[1], 'PENDIENTE', 'bebidas usa «pendiente»')
})

const PAGINAS = { 'diligencia-ivc': 3, 'medida-aplicacion': 4, 'medida-levantamiento': 1, congelamiento: 3, capacitacion: 3, 'ficha-establecimientos': 1, 'ficha-vehiculos-alimentos': 1, 'ficha-vehiculos-carne': 1, 'ficha-leche': 2, 'ficha-expendio-carne': 1 }
const paginasDe = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
const valorDe = (c) =>
  c.tipo === 'fecha' ? `${ANIO}-11-05`
  : c.tipo === 'hora' ? '16:00'
  : c.tipo === 'correo' ? 'contacto@ejemplo.co'
  : c.tipo === 'numero' ? '12'
  : c.tipo === 'sino' ? 'SI'
  : c.tipo === 'opcion' ? c.opciones[0]
  : c.tipo === 'casillas' ? [c.opciones[0]]
  : c.tipo === 'tabla' ? [Object.fromEntries(c.columnas.map((col) => [col.id, col.opciones?.[0] ?? 'Dato de prueba']))]
  : `${c.etiqueta} de prueba`
/** Lo mínimo para finalizar: lo obligatorio de cada formato y la firma de quien la requiere. */
function llenar(def, actual) {
  const d = structuredClone(actual)
  if (def.familia === 'inspeccion') {
    Object.assign(d, { ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, motivo: 'PROGRAMACIÓN', medida: 'NO' })
    if (def.tipo && !def.tipo.libre) d.tipo = def.tipo.filas[0][0]
    for (const c of camposIdentificacion(def)) if (c.obligatorio && visible(c, d) && !d[c.id]) d[c.id] = valorDe(c)
    d.respuestas = Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }])))
  } else {
    for (const s of def.secciones) for (const c of s.campos) if (c.obligatorio && visible(c, d) && (d[c.id] == null || d[c.id] === '')) d[c.id] = valorDe(c)
    for (const g of def.alMenosUno ?? []) d[g.campos[0]] = 'Nombre de prueba'
  }
  for (const g of firmasDe(def)) if (g.requerida) d.firmas[g.grupo] = [{ nombre: 'Persona de prueba', documento: '123', cargo: 'Cargo', firma: FIRMA }]
  return d
}

test('sin aprobar «Todos los formatos de actas», la app sigue con lo aprobado: los 2 formatos de «Actas digitales»', async () => {
  await reiniciar()
  const f = await call('GET', '/actas/formularios', { token: maria })
  assert.deepEqual(f.data.formularios.map((x) => x.id), ['diligencia-ivc', 'inspeccion-preparacion'])
  assert.equal(f.data.grupos, undefined)
  assert.equal((await call('POST', '/actas', { token: maria, body: { tipo: 'congelamiento' } })).status, 400, 'los formatos nuevos no existen todavía')
  // en la versión aprobada, el «No aplica» se puede marcar en cualquier aspecto (como se aprobó)
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'inspeccion-preparacion' } })
  const def = formulario('inspeccion-preparacion')
  const datos = llenar(def, c.data.acta.datos)
  datos.respuestas['1.1'] = { cal: 'NA', hallazgos: 'No aplica.' }
  const r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos } })
  assert.equal(r.status, 200, r.data?.error)
  assert.equal(r.data.acta.numero, `SSD-SAM-${ANIO}-10`)
  const pdf = await call('GET', `/actas/${c.data.acta.id}/pdf`, { token: maria })
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
  // se aprueba en el Centro
  await call('PUT', '/control/novedades', { body: { novedades: { 'actas-formatos-completos': true } }, headers: DEV })
  assert.equal((await call('GET', '/actas/formularios', { token: maria })).data.formularios.length, 22)
})

test('los 22 formatos: borrador con los datos del funcionario, no se finaliza incompleto, toma el consecutivo y da su PDF', async () => {
  await reiniciar()
  let n = 11 // María va en SSD-SAM-AÑO-10
  for (const def of FORMULARIOS) {
    const c = await call('POST', '/actas', { token: maria, body: { tipo: def.id } })
    assert.equal(c.status, 201, def.id)
    const a = c.data.acta
    if (firmasDe(def).some((g) => g.grupo === 'funcionarios')) assert.equal(a.datos.firmas.funcionarios[0].nombre, 'María Pérez', `${def.id}: María va como funcionaria`)
    const inc = await call('POST', `/actas/${a.id}/finalizar`, { token: maria })
    assert.equal(inc.status, 400, `${def.id}: incompleto no se finaliza`)
    assert.equal(inc.data.code, 'INCOMPLETA')
    const datos = llenar(def, a.datos)
    assert.equal((await call('PUT', `/actas/${a.id}`, { token: maria, body: { datos } })).status, 200)
    const f = await call('POST', `/actas/${a.id}/finalizar`, { token: maria })
    assert.equal(f.status, 200, `${def.id}: ${f.data?.error}`)
    assert.equal(f.data.acta.numero, `SSD-SAM-${ANIO}-${String(n++).padStart(2, '0')}`, def.id)
    const pdf = await call('GET', `/actas/${a.id}/pdf`, { token: maria })
    assert.equal(pdf.status, 200, def.id)
    assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-', def.id)
    if (PAGINAS[def.id]) assert.equal(paginasDe(pdf.buf), PAGINAS[def.id], `${def.id}: las mismas hojas del original`)
    else assert.ok(paginasDe(pdf.buf) >= 3, `${def.id}: el acta de inspección completa`)
  }
})

test('«No aplica» solo en los aspectos que lo traen en el formato', async () => {
  const def = formulario('inspeccion-expendio')
  const c = await call('POST', '/actas', { token: maria, body: { tipo: def.id } })
  const datos = llenar(def, c.data.acta.datos)
  const conNA = def.bloques.flatMap((b) => b.items).find((it) => it.na)
  const sinNA = def.bloques.flatMap((b) => b.items).find((it) => !it.na)
  datos.respuestas[sinNA.codigo] = { cal: 'NA', hallazgos: 'No se hace.' }
  let r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos } })
  assert.equal(r.status, 400)
  assert.match(r.data.error, new RegExp(`${sinNA.codigo.replace('.', '\\.')} no tiene «No aplica»`))
  datos.respuestas[sinNA.codigo] = { cal: 'A' }
  datos.respuestas[conNA.codigo] = { cal: 'NA', hallazgos: 'No vende productos refrigerados.' }
  r = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos } })
  assert.equal(r.status, 200)
})

test('seguridad: al finalizar, el primer funcionario es siempre quien finaliza, con sus datos y su firma guardada', async () => {
  const c = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  const otra = 'data:image/jpeg;base64,' + fs.readFileSync(new URL('./fixtures/evidencia.jpg', import.meta.url)).toString('base64')
  const falso = { nombre: 'Pedro Falso', documento: '999', cargo: 'Jefe', institucion: 'Otra entidad', firma: otra }
  const datos = conFirmaEstablecimiento(DATOS_IVC, { firmas: { funcionarios: [falso] } })
  assert.equal((await call('PUT', `/actas/${c.data.acta.id}`, { token: maria, body: { datos } })).status, 200)
  const f = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos } })
  assert.equal(f.status, 200)
  const yo = f.data.acta.datos.firmas.funcionarios[0]
  assert.equal(yo.nombre, 'María Pérez')
  assert.equal(yo.documento, '49.789.123')
  assert.equal(yo.cargo, 'Técnico área de la salud')
  assert.equal(yo.institucion, 'Secretaría de Salud Departamental del Cesar')
  assert.equal(yo.firma, FIRMA, 'la firma guardada en «Mi firma», no la que vino en el acta')
  assert.equal((await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: maria, body: { datos: { x: 'y'.repeat(3 * 1048576) } } })).status, 409, 'ya finalizada')
  const b = await call('POST', '/actas', { token: maria, body: { tipo: 'diligencia-ivc' } })
  assert.equal((await call('POST', `/actas/${b.data.acta.id}/finalizar`, { token: maria, body: { datos: { x: 'y'.repeat(3 * 1048576) } } })).status, 413, 'el tamaño se revisa también al finalizar')
})

test('seguridad: tope de actas enviadas por correo por persona y por día', async () => {
  const { sumarIntento } = await import('../server/src/intentos.js')
  const { ENVIOS_POR_DIA } = await import('../server/src/routes/actas.js')
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
  for (let i = 0; i < ENVIOS_POR_DIA; i++) await sumarIntento(`envios|${mariaId}|${dia}`, 86400)
  const r = await call('POST', `/actas/${ivcMaria.id}/enviar`, { token: maria, body: {} })
  assert.equal(r.status, 429)
  assert.equal(r.data.code, 'TOPE_ENVIOS')
  assert.equal((await call('POST', `/actas/${ivcMaria.id}/enviar`, { token: admin, body: {} })).status, 200, 'el tope es de cada persona')
  await reiniciar()
})
