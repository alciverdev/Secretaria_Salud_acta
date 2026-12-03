import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { analizarAdicion, calcularAdicion, camposAdicionVacios, rpTexto, unirPagosAdiciones } from '../shared/contratos/index.js'

// NOVEDAD:contratos-adiciones-pago-unico — SOLO datos inventados («PRUEBA UNO PRUEBA DOS», cédulas 1000000001…, contrato 2026029001): nunca datos reales.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adiciones-pago-unico-'))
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

// ---------- datos de prueba: el cronograma guardado tal como lo dejan el acta (pagos parciales incluidos) y las adiciones ----------
const mes = (y, m) => `${y}-${String(m).padStart(2, '0')}`
const ultimo = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
/** Cronograma del acta: pagos por mes completo y un último pago parcial (del 1 hasta `diaFin` del mes del fin). */
function pagosActa({ y = 2026, mFin = 10, diaFin = 3, mensualidad = 3861676, informe = 'INFORME DE ACTIVIDAD INVENTADO' } = {}) {
  const lista = []
  let item = 0
  for (let k = 8; k >= 1; k--) { // ocho meses completos y el parcial: el pago parcial es el 9
    let yy = y
    let m = mFin - k
    while (m < 1) { m += 12; yy-- }
    lista.push({ item: ++item, fecha: `${mes(yy, m)}-${ultimo(yy, m)}`, desde: `${mes(yy, m)}-01`, hasta: `${mes(yy, m)}-${ultimo(yy, m)}`, valor: mensualidad, descripcion: `PAGO ${item}`, origen: 'acta', reparto: [] })
  }
  const finMes = `${mes(y, mFin)}-${String(diaFin).padStart(2, '0')}`
  lista.push({ item: ++item, fecha: finMes, desde: `${mes(y, mFin)}-01`, hasta: finMes, valor: Math.round((mensualidad * diaFin) / 30), descripcion: informe, origen: 'acta', reparto: [] })
  return lista
}
/** Lo que se guarda al cargar una adición: los pagos calculados con su reparto, numerados a continuación (sin tocar nada de lo anterior). */
function guardadas(pagos, o) {
  const c = calcularAdicion(o)
  assert.equal(c.ok, true, JSON.stringify(o))
  let item = Math.max(...pagos.map((p) => p.item))
  return { calc: c, pagos: [...pagos, ...c.filas.map((f) => ({ item: ++item, fecha: '', desde: f.desde, hasta: f.hasta, valor: f.valor, descripcion: f.descripcion, origen: 'calculado', reparto: f.reparto }))] }
}
const AD = { meses: 2, dias: 19, valorAdicion: 10169080, mensualidad: 3861676, rp1: '1370', rp2: '10027', numeroAdicion: 1 }

// ---------- el caso del ejemplo: cambio de RP a mitad de mes ----------
test('el cambio de RP a mitad de mes es UN solo pago: mes completo, valor total, misma fecha de pago y mismo informe; el reparto es informativo y los pagos siguientes se renumeran', () => {
  const { pagos } = guardadas(pagosActa(), { ...AD, finOriginal: '2026-10-03' })
  assert.deepEqual(pagos.map((p) => p.item), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) // lo guardado: dos pagos separados (9 parcial y 10 calculado)
  const antes = JSON.stringify(pagos)
  const u = unirPagosAdiciones(pagos, { rpActa: '1370' })
  assert.equal(JSON.stringify(pagos), antes) // no modifica lo que recibe
  assert.deepEqual(u.map((p) => p.item), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) // noviembre pasa a 10 y diciembre a 11
  const p9 = u[8]
  assert.equal(p9.item, 9)
  assert.equal(p9.desde, '2026-10-01')
  assert.equal(p9.hasta, '2026-10-31') // el mes completo
  assert.equal(p9.valor, 3861676)
  assert.equal(p9.fecha, '2026-10-03') // la fecha de pago del pago 9, sin cambios
  assert.equal(p9.descripcion, 'INFORME DE ACTIVIDAD INVENTADO') // el texto del informe del pago 9, sin cambios
  assert.equal(p9.origen, 'acta')
  assert.deepEqual(p9.reparto, [{ rp: '1370', valor: 386168, dias: 3, adicion: false }, { rp: '10027', valor: 3475508, dias: 27, adicion: true }])
  assert.equal(p9.reparto.reduce((s, r) => s + r.valor, 0), p9.valor)
  assert.equal(p9.rp, 'RP 1 (1370) y RP 2 (10027)')
  assert.deepEqual([u[9].desde, u[9].hasta, u[9].valor, u[9].fecha], ['2026-11-01', '2026-11-30', 3861676, ''])
  assert.deepEqual([u[10].desde, u[10].hasta, u[10].valor], ['2026-12-01', '2026-12-22', 2831896])
  // ya no existe el pago calculado de la mitad del mes (04/10 al 31/10) ni su nota
  assert.equal(u.some((p) => p.desde === '2026-10-04'), false)
  assert.equal(JSON.stringify(u).includes('ya está en el pago anterior'), false)
  // cada pago indica de qué RP sale
  assert.deepEqual(u.map((p) => p.rp), [...Array(8).fill('RP 1 (1370)'), 'RP 1 (1370) y RP 2 (10027)', 'RP 2 (10027)', 'RP 2 (10027)'])
  // el total de la adición no cambia: suma del valor de los pagos = valor del contrato + adición
  assert.equal(u.reduce((s, p) => s + p.valor, 0), pagos.reduce((s, p) => s + p.valor, 0))
})

test('cualquier número de pago y de días: pocos y muchos días de cada lado; un pago por mes, siempre 30 días entre los dos RP y el total es el del mes', () => {
  let n = 0
  for (const diaFin of [1, 2, 3, 7, 14, 15, 16, 22, 27, 28, 29]) {
    for (const mFin of [3, 4, 9, 10, 11]) {
      const m = 2500000 + diaFin * 1000 // mensualidad que no es múltiplo de 30
      const acta = pagosActa({ mFin, diaFin, mensualidad: m })
      const { pagos, calc } = guardadas(acta, { finOriginal: `2026-${String(mFin).padStart(2, '0')}-${String(diaFin).padStart(2, '0')}`, meses: 1, dias: 12, valorAdicion: Math.round((m * 42) / 30), mensualidad: m, rp1: '11', rp2: '22', numeroAdicion: 1 })
      const u = unirPagosAdiciones(pagos, { rpActa: '11' })
      const k = acta.length // el pago parcial del acta es el último del acta
      assert.equal(u.length, pagos.length - 1, `${mFin}/${diaFin}`)
      assert.deepEqual(u.map((p) => p.item), u.map((_, i) => i + 1)) // numeración corrida sin huecos
      const p = u[k - 1]
      assert.equal(p.desde, `2026-${String(mFin).padStart(2, '0')}-01`)
      assert.equal(p.hasta, calc.filas[0].hasta)
      assert.equal(p.valor, acta.at(-1).valor + calc.filas[0].valor)
      assert.equal(p.fecha, acta.at(-1).fecha)
      assert.equal(p.descripcion, acta.at(-1).descripcion)
      assert.equal(p.reparto[0].dias, diaFin)
      assert.equal(p.reparto[0].dias + p.reparto[1].dias, 30)
      assert.equal(p.reparto.reduce((s, r) => s + r.valor, 0), p.valor)
      assert.ok(u.every((x) => /^RP [12]/.test(x.rp)))
      n++
    }
  }
  assert.equal(n, 55)
})

// ---------- cuándo NO se une ----------
test('si la adición empieza justo al inicio de un mes no se une ni se reparte nada, y no se renumera', () => {
  for (const fin of ['2026-09-30', '2026-10-31', '2026-02-28']) {
    const [y, m] = fin.split('-').map(Number)
    const acta = pagosActa({ y, mFin: m, diaFin: ultimo(y, m), mensualidad: 1000000 }) // el último pago del acta es un mes completo
    const { pagos } = guardadas(acta, { finOriginal: fin, meses: 2, dias: 0, valorAdicion: 2000000, mensualidad: 1000000, rp1: '1', rp2: '2', numeroAdicion: 1 })
    const u = unirPagosAdiciones(pagos, { rpActa: '1' })
    assert.equal(u.length, pagos.length, fin)
    assert.deepEqual(u.map((p) => p.item), pagos.map((p) => p.item), fin)
    assert.deepEqual(u.map((p) => [p.desde, p.hasta, p.valor]), pagos.map((p) => [p.desde, p.hasta, p.valor]), fin)
    assert.equal(u.at(-1).rp, 'RP 2 (2)')
    assert.equal(u[acta.length - 1].rp, 'RP 1 (1)')
    assert.ok(u.slice(acta.length).every((p) => p.reparto.length === 1 && p.reparto[0].adicion === true))
  }
})

test('sin RP 2 en la adición todo sale del RP 1 y nada se une (cálculo, lectura del cronograma guardado y vista previa)', () => {
  const o = { ...AD, rp2: '', finOriginal: '2026-10-03' }
  const { pagos } = guardadas(pagosActa(), o)
  const u = unirPagosAdiciones(pagos, { rpActa: '1370' })
  assert.equal(u.length, pagos.length) // nada se une
  assert.deepEqual(u.map((p) => p.item), pagos.map((p) => p.item))
  assert.ok(u.every((p) => p.rp === 'RP 1 (1370)'), JSON.stringify(u.map((p) => p.rp)))
  assert.ok(u.slice(9).every((p) => p.reparto.length === 1 && p.reparto[0].adicion === false && p.reparto[0].rp === '1370'))
  assert.equal(u[9].reparto[0].valor, pagos[9].valor) // el valor del pago no cambia
  // vista previa: el mismo resultado
  const v = calcularAdicion({ ...o, pagoUnico: true, ultimoPago: { item: 9, desde: '2026-10-01', hasta: '2026-10-03', fecha: '2026-10-03', descripcion: 'X', valor: 386168 } })
  assert.equal(v.ok, true)
  assert.ok(v.filas.every((f) => !f.pago && f.rp === 'RP 1 (1370)' && f.reparto.length === 1 && f.reparto[0].adicion === false))
  assert.deepEqual(v.filas.map((f) => f.item), [10, 11, 12]) // sin unión no se renumera
  assert.equal(v.suma, 10169080)
})

// ---------- vista previa ----------
test('vista previa: con RP 2 el primer pago se une al parcial ya cargado, numera los pagos y cada uno dice su RP; la suma de la adición no cambia', () => {
  const ultimoPago = { item: 9, desde: '2026-10-01', hasta: '2026-10-03', fecha: '2026-10-03', descripcion: 'INFORME DE ACTIVIDAD INVENTADO', valor: 386168 }
  const base = { ...AD, finOriginal: '2026-10-03' }
  const v = calcularAdicion({ ...base, pagoUnico: true, ultimoPago })
  assert.equal(v.suma, 10169080)
  assert.deepEqual(v.filas.map((f) => f.item), [9, 10, 11])
  assert.deepEqual(v.filas[0].pago, { item: 9, desde: '2026-10-01', hasta: '2026-10-31', fecha: '2026-10-03', descripcion: 'INFORME DE ACTIVIDAD INVENTADO', valor: 3861676 })
  assert.deepEqual(v.filas[0].reparto, [{ rp: '1370', valor: 386168, dias: 3, adicion: false }, { rp: '10027', valor: 3475508, dias: 27, adicion: true }])
  assert.deepEqual(v.filas.map((f) => f.rp), ['RP 1 (1370) y RP 2 (10027)', 'RP 2 (10027)', 'RP 2 (10027)'])
  assert.ok(v.filas.slice(1).every((f) => !f.pago))
  // lo mismo que el cronograma leído después de guardar (mismos números de pago)
  const { pagos } = guardadas(pagosActa(), base)
  assert.deepEqual(unirPagosAdiciones(pagos, { rpActa: '1370' }).slice(8).map((p) => p.item), v.filas.map((f) => f.item))
  // si el último pago no es del mismo mes (la adición empieza a mitad de otro mes), no se une
  const otro = calcularAdicion({ ...base, pagoUnico: true, ultimoPago: { ...ultimoPago, desde: '2026-09-01', hasta: '2026-09-03' } })
  assert.ok(otro.filas.every((f) => !f.pago))
  // sin la opción, la vista previa es idéntica a la de hoy
  const sin = calcularAdicion(base)
  assert.deepEqual(calcularAdicion({ ...base, pagoUnico: false, ultimoPago }), sin)
  assert.ok(sin.filas.every((f) => !('rp' in f) && !('pago' in f)))
  assert.deepEqual(sin.filas.map((f) => f.item), [1, 2, 3])
})

// ---------- dos adiciones seguidas ----------
test('dos adiciones seguidas que cambian de RP en el mismo mes: sigue siendo un solo pago con los tres RP y se renumera una sola vez por unión', () => {
  const m = 3861676
  let r = guardadas(pagosActa({ mensualidad: m }), { finOriginal: '2026-10-03', meses: 0, dias: 10, valorAdicion: Math.round((m * 10) / 30), mensualidad: m, rp1: '1370', rp2: '10027', numeroAdicion: 1 }) // fin 13/10
  assert.equal(r.calc.finNuevo, '2026-10-13')
  r = guardadas(r.pagos, { finOriginal: '2026-10-13', meses: 1, dias: 17, valorAdicion: Math.round((m * 47) / 30), mensualidad: m, rp1: '10027', rp2: '10028', numeroAdicion: 2 }) // fin 30/11
  const u = unirPagosAdiciones(r.pagos, { rpActa: '1370' })
  const octubre = u.filter((p) => p.desde.startsWith('2026-10'))
  assert.equal(octubre.length, 1) // octubre es un solo pago
  assert.deepEqual([octubre[0].desde, octubre[0].hasta, octubre[0].fecha], ['2026-10-01', '2026-10-31', '2026-10-03'])
  assert.equal(octubre[0].item, 9)
  assert.deepEqual(octubre[0].reparto.map((x) => [x.rp, x.dias]), [['1370', 3], ['10027', 10], ['10028', 17]])
  assert.equal(octubre[0].reparto.reduce((s, x) => s + x.valor, 0), octubre[0].valor)
  assert.equal(octubre[0].rp, 'RP 1 (1370) y RP 2 (10027) y RP 2 (10028)')
  assert.deepEqual(u.map((p) => p.item), u.map((_, i) => i + 1))
  assert.equal(u.length, r.pagos.length - 2) // dos uniones: octubre con cada una
  assert.equal(u.at(-1).hasta, '2026-11-30')
  assert.equal(u.at(-1).rp, 'RP 2 (10028)')
})

test('dos adiciones seguidas donde la segunda empieza justo al inicio de un mes: solo se une donde el RP cambia a mitad de mes', () => {
  const m = 1000000
  let r = guardadas(pagosActa({ mensualidad: m, diaFin: 3 }), { finOriginal: '2026-10-03', meses: 0, dias: 27, valorAdicion: 900000, mensualidad: m, rp1: '1', rp2: '2', numeroAdicion: 1 }) // fin 30/10: mes completo
  r = guardadas(r.pagos, { finOriginal: r.calc.finNuevo, meses: 1, dias: 0, valorAdicion: m, mensualidad: m, rp1: '2', rp2: '3', numeroAdicion: 2 })
  const u = unirPagosAdiciones(r.pagos, { rpActa: '1' })
  assert.equal(u.length, r.pagos.length - 1) // solo la primera adición se une (la segunda empieza el 1 de noviembre)
  assert.equal(u.find((p) => p.desde === '2026-11-01').rp, 'RP 2 (3)')
  assert.equal(u.find((p) => p.item === 9).rp, 'RP 1 (1) y RP 2 (2)')
})

// ---------- robustez ----------
test('entradas raras no lanzan, no modifican lo recibido y sin pagos calculados todo queda igual', () => {
  for (const x of [null, undefined, 5, 'x', {}, [], [null, 3, 'a'], [{ item: 1 }], [{ item: 'x', origen: 'calculado', reparto: 5 }]]) assert.doesNotThrow(() => unirPagosAdiciones(x, { rpActa: 5 }))
  assert.deepEqual(unirPagosAdiciones(null), [])
  const acta = pagosActa()
  const u = unirPagosAdiciones(acta, { rpActa: '1370' })
  assert.deepEqual(u.map((p) => { const q = { ...p }; delete q.rp; return q }), acta) // sin adiciones: los pagos del acta pasan igual (solo se les agrega `rp`)
  assert.ok(u.every((p) => p.rp === 'RP 1 (1370)'))
  // sin montos (valor null): nunca se une (no se pueden sumar) y no lanza
  const { pagos } = guardadas(acta, { ...AD, finOriginal: '2026-10-03' })
  const nulos = pagos.map((p) => ({ ...p, valor: null }))
  assert.equal(unirPagosAdiciones(nulos, { rpActa: '1370' }).length, nulos.length)
  assert.equal(rpTexto(undefined), '')
  assert.equal(rpTexto([{ rp: '', adicion: true }]), 'RP 2')
})

// ---------- la novedad: registro, guía, pantallas ----------
test('la novedad está registrada: nueva, no interna, con su guía solo para quien carga adiciones, después de «seguridad-ronda-1» y antes de «primera-apertura»', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-adiciones-pago-unico')
  assert.ok(n && !n.interna)
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'seguridad-ronda-1')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'contratos-adiciones-rp2-valor')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 2].id, 'contratos-cronograma-saldos') // NOVEDAD:contratos-cronograma-saldos y contratos-pagos-marcados van después de «contratos-adiciones-rp2-valor»
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 29].id, 'primera-apertura')
  assert.deepEqual(n.requiere, ['contratos-adiciones'])
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.adiciones'])
  assert.ok(n.corto.split(/\s+/).length <= 8, n.corto)
  assert.deepEqual(n.pasos.map((p) => p.objetivo), ['adiciones-pagos', 'ficha-cronograma'])
  assert.equal(n.pasos[1].llevaA, 'contrato')
  assert.ok(n.pasos.every((p) => p.ejemplo.etiqueta.startsWith('Ejemplo ilustrativo')))
  const { GUIA } = await import('../shared/guia.js')
  const pasos = GUIA.find((m) => m.modulo === 'contratos').pasos.filter((p) => p.novedad === 'contratos-adiciones-pago-unico')
  assert.deepEqual(pasos.map((p) => p.objetivo), ['adiciones-pagos', 'ficha-cronograma'])
  assert.ok(pasos.every((p) => p.perm.includes('contratos.adiciones') && p.perm.includes('usuarios.admin')))
  assert.equal(pasos[1].llevaA, 'contrato')
  assert.equal(pasos[1].objetivoActa, 'ficha-cronograma')
  // los data-guia existen en el código y ningún paso seguido repite el resaltado
  assert.ok(fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8').includes('data-guia="adiciones-pagos"'))
  assert.ok(fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8').includes('data-guia="ficha-cronograma"'))
  const seguidos = GUIA.find((m) => m.modulo === 'contratos').pasos.map((p) => p.objetivo)
  for (let i = 1; i < seguidos.length; i++) assert.notEqual(seguidos[i], seguidos[i - 1], `paso ${i}: repite el resaltado`)
  // la guía solo sale a quien tiene el permiso y con la novedad aprobada
  const { guiaCompleta } = await import('../shared/guia.js')
  const ctx = (aprobadas, permisos) => ({ aprobada: (id) => aprobadas.includes(id), permitido: (p) => permisos.includes(p), ruta: () => true })
  const todas = ['guia-por-modulo', 'contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica', 'contratos-adiciones']
  const titulos = (c) => guiaCompleta(c, 'contratos').map((p) => p.titulo)
  assert.ok(titulos(ctx([...todas, 'contratos-adiciones-pago-unico'], ['contratos.adiciones'])).includes('Pagos y su RP'))
  assert.ok(titulos(ctx([...todas, 'contratos-adiciones-pago-unico'], ['contratos.adiciones'])).includes('Cronograma de pagos'))
  assert.ok(!titulos(ctx(todas, ['contratos.adiciones'])).includes('Pagos y su RP')) // sin la novedad no
  assert.ok(!titulos(ctx([...todas, 'contratos-adiciones-pago-unico'], ['contratos.ver'])).includes('Pagos y su RP')) // sin el permiso no
  assert.ok(!titulos(ctx([...todas, 'contratos-adiciones-pago-unico'], ['contratos.actas'])).includes('Cronograma de pagos'))
  assert.match(fs.readFileSync('package.json', 'utf8'), /test\/contratos-adiciones-pago-unico\.test\.js/)
})

test('el código de las pantallas y del servidor está condicionado a la novedad y marcado', () => {
  const rutas = fs.readFileSync('server/src/routes/contratos.js', 'utf8')
  assert.match(rutas, /adicionesPagoUnicoActivo\(req\)/)
  assert.match(rutas, /pagoUnico \? unirPagosAdiciones\(pagos/)
  assert.match(fs.readFileSync('server/src/gestion.js', 'utf8'), /adicionesPagoUnicoActivo[\s\S]*'contratos-adiciones-pago-unico'/)
  const a = fs.readFileSync('src/pages/contratos/Adiciones.tsx', 'utf8')
  assert.match(a, /k\.pagoUnico \? <PagoUnico/)
  assert.match(a, /NOVEDAD:contratos-adiciones-pago-unico/)
  const f = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  assert.match(f, /d\.pagoUnico && p\.rp/)
  assert.match(f, /NOVEDAD:contratos-adiciones-pago-unico/)
  // el guardado no usa la opción: lo que se guarda es lo mismo con o sin la novedad
  assert.equal(/pagoUnico/.test(fs.readFileSync('server/src/datos.js', 'utf8')), false)
})

// ---------- el servidor: con y sin la novedad ----------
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

const pesosTxt = (n) => `$ ${Number(n).toLocaleString('es-CO')},00`
function textoAdicion() {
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
    `VALOR ADICIONAL OCHO MILLONES DE PESOS (${pesosTxt(2633333)}) ML.`,
    `VALOR TOTAL DEL\nCONTRATO\nDIEZ MILLONES DE PESOS (${pesosTxt(10633333)}) ML.`,
    'PLAZO INICIAL: OCHO (8) MESES.',
    'PLAZO ADICIONAL: DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'PLAZO TOTAL: DIEZ (10) MESES Y DIECINUEVE (19) DÍAS CALENDARIO',
    'Entre los suscritos, PERSONA DE EJEMPLO UNO, identificada con la cédula de ciudadanía No. 1.000.000.099 expedida en Ninguna, en su condición de Secretaria de Salud del Departamento del Cesar, hemos decidido celebrar la presente adición y prorroga al Contrato en mención, previas las siguientes consideraciones:',
    'PRIMERO: PRORROGAR al PLAZO inicial del Contrato DOS (02) MESES Y DIECINUEVE (19) DÍAS CALENDARIO y, en consecuencia, MODIFICAR la Cláusula 2 – plazo, la cual quedará así:',
    `SEGUNDO: ADICIONAR al valor inicial del Contrato en la suma de OCHO MILLONES DE PESOS (${pesosTxt(2633333)}) ML, y, en consecuencia, MODIFICAR la Cláusula 3 – Valor del Contrato y Forma de pago, la cual quedará así:`,
    'Cláusula 3 – Valor del Contrato y Forma de pago',
    `El presupuesto oficial estimado del presente contrato asciende a la suma de: DIEZ MILLONES DE PESOS (${pesosTxt(10633333)}) ML, Soportado en el Certificado de Disponibilidad Presupuestal No ${cdps} por concepto de talento humano.`,
    `El Departamento pagará el valor del contrato de la siguiente manera: MENSUALIDADES CUMPLIDAS, equivalentes a la suma de UN MILLÓN DE PESOS (${pesosTxt(1000000)}) ML , por mes de prestación de servicio, y el valor restante se pagará de acuerdo con la fracción del mes ejecutado.`,
    `TERCERO. – IMPUTACIÓN PRESUPUESTAL: El valor de la presente adición se hará con cargo al Certificado de Disponibilidad Presupuestal .   124 del 05 de septiembre de 2041, con rubro presupuestal  05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 por concepto de talento humano.`,
    'SEXTO. – PERFECCIONAMIENTO: El presente documento se perfecciona con la firma electrónica de las partes.',
    'Proyectó\nPersona Inventada – Abogada contratista.',
  ].join('\n')
}
const CRONO = [[1, '2041-02-02', '2041-02-28', 900000], ...[3, 4, 5, 6, 7, 8, 9].map((m, i) => [i + 2, `2041-0${m}-01`, `2041-0${m}-${m === 4 || m === 6 || m === 9 ? '30' : '31'}`, 1000000]), [9, '2041-10-01', '2041-10-03', 100000]]
const filaActa = (numero, cedula, n) => ({
  numeroActa: `AIC-SSA-${n}-2041`, numeroContrato: numero, identificacionContratista: cedula, valorContrato: 8000000, fechaSuscripcion: '2041-01-29', fechaInicio: '2041-02-02', fechaFin: '2041-10-03', plazoMeses: 8, plazoDias: 0,
  cdp: { numero: '123', valor: 10000000, fecha: '2041-01-20' }, rp: { numero: '456', valor: 8000000, fecha: '2041-01-30' },
  supervisores: [{ identificacion: '2000000002', nombre: 'PERSONA SUPERVISORA INVENTADA', fechaDesignacion: '2041-02-02' }],
  cronograma: CRONO.map(([item, d, h, valor]) => ({ item, fecha: h, descripcion: `PERIODO ${d} AL ${h}`, desde: d, hasta: h, valor })),
})
const T = {}

test('servidor: con la novedad la ficha trae UN pago para el mes del cambio de RP (con su RP y su reparto); sin ella o al quitarla, es idéntica a hoy y lo guardado nunca cambia', async () => {
  for (const id of ['contratos-carga', 'contratos-actas-inicio', 'contratos-ficha-unica']) await aprobar(id)
  await aprobar('contratos-adiciones')
  await reiniciarLimites()
  T.admin = (await call('POST', '/api/session', { body: { usuario: 'admin', clave: 'Admin-1234' } })).data.token
  const comp = (await call('POST', '/api/componentes', { body: { nombre: 'Salud Ambiental', sigla: 'SA' }, token: T.admin })).data.componente
  const c = (await call('POST', '/api/contratos/guardar', { body: { filas: [{ numeroContrato: '2026029001', numeroDocumento: '1000000001', tipoDocumento: 'CC', nombres: 'Prueba Uno', apellidos: 'Prueba Dos', objeto: 'PRESTACIÓN DE SERVICIOS PROFESIONALES PARA EL COMPONENTE DE SALUD AMBIENTAL', componenteTexto: 'SALUD AMBIENTAL', plazoMeses: 8, plazoDias: 0, valorTotal: 8000000, mensualidad: 1000000, baseFraccion: 30, cdpNumero: '123', componenteId: comp.id }] }, token: T.admin })).data.resultados[0]
  assert.equal(c.estado, 'creado', JSON.stringify(c))
  const a = await call('POST', '/api/contratos/actas/guardar', { body: { filas: [{ ...filaActa('2026029001', '1000000001', 9001), contratoId: c.contratoId }] }, token: T.admin })
  assert.equal(a.data.resultados[0].estado, 'creado', JSON.stringify(a.data))
  T.id = c.contratoId
  T.comp = comp.id
  // vista previa SIN la novedad: idéntica a hoy (sin pagoUnico, sin «rp»); CON ella manda el último pago del cronograma y numera a continuación
  const previa = async () => (await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: textoAdicion() }, token: T.admin })).data
  const p0 = await previa()
  assert.equal(p0.calculo.pagoUnico, undefined)
  assert.ok(p0.calculo.filas.every((f) => !('rp' in f) && !('pago' in f)))
  assert.deepEqual(p0.calculo.filas.map((f) => f.item), [1, 2, 3])
  await aprobar('contratos-adiciones-pago-unico')
  await reiniciarLimites()
  const p1 = await previa()
  assert.equal(p1.calculo.pagoUnico, true)
  assert.deepEqual(p1.calculo.ultimoPago, { item: 9, desde: '2041-10-01', hasta: '2041-10-03', fecha: '2041-10-03', descripcion: 'PERIODO 2041-10-01 AL 2041-10-03', valor: 100000 })
  assert.deepEqual(p1.calculo.filas.map((f) => f.item), [10, 11, 12]) // el anexo no trae el RP 2: todo sale del RP 1 y nada se une (con el RP 2 escrito, la pantalla lo une al instante)
  assert.ok(p1.calculo.filas.every((f) => f.rp === 'RP 1 (456)' && !f.pago))
  const unida = calcularAdicion({ finOriginal: '2041-10-03', meses: 2, dias: 19, valorAdicion: 2633333, mensualidad: 1000000, rp1: '456', rp2: '10027', numeroAdicion: 1, pagoUnico: true, ultimoPago: p1.calculo.ultimoPago })
  assert.deepEqual(unida.filas.map((f) => f.item), [9, 10, 11])
  assert.equal(unida.filas[0].pago.valor, 1000000)
  await aprobar('contratos-adiciones-pago-unico', false)
  await reiniciarLimites()
  const adicion = { ...camposAdicionVacios(), ...analizarAdicion(textoAdicion()).campos, rp2: { numero: '10027', valor: 2633333 } }
  const g = await call('POST', '/api/contratos/adiciones/guardar', { body: { filas: [{ ...adicion, contratoId: T.id }] }, token: T.admin })
  assert.equal(g.data.resultados[0].estado, 'creado', JSON.stringify(g.data))
  const guardado = () => JSON.stringify(datos().contrato_pagos.filter((p) => p.contrato_id === T.id).map((p) => { const q = { ...p }; delete q.id; delete q.creado; return q }))
  const ficha = async () => (await call('GET', `/api/contratos/${T.id}`, { token: T.admin })).data.contrato
  const hoy = await ficha()
  const antes = guardado()
  // SIN la novedad: dos pagos separados, sin «rp» ni «pagoUnico»
  assert.equal(hoy.cronograma.length, 12)
  assert.equal('pagoUnico' in hoy, false)
  assert.ok(hoy.cronograma.every((p) => !('rp' in p)))
  assert.deepEqual(hoy.cronograma.slice(8, 10).map((p) => [p.item, p.desde, p.hasta, p.valor]), [[9, '2041-10-01', '2041-10-03', 100000], [10, '2041-10-04', '2041-10-31', 900000]])
  // CON la novedad
  await aprobar('contratos-adiciones-pago-unico')
  await reiniciarLimites()
  const con = await ficha()
  assert.equal(con.pagoUnico, true)
  assert.equal(con.cronograma.length, 11)
  assert.deepEqual(con.cronograma.map((p) => p.item), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  const p9 = con.cronograma[8]
  assert.deepEqual([p9.desde, p9.hasta, p9.valor, p9.fecha, p9.descripcion], ['2041-10-01', '2041-10-31', 1000000, '2041-10-03', 'PERIODO 2041-10-01 AL 2041-10-03'])
  assert.deepEqual(p9.reparto, [{ rp: '456', valor: 100000, dias: 3, adicion: false }, { rp: '10027', valor: 900000, dias: 27, adicion: true }])
  assert.equal(p9.rp, 'RP 1 (456) y RP 2 (10027)')
  assert.ok(con.cronograma.every((p) => /^RP [12]/.test(p.rp)))
  assert.deepEqual(con.cronograma.slice(9).map((p) => [p.item, p.desde, p.rp]), [[10, '2041-11-01', 'RP 2 (10027)'], [11, '2041-12-01', 'RP 2 (10027)']])
  assert.equal(guardado(), antes) // lo guardado no cambia
  // la adición 1 ya está cargada: la vista previa no calcula nada, pero la respuesta no se rompe
  const pv = await call('POST', '/api/contratos/adiciones/analizar', { body: { texto: textoAdicion() }, token: T.admin })
  assert.equal(pv.status, 200)
  assert.equal(pv.data.yaCargada, true)
  assert.equal(pv.data.calculo, null)
  // al quitar la aprobación todo vuelve a ser como hoy
  await aprobar('contratos-adiciones-pago-unico', false)
  await reiniciarLimites()
  const otra = await ficha()
  assert.deepEqual(otra.cronograma, hoy.cronograma)
  assert.equal('pagoUnico' in otra, false)
  assert.equal(guardado(), antes)
})

test('servidor: quien no ve montos recibe el pago unido sin ninguna cifra', async () => {
  await aprobar('contratos-adiciones-pago-unico')
  await reiniciarLimites()
  // un usuario que solo manda enlaces ve el contrato pero no los montos
  for (const id of ['admin-componente-permisos', 'permisos-modulo', 'historial', 'primer-ingreso-cedula']) await aprobar(id)
  await aprobar('contratos-adiciones-pago-unico')
  const crear = await call('POST', '/api/usuarios', { body: { usuario: 'activador.sa', nombre: 'Activador SA', clave: 'Clave-12345', componenteId: T.comp }, token: T.admin })
  assert.equal(crear.status, 201, crear.text)
  const u = crear.data.usuario
  assert.equal((await call('PUT', `/api/usuarios/${u.id}`, { body: { permisos: ['contratos.activar'] }, token: T.admin })).status, 200)
  const t = (await call('POST', '/api/session', { body: { usuario: 'activador.sa', clave: 'Clave-12345' } })).data.token
  const f = await call('GET', `/api/contratos/${T.id}`, { token: t })
  assert.equal(f.status, 200, f.text)
  const c = f.data.contrato
  assert.equal(c.cronograma.length, 11)
  assert.ok(c.cronograma.every((p) => p.valor === null && (p.reparto ?? []).every((r) => r.valor === null)))
  assert.equal(c.cronograma[8].rp, 'RP 1 (456) y RP 2 (10027)') // el RP no es dinero
  for (const prohibido of ['900000', '2633333', '8000000']) assert.equal(f.text.includes(prohibido), false, prohibido)
  await aprobar('contratos-adiciones-pago-unico', false)
})
