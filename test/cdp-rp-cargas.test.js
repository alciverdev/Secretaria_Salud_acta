import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

// NOVEDAD:cdp-rp-tablas / cdp-rp-permiso-carga / cdp-carga / rp-carga — el servidor (modo archivo): tablas, asignación por número en los dos sentidos, permiso individual, montos, Historial y PDF.
// SOLO datos inventados (cédulas 10000000xx, contratos 2026000xxx, textos de relleno): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-rp-'))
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

let server
let base
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const T = {}
const call = async (method, p, { body, token, headers, raw } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) })
  const text = Buffer.from(await r.arrayBuffer()).toString('utf8')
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
const datos = () => (fs.existsSync(process.env.DATOS_FILE) ? JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')) : {})
const escribir = (d) => fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
const entrar = async (usuario, clave) => (await call('POST', '/api/session', { body: { usuario, clave } })).data
const RELLENO = ' Texto de relleno inventado para completar la hoja de ejemplo sin datos reales.'.repeat(3)
const textoCdp = (n, valor, bpin = '202600000000099') => `CERTIFICADO DE DISPONIBILIDAD PRESUPUESTAL Certificado No. ${n} Vigencia Fiscal: 2026 Fecha de Expedición: 20 de enero de 2026 Objeto: CODIGO BPIN: ${bpin} - PROYECTO INVENTADO MGA: 1999999; CUIPO: 2.3.2.02 05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO ${valor} TOTAL CERTIFICADO ${valor}${RELLENO}`
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Marca (cdp inventado) >>\nendobj\n%%EOF\n')

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  base = `http://localhost:${server.address().port}`
  await aprobar('usuarios-acceso')
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

test('registro: siete novedades nuevas, en orden, entre pdf-guardado-cargas y primera-apertura; la de tablas y la del PDF de la titular son internas; ninguna aprobada se toca', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((n) => n.id)
  const i = ids.indexOf('pdf-guardado-cargas')
  assert.deepEqual(ids.slice(i + 1, i + 8), ['cdp-rp-tablas', 'cdp-rp-permiso-carga', 'cdp-carga', 'rp-carga', 'cdp-rp-ocr', 'cdp-rp-sin-asignar', 'cdp-rp-pdf-titular'])
  assert.equal(ids[i + 9], 'primera-apertura')
  const por = Object.fromEntries(NOVEDADES.map((n) => [n.id, n]))
  assert.equal(por['cdp-rp-tablas'].interna, true)
  assert.ok(!por['cdp-rp-tablas'].pasos)
  assert.equal(por['cdp-rp-pdf-titular'].interna, true) // sin pantalla ni guía: la ficha de la titular es de una novedad posterior
  assert.ok(!por['cdp-rp-pdf-titular'].pasos)
  assert.deepEqual(por['cdp-rp-sin-asignar'].requiere, ['cdp-carga', 'rp-carga'])
  assert.ok(por['cdp-rp-sin-asignar'].corto.split(' ').length <= 8 && por['cdp-rp-pdf-titular'].corto.split(' ').length <= 8)
  for (const id of ['cdp-rp-tablas', 'cdp-rp-permiso-carga', 'cdp-carga', 'rp-carga', 'cdp-rp-ocr']) {
    assert.ok(por[id].requiere.includes('pdf-guardado-cargas'), id)
    assert.ok(por[id].corto.split(' ').length <= 8, por[id].corto)
  }
  assert.ok(por['cdp-carga'].requiere.includes('cdp-rp-permiso-carga') && por['cdp-carga'].requiere.includes('cdp-rp-tablas'))
  assert.ok(por['rp-carga'].requiere.includes('cdp-carga'))
  assert.deepEqual(por['cdp-rp-ocr'].requiere.slice(0, 2), ['cdp-carga', 'rp-carga'])
  for (const id of ['cdp-rp-permiso-carga', 'cdp-carga', 'rp-carga', 'cdp-rp-ocr', 'cdp-rp-sin-asignar']) assert.deepEqual(por[id].perm, ['contratos.cdp-rp'], id) // la guía solo para quien tiene el permiso
  for (const id of ['cdp-carga', 'rp-carga', 'cdp-rp-ocr']) assert.ok(por[id].pasos.some((p) => p.ejemplo?.etiqueta.startsWith('Ejemplo ilustrativo')), id)
  const pk = fs.readFileSync('package.json', 'utf8')
  for (const f of ['cdp-rp-lectores', 'cdp-rp-cargas', 'cdp-rp-postgres', 'cdp-rp-correcciones']) assert.match(pk, new RegExp(`test/${f}\\.test\\.js`))
})

test('SIN las novedades: las rutas responden 403 antes de tocar nada, el permiso no existe y no se crea ninguna tabla', async () => {
  T.admin = (await entrar('admin', 'Admin-1234')).token
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-adiciones', 'pdf-guardado-cargas']) await aprobar(id)
  const antes = JSON.stringify(datos())
  for (const [m, p] of [['POST', '/api/contratos/cdp/revisar'], ['POST', '/api/contratos/rp/guardar'], ['GET', '/api/contratos/cdp'], ['GET', '/api/contratos/rp/catalogo']]) {
    const r = await call(m, p, { body: m === 'POST' ? { texto: 'x', filas: [] } : undefined, token: T.admin })
    assert.equal(r.status, 403, `${m} ${p}`)
    assert.equal(r.data.code, 'NOVELTY_PENDING')
  }
  assert.equal(JSON.stringify(datos()), antes)
  for (const t of ['cdps', 'cdp_contratos', 'rps']) assert.equal(t in datos(), false, t)
  const { PERMISOS, permisosOfrecidos } = await import('../shared/visitas.js')
  assert.ok(PERMISOS.some((p) => p.id === 'contratos.cdp-rp' && p.soloGeneral))
  assert.equal(permisosOfrecidos({}).some((p) => p.id === 'contratos.cdp-rp'), false)
  // darlo sin la novedad: rechazado
  const comp = (await call('POST', '/api/componentes', { body: { nombre: 'Salud Ambiental', sigla: 'SA' }, token: T.admin })).data.componente
  T.A = comp
  const crear = async (usuario, nombre) => (await call('POST', '/api/usuarios', { body: { usuario, nombre, clave: 'Clave-12345', componenteId: comp.id }, token: T.admin })).data.usuario
  T.carga = await crear('carga.cdp', 'Quien Carga')
  T.sin = await crear('sin.cdp', 'Sin Permiso')
  T.p1 = await crear('1000000001', 'Persona Uno')
  T.p2 = await crear('1000000002', 'Persona Dos')
  const r = await call('PUT', `/api/usuarios/${T.carga.id}`, { body: { permisos: ['contratos.cdp-rp'] }, token: T.admin })
  assert.equal(r.status, 400)
})

test('el permiso: solo el administrador general lo da, a cualquiera y sin frontera de componente; uno de componente no puede darlo aunque lo tenga', async () => {
  await aprobar('cdp-rp-permiso-carga')
  const r = await call('PUT', `/api/usuarios/${T.carga.id}`, { body: { permisos: ['contratos.cdp-rp'] }, token: T.admin })
  assert.equal(r.status, 200, r.text)
  const { tiene, permisosDe } = await import('../shared/visitas.js')
  const { alcanceContratos, exigirPermisosContratos } = await import('../server/src/gestion.js')
  const holder = { rol: 'usuario', permisos: ['contratos.cdp-rp'], componenteId: T.A.id }
  assert.equal(tiene(holder, 'contratos.cdp-rp'), true)
  assert.deepEqual(alcanceContratos(holder, 'contratos.cdp-rp'), { todo: true, comps: new Set() }) // sin frontera
  assert.equal(tiene({ rol: 'admin' }, 'contratos.cdp-rp'), true)
  assert.equal(permisosDe({ rol: 'usuario', permisos: [] }).includes('contratos.cdp-rp'), false)
  // un administrador de componente, aunque lo tenga, no lo da
  const ac = { rol: 'admin-componente', permisos: ['contratos.cdp-rp', 'usuarios.componente'], adminComponentes: [T.A.id] }
  await assert.rejects(exigirPermisosContratos({ user: ac, gestion: { todo: false, comps: new Set([T.A.id]) }, headers: {} }, ['contratos.cdp-rp'], []), (e) => e.status === 403 && e.code === 'PERMISO_NO_DELEGABLE')
  await assert.doesNotReject(exigirPermisosContratos({ user: { rol: 'admin' }, gestion: { todo: true }, headers: {} }, ['contratos.cdp-rp'], []))
  // sin el permiso ni botones ni rutas: 403 (aunque la novedad de la carga esté aprobada)
  await aprobar('rp-carga')
  T.tCarga = (await entrar('carga.cdp', 'Clave-12345')).token
  T.tSin = (await entrar('sin.cdp', 'Clave-12345')).token
  for (const t of ['cdp', 'rp']) {
    for (const [m, p] of [['POST', 'revisar'], ['POST', 'guardar'], ['GET', '']]) {
      const x = await call(m, `/api/contratos/${t}/${p}`.replace(/\/$/, ''), { body: m === 'POST' ? { texto: 'x', filas: [{}] } : undefined, token: T.tSin })
      assert.equal(x.status, 403, `${t} ${p}`)
      assert.equal(x.data.code, 'NO_PERM')
    }
  }
})

const sembrar = () => {
  const d = datos()
  const ahora = new Date().toISOString()
  const c = (id, numero, user, ficha) => ({ id, numero, user_id: user.id, componente_id: T.A.id, cargado_por: 1, ficha, obligaciones: [], creado: ahora, actualizado: ahora })
  d.contratos = [
    c(1, '2026000777', T.p1, { numeroDocumento: '1000000001', nombres: 'Persona', apellidos: 'Uno', cdpNumero: '234', cdpFecha: '2026-01-19', rubro: '2.3.2.02', concepto: 'Concepto inventado' }),
    c(2, '2026000888', T.p2, { numeroDocumento: '1000000002', nombres: 'Persona', apellidos: 'Dos', cdpNumero: '234' }),
  ]
  d.contrato_actas = [{ id: 1, contrato_id: 1, numero_acta: 'A-1', datos: { cdp: { numero: '234', valor: 48123724, fecha: '2026-01-20' }, rp: { numero: '1370', valor: 30893408, fecha: '2026-01-25' }, rubro: '2.3.2.02.02.009', concepto: '' }, impuestos: [], garantias: [], cargado_por: 1, creado: ahora }]
  d.contrato_adiciones = [
    { id: 1, contrato_id: 1, numero_adicion: 1, datos: { rubro: '2.3.2.02' }, cdp: { numero: '234' }, rp2: { numero: '10027', valor: 10169080 }, cargado_por: 1, creado: ahora },
    { id: 2, contrato_id: 1, numero_adicion: 2, datos: {}, cdp: {}, rp2: { numero: '4242', valor: 500000 }, cargado_por: 1, creado: ahora },
    { id: 3, contrato_id: 2, numero_adicion: 1, datos: {}, cdp: {}, rp2: { numero: '4242', valor: 500000 }, cargado_por: 1, creado: ahora },
  ]
  escribir(d)
}

test('CDP: consultar por número muestra lo ya conocido (solo lectura, con origen) y oculta el monto a quien no lo ve; guardar conserva lo cargado y avisa «Revisar»', async () => {
  await aprobar('cdp-carga')
  sembrar()
  const a = await call('POST', '/api/contratos/cdp/revisar', { body: { numero: '234' }, token: T.tCarga })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.data.yaCargado, false)
  assert.equal(a.data.contratosQueLoCitan, 2) // un CDP puede ser de varias personas
  assert.equal(a.data.conocido.valor.origen, 'acta')
  assert.equal(a.data.conocido.valor.oculto, true) // quien carga sin permiso de montos no recibe la cifra
  assert.equal('valor' in a.data.conocido.valor, false)
  assert.equal(a.data.conocido.fecha.valor, '2026-01-20')
  assert.equal(a.data.conocido.concepto.rotulo, 'del contrato')
  assert.equal(JSON.stringify(a.data).includes('48123724'), false)
  const adm = await call('POST', '/api/contratos/cdp/revisar', { body: { numero: '234' }, token: T.admin })
  assert.equal(adm.data.conocido.valor.valor, 48123724) // el administrador general sí ve el monto
  // lo leído del documento NO viaja: aunque se mande, la respuesta no depende de ello
  const conTexto = await call('POST', '/api/contratos/cdp/revisar', { body: { numero: '234', texto: textoCdp('234', '40.000.000,00'), fila: { valor: 1 } }, token: T.tCarga })
  assert.deepEqual(conTexto.data, a.data)
  // el catálogo lleva límite de consultas y no tiene montos
  const { M } = { M: await import('../shared/contratos/index.js') }
  const { mensajeDeAviso, combinarConConocido } = M
  const comb = combinarConConocido('cdp', { numero: '234', valor: 40000000, fecha: '2026-01-20' }, { campos: { valor: { valor: 48123724, origen: 'acta' } }, contratos: [] })
  assert.match(mensajeDeAviso(comb.avisos[0], true), /40\.000\.000.*48\.123\.724/) // la pantalla compara y muestra ambos valores a quien los ve
  assert.ok(!/\d{6}/.test(mensajeDeAviso(comb.avisos[0], false))) // sin cifras para quien no ve montos
  // guardar: manda lo ya cargado; lo que nunca se llenó lo pone el documento
  const g = await call('POST', '/api/contratos/cdp/guardar', { body: { filas: [{ numero: '234', valor: 40000000, fecha: '2026-01-20', bpin: '202600000000099', mga: '1999999', cuipo: '2.3.2.02', vigencia: '2026', proyecto: 'Proyecto inventado' }] }, token: T.tCarga })
  assert.equal(g.status, 200, g.text)
  assert.equal(g.data.resultados[0].estado, 'creado')
  assert.equal(g.data.resultados[0].asignados, 2)
  assert.match(g.data.resultados[0].revisar[0], /el valor del documento no coincide con el del acta/) // el servidor vuelve a comparar y sin cifras para quien no ve montos
  assert.ok(!/\d{6}/.test(g.data.resultados[0].revisar.join(' ')))
  const c = datos().cdps.find((x) => x.numero === '234')
  assert.equal(c.valor, 48123724) // no se sobrescribió
  assert.equal(c.origenes.valor, 'acta')
  assert.equal(c.origenes.bpin, 'documento')
  assert.equal(c.avisos.length, 1)
  assert.equal(c.avisos[0].documento, 40000000)
  assert.equal(datos().cdp_contratos.filter((e) => e.cdp_id === c.id).length, 2)
  // idempotente: el mismo número no se repite
  const otra = await call('POST', '/api/contratos/cdp/guardar', { body: { filas: [{ numero: '234', valor: 1, fecha: '2026-01-20' }] }, token: T.tCarga })
  assert.equal(otra.data.resultados[0].estado, 'ya-existia')
  assert.equal(datos().cdps[0].valor, 48123724) // recargar nunca sobrescribe
  assert.equal(datos().cdps.length, 1)
  // inválidos: sin valor ni fecha y sin nada conocido → error claro
  const mal = await call('POST', '/api/contratos/cdp/guardar', { body: { filas: [{ numero: '999' }] }, token: T.tCarga })
  assert.equal(mal.data.resultados[0].estado, 'error')
  assert.equal(datos().cdps.length, 1)
})

test('montos y Historial: la lista no trae cifras para quien no ve montos; el Historial solo dice «Cargó CDP n.º X» con «Persona n.º id», sin montos ni cédulas', async () => {
  const sin = await call('GET', '/api/contratos/cdp', { token: T.tCarga })
  assert.equal(sin.data.montos, false)
  assert.equal(JSON.stringify(sin.data).includes('48123724'), false)
  assert.equal('valor' in sin.data.cdp[0], false)
  assert.deepEqual(sin.data.cdp[0].contratos.map((x) => x.numeroContrato).sort(), ['2026000777', '2026000888'])
  const adm = await call('GET', '/api/contratos/cdp', { token: T.admin })
  assert.equal(adm.data.cdp[0].valor, 48123724)
  const h = (datos().historial ?? []).filter((e) => String(e.accion).startsWith('Cargó CDP'))
  assert.equal(h.length, 1)
  assert.equal(h[0].accion, 'Cargó CDP n.º 234')
  assert.equal(h[0].nombre, `Persona n.º ${T.carga.id}`)
  const todo = JSON.stringify((datos().historial ?? []).filter((e) => e.modulo === 'Contratos'))
  for (const prohibido of ['48123724', '40000000']) assert.equal(todo.includes(prohibido), false, prohibido)
})

test('asignación en el otro sentido: un CDP cargado ANTES queda «sin asignar» y se asigna solo al llegar el acta con ese número (con «Revisar» si difiere, sin sobrescribir)', async () => {
  const g = await call('POST', '/api/contratos/cdp/guardar', { body: { filas: [{ numero: '777', valor: 6000000, fecha: '2026-02-01' }] }, token: T.tCarga })
  assert.equal(g.data.resultados[0].sinAsignar, true)
  assert.match(g.data.resultados[0].mensaje, /sin asignar/)
  const lista = await call('GET', '/api/contratos/cdp', { token: T.tCarga })
  assert.equal(lista.data.cdp.find((x) => x.numero === '777').sinAsignar, true)
  // llega el acta del contrato 2 con ese CDP (valor distinto) y corre el gancho de la carga
  const d = datos()
  d.contrato_actas.push({ id: 2, contrato_id: 2, numero_acta: 'A-2', datos: { cdp: { numero: '777', valor: 5000000, fecha: '2026-02-01' }, rp: {}, rubro: '', concepto: '' }, impuestos: [], garantias: [], cargado_por: 1, creado: new Date().toISOString() })
  escribir(d)
  const { asignarTrasCarga } = await import('../server/src/cdpRp.js')
  await asignarTrasCarga({ headers: { 'x-dev-key': process.env.DEV_KEY } }, 2)
  const c777 = datos().cdps.find((x) => x.numero === '777')
  const enlaces = datos().cdp_contratos.filter((e) => e.cdp_id === c777.id)
  assert.equal(enlaces.length, 1)
  assert.equal(enlaces[0].contrato_id, 2)
  assert.match(enlaces[0].aviso, /Revisar: el valor del documento no coincide con lo que ya está cargado del acta/)
  assert.equal(c777.valor, 6000000) // lo cargado no se sobrescribe
  assert.equal((await call('GET', '/api/contratos/cdp', { token: T.tCarga })).data.cdp.find((x) => x.numero === '777').sinAsignar, false)
  // el gancho es idempotente
  await asignarTrasCarga({ headers: { 'x-dev-key': process.env.DEV_KEY } }, 2)
  assert.equal(datos().cdp_contratos.filter((e) => e.cdp_id === c777.id).length, 1)
})

test('RP: el tipo sale de dónde se encontró (acta = inicial, adición = adicional); un RP es de UNA persona; se asocia SOLO por su número (el Nit y el contrato-adición del documento no asignan)', async () => {
  await aprobar('rp-carga')
  const a = await call('POST', '/api/contratos/rp/revisar', { body: { numero: '1370', cdpNumero: '234' }, token: T.tCarga })
  assert.equal(a.status, 200, a.text)
  assert.equal(a.data.conocido.tipo.valor, 'inicial')
  assert.equal(a.data.conocido.tipo.origen, 'acta')
  assert.equal(a.data.contratosQueLoCitan, 1)
  assert.equal(a.data.cdpRespaldo.numero, '234') // el CDP que lo respalda ya existe (la pantalla cruza BPIN, MGA, CUIPO y vigencia)
  assert.equal((await call('POST', '/api/contratos/rp/revisar', { body: { numero: '1370', cdpNumero: '999' }, token: T.tCarga })).data.cdpRespaldo, null)
  const f = (x) => call('POST', '/api/contratos/rp/guardar', { body: { filas: [x] }, token: T.tCarga })
  const r1 = (await f({ numero: '1370', programacion: [{ mes: 'septiembre', anio: 2026, valor: 2445728 }, { mes: 'octubre', anio: 2026, valor: 28447680 }] })).data.resultados[0]
  assert.equal(r1.estado, 'creado', JSON.stringify(r1))
  assert.equal(r1.asignados, 1)
  const rp1 = datos().rps.find((x) => x.numero === '1370')
  assert.equal(rp1.contrato_id, 1)
  assert.equal(rp1.tipo, 'inicial')
  assert.equal(rp1.valor, 30893408) // el valor ya cargado en el acta
  assert.equal(rp1.cdp_numero, '234')
  assert.equal(rp1.programacion.length, 2)
  // RP de la adición: el RP 2 no trae fecha, la pone el documento
  const sinFecha = (await f({ numero: '10027' })).data.resultados[0]
  assert.equal(sinFecha.estado, 'error')
  assert.match(sinFecha.motivo, /fecha del RP/)
  const r2 = (await f({ numero: '10027', fecha: '2026-09-25' })).data.resultados[0]
  assert.equal(r2.estado, 'creado')
  const rp2 = datos().rps.find((x) => x.numero === '10027')
  assert.equal(rp2.tipo, 'adicional')
  assert.equal(rp2.origenes.fecha, 'documento')
  assert.equal(rp2.origenes.tipo, 'adicion:1')
  // un RP que citan contratos de dos personas no se asigna solo
  const r3 = (await f({ numero: '4242', fecha: '2026-10-01', cdpNumero: '234' })).data.resultados[0]
  assert.equal(r3.estado, 'creado')
  assert.equal(r3.sinAsignar, true)
  const rp3 = datos().rps.find((x) => x.numero === '4242')
  assert.equal(rp3.contrato_id, null)
  assert.match(rp3.aviso, /Revisar/)
  // el «contrato-adición» y el Nit del beneficiario (la cédula) NO asignan: el RP se asocia solo por su número (si no, llegaría un acta que lo cita para otra persona y quedaría ligado a la equivocada)
  const r4 = (await f({ numero: '555', valor: 1000, fecha: '2026-03-01', cdpNumero: '234', tipo: 'adicional', contratoNumero: '2026000888', adicionNumero: '1' })).data.resultados[0]
  assert.equal(r4.sinAsignar, true)
  assert.equal(datos().rps.find((x) => x.numero === '555').contrato_id, null)
  const r5 = (await f({ numero: '556', valor: 1000, fecha: '2026-03-01', cdpNumero: '234', tipo: 'inicial', nit: '1.000.000.001' })).data.resultados[0]
  assert.equal(r5.sinAsignar, true)
  assert.equal(datos().rps.find((x) => x.numero === '556').contrato_id, null)
  // sin contrato ni nit: queda sin asignar con su dato
  const r6 = (await f({ numero: '557', valor: 1000, fecha: '2026-03-01', cdpNumero: '234', tipo: 'inicial', nit: '1999999999', contratoNumero: '2026009999' })).data.resultados[0]
  assert.equal(r6.sinAsignar, true)
  assert.equal(datos().rps.find((x) => x.numero === '557').codigos.nit, '1999999999')
  // repetir no duplica
  assert.equal((await f({ numero: '1370' })).data.resultados[0].estado, 'ya-existia')
  assert.equal(datos().rps.length, 6)
  // la lista de RP no trae cifras sin permiso de montos; el que dice ser de un contrato lo muestra solo como pista
  const l = await call('GET', '/api/contratos/rp', { token: T.tCarga })
  assert.equal(l.data.rp.find((x) => x.numero === '555').diceSerDelContrato, '2026000888-1')
  assert.equal(l.data.rp.find((x) => x.numero === '555').sinAsignar, true)
  assert.equal(l.data.rp.some((x) => 'valor' in x), false)
  assert.equal((await call('GET', '/api/contratos/rp', { token: T.admin })).data.rp.find((x) => x.numero === '1370').valor, 30893408)
  // los saldos y pagos no se tocaron: ninguna tabla de contratos cambió
  assert.equal(datos().contrato_actas.length, 2)
})

test('catálogo: lo que la lectura del escaneado lea mal se corrige por cercanía con lo ya confirmado, a la vista; el RP cruza su BPIN con el del CDP', async () => {
  const cat = await call('GET', '/api/contratos/cdp/catalogo', { token: T.tCarga })
  assert.ok(cat.data.catalogo.bpin.includes('202600000000099'))
  assert.ok(cat.data.catalogo.cuipo.includes('2.3.2.02'))
  // la corrección por cercanía y los cruces se hacen EN LA PANTALLA con el catálogo y el CDP que devuelve el servidor (nada leído viaja)
  const M = await import('../shared/contratos/index.js')
  const a = M.analizarCdp(textoCdp('888', '1.000.000,00', '2026000000099'))
  const cc = M.aplicarCatalogo(a.campos, cat.data.catalogo)
  assert.equal(cc.campos.bpin, '202600000000099')
  assert.deepEqual(cc.corregidos.map((x) => [x.campo, x.leido, x.conocido]), [['bpin', '2026000000099', '202600000000099']])
  assert.deepEqual(M.dudososPorCatalogo({ bpin: '909090909090909' }, { bpin: [] }), ['bpin']) // con el catálogo vacío un BPIN leído no pasa sin aviso
  assert.deepEqual(M.dudososPorCatalogo({ bpin: '202600000000099' }, cat.data.catalogo), [])
  // RP con otro BPIN que el de su CDP (234): «Revisar» con ambos
  const rp = `REGISTRO PRESUPUESTAL DE COMPROMISOS Registro No. 9001 Fecha de Compromiso: 25 de septiembre de 2026 No. C.D.P. : 234 Objeto: CODIGO BPIN: 909090909090909 - PROYECTO INVENTADO MGA: 1999999; CUIPO: 2.3.2.02 05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO 100.000,00${RELLENO}`
  const r = await call('POST', '/api/contratos/rp/revisar', { body: { numero: '9001', cdpNumero: '234' }, token: T.tCarga })
  const cruces = M.crucesRpCdp(M.analizarRp(rp).campos, r.data.cdpRespaldo).map((x) => x.mensaje)
  assert.ok(cruces.some((m) => /BPIN del RP \(909090909090909\).*202600000000099/.test(m)), JSON.stringify(cruces))
})

test('PDF: quien tiene el permiso guarda el PDF de un CDP por su número (una sola vez por contenido) y lo baja; quien no, no lo ve', async () => {
  const subir = (token) => call('POST', '/api/archivos-pdf?' + new URLSearchParams({ tipoCarga: 'cdp', referencia: '234', nombre: 'cdp.pdf' }), { raw: pdf, headers: { 'content-type': 'application/pdf' }, token })
  const s = await subir(T.tCarga)
  assert.equal(s.status, 201, s.text)
  assert.equal((await subir(T.tCarga)).status, 200) // el mismo PDF no se repite
  assert.equal((await subir(T.tSin)).status, 403)
  const id = s.data.archivo.id
  const bajar = (token) => fetch(`${base}/api/archivos-pdf/${id}`, { headers: { authorization: `Bearer ${token}` } })
  assert.equal((await bajar(T.tCarga)).status, 200) // quien lo subió
  assert.equal((await bajar(T.admin)).status, 200)
  assert.equal((await bajar(T.tSin)).status, 404)
  assert.ok((datos().historial ?? []).some((e) => e.accion === 'Guardó el PDF del CDP n.º 234'))
})
