import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarContrato, dineroAPesos, fechaDeTexto, limpiarCorreo, palabrasANumero, parsearPlazo, resolverComponente, separarNombre, textoDePaginas, validarFicha } from '../shared/contratos/index.js'

// NOVEDAD:contratos-carga — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédula 1000000001…): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-contratos-'))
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

// ---------- un contrato inventado con la estructura real (líneas al estilo pdfjs, cabecera repetida en cada página) ----------
const CABECERA = (n) => `SECRETARÍA DE SALUD
PROCESO: CD-SSA-9999-2026
Anexo al Contrato Electrónico
ANEXO AL CONTRATO ELECTRÓNICO No 2026 02 9001 DE PRESTACIÓN DE SERVICIOS
PROFESIONALES CELEBRADO ENTRE EL DEPARTAMENTO DEL CESAR Y PRUEBA UNO PRUEBA DOS, IDENTIFICADO CON CEDULA DE CIUDADANÍA N° 1.000.000.001 de
CODAZZI
Página ${n} de 3
`
function contrato({ numero = '2026 02 9001', cedula = '1.000.000.001', nombre = 'PRUEBA UNO PRUEBA DOS', correo = 'prueba.uno@@ejemplo.test', componente = 'SALUD AMBIENTAL', direccion = 'Calle 1 #2-3 Valledupar', expedida = 'CODAZZI', obligaciones = 3 } = {}) {
  const obl = Array.from({ length: obligaciones }, (_, i) => `${i + 1}. Apoyar la actividad inventada número ${i + 1} de la dimensión ${componente.toLowerCase()} con\nplena autonomía y de manera oportuna.`).join('\n')
  return `${CABECERA(1)}Proceso No.
CD-SSA-9999-2026
Contrato  No.
${numero}
Modalidad de Contratación:
CONTRATACIÓN DIRECTA
Justificación de la Modalidad:
SERVICIOS PROFESIONALES Y DE APOYO A LA GESTIÓN
Tipo de contrato:
PRESTACIÓN DE SERVICIOS PROFESIONALES
Entidad Contratante:
DEPARTAMENTO DEL CESAR
NIT:
800.000.000-1
Valor Total del Contrato:
OCHO MILLONES DE PESOS ($8.000.000,00) M/CTE
Plazo:
OCHO (08) MESES
Entre los suscritos, UNA PERSONA INVENTADA, identificada con la Cédula de Ciudadanía No.
2.000.000.002 expedida en Bucaramanga, en su condición de Secretaria de Salud, quien en
adelante se denominará EL DEPARTAMENTO, por una parte, y por la otra, ${nombre}, IDENTIFICADO CON
CEDULA DE CIUDADANÍA N° ${cedula} de ${expedida}, quien en adelante se denominará EL
CONTRATISTA, hemos acordado celebrar un Contrato de PRESTACIÓN DE SERVICIOS:
Cláusula 1 – Objeto del Contrato
PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA DEL CONOCIMIENTO DE
INGENIERIA, NUCLEO BASICO DEL CONOCIMIENTO DE INGENIERIA DE SISTEMAS, PARA
ASISTIR EN LOS PROCESOS DEL COMPONENTE DE ${componente} DE LA SECRETARÍA DE
SALUD DEL DEPARTAMENTO DEL CESAR, VIGENCIA 2026
Cláusula 2 – Plazo
El plazo de ejecución del contrato será de OCHO (08) MESES, contados a partir del acta de inicio.
Cláusula 3 – Valor del Contrato y Forma de pago
El presupuesto oficial estimado del presente contrato asciende a la suma de OCHO MILLONES DE
PESOS ($8.000.000) M/CTE. soportado en el Certificado de Disponibilidad Presupuestal N.º 123 del 15 de ENERO de 2026, con rubro presupuestal de 01-
2.3.4.5.6-7.8.9.10-20. por concepto de talento humano.
EL DEPARTAMENTO pagará el valor del Contrato de la siguiente forma: MENSUALIDADES
CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS ($1.000.000 M/CTE). por mes de prestación de servicio.
PARAGRAFO PRIMERO: Para establecer la proporción, el valor de la mensualidad se dividirá
por Treinta (30) días y se multiplicará por los días calendario.
${CABECERA(2)}Cláusula 4 - Lugar de Ejecución
El lugar de ejecución del contrato será en el municipio de Valledupar, y excepcionalmente cualquier otro.
Cláusula 5 – Obligaciones de las partes
5.1. Obligaciones del Contratista:
5.1.1. Obligaciones Generales:
1. Cumplir con el objeto del contrato.
2. Presentar informes.
5.1.2. Obligaciones Específicas:
Serán obligaciones específicas del contratista el apoyo oportuno en las siguientes actividades:
${obl.split('\n').slice(0, 2).join('\n')}
${CABECERA(3)}${obl.split('\n').slice(2).join('\n')}
5.2. Obligaciones de El Departamento: El Departamento del Cesar, se obliga a:
Velar por cumplimiento de todas las cláusulas contractuales.
Cláusula 21 - Notificaciones
Los avisos y notificaciones constarán por escrito:
I
Por parte de El
Departamento
Dirección: Calle 16 # 12 – 120 Edificio inventado en la Ciudad de Valledupar – Cesar.
Correo
electrónico:
oficina@ejemplo.test
Teléfono: 5885602 Ext 5201
II
A El Contratista
Dirección: ${direccion}
Teléfono: 300 000 0001
Correo electrónico ${correo}
Usuario SECOP: PruebaUno1
`
}
const planoUnaLinea = (t) => t.replace(/\n/g, ' ').replace(/ {2}/g, '  ')

// ---------- el analizador ----------
test('el analizador lee un contrato con saltos de línea al estilo pdfjs: cada dato separado', () => {
  const r = analizarContrato(contrato())
  assert.equal(r.ok, true)
  assert.equal(r.ilegible, false)
  const c = r.campos
  assert.equal(c.numeroContrato, '2026029001')
  assert.equal(c.numeroProceso, 'CD-SSA-9999-2026')
  assert.equal(c.modalidad, 'CONTRATACIÓN DIRECTA')
  assert.equal(c.tipo, 'PRESTACIÓN DE SERVICIOS PROFESIONALES')
  assert.equal(c.entidad, 'DEPARTAMENTO DEL CESAR')
  assert.equal(c.numeroDocumento, '1000000001') // venía con puntos
  assert.equal(c.tipoDocumento, 'CC')
  assert.equal(c.lugarExpedicion, 'Agustín Codazzi') // «CODAZZI» → nombre completo
  assert.equal(c.nombres, 'Prueba Uno')
  assert.equal(c.apellidos, 'Prueba Dos')
  assert.equal(c.correo, 'prueba.uno@ejemplo.test') // dos arrobas → una
  assert.equal(c.direccion, 'Calle 1 #2-3')
  assert.equal(c.ciudad, 'Valledupar') // venía pegada a la dirección
  assert.equal(c.telefono, '3000000001')
  assert.equal(c.usuarioSecop, 'PruebaUno1')
  assert.match(c.objeto, /^PRESTACIÓN DE SERVICIOS PROFESIONALES, EN EL AREA/)
  assert.match(c.objeto, /VIGENCIA 2026$/)
  assert.equal(c.areaConocimiento, 'INGENIERIA')
  assert.equal(c.nucleoBasico, 'INGENIERIA DE SISTEMAS')
  assert.equal(c.componenteTexto, 'SALUD AMBIENTAL')
  assert.equal(c.vigencia, '2026')
  assert.equal(c.plazoMeses, 8)
  assert.equal(c.plazoDias, 0)
  assert.equal(c.lugarEjecucion, 'Valledupar')
  assert.equal(c.valorTotal, 8000000)
  assert.equal(c.mensualidad, 1000000)
  assert.equal(c.baseFraccion, 30)
  assert.equal(c.formaPago, 'MENSUALIDADES CUMPLIDAS')
  assert.equal(c.cdpNumero, '123')
  assert.equal(c.cdpFecha, '2026-01-15')
  assert.equal(c.rubro, '01-2.3.4.5.6-7.8.9.10-20')
  assert.equal(c.concepto, 'talento humano')
  // las obligaciones específicas (no las generales), una por fila, aunque crucen una página con su cabecera repetida
  assert.equal(c.obligaciones.length, 3)
  assert.ok(c.obligaciones.every((o) => !/SECRETARÍA|Página|PROCESO/.test(o)), JSON.stringify(c.obligaciones))
  assert.match(c.obligaciones[2], /número 3/)
  // las fechas de inicio y fin NO se inventan
  assert.equal('fechaInicio' in c, false)
  assert.equal('fechaFin' in c, false)
  // las erratas quedan avisadas
  const campos = r.advertencias.map((a) => `${a.campo}:${a.nivel}`)
  assert.ok(campos.includes('nombres:revisar'))
  assert.ok(campos.includes('correo:revisar'))
  assert.ok(campos.includes('ciudad:revisar'))
  assert.ok(campos.includes('numeroDocumento:info'))
  assert.equal(r.advertencias.filter((a) => a.nivel === 'error').length, 0)
})

test('el analizador da lo mismo con todo en una línea, con espacios de más y con espacios raros', () => {
  const a = analizarContrato(contrato())
  const b = analizarContrato(planoUnaLinea(contrato()).replace(/ /g, '  ').replace(/Cláusula/g, 'Cláusula '))
  const c = analizarContrato(contrato().replace(/ /g, String.fromCharCode(160)))
  assert.deepEqual(b.campos, a.campos)
  assert.deepEqual(c.campos, a.campos)
})

test('nombres: de 2, 3 y 4 palabras; con partículas; la cédula con y sin puntos; el correo con dos arrobas', () => {
  assert.deepEqual(separarNombre('PRUEBA UNO'), { nombres: 'Prueba', apellidos: 'Uno', revisar: true })
  assert.deepEqual(separarNombre('PRUEBA UNO DOS'), { nombres: 'Prueba', apellidos: 'Uno Dos', revisar: true })
  assert.deepEqual(separarNombre('PRUEBA UNO PRUEBA DOS'), { nombres: 'Prueba Uno', apellidos: 'Prueba Dos', revisar: true })
  assert.deepEqual(separarNombre('MARIA PRUEBA DE LA CRUZ SUAREZ'), { nombres: 'Maria Prueba', apellidos: 'De la Cruz Suarez', revisar: true })
  assert.equal(analizarContrato(contrato({ nombre: 'PRUEBA UNO' })).campos.apellidos, 'Uno')
  assert.equal(analizarContrato(contrato({ cedula: '1000000001' })).campos.numeroDocumento, '1000000001')
  assert.equal(analizarContrato(contrato({ cedula: '1000000001' })).advertencias.some((a) => a.campo === 'numeroDocumento'), false)
  assert.equal(limpiarCorreo('a@@b.test').correo, 'a@b.test')
  assert.equal(limpiarCorreo('a@@b.test').corregido, true)
  assert.equal(limpiarCorreo('sin-arroba').correo, '')
  // «Agustín Codazzi» ya completo: sin aviso de abreviado
  assert.equal(analizarContrato(contrato({ expedida: 'Agustín Codazzi' })).campos.lugarExpedicion, 'Agustín Codazzi')
  // un correo inválido no se guarda, se avisa
  const mal = analizarContrato(contrato({ correo: 'no-es-un-correo' }))
  assert.equal(mal.campos.correo, '')
  assert.ok(mal.advertencias.some((a) => a.campo === 'correo'))
})

test('utilidades: dinero, plazo, letras, fechas y componente', () => {
  assert.equal(dineroAPesos('$30.893.408,00'), 30893408)
  assert.equal(dineroAPesos('($3.861.676 M/CTE)'), 3861676)
  assert.equal(dineroAPesos('sin dinero'), null)
  assert.deepEqual(parsearPlazo('OCHO (08) MESES'), { meses: 8, dias: 0 })
  assert.deepEqual(parsearPlazo('CIENTO VEINTE (120) DÍAS'), { meses: 0, dias: 120 })
  assert.deepEqual(parsearPlazo('DOS (2) MESES Y QUINCE (15) DÍAS'), { meses: 2, dias: 15 })
  assert.deepEqual(parsearPlazo('seis meses'), { meses: 6, dias: 0 })
  assert.equal(parsearPlazo('nada'), null)
  assert.equal(palabrasANumero('TREINTA MILLONES OCHOCIENTOS NOVENTA Y TRES MIL CUATROCIENTOS OCHO'), 30893408)
  assert.equal(palabrasANumero('DOS MIL MILLONES'), 2000000000)
  assert.equal(fechaDeTexto('15', 'ENERO', '2026'), '2026-01-15')
  assert.equal(fechaDeTexto('31', 'febrero', '2026'), '')
  const lista = [{ id: 1, nombre: 'Salud Ambiental', sigla: 'SA', activo: true }, { id: 2, nombre: 'Vigilancia en Salud Pública', sigla: 'VSP', activo: true }]
  assert.equal(resolverComponente('SALUD AMBIENTAL', lista).id, 1)
  assert.equal(resolverComponente('SA', lista).id, 1)
  assert.equal(resolverComponente('VIGILANCIA EN SALUD PUBLICA', lista).id, 2)
  assert.equal(resolverComponente('OTRA COSA', lista), null)
  assert.equal(resolverComponente('', lista), null)
  // el texto de pdfjs: sin espacios inventados y con salto donde hay hasEOL
  assert.equal(textoDePaginas([[{ str: 'Con', hasEOL: false }, { str: 'trato', hasEOL: true }, { str: 'Dos', hasEOL: false }], [{ str: 'P2' }]]), 'Contrato\nDos\nP2')
})

test('texto ilegible, partido en letras, que no es un contrato o entradas raras: responde sin lanzar', () => {
  const MENSAJE = 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.'
  for (const t of ['', '   ', 'x', 'abc def', String.fromCharCode(0xfffd).repeat(2000), 'qzx wvk jjh '.repeat(400), String.fromCharCode(0xe000, 0xe001, 0xe002).repeat(500)]) {
    const r = analizarContrato(t)
    assert.equal(r.ok, false)
    assert.equal(r.ilegible, true, `«${t.slice(0, 20)}»`)
    assert.equal(r.motivo, MENSAJE)
  }
  // lectura partida en letras sueltas (como si se unieran los pedazos del PDF con espacios)
  const partido = contrato().replace(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g, (c) => `${c} `)
  const p = analizarContrato(partido)
  assert.equal(p.ok, false)
  assert.equal(p.fragmentado, true)
  // texto legible pero que no es el anexo
  const otro = analizarContrato('El presente documento trata de otra cosa y de los asuntos que el área de la entidad debe revisar para el año, en el cual se indica que la persona debe presentar los informes. '.repeat(10))
  assert.equal(otro.ok, false)
  assert.equal(otro.ilegible, false)
  // nunca lanza
  for (const x of [null, undefined, 42, {}, [], { toString() { throw new Error('no') } }]) assert.doesNotThrow(() => analizarContrato(x))
})

test('ReDoS: 200 KB de basura o de texto hostil se analizan en menos de 200 ms', () => {
  const base = contrato()
  const hostiles = {
    a: 'a'.repeat(200000),
    espacios: ' '.repeat(200000),
    numeradas: '1. '.repeat(66000),
    dinero: '$ '.repeat(100000),
    arrobas: `${'@'.repeat(200000)}`,
    cabeceras: 'SECRETARÍA DE SALUD PROCESO: AB-CD-1-2026 Anexo al Contrato Electrónico '.repeat(2600),
    clausulas: 'Cláusula 1 – Objeto del Contrato Cláusula 2 – Plazo Cláusula 3 – Valor '.repeat(2700),
    porLaOtra: 'por la otra, NOMBRE SIN COMA IDENTIFICADO CON CEDULA '.repeat(4000),
    digitos: '0123456789 '.repeat(18000),
    parentesis: '(((( ) ) ((( '.repeat(14000),
    palabras: `${'de la el en del y los que por para con '.repeat(5000)}`,
    mezcla: `${base}${'Dirección: Teléfono: Correo electrónico '.repeat(4000)}${'5.1.2. Obligaciones Específicas: '.repeat(3000)}`,
    relleno: `${'de la el en del y '.repeat(5000)}${base}${'1. de la 2. el '.repeat(8000)}`,
  }
  for (const [nombre, t] of Object.entries(hostiles)) {
    const ini = performance.now()
    assert.doesNotThrow(() => analizarContrato(t), nombre)
    const ms = performance.now() - ini
    assert.ok(ms < 200, `${nombre}: ${Math.round(ms)} ms`)
  }
  // más de 200 KB: se recorta, no se cuelga
  const ini = performance.now()
  analizarContrato(`${base}${'de '.repeat(400000)}`)
  assert.ok(performance.now() - ini < 200)
})

test('validarFicha: tipos, longitudes y reglas, sin lanzar nunca', () => {
  const buena = { ...analizarContrato(contrato()).campos }
  const v = validarFicha(buena)
  assert.equal(v.ok, true, JSON.stringify(v.errores))
  assert.equal(v.ficha.valorTotal, 8000000)
  const malo = (cambio, campo) => {
    const r = validarFicha({ ...buena, ...cambio })
    assert.equal(r.ok, false, campo)
    assert.ok(r.errores.some((e) => e.campo === campo), `${campo}: ${JSON.stringify(r.errores)}`)
  }
  malo({ numeroContrato: '12' }, 'numeroContrato')
  malo({ numeroDocumento: '12' }, 'numeroDocumento')
  malo({ correo: 'a@@b.test' }, 'correo')
  malo({ valorTotal: -5 }, 'valorTotal')
  malo({ valorTotal: 1.5 }, 'valorTotal')
  malo({ valorTotal: {} }, 'valorTotal')
  malo({ mensualidad: 99999999 }, 'mensualidad')
  malo({ plazoMeses: 0, plazoDias: 0 }, 'plazoMeses')
  malo({ nombres: 'x'.repeat(61) }, 'nombres')
  malo({ nombres: { a: 1 } }, 'nombres')
  malo({ objeto: 'corto' }, 'objeto')
  malo({ obligaciones: 'no es lista' }, 'obligaciones')
  malo({ obligaciones: Array.from({ length: 81 }, () => 'una obligación') }, 'obligaciones')
  malo({ obligaciones: [{ x: 1 }] }, 'obligaciones')
  malo({ cdpFecha: '2026-02-31' }, 'cdpFecha')
  malo({ tipoDocumento: 'XX' }, 'tipoDocumento')
  assert.equal(validarFicha(null).ok, false)
  assert.equal(validarFicha([]).ok, false)
  assert.equal(validarFicha('x').ok, false)
  // la cédula y el número de contrato se normalizan a dígitos
  assert.equal(validarFicha({ ...buena, numeroDocumento: '1.000.000.001', numeroContrato: '2026 02 9001' }).ficha.numeroDocumento, '1000000001')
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
const entrar = async (usuario, clave) => (await call('POST', '/api/session', { body: { usuario, clave } }))
const datos = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
let reiniciarLimites

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  ;({ reiniciarLimites } = await import('../server/src/security.js'))
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('la novedad está registrada: nueva, con su guía, «corto» de máximo 8 palabras, justo antes de «primera-apertura» y con sus requisitos', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-carga')
  assert.ok(n && !n.interna && n.pasos.length === 3)
  for (const p of n.pasos) { assert.ok(p.titulo.split(/s+/).length <= 4); assert.ok(p.texto.split(/s+/).length <= 14) }
  assert.ok(n.corto.split(' ').length <= 8)
  assert.deepEqual(n.requiere, ['usuarios-acceso', 'admin-componente'])
  // otras novedades nuevas (contratos-actas-inicio) se insertan entre ella y «primera-apertura»
  assert.ok(NOVEDADES.indexOf(n) < NOVEDADES.findIndex((x) => x.id === 'primera-apertura'))
  assert.ok(['contratos-actas-inicio', 'primera-apertura'].includes(NOVEDADES[NOVEDADES.indexOf(n) + 1].id))
  assert.equal(novedadAprobada({}, 'contratos-carga'), false)
  // los dos permisos individuales: solo se ofrecen con la novedad
  const { PERMISOS, permisosOfrecidos } = await import('../shared/visitas.js')
  for (const id of ['contratos.cargar', 'contratos.ver']) assert.equal(PERMISOS.find((p) => p.id === id)?.novedad, 'contratos-carga')
  assert.equal(permisosOfrecidos({}).some((p) => p.id.startsWith('contratos.')), false)
  assert.equal(PERMISOS.some((p) => p.id === 'contratos.componente'), false)
})

test('SIN la novedad aprobada: las rutas no existen y nada cambia (ni cuentas, ni permisos, ni respuestas)', async () => {
  await reiniciarLimites()
  const admin = (await entrar('admin', 'Admin-1234')).data.token
  const antes = fs.existsSync(process.env.DATOS_FILE) ? fs.readFileSync(process.env.DATOS_FILE, 'utf8') : ''
  for (const [m, p, body] of [['POST', '/api/contratos/analizar', { texto: contrato() }], ['POST', '/api/contratos/guardar', { filas: [] }], ['GET', '/api/contratos'], ['GET', '/api/contratos/1']]) {
    const r = await call(m, p, { body, token: admin })
    assert.equal(r.status, 403, `${m} ${p}`)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  // aun con un cuerpo enorme responde igual, antes de leerlo
  const grande = await call('POST', '/api/contratos/analizar', { body: { texto: 'x'.repeat(550000) }, token: admin })
  assert.equal(grande.status, 403)
  // los permisos de contratos no se pueden dar
  const u = await call('POST', '/api/usuarios', { body: { usuario: 'persona.sin', nombre: 'Persona Sin Novedad', clave: 'Clave-12345', permisos: ['visitas.registrar'] }, token: admin })
  assert.equal(u.status, 201, u.text)
  assert.equal('acceso' in u.data.usuario, false) // las cuentas de siempre no traen el estado nuevo
  const p = await call('PUT', `/api/usuarios/${u.data.usuario.id}`, { body: { permisos: ['contratos.cargar'] }, token: admin })
  assert.equal(p.status, 400)
  const despues = fs.readFileSync(process.env.DATOS_FILE, 'utf8')
  assert.equal(JSON.parse(despues).contratos, undefined)
  assert.equal(JSON.parse(despues).users.find((x) => x.usuario === 'persona.sin').permisos.includes('contratos.cargar'), false)
  assert.ok(despues.length >= antes.length)
})

const BASE = ['visitas.registrar', 'visitas.ver', 'actas.usar', 'actas.todas', 'evidencias.usar', 'evidencias.todas', 'actas.borrar'] // los permisos de hoy, sin los de contratos
test('SIN la novedad: los permisos del administrador y del de componente (sesión, Usuarios, Permisos) son exactamente los de hoy', async () => {
  await reiniciarLimites()
  await aprobar('admin-componente')
  await aprobar('permisos-modulo')
  const admin = await entrar('admin', 'Admin-1234')
  assert.deepEqual(admin.data.usuario.permisos, ['usuarios.admin', ...BASE])
  const c = (await call('POST', '/api/componentes', { body: { nombre: 'Componente Previo', sigla: 'CP' }, token: admin.data.token })).data.componente
  const ac = await call('POST', '/api/usuarios', { body: { usuario: 'admin.previo', nombre: 'Admin Previo', clave: 'Clave-12345', rol: 'admin-componente', adminComponentes: [c.id] }, token: admin.data.token })
  assert.equal(ac.status, 201, ac.text)
  assert.deepEqual(ac.data.usuario.permisos, ['usuarios.componente', ...BASE])
  const login = await entrar('admin.previo', 'Clave-12345')
  assert.deepEqual(login.data.usuario.permisos, ['usuarios.componente', ...BASE])
  const lista = await call('GET', '/api/usuarios', { token: admin.data.token })
  assert.deepEqual(lista.data.usuarios.find((u) => u.usuario === 'admin.previo').permisos, ['usuarios.componente', ...BASE])
  assert.deepEqual(lista.data.usuarios.find((u) => u.usuario === 'admin').permisos, ['usuarios.admin', ...BASE])
  const pm = await call('GET', '/api/permisos', { token: login.data.token })
  assert.equal(pm.status, 200)
  assert.equal(JSON.stringify(pm.data).includes('contratos'), false)
  assert.equal(JSON.stringify(lista.data).includes('contratos'), false)
})

// preparación con la novedad aprobada: dos componentes, dos administradores de componente y personas
const T = {}
test('preparación: se aprueba la novedad y se crean componentes, administradores y personas', async () => {
  await aprobar('contratos-carga')
  await aprobar('admin-componente-permisos')
  await aprobar('permisos-modulo')
  await aprobar('historial')
  await reiniciarLimites()
  T.admin = (await entrar('admin', 'Admin-1234')).data.token
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.admin })).data.componente
  T.sa = await comp('Salud Ambiental', 'SA')
  T.vs = await comp('Vigilancia en Salud Pública', 'VSP')
  const crear = async (usuario, nombre, extra) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', ...extra }, token: T.admin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  T.adminA = await crear('admin.sa', 'Administrador SA', { rol: 'admin-componente', adminComponentes: [T.sa.id] })
  T.adminB = await crear('admin.vsp', 'Administrador VSP', { rol: 'admin-componente', adminComponentes: [T.vs.id] })
  T.p1 = await crear('persona.sa', 'Persona SA', { componenteId: T.sa.id })
  T.p2 = await crear('persona.vsp', 'Persona VSP', { componenteId: T.vs.id })
  // el general da a cada administrador de componente sus permisos (A: cargar y repartir; B: cargar y ver)
  const dar = (u, permisos) => call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.admin })
  assert.equal((await dar(T.adminA, ['contratos.cargar', 'permisos.componente', 'usuarios.componente', 'historial.componente'])).status, 200)
  assert.equal((await dar(T.adminB, ['contratos.cargar', 'contratos.ver', 'permisos.componente', 'usuarios.componente'])).status, 200)
  T.tA = (await entrar('admin.sa', 'Clave-12345')).data.token
  T.tB = (await entrar('admin.vsp', 'Clave-12345')).data.token
  const pm = await call('GET', '/api/permisos', { token: T.admin })
  assert.ok(pm.data.permisos.some((p) => p.id === 'contratos.cargar') && pm.data.permisos.some((p) => p.id === 'contratos.ver'))
})

test('CON la novedad: el general los tiene implícitos; el administrador de componente solo si se le asignaron', async () => {
  const g = await entrar('admin', 'Admin-1234')
  assert.ok(g.data.usuario.permisos.includes('contratos.cargar') && g.data.usuario.permisos.includes('contratos.ver'))
  // sin asignación explícita (ni siquiera con los permisos por defecto): no los tiene
  const previo = await entrar('admin.previo', 'Clave-12345')
  assert.equal(previo.data.usuario.permisos.some((p) => p.startsWith('contratos.')), false)
  const sinAsignar = await call('POST', '/api/contratos/analizar', { body: { texto: contrato() }, token: previo.data.token })
  assert.equal(sinAsignar.status, 403)
  // con asignación explícita (A y B, de la preparación), sí
  assert.deepEqual(T.tA && (await entrar('admin.sa', 'Clave-12345')).data.usuario.permisos.filter((p) => p.startsWith('contratos.')), ['contratos.cargar'])
  assert.deepEqual((await entrar('admin.vsp', 'Clave-12345')).data.usuario.permisos.filter((p) => p.startsWith('contratos.')).sort(), ['contratos.cargar', 'contratos.ver'])
})

test('los permisos se reparten: general a cualquiera; el de componente solo a su gente y solo los que él tiene', async () => {
  // el administrador de componente A (tiene «cargar», no «ver») da «cargar» a alguien de su componente
  const ok = await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.cargar'] }, token: T.tA })
  assert.equal(ok.status, 200, ok.text)
  assert.ok(ok.data.usuario.permisos.includes('contratos.cargar'))
  // …y a alguien de otro componente: no (para él esa persona ni existe)
  const otro = await call('PUT', `/api/permisos/${T.p2.id}`, { body: { permisos: ['contratos.cargar'] }, token: T.tA })
  assert.ok([403, 404].includes(otro.status), String(otro.status))
  // «ver» no lo tiene: no lo puede dar
  const ver = await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.cargar', 'contratos.ver'] }, token: T.tA })
  assert.equal(ver.status, 403)
  assert.equal(ver.data.code, 'PERMISO_NO_DELEGABLE')
  // tampoco por Usuarios
  const ver2 = await call('PUT', `/api/usuarios/${T.p1.id}`, { body: { permisos: ['contratos.cargar', 'contratos.ver'] }, token: T.tA })
  assert.equal(ver2.status, 403)
  // el administrador general da cualquiera a cualquiera, de cualquier componente
  for (const u of [T.p1, T.p2]) {
    const r = await call('PUT', `/api/permisos/${u.id}`, { body: { permisos: ['contratos.ver'] }, token: T.admin })
    assert.equal(r.status, 200, r.text)
  }
  // B (tiene «ver») sí puede dárselo a su gente
  const b = await call('PUT', `/api/permisos/${T.p2.id}`, { body: { permisos: ['contratos.ver', 'contratos.cargar'] }, token: T.tB })
  assert.equal(b.status, 200, b.text)
  // la persona p1 queda solo con «ver» (para probar el alcance después)
  assert.equal((await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.ver'] }, token: T.admin })).status, 200)
  // un permiso que no existe sigue sin existir
  assert.equal((await call('PUT', `/api/permisos/${T.p1.id}`, { body: { permisos: ['contratos.componente'] }, token: T.admin })).status, 400)
})

test('analizar: no escribe nada, dice el componente y avisa si es de otro; pide permiso', async () => {
  await reiniciarLimites()
  const foto = () => { const d = datos(); return JSON.stringify([d.users.map((u) => [u.id, u.usuario, u.activo, u.permisos]), d.contratos ?? null]) }
  const antes = foto()
  const r = await call('POST', '/api/contratos/analizar', { body: { texto: contrato() }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.data.ok, true)
  assert.equal(r.data.campos.numeroContrato, '2026029001')
  assert.equal(r.data.componente.id, T.sa.id)
  assert.deepEqual(r.data.componentes.map((c) => c.id), [T.sa.id])
  assert.equal(r.data.yaCargado, false)
  assert.equal(r.data.advertencias.some((a) => a.nivel === 'error'), false)
  // el administrador del otro componente: el contrato es de Salud Ambiental → error de componente
  const b = await call('POST', '/api/contratos/analizar', { body: { texto: contrato() }, token: T.tB })
  assert.ok(b.data.advertencias.some((a) => a.campo === 'componenteTexto' && a.nivel === 'error'))
  // el general ve todos los componentes
  const g = await call('POST', '/api/contratos/analizar', { body: { texto: contrato({ componente: 'UN COMPONENTE QUE NO EXISTE' }) }, token: T.admin })
  assert.equal(g.data.componente, null)
  assert.equal(g.data.componentes.length, 3) // SA, VSP y el de la prueba previa
  assert.ok(g.data.advertencias.some((a) => a.campo === 'componenteTexto' && a.nivel === 'revisar'))
  // texto ilegible: el mensaje por fila
  const il = await call('POST', '/api/contratos/analizar', { body: { texto: 'qzx wvk jjh '.repeat(400) }, token: T.admin })
  assert.equal(il.data.ilegible, true)
  assert.match(il.data.motivo, /no se puede leer/)
  // sin texto, texto enorme o sin permiso
  assert.equal((await call('POST', '/api/contratos/analizar', { body: {}, token: T.admin })).status, 400)
  assert.equal((await call('POST', '/api/contratos/analizar', { body: { texto: 'x'.repeat(200001) }, token: T.admin })).status, 413)
  const sinPermiso = await call('POST', '/api/contratos/analizar', { body: { texto: contrato() }, token: (await entrar('persona.sa', 'Clave-12345')).data.token })
  assert.equal(sinPermiso.status, 403) // p1 solo tiene «ver»
  assert.equal((await call('POST', '/api/contratos/analizar', { body: { texto: contrato() } })).status, 401)
  assert.equal(foto(), antes) // no se creó ni cambió nada
})

const fila = (extra = {}, opciones = {}) => ({ ...analizarContrato(contrato(opciones)).campos, componenteId: T.sa.id, ...extra })

test('guardar: crea el contrato y la cuenta pendiente; el login la rechaza; la cédula nunca es la contraseña', async () => {
  await reiniciarLimites()
  const r = await call('POST', '/api/contratos/guardar', { body: { filas: [fila()] }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  const x = r.data.resultados[0]
  assert.equal(x.estado, 'creado', JSON.stringify(x))
  assert.equal(x.cuentaNueva, true)
  assert.equal(x.usuario, '1000000001')
  assert.equal(x.componenteId, T.sa.id)
  const d = datos()
  const u = d.users.find((y) => y.usuario === '1000000001')
  assert.equal(u.activo, false)
  assert.equal(u.acceso, 'pendiente')
  assert.equal(u.rol, 'usuario')
  assert.equal(u.componente_id, T.sa.id)
  assert.deepEqual(u.permisos, [])
  assert.equal(u.nombre, 'Prueba Uno Prueba Dos')
  assert.equal(u.email ?? null, null) // sin correo en la cuenta
  const c = d.contratos[0]
  assert.equal(c.numero, '2026029001')
  assert.equal(c.cargado_por, T.adminA.id)
  assert.equal(c.ficha.valorTotal, 8000000)
  assert.equal(c.obligaciones.length, 3)
  assert.equal(c.ficha.fechaInicio, undefined)
  // el login: ni con la cédula ni con nada; nadie la conoce
  await reiniciarLimites()
  for (const clave of ['1000000001', '1.000.000.001', 'Clave-12345', 'Prueba-12345']) {
    const l = await entrar('1000000001', clave)
    assert.ok(l.status === 401 || l.status === 403, `${clave}: ${l.status}`)
    assert.equal(l.data.token, undefined)
  }
  // se ve como pendiente en la lista de Usuarios del general
  const lista = await call('GET', '/api/usuarios', { token: T.admin })
  const pend = lista.data.usuarios.find((y) => y.usuario === '1000000001')
  assert.equal(pend.activo, false)
  assert.equal(pend.acceso, 'pendiente')
})

test('guardar es idempotente: reenviar o enviar dos veces a la vez no duplica; la cédula repetida suma el contrato a la misma cuenta', async () => {
  await reiniciarLimites()
  const otra = await call('POST', '/api/contratos/guardar', { body: { filas: [fila()] }, token: T.tA })
  assert.equal(otra.data.resultados[0].estado, 'ya-existia')
  assert.ok(otra.data.resultados[0].contratoId)
  // dos envíos a la vez de un contrato nuevo: uno lo crea y el otro lo encuentra
  const nuevo = fila({ numeroContrato: '2026029002', numeroDocumento: '1000000002' })
  const [a, b] = await Promise.all([call('POST', '/api/contratos/guardar', { body: { filas: [nuevo] }, token: T.tA }), call('POST', '/api/contratos/guardar', { body: { filas: [nuevo] }, token: T.tA })])
  assert.deepEqual([a.data.resultados[0].estado, b.data.resultados[0].estado].sort(), ['creado', 'ya-existia'])
  // la misma fila dos veces en un mismo envío
  const dup = fila({ numeroContrato: '2026029003', numeroDocumento: '1000000003' })
  const c = await call('POST', '/api/contratos/guardar', { body: { filas: [dup, dup] }, token: T.tA })
  assert.deepEqual(c.data.resultados.map((x) => x.estado), ['creado', 'ya-existia'])
  // la misma cédula con otro contrato: no crea otra cuenta, agrega el contrato
  const mas = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029004' })] }, token: T.tA })
  assert.equal(mas.data.resultados[0].estado, 'creado')
  assert.equal(mas.data.resultados[0].cuentaNueva, false)
  const d = datos()
  assert.equal(d.users.filter((u) => u.usuario === '1000000001').length, 1)
  assert.equal(d.contratos.filter((x) => x.user_id === d.users.find((u) => u.usuario === '1000000001').id).length, 2)
  assert.equal(new Set(d.contratos.map((x) => x.numero)).size, d.contratos.length)
})

test('guardar revalida todo en el servidor: errores por fila con su motivo en español; máximo 5 filas; permisos y componente', async () => {
  await reiniciarLimites()
  const filas = [
    fila({ numeroContrato: '12', numeroDocumento: '1000000010' }), // número corto
    fila({ numeroContrato: '2026029011', numeroDocumento: '1000000011', correo: 'a@@b.test' }), // correo mal
    fila({ numeroContrato: '2026029012', numeroDocumento: '1000000012', valorTotal: '8000000.5' }), // valor mal
    fila({ numeroContrato: '2026029013', numeroDocumento: '1000000013', nombres: ['x'] }), // tipo mal
    fila({ numeroContrato: '2026029014', numeroDocumento: '1000000014', componenteId: T.vs.id }), // componente que no es el suyo
  ]
  const r = await call('POST', '/api/contratos/guardar', { body: { filas }, token: T.tA })
  assert.equal(r.status, 200, r.text)
  for (const x of r.data.resultados) {
    assert.equal(x.estado, 'error', JSON.stringify(x))
    assert.ok(x.motivo && /[a-záéíóú]/i.test(x.motivo))
  }
  assert.equal(datos().contratos.some((c) => ['12', '2026029011', '2026029012', '2026029013', '2026029014'].includes(c.numero)), false)
  // más de 5 filas, sin filas o sin lista
  assert.equal((await call('POST', '/api/contratos/guardar', { body: { filas: Array.from({ length: 6 }, (_, i) => fila({ numeroContrato: `20260291${i}0` })) }, token: T.admin })).status, 400)
  assert.equal((await call('POST', '/api/contratos/guardar', { body: { filas: [] }, token: T.admin })).status, 400)
  assert.equal((await call('POST', '/api/contratos/guardar', { body: {}, token: T.admin })).status, 400)
  // una fila que no es un objeto
  assert.equal((await call('POST', '/api/contratos/guardar', { body: { filas: [7] }, token: T.admin })).data.resultados[0].estado, 'error')
  // el administrador del OTRO componente: no puede cargar un contrato de Salud Ambiental, ni diciendo que es suyo
  const b1 = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029020', numeroDocumento: '1000000020' })] }, token: T.tB })
  assert.equal(b1.data.resultados[0].estado, 'error')
  const b2 = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029021', numeroDocumento: '1000000021', componenteId: T.vs.id })] }, token: T.tB })
  assert.equal(b2.data.resultados[0].estado, 'error') // el objeto dice Salud Ambiental
  assert.match(b2.data.resultados[0].motivo, /otro componente/)
  // sí puede con un contrato de su componente
  const ok = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029022', numeroDocumento: '1000000022', componenteId: T.vs.id, componenteTexto: 'VIGILANCIA EN SALUD PUBLICA' })] }, token: T.tB })
  assert.equal(ok.data.resultados[0].estado, 'creado', JSON.stringify(ok.data))
  // la cédula de una cuenta de OTRO componente: el administrador de A no puede sumarle contratos
  const ajena = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029023', numeroDocumento: '1000000022' })] }, token: T.tA })
  assert.equal(ajena.data.resultados[0].estado, 'error')
  assert.match(ajena.data.resultados[0].motivo, /fuera de tu componente/)
  // una cédula que es de un administrador (usuario existente que no es contratista)
  const adm = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029024', numeroDocumento: '1000000024' })] }, token: T.admin })
  assert.equal(adm.data.resultados[0].estado, 'creado')
  // el general puede dejarlo «sin componente»
  const sin = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029025', numeroDocumento: '1000000025', componenteId: null })] }, token: T.admin })
  assert.equal(sin.data.resultados[0].estado, 'creado')
  assert.equal(sin.data.resultados[0].componenteId, null)
  // sin permiso: p1 solo tiene «ver»; y sin sesión
  const t1 = (await entrar('persona.sa', 'Clave-12345')).data.token
  assert.equal((await call('POST', '/api/contratos/guardar', { body: { filas: [fila()] }, token: t1 })).status, 403)
  assert.equal((await call('POST', '/api/contratos/guardar', { body: { filas: [fila()] } })).status, 401)
})

test('el Historial solo dice «Cargó el contrato N»: sin montos, cédulas, correos, teléfonos ni direcciones', async () => {
  await new Promise((ok) => setTimeout(ok, 300))
  const mov = (datos().historial ?? []).filter((m) => m.modulo === 'Contratos')
  assert.ok(mov.length >= 4)
  assert.ok(mov.every((m) => /^Cargó el contrato \d+$/.test(m.accion)))
  const texto = JSON.stringify(mov)
  for (const prohibido of ['1000000001', '1.000.000.001', '8000000', '1000000', 'ejemplo.test', '3000000001', 'Calle 1', 'Prueba Uno', 'Prueba Dos']) assert.equal(texto.includes(prohibido), false, prohibido)
  // y nada del cuerpo de guardar ni de analizar se guardó en ningún otro movimiento
  // (los intentos de entrada de la propia persona, módulo «Sesión», son del login de siempre y no de los contratos)
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión'))
  for (const prohibido of ['1000000001', '8000000', 'ejemplo.test', 'Calle 1']) assert.equal(todo.includes(prohibido), false, prohibido)
  // el administrador de su componente lo ve en el Historial (filtro «Contratos»)
  const h = await call('GET', '/api/historial?modulo=Contratos', { token: T.tA })
  assert.equal(h.status, 200)
  assert.ok(h.data.modulos.includes('Contratos'))
  assert.ok(h.data.movimientos.length >= 1)
  assert.ok(h.data.movimientos.every((m) => m.modulo === 'Contratos'))
})

test('lista y ficha: el general ve todo; «ver» solo su componente; «cargar» lo que cargó; la persona su propia ficha', async () => {
  await reiniciarLimites()
  const lista = async (t) => (await call('GET', '/api/contratos', { token: t })).data
  const g = await lista(T.admin)
  assert.ok(g.contratos.length >= 6)
  assert.equal(g.general, true)
  assert.equal(g.contratos.find((c) => c.numeroContrato === '2026029001').valorTotal, 8000000)
  assert.equal(g.contratos.find((c) => c.numeroContrato === '2026029001').cuenta, 'pendiente')
  // A (cargar, sin ver): solo lo que cargó, de su componente
  const a = await lista(T.tA)
  assert.ok(a.contratos.length >= 4 && a.contratos.every((c) => c.componenteId === T.sa.id))
  assert.equal(a.puedeCargar, true)
  assert.equal(a.puedeVer, false)
  // B (cargar y ver): lo de Vigilancia, nunca lo de Salud Ambiental
  const b = await lista(T.tB)
  assert.ok(b.contratos.length >= 1 && b.contratos.every((c) => c.componenteId === T.vs.id))
  // p1 (ver, de Salud Ambiental): ve todos los de su componente, no los de otro
  const t1 = (await entrar('persona.sa', 'Clave-12345')).data.token
  const p1 = await lista(t1)
  assert.equal(p1.contratos.length, g.contratos.filter((c) => c.componenteId === T.sa.id).length)
  assert.ok(p1.contratos.every((c) => c.componenteId === T.sa.id))
  assert.equal(p1.puedeCargar, false)
  const delOtro = g.contratos.find((c) => c.componenteId === T.vs.id)
  const delMio = g.contratos.find((c) => c.numeroContrato === '2026029001')
  assert.equal((await call('GET', `/api/contratos/${delMio.id}`, { token: t1 })).status, 200)
  assert.equal((await call('GET', `/api/contratos/${delOtro.id}`, { token: t1 })).status, 404)
  // ficha completa con sus obligaciones
  const f = await call('GET', `/api/contratos/${delMio.id}`, { token: T.admin })
  assert.equal(f.data.contrato.ficha.obligaciones.length, 3)
  assert.equal(f.data.contrato.ficha.mensualidad, 1000000)
  assert.equal(f.data.contrato.usuario, '1000000001')
  // A no ve lo de otro componente por id; B sí ve lo suyo
  assert.equal((await call('GET', `/api/contratos/${delOtro.id}`, { token: T.tA })).status, 404)
  assert.equal((await call('GET', `/api/contratos/${delOtro.id}`, { token: T.tB })).status, 200)
  assert.equal((await call('GET', `/api/contratos/${delMio.id}`, { token: T.tB })).status, 404)
  assert.equal((await call('GET', '/api/contratos/abc', { token: T.admin })).status, 404)
  assert.equal((await call('GET', '/api/contratos/99999', { token: T.admin })).status, 404)
  // la persona (propietaria) ve SU ficha sin permiso especial: se le activa la cuenta con una contraseña puesta por el administrador
  const prop = datos().users.find((u) => u.usuario === '1000000001')
  assert.equal((await call('PUT', `/api/usuarios/${prop.id}`, { body: { activo: true, clave: 'Clave-98765' }, token: T.admin })).status, 200)
  const tp = (await entrar('1000000001', 'Clave-98765')).data.token
  assert.ok(tp)
  const mia = await call('GET', `/api/contratos/${delMio.id}`, { token: tp })
  assert.equal(mia.status, 200)
  assert.equal(mia.data.contrato.propio, true)
  assert.equal((await call('GET', `/api/contratos/${delOtro.id}`, { token: tp })).status, 404)
  assert.equal((await call('GET', '/api/contratos', { token: tp })).data.contratos.every((c) => c.numeroDocumento === '1000000001'), true)
  assert.equal((await call('POST', '/api/contratos/analizar', { body: { texto: contrato() }, token: tp })).status, 403)
})

test('con «Historial: detalle completo» aprobado, cargar un contrato sigue sin guardar datos sensibles', async () => {
  await aprobar('historial-detalle-completo')
  await reiniciarLimites()
  const r = await call('POST', '/api/contratos/guardar', { body: { filas: [fila({ numeroContrato: '2026029030', numeroDocumento: '1000000030' })] }, token: T.admin })
  assert.equal(r.data.resultados[0].estado, 'creado', JSON.stringify(r.data))
  await new Promise((ok) => setTimeout(ok, 300))
  const todo = JSON.stringify((datos().historial ?? []).filter((m) => m.modulo !== 'Sesión' && m.modulo !== 'Usuarios'))
  for (const prohibido of ['1000000030', '8000000', 'ejemplo.test', 'Calle 1', 'Prueba Uno']) assert.equal(todo.includes(prohibido), false, prohibido)
})
