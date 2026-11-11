import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { formulario } from '../shared/formularios/index.js'
import { MAX_DESTINATARIOS, motivoInvalido, quitarParaEditar, resolverEnvio, separarDirecciones, sinRepetidas } from '../shared/destinatarios.js'

// «acta-correo-varios»: el acta finalizada se envía a varios correos (como el «Para» de Gmail), un correo por destinatario.
// Sin la novedad, todo igual que hoy (un solo correo). Los correos se simulan en un archivo temporal: nunca se envía uno real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-varios-'))
const CORREOS = path.join(dir, 'correos.json')
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  INTENTOS_FILE: path.join(dir, 'intentos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: CORREOS,
  DATABASE_URL: '',
})
delete process.env.CORREO_SIMULADO_FALLA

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
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const correos = () => {
  try {
    return JSON.parse(fs.readFileSync(CORREOS, 'utf8'))
  } catch {
    return []
  }
}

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

let ana
let idAna
let acta
const preparacion = formulario('inspeccion-preparacion')
const datosPrep = (base) => ({
  ...base,
  ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Restaurante', nit: '900.123.456-7', inscripcion: 'INS-1', nombreComercial: 'Asadero El Fogón', direccion: 'Cra 9 # 5-10', municipio: 'Valledupar',
  representante: 'Ana', representanteDocTipo: 'C.C.', representanteDoc: '49111222', direccionNotificacion: 'Cra 9', municipioNotificacion: 'Valledupar', horario: 'L-S', trabajadores: '5',
  motivo: 'PROGRAMACIÓN', medida: 'NO', correo: 'Asadero@Correo.co',
  respuestas: Object.fromEntries(preparacion.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }]))),
  firmas: { funcionarios: base.firmas.funcionarios, establecimiento: [{ nombre: 'Ana', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }] },
})
const enviar = (body) => call('POST', `/actas/${acta.id}/enviar`, { token: ana, body })

test('chips: separar lo escrito o pegado, validar cada dirección y quitar repetidas', () => {
  assert.deepEqual(separarDirecciones('a@x.co, b@y.co;c@z.co', { espacios: true }), ['a@x.co', 'b@y.co', 'c@z.co'])
  assert.deepEqual(separarDirecciones('a@x.co b@y.co\nc@z.co\r\nd@w.co', { espacios: true }), ['a@x.co', 'b@y.co', 'c@z.co', 'd@w.co'], 'pegar con espacios y saltos de línea')
  assert.deepEqual(separarDirecciones('<a@x.co>, ,, b@y.co'), ['a@x.co', 'b@y.co'], 'sin vacíos ni <>')
  assert.equal(separarDirecciones('a@x.co\r\nBcc: v@z.co').length, 1, 'el servidor no parte por saltos de línea: así se ve el intento')
  assert.equal(motivoInvalido('a@x.co'), null)
  assert.match(motivoInvalido('sinarroba'), /@/)
  assert.match(motivoInvalido('a@x'), /válida/)
  assert.match(motivoInvalido('a@x.co\r\nBcc: v@z.co'), /saltos de línea/)
  assert.match(motivoInvalido('a@x.co\nBcc: v@z.co'), /saltos de línea/)
  assert.match(motivoInvalido(`${'a'.repeat(60)}@${'b'.repeat(200)}.co`), /larga/)
  assert.ok(motivoInvalido('a b@x.co'))
  assert.ok(motivoInvalido('"a"@x.co'))
  assert.deepEqual(sinRepetidas(['A@x.co', 'a@X.CO', 'b@y.co']), ['a@x.co', 'b@y.co'])
  assert.equal(MAX_DESTINATARIOS, 5)
})

test('editar una etiqueta: «alciver» pasa al campo y al corregirla queda «alciver299@gmail.com»', () => {
  const lista = ['a@x.co', 'alciver', 'b@y.co']
  assert.match(motivoInvalido('alciver'), /Le falta la @/)
  const { resto, texto } = quitarParaEditar(lista, 1)
  assert.equal(texto, 'alciver')
  assert.deepEqual(resto, ['a@x.co', 'b@y.co'])
  assert.deepEqual(lista, ['a@x.co', 'alciver', 'b@y.co'], 'no toca la lista original')
  const editada = separarDirecciones('alciver299@gmail.com', { espacios: true })
  assert.equal(motivoInvalido(editada[0]), null)
  assert.deepEqual([...resto, ...editada], ['a@x.co', 'b@y.co', 'alciver299@gmail.com'])
  assert.deepEqual(quitarParaEditar(lista, 9), { resto: lista, texto: '' })
  assert.deepEqual(quitarParaEditar(lista, -1).texto, '')
  const cinco = ['1@x.co', '2@x.co', '3@x.co', '4@x.co', '5@x.co']
  assert.equal(quitarParaEditar(cinco, 4).resto.length, MAX_DESTINATARIOS - 1, 'mientras se edita, cabe de nuevo')
})

test('enviar con texto a medio escribir: se suma en el mismo clic y no se envía si es inválido o repetido', () => {
  assert.deepEqual(resolverEnvio(['a@x.co'], 'b@y.co'), { lista: ['a@x.co', 'b@y.co'], error: '' })
  assert.match(resolverEnvio(['a@x.co'], 'A@x.co').error, /ya está/)
  assert.match(resolverEnvio([], 'alciver').error, /@/)
  assert.match(resolverEnvio([], '').error, /al menos un correo/)
  assert.match(resolverEnvio(['1@x.co', '2@x.co', '3@x.co', '4@x.co', '5@x.co'], '6@x.co').error, /Máximo/)
  const comp = fs.readFileSync(new URL('../src/components/CampoDestinatarios.tsx', import.meta.url), 'utf8')
  const ed = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  assert.match(comp, /confirmarRef/)
  assert.match(ed, /onPointerDown=\{variosCorreos \? \(e\) => e\.preventDefault\(\)/, 'el campo no pierde el foco (ni se mueve el botón) antes del clic')
  assert.match(ed, /confirmarRef\.current\?\.\(\)/)
  assert.match(ed, /disabled=\{Boolean\(ocupado\) \|\| \(!variosCorreos && conAceptacion && !acepta\)\}/, 'con la novedad solo se apaga mientras envía')
  assert.match(ed, /Marca que quien atiende la visita aceptó recibir el acta\./)
  assert.match(ed, /role="alert"/)
  assert.match(ed, /aria-describedby=\{variosCorreos && faltaAcepta/)
  assert.match(ed, /casillaAcepta\.current\?\.focus\(\)/)
  assert.match(comp, /useEffect\(\(\) => \{\s*if \(!confirmarRef\) return/, 'la ref no se toca durante el render')
  assert.match(ed, /if \(c\.error\) return setAviso\(\{ ok: false/)
  assert.ok(/e\.key === 'Enter'[\s\S]{0,120}agregar\(texto\)/.test(comp) && !/Enter[\s\S]{0,200}enviarCorreo/.test(comp), 'Enter en el campo solo convierte, no envía')
})

test('la pantalla: campo de etiquetas accesible, sin alert/confirm/prompt y con la novedad condicionada', () => {
  const comp = fs.readFileSync(new URL('../src/components/CampoDestinatarios.tsx', import.meta.url), 'utf8')
  assert.ok(comp.includes('NOVEDAD:acta-correo-varios'))
  assert.match(comp, /aria-label=\{`Quitar a \$\{d\}`\}/)
  assert.match(comp, /role="status"/)
  assert.match(comp, /min-h-\[44px\] min-w-\[44px\]/, 'objetivo táctil de 44 px (en rem, con letra base de 15 px, min-h-11 mide 42 px)')
  assert.match(comp, /Backspace/)
  assert.match(comp, /aria-label=\{`Editar a \$\{d\}`\}/, 'la etiqueta es un botón que se edita')
  assert.match(comp, /F2/)
  assert.match(comp, /Toca la etiqueta para editarla/)
  assert.match(comp, /Editando \$\{t\}/, 'el lector de pantalla anuncia la edición')
  assert.match(comp, /min-h-\[44px\] min-w-0 break-all/, 'el texto de la etiqueta también mide 44 px')
  assert.match(comp, /editar\(lista\.length - 1\)/, 'Backspace con el campo vacío la pasa al campo, no la borra')
  assert.ok(!/Backspace[\s\S]{0,80}quitar\(/.test(comp), 'Backspace ya no quita de golpe')
  assert.ok(!comp.includes('dangerouslySetInnerHTML'))
  assert.match(comp, /onPaste/)
  assert.match(comp, /onBlur/)
  assert.ok(!/\b(alert|confirm|prompt)\(/.test(comp))
  const ed = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  assert.match(ed, /novedadAprobada\(content, 'acta-correo-varios'\)/)
  assert.match(ed, /data-guia=\{variosCorreos \? 'acta-enviar' : undefined\}/)
  assert.match(ed, /estos correos/)
})

test('preparación: Ana con un acta finalizada', async () => {
  await aprobar({ 'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, notificaciones: true })
  const admin = await entrar('admin', 'Admin-1234')
  const comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  idAna = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'ana', nombre: 'Ana Ríos', clave: 'ana-12345' } })).data.usuario.id
  await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { componenteId: comp.id } })
  ana = await entrar('ana', 'ana-12345')
  assert.equal((await call('PUT', '/perfil/firma', { token: ana, body: { imagen: FIRMA } })).status, 200)
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion' } })
  const f = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos) } })
  assert.equal(f.status, 200, f.data?.error)
  acta = f.data.acta
})

test('sin la novedad: un solo correo, igual que hoy; una lista se rechaza', async () => {
  const antes = correos().length
  const lista = await enviar({ para: 'a@x.co, b@y.co' })
  assert.equal(lista.status, 400)
  assert.equal(correos().length, antes, 'no salió nada')
  const r = await enviar({ para: 'Uno@X.co' })
  assert.equal(r.status, 200, r.data?.error)
  assert.deepEqual(Object.keys(r.data).sort(), ['envio', 'ok'], 'la respuesta no cambia')
  assert.deepEqual(Object.keys(r.data.envio).sort(), ['en', 'para', 'por'])
  assert.equal(r.data.envio.para, 'uno@x.co')
  assert.equal(correos().length, antes + 1)
  const d = await enviar({})
  assert.equal(d.data.envio.para, 'asadero@correo.co', 'sin escribir nada, el del acta')
})

test('con la novedad: un correo por destinatario, sin repetidos, y «Enviado a» con todas las direcciones', async () => {
  await aprobar({ 'correo-acepta-baja': true, 'acta-correo-varios': true })
  const antes = correos().length
  const sin = await enviar({ para: 'a@x.co, b@y.co' })
  assert.equal(sin.status, 400)
  assert.equal(sin.data.code, 'SIN_ACEPTACION', 'el consentimiento sigue siendo obligatorio')
  const r = await enviar({ para: 'A@x.co, b@y.co,a@X.CO; c@z.co', acepta: true })
  assert.equal(r.status, 200, r.data?.error)
  assert.deepEqual(r.data.resultados, [{ para: 'a@x.co', estado: 'enviado' }, { para: 'b@y.co', estado: 'enviado' }, { para: 'c@z.co', estado: 'enviado' }])
  assert.equal(r.data.envio.para, 'a@x.co, b@y.co, c@z.co', 'cadena separada por comas, como la lee el Historial')
  assert.equal(r.data.envio.acepta, true)
  assert.equal(r.data.envio.detalle.length, 3)
  assert.ok(r.data.envio.detalle.every((x) => x.en && x.para))
  const nuevos = correos().slice(antes)
  assert.equal(nuevos.length, 3, 'un correo por destinatario (sin el repetido)')
  assert.deepEqual(nuevos.map((c) => c.para), ['a@x.co', 'b@y.co', 'c@z.co'])
  for (const c of nuevos) {
    assert.ok(!/@(y|z)\.co/.test(c.texto.replace(c.para, '')) || c.texto.includes('baja'), 'no trae las direcciones de los demás')
    assert.equal(c.adjuntos.length, 1)
    assert.equal(c.adjuntos[0].inicio, '%PDF-', 'el mismo PDF')
    assert.match(c.texto, /#\/baja\?t=/, 'cada uno con su enlace de baja')
  }
  assert.equal(new Set(nuevos.map((c) => /t=([\w.-]+)/.exec(c.texto)[1])).size, 3, 'enlaces de baja distintos')
  assert.ok(nuevos.slice(1).every((c) => c.copia === null), 'la copia a quien la hizo no se repite en cada correo')
  const guardado = (await call('GET', `/actas/${acta.id}`, { token: ana })).data.acta.envios.at(-1)
  assert.equal(guardado.para, 'a@x.co, b@y.co, c@z.co')
  // lista (arreglo) y cadena sin escribir nada
  const arr = await enviar({ para: ['d@x.co', 'e@y.co'], acepta: true })
  assert.equal(arr.status, 200, arr.data?.error)
  assert.equal(arr.data.envio.para, 'd@x.co, e@y.co')
  // sin repetir: asadero@correo.co ya recibió el acta hoy (envío de arriba, sin la novedad); y a@x.co también
  const antesUno = correos().length
  const uno = await enviar({ acepta: true })
  assert.equal(uno.status, 200)
  assert.deepEqual(uno.data.resultados, [{ para: 'asadero@correo.co', estado: 'ya-enviado', motivo: 'Ya se le envió hoy esta acta.' }])
  assert.equal(uno.data.envio, null)
  const mezcla = await enviar({ para: 'a@x.co, f@x.co', acepta: true })
  assert.deepEqual(mezcla.data.resultados.map((x) => x.estado), ['ya-enviado', 'enviado'])
  assert.equal(mezcla.data.envio.para, 'f@x.co')
  assert.equal(correos().length, antesUno + 1, 'solo salió el nuevo')
})

test('direcciones mal escritas, inyección de cabeceras y más de 5: se rechaza todo y no sale nada', async () => {
  const antes = correos().length
  const mala = await enviar({ para: 'bien@x.co, sinarroba', acepta: true })
  assert.equal(mala.status, 400)
  assert.equal(mala.data.code, 'CORREO_INVALIDO')
  assert.match(mala.data.error, /sinarroba/)
  for (const para of ['a@x.co\r\nBcc: victima@z.co', 'a@x.co\nBcc: victima@z.co', 'a@x.co%0d%0aBcc: v@z.co', ['a@x.co\r\nCc: v@z.co'], 'a@x.co\r\n\r\nHola']) {
    const r = await enviar({ para, acepta: true })
    assert.equal(r.status, 400, JSON.stringify(para))
    assert.equal(r.data.code, 'CORREO_INVALIDO')
  }
  const larga = await enviar({ para: `${'a'.repeat(64)}@${'b'.repeat(190)}.co`, acepta: true })
  assert.equal(larga.status, 400)
  assert.equal((await enviar({ para: [{ x: 1 }], acepta: true })).status, 400)
  const seis = await enviar({ para: 'a1@x.co, a2@x.co, a3@x.co, a4@x.co, a5@x.co, a6@x.co', acepta: true })
  assert.equal(seis.status, 400)
  assert.equal(seis.data.code, 'DEMASIADOS_CORREOS')
  assert.match(seis.data.error, /máximo 5/i)
  const cinco = await enviar({ para: 'a1@x.co, a2@x.co, a3@x.co, a4@x.co, a5@x.co, A5@x.co', acepta: true })
  assert.equal(cinco.status, 200, 'cinco distintos (más un repetido) sí')
  assert.equal(cinco.data.resultados.length, 5)
  assert.equal(correos().length, antes + 5, 'solo salieron los cinco')
})

test('bajas: se omite a quien la pidió, los demás reciben; si todos están de baja, 409', async () => {
  const dado = correos().find((c) => c.para === 'b@y.co')
  const t = /t=([\w.-]+)/.exec(dado.texto)[1]
  assert.equal((await call('POST', `/legal/baja?t=${t}`)).status, 200)
  const antes = correos().length
  const r = await enviar({ para: 'b@y.co, nuevo@x.co', acepta: true })
  assert.equal(r.status, 200, r.data?.error)
  assert.equal(r.data.resultados[0].estado, 'omitido')
  assert.match(r.data.resultados[0].motivo, /no recibir más correos/)
  assert.equal(r.data.resultados[1].estado, 'enviado')
  assert.equal(r.data.envio.para, 'nuevo@x.co', 'solo se registra a quien salió')
  assert.equal(r.data.envio.sinEnviar[0].para, 'b@y.co')
  assert.equal(correos().length, antes + 1)
  const solo = await enviar({ para: 'b@y.co', acepta: true })
  assert.equal(solo.status, 409)
  assert.equal(solo.data.code, 'CORREO_DE_BAJA')
  assert.equal(correos().length, antes + 1)
})

test('fallo parcial: los demás se envían igual y se dice cuál falló y por qué', async () => {
  process.env.CORREO_SIMULADO_FALLA = 'malo@x.co'
  try {
    const antes = correos().length
    const r = await enviar({ para: 'bueno1@x.co, malo@x.co, bueno2@x.co', acepta: true })
    assert.equal(r.status, 200, r.data?.error)
    assert.deepEqual(r.data.resultados.map((x) => x.estado), ['enviado', 'fallo', 'enviado'])
    assert.match(r.data.resultados[1].motivo, /rechazó/)
    assert.equal(r.data.envio.para, 'bueno1@x.co, bueno2@x.co')
    assert.equal(r.data.envio.sinEnviar[0].estado, 'fallo')
    assert.equal(correos().length, antes + 2)
    const reintento = await enviar({ para: 'bueno1@x.co, malo@x.co, bueno2@x.co', acepta: true })
    assert.deepEqual(reintento.data.resultados.map((x) => x.estado), ['ya-enviado', 'fallo', 'ya-enviado'], 'el reintento no repite a quien ya recibió')
    assert.equal(reintento.status, 502)
    assert.equal(correos().length, antes + 2)
    const todos = await enviar({ para: 'malo@x.co', acepta: true })
    assert.equal(todos.status, 502)
    assert.equal(todos.data.code, 'ENVIO_FALLIDO')
    assert.equal(todos.data.resultados[0].estado, 'fallo')
  } finally {
    delete process.env.CORREO_SIMULADO_FALLA
  }
})

test('tope de correos por día: cuenta cada destinatario', async () => {
  const { sumarIntento, reiniciarIntentos } = await import('../server/src/intentos.js')
  const { ENVIOS_POR_DIA } = await import('../server/src/routes/actas.js')
  await reiniciarIntentos()
  const clave = `envios|${idAna}|${HOY}`
  for (let i = 0; i < ENVIOS_POR_DIA - 2; i++) await sumarIntento(clave, 86400)
  const antes = correos().length
  const tres = await enviar({ para: 'n1@x.co, n2@x.co, n3@x.co', acepta: true })
  assert.equal(tres.status, 429)
  assert.equal(tres.data.code, 'TOPE_ENVIOS')
  assert.match(tres.data.error, /te quedan 2/)
  assert.equal(correos().length, antes, 'no salió ninguno')
  const dos = await enviar({ para: 'n1@x.co, n2@x.co', acepta: true })
  assert.equal(dos.status, 200, dos.data?.error)
  assert.equal(correos().length, antes + 2)
  const mas = await enviar({ para: 'n4@x.co', acepta: true })
  assert.equal(mas.status, 429, 'ya llegó al tope')
  await reiniciarIntentos()
})
