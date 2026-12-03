import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion } from '../shared/contratos/index.js'

// NOVEDAD:contratos-adiciones-fechas — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contrato 2026029001): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adiciones-fechas-'))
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

// una adición inventada con la estructura del «Anexo de adición y prórroga»; el CDP del contrato inicial y el de la adición se pueden escribir de cualquier forma
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
function adicion({ cdpInicial = '123 del 20 de enero de 2041', cdpNuevo = '124 del 05 de septiembre de 2041', suscripcion = '', cdpPalabras = 'Certificado de Disponibilidad Presupuestal No' } = {}) {
  const cdps = `${cdpInicial} con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 y ${cdpNuevo}, con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20`
  return [
    'SECRETARÍA DE SALUD\nADICIÓN Y PRORROGA\nANEXO ADICIÓN Y PRORROGA No. 1 AL CONTRATO ELECTRÓNICO No. 2026 02 9001 DE\nPRESTACIÓN DE SERVICIOS PROFESIONALES CELEBRADO ENTRE EL DEPARTAMENTO\nDEL CESAR Y PRUEBA UNO PRUEBA DOS,IDENTIFICADO CON CEDULA DE\nCIUDADANÍA No. 1000000001 EXPEDIDA EN VALLEDUPAR.',
    'PROCESO NO. CD-SSA-9999-2026',
    'CONTRATO NO. 2026 02 9001',
    'MODALIDAD DE\nCONTRATACIÓN: CONTRATACIÓN DIRECTA',
    'JUSTIFICACIÓN DE LA\nMODALIDAD: PRESTACIÓN DE SERVICIOS PROFESIONALES',
    'CONTRATANTE: DEPARTAMENTO DEL CESAR',
    'CONTRATISTA: PRUEBA UNO PRUEBA DOS, IDENTIFICADO(A) CON CEDULA DE\nCIUDADANÍA No. 1.000.000.001 EXPEDIDA EN VALLEDUPAR.',
    'OBJETO: PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE INGENIERIA, PARA ASISTIR EN LOS PROCESOS\nDEL COMPONENTE DE SALUD AMBIENTAL DE LA SECRETARÍA DE SALUD DEL DEPARTAMENTO DEL CESAR, VIGENCIA 2026',
    `VALOR INICIAL DEL\nCONTRATO:\nOCHO MILLONES DE PESOS (${pesos(8000000)}) ML`,
    `VALOR ADICIONAL OCHO MILLONES DE PESOS (${pesos(2633333)}) ML.`,
    `VALOR TOTAL DEL\nCONTRATO\nDIEZ MILLONES DE PESOS (${pesos(10633333)}) ML.`,
    'PLAZO INICIAL: OCHO (8) MESES.',
    'PLAZO ADICIONAL: DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'PLAZO TOTAL: DIEZ (10) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'Entre los suscritos, PERSONA DE EJEMPLO UNO, identificada con la cédula de ciudadanía No. 1.000.000.099 expedida en Ninguna, en su condición de Secretaria de Salud del Departamento del Cesar, hemos decidido celebrar la presente adición y prorroga al Contrato en mención, previas las siguientes consideraciones:',
    '1. Que existe la necesidad de adicionar el contrato por las razones expuestas por la supervisión.',
    'PRIMERO: PRORROGAR al PLAZO inicial del Contrato DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO y, en consecuencia, MODIFICAR la Cláusula 2 – plazo, la cual quedará así:',
    `SEGUNDO: ADICIONAR al valor inicial del Contrato en la suma de OCHO MILLONES DE PESOS (${pesos(2633333)}) ML, y, en consecuencia, MODIFICAR la Cláusula 3 – Valor del Contrato y Forma de pago, la cual quedará así:`,
    'Cláusula 3 – Valor del Contrato y Forma de pago',
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesos(10633333)}) ML, Soportado en el ${cdpPalabras} ${cdps} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesos(1000000)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al ${cdpPalabras} .   ${cdpNuevo}, con rubro presupuestal  05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 por concepto de talento humano.`,
    'CUARTO. – GARANTIAS E IMPUESTOS: EL CONTRATISTA deberá ampliar las garantías inicialmente exigidas.',
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    suscripcion ? `FECHA DE SUSCRIPCIÓN: ${suscripcion}` : '',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].filter(Boolean).join('\n')
}
const NUM = { fechasNumericas: true }
const cdpDe = (texto, opc = NUM) => analizarAdicion(texto, opc).campos.cdp
const hay = (r, campo, nivel) => r.advertencias.some((a) => a.campo === campo && a.nivel === nivel)

// ---------- CON la novedad (opción fechasNumericas) ----------
test('CDP de la adición: fecha en letras (con mayúsculas, «del/de», setiembre/septiembre) se sigue entendiendo', () => {
  for (const [t, esp] of [
    ['124 del 5 de noviembre de 2041', '2041-11-05'], ['124 DEL 05 DE NOVIEMBRE DE 2041', '2041-11-05'], ['124 de 5 de noviembre de 2041', '2041-11-05'],
    ['124 del 5 de septiembre de 2041', '2041-09-05'], ['124 del 5 de setiembre de 2041', '2041-09-05'], ['124 del 29 de febrero de 2044', '2044-02-29'],
  ]) {
    const r = analizarAdicion(adicion({ cdpNuevo: t }), NUM)
    assert.deepEqual(r.campos.cdp, { numero: '124', valor: null, fecha: esp }, t)
    assert.equal(hay(r, 'cdp', 'revisar') || hay(r, 'cdp.fecha', 'revisar'), false, t)
  }
})

test('CDP de la adición: fecha numérica dd/mm/aaaa, con guiones, puntos o espacios; siempre día primero', () => {
  for (const [t, esp] of [
    ['124 del 05/11/2041', '2041-11-05'], ['124 del 5/11/2041', '2041-11-05'], ['124 DEL 05/11/2041', '2041-11-05'], ['124 de 05/11/2041', '2041-11-05'],
    ['124 del 05-11-2041', '2041-11-05'], ['124 del 05.11.2041', '2041-11-05'], ['124 del 05 / 11 / 2041', '2041-11-05'],
    ['124 del 03/04/2041', '2041-04-03'], // 3 de abril, NUNCA 4 de marzo
    ['124 del 13/01/2041', '2041-01-13'], ['124 del 29/02/2044', '2044-02-29'],
  ]) {
    const r = analizarAdicion(adicion({ cdpNuevo: t }), NUM)
    assert.deepEqual(r.campos.cdp, { numero: '124', valor: null, fecha: esp }, t)
    assert.equal(hay(r, 'cdp', 'revisar') || hay(r, 'cdp.fecha', 'revisar'), false, t)
  }
})

test('CDP de la adición: nunca toma el del contrato inicial cuando la adición trae el suyo en números', () => {
  // dos CDP en la cláusula 3 (el inicial en letras y el nuevo en números) y el de la imputación: manda el de la imputación
  const r = analizarAdicion(adicion({ cdpInicial: '123 del 20 de enero de 2041', cdpNuevo: '124 del 05/11/2041' }), NUM)
  assert.deepEqual(r.campos.cdp, { numero: '124', valor: null, fecha: '2041-11-05' })
  assert.equal(r.advertencias.some((a) => a.campo === 'cdp'), false)
  // los dos en números
  assert.deepEqual(cdpDe(adicion({ cdpInicial: '123 del 20/01/2041', cdpNuevo: '124 del 05-11-2041' })), { numero: '124', valor: null, fecha: '2041-11-05' })
  // sin la imputación presupuestal (caso raro, igual que hoy con fechas en letras): la cláusula del valor solo reconoce el CDP que lleva la etiqueta; se toma ese CON el aviso «Revisar», nunca en silencio
  const sinImputacion = adicion({ cdpInicial: '123 del 20/01/2041', cdpNuevo: '124 del 05/11/2041' }).split('\n').filter((l) => !l.startsWith('TERCERO')).join('\n')
  const s = analizarAdicion(sinImputacion, NUM)
  assert.equal(s.campos.cdp.fecha, '2041-01-20')
  assert.ok(hay(s, 'cdp', 'revisar'))
})

test('CDP de la adición: solo el año («124 del 2041») toma el número, deja la fecha vacía y avisa «Revisar»', () => {
  const r = analizarAdicion(adicion({ cdpInicial: '123 del 20/01/2041', cdpNuevo: '124 del 2041' }), NUM)
  assert.deepEqual(r.campos.cdp, { numero: '124', valor: null, fecha: '' }) // no el 123 del contrato inicial
  assert.ok(hay(r, 'cdp.fecha', 'revisar'))
  assert.match(r.advertencias.find((a) => a.campo === 'cdp.fecha').mensaje, /124/)
  // también con el inicial en letras
  assert.equal(cdpDe(adicion({ cdpNuevo: '124 de 2041' })).numero, '124')
})

test('CDP de la adición: fecha imposible (31/02, mes 13, día 0, año raro) deja la fecha vacía con aviso, sin inventar', () => {
  for (const t of ['124 del 31/02/2041', '124 del 05/13/2041', '124 del 00/11/2041', '124 del 29/02/2043', '124 del 05/11/1850', '124 del 31 de febrero de 2041']) {
    const r = analizarAdicion(adicion({ cdpNuevo: t }), NUM)
    assert.equal(r.campos.cdp.numero, '124', t)
    assert.equal(r.campos.cdp.fecha, '', t)
    assert.ok(hay(r, 'cdp.fecha', 'revisar'), t)
  }
})

test('CDP de la adición: si no reconoce ninguno, mantiene el aviso de siempre', () => {
  const r = analizarAdicion(adicion().replace(/TERCERO\.[^\n]*\n/, '').replace(/Certificado de Disponibilidad Presupuestal/g, 'Otro'), NUM)
  assert.equal(r.campos.cdp.numero, '')
  assert.ok(r.advertencias.some((a) => a.campo === 'cdp' && a.nivel === 'revisar' && a.mensaje === 'No se encontró el CDP de la adición (número y fecha).'))
})

test('fecha de suscripción: letras y numérica (día/mes/año), con mayúsculas; las imposibles quedan vacías con el aviso de siempre', () => {
  for (const [t, esp] of [
    ['6 de noviembre de 2041', '2041-11-06'], ['06 DE NOVIEMBRE DE 2041', '2041-11-06'], ['6 de setiembre de 2041', '2041-09-06'],
    ['06/11/2041', '2041-11-06'], ['6/11/2041', '2041-11-06'], ['06-11-2041', '2041-11-06'], ['06.11.2041', '2041-11-06'],
    ['04/10/2041', '2041-10-04'], // 4 de octubre, NUNCA 10 de abril
  ]) {
    const r = analizarAdicion(adicion({ suscripcion: t }), NUM)
    assert.equal(r.campos.fechaSuscripcion, esp, t)
    assert.equal(hay(r, 'fechaSuscripcion', 'info'), false, t)
  }
  for (const t of ['31/02/2041', '06/13/2041', '00/11/2041', '31 de abril de 2041']) {
    const r = analizarAdicion(adicion({ suscripcion: t }), NUM)
    assert.equal(r.campos.fechaSuscripcion, '', t)
    assert.ok(r.advertencias.some((a) => a.campo === 'fechaSuscripcion' && a.mensaje === 'La adición no trae la fecha de suscripción.'), t)
  }
  // sin la etiqueta: el aviso de siempre
  assert.ok(hay(analizarAdicion(adicion(), NUM), 'fechaSuscripcion', 'info'))
})

test('el formato del valor en EE. UU. no cambia y el resto de los datos se lee igual con y sin la opción', () => {
  const t = adicion({ cdpNuevo: '124 del 5 de noviembre de 2041', suscripcion: '6 de noviembre de 2041' })
  const con = analizarAdicion(t, NUM)
  const sin = analizarAdicion(t)
  assert.deepEqual(con, sin) // todo en letras: idéntico
  assert.equal(con.campos.valorAdicion, 2633333)
})

test('ReDoS: texto hostil con muchas fechas y números se analiza en menos de 200 ms con la opción', () => {
  const casos = ['certificado de disponibilidad presupuestal no 1 del '.repeat(4000), `${adicion()}${'12/'.repeat(60000)}`, 'fecha de suscripcion 1 / 1 / '.repeat(8000), `imputacion presupuestal ${'123 del 1/'.repeat(15000)}`, 'imputacion presupuestal certificado de disponibilidad presupuestal 1 del 2041 '.repeat(2500)]
  for (const t of casos) {
    const ini = performance.now()
    analizarAdicion(t.slice(0, 200000), NUM)
    assert.ok(performance.now() - ini < 200, `tardó ${Math.round(performance.now() - ini)} ms`)
  }
})

// ---------- SIN la opción: idéntico a hoy ----------
test('SIN la opción: el lector se comporta exactamente como antes (la fecha numérica no se entiende; solo el año, tampoco)', () => {
  // fecha numérica: el CDP de la imputación no se reconoce y se cae al de siempre (último de la cláusula 3, con su aviso)
  const num = analizarAdicion(adicion({ cdpInicial: '123 del 20 de enero de 2041', cdpNuevo: '124 del 05/11/2041' }))
  assert.deepEqual(num.campos.cdp, { numero: '123', valor: null, fecha: '2041-01-20' })
  assert.ok(hay(num, 'cdp', 'revisar'))
  assert.equal(hay(num, 'cdp.fecha', 'revisar'), false)
  // solo año: igual
  const anio = analizarAdicion(adicion({ cdpInicial: '123 del 20 de enero de 2041', cdpNuevo: '124 del 2041' }))
  assert.equal(anio.campos.cdp.numero, '123')
  // suscripción numérica: no se lee
  const fs = analizarAdicion(adicion({ suscripcion: '06/11/2041' }))
  assert.equal(fs.campos.fechaSuscripcion, '')
  assert.ok(hay(fs, 'fechaSuscripcion', 'info'))
  // en letras: sigue igual, sin avisos nuevos
  const letras = analizarAdicion(adicion({ cdpNuevo: '124 del 05 de septiembre de 2041', suscripcion: '6 de noviembre de 2041' }))
  assert.deepEqual(letras.campos.cdp, { numero: '124', valor: null, fecha: '2041-09-05' })
  assert.equal(letras.campos.fechaSuscripcion, '2041-11-06')
  assert.ok(letras.advertencias.every((a) => a.nivel === 'info'))
  // una fecha en letras imposible: número sin fecha y SIN aviso (como siempre)
  const imposible = analizarAdicion(adicion({ cdpNuevo: '124 del 31 de febrero de 2041' }))
  assert.deepEqual(imposible.campos.cdp, { numero: '124', valor: null, fecha: '' })
  assert.equal(hay(imposible, 'cdp.fecha', 'revisar'), false)
  // opciones raras no la activan
  for (const o of [undefined, null, {}, { fechasNumericas: false }, { fechasNumericas: 'si' }, 5]) assert.equal(analizarAdicion(adicion({ cdpNuevo: '124 del 05/11/2041' }), o).campos.cdp.numero, '123')
})

// ---------- el servidor ----------
let server
let base
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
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
before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, con su guía solo para quien carga adiciones, antes de «primera-apertura» y con el servidor condicionado', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-adiciones-fechas')
  assert.ok(n)
  assert.ok(!n.interna)
  assert.deepEqual(n.requiere, ['contratos-adiciones'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.ok(n.corto.split(' ').length <= 8, n.corto)
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'contratos-adiciones')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 30].id, 'primera-apertura') // «seguridad-ronda-1», «contratos-adiciones-pago-unico» y «contratos-adiciones-rp2-valor» van entre las dos
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivo, 'adiciones-cdp')
  assert.ok(n.pasos[0].ejemplo.etiqueta.startsWith('Ejemplo ilustrativo'))
  const { GUIA } = await import('../shared/guia.js')
  const paso = GUIA.find((m) => m.modulo === 'contratos').pasos.find((p) => p.novedad === 'contratos-adiciones-fechas')
  assert.ok(paso)
  assert.deepEqual(paso.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.equal(paso.objetivo, 'adiciones-cdp')
  assert.ok(fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8').includes('data-guia="adiciones-cdp"'))
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /adicionesFechasActivo\(req\)[\s\S]*fechasOn \? \{ fechasNumericas: true \}/)
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-adiciones-fechas\.test\.js/)
})

test('servidor: con «contratos-adiciones» aprobada pero SIN la novedad nueva, la vista previa lee como siempre; con ella, entiende la fecha numérica; al quitarla, vuelve a lo de antes', async () => {
  await aprobar('contratos-adiciones')
  const entrar = await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })
  const token = entrar.data.token
  const texto = adicion({ cdpInicial: '123 del 20 de enero de 2041', cdpNuevo: '124 del 05/11/2041', suscripcion: '06/11/2041' })
  const analizar = () => call('POST', '/api/contratos/adiciones/analizar', { body: { texto }, token })
  const antes = await analizar()
  assert.equal(antes.status, 200, antes.text)
  assert.deepEqual(antes.data.campos.cdp, { numero: '123', valor: null, fecha: '2041-01-20' }) // como hoy
  assert.equal(antes.data.campos.fechaSuscripcion, '')
  await aprobar('contratos-adiciones-fechas')
  const con = await analizar()
  assert.equal(con.status, 200, con.text)
  assert.deepEqual(con.data.campos.cdp, { numero: '124', valor: null, fecha: '2041-11-05' })
  assert.equal(con.data.campos.fechaSuscripcion, '2041-11-06')
  assert.equal(con.data.advertencias.some((a) => a.campo === 'cdp'), false)
  await aprobar('contratos-adiciones-fechas', false)
  const otra = await analizar()
  assert.deepEqual(otra.data.campos, antes.data.campos)
  assert.deepEqual(otra.data.advertencias, antes.data.advertencias)
})
