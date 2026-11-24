import { novedadAprobada } from '../../shared/control.js'
import { avisoDeDiferencia, conocidoDeRefs, normNumero, referenciasDeContrato } from '../../shared/contratos/index.js'
import { documentosParaCdpRp, escribirLocal, leerLocal } from './datos.js'
import { hasDevKey } from './security.js'
import { pg, readContent } from './store.js'

// NOVEDAD:cdp-rp-tablas (interna del proveedor) — los CDP y los RP como registros propios, con su asignación a los contratos POR SU NÚMERO (la llave es el número; no se busca contrato por contrato ni se crean cuentas).
// Tablas (se crean la primera vez que se usan, solo con la novedad aprobada; con ella apagada el esquema es el de siempre):
//   app_cdp          un CDP por número (puede respaldar a varias personas contratistas)
//   app_cdp_contrato qué contratos citan ese CDP (en su ficha, acta o adición): la asignación; sin filas = «sin asignar»
//   app_rp           un RP por número (es de UNA sola persona: contrato_id, NULL = «sin asignar»), con el número del CDP que lo respalda
// ASIGNACIÓN AUTOMÁTICA en los dos sentidos: al cargar un CDP/RP se asigna a los contratos que YA traen su número; al cargar un contrato, acta o adición se asignan los CDP/RP que YA estaban cargados con ese número
// (lo que no tiene dueño queda «sin asignar» hasta que llegue). Si el número coincide pero el valor o la fecha del documento no son los del contrato, se asigna igual con el aviso «Revisar» y NUNCA se sobrescribe nada.
// Un RP que citan contratos de VARIAS personas no se asigna solo (es de una sola): queda sin asignar con su aviso; y si ya estaba asignado y llega después otra persona que lo cita, vuelve a «sin asignar» (no se adivina). Se asocia SOLO por el número del RP. No se tocan los saldos ni los pagos (eso es de «cdp-rp-en-ficha»).

let tablas = null
/** Migración aditiva e idempotente (CREATE ... IF NOT EXISTS), sin llaves foráneas y bajo candado de asesoría (dos instancias a la vez no chocan). */
export function asegurarTablasCdpRp() {
  tablas ??= (async () => {
    const db = await pg()
    if (!db) return
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      await cli.query("SELECT pg_advisory_xact_lock(hashtext('app_cdp_rp-ddl'))")
      await cli.query(`CREATE TABLE IF NOT EXISTS app_cdp (
        id serial PRIMARY KEY, numero text NOT NULL UNIQUE, vigencia text NOT NULL DEFAULT '', fecha text NOT NULL DEFAULT '', valor bigint,
        rubro text NOT NULL DEFAULT '', bpin text NOT NULL DEFAULT '', mga text NOT NULL DEFAULT '', cuipo text NOT NULL DEFAULT '', proyecto text NOT NULL DEFAULT '', concepto text NOT NULL DEFAULT '',
        origenes jsonb NOT NULL DEFAULT '{}', avisos jsonb NOT NULL DEFAULT '[]', cargado_por int NOT NULL, componente_id int, creado timestamptz NOT NULL DEFAULT now())`)
      await cli.query(`CREATE TABLE IF NOT EXISTS app_cdp_contrato (
        id serial PRIMARY KEY, cdp_id int NOT NULL, contrato_id int NOT NULL, origen text NOT NULL DEFAULT '', aviso text NOT NULL DEFAULT '', creado timestamptz NOT NULL DEFAULT now(), UNIQUE (cdp_id, contrato_id))`)
      await cli.query(`CREATE TABLE IF NOT EXISTS app_rp (
        id serial PRIMARY KEY, numero text NOT NULL UNIQUE, fecha text NOT NULL DEFAULT '', valor bigint, cdp_numero text NOT NULL DEFAULT '', tipo text NOT NULL DEFAULT '', programacion jsonb NOT NULL DEFAULT '[]',
        reparto jsonb NOT NULL DEFAULT '[]', codigos jsonb NOT NULL DEFAULT '{}', origenes jsonb NOT NULL DEFAULT '{}', avisos jsonb NOT NULL DEFAULT '[]',
        contrato_id int, origen text NOT NULL DEFAULT '', aviso text NOT NULL DEFAULT '', cargado_por int NOT NULL, componente_id int, creado timestamptz NOT NULL DEFAULT now())`)
      await cli.query('CREATE INDEX IF NOT EXISTS app_cdp_contrato_contrato ON app_cdp_contrato (contrato_id)')
      await cli.query('CREATE INDEX IF NOT EXISTS app_rp_contrato ON app_rp (contrato_id)')
      await cli.query('COMMIT')
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  })().catch((err) => {
    tablas = null
    throw err
  })
  return tablas
}

const iso = (v) => new Date(v).toISOString()
const num = (v) => (v === null || v === undefined ? null : Number(v))
const cdpFila = (r) => r && { id: r.id, numero: r.numero, vigencia: r.vigencia ?? '', fecha: r.fecha ?? '', valor: num(r.valor), rubro: r.rubro ?? '', bpin: r.bpin ?? '', mga: r.mga ?? '', cuipo: r.cuipo ?? '', proyecto: r.proyecto ?? '', concepto: r.concepto ?? '', origenes: r.origenes ?? {}, avisos: Array.isArray(r.avisos) ? r.avisos : [], cargadoPor: r.cargado_por, componenteId: r.componente_id ?? null, creado: iso(r.creado) }
const rpFila = (r) => r && { id: r.id, numero: r.numero, fecha: r.fecha ?? '', valor: num(r.valor), cdpNumero: r.cdp_numero ?? '', tipo: r.tipo ?? '', programacion: Array.isArray(r.programacion) ? r.programacion : [], reparto: Array.isArray(r.reparto) ? r.reparto : [], codigos: r.codigos && typeof r.codigos === 'object' ? r.codigos : {}, origenes: r.origenes ?? {}, avisos: Array.isArray(r.avisos) ? r.avisos : [], contratoId: r.contrato_id ?? null, origen: r.origen ?? '', aviso: r.aviso ?? '', cargadoPor: r.cargado_por, componenteId: r.componente_id ?? null, creado: iso(r.creado) }
const siguiente = (d, clave) => {
  d.seq = d.seq ?? {}
  d.seq[clave] = (d.seq[clave] ?? 0) + 1
  return d.seq[clave]
}

const sinValor = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
const mismo = (a, b) => (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) : String(a ?? '').replace(/\s+/g, '').toLowerCase() === String(b ?? '').replace(/\s+/g, '').toLowerCase())
/**
 * RECARGA de un número que ya existe: SOLO se completa lo que estaba vacío (nunca se sobrescribe nada) y lo que el documento dice distinto en un dato ya lleno se avisa («Revisar»).
 * `existente` = la fila ya guardada (con los nombres de las columnas); `nuevos` = { columna: valor } de lo que trae el documento. → { completar: { columna: valor }, diferencias: [columna] }
 */
function completarDe(existente, nuevos) {
  const completar = {}
  const diferencias = []
  for (const [k, v] of Object.entries(nuevos)) {
    if (sinValor(v)) continue
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      // un objeto de códigos ya viene UNIDO (lo existente + lo que faltaba): se guarda solo si trae algo más
      if (Object.keys(v).length && JSON.stringify(v) !== JSON.stringify(existente[k] ?? {})) completar[k] = v
      continue
    }
    if (sinValor(existente[k])) completar[k] = v
    else if (!Array.isArray(v) && !mismo(existente[k], v)) diferencias.push(k)
  }
  return { completar, diferencias }
}
const ORIGEN_DOC = (campos) => Object.fromEntries(campos.map((k) => [k, 'documento']))

/** Completa (sin sobrescribir) un registro existente de la tabla y su espejo en archivo. → { completados: [columna], diferencias: [columna] } */
async function completarRegistro(tabla, coleccion, numero, nuevos, jsonCols = []) {
  const db = await pg()
  if (db) {
    const fila = (await db.query(`SELECT * FROM ${tabla} WHERE numero = $1`, [numero])).rows[0]
    if (!fila) return { completados: [], diferencias: [] }
    const { completar, diferencias } = completarDe(fila, nuevos)
    const cols = Object.keys(completar)
    if (!cols.length) return { completados: [], diferencias }
    const v = [numero]
    const sets = cols.map((k) => {
      v.push(jsonCols.includes(k) ? JSON.stringify(completar[k]) : completar[k])
      if (!Array.isArray(completar[k]) && completar[k] && typeof completar[k] === 'object') return `${k} = ${v.length}::jsonb` // códigos: ya vienen unidos
      const vacio = jsonCols.includes(k) ? `(${k} IS NULL OR ${k} = '[]'::jsonb)` : `(${k} IS NULL OR ${k}::text = '')`
      return `${k} = CASE WHEN ${vacio} THEN $${v.length}${jsonCols.includes(k) ? '::jsonb' : ''} ELSE ${k} END`
    })
    v.push(JSON.stringify(ORIGEN_DOC(cols)))
    await db.query(`UPDATE ${tabla} SET ${sets.join(', ')}, origenes = $${v.length}::jsonb || COALESCE(origenes, '{}'::jsonb) WHERE numero = $1`, v)
    return { completados: cols, diferencias }
  }
  const d = leerLocal()
  const fila = (d[coleccion] ?? []).find((x) => x.numero === numero)
  if (!fila) return { completados: [], diferencias: [] }
  const { completar, diferencias } = completarDe(fila, nuevos)
  const cols = Object.keys(completar)
  if (cols.length) {
    Object.assign(fila, completar)
    fila.origenes = { ...ORIGEN_DOC(cols), ...(fila.origenes ?? {}) }
    escribirLocal(d)
  }
  return { completados: cols, diferencias }
}
const NOMBRE_CAMPO = { vigencia: 'vigencia', fecha: 'fecha', valor: 'valor', rubro: 'rubro', bpin: 'BPIN', mga: 'producto MGA', cuipo: 'CUIPO', proyecto: 'proyecto', concepto: 'concepto', cdp_numero: 'CDP que lo respalda', tipo: 'tipo', programacion: 'programación', reparto: 'reparto', codigos: 'códigos' }
export const nombresDeCampos = (cols) => cols.map((c) => NOMBRE_CAMPO[c] ?? c)

/** Crea el CDP (el número es la llave). Si ya existía NO se sobrescribe nada: solo se completa lo vacío → { estado: 'creado' | 'ya-existia', cdp, completados, diferencias }. `datos` = lo que dejó validarCdp. */
export async function crearCdp(datos, { cargadoPor, componenteId = null, origenes = {}, avisos = [] }) {
  await asegurarTablasCdpRp()
  const db = await pg()
  const nuevos = { vigencia: datos.vigencia, fecha: datos.fecha, valor: datos.valor, rubro: datos.rubro, bpin: datos.bpin, mga: datos.mga, cuipo: datos.cuipo, proyecto: datos.proyecto, concepto: datos.concepto }
  if (db) {
    const ins = await db.query(
      `INSERT INTO app_cdp (numero, vigencia, fecha, valor, rubro, bpin, mga, cuipo, proyecto, concepto, cargado_por, componente_id, origenes, avisos) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (numero) DO NOTHING RETURNING *`,
      [datos.numero, datos.vigencia, datos.fecha, datos.valor, datos.rubro, datos.bpin, datos.mga, datos.cuipo, datos.proyecto, datos.concepto, cargadoPor, componenteId, JSON.stringify(origenes), JSON.stringify(avisos)],
    )
    if (ins.rows[0]) return { estado: 'creado', cdp: cdpFila(ins.rows[0]), completados: [], diferencias: [] }
    const c = await completarRegistro('app_cdp', 'cdps', datos.numero, nuevos)
    return { estado: 'ya-existia', cdp: cdpFila((await db.query('SELECT * FROM app_cdp WHERE numero = $1', [datos.numero])).rows[0]), ...c }
  }
  const d = leerLocal()
  d.cdps = d.cdps ?? []
  if (d.cdps.some((x) => x.numero === datos.numero)) {
    const c = await completarRegistro('app_cdp', 'cdps', datos.numero, nuevos)
    return { estado: 'ya-existia', cdp: cdpFila(leerLocal().cdps.find((x) => x.numero === datos.numero)), ...c }
  }
  const fila = { id: siguiente(d, 'cdps'), ...datos, cargado_por: cargadoPor, componente_id: componenteId, origenes, avisos, creado: new Date().toISOString() }
  d.cdps.push(fila)
  escribirLocal(d)
  return { estado: 'creado', cdp: cdpFila(fila), completados: [], diferencias: [] }
}

/** Igual para el RP (uno por número, de UNA sola persona). */
export async function crearRp(datos, { cargadoPor, componenteId = null, origenes = {}, avisos = [], reparto = [], codigos = {} }) {
  await asegurarTablasCdpRp()
  const db = await pg()
  const nuevos = { fecha: datos.fecha, valor: datos.valor, cdp_numero: datos.cdpNumero, tipo: datos.tipo, programacion: datos.programacion ?? [], reparto, codigos }
  const recargar = async () => {
    // los códigos (BPIN, MGA, …) se completan clave por clave: solo las que estaban vacías
    const previo = (db ? (await db.query('SELECT codigos FROM app_rp WHERE numero = $1', [datos.numero])).rows[0]?.codigos : (leerLocal().rps ?? []).find((x) => x.numero === datos.numero)?.codigos) ?? {}
    const unidos = { ...previo }
    for (const [k, v] of Object.entries(codigos)) if (sinValor(unidos[k]) && !sinValor(v)) unidos[k] = v
    const c = await completarRegistro('app_rp', 'rps', datos.numero, { ...nuevos, codigos: Object.keys(unidos).length > Object.keys(previo).length ? unidos : {} }, ['programacion', 'reparto', 'codigos'])
    return c
  }
  if (db) {
    const ins = await db.query(
      `INSERT INTO app_rp (numero, fecha, valor, cdp_numero, tipo, programacion, cargado_por, componente_id, origenes, avisos, reparto, codigos) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (numero) DO NOTHING RETURNING *`,
      [datos.numero, datos.fecha, datos.valor, datos.cdpNumero, datos.tipo, JSON.stringify(datos.programacion ?? []), cargadoPor, componenteId, JSON.stringify(origenes), JSON.stringify(avisos), JSON.stringify(reparto), JSON.stringify(codigos)],
    )
    if (ins.rows[0]) return { estado: 'creado', rp: rpFila(ins.rows[0]), completados: [], diferencias: [] }
    const c = await recargar()
    return { estado: 'ya-existia', rp: rpFila((await db.query('SELECT * FROM app_rp WHERE numero = $1', [datos.numero])).rows[0]), ...c }
  }
  const d = leerLocal()
  d.rps = d.rps ?? []
  if (d.rps.some((x) => x.numero === datos.numero)) {
    const c = await recargar()
    return { estado: 'ya-existia', rp: rpFila(leerLocal().rps.find((x) => x.numero === datos.numero)), ...c }
  }
  const fila = { id: siguiente(d, 'rps'), numero: datos.numero, fecha: datos.fecha, valor: datos.valor, cdp_numero: datos.cdpNumero, tipo: datos.tipo, programacion: datos.programacion ?? [], reparto, codigos, origenes, avisos, contrato_id: null, origen: '', aviso: '', cargado_por: cargadoPor, componente_id: componenteId, creado: new Date().toISOString() }
  d.rps.push(fila)
  escribirLocal(d)
  return { estado: 'creado', rp: rpFila(fila), completados: [], diferencias: [] }
}

export async function cdpPorNumero(numero) {
  await asegurarTablasCdpRp()
  const db = await pg()
  const n = normNumero(numero)
  return cdpFila(db ? (await db.query('SELECT * FROM app_cdp WHERE numero = $1', [n])).rows[0] : (leerLocal().cdps ?? []).find((x) => x.numero === n))
}
export async function rpPorNumero(numero) {
  await asegurarTablasCdpRp()
  const db = await pg()
  const n = normNumero(numero)
  return rpFila(db ? (await db.query('SELECT * FROM app_rp WHERE numero = $1', [n])).rows[0] : (leerLocal().rps ?? []).find((x) => x.numero === n))
}

/** Todos los CDP, del más nuevo al más viejo, con los contratos a los que están asignados: [{ ...cdp, contratos: [{ contratoId, origen, aviso }] }] (sin contratos = «sin asignar»). */
export async function listarCdp() {
  await asegurarTablasCdpRp()
  const db = await pg()
  const filas = db ? (await db.query('SELECT * FROM app_cdp ORDER BY id DESC')).rows : [...(leerLocal().cdps ?? [])].sort((a, b) => b.id - a.id)
  const enlaces = db ? (await db.query('SELECT cdp_id, contrato_id, origen, aviso FROM app_cdp_contrato ORDER BY id')).rows : leerLocal().cdp_contratos ?? []
  return filas.map((r) => ({ ...cdpFila(r), contratos: enlaces.filter((e) => e.cdp_id === r.id).map((e) => ({ contratoId: e.contrato_id, origen: e.origen ?? '', aviso: e.aviso ?? '' })) }))
}
export async function listarRp() {
  await asegurarTablasCdpRp()
  const db = await pg()
  const filas = db ? (await db.query('SELECT * FROM app_rp ORDER BY id DESC')).rows : [...(leerLocal().rps ?? [])].sort((a, b) => b.id - a.id)
  return filas.map(rpFila)
}

/** Lo que TODOS los contratos, actas y adiciones citan de CDP y de RP (con su contratoId): lo conocido de cada número. */
export async function refsTodas() {
  const refs = []
  for (const d of await documentosParaCdpRp()) for (const r of referenciasDeContrato(d)) refs.push({ ...r, contratoId: d.contratoId, componenteId: d.componenteId ?? null, userId: d.userId })
  return refs
}
/** Lo que ya se sabe de ese número por las cargas de contratos, actas y adiciones: { campos: { campo: { valor, origen } }, contratos: [ids] }. */
export async function conocidoPara(tipo, numero) {
  const n = normNumero(numero)
  const refs = await refsTodas()
  const c = conocidoDeRefs(tipo, n, refs)
  // quién cita ese número (contrato, componente y titular): sirve para decidir quién ve los montos y quién baja el PDF
  const citantes = [...new Map(refs.filter((r) => r.tipo === tipo && r.numero === n && n).map((r) => [r.contratoId, { contratoId: r.contratoId, componenteId: r.componenteId ?? null, userId: r.userId }])).values()]
  return { ...c, citantes }
}

/** Lo que el registro YA guardado tiene vacío (para avisar que una recarga lo completaría): [columna] o null si no existe. Sin montos. */
export async function vaciosDe(tipo, numero) {
  const r = tipo === 'cdp' ? await cdpPorNumero(numero) : await rpPorNumero(numero)
  if (!r) return null
  const campos = tipo === 'cdp' ? ['vigencia', 'fecha', 'valor', 'rubro', 'bpin', 'mga', 'cuipo', 'proyecto', 'concepto'] : ['fecha', 'valor', 'cdpNumero', 'tipo', 'programacion']
  return campos.filter((k) => r[k] === null || r[k] === undefined || r[k] === '' || (Array.isArray(r[k]) && !r[k].length))
}

/**
 * Los contratos a los que está asignado un CDP o un RP YA guardado, con su componente y su titular: [{ contratoId, componenteId, userId }]. Vacío = sin asignar (o no existe).
 * Es la base de quién ve los montos y quién descarga el PDF de ese número.
 */
export async function contratosAsociados(tipo, numero) {
  const n = normNumero(numero)
  if (!n) return []
  const docs = await documentosParaCdpRp()
  const ids = new Set()
  if (tipo === 'cdp') {
    const c = (await listarCdp()).find((x) => x.numero === n)
    for (const e of c?.contratos ?? []) ids.add(e.contratoId)
  } else {
    const r = await rpPorNumero(n)
    if (r?.contratoId !== null && r?.contratoId !== undefined) ids.add(r.contratoId)
  }
  return docs.filter((d) => ids.has(d.contratoId)).map((d) => ({ contratoId: d.contratoId, componenteId: d.componenteId ?? null, userId: d.userId }))
}

/**
 * Catálogo de valores conocidos (BPIN, MGA, CUIPO, rubro y vigencia) sacado de lo YA confirmado y cargado: los CDP, los RP y los rubros del contrato, el acta y las adiciones. Sirve para corregir por cercanía lo que el OCR lea mal
 * (siempre visible: la pantalla lo marca «corregido por valor conocido» y la persona confirma). No lleva montos.
 */
export async function catalogoConocido() {
  const sets = { bpin: new Set(), mga: new Set(), cuipo: new Set(), rubro: new Set(), vigencia: new Set() }
  const poner = (o) => {
    for (const k of Object.keys(sets)) if (o?.[k]) sets[k].add(String(o[k]).trim())
  }
  for (const c of await listarCdp()) poner(c)
  for (const r of await listarRp()) poner(r.codigos)
  for (const r of await refsTodas()) poner({ rubro: r.rubro })
  return Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, [...v].slice(0, 500)]))
}

/** Cuántos contratos YA citan ese número (para avisar en la vista previa «se asignará a N contratos»). */
export async function contratosQueCitan(tipo, numero) {
  const n = normNumero(numero)
  if (!n) return []
  const ids = new Set()
  for (const d of await documentosParaCdpRp()) if (referenciasDeContrato(d).some((r) => r.tipo === tipo && r.numero === n)) ids.add(d.contratoId)
  return [...ids]
}

async function enlazarCdp(db, c, r, contratoId) {
  const aviso = avisoDeDiferencia(c, r)
  if (db) {
    const ins = await db.query('INSERT INTO app_cdp_contrato (cdp_id, contrato_id, origen, aviso) VALUES ($1,$2,$3,$4) ON CONFLICT (cdp_id, contrato_id) DO NOTHING RETURNING id', [c.id, contratoId, r.origen, aviso])
    if (!ins.rows[0] && aviso) await db.query("UPDATE app_cdp_contrato SET aviso = $3 WHERE cdp_id = $1 AND contrato_id = $2 AND aviso = ''", [c.id, contratoId, aviso]) // lo ya avisado no se pisa
    return Boolean(ins.rows[0])
  }
  const d = leerLocal()
  d.cdp_contratos = d.cdp_contratos ?? []
  const ya = d.cdp_contratos.find((e) => e.cdp_id === c.id && e.contrato_id === contratoId)
  if (ya) {
    if (aviso && !ya.aviso) {
      ya.aviso = aviso
      escribirLocal(d)
    }
    return false
  }
  d.cdp_contratos.push({ id: siguiente(d, 'cdp_contratos'), cdp_id: c.id, contrato_id: contratoId, origen: r.origen, aviso, creado: new Date().toISOString() })
  escribirLocal(d)
  return true
}

/** Deja un RP «sin asignar» con su aviso (solo cuando varios contratos de personas distintas citan su número: un RP es de una sola persona y no se adivina). */
async function soltarRp(db, rp, aviso) {
  const campos = { contrato_id: null, origen: '', aviso }
  if (db) return (await db.query('UPDATE app_rp SET contrato_id = NULL, origen = $2, aviso = $3 WHERE id = $1 AND contrato_id IS NOT NULL RETURNING id', [rp.id, '', aviso])).rowCount > 0
  const d = leerLocal()
  const f = (d.rps ?? []).find((x) => x.id === rp.id)
  if (!f || f.contrato_id === null || f.contrato_id === undefined) return false
  Object.assign(f, campos)
  escribirLocal(d)
  return true
}

async function ponerRp(db, rp, campos) {
  if (db) {
    const sets = []
    const v = [rp.id]
    for (const [k, x] of Object.entries(campos)) {
      v.push(x)
      sets.push(`${k} = $${v.length}`)
    }
    const guarda = 'contrato_id' in campos ? ' AND contrato_id IS NULL' : " AND aviso = ''"
    return (await db.query(`UPDATE app_rp SET ${sets.join(', ')} WHERE id = $1${guarda} RETURNING id`, v)).rowCount > 0
  }
  const d = leerLocal()
  const f = (d.rps ?? []).find((x) => x.id === rp.id)
  if (!f || ('contrato_id' in campos ? f.contrato_id !== null && f.contrato_id !== undefined : f.aviso)) return false
  Object.assign(f, campos)
  escribirLocal(d)
  return true
}

/**
 * Asigna por NÚMERO (en los dos sentidos). Sin filtros revisa todo; con `contratoId` (al cargarse un contrato, acta o adición) solo lo que ese contrato cita; con `tipo` + `numero` (al cargarse un CDP o un RP) solo ese número.
 * Idempotente: repetirlo no cambia nada. → { cdps: n nuevos enlaces, rps: n RP que quedaron asignados }
 */
export async function asignar({ contratoId = null, tipo = null, numero = null } = {}) {
  await asegurarTablasCdpRp()
  const db = await pg()
  const buscado = numero === null ? null : normNumero(numero)
  const refs = await refsTodas()
  const enAlcance = (r) => (contratoId === null || r.contratoId === contratoId) && (tipo === null || r.tipo === tipo) && (buscado === null || r.numero === buscado)
  const cdps = new Map(db ? (await db.query('SELECT * FROM app_cdp')).rows.map((r) => [r.numero, cdpFila(r)]) : (leerLocal().cdps ?? []).map((r) => [r.numero, cdpFila(r)]))
  const rps = new Map(db ? (await db.query('SELECT * FROM app_rp')).rows.map((r) => [r.numero, rpFila(r)]) : (leerLocal().rps ?? []).map((r) => [r.numero, rpFila(r)]))
  let nCdp = 0
  let nRp = 0
  const hechosRp = new Set()
  for (const r of refs.filter(enAlcance)) {
    if (r.tipo === 'cdp') {
      const c = cdps.get(r.numero)
      if (c && (await enlazarCdp(db, c, r, r.contratoId))) nCdp++
      continue
    }
    const rp = rps.get(r.numero)
    if (!rp || hechosRp.has(rp.numero)) continue
    hechosRp.add(rp.numero)
    const citan = [...new Set(refs.filter((x) => x.tipo === 'rp' && x.numero === rp.numero).map((x) => x.contratoId))]
    if (rp.contratoId === null) {
      if (citan.length === 1) {
        const mia = refs.find((x) => x.tipo === 'rp' && x.numero === rp.numero && x.contratoId === citan[0])
        if (await ponerRp(db, rp, { contrato_id: citan[0], origen: mia.origen, aviso: avisoDeDiferencia(rp, mia) })) nRp++
      } else if (citan.length > 1) {
        await ponerRp(db, rp, { aviso: 'Revisar: este número de RP lo citan contratos de varias personas y un RP es de una sola; no se asignó solo.' })
      }
    } else if (citan.some((c) => c !== rp.contratoId)) {
      // llegó después un contrato, acta o adición de OTRA persona que cita el mismo número: no se adivina de quién es; vuelve a «sin asignar» con su aviso (los saldos y pagos no se tocan)
      await soltarRp(db, rp, 'Revisar: este número de RP lo citan contratos de varias personas y un RP es de una sola; quedó sin asignar hasta que se aclare.')
    }
  }
  // El RP se asocia SOLO por su número (lo cita un contrato, un acta o una adición). El Nit y el «contrato-adición» que trae el documento NO asignan nada: salen como pista en la lista «sin asignar».
  return { cdps: nCdp, rps: nRp }
}

/**
 * Gancho de las cargas de contrato, acta y adición: con «cdp-rp-tablas» aprobada, asigna al instante los CDP/RP que ya estaban cargados con los números de ese contrato.
 * Nunca falla ni demora la carga (un error solo se anota); sin la novedad no hace nada (ni crea tablas).
 */
export async function asignarTrasCarga(req, contratoId) {
  try {
    if (!(hasDevKey(req) || novedadAprobada(await readContent(), 'cdp-rp-tablas'))) return
    await asignar({ contratoId })
  } catch (err) {
    console.error('cdp-rp', err?.message)
  }
}
