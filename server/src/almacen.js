import crypto from 'node:crypto'
import { MENSAJE_PDF_GRANDE, MENSAJE_PDF_NO_ES, TIPOS_CARGA_PDF, TOPE_PDF_BYTES, nombreSeguro, revisarPdf } from '../../shared/almacenPdf.js'
import { agregarHistorial, anotarHistorialLocal, leerLocal, escribirLocal, taparSiCorresponde } from './datos.js'
import { HttpError } from './security.js'
import { pg } from './store.js'

// NOVEDAD:almacen-pdf-neutro (interna del proveedor) — capa de almacenamiento de PDF. Las pantallas y las rutas solo conocen el `id` del archivo; DÓNDE están los bytes lo decide
// ALMACEN: «db» (por defecto) = columna bytea de la tabla app_archivos_blobs en PostgreSQL (o, sin DATABASE_URL, el archivo local de datos). Cambiar luego a disco o S3 es escribir un
// controlador nuevo en CONTROLADORES (poner / leer) y copiar los bytes ya guardados; nada de pantallas ni rutas cambia.
// REGLA DEL PROYECTO: un PDF guardado NUNCA se borra ni se cambia. Reemplazar = una versión nueva (`version`, `reemplaza_id`) y la anterior queda. Por eso esta interfaz NO tiene
// ninguna operación de borrar o actualizar contenido. Todo se crea solo con la novedad aprobada (las tablas se crean la primera vez que se usan: con ella apagada el esquema es el de siempre).
// REGLA DEL DUEÑO: UN PDF SE GUARDA UNA SOLA VEZ. Dos tablas: app_archivos_blobs (los bytes, UNA fila por sha256) y app_archivos_pdf (las REFERENCIAS: tipo, referencia, versión, sha256…). Subir el mismo
// contenido desde otra referencia crea solo una referencia nueva que apunta al mismo blob. La referencia puede ser un contrato (id o id:adición) o un REGISTRO que no es un contrato: para
// el CDP es su número (tipo 'cdp') y para el RP el suyo (tipo 'rp'); todos los contratos que comparten ese CDP lo llaman por su número con `pdfDeCdp(numero)`, que da la versión vigente
// (una versión nueva reemplaza la vigente para todos y la anterior se conserva). La carga de CDP/RP y la asociación contrato↔CDP/RP todavía no existen: cuando existan, el contrato llega aquí por su número.

const CONTROLADORES = {
  db: {
    /** → lo que va en las columnas de contenido del blob */
    poner: async ({ bytes }) => ({ clave: null, contenido: bytes }),
    leer: async (fila) => (fila.contenido ? Buffer.from(fila.contenido) : null),
  },
}
const controlador = () => {
  const nombre = process.env.ALMACEN || 'db'
  const c = CONTROLADORES[nombre]
  if (!c) throw new HttpError(503, `El almacén «${nombre}» aún no está disponible en este servidor.`, { code: 'ALMACEN_NO_DISPONIBLE' })
  return [nombre, c]
}

let tabla = null
/**
 * Migración aditiva e idempotente (CREATE ... IF NOT EXISTS). Sin llaves foráneas: nada de lo ya existente puede quedar bloqueado por estas tablas.
 * Va dentro de una transacción con un candado de asesoría: si varias instancias arrancan a la vez, la segunda espera a que la primera termine (sin esto, dos CREATE a la vez pueden chocar).
 */
export function asegurarTablaPdf() {
  tabla ??= (async () => {
    const db = await pg()
    if (!db) return
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      await cli.query("SELECT pg_advisory_xact_lock(hashtext('app_archivos_pdf-ddl'))")
      await cli.query(`CREATE TABLE IF NOT EXISTS app_archivos_blobs (
        sha256 text PRIMARY KEY, tamano int NOT NULL, almacen text NOT NULL DEFAULT 'db', clave text, contenido bytea, creado timestamptz NOT NULL DEFAULT now())`)
      await cli.query(`CREATE TABLE IF NOT EXISTS app_archivos_pdf (
        id serial PRIMARY KEY, tipo text NOT NULL, referencia text NOT NULL DEFAULT '', contrato_id int, nombre text NOT NULL, tamano int NOT NULL, sha256 text NOT NULL,
        subido_por int NOT NULL, subido_en timestamptz NOT NULL DEFAULT now(), version int NOT NULL DEFAULT 1,
        reemplaza_id int UNIQUE, componente_id int)`)
      await cli.query('CREATE INDEX IF NOT EXISTS app_archivos_pdf_ref ON app_archivos_pdf (tipo, referencia, id DESC)')
      await cli.query('CREATE INDEX IF NOT EXISTS app_archivos_pdf_hash ON app_archivos_pdf (sha256)')
      // dos primeras cargas a la vez no pueden dejar dos «versión 1» (reemplaza_id NULL no choca consigo mismo)
      await cli.query('CREATE UNIQUE INDEX IF NOT EXISTS app_archivos_pdf_version ON app_archivos_pdf (tipo, referencia, version)')
      await cli.query('COMMIT')
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  })().catch((err) => {
    tabla = null
    throw err
  })
  return tabla
}

const meta = (r) =>
  r && {
    id: Number(r.id),
    tipo: r.tipo,
    referencia: r.referencia ?? '',
    contratoId: r.contrato_id ?? null,
    nombre: r.nombre,
    tamano: Number(r.tamano),
    sha256: r.sha256,
    subidoPor: r.subido_por,
    subidoEn: new Date(r.subido_en).toISOString(),
    version: r.version,
    reemplazaId: r.reemplaza_id ?? null,
    componenteId: r.componente_id ?? null,
  }
const COLUMNAS = 'id, tipo, referencia, contrato_id, nombre, tamano, sha256, subido_por, subido_en, version, reemplaza_id, componente_id' // nunca los bytes

/** Solo los datos del archivo (sin los bytes), o null. */
export async function metadatos(id) {
  const n = Number(id)
  if (!Number.isSafeInteger(n) || n < 1) return null
  await asegurarTablaPdf()
  const db = await pg()
  if (db) return meta((await db.query(`SELECT ${COLUMNAS} FROM app_archivos_pdf WHERE id = $1`, [n])).rows[0])
  return meta((leerLocal().archivos_pdf ?? []).find((x) => x.id === n))
}
export const existe = async (id) => Boolean(await metadatos(id))

/** → { meta, bytes } o null. Quien llame debe haber comprobado ANTES que la persona puede verlo (ver routes/archivosPdf.js). */
export async function leer(id) {
  const m = await metadatos(id)
  if (!m) return null
  const db = await pg()
  let blob
  if (db) blob = (await db.query('SELECT b.almacen, b.clave, b.contenido FROM app_archivos_pdf r JOIN app_archivos_blobs b ON b.sha256 = r.sha256 WHERE r.id = $1', [m.id])).rows[0]
  else {
    const b = (leerLocal().blobs_pdf ?? {})[m.sha256]
    blob = b && { ...b, contenido: b.contenido_b64 ? Buffer.from(b.contenido_b64, 'base64') : null }
  }
  const c = CONTROLADORES[blob?.almacen || 'db']
  if (!c) throw new HttpError(503, 'El almacén de este archivo no está disponible en este servidor.', { code: 'ALMACEN_NO_DISPONIBLE' })
  const bytes = blob ? await c.leer(blob) : null
  return bytes ? { meta: m, bytes } : null
}

/** Todas las versiones de lo cargado para una referencia, de la más nueva a la más vieja (solo datos). */
export async function versionesDe(tipo, referencia) {
  await asegurarTablaPdf()
  const db = await pg()
  if (db) return (await db.query(`SELECT ${COLUMNAS} FROM app_archivos_pdf WHERE tipo = $1 AND referencia = $2 ORDER BY id DESC`, [tipo, String(referencia)])).rows.map(meta)
  return (leerLocal().archivos_pdf ?? []).filter((x) => x.tipo === tipo && x.referencia === String(referencia)).sort((a, b) => b.id - a.id).map(meta)
}

/** NOVEDAD:contratos-mi-ficha — los PDF vigentes de un contrato (contrato, acta de inicio y cada adición): solo la versión más nueva de cada uno, sin los bytes. */
export async function pdfsDeContrato(contratoId) {
  await asegurarTablaPdf()
  const db = await pg()
  const todos = db
    ? (await db.query(`SELECT ${COLUMNAS} FROM app_archivos_pdf WHERE contrato_id = $1 ORDER BY id DESC`, [contratoId])).rows.map(meta)
    : (leerLocal().archivos_pdf ?? []).filter((x) => x.contrato_id === contratoId).sort((a, b) => b.id - a.id).map(meta)
  const vistos = new Set()
  return todos.filter((x) => !vistos.has(`${x.tipo}|${x.referencia}`) && vistos.add(`${x.tipo}|${x.referencia}`)).reverse()
}

/** La versión vigente (la más nueva) de un registro, o null. Solo datos: quien quiera los bytes llama a `leer(meta.id)` DESPUÉS de comprobar el acceso. */
export const vigentePdf = async (tipo, referencia) => (await versionesDe(tipo, referencia))[0] ?? null
/** El PDF vigente de un CDP por su NÚMERO (varios contratos comparten el mismo: se guarda una sola vez). Listo aunque la carga de CDP aún no exista. */
export const pdfDeCdp = (numero) => vigentePdf('cdp', String(numero ?? '').trim())
/** Igual para el RP, por su número. */
export const pdfDeRp = (numero) => vigentePdf('rp', String(numero ?? '').trim())

const YA_REEMPLAZADO = () => new HttpError(409, 'Ese PDF ya tiene una versión más nueva: ábrela otra vez y reemplaza la última.', { code: 'YA_REEMPLAZADO' })

/**
 * Guarda un PDF. Revisa el tipo, que sea de verdad un PDF (revisión acotada) y el tope de 5 MB. Si ya hay uno IDÉNTICO (mismo hash) para esa misma referencia, no crea otra versión y devuelve el que había (`duplicado: true`).
 * El contenido se guarda UNA vez por sha256 (blob); cada referencia nueva solo apunta a él. Con `reemplazaId` crea la versión siguiente de ese archivo (nunca cambia ni borra el anterior). → { ...datos, duplicado }
 * Leer las versiones, comparar, insertar y dejar la constancia son UNA sola operación atómica por tipo+referencia (Postgres: transacción con candado de asesoría; el blob con INSERT ... ON CONFLICT DO NOTHING;
 * archivo: sin esperas entre leer y escribir).
 * `evento` (opcional) = (resultado) => datos del Historial; se guarda en la MISMA transacción/escritura, así un reemplazo nunca queda sin constancia ni la constancia sin reemplazo.
 * NOTA (solo desarrollo y pruebas): en modo archivo los bytes van en base64 dentro del JSON general de datos, que se lee y reescribe entero; con Neon/PostgreSQL van en la columna bytea y no pesan en nada más.
 */
export async function guardar({ tipo, referencia = '', contratoId = null, nombre, bytes, subidoPor, componenteId = null, reemplazaId = null, evento = null }) {
  if (!TIPOS_CARGA_PDF.includes(tipo)) throw new HttpError(400, 'Ese tipo de carga no existe.')
  if (!bytes || !bytes.length) throw new HttpError(400, MENSAJE_PDF_NO_ES)
  if (bytes.length > TOPE_PDF_BYTES) throw new HttpError(413, MENSAJE_PDF_GRANDE, { code: 'PDF_GRANDE' })
  const roto = revisarPdf(bytes)
  if (roto) throw new HttpError(400, roto, { code: 'PDF_NO_VALIDO' })
  const [nombreAlmacen, c] = controlador()
  await asegurarTablaPdf()
  const buf = Buffer.from(bytes)
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
  const ref = String(referencia).slice(0, 60)
  const nombreFinal = nombreSeguro(nombre)
  const { clave, contenido } = await c.poner({ bytes: buf, nombre: nombreFinal })
  const tapa = await taparSiCorresponde() // NOVEDAD:historial-sin-correo: se mira antes, no dentro de la transacción
  const db = await pg()
  // decide qué hacer con lo ya guardado (síncrono sobre `todas`: las versiones de esa referencia, de la más nueva a la más vieja)
  const decidir = (todas, pedido) => {
    if (reemplazaId != null && !pedido) throw new HttpError(404, 'El PDF que quieres reemplazar no existe.')
    if (pedido && (pedido.tipo !== tipo || pedido.referencia !== ref)) throw new HttpError(400, 'Ese PDF es de otra carga: no se puede reemplazar con este.')
    const igual = todas.find((x) => x.sha256 === sha256)
    if (igual) return { duplicado: igual }
    const previo = pedido ?? todas[0] ?? null
    return { previo, version: previo ? previo.version + 1 : 1 }
  }
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      await cli.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pdf|${tipo}|${ref}`])
      const todas = (await cli.query(`SELECT ${COLUMNAS} FROM app_archivos_pdf WHERE tipo = $1 AND referencia = $2 ORDER BY id DESC`, [tipo, ref])).rows.map(meta)
      const pedido = reemplazaId == null ? null : meta((await cli.query(`SELECT ${COLUMNAS} FROM app_archivos_pdf WHERE id = $1`, [Number(reemplazaId)])).rows[0])
      const d = decidir(todas, pedido)
      if (d.duplicado) {
        await cli.query('COMMIT')
        return { ...d.duplicado, duplicado: true }
      }
      // el contenido va UNA sola vez: si otra transacción lo inserta a la vez, esta espera y no hace nada
      await cli.query('INSERT INTO app_archivos_blobs (sha256, tamano, almacen, clave, contenido) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (sha256) DO NOTHING', [sha256, buf.length, nombreAlmacen, clave, contenido])
      const r = await cli.query(
        `INSERT INTO app_archivos_pdf (tipo, referencia, contrato_id, nombre, tamano, sha256, subido_por, version, reemplaza_id, componente_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${COLUMNAS}`,
        [tipo, ref, contratoId, nombreFinal, buf.length, sha256, subidoPor, d.version, d.previo?.id ?? null, componenteId],
      )
      const nuevo = { ...meta(r.rows[0]), duplicado: false }
      if (evento) await agregarHistorial(tapa(evento(nuevo)), { cli })
      await cli.query('COMMIT')
      return nuevo
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      if (err?.code === '23505') throw YA_REEMPLAZADO()
      throw err
    } finally {
      cli.release()
    }
  }
  // modo archivo: desde aquí NO hay esperas hasta escribir, así dos subidas a la vez no se pisan
  const datos = leerLocal()
  const lista = datos.archivos_pdf ?? []
  const todas = lista.filter((x) => x.tipo === tipo && x.referencia === ref).sort((a, b) => b.id - a.id).map(meta)
  const d = decidir(todas, reemplazaId == null ? null : meta(lista.find((x) => x.id === Number(reemplazaId))))
  if (d.duplicado) return { ...d.duplicado, duplicado: true }
  if (d.previo && lista.some((x) => x.reemplaza_id === d.previo.id)) throw YA_REEMPLAZADO()
  datos.blobs_pdf = { ...(datos.blobs_pdf ?? {}) }
  datos.blobs_pdf[sha256] ??= { tamano: buf.length, almacen: nombreAlmacen, clave, contenido_b64: contenido ? contenido.toString('base64') : null }
  datos.seq = { ...(datos.seq ?? {}), archivos_pdf: (datos.seq?.archivos_pdf ?? 0) + 1 }
  const fila = { id: datos.seq.archivos_pdf, tipo, referencia: ref, contrato_id: contratoId, nombre: nombreFinal, tamano: buf.length, sha256, subido_por: subidoPor, subido_en: new Date().toISOString(), version: d.version, reemplaza_id: d.previo?.id ?? null, componente_id: componenteId }
  datos.archivos_pdf = [...lista, fila]
  const nuevo = { ...meta(fila), duplicado: false }
  if (evento) anotarHistorialLocal(datos, tapa(evento(nuevo)))
  escribirLocal(datos)
  return nuevo
}
