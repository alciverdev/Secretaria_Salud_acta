import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { MENSAJE_PDF_GRANDE, TOPE_PDF_BYTES, contentDisposition, esPdfBytes, nombreSeguro, revisarPdf } from '../shared/almacenPdf.js'

// NOVEDAD:almacen-pdf-neutro (interna del proveedor) — SOLO datos inventados (cédulas 10000004xx, contrato 20260880xx, PDF de relleno): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'almacen-pdf-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  DATABASE_URL: '',
})
delete process.env.ALMACEN

const pdf = (marca = 'a', relleno = 0) => Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Marca (${marca}) >>\nendobj\n% relleno inventado\n`), Buffer.alloc(relleno, 0x20), Buffer.from('\n%%EOF\n')])
const b64 = (b) => b.toString('base64')

test('registro: interna, sin guía, justo después de arranque-recuperable y antes de pdf-guardado-cargas', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((n) => n.id)
  const i = ids.indexOf('almacen-pdf-neutro')
  assert.equal(ids[i - 1], 'arranque-recuperable')
  assert.equal(ids[i + 1], 'pdf-guardado-cargas')
  assert.equal(ids[i + 10], 'primera-apertura')
  assert.equal(NOVEDADES[i].interna, true)
  assert.ok(!NOVEDADES[i].pasos)
  assert.ok(NOVEDADES[i].corto.split(' ').length <= 8)
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/almacen-pdf-neutro\.test\.js/)
})

test('funciones puras: esPdfBytes, nombreSeguro y el tope de 5 MB', () => {
  assert.equal(TOPE_PDF_BYTES, 5 * 1024 * 1024)
  assert.equal(esPdfBytes(pdf()), true)
  assert.equal(esPdfBytes(Buffer.from('hola mundo, esto no es un PDF')), false)
  assert.equal(esPdfBytes(Buffer.from('MZ'.padEnd(2000, ' ') + '%PDF-')), false) // la marca fuera de los primeros 1024 bytes no vale
  assert.equal(esPdfBytes(null), false)
  assert.equal(nombreSeguro('../../etc/passwd\u0000.pdf'), '.. .. etc passwd .pdf')
  assert.equal(nombreSeguro('   '), 'documento.pdf')
  assert.equal(nombreSeguro('a'.repeat(300)).length, 120)
})

test('revisión acotada del PDF, nombres con emojis y Content-Disposition que nunca falla', () => {
  assert.equal(revisarPdf(pdf()), null)
  assert.match(revisarPdf(Buffer.from('hola')), /no es un PDF válido/)
  assert.match(revisarPdf(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')), /incompleto/) // sin %%EOF
  assert.match(revisarPdf(Buffer.from('%PDF-1.4\n%%EOF\n')), /incompleto/) // sin objetos
  for (const sep of ['\n', '\t', '\r\n', ' ']) assert.equal(revisarPdf(Buffer.from(`%PDF-1.4\n1 0${sep}obj\n<<>>\nendobj\ntrailer\n%%EOF\n`)), null, JSON.stringify(sep)) // «obj» tras tabulador o salto de línea también vale
  assert.match(revisarPdf(Buffer.from('%PDF-1.4\nmiobjeto endobj\n%%EOF\n')), /incompleto/) // «obj» dentro de otra palabra no cuenta
  assert.match(revisarPdf(Buffer.concat([pdf(), Buffer.alloc(3000, 0x20)])), /incompleto/) // el cierre debe estar cerca del final
  // el recorte no parte un emoji ni deja letras sueltas
  const n = nombreSeguro('a'.repeat(119) + '😀😀')
  assert.equal(Array.from(n).length, 120)
  assert.doesNotThrow(() => encodeURIComponent(n))
  assert.equal(nombreSeguro('x\ud83dy'), 'xy') // mitad de un emoji
  for (const malo of ['a'.repeat(119) + '😀', 'x\ud83d', '"\\%\r\n.pdf', 'contrato ñandú ✓.pdf']) {
    const cd = contentDisposition(malo, 7)
    assert.match(cd, /^attachment; filename="[\x20-\x7e]*"; filename\*=UTF-8''[A-Za-z0-9%._~-]*$/)
    assert.ok(!/["\\]{2}/.test(cd.split('filename*')[0].slice(22, -2)))
  }
})

test('la interfaz del almacén NO tiene ninguna operación de borrar ni de cambiar contenido', async () => {
  const al = await import('../server/src/almacen.js')
  const nombres = Object.keys(al)
  assert.deepEqual(nombres.sort(), ['asegurarTablaPdf', 'existe', 'guardar', 'leer', 'metadatos', 'pdfDeCdp', 'pdfDeRp', 'versionesDe', 'vigentePdf'])
  assert.ok(!nombres.some((n) => /borr|elimin|delete|remove|actualiz|update|purg/i.test(n)))
  const src = fs.readFileSync('server/src/almacen.js', 'utf8')
  assert.ok(!/\b(DELETE|UPDATE|DROP|TRUNCATE)\b/.test(src.replace(/\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '')), 'ninguna sentencia de borrado o cambio')
  assert.match(fs.readFileSync('src/components/GuardarPdf.tsx', 'utf8') + fs.readFileSync('server/src/routes/archivosPdf.js', 'utf8'), /./)
})

// ---------- el servidor (modo archivo) ----------
let server
let base
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const T = {}
const call = async (method, p, { body, token, headers, raw } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) })
  const buf = Buffer.from(await r.arrayBuffer())
  const text = buf.toString('utf8')
  let data = null
  try { data = JSON.parse(text) } catch { /* no es JSON */ }
  return { status: r.status, text, data, buf, headers: r.headers }
}
const aprobar = async (id, valor = true) => {
  const { NOVEDADES } = await import('../shared/control.js')
  const out = {}
  const add = (x) => { if (x in out) return; out[x] = valor; if (valor) (NOVEDADES.find((n) => n.id === x)?.requiere ?? []).forEach(add) }
  add(id)
  const r = await call('PUT', '/api/control/novedades', { body: { novedades: out }, headers: DEV })
  assert.equal(r.status, 200, r.text)
}
const datos = () => (fs.existsSync(process.env.DATOS_FILE) ? JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')) : {})
const entrar = async (usuario, clave) => (await call('POST', '/api/session', { body: { usuario, clave } })).data
const subir = (token, body) => {
  const { contenidoBase64, nombreArchivo, ...resto } = body
  const q = new URLSearchParams(Object.entries({ ...resto, ...(nombreArchivo ? { nombre: nombreArchivo } : {}) }).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
  return call('POST', '/api/archivos-pdf?' + q, { raw: Buffer.from(contenidoBase64 ?? '', 'base64'), headers: { 'content-type': 'application/pdf' }, token })
}

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('SIN la novedad: las rutas no existen (404 como siempre), ni con sesión, y no se crea nada', async () => {
  T.admin = (await entrar('admin', 'Admin-1234')).token
  const antes = JSON.stringify(datos())
  for (const [m, p] of [['POST', '/api/archivos-pdf'], ['GET', '/api/archivos-pdf/1'], ['GET', '/api/archivos-pdf'], ['POST', '/api/archivos-pdf/1']]) {
    for (const token of [undefined, T.admin]) {
      const r = await call(m, p, { body: m === 'POST' ? { tipoCarga: 'cdp', contenidoBase64: b64(pdf()) } : undefined, token })
      assert.equal(r.status, 404, `${m} ${p}`)
      assert.deepEqual(r.data, { error: 'No encontrado.' })
    }
  }
  assert.equal(JSON.stringify(datos()), antes)
  assert.equal('archivos_pdf' in datos(), false)
})

test('CON la novedad: permisos, tope, tipo falso, duplicado, versiones y descarga por la regla de acceso', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-adiciones', 'almacen-pdf-neutro']) await aprobar(id)
  const crear = async (usuario, nombre, extra) => {
    const r = await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', ...extra }, token: T.admin })
    assert.equal(r.status, 201, r.text)
    return r.data.usuario
  }
  const comp = async (nombre, sigla) => (await call('POST', '/api/componentes', { body: { nombre, sigla }, token: T.admin })).data.componente
  T.A = await comp('Salud Ambiental', 'SA')
  T.B = await comp('Vigilancia Epidemiológica', 'VE')
  const dar = async (u, permisos) => assert.equal((await call('PUT', `/api/usuarios/${u.id}`, { body: { permisos }, token: T.admin })).status, 200)
  T.carga = await crear('carga.sa', 'Quien Carga', { componenteId: T.A.id })
  T.ver = await crear('ver.sa', 'Quien Ve', { componenteId: T.A.id })
  T.otro = await crear('ver.ve', 'Otro Componente', { componenteId: T.B.id })
  T.sin = await crear('sin.permiso', 'Sin Permiso', { componenteId: T.A.id })
  await dar(T.carga, ['contratos.cargar'])
  await dar(T.ver, ['contratos.ver'])
  await dar(T.otro, ['contratos.ver'])
  const tok = async (u) => (await entrar(u, 'Clave-12345')).token
  ;[T.tCarga, T.tVer, T.tOtro, T.tSin] = [await tok('carga.sa'), await tok('ver.sa'), await tok('ver.ve'), await tok('sin.permiso')]
  const { crearContratoConCuenta, contratoPorNumero } = await import('../server/src/datos.js')
  const r = await crearContratoConCuenta({ numero: '2026088001', ficha: { numeroDocumento: '1000000401' }, obligaciones: [], componenteId: T.A.id, cargadoPor: T.carga.id, usuario: '1000000401', nombre: 'PRUEBA UNO', hash: 'x' })
  assert.equal(r.estado, 'creado')
  T.c = await contratoPorNumero('2026088001')
  const cuerpo = (extra = {}) => ({ tipoCarga: 'contrato', contratoId: T.c.id, nombreArchivo: 'contrato-1000000401.pdf', contenidoBase64: b64(pdf('uno')), ...extra })

  // sin sesión, sin permiso o de otro componente
  assert.equal((await subir(undefined, cuerpo())).status, 401)
  assert.equal((await subir(T.tSin, cuerpo())).status, 403)
  assert.equal((await subir(T.tVer, cuerpo())).status, 403) // ver no es cargar
  const otroComp = await crearContratoConCuenta({ numero: '2026088002', ficha: { numeroDocumento: '1000000402' }, obligaciones: [], componenteId: T.B.id, cargadoPor: T.carga.id, usuario: '1000000402', nombre: 'PRUEBA DOS', hash: 'x' })
  assert.equal(otroComp.estado, 'creado')
  assert.equal((await subir(T.tCarga, cuerpo({ contratoId: otroComp.contrato.id }))).status, 404) // contrato de otro componente
  assert.equal((await subir(T.tCarga, cuerpo({ contratoId: 99999 }))).status, 404)
  // tipos y contenido
  assert.equal((await subir(T.tCarga, cuerpo({ tipoCarga: 'otra-cosa' }))).status, 400)
  const noPdf = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(Buffer.from('esto no es un PDF')) }))
  assert.equal(noPdf.status, 400)
  assert.match(noPdf.data.error, /no es un PDF válido/)
  assert.equal((await subir(T.tCarga, cuerpo({ contenidoBase64: '' }))).status, 400)
  assert.equal((await subir(T.admin, cuerpo({ tipoCarga: 'acta-inicio' }))).status, 400) // sin acta de inicio
  assert.equal((await subir(T.admin, cuerpo({ tipoCarga: 'adicion', numero: 1 }))).status, 400) // sin esa adición
  assert.equal((await subir(T.tCarga, cuerpo({ tipoCarga: 'acta-inicio' }))).status, 403) // cargar contratos no es cargar actas
  assert.equal((await subir(T.tCarga, cuerpo({ tipoCarga: 'cdp', referencia: '123' }))).status, 403) // cdp y rp: por ahora solo el administrador general
  assert.equal('archivos_pdf' in datos(), false, 'nada se guardó con lo rechazado')
  // tope de 5 MB
  const justo = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('justo', TOPE_PDF_BYTES - pdf('justo').length)) }))
  assert.equal(justo.status, 201, justo.text)
  const grande = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('grande', TOPE_PDF_BYTES - pdf('grande').length + 1)) }))
  assert.equal(grande.status, 413)
  assert.equal(grande.data.error, MENSAJE_PDF_GRANDE)
  const enorme = await call('POST', '/api/archivos-pdf?tipoCarga=contrato&contratoId=' + T.c.id, { raw: Buffer.alloc(8 * 1024 * 1024, 0x41), headers: { 'content-type': 'application/pdf' }, token: T.tCarga })
  assert.equal(enorme.status, 413)
  assert.equal(enorme.data.error, MENSAJE_PDF_GRANDE) // en español, nunca el texto en inglés del analizador
  // el cuerpo grande NO se lee sin sesión (401 antes de leerlo), y un PDF sin cierre se rechaza claro
  const sinSesion = await call('POST', '/api/archivos-pdf?tipoCarga=contrato&contratoId=' + T.c.id, { raw: Buffer.alloc(8 * 1024 * 1024, 0x41), headers: { 'content-type': 'application/pdf' } })
  assert.equal(sinSesion.status, 401)
  const roto = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')) }))
  assert.equal(roto.status, 400)
  assert.match(roto.data.error, /incompleto/)
  // guardar, repetir (no se duplica) y versión nueva
  const a = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('uno')) }))
  assert.equal(a.status, 201, a.text)
  assert.equal(a.data.archivo.version, 2) // ya existía el de «justo»: este distinto es su versión siguiente, el anterior se conserva
  const rep = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('uno')) }))
  assert.equal(rep.status, 200)
  assert.equal(rep.data.duplicado, true)
  assert.equal(rep.data.archivo.id, a.data.archivo.id)
  const b = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('dos')), reemplazaId: a.data.archivo.id }))
  assert.equal(b.status, 201)
  assert.equal(b.data.archivo.version, 3)
  assert.equal(b.data.archivo.reemplazaId, a.data.archivo.id)
  const bifurca = await subir(T.tCarga, cuerpo({ contenidoBase64: b64(pdf('tres')), reemplazaId: a.data.archivo.id }))
  assert.equal(bifurca.status, 409) // a ya tiene su reemplazo
  assert.equal(bifurca.data.code, 'YA_REEMPLAZADO')
  assert.equal(datos().archivos_pdf.length, 3) // la anterior NUNCA se borra
  assert.deepEqual(datos().archivos_pdf.map((x) => x.version), [1, 2, 3])
  // descarga: siempre por la regla de acceso
  const bajar = (id, token) => call('GET', `/api/archivos-pdf/${id}`, { token })
  const idNuevo = b.data.archivo.id
  assert.equal((await bajar(idNuevo, undefined)).status, 401)
  for (const [quien, token] of [['quien lo cargó', T.tCarga], ['quien ve el contrato', T.tVer], ['el administrador general', T.admin]]) {
    const d = await bajar(idNuevo, token)
    assert.equal(d.status, 200, quien)
    assert.deepEqual(d.buf, pdf('dos'), quien)
    assert.equal(d.headers.get('content-type'), 'application/pdf')
    assert.match(d.headers.get('cache-control'), /no-store/)
    assert.match(d.headers.get('content-disposition'), /^attachment;/)
  }
  assert.equal((await bajar(idNuevo, T.tOtro)).status, 404) // ve contratos, pero de otro componente
  assert.equal((await bajar(idNuevo, T.tSin)).status, 404)
  assert.equal((await bajar(99999, T.admin)).status, 404)
  assert.equal((await bajar('abc', T.admin)).status, 404)
  assert.equal((await bajar(`${idNuevo}%00`, T.admin)).status, 404)
  // la persona titular del contrato SÍ ve y descarga el PDF de su propio contrato (aunque no tenga ningún permiso), pero NO lo sube (ver más abajo)
  const { puedeVerPdf } = await import('../server/src/routes/archivosPdf.js')
  const m = { tipo: 'contrato', subidoPor: T.carga.id, componenteId: T.A.id }
  assert.equal(puedeVerPdf({ id: T.c.userId, permisos: [], rol: 'usuario' }, m, T.c), true)
  assert.equal(puedeVerPdf({ id: T.c.userId, permisos: ['contratos.pagos'], rol: 'usuario', componenteId: T.B.id }, m, T.c), true)
  const duena = { id: T.c.userId, permisos: ['contratos.ver', 'contratos.cargar', 'contratos.pagos'], rol: 'usuario', componenteId: T.A.id }
  assert.equal(puedeVerPdf(duena, m, T.c), true)
  // pero nunca el PDF del contrato de OTRA persona sin permisos
  assert.equal(puedeVerPdf({ id: T.c.userId + 9999, permisos: [], rol: 'usuario' }, m, T.c), false)
  // otra persona que subió pero ya sin permiso: no
  assert.equal(puedeVerPdf({ id: T.carga.id, permisos: [], rol: 'usuario', componenteId: T.A.id }, m, T.c), false)
  // el administrador general puede guardar CDP y RP (sus pantallas vienen después) (sin las novedades de los CDP y RP todo es como antes)
  const cdp = await subir(T.admin, { tipoCarga: 'cdp', referencia: '1370', nombreArchivo: 'cdp.pdf', contenidoBase64: b64(pdf('cdp')) })
  assert.equal(cdp.status, 201, cdp.text)
  assert.equal((await bajar(cdp.data.archivo.id, T.admin)).status, 200)
  assert.equal((await bajar(cdp.data.archivo.id, T.tCarga)).status, 404) // sin contrato: solo el administrador general
  // el Historial dice qué pasó, nunca cédulas, nombres ni nombres de archivo
  const h = JSON.stringify(datos().historial ?? [])
  assert.match(h, /Guardó el PDF del contrato 2026088001/)
  assert.match(h, /Reemplazó el PDF/)
  assert.match(h, /Descargó el PDF guardado del contrato 2026088001/)
  for (const prohibido of ['1000000401', 'PRUEBA UNO', 'contrato-1000000401.pdf']) assert.equal(h.includes(prohibido), false, prohibido)
  // solo el identificador de quien actúa: ningún nombre en los eventos de PDF
  const deP = (datos().historial ?? []).filter((x) => x.ruta === '/archivos-pdf')
  assert.ok(deP.length >= 4)
  const hp = JSON.stringify(deP)
  for (const nombre of ['Quien Carga', 'Quien Ve', 'Otro Componente', 'Administrador']) assert.equal(hp.includes(nombre), false, nombre)
  assert.ok(deP.every((x) => /^Persona n\.º \d+$/.test(x.nombre)))
  assert.equal(h.includes('contenidoBase64'), false)
  // un PDF ligado a un contrato que ya no se encuentra (eliminado) no se entrega, ni al administrador
  const original = fs.readFileSync(process.env.DATOS_FILE, 'utf8')
  const dd = JSON.parse(original)
  dd.archivos_pdf.push({ ...dd.archivos_pdf.find((x) => x.id === idNuevo), id: 9001, version: 9, reemplaza_id: null, contrato_id: 99999 })
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(dd))
  assert.equal((await bajar(9001, T.admin)).status, 404)
  fs.writeFileSync(process.env.DATOS_FILE, original)
  // al apagar la novedad la ruta vuelve a no existir; lo guardado queda
  const retiradas = await call('PUT', '/api/control/novedades', { body: { novedades: { 'cdp-carga': false, 'cdp-rp-permiso-carga': false, 'cdp-rp-tablas': false, 'pdf-guardado-cargas': false, 'almacen-pdf-neutro': false } }, headers: DEV }) // se retira con lo que depende de ella
  assert.equal(retiradas.status, 200, retiradas.text)
  assert.equal((await bajar(idNuevo, T.admin)).status, 404)
  assert.equal(datos().archivos_pdf.length, 4)
})

test('dos primeras cargas a la vez no crean dos versión 1, y la constancia va con la versión (si falla, no se guarda nada)', async () => {
  const al = await import('../server/src/almacen.js')
  const antes = (datos().archivos_pdf ?? []).length
  const [a, b] = await Promise.all([1, 2].map((i) => al.guardar({ tipo: 'cdp', referencia: 'conc', nombre: 'c.pdf', bytes: pdf('conc' + i), subidoPor: 1, evento: (n) => ({ userId: 1, nombre: 'Persona n.º 1', rol: 'admin', componenteId: null, objetivo: null, objetivoComponenteId: null, modulo: 'Contratos', accion: 'v' + n.version, detalle: {}, metodo: 'POST', ruta: '/archivos-pdf', ip: '' }) })))
  assert.deepEqual([a.version, b.version].sort(), [1, 2])
  assert.equal((datos().archivos_pdf ?? []).length, antes + 2)
  assert.deepEqual((datos().historial ?? []).filter((x) => x.accion === 'v1' || x.accion === 'v2').map((x) => x.accion).sort(), ['v1', 'v2'])
  await assert.rejects(() => al.guardar({ tipo: 'cdp', referencia: 'conc', nombre: 'c.pdf', bytes: pdf('falla'), subidoPor: 1, evento: () => { throw new Error('falla el historial') } }), /falla el historial/)
  assert.equal((datos().archivos_pdf ?? []).length, antes + 2) // sin constancia no hay versión
  const rep2 = await al.guardar({ tipo: 'cdp', referencia: 'conc', nombre: 'c.pdf', bytes: pdf('falla'), subidoPor: 1 }) // el reintento sí la crea
  assert.equal(rep2.version, 3)
})

test('un PDF se guarda UNA vez: un CDP compartido es una sola copia y sus versiones se conservan', async () => {
  const al = await import('../server/src/almacen.js')
  await aprobar('almacen-pdf-neutro')
  const bytes = pdf('cdp-compartido')
  const a = await al.guardar({ tipo: 'cdp', referencia: '2470', nombre: 'cdp.pdf', bytes, subidoPor: 1 })
  assert.equal(al.pdfDeCdp ? (await al.pdfDeCdp('2470')).id : 0, a.id)
  const b = await al.guardar({ tipo: 'rp', referencia: '555', nombre: 'otro-nombre.pdf', bytes, subidoPor: 1 }) // mismo contenido desde otra referencia
  assert.notEqual(b.id, a.id) // referencia nueva…
  assert.equal(Object.keys(datos().blobs_pdf).filter((h) => h === a.sha256).length, 1) // …pero un solo blob
  assert.equal(Object.keys(datos().blobs_pdf).length, new Set(datos().archivos_pdf.map((x) => x.sha256)).size) // un blob por contenido distinto
  assert.deepEqual((await al.leer(b.id)).bytes, bytes)
  assert.ok(!JSON.stringify(datos().archivos_pdf).includes('contenido')) // las referencias no llevan bytes
  const v2 = await al.guardar({ tipo: 'cdp', referencia: '2470', nombre: 'cdp.pdf', bytes: pdf('cdp-v2'), subidoPor: 1 })
  assert.equal(v2.version, 2)
  assert.equal((await al.pdfDeCdp(' 2470 ')).id, v2.id) // la vigente para todos
  assert.equal((await al.versionesDe('cdp', '2470')).length, 2) // la anterior se conserva
  assert.equal(await al.pdfDeCdp('999999'), null)
  // permisos del PDF de CDP: administrador general y quien ve montos con alcance; ni la titular ni quien solo carga
  const { puedeVerPdf } = await import('../server/src/routes/archivosPdf.js')
  const mc = { tipo: 'cdp', contratoId: null, subidoPor: 1, componenteId: null }
  assert.equal(puedeVerPdf({ id: 1, permisos: ['usuarios.admin'], rol: 'admin' }, mc, null), true)
  assert.equal(puedeVerPdf({ id: 7, permisos: ['contratos.cargar'], rol: 'usuario', componenteId: 1 }, mc, null), false)
  assert.equal(puedeVerPdf({ id: 8, permisos: [], rol: 'usuario' }, mc, null), false)
})

test('un almacén que no es «db» responde claro y no guarda nada', async () => {
  const al = await import('../server/src/almacen.js')
  process.env.ALMACEN = 's3'
  try {
    await assert.rejects(() => al.guardar({ tipo: 'cdp', referencia: 'x', nombre: 'a.pdf', bytes: pdf('s3'), subidoPor: 1 }), (e) => e.status === 503 && /aún no está disponible/.test(e.message))
  } finally {
    delete process.env.ALMACEN
  }
})
