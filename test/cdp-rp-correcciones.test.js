import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { before, test } from 'node:test'

// Correcciones de la revisión del cargue de CDP y RP (modo archivo, sin red): montos por registro y origen, asociación del RP solo por número y vuelta a «sin asignar» si hay ambigüedad,
// acta de ficha única reconstruida, recargas que completan lo vacío sin sobrescribir, asignación que se termina al volver a guardar, y el PDF del CDP/RP por contratos asociados (titular incluida).
// SOLO datos inventados (cédulas 10000000xx, contratos 2026000xxx): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-rp-corr-'))
Object.assign(process.env, { STATE_FILE: path.join(dir, 'estado.json'), DATOS_FILE: path.join(dir, 'datos.json'), DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro', JWT_SECRET: 'x'.repeat(40), ARCHIVOS_KEY: 'k'.repeat(40), ADMIN_USER: 'admin', ADMIN_PASSWORD: 'Admin-1234', DATABASE_URL: '' })

let cr
let M
const ahora = new Date().toISOString()
const leerDatos = () => (fs.existsSync(process.env.DATOS_FILE) ? JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')) : {})
const escribir = (d) => fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
const contrato = (id, numero, userId, componenteId, ficha) => ({ id, numero, user_id: userId, componente_id: componenteId, cargado_por: 1, ficha, obligaciones: [], creado: ahora, actualizado: ahora })

before(async () => {
  const { ensureReady } = await import('../server/src/app.js')
  cr = await import('../server/src/cdpRp.js')
  M = await import('../shared/contratos/index.js')
  await ensureReady()
  const V = await import('../shared/visitas.js') // los permisos de contratos solo existen con sus novedades aprobadas
  for (const f of [V.fijarContratos, V.fijarContratosActas, V.fijarContratosAdiciones, V.fijarContratosPagos, V.fijarContratosCdpRp]) f(true)
})

test('montos: cada cifra solo para quien la ve DONDE NACE y en TODOS los componentes que citan el número; sin contratos, solo el administrador general', async () => {
  const { puedeVerMonto } = await import('../server/src/routes/cdpRp.js')
  const u = (permisos, componenteId) => ({ id: 5, rol: 'usuario', permisos, componenteId })
  assert.equal(puedeVerMonto({ id: 1, rol: 'admin', permisos: ['usuarios.admin'] }, 'acta', []), true)
  assert.equal(puedeVerMonto(u(['contratos.ver'], 1), 'acta', []), false) // sin contrato asignado nadie más lo ve
  assert.equal(puedeVerMonto(u(['contratos.ver'], 1), 'acta', [1]), true)
  assert.equal(puedeVerMonto(u(['contratos.ver'], 1), 'acta', [1, 2]), false) // un componente que no es el suyo: ni el monto de los demás
  assert.equal(puedeVerMonto(u(['contratos.actas'], 1), 'adicion:2', [1]), false) // el monto de una adición lo ve quien carga adiciones, no quien carga actas
  assert.equal(puedeVerMonto(u(['contratos.adiciones'], 1), 'adicion:2', [1]), true)
  assert.equal(puedeVerMonto(u(['contratos.actas'], 1), 'acta', [1]), true)
  assert.equal(puedeVerMonto(u(['contratos.cargar'], 1), 'contrato', [1]), false)
  assert.equal(puedeVerMonto(u([], 1), 'documento', [1]), false)
})

test('acta de ficha única: se reconstruye antes de sacar las referencias (no se pierde el CDP que comparte con el contrato)', async () => {
  const ficha = { numeroDocumento: '1000000001', cdpNumero: '234', cdpFecha: '2026-01-20', rubro: '2.3.2.02', concepto: 'Concepto inventado' }
  const completa = { cdp: { numero: '234', valor: 48123724, fecha: '2026-01-20' }, rp: { numero: '1370', valor: 30893408, fecha: '2026-01-25' }, rubro: '2.3.2.02', concepto: 'Concepto inventado' }
  const guardada = M.separarActa(completa, { ...ficha, numeroContrato: '2026000777' })
  assert.equal(guardada.cdp.numero, undefined) // lo común vive una sola vez, en el contrato
  const d = leerDatos()
  d.contratos = [contrato(1, '2026000777', 11, 1, ficha), contrato(2, '2026000888', 12, 2, { numeroDocumento: '1000000002' })]
  d.contrato_actas = [{ id: 1, contrato_id: 1, numero_acta: 'A-1', datos: guardada, impuestos: [], garantias: [], cargado_por: 1, creado: ahora }]
  d.contrato_adiciones = []
  escribir(d)
  const refs = await cr.refsTodas()
  const delActa = refs.find((r) => r.tipo === 'cdp' && r.numero === '234' && r.origen === 'acta')
  assert.ok(delActa, JSON.stringify(refs))
  assert.equal(delActa.valor, 48123724)
  assert.equal(delActa.fecha, '2026-01-20')
  assert.ok(refs.some((r) => r.tipo === 'rp' && r.numero === '1370' && r.origen === 'acta'))
})

test('recarga: un número que ya existe SOLO se completa en lo vacío (nunca se sobrescribe) y las diferencias se avisan', async () => {
  const datos = { numero: '501', vigencia: '', fecha: '2026-02-01', valor: 1000000, rubro: '', bpin: '', mga: '', cuipo: '', proyecto: '', concepto: '' }
  assert.equal((await cr.crearCdp(datos, { cargadoPor: 1 })).estado, 'creado')
  const otra = await cr.crearCdp({ ...datos, vigencia: '2026', fecha: '2026-03-09', valor: 999, bpin: '202600000000099', mga: '1999999', rubro: '2.3.2' }, { cargadoPor: 1 })
  assert.equal(otra.estado, 'ya-existia')
  assert.deepEqual([...otra.completados].sort(), ['bpin', 'mga', 'rubro', 'vigencia'])
  assert.deepEqual([...otra.diferencias].sort(), ['fecha', 'valor']) // el documento dice otra fecha y otro valor: se avisa, no se cambia
  const c = await cr.cdpPorNumero('501')
  assert.equal(c.valor, 1000000)
  assert.equal(c.fecha, '2026-02-01')
  assert.equal(c.bpin, '202600000000099')
  assert.equal(c.origenes.bpin, 'documento')
  assert.deepEqual(await cr.vaciosDe('cdp', '501'), ['cuipo', 'proyecto', 'concepto'])
  // el RP: lo vacío (tipo, programación, códigos) se completa; lo lleno no
  const rp = { numero: '601', fecha: '2026-02-02', valor: 500, cdpNumero: '501', tipo: '', programacion: [] }
  assert.equal((await cr.crearRp(rp, { cargadoPor: 1, codigos: { bpin: '202600000000099' } })).estado, 'creado')
  const r2 = await cr.crearRp({ ...rp, valor: 77, tipo: 'inicial', programacion: [{ mes: 'febrero', anio: 2026, valor: 500 }] }, { cargadoPor: 1, codigos: { bpin: 'OTRO', mga: '1999999' } })
  assert.equal(r2.estado, 'ya-existia')
  assert.ok(r2.completados.includes('tipo') && r2.completados.includes('programacion'))
  assert.deepEqual(r2.diferencias, ['valor'])
  const g = await cr.rpPorNumero('601')
  assert.equal(g.valor, 500)
  assert.equal(g.tipo, 'inicial')
  assert.equal(g.programacion.length, 1)
  assert.deepEqual(g.codigos, { bpin: '202600000000099', mga: '1999999' }) // el BPIN ya estaba: no se pisa; el MGA que faltaba entra
})

test('RP: se asocia SOLO por su número; si después otra persona lo cita vuelve a «sin asignar» con su aviso; el Nit y el contrato-adición no asignan', async () => {
  const d = leerDatos()
  d.contratos = [contrato(1, '2026000777', 11, 1, { numeroDocumento: '1000000001' }), contrato(2, '2026000888', 12, 2, { numeroDocumento: '1000000002' })]
  d.contrato_actas = [{ id: 1, contrato_id: 1, numero_acta: 'A-1', datos: { cdp: {}, rp: { numero: '7001', valor: 100, fecha: '2026-01-25' }, rubro: '', concepto: '' }, impuestos: [], garantias: [], cargado_por: 1, creado: ahora }]
  d.contrato_adiciones = []
  escribir(d)
  const base = { fecha: '2026-01-25', valor: 100, cdpNumero: '501', tipo: 'inicial' }
  await cr.crearRp({ ...base, numero: '7001' }, { cargadoPor: 1 })
  await cr.crearRp({ ...base, numero: '7002' }, { cargadoPor: 1, codigos: { nit: '1000000002', contratoNumero: '2026000888', adicionNumero: '1' } })
  assert.deepEqual(await cr.asignar(), { cdps: 0, rps: 1 })
  assert.equal((await cr.rpPorNumero('7001')).contratoId, 1)
  assert.equal((await cr.rpPorNumero('7002')).contratoId, null) // por el Nit y el contrato-adición no se asigna
  // llega después un acta de OTRA persona que cita el mismo número: no se adivina de quién es
  const d2 = leerDatos()
  d2.contrato_actas.push({ id: 2, contrato_id: 2, numero_acta: 'A-2', datos: { cdp: {}, rp: { numero: '7001', valor: 100, fecha: '2026-01-25' }, rubro: '', concepto: '' }, impuestos: [], garantias: [], cargado_por: 1, creado: ahora })
  escribir(d2)
  await cr.asignar({ contratoId: 2 })
  const r = await cr.rpPorNumero('7001')
  assert.equal(r.contratoId, null)
  assert.match(r.aviso, /varias personas/)
  assert.deepEqual(await cr.contratosAsociados('rp', '7001'), [])
  assert.deepEqual(await cr.asignar(), { cdps: 0, rps: 0 }) // y es idempotente
})

test('asignación que quedó a medias: volver a guardar el mismo número (ya existía) la termina sin duplicar', async () => {
  const d = leerDatos()
  d.contratos = [contrato(1, '2026000777', 11, 1, { numeroDocumento: '1000000001' })]
  d.contrato_actas = []
  d.contrato_adiciones = []
  d.cdps = []
  d.cdp_contratos = []
  escribir(d)
  await cr.crearCdp({ numero: '902', vigencia: '2026', fecha: '2026-02-01', valor: 10, rubro: '', bpin: '', mga: '', cuipo: '', proyecto: '', concepto: '' }, { cargadoPor: 1 }) // se guardó y la asignación no llegó a correr
  const d2 = leerDatos()
  d2.contrato_actas = [{ id: 1, contrato_id: 1, numero_acta: 'A-1', datos: { cdp: { numero: '902', valor: 10, fecha: '2026-02-01' }, rp: {}, rubro: '', concepto: '' }, impuestos: [], garantias: [], cargado_por: 1, creado: ahora }]
  escribir(d2)
  assert.equal((await cr.crearCdp({ numero: '902', vigencia: '2026', fecha: '2026-02-01', valor: 10, rubro: '', bpin: '', mga: '', cuipo: '', proyecto: '', concepto: '' }, { cargadoPor: 1 })).estado, 'ya-existia')
  assert.deepEqual(await cr.asignar({ tipo: 'cdp', numero: '902' }), { cdps: 1, rps: 0 })
  assert.deepEqual(await cr.asignar({ tipo: 'cdp', numero: '902' }), { cdps: 0, rps: 0 })
  assert.equal(leerDatos().cdps.length, 1)
  assert.deepEqual((await cr.contratosAsociados('cdp', '902')).map((x) => [x.contratoId, x.userId]), [[1, 11]])
})

test('PDF del CDP/RP: se autoriza por los contratos ASIGNADOS (no por el componente de quien lo subió); la titular lo baja con su novedad; sin asignar, solo administrador general y quien lo subió', async () => {
  const { puedeVerPdf } = await import('../server/src/routes/archivosPdf.js')
  const m = { tipo: 'cdp', contratoId: null, subidoPor: 50, componenteId: 1, referencia: '902' }
  const u = (id, permisos, componenteId) => ({ id, rol: 'usuario', permisos, componenteId })
  const asoc = [{ contratoId: 1, componenteId: 1, userId: 11 }, { contratoId: 2, componenteId: 2, userId: 12 }]
  assert.equal(puedeVerPdf({ id: 1, rol: 'admin', permisos: ['usuarios.admin'] }, m, null, { nuevo: true, asociados: [] }), true)
  assert.equal(puedeVerPdf(u(50, ['contratos.cdp-rp'], 1), m, null, { nuevo: true, asociados: [] }), true) // quien lo subió, con el permiso
  assert.equal(puedeVerPdf(u(50, [], 1), m, null, { nuevo: true, asociados: asoc }), false) // ya sin el permiso, no
  // el componente de quien lo subió ya no autoriza: quien ve en el componente 1 pero el CDP también es del 2, no
  assert.equal(puedeVerPdf(u(60, ['contratos.ver'], 1), m, null, { nuevo: true, asociados: asoc }), false)
  assert.equal(puedeVerPdf(u(60, ['contratos.ver'], 1), m, null, { nuevo: true, asociados: [asoc[0]] }), true)
  assert.equal(puedeVerPdf(u(60, ['contratos.ver'], 1), m, null, { nuevo: true, asociados: [] }), false) // sin asignar: nadie más
  // la titular: solo con la novedad, solo si el CDP está asignado a SU contrato
  assert.equal(puedeVerPdf(u(11, [], 1), m, null, { nuevo: true, asociados: asoc, titular: false }), false)
  assert.equal(puedeVerPdf(u(11, [], 1), m, null, { nuevo: true, asociados: asoc, titular: true }), true)
  assert.equal(puedeVerPdf(u(11, [], 1), m, null, { nuevo: true, asociados: [asoc[1]], titular: true }), false)
  assert.equal(puedeVerPdf(u(99, [], 1), m, null, { nuevo: true, asociados: asoc, titular: true }), false)
  assert.equal(puedeVerPdf(u(11, [], 1), { ...m, tipo: 'rp' }, null, { nuevo: true, asociados: [asoc[0]], titular: true }), true) // también el RP que es suyo
})

test('la lectura: «2.000» y «$2.000.000» no se confunden con un año; el año partido sí se arregla; el validador acepta 2026', async () => {
  assert.equal(M.normalizarOcr('Vigencia: 2.026'), 'Vigencia: 2026')
  assert.equal(M.normalizarOcr('Septiembre $2.000'), 'Septiembre $2.000')
  assert.equal(M.normalizarOcr('Octubre 2.000.000,00'), 'Octubre 2.000.000,00')
  assert.equal(M.normalizarOcr('Noviembre 2.045.000'), 'Noviembre 2.045.000')
  const rp = { numero: '1', fecha: '2026-01-02', valor: 10, cdpNumero: '2', tipo: 'inicial', vigencia: '2026' }
  assert.equal(M.validarRp(rp).ok, true)
  assert.equal(M.validarRp({ ...rp, vigencia: '26' }).ok, false)
  const prog = M.analizarRp('REGISTRO PRESUPUESTAL DE COMPROMISOS Registro No. 1370 Programación de Pagos Septiembre $2.000.000,00 Octubre $2.000,00 Noviembre 4.000.000,00 ' + 'relleno inventado '.repeat(15))
  assert.deepEqual(prog.campos.programacion.map((p) => p.valor), [2000000, 2000, 4000000]) // el valor muy bajo se conserva, pero se avisa
  assert.ok(prog.advertencias.some((a) => a.campo === 'programacion' && /muy bajo/.test(a.mensaje)))
})

test('la imagen: el número de la adición (pegado al del contrato) trae su recorte; los campos del catálogo sin valor conocido son dudosos', async () => {
  const palabras = [{ texto: 'ADICION', conf: 90, x0: 0, y0: 0, x1: 50, y1: 10 }, { texto: '2026021213-1', conf: 88, x0: 60, y0: 0, x1: 160, y1: 10 }]
  const ev = M.evidenciaPorCampo(palabras, { contratoNumero: '2026021213', adicionNumero: '1' })
  assert.ok(ev.contratoNumero && ev.adicionNumero)
  assert.deepEqual(ev.adicionNumero, ev.contratoNumero)
  assert.deepEqual(M.dudososPorCatalogo({ bpin: '202600000000098', mga: '', rubro: '2.3.2' }, { bpin: [], rubro: ['2.3.2'] }), ['bpin'])
})

test('SIN las novedades de CDP y RP, el PDF se comporta idéntico a antes: autorización por el componente de quien lo subió y sin titular', async () => {
  const { puedeVerPdf } = await import('../server/src/routes/archivosPdf.js')
  const m = { tipo: 'cdp', contratoId: null, subidoPor: 50, componenteId: 1, referencia: '902' }
  const u = (id, permisos, componenteId) => ({ id, rol: 'usuario', permisos, componenteId })
  const asoc = [{ contratoId: 2, componenteId: 2, userId: 12 }]
  // sin `nuevo`: lo de antes (componente de quien lo subió; quien lo subió sin permiso de montos no; la titular no)
  assert.equal(puedeVerPdf(u(60, ['contratos.ver'], 1), m, null, { asociados: asoc, titular: true }), true)
  assert.equal(puedeVerPdf(u(60, ['contratos.ver'], 2), m, null, { asociados: asoc }), false)
  assert.equal(puedeVerPdf(u(50, ['contratos.cdp-rp'], 1), m, null), false)
  assert.equal(puedeVerPdf(u(12, [], 2), m, null, { asociados: asoc, titular: true }), false)
  // con `nuevo` cambia
  assert.equal(puedeVerPdf(u(12, [], 2), m, null, { nuevo: true, asociados: asoc, titular: true }), true)
})
