import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, mock, test } from 'node:test'
import { diaCO, tieneFecha } from '../shared/fechaActa.js'
import { FORMULARIOS, formulario } from '../shared/formularios/index.js'

// Novedad «acta-fecha-del-dia»: la fecha principal del acta es el día en que se creó. Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-fecha-'))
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
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const DEV = { 'x-dev-key': process.env.DEV_KEY }
const VIEJA = '2020-01-01'

let server
let u
let token
const call = async (method, p, { body, token: t = token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave }, token: null })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV, token: null })
const guardada = (id) => JSON.parse(leer(process.env.DATOS_FILE)).actas.find((a) => a.id === id)
const ponerCreado = (id, creado) => {
  const d = JSON.parse(leer(process.env.DATOS_FILE))
  d.actas.find((a) => a.id === id).creado = creado
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
}
const nueva = async () => (await call('POST', '/actas', { body: { tipo: 'diligencia-ivc' } })).data.acta
const DATOS = (fecha) => ({
  ciudad: 'Valledupar', fecha, funcionarios: 'PRUEBA UNO', entidad: 'Secretaría', establecimiento: 'Establecimiento de Ejemplo', direccion: 'Calle 1', fin: 'verificar', atendido: 'PRUEBA ATIENDE', atendidoCc: '1000000009', atendidoCalidad: 'administrador', objetivo: 'Inspección', antecedentes: 'NO', desarrollo: 'Recorrido.', actaAplicacionFecha: VIEJA, ultimaFecha: VIEJA,
  firmas: { funcionarios: [{ nombre: 'PRUEBA UNO', firma: FIRMA }], establecimiento: [{ nombre: 'PRUEBA ATIENDE', documento: '1000000009', cargo: 'Administrador', firma: FIRMA }] },
})

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
  await aprobar({ 'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true })
  const admin = await entrar('admin', 'Admin-1234')
  const comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Componente de Prueba', sigla: 'CP' } })).data.componente.id
  const id = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'prueba.uno', nombre: 'PRUEBA UNO', clave: 'Prueba-1234' } })).data.usuario.id
  await call('PUT', `/componentes/usuario/${id}`, { token: admin, body: { componenteId: comp } })
  token = await entrar('prueba.uno', 'Prueba-1234')
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

let finalizadaAntes

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const constancia = (dia) => {
  const [anio, mes, d] = dia.split('-').map(Number)
  return `el día ${d} del mes de ${MESES[mes - 1]} de ${anio}`
}
const masUno = (dia) => new Date(Date.parse(`${dia}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
// el texto que de verdad se imprime en el PDF
async function textoPdf(id) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const r = await fetch(`${u}/actas/${id}/pdf`, { headers: { authorization: `Bearer ${token}` } })
  assert.equal(r.status, 200)
  const doc = await getDocument({ data: new Uint8Array(await r.arrayBuffer()), verbosity: 0 }).promise
  let texto = ''
  for (let i = 1; i <= doc.numPages; i++) texto += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + ' '
  return texto.replace(/\s+/g, ' ')
}
/** Crea y finaliza un acta a las 8:30 p. m. de Colombia de hoy (en hora universal ya es mañana). */
async function finalizadaDeNoche() {
  const hoy = diaCO()
  mock.timers.enable({ apis: ['Date'], now: Date.parse(`${hoy}T20:30:00-05:00`) })
  try {
    const a = await nueva()
    const f = await call('POST', `/actas/${a.id}/finalizar`, { body: { datos: DATOS(hoy) } })
    assert.equal(f.status, 200, JSON.stringify(f.data))
    assert.equal(f.data.acta.finalizadoEn.slice(0, 10), masUno(hoy))
    return { id: a.id, hoy }
  } finally {
    mock.timers.reset()
  }
}
let nocheAntes
let otroDiaAntes

test('sin aprobar: todo igual (la fecha la escribe la persona y no se toca)', async () => {
  const a = await nueva()
  assert.ok(!('fecha' in a.datos))
  const g = await call('PUT', `/actas/${a.id}`, { body: { datos: DATOS(VIEJA) } })
  assert.equal(g.data.acta.datos.fecha, VIEJA)
  const r = await call('GET', `/actas/${a.id}`)
  assert.ok(!('fechaFija' in r.data))
  assert.equal(r.data.acta.datos.fecha, VIEJA)
  const f = await call('POST', `/actas/${a.id}/finalizar`, { body: { datos: DATOS(VIEJA) } })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  assert.equal(f.data.acta.datos.fecha, VIEJA)
  finalizadaAntes = a.id
  // el PDF, como hoy: las líneas de constancia dicen el día en que se finalizó (en hora universal)
  otroDiaAntes = { id: a.id, texto: await textoPdf(a.id) }
  assert.ok(otroDiaAntes.texto.includes(constancia(f.data.acta.finalizadoEn.slice(0, 10))), 'como hoy')
  nocheAntes = await finalizadaDeNoche()
  nocheAntes.texto = await textoPdf(nocheAntes.id)
  assert.ok(nocheAntes.texto.includes(constancia(masUno(nocheAntes.hoy))), 'como hoy: después de las 7 p. m. sale el día siguiente')
})

test('aprobada: nace con el día de hoy y una fecha anterior pedida por fuera no entra ni al guardar ni al finalizar', async () => {
  assert.equal((await aprobar({ 'acta-fecha-del-dia': true })).status, 200)
  const a = await nueva()
  assert.equal(a.datos.fecha, diaCO(a.creado))
  const g = await call('PUT', `/actas/${a.id}`, { body: { datos: DATOS(VIEJA) } })
  assert.equal(g.status, 200)
  assert.equal(g.data.acta.datos.fecha, diaCO(a.creado))
  assert.equal(guardada(a.id).datos.fecha, diaCO(a.creado))
  const f = await call('POST', `/actas/${a.id}/finalizar`, { body: { datos: DATOS(VIEJA) } })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  assert.equal(f.data.acta.datos.fecha, diaCO(a.creado))
  // los demás campos de fecha no cambian
  assert.equal(f.data.acta.datos.actaAplicacionFecha, VIEJA)
  assert.equal(f.data.acta.datos.ultimaFecha, VIEJA)
})

test('borrador creado otro día: usa su día de creación; las finalizadas no se tocan', async () => {
  const a = await nueva()
  ponerCreado(a.id, '2026-03-15T15:00:00.000Z')
  const r = await call('GET', `/actas/${a.id}`)
  assert.equal(r.data.fechaFija, '2026-03-15')
  assert.equal(r.data.acta.datos.fecha, '2026-03-15')
  const f = await call('POST', `/actas/${a.id}/finalizar`, { body: { datos: DATOS(diaCO()) } })
  assert.equal(f.data.acta.datos.fecha, '2026-03-15', 'ni siquiera la de hoy: la de creación')
  const vieja = await call('GET', `/actas/${finalizadaAntes}`)
  assert.equal(vieja.data.acta.datos.fecha, VIEJA)
  assert.ok(!('fechaFija' in vieja.data))
})

test('PDF y correo: finalizada otro día, la constancia dice el día de la visita', async () => {
  const a = await nueva()
  ponerCreado(a.id, '2026-03-15T15:00:00.000Z')
  const f = await call('POST', `/actas/${a.id}/finalizar`, { body: { datos: DATOS(VIEJA) } })
  assert.equal(f.status, 200, JSON.stringify(f.data))
  const texto = await textoPdf(a.id)
  assert.ok(texto.includes(constancia('2026-03-15')), texto.slice(-500))
  assert.ok(!texto.includes(constancia(diaCO())) && !texto.includes(constancia(f.data.acta.finalizadoEn.slice(0, 10))))
  const envio = await call('POST', `/actas/${a.id}/enviar`, { body: { para: 'persona@ejemplo.com' } })
  assert.equal(envio.status, 200, JSON.stringify(envio.data))
  const correo = JSON.parse(leer(process.env.CORREO_SIMULADO)).at(-1)
  const [, mes, d] = diaCO().split('-').map(Number)
  assert.ok(![diaCO(), `${d} de ${MESES[mes - 1]}`, constancia(diaCO())].some((x) => `${correo.asunto} ${correo.texto}`.includes(x)), 'el correo no dice el día de finalización')
})

test('PDF: finalizada después de las 7 p. m. dice el día de la visita, no el siguiente', async () => {
  const { id, hoy } = await finalizadaDeNoche()
  const texto = await textoPdf(id)
  assert.ok(texto.includes(constancia(hoy)), texto.slice(-500))
  assert.ok(!texto.includes(constancia(masUno(hoy))))
})

test('las finalizadas antes de aprobar conservan su PDF', async () => {
  assert.equal(await textoPdf(otroDiaAntes.id), otroDiaAntes.texto)
  assert.equal(await textoPdf(nocheAntes.id), nocheAntes.texto)
  assert.ok(!('dia_visita' in guardada(nocheAntes.id)))
})

test('cruce de medianoche: manda el día de Colombia, no el de la hora universal', async () => {
  for (const [creado, dia] of [['2026-03-10T04:59:59.000Z', '2026-03-09'], ['2026-03-10T05:00:00.000Z', '2026-03-10']]) {
    const a = await nueva()
    ponerCreado(a.id, creado)
    assert.equal((await call('GET', `/actas/${a.id}`)).data.fechaFija, dia)
    assert.equal((await call('PUT', `/actas/${a.id}`, { body: { datos: DATOS(VIEJA) } })).data.acta.datos.fecha, dia)
  }
})

test('el editor anterior (sin «Todos los formatos») también', async () => {
  assert.equal((await aprobar({ 'actas-formatos-completos': false })).status, 200)
  const a = await nueva()
  assert.equal(a.datos.fecha, diaCO(a.creado))
  assert.equal((await call('PUT', `/actas/${a.id}`, { body: { datos: DATOS(VIEJA) } })).data.acta.datos.fecha, diaCO(a.creado))
  assert.equal((await aprobar({ 'actas-formatos-completos': true })).status, 200)
})

test('retirada, vuelve a como estaba', async () => {
  await aprobar({ 'acta-fecha-del-dia': false })
  const a = await nueva()
  assert.ok(!('fecha' in a.datos))
  assert.equal((await call('PUT', `/actas/${a.id}`, { body: { datos: DATOS(VIEJA) } })).data.acta.datos.fecha, VIEJA)
})

test('registro, guía y pantallas', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === 'acta-fecha-del-dia')
  assert.ok(n && !n.interna && !n.retro && !n.soloAndroid)
  assert.deepEqual(n.requiere, ['actas-digitales'], 'no depende del trabajo sin señal')
  assert.equal(ids.indexOf(n.id) + 13, ids.indexOf('primera-apertura'))
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, n.id), false)
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivoActa, 'acta-fecha')
  assert.ok(leer('src/pages/EditorActa.tsx').includes('guia="acta-fecha"') && leer('src/components/CampoFechaFija.tsx').includes('data-guia={guia}'))
  for (const guia of [GUIA, GUIA_ORDENADA]) {
    const pasos = guia.flatMap((m) => m.pasos).filter((p) => p.novedad === n.id)
    assert.ok(pasos.length >= 1 && pasos.every((p) => [p.objetivo, p.objetivoActa].includes('acta-fecha')))
    for (const m of guia) assert.ok(!pasosDeModulo(m, { aprobada: (id) => id !== n.id, permitido: () => true, ruta: () => true }).some((p) => p.novedad === n.id))
  }
  for (const f of ['src/pages/EditorActa.tsx', 'src/pages/v1/EditorActa.tsx']) assert.match(leer(f), /<CampoFechaFija/)
  // todos los formatos de hoy tienen ese campo principal
  for (const f of FORMULARIOS) assert.equal(tieneFecha(formulario(f.id)), true, f.id)
})
