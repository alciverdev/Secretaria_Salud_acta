import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { acompanaRp2, analizarAdicion, avisoRp2Valor, avisosServidorVigentes, camposAdicionVacios, proponerValorRp2, verificarAdicion } from '../shared/contratos/index.js'

// NOVEDAD:contratos-adiciones-rp2-valor — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contrato 2026029001): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adiciones-rp2-valor-'))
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

const pesosTxt = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
function textoAdicion(valorAdicion = 2633333) {
  const cdps = '123 del 20 de enero de 2041 con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 y 124 del 05 de septiembre de 2041, con rubro presupuestal 05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20'
  return [
    'SECRETARÍA DE SALUD\nADICIÓN Y PRORROGA\nANEXO ADICIÓN Y PRORROGA No. 1 AL CONTRATO ELECTRÓNICO No. 2026 02 9001 DE\nPRESTACIÓN DE SERVICIOS PROFESIONALES CELEBRADO ENTRE EL DEPARTAMENTO\nDEL CESAR Y PRUEBA UNO PRUEBA DOS,IDENTIFICADO CON CEDULA DE\nCIUDADANÍA No. 1000000001 EXPEDIDA EN VALLEDUPAR.',
    'PROCESO NO. CD-SSA-9999-2026',
    'CONTRATO NO. 2026 02 9001',
    'MODALIDAD DE\nCONTRATACIÓN: CONTRATACIÓN DIRECTA',
    'JUSTIFICACIÓN DE LA\nMODALIDAD: PRESTACIÓN DE SERVICIOS PROFESIONALES',
    'CONTRATANTE: DEPARTAMENTO DEL CESAR',
    'CONTRATISTA: PRUEBA UNO PRUEBA DOS, IDENTIFICADO(A) CON CEDULA DE\nCIUDADANÍA No. 1.000.000.001 EXPEDIDA EN VALLEDUPAR.',
    'OBJETO: PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE INGENIERIA, PARA ASISTIR EN LOS PROCESOS\nDEL COMPONENTE DE SALUD AMBIENTAL DE LA SECRETARÍA DE SALUD DEL DEPARTAMENTO DEL CESAR, VIGENCIA 2026',
    `VALOR INICIAL DEL\nCONTRATO:\nOCHO MILLONES DE PESOS (${pesosTxt(8000000)}) ML`,
    `VALOR ADICIONAL OCHO MILLONES DE PESOS (${pesosTxt(valorAdicion)}) ML.`,
    `VALOR TOTAL DEL\nCONTRATO\nDIEZ MILLONES DE PESOS (${pesosTxt(8000000 + valorAdicion)}) ML.`,
    'PLAZO INICIAL: OCHO (8) MESES.',
    'PLAZO ADICIONAL: DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'PLAZO TOTAL: DIEZ (10) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'Entre los suscritos, PERSONA DE EJEMPLO UNO, identificada con la cédula de ciudadanía No. 1.000.000.099 expedida en Ninguna, en su condición de Secretaria de Salud del Departamento del Cesar, hemos decidido celebrar la presente adición y prorroga al Contrato en mención, previas las siguientes consideraciones:',
    'PRIMERO: PRORROGAR al PLAZO inicial del Contrato DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO y, en consecuencia, MODIFICAR la Cláusula 2 – plazo, la cual quedará así:',
    `SEGUNDO: ADICIONAR al valor inicial del Contrato en la suma de OCHO MILLONES DE PESOS (${pesosTxt(valorAdicion)}) ML, y, en consecuencia, MODIFICAR la Cláusula 3 – Valor del Contrato y Forma de pago, la cual quedará así:`,
    'Cláusula 3 – Valor del Contrato y Forma de pago',
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesosTxt(8000000 + valorAdicion)}) ML, Soportado en el Certificado de Disponibilidad Presupuestal No ${cdps} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesosTxt(1000000)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al Certificado de Disponibilidad Presupuestal .   124 del 05 de septiembre de 2041, con rubro presupuestal  05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 por concepto de talento humano.`,
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].join('\n')
}
const CONT = { numeroDocumento: '1000000001', valorOriginal: 8000000, valorAdiciones: 0, plazoMeses: 8, plazoDias: 0, plazoAdicionalDias: 0, mensualidad: 1000000, cdpNumero: '123', finActual: '2041-10-03', tieneActa: true, numerosAdiciones: [] }
const hay = (adv, campo, nivel) => adv.some((a) => a.campo === campo && a.nivel === nivel)

// ---------- el lector ----------
test('con la opción, el valor del RP 2 que el anexo no trae se llena con el valor de la adición; el número del RP 2 se sigue pidiendo a mano', () => {
  const con = analizarAdicion(textoAdicion(), { rp2Valor: true })
  assert.equal(con.ok, true)
  assert.equal(con.campos.valorAdicion, 2633333)
  assert.equal(con.campos.rp2.valor, 2633333)
  assert.equal(con.campos.rp2.numero, '') // no se inventa
  assert.ok(hay(con.advertencias, 'rp2.numero', 'revisar') === false) // el aviso del número lo da la verificación contra el contrato
  const adv = verificarAdicion(con.campos, CONT, null, {})
  assert.ok(hay(adv, 'rp2.numero', 'revisar'))
  assert.equal(hay(adv, 'rp2.valor', 'revisar'), false) // el valor coincide con el de la adición: sin aviso
})

test('SIN la opción el campo queda vacío, idéntico a hoy', () => {
  const sin = analizarAdicion(textoAdicion())
  assert.equal(sin.campos.rp2.valor, null)
  assert.deepEqual(analizarAdicion(textoAdicion(), { rp2Valor: false }), sin)
  assert.deepEqual(analizarAdicion(textoAdicion(), {}), sin)
  assert.deepEqual(analizarAdicion(textoAdicion(), { fechasNumericas: true }).campos.rp2, { numero: '', valor: null }) // la otra opción no lo toca
  // lo demás que se lee es igual con o sin la opción
  const { campos: a } = analizarAdicion(textoAdicion(), { rp2Valor: true })
  assert.deepEqual({ ...a, rp2: null }, { ...sin.campos, rp2: null })
  assert.deepEqual(analizarAdicion(textoAdicion(), { rp2Valor: true }).advertencias, sin.advertencias)
})

test('si el anexo sí trae el valor del RP 2 se respeta; sin valor de adición no se inventa nada; nunca lanza', () => {
  const traido = { ...camposAdicionVacios(), valorAdicion: 2633333, rp2: { numero: '10027', valor: 5000000 } }
  assert.equal(proponerValorRp2(traido).rp2.valor, 5000000)
  assert.equal(proponerValorRp2({ ...camposAdicionVacios(), valorAdicion: 2633333 }).rp2.valor, 2633333)
  assert.equal(proponerValorRp2(camposAdicionVacios()).rp2.valor, null) // sin valor de adición no hay nada que proponer
  assert.equal(proponerValorRp2({ ...camposAdicionVacios(), valorAdicion: 'mucho' }).rp2.valor, null)
  for (const x of [null, undefined, 5, {}, { rp2: null }]) assert.doesNotThrow(() => proponerValorRp2(x))
})

test('si el valor del RP 2 queda distinto del de la adición (por ejemplo al editarlo) sigue el aviso «Revisar»', () => {
  const base = { ...analizarAdicion(textoAdicion(), { rp2Valor: true }).campos, rp2: { numero: '10027', valor: 2633333 } }
  assert.equal(hay(verificarAdicion(base, CONT, null, {}), 'rp2.valor', 'revisar'), false)
  const editado = verificarAdicion({ ...base, rp2: { numero: '10027', valor: 2000000 } }, CONT, null, {})
  const a = editado.find((x) => x.campo === 'rp2.valor')
  assert.equal(a.nivel, 'revisar')
  assert.match(a.mensaje, /El valor del RP 2 \(\$ 2\.000\.000\) no es el de la adición \(\$ 2\.633\.333\)/)
  // si se corrige el valor de la adición y el del RP 2 acompaña, no hay aviso
  assert.equal(hay(verificarAdicion({ ...base, valorAdicion: 2000000, rp2: { numero: '10027', valor: 2000000 } }, CONT, null, {}), 'rp2.valor', 'revisar'), false)
})

// ---------- registro, guía y pantalla ----------
test('la novedad está registrada: nueva, con su guía solo para quien carga adiciones, justo antes de «primera-apertura» y con la pantalla condicionada', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-adiciones-rp2-valor')
  assert.ok(n && !n.interna)
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'contratos-adiciones-pago-unico')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'contratos-cronograma-saldos') // la siguiente (y después contratos-pagos-marcados) va justo antes de «primera-apertura»
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 24].id, 'primera-apertura')
  assert.deepEqual(n.requiere, ['contratos-adiciones'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.ok(n.corto.split(/\s+/).length <= 8, n.corto)
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivo, 'adiciones-rp2')
  assert.ok(n.pasos[0].ejemplo.etiqueta.startsWith('Ejemplo ilustrativo'))
  const { GUIA, guiaCompleta } = await import('../shared/guia.js')
  const paso = GUIA.find((m) => m.modulo === 'contratos').pasos.find((p) => p.novedad === 'contratos-adiciones-rp2-valor')
  assert.deepEqual(paso.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.equal(paso.objetivo, 'adiciones-rp2')
  const a = fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8')
  assert.match(a, /data-guia="adiciones-rp2" data-vacio=/)
  assert.match(a, /rp2Auto/)
  assert.match(a, /NOVEDAD:contratos-adiciones-rp2-valor/)
  assert.match(fs.readFileSync('server/src/routes/contratos.js', 'utf8'), /rp2On \? \{ rp2Valor: true \}/)
  const ctx = (aprobadas, permisos) => ({ aprobada: (id) => aprobadas.includes(id), permitido: (p) => permisos.includes(p), ruta: () => true })
  const todas = ['guia-por-modulo', 'contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones']
  const titulos = (c) => guiaCompleta(c, 'contratos').map((p) => p.titulo)
  assert.ok(titulos(ctx([...todas, 'contratos-adiciones-rp2-valor'], ['contratos.adiciones'])).includes('Valor del RP 2'))
  assert.ok(!titulos(ctx(todas, ['contratos.adiciones'])).includes('Valor del RP 2'))
  assert.ok(!titulos(ctx([...todas, 'contratos-adiciones-rp2-valor'], ['contratos.ver'])).includes('Valor del RP 2'))
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-adiciones-rp2-valor\.test\.js/)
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

test('servidor: sin la novedad la vista previa es idéntica a la de hoy; con ella el valor del RP 2 viene lleno; al quitarla vuelve a lo de antes', async () => {
  await aprobar('contratos-adiciones')
  const token = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  const analizar = (valor) => call('POST', '/api/contratos/adiciones/analizar', { body: { texto: textoAdicion(valor) }, token })
  const antes = await analizar()
  assert.equal(antes.status, 200, antes.text)
  assert.equal(antes.data.campos.rp2.valor, null)
  assert.equal('rp2ValorAuto' in antes.data, false)
  assert.equal('rp2ValorNovedad' in antes.data, false)
  await aprobar('contratos-adiciones-rp2-valor')
  const con = await analizar()
  assert.equal(con.status, 200, con.text)
  assert.equal(con.data.campos.rp2.valor, 2633333)
  assert.equal(con.data.campos.rp2.numero, '')
  assert.equal(con.data.rp2ValorAuto, true) // se llenó solo
  assert.equal(con.data.rp2ValorNovedad, true)
  assert.deepEqual(con.data.advertencias, antes.data.advertencias) // el llenado no agrega avisos
  assert.equal((await analizar(1500000)).data.campos.rp2.valor, 1500000) // sigue al valor que trae ESTE anexo
  await aprobar('contratos-adiciones-rp2-valor', false)
  const otra = await analizar()
  assert.deepEqual(otra.data.campos, antes.data.campos)
  assert.deepEqual(otra.data.advertencias, antes.data.advertencias)
  assert.equal('rp2ValorAuto' in otra.data, false)
  assert.equal('rp2ValorNovedad' in otra.data, false)
})

// ---------- la pantalla: las funciones REALES que usa Adiciones.tsx ----------
// Un «item» imita lo que guarda la tarjeta: ed (lo editado), tocados, rp2Auto (se llenó solo) y rp2On (novedad aprobada); `corregir` aplica el cambio como lo hace la pantalla.
const nuevoItem = (rp2On, campos, adv) => ({ rp2On, rp2Auto: rp2On && analizarAdicion(textoAdicion(), { rp2Valor: true }).rp2ValorAuto === true && campos.rp2.valor === campos.valorAdicion, ed: { valorAdicion: String(campos.valorAdicion), 'rp2.valor': String(campos.rp2.valor ?? '') }, tocados: [], adv })
const corregir = (it, k, v) => ({ ...it, ed: { ...it.ed, [k]: v, ...(acompanaRp2(it, k) ? { 'rp2.valor': v } : {}) }, tocados: [...it.tocados, k.split('.')[0], k] })
/** Los avisos de RP 2 que ve la persona: el local y los del servidor que siguen vigentes (como arma avisosDe). */
const avisosRp2 = (it) => {
  const local = avisoRp2Valor({ rp2On: it.rp2On, valorAdicion: Number(it.ed.valorAdicion), valorRp2: it.ed['rp2.valor'] === '' ? null : Number(it.ed['rp2.valor']) })
  return [...(local ? [local] : []), ...avisosServidorVigentes(it.adv, { tocados: it.tocados, rp2On: it.rp2On })].filter((a) => a.campo === 'rp2.valor')
}

test('(a) anexo sin valor de RP 2: se llena solo, sigue a la adición al corregirla y deja de seguirla cuando se edita a mano', () => {
  const lector = analizarAdicion(textoAdicion(), { rp2Valor: true })
  assert.equal(lector.rp2ValorAuto, true)
  let it = nuevoItem(true, lector.campos, verificarAdicion(lector.campos, CONT, null, {}))
  assert.equal(it.rp2Auto, true)
  assert.equal(it.ed['rp2.valor'], '2633333')
  assert.equal(avisosRp2(it).length, 0)
  it = corregir(it, 'valorAdicion', '2000000')
  assert.equal(it.ed['rp2.valor'], '2000000') // la sigue
  assert.equal(avisosRp2(it).length, 0)
  it = corregir(it, 'rp2.valor', '1500000') // se edita a mano
  assert.equal(avisosRp2(it).length, 1) // ahora difiere: «Revisar»
  it = corregir(it, 'valorAdicion', '2200000')
  assert.equal(it.ed['rp2.valor'], '1500000') // ya no la sigue
  assert.equal(avisosRp2(it).length, 1)
})

test('(b) anexo con un RP 2 distinto: corregir la adición no lo cambia y sale UN solo «Revisar», sin duplicado del servidor', () => {
  const campos = { ...analizarAdicion(textoAdicion(), { rp2Valor: true }).campos, rp2: { numero: '10027', valor: 5000000 } } // lo que trae el anexo
  const servidor = verificarAdicion(campos, CONT, null, {})
  assert.equal(servidor.filter((a) => a.campo === 'rp2.valor').length, 1) // el servidor también avisa
  let it = nuevoItem(true, campos, servidor)
  assert.equal(it.rp2Auto, false) // no se llenó solo
  assert.equal(avisosRp2(it).length, 1) // uno solo (el local; el del servidor se omite)
  it = corregir(it, 'valorAdicion', '2000000')
  assert.equal(it.ed['rp2.valor'], '5000000') // se respeta el del anexo
  const av = avisosRp2(it)
  assert.equal(av.length, 1)
  assert.equal(av[0].nivel, 'revisar')
  assert.ok(av[0].mensaje.includes('5.000.000') && av[0].mensaje.includes('2.000.000'))
  // si la adición vuelve a valer lo que dice el RP 2, el aviso desaparece
  assert.equal(avisosRp2(corregir(it, 'valorAdicion', '5000000')).length, 0)
})

test('(c) sin la novedad: ningún aviso local de RP 2, nunca acompaña y el filtro del servidor es el de hoy', () => {
  const campos = { ...analizarAdicion(textoAdicion()).campos, rp2: { numero: '10027', valor: 5000000 } }
  const servidor = verificarAdicion(campos, CONT, null, {})
  assert.equal(avisoRp2Valor({ rp2On: false, valorAdicion: 2633333, valorRp2: 5000000 }), null)
  assert.equal(avisoRp2Valor({ valorAdicion: 2633333, valorRp2: 5000000 }), null)
  assert.equal(acompanaRp2({ rp2Auto: undefined, tocados: [] }, 'valorAdicion'), false)
  let it = nuevoItem(false, campos, servidor)
  assert.equal(it.rp2Auto, false)
  assert.equal(avisosRp2(it).length, 1) // solo el del servidor, como hoy
  it = corregir(it, 'valorAdicion', '2000000')
  assert.equal(it.ed['rp2.valor'], '5000000')
  assert.equal(avisosRp2(it).length, 1) // sin la novedad el aviso del servidor se queda mientras no se toque el RP 2 (como hoy)
  // el filtro es el de siempre: lo tocado y el cálculo viejo se ocultan, lo demás queda
  const adv = [{ campo: 'cdp', nivel: 'revisar', mensaje: 'a' }, { campo: 'cronograma', nivel: 'error', mensaje: 'b' }, { campo: 'plazoMeses', nivel: 'error', mensaje: 'c' }, { campo: 'rp2.valor', nivel: 'revisar', mensaje: 'd' }]
  assert.deepEqual(avisosServidorVigentes(adv, { tocados: [] }).map((a) => a.campo), ['cdp', 'cronograma', 'plazoMeses', 'rp2.valor'])
  assert.deepEqual(avisosServidorVigentes(adv, { tocados: ['valorAdicion'] }).map((a) => a.campo), ['cdp', 'plazoMeses', 'rp2.valor'])
  assert.deepEqual(avisosServidorVigentes(adv, { tocados: ['plazoMeses', 'cdp'] }).map((a) => a.campo), ['rp2.valor'])
  assert.deepEqual(avisosServidorVigentes(adv, { tocados: [], rp2On: true }).map((a) => a.campo), ['cdp', 'cronograma', 'plazoMeses']) // con la novedad, el de RP 2 es el local
})

test('la pantalla usa esas funciones y marca rp2Auto / rp2On con el dato del servidor', () => {
  const a = fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8')
  for (const f of ['acompanaRp2(x, k)', 'avisoRp2Valor({ rp2On: it.rp2On', 'avisosServidorVigentes(it.adv, { tocados: it.tocados, rp2On: it.rp2On })', 'rp2Auto: a.rp2ValorAuto === true, rp2On: a.rp2ValorNovedad === true']) assert.ok(a.includes(f), f)
})
