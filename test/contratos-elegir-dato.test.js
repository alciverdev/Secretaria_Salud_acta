import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { contieneFrase, mezclarContratoActa, compararComunes } from '../shared/contratos/index.js'

// NOVEDAD:contratos-elegir-dato — SOLO datos inventados (cédulas 1000000xxx, contratos 20260xxxxx): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elegir-dato-'))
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
let datosJs
let authJs
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text()
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, text, data }
}
const aprobar = async (id, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  add(id)
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200, r.text)
}
const entrar = (usuario, clave) => call('POST', '/api/session', { body: { usuario, clave } })
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
const T = {}

const FICHA = { nombres: 'Prueba', apellidos: 'Inventada', valorTotal: 8000000, plazoMeses: 8, plazoDias: 0, objeto: 'Apoyar actividades de prueba', cdpNumero: '123', cdpFecha: '2026-01-20', rubro: '3811-2302', concepto: 'TALENTO HUMANO', formaPago: 'MENSUALIDADES CUMPLIDAS', justificacion: 'Servicios profesionales Y DE APOYO A LA GESTIÓN', tipo: 'PRESTACIÓN DE SERVICIOS PROFESIONALES' }
const ACTA = { numeroActa: 'AIC-ED-1', fechaInicio: '2026-02-02', fechaFin: '2026-10-03', fechaSuscripcion: '2026-01-30', anticipo: 0, impuestos: [], garantias: [], cronograma: [], supervisores: [], objeto: 'APOYAR ACTIVIDADES DE PRUEBA.', valorContrato: 8000000, plazoMeses: 8, plazoDias: 0, cdp: { numero: '123', valor: 50000000, fecha: '2026-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2026-01-31' }, rubro: '3811-2302', concepto: 'Talento humano', formaPago: 'Pago por mensualidades cumplidas, previa presentación del informe', justificacion: 'Servicios profesionales Y APOYO A LA GESTION', tipoContratacion: 'PRESTACION DE SERVICIOS', identificacionContratista: '', contratista: '' }

async function sembrar({ numero, cedula, comp, acta = {} }) {
  const r = await datosJs.crearContratoConCuenta({ numero, ficha: { numeroContrato: numero, ...FICHA, numeroDocumento: cedula }, obligaciones: [], componenteId: comp.id, cargadoPor: T.admin.id, usuario: cedula, nombre: 'Prueba Inventada', hash: await authJs.hashClave('Aleatoria-Vieja-1!') })
  assert.equal(r.estado, 'creado')
  const g = await datosJs.guardarActaDeContrato({ contratoId: r.contrato.id, acta: { ...ACTA, numeroActa: `AIC-ED-${numero.slice(-3)}`, ...acta }, cargadoPor: T.admin.id })
  assert.equal(g.estado, 'creado')
  return { id: r.contrato.id, numero }
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  datosJs = await import('../server/src/datos.js')
  authJs = await import('../server/src/auth.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, requiere la ficha única, corto de 8 palabras o menos, guía de 1 paso solo a quien elige y su data-guia existe', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-elegir-dato')
  assert.ok(n && !n.interna)
  assert.deepEqual(n.requiere, ['contratos-ficha-unica'])
  assert.ok(n.corto.split(/\s+/).length <= 8, n.corto)
  assert.equal(n.pasos.length, 1)
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.actas', 'contratos.cargar'])
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'contratos-adiciones') // «contratos-adiciones» va entre las dos
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 17].id, 'primera-apertura')
  assert.match(n.pasos[0].ejemplo.etiqueta, /ilustrativo/i)
  assert.ok(n.pasos[0].ejemplo.filas.every((f) => f.principal.length <= 70 && (f.secundario ?? '').length <= 70))
  const ficha = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.ok(ficha.includes('data-guia="ficha-elegir"'))
  assert.match(ficha, /Usar el del contrato/)
  assert.match(ficha, /Usar el del acta/)
  assert.match(ficha, /Volver al automático/)
  assert.match(ficha, /Vale el del acta \(automático\)/)
  assert.match(ficha, /Ver más/)
  assert.doesNotMatch(ficha, /window\.(prompt|alert|confirm)|console\./)
  for (const f of ['src/pages/contratos/Ficha.tsx', 'server/src/routes/contratos.js', 'shared/contratos/vigente.js', 'server/src/datos.js', 'server/src/gestion.js']) assert.match(fs.readFileSync(f, 'utf8'), /NOVEDAD:contratos-elegir-dato/, f)
  assert.match(fs.readFileSync('src/pages/contratos/Actas.tsx', 'utf8'), /podrás elegir en la ficha/)
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-elegir-dato\.test\.js/)
})

test('comparación sin ruido: tildes, mayúsculas, puntuación y frase contenida no difieren; una palabra distinta sí', () => {
  assert.equal(contieneFrase('MENSUALIDADES CUMPLIDAS', 'Pago por mensualidades cumplidas, previa presentación del informe'), true)
  assert.equal(contieneFrase('PRESTACIÓN DE SERVICIOS', 'prestacion de servicios.'), true)
  assert.equal(contieneFrase('Servicios profesionales Y DE APOYO A LA GESTIÓN', 'Servicios profesionales Y APOYO A LA GESTION'), false)
  assert.equal(contieneFrase('', 'algo'), false)
  assert.equal(contieneFrase('pago', 'pagos'), false) // palabras enteras
  const ficha = { ...FICHA, numeroContrato: '1' }
  const estricta = mezclarContratoActa({ ficha, acta: ACTA, montos: true })
  assert.ok(estricta.diferencias.some((x) => x.campo === 'formaPago')) // sin la novedad, como hoy
  const suave = mezclarContratoActa({ ficha, acta: ACTA, montos: true, suave: true })
  assert.deepEqual(suave.diferencias.map((x) => x.campo), ['justificacion'])
  const cmp = compararComunes(ficha, ACTA, { suave: true }).comunes
  assert.equal(cmp.find((x) => x.campo === 'formaPago').estado, 'coincide')
  assert.equal(cmp.find((x) => x.campo === 'justificacion').estado, 'difiere')
  assert.equal(compararComunes(ficha, ACTA).comunes.find((x) => x.campo === 'formaPago').estado, 'difiere')
  // la elección vale: con «contrato» el vigente es el del contrato; sin elegir, el del acta
  const el = mezclarContratoActa({ ficha, acta: ACTA, montos: true, suave: true, elecciones: { justificacion: { valor: 'contrato' } } })
  assert.equal(el.campos.justificacion.valor, FICHA.justificacion)
  assert.equal(el.campos.justificacion.origen, 'contrato')
  assert.equal(el.diferencias[0].eleccion, 'contrato')
  const auto = mezclarContratoActa({ ficha, acta: ACTA, montos: true, suave: true, elecciones: {} })
  assert.equal(auto.campos.justificacion.origen, 'acta')
  assert.equal(auto.diferencias[0].eleccion, null)
})

test('servidor: sin la novedad no existe; con ella eligen solo quienes deben, se valida campo y diferencia, es idempotente, reversible y no toca los datos', async () => {
  await aprobar('contratos-ficha-unica')
  await aprobar('primer-ingreso-cedula')
  await aprobar('admin-componente-permisos')
  T.tAdmin = (await entrar('admin', 'Admin-1234')).data.token
  T.admin = (await entrar('admin', 'Admin-1234')).data.usuario
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.tAdmin })).data.componente
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vs = await comp('Vigilancia en Salud Pública', 'VSP')
  const crear = async (usuario, nombre, extra) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', ...extra }, token: T.tAdmin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  const dar = async (u, permisos) => assert.equal((await call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.tAdmin })).status, 200)
  const verSA = await crear('ver.sa', 'Ve SA', { componenteId: T.sa.id })
  const cargaSA = await crear('carga.sa', 'Carga SA', { componenteId: T.sa.id })
  const cargaVS = await crear('carga.vsp', 'Carga VSP', { componenteId: T.vs.id })
  await dar(verSA, ['contratos.ver'])
  await dar(cargaSA, ['contratos.cargar', 'contratos.ver'])
  await dar(cargaVS, ['contratos.cargar', 'contratos.ver'])
  T.c1 = await sembrar({ numero: '2026098001', cedula: '1000000081', comp: T.sa })
  T.tVer = (await entrar('ver.sa', 'Clave-12345')).data.token
  T.tCarga = (await entrar('carga.sa', 'Clave-12345')).data.token
  T.tOtro = (await entrar('carga.vsp', 'Clave-12345')).data.token
  const url = `/api/contratos/${T.c1.id}/eleccion`

  // sin la novedad: la ruta responde 403 NOVELTY_PENDING, la ficha trae todo el ruido y no ofrece elegir
  for (const token of [T.tAdmin, T.tCarga, undefined]) {
    const r = await call('PUT', url, { body: { campo: 'formaPago', valor: 'contrato' }, token })
    assert.equal(r.status, 403)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  const antes = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato
  assert.equal('puedeElegir' in antes.vigente, false)
  assert.ok(antes.vigente.diferencias.some((x) => x.campo === 'formaPago'))
  assert.equal('elecciones' in antes, false)

  await aprobar('contratos-elegir-dato')
  const adm = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(adm.vigente.puedeElegir, true)
  assert.deepEqual(adm.vigente.diferencias.map((x) => x.campo).sort(), ['justificacion'])
  assert.equal(adm.vigente.diferencias[0].eleccion, null)
  assert.equal(adm.vigente.campos.justificacion.origen, 'acta')
  assert.equal((await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tCarga })).data.contrato.vigente.puedeElegir, true)
  assert.equal((await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tVer })).data.contrato.vigente.puedeElegir, false)

  // quién, qué campo, y que de verdad difiera
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' }, token: T.tVer })).status, 404)
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' }, token: T.tOtro })).status, 404)
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' } })).status, 401)
  for (const campo of ['numeroContrato', 'valorTotal', 'noExiste', '__proto__', 7, undefined]) assert.equal((await call('PUT', url, { body: { campo, valor: 'acta' }, token: T.tAdmin })).status, 400, String(campo))
  for (const valor of ['otro', 5, true, undefined]) assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor }, token: T.tAdmin })).status, 400, String(valor))
  assert.equal((await call('PUT', url, { body: { campo: 'formaPago', valor: 'contrato' }, token: T.tAdmin })).status, 409) // ya no difiere (era solo ruido)
  assert.equal((await call('PUT', `/api/contratos/99999/eleccion`, { body: { campo: 'justificacion', valor: 'acta' }, token: T.tAdmin })).status, 404)

  // elegir: idempotente y sin tocar el dato del contrato ni el del acta
  const guardado = () => { const d = datos(); const c = d.contratos.find((x) => x.id === T.c1.id); return JSON.stringify({ ficha: c.ficha, fi: c.fecha_inicio, ff: c.fecha_fin, acta: d.contrato_actas.find((x) => x.contrato_id === T.c1.id), acceso: d.users.find((x) => x.id === c.user_id).acceso }) }
  const base0 = guardado()
  const a = await call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' }, token: T.tCarga })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.data.estado, 'cambiado')
  const b = await call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' }, token: T.tCarga })
  assert.equal(b.data.estado, 'igual')
  assert.equal(guardado(), base0)
  assert.equal(datos().contratos.find((x) => x.id === T.c1.id).elecciones.justificacion.valor, 'contrato')
  const elegido = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(elegido.vigente.campos.justificacion.origen, 'contrato')
  assert.equal(elegido.vigente.diferencias[0].eleccion, 'contrato')
  assert.equal(elegido.acta.numeroActa, antes.acta.numeroActa) // el resto de la ficha es el mismo
  // cambiar y volver al automático
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: 'acta' }, token: T.tAdmin })).data.estado, 'cambiado')
  assert.equal((await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato.vigente.diferencias[0].eleccion, 'acta')
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: null }, token: T.tAdmin })).data.estado, 'cambiado')
  assert.equal((await call('PUT', url, { body: { campo: 'justificacion', valor: null }, token: T.tAdmin })).data.estado, 'igual')
  const auto = (await call('GET', `/api/contratos/${T.c1.id}`, { token: T.tAdmin })).data.contrato
  assert.equal(auto.vigente.diferencias[0].eleccion, null)
  assert.equal(auto.vigente.campos.justificacion.origen, 'acta')
  assert.equal(guardado(), base0)

  // doble envío a la vez: queda una sola elección y un solo cambio
  const dobles = await Promise.all([1, 2, 3].map(() => call('PUT', url, { body: { campo: 'justificacion', valor: 'contrato' }, token: T.tAdmin })))
  assert.deepEqual(dobles.map((x) => x.status), [200, 200, 200])
  assert.equal(dobles.filter((x) => x.data.estado === 'cambiado').length, 1)

  // Historial: solo la acción, sin valores ni nombres
  const mov = (datos().historial ?? []).filter((m) => m.modulo === 'Contratos' && /Eligió|Volvió al dato/.test(m.accion))
  assert.ok(mov.length >= 4)
  assert.ok(mov.some((m) => m.accion === `Eligió el dato del contrato del contrato ${T.c1.numero}`))
  assert.ok(mov.some((m) => m.accion === `Eligió el dato del acta del contrato ${T.c1.numero}`))
  assert.ok(mov.some((m) => m.accion === `Volvió al dato automático del contrato ${T.c1.numero}`))
  const todo = JSON.stringify(mov)
  for (const prohibido of ['APOYO A LA GESTI', 'Servicios profesionales', '1000000081', 'Prueba Inventada']) assert.equal(todo.includes(prohibido), false, prohibido)
})

test('contieneFrase endurecida: positivos y negativos (cifras, negaciones, textos cortos) y botones solo en diferencias elegibles', () => {
  // iguales (ruido)
  for (const [x, y] of [
    ['MENSUALIDADES CUMPLIDAS', 'Pago por mensualidades cumplidas, previa presentación del informe por $ 1.000.000 mensuales'],
    ['PRESTACIÓN DE SERVICIOS', 'PRESTACION DE SERVICIOS PROFESIONALES'],
    ['Servicios de apoyo a la gestión', 'Servicios de apoyo a la gestión de la entidad.'],
    ['Pago único', 'Se pagará con pago único al final'],
  ]) assert.equal(contieneFrase(x, y), true, `${x} | ${y}`)
  // diferencias reales
  for (const [x, y] of [
    ['Pago mensual', 'Pago mensual de $5.000.000'],
    ['Pago mensual por servicios', 'Pago mensual por servicios de $5.000.000'],
    ['incluye IVA', 'no incluye IVA'],
    ['Pago incluye todo el IVA', 'Pago no incluye todo el IVA'],
    ['anticipo', 'sin anticipo'],
    ['mensualidades cumplidas', 'sin mensualidades cumplidas'],
    ['pago', 'pago unico'],
    ['Servicios de apoyo a la gestión', 'Servicios de apoyo a la gestión sin descuentos'],
    ['Y DE APOYO A LA GESTIÓN', 'Y APOYO A LA GESTION'],
  ]) assert.equal(contieneFrase(x, y), false, `${x} | ${y}`)
  // solo son elegibles los datos de la lista blanca y sin montos: contratista, número de contrato y valor se avisan sin botones
  const ficha = { ...FICHA, numeroContrato: '1', numeroDocumento: '10' }
  const acta = { ...ACTA, contratista: 'OTRA PERSONA', numeroContrato: '2', valorContrato: 9000000, justificacion: 'otra cosa distinta' }
  const v = mezclarContratoActa({ ficha, acta, montos: true, suave: true, elecciones: {} })
  const por = Object.fromEntries(v.diferencias.map((x) => [x.campo, x.elegible]))
  assert.equal(por.justificacion, true)
  assert.equal(por.contratista, false)
  assert.equal(por.numeroContrato, false)
  assert.equal(por.valorTotal, false)
  // sin la novedad (sin elecciones) no hay `elegible`: la respuesta es la de antes
  assert.equal(mezclarContratoActa({ ficha, acta, montos: true, suave: true }).diferencias.every((x) => !('elegible' in x)), true)
  const ficha_ = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.match(ficha_, /puede && x\.elegible/)
  // el aviso de «podrás elegir» solo para quien puede elegir
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /cont && elegir && puedeElegir\(req\.user, cont\)\) out\.elegir = true/)
})

test('la ficha: lo elegido sale del aviso y queda en un plegado «Datos que elegiste (N)» solo para quien puede elegir; sin pendientes ni elegidas no hay aviso', () => {
  const f = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.match(f, /const pendientes = lista\.filter\(\(x\) => !x\.eleccion\)/)
  assert.match(f, /const elegidas = puede \? lista\.filter\(\(x\) => x\.eleccion\) : \[\]/)
  assert.match(f, /Datos que elegiste \(\{elegidas\.length\}\)/)
  assert.match(f, /<summary className="flex min-h-\[44px\]/)
  assert.doesNotMatch(f, /<details[^>]*\bopen\b/) // cerrado por defecto
  assert.match(f, /if \(!pendientes\.length && !elegidas\.length\) return null/)
  // el aviso solo lista las pendientes; las elegidas (con «Volver al automático») van dentro del plegado
  assert.match(f, /\{pendientes\.length \? \(\s+<section role="note" data-guia="ficha-elegir"/)
  assert.match(f, /data-guia=\{pendientes\.length \? undefined : 'ficha-elegir'\}/)
})
