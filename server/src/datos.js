import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError } from './security.js'
import { pg } from './store.js'
import { eliminarLogicoActivo } from './filtroEliminados.js' // NOVEDAD:eliminar-logico
import { calcularAdicion, calcularAdicionUnida, finLogico360, unirPagosAdiciones, pagoMezclaDosAdiciones, MENSAJE_DOS_ADICIONES } from '../../shared/contratos/adiciones.js' // NOVEDAD:contratos-adiciones; NOVEDAD:contratos-cronograma-saldos (unirPagosAdiciones, pagoMezclaDosAdiciones)
import { referenciaDePago } from './referenciaPago.js' // NOVEDAD:contratos-pagos-marcados
import { estable } from '../../shared/sinSenalActas.js' // NOVEDAD:sin-senal-actas
import { NOVEDAD_SIN_CORREO, sinCorreos } from './sinCorreo.js' // NOVEDAD:historial-sin-correo
import { novedadActiva } from './novedadCache.js' // NOVEDAD:historial-sin-correo

// Usuarios y visitas. Con DATABASE_URL viven en Postgres (tablas app_users y app_visits, solo se agregan); sin ella, en un archivo local
// (server/data/datos.json o DATOS_FILE) para desarrollar y probar sin base.

const FILE = () => process.env.DATOS_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'datos.json')

const TABLAS_ELIMINABLES = ['app_users', 'app_visits', 'app_contratos', 'app_contrato_actas', 'app_contrato_pagos', 'app_supervisores', 'app_activaciones', 'app_componentes', 'app_subcomponentes', 'app_actas', 'app_evidencias', 'app_archivos']

let ready = null
export function ensureDatosReady() {
  ready ??= (async () => {
    const db = await pg()
    if (!db) return
    await db.query(`CREATE TABLE IF NOT EXISTS app_users (
      id serial PRIMARY KEY, usuario text NOT NULL UNIQUE, nombre text NOT NULL, rol text NOT NULL DEFAULT 'usuario',
      permisos jsonb NOT NULL DEFAULT '[]', activo boolean NOT NULL DEFAULT true, hash text NOT NULL,
      creado timestamptz NOT NULL DEFAULT now(), actualizado timestamptz NOT NULL DEFAULT now())`)
    await db.query(`CREATE TABLE IF NOT EXISTS app_visits (
      id serial PRIMARY KEY, user_id int NOT NULL REFERENCES app_users(id), nombre text NOT NULL, tipo text NOT NULL,
      establecimiento text, nota text, lat double precision NOT NULL, lng double precision NOT NULL, precision real,
      at timestamptz NOT NULL DEFAULT now())`)
    await db.query('CREATE INDEX IF NOT EXISTS app_visits_at ON app_visits (at DESC)')
    await db.query('CREATE INDEX IF NOT EXISTS app_visits_user ON app_visits (user_id, at DESC)')
    // validación de identidad (solo se agrega)
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email text')
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS identidad text')
    await db.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS identidad_info jsonb NOT NULL DEFAULT '{}'")
    await db.query(`CREATE TABLE IF NOT EXISTS app_archivos (
      user_id int NOT NULL REFERENCES app_users(id), tipo text NOT NULL, mime text NOT NULL, datos bytea NOT NULL,
      creado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, tipo))`)
    await db.query(`CREATE TABLE IF NOT EXISTS app_avisos (
      id serial PRIMARY KEY, user_id int NOT NULL REFERENCES app_users(id), titulo text NOT NULL, texto text NOT NULL DEFAULT '',
      ruta text, leido_at timestamptz, creado timestamptz NOT NULL DEFAULT now())`)
    await db.query('CREATE INDEX IF NOT EXISTS app_avisos_user ON app_avisos (user_id, creado DESC)')
    // actas digitales: componentes, consecutivos y actas (solo se agrega)
    await db.query(`CREATE TABLE IF NOT EXISTS app_componentes (
      id serial PRIMARY KEY, nombre text NOT NULL, sigla text NOT NULL UNIQUE, activo boolean NOT NULL DEFAULT true, creado timestamptz NOT NULL DEFAULT now())`)
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS componente_id int REFERENCES app_componentes(id)')
    await db.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS perfil jsonb NOT NULL DEFAULT '{}'")
    await db.query(`CREATE TABLE IF NOT EXISTS app_consecutivos (
      componente_id int NOT NULL REFERENCES app_componentes(id), anio int NOT NULL, ultimo int NOT NULL, PRIMARY KEY (componente_id, anio))`)
    await db.query(`CREATE TABLE IF NOT EXISTS app_actas (
      id serial PRIMARY KEY, tipo text NOT NULL, estado text NOT NULL DEFAULT 'borrador', numero text UNIQUE, componente_id int REFERENCES app_componentes(id),
      user_id int NOT NULL REFERENCES app_users(id), datos jsonb NOT NULL DEFAULT '{}', creado timestamptz NOT NULL DEFAULT now(),
      actualizado timestamptz NOT NULL DEFAULT now(), finalizado timestamptz, envios jsonb NOT NULL DEFAULT '[]')`)
    await db.query('CREATE INDEX IF NOT EXISTS app_actas_user ON app_actas (user_id, actualizado DESC)')
    // mapa de visitas y evidencias (solo se agrega)
    await db.query('ALTER TABLE app_visits ADD COLUMN IF NOT EXISTS municipio text')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS visita_id int REFERENCES app_visits(id)')
    await db.query(`CREATE TABLE IF NOT EXISTS app_evidencias (
      id serial PRIMARY KEY, acta_id int NOT NULL REFERENCES app_actas(id), user_id int NOT NULL REFERENCES app_users(id),
      lat double precision, lng double precision, precision real, municipio text, tomada timestamptz, mime text NOT NULL, datos bytea NOT NULL,
      creado timestamptz NOT NULL DEFAULT now())`)
    await db.query('CREATE INDEX IF NOT EXISTS app_evidencias_acta ON app_evidencias (acta_id, creado)')
    // subcomponentes: dentro de cada componente, solo para ordenar las evidencias (no tocan el número del acta)
    await db.query(`CREATE TABLE IF NOT EXISTS app_subcomponentes (
      id serial PRIMARY KEY, componente_id int NOT NULL REFERENCES app_componentes(id), nombre text NOT NULL, activo boolean NOT NULL DEFAULT true,
      creado timestamptz NOT NULL DEFAULT now(), UNIQUE (componente_id, nombre))`)
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS subcomponente_id int REFERENCES app_subcomponentes(id)')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS subcomponente_id int REFERENCES app_subcomponentes(id)')
    // NOVEDAD:sin-senal-actas — solo se agrega: el identificador hecho en el teléfono con que nació el acta, el de la última subida y la huella de lo que dejó (para que reintentar nunca duplique ni pise)
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS origen_id text')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS subida_id text')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS subida_huella text')
    // cuándo subió desde el celular (SOLO interno: no sale en ninguna respuesta), si nació en él y, NOVEDAD:acta-fecha-del-dia, si al finalizar quedó que su PDF imprime el día de la visita
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS subida_en timestamptz')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS nacida_telefono boolean')
    await db.query('ALTER TABLE app_actas ADD COLUMN IF NOT EXISTS dia_visita boolean')
    await db.query('CREATE UNIQUE INDEX IF NOT EXISTS app_actas_origen ON app_actas (user_id, origen_id) WHERE origen_id IS NOT NULL')
    // NOVEDAD:sin-senal-correo — qué pasó con cada envío que trae identificador del celular, para no repetirlo nunca. `destino` es una huella
    // (no se guarda la dirección). Solo se agrega.
    await db.query(`CREATE TABLE IF NOT EXISTS app_correos_unicos (
      user_id int NOT NULL, id text NOT NULL, destino text NOT NULL, acta_id int NOT NULL, estado text NOT NULL, en timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, id, destino))`)
    // cumplimiento: correos dados de baja y pedidos de borrar los datos personales (solo se agrega)
    await db.query('CREATE TABLE IF NOT EXISTS app_bajas (correo text PRIMARY KEY, creado timestamptz NOT NULL DEFAULT now())')
    await db.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS borrado jsonb NOT NULL DEFAULT '{}'")
    // equipo por subcomponente: subcomponentes de apoyo, líder del principal y formatos de cada subcomponente (solo se agrega)
    await db.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS apoyo jsonb NOT NULL DEFAULT '[]'")
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS lider boolean NOT NULL DEFAULT false')
    await db.query('ALTER TABLE app_subcomponentes ADD COLUMN IF NOT EXISTS formatos jsonb')
    // administradores de componente: los componentes que administra cada uno (solo se agrega)
    await db.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS admin_componentes jsonb NOT NULL DEFAULT '[]'")
    // la guía y el aviso «Novedades»: cuándo entró por última vez cada persona y la vez anterior (solo se agrega)
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS ultima_sesion timestamptz')
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS sesion_previa timestamptz')
    // formatos de cada componente (los que el administrador le migró; null = sin elegir todavía)
    await db.query('ALTER TABLE app_componentes ADD COLUMN IF NOT EXISTS formatos jsonb')
    // borrado lógico: lo que se borra queda guardado con la fecha y quién lo borró (solo se agrega)
    // historial de todos los movimientos (solo se agrega; nunca se borra)
    await db.query(`CREATE TABLE IF NOT EXISTS app_historial (
      id bigserial PRIMARY KEY, en timestamptz NOT NULL DEFAULT now(), user_id int, nombre text NOT NULL DEFAULT '', rol text,
      componente_id int, objetivo text, objetivo_componente_id int, modulo text NOT NULL, accion text NOT NULL, detalle jsonb NOT NULL DEFAULT '{}',
      metodo text, ruta text, ip text)`)
    await db.query('CREATE INDEX IF NOT EXISTS app_historial_en ON app_historial (en DESC, id DESC)')
    for (const t of ['app_actas', 'app_evidencias', 'app_archivos']) {
      await db.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS eliminado timestamptz`)
      await db.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS eliminado_por int`)
    }
    // NOVEDAD:sin-senal-fotos — el identificador hecho en el celular con que llegó una foto: reintentar nunca la repite. Solo se agrega.
    await db.query('ALTER TABLE app_evidencias ADD COLUMN IF NOT EXISTS origen_id text')
    await db.query('CREATE UNIQUE INDEX IF NOT EXISTS app_evidencias_origen ON app_evidencias (user_id, origen_id) WHERE origen_id IS NOT NULL')
    // NOVEDAD:contratos-carga — estado de acceso de la cuenta, `acceso.estado` (null = como siempre; 'pendiente' = creada por un contrato, aún sin ingreso; 'completa' [NOVEDAD:contratos-actas-inicio] = tiene contrato Y acta de inicio: lista para activar, pero SIGUE inactiva y sin correo; activarla es la novedad posterior 'primer-ingreso-cedula') y los contratos (solo se agrega)
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS acceso text')
    await db.query(`CREATE TABLE IF NOT EXISTS app_contratos (
      id serial PRIMARY KEY, numero text NOT NULL UNIQUE, user_id int NOT NULL REFERENCES app_users(id), componente_id int REFERENCES app_componentes(id),
      cargado_por int NOT NULL REFERENCES app_users(id), ficha jsonb NOT NULL DEFAULT '{}', obligaciones jsonb NOT NULL DEFAULT '[]',
      creado timestamptz NOT NULL DEFAULT now(), actualizado timestamptz NOT NULL DEFAULT now())`)
    await db.query('CREATE INDEX IF NOT EXISTS app_contratos_user ON app_contratos (user_id)')
    await db.query('CREATE INDEX IF NOT EXISTS app_contratos_comp ON app_contratos (componente_id, id DESC)')
    // NOVEDAD:contratos-actas-inicio — fechas del contrato (columnas nuevas) y las tablas del acta, el cronograma de pagos y el historial de supervisores (solo se agrega)
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS fecha_inicio text')
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS fecha_fin text')
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS fecha_suscripcion text')
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS anticipo bigint')
    // NOVEDAD:contratos-elegir-dato — solo se agrega: la elección de cuál dato vale cuando el contrato y el acta difieren, {campo: {valor: 'contrato'|'acta', por, cuando}}; no reescribe nada
    await db.query("ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS elecciones jsonb NOT NULL DEFAULT '{}'")
    await db.query(`CREATE TABLE IF NOT EXISTS app_contrato_actas (
      id serial PRIMARY KEY, contrato_id int NOT NULL UNIQUE REFERENCES app_contratos(id), numero_acta text NOT NULL UNIQUE, datos jsonb NOT NULL DEFAULT '{}',
      impuestos jsonb NOT NULL DEFAULT '[]', garantias jsonb NOT NULL DEFAULT '[]', cargado_por int NOT NULL REFERENCES app_users(id), creado timestamptz NOT NULL DEFAULT now())`)
    await db.query(`CREATE TABLE IF NOT EXISTS app_contrato_pagos (
      id serial PRIMARY KEY, contrato_id int NOT NULL REFERENCES app_contratos(id), item int NOT NULL, fecha text NOT NULL DEFAULT '', desde text NOT NULL DEFAULT '', hasta text NOT NULL DEFAULT '',
      valor bigint NOT NULL, descripcion text NOT NULL DEFAULT '', origen text NOT NULL DEFAULT 'acta', reparto jsonb NOT NULL DEFAULT '[]', creado timestamptz NOT NULL DEFAULT now(), UNIQUE (contrato_id, origen, item))`)
    await db.query(`CREATE TABLE IF NOT EXISTS app_supervisores (
      id serial PRIMARY KEY, contrato_id int NOT NULL REFERENCES app_contratos(id), nombre text NOT NULL, identificacion text NOT NULL DEFAULT '', desde text NOT NULL DEFAULT '', hasta text,
      actual boolean NOT NULL DEFAULT false, creado timestamptz NOT NULL DEFAULT now())`)
    await db.query('CREATE UNIQUE INDEX IF NOT EXISTS app_supervisores_actual ON app_supervisores (contrato_id) WHERE actual')
    await db.query('CREATE INDEX IF NOT EXISTS app_contrato_pagos_contrato ON app_contrato_pagos (contrato_id, item)')
    // NOVEDAD:primer-ingreso-cedula — enlaces de primer ingreso de un solo uso: solo se guarda el HASH (sha256) del enlace, con su vencimiento y su estado (solo se agrega)
    await db.query(`CREATE TABLE IF NOT EXISTS app_activaciones (
      id serial PRIMARY KEY, user_id int NOT NULL REFERENCES app_users(id), contrato_id int NOT NULL REFERENCES app_contratos(id), token_hash text NOT NULL UNIQUE,
      correo text NOT NULL, estado text NOT NULL DEFAULT 'vigente', vence timestamptz NOT NULL, creado_por int REFERENCES app_users(id),
      creado timestamptz NOT NULL DEFAULT now(), usado timestamptz)`)
    await db.query('CREATE INDEX IF NOT EXISTS app_activaciones_user ON app_activaciones (user_id, id DESC)')
    // NOVEDAD:contratos-adiciones — solo se agrega: el valor sumado por las adiciones, la fecha de fin original del contrato, la marca de que el SISTEMA desactivó la cuenta por vencimiento
    // (las desactivaciones hechas a mano por una persona no la ponen) y la tabla de adiciones. El reparto por RP de cada pago vive en app_contrato_pagos.reparto (ya existía).
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS valor_adiciones bigint NOT NULL DEFAULT 0')
    await db.query('ALTER TABLE app_contratos ADD COLUMN IF NOT EXISTS fecha_fin_original text')
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS desactivada_por_vencimiento text')
    await db.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS activacion_rev int NOT NULL DEFAULT 0') // NOVEDAD:seguridad-ronda-1: cuenta las revocaciones de enlaces; un envío que empezó antes de una revocación no crea enlace
    await db.query(`CREATE TABLE IF NOT EXISTS app_contrato_adiciones (
      id serial PRIMARY KEY, contrato_id int NOT NULL REFERENCES app_contratos(id), numero_adicion int NOT NULL, datos jsonb NOT NULL DEFAULT '{}', plazo_meses int NOT NULL DEFAULT 0, plazo_dias int NOT NULL DEFAULT 0,
      valor bigint NOT NULL, fin_anterior text NOT NULL, fin_nuevo text NOT NULL, rp2 jsonb NOT NULL DEFAULT '{}', cdp jsonb NOT NULL DEFAULT '{}', cargado_por int NOT NULL REFERENCES app_users(id),
      creado timestamptz NOT NULL DEFAULT now(), UNIQUE (contrato_id, numero_adicion))`)
    // NOVEDAD:contratos-pagos-marcados — solo se agrega, idempotente: quién y cuándo marcó el pago como pagado (NULL = sin marcar) y la fecha de pago real que la persona quiera escribir (texto AAAA-MM-DD, opcional).
    // Ninguna fila existente cambia: todas quedan «sin marcar».
    await db.query('ALTER TABLE app_contrato_pagos ADD COLUMN IF NOT EXISTS pagado_en timestamptz, ADD COLUMN IF NOT EXISTS pagado_por int, ADD COLUMN IF NOT EXISTS fecha_pago_real text')
    // NOVEDAD:eliminar-logico — el arranque SOLO agrega columnas (aditivo, una sentencia por tabla): cuándo, quién, un motivo corto y el lote de lo eliminado.
    // No toca ninguna llave ni índice: el cambio de llaves únicas a parciales es perezoso y solo con la novedad aprobada (ver asegurarLlavesParciales).
    for (const t of TABLAS_ELIMINABLES) await db.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS eliminado timestamptz, ADD COLUMN IF NOT EXISTS eliminado_por int, ADD COLUMN IF NOT EXISTS eliminado_motivo text, ADD COLUMN IF NOT EXISTS eliminado_lote text`)
  })().catch((err) => {
    ready = null // NOVEDAD:arranque-recuperable: un fallo del arranque NO se queda guardado; la siguiente petición lo intenta de nuevo
    throw err
  })
  return ready
}

// NOVEDAD:eliminar-logico — las llaves únicas pasan a ser índices PARCIALES (solo entre lo no eliminado) para que una cédula, un número de contrato o una sigla eliminados no
// bloqueen volver a crearlos. Es PEREZOSO: lo llama la primera eliminación o restauración de este proceso, que solo es posible con la novedad aprobada; sin ella el esquema queda
// como hoy. Una sola transacción con candado de asesoría (dos instancias no chocan), idempotente (primero se crea el índice parcial y luego se quita la restricción vieja) y si
// algo falla no queda nada a medias (y se reintenta en la siguiente). El índice de «supervisor actual» no se toca: al eliminar, el supervisor deja de ser «actual» (ver datosEliminar.js).
const LLAVES = [
  ['app_users', 'app_users_usuario_key', 'app_users_usuario_vivo', 'usuario'],
  ['app_contratos', 'app_contratos_numero_key', 'app_contratos_numero_vivo', 'numero'],
  ['app_contrato_actas', 'app_contrato_actas_contrato_id_key', 'app_contrato_actas_contrato_vivo', 'contrato_id'],
  ['app_contrato_actas', 'app_contrato_actas_numero_acta_key', 'app_contrato_actas_numero_vivo', 'numero_acta'],
  ['app_contrato_pagos', 'app_contrato_pagos_contrato_id_origen_item_key', 'app_contrato_pagos_item_vivo', 'contrato_id, origen, item'],
  ['app_componentes', 'app_componentes_sigla_key', 'app_componentes_sigla_vivo', 'sigla'],
  ['app_subcomponentes', 'app_subcomponentes_componente_id_nombre_key', 'app_subcomponentes_nombre_vivo', 'componente_id, nombre'],
]
/** Lo que falta migrar, mirando solo los catálogos (sin candados y sin DDL): índices parciales que no existen y restricciones viejas que sí. */
async function faltaMigrar(q) {
  const indices = new Set((await q('SELECT indexname FROM pg_indexes WHERE indexname = ANY($1)', [[...LLAVES.map((l) => l[2]), ...TABLAS_ELIMINABLES.map((t) => `${t}_lote`)]])).rows.map((r) => r.indexname))
  const viejas = new Set((await q('SELECT conname FROM pg_constraint WHERE conname = ANY($1)', [LLAVES.map((l) => l[1])])).rows.map((r) => r.conname))
  return { indices, viejas, listo: indices.size === LLAVES.length + TABLAS_ELIMINABLES.length && viejas.size === 0 }
}
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms))
let llaves = null
export function asegurarLlavesParciales() {
  llaves ??= (async () => {
    const db = await pg()
    if (!db) return
    // 1) sin candados: si ya está migrado, no se hace ningún DDL
    if ((await faltaMigrar((sql, v) => db.query(sql, v))).listo) return
    // 2) su propia transacción corta, SIEMPRE antes y fuera de la de eliminar/restaurar; con tope de espera y hasta 3 intentos si hay candado o interbloqueo
    for (let intento = 1; ; intento++) {
      const cli = await db.connect()
      try {
        await cli.query('BEGIN')
        await cli.query("SET LOCAL lock_timeout = '5s'")
        await cli.query('SELECT pg_advisory_xact_lock(73411022)')
        // 3) ya con el candado se vuelve a mirar (otra instancia pudo migrar) y solo se hace lo que de verdad falta
        const f = await faltaMigrar((sql, v) => cli.query(sql, v))
        if (!f.listo) {
          for (const [t, llave, indice, cols] of LLAVES) {
            if (!f.indices.has(indice)) await cli.query(`CREATE UNIQUE INDEX IF NOT EXISTS ${indice} ON ${t} (${cols}) WHERE eliminado IS NULL`)
            if (f.viejas.has(llave)) await cli.query(`ALTER TABLE ${t} DROP CONSTRAINT ${llave}`)
          }
          for (const t of TABLAS_ELIMINABLES) if (!f.indices.has(`${t}_lote`)) await cli.query(`CREATE INDEX IF NOT EXISTS ${t}_lote ON ${t} (eliminado_lote) WHERE eliminado_lote IS NOT NULL`)
        }
        await cli.query('COMMIT')
        return
      } catch (err) {
        await cli.query('ROLLBACK').catch(() => {})
        if (['55P03', '40P01'].includes(err?.code) && intento < 3) {
          await pausa(200 * intento)
          continue
        }
        llaves = null
        throw err
      } finally {
        cli.release()
      }
    }
  })()
  return llaves
}

// ---------- archivo local ----------
export const leerLocal = () => leer() // NOVEDAD:eliminar-logico: lo usa server/src/datosEliminar.js
export const escribirLocal = (d) => escribir(d)
const leer = () => {
  try {
    return { users: [], visits: [], seq: { users: 0, visits: 0 }, ...JSON.parse(fs.readFileSync(FILE(), 'utf8')) }
  } catch {
    return { users: [], visits: [], seq: { users: 0, visits: 0 } }
  }
}
const escribir = (d) => {
  fs.mkdirSync(path.dirname(FILE()), { recursive: true })
  fs.writeFileSync(`${FILE()}.tmp`, JSON.stringify(d, null, 2))
  fs.renameSync(`${FILE()}.tmp`, FILE())
}

const fila = (r) =>
  r && {
    id: r.id,
    usuario: r.usuario,
    nombre: r.nombre,
    rol: r.rol,
    permisos: Array.isArray(r.permisos) ? r.permisos : [],
    activo: r.activo !== false,
    hash: r.hash,
    creado: new Date(r.creado).toISOString(),
    email: r.email || null,
    identidad: r.identidad || null,
    identidadInfo: r.identidad_info && typeof r.identidad_info === 'object' ? r.identidad_info : {},
    componenteId: r.componente_id ?? null,
    subcomponenteId: r.subcomponente_id ?? null,
    perfil: r.perfil && typeof r.perfil === 'object' ? r.perfil : {},
    borrado: r.borrado && typeof r.borrado === 'object' ? r.borrado : {},
    apoyo: Array.isArray(r.apoyo) ? r.apoyo.map(Number).filter(Number.isInteger) : [],
    lider: r.lider === true,
    ultimaSesion: r.ultima_sesion ? new Date(r.ultima_sesion).toISOString() : null,
    sesionPrevia: r.sesion_previa ? new Date(r.sesion_previa).toISOString() : null,
    adminComponentes: Array.isArray(r.admin_componentes) ? r.admin_componentes.map(Number).filter(Number.isInteger) : [],
    acceso: r.acceso || null, // NOVEDAD:contratos-carga
    ...(r.activacion_rev ? { activacionRev: r.activacion_rev } : {}), // NOVEDAD:seguridad-ronda-1: solo la trae quien tuvo alguna revocación de enlaces
    ...(r.desactivada_por_vencimiento ? { desactivadaPorVencimiento: r.desactivada_por_vencimiento } : {}), // NOVEDAD:contratos-adiciones: solo la trae la cuenta que el SISTEMA desactivó por vencimiento
    ...(r.eliminado ? { eliminado: new Date(r.eliminado).toISOString() } : {}), // NOVEDAD:eliminar-logico: solo las cuentas eliminadas lo traen (las demás, idénticas a hoy)
  }
const visita = (r) => r && { id: r.id, userId: r.user_id, nombre: r.nombre, tipo: r.tipo, establecimiento: r.establecimiento || null, nota: r.nota || '', lat: Number(r.lat), lng: Number(r.lng), precision: r.precision == null ? null : Number(r.precision), municipio: r.municipio || null, at: new Date(r.at).toISOString() }

// NOVEDAD:eliminar-logico — con la novedad aprobada, lo eliminado desaparece de TODAS las lecturas. V() es el filtro de SQL (alias opcional) y vivo() el del archivo local:
// sin la novedad no filtran nada (V() = TRUE), así que todo sigue idéntico a hoy. Nunca llevan datos del cliente.
const V = (a = '') => (eliminarLogicoActivo() ? `${a}eliminado IS NULL` : 'TRUE')
const vivo = (x) => !eliminarLogicoActivo() || !x.eliminado

// ---------- usuarios ----------
export async function listarUsuarios() {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_users WHERE ${V()} ORDER BY rol, nombre`)).rows : leer().users.filter(vivo)
  return rows.map(fila)
}

export async function usuarioPorId(id) {
  const db = await pg()
  return fila(db ? (await db.query(`SELECT * FROM app_users WHERE id = $1 AND ${V()}`, [id])).rows[0] : leer().users.find((u) => u.id === id && vivo(u)))
}

/** NOVEDAD:eliminar-logico: la persona aunque esté eliminada (solo para revisar la sesión: una cuenta eliminada deja de servir en la siguiente petición). */
export async function usuarioPorIdTodos(id) {
  const db = await pg()
  return fila(db ? (await db.query('SELECT * FROM app_users WHERE id = $1', [id])).rows[0] : leer().users.find((u) => u.id === id))
}

export async function usuarioPorNombre(usuario) {
  const db = await pg()
  return fila(db ? (await db.query(`SELECT * FROM app_users WHERE usuario = $1 AND ${V()}`, [usuario])).rows[0] : leer().users.find((u) => u.usuario === usuario && vivo(u)))
}

/** La persona con ese enlace de confirmación de correo pendiente (se guarda solo el hash del enlace). */
export async function usuarioPorCorreoToken(hash) {
  const db = await pg()
  return fila(db ? (await db.query(`SELECT * FROM app_users WHERE identidad_info->>'correoToken' = $1 AND ${V()} LIMIT 1`, [hash])).rows[0] : leer().users.find((u) => u.identidad_info?.correoToken === hash && vivo(u)))
}

export async function crearUsuario({ usuario, nombre, rol = 'usuario', permisos = [], hash, componenteId = null, adminComponentes = [] }) {
  const db = await pg()
  if (db) {
    try {
      const { rows } = await db.query('INSERT INTO app_users (usuario, nombre, rol, permisos, hash, componente_id, admin_componentes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *', [usuario, nombre, rol, JSON.stringify(permisos), hash, componenteId, JSON.stringify(adminComponentes)])
      return fila(rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe. Elige otro.')
      throw err
    }
  }
  const d = leer()
  if (d.users.some((u) => u.usuario === usuario && vivo(u))) throw new HttpError(409, 'Ese usuario ya existe. Elige otro.')
  const u = { id: ++d.seq.users, usuario, nombre, rol, permisos, activo: true, hash, creado: new Date().toISOString(), componente_id: componenteId, admin_componentes: adminComponentes }
  d.users.push(u)
  escribir(d)
  return fila(u)
}

/** patch: { nombre?, permisos?, activo?, hash?, usuario? } (usuario: solo para el administrador que sale de las variables) */
/**
 * NOVEDAD:seguridad-ronda-1 — `cond` (opcional) vuelve la actualización CONDICIONAL: se aplica solo si la fila sigue como se leyó; si no, devuelve null y no cambia nada.
 *   cond.sinBorradas: la cuenta no tiene los datos borrados (borrado.hecho) ni acceso «borrada».
 *   cond.version: { identidad, decidido, revisado } — la revisión de identidad sigue siendo la misma que se leyó.
 */
const versionDe = (v) => ({ identidad: v?.identidad ?? '', decidido: String(v?.decidido ?? ''), revisado: String(v?.revisado ?? ''), archivos: v?.archivos == null ? null : String(v.archivos) })
const TIPOS_REVISION = ['cara_cedula', 'cedula_pdf', 'foto']
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex')
const huellaJson = (d, id) => {
  const a = d.archivos ?? {}
  return TIPOS_REVISION.filter((t) => a[`${id}:${t}`] && vivo(a[`${id}:${t}`])).map((t) => `${t}:${md5(Buffer.from(a[`${id}:${t}`].datos, 'base64'))}`).join(',')
}
/** NOVEDAD:seguridad-ronda-1 — huella de los archivos que revisa el administrador (cédula, cara y foto): «tipo:md5» de cada uno vivo. Cambia si la persona sube otro archivo. */
export async function huellaArchivos(userId) {
  const db = await pg()
  if (db) {
    const { rows } = await db.query("SELECT COALESCE(string_agg(tipo || ':' || md5(datos), ',' ORDER BY tipo), '') AS h FROM app_archivos WHERE user_id = $1 AND eliminado IS NULL AND tipo = ANY($2)", [userId, TIPOS_REVISION])
    return rows[0].h
  }
  return huellaJson(leer(), userId)
}
const borradaCruda = (x) => Boolean((x.borrado && typeof x.borrado === 'object' && x.borrado.hecho) || x.acceso === 'borrada')
export async function actualizarUsuario(id, patch, cond = null) {
  // NOVEDAD:contratos-adiciones: quien cambia «activo» a mano borra la marca de «desactivada por vencimiento» (solo el sistema la pone, y lo hace diciéndola)
  if (Object.hasOwn(patch, 'activo') && patch.desactivada_por_vencimiento === undefined) patch = { ...patch, desactivada_por_vencimiento: null }
  const db = await pg()
  // identidadInfo se guarda en la columna identidad_info
  const campos = Object.entries(patch)
    .map(([k, v]) => [k === 'identidadInfo' ? 'identidad_info' : k === 'componenteId' ? 'componente_id' : k === 'subcomponenteId' ? 'subcomponente_id' : k === 'adminComponentes' ? 'admin_componentes' : k, v])
    .filter(([k, v]) => ['nombre', 'permisos', 'activo', 'hash', 'usuario', 'email', 'identidad', 'identidad_info', 'componente_id', 'subcomponente_id', 'perfil', 'borrado', 'apoyo', 'lider', 'admin_componentes', 'ultima_sesion', 'sesion_previa', 'acceso', 'desactivada_por_vencimiento'].includes(k) && v !== undefined)
  if (!campos.length) return usuarioPorId(id)
  if (db) {
    const sets = campos.map(([k], i) => `${k} = $${i + 2}`)
    const vals = campos.map(([k, v]) => (k === 'permisos' || k === 'identidad_info' || k === 'perfil' || k === 'borrado' || k === 'apoyo' || k === 'admin_componentes' ? JSON.stringify(v) : v))
    let donde = ''
    if (cond?.sinBorradas) donde += " AND COALESCE(borrado->>'hecho', '') = '' AND COALESCE(acceso, '') <> 'borrada'"
    if (cond?.version) {
      const v = versionDe(cond.version)
      vals.push(v.identidad, v.decidido, v.revisado)
      const n = vals.length + 1
      donde += ` AND COALESCE(identidad, '') = $${n - 2} AND COALESCE(identidad_info->>'decidido', '') = $${n - 1} AND COALESCE(identidad_info->>'revisado', '') = $${n}`
      if (v.archivos != null) {
        // los archivos revisados siguen siendo los mismos, comprobado en la MISMA sentencia que escribe la decisión
        vals.push(v.archivos)
        donde += ` AND COALESCE((SELECT string_agg(tipo || ':' || md5(datos), ',' ORDER BY tipo) FROM app_archivos WHERE user_id = $1 AND eliminado IS NULL AND tipo = ANY(ARRAY['cara_cedula','cedula_pdf','foto'])), '') = $${vals.length + 1}`
      }
    }
    if (cond?.revocarActivaciones) {
      // NOVEDAD:seguridad-ronda-1 — cuenta y enlaces en UNA transacción que bloquea primero a la persona (crearActivacion la bloquea igual): un reenvío en curso o gana y su enlace se revoca aquí, o pierde y se entera
      const cli = await db.connect()
      try {
        await cli.query('BEGIN')
        await cli.query('SELECT id FROM app_users WHERE id = $1 FOR UPDATE', [id])
        const { rows } = await cli.query(`UPDATE app_users SET ${sets.join(', ')}, activacion_rev = activacion_rev + 1, actualizado = now() WHERE id = $1${donde} RETURNING *`, [id, ...vals])
        if (rows[0]) await cli.query("UPDATE app_activaciones SET estado = 'reemplazado' WHERE user_id = $1 AND estado = 'vigente'", [id])
        await cli.query('COMMIT')
        return fila(rows[0])
      } catch (err) {
        await cli.query('ROLLBACK').catch(() => {})
        if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe.')
        throw err
      } finally {
        cli.release()
      }
    }
    if (cond?.version && versionDe(cond.version).archivos != null) {
      // NOVEDAD:seguridad-ronda-1 — la huella de archivos se calcula DESPUÉS de tener el bloqueo de la persona: en READ COMMITTED cada sentencia toma su propia instantánea, y así una carga que acabó de confirmarse mientras esperábamos sí cuenta (si fuera en la misma sentencia que espera el bloqueo, vería la huella anterior)
      const cli = await db.connect()
      try {
        await cli.query('BEGIN')
        await cli.query('SELECT id FROM app_users WHERE id = $1 FOR UPDATE', [id])
        const { rows } = await cli.query(`UPDATE app_users SET ${sets.join(', ')}, actualizado = now() WHERE id = $1${donde} RETURNING *`, [id, ...vals])
        await cli.query('COMMIT')
        return fila(rows[0])
      } catch (err) {
        await cli.query('ROLLBACK').catch(() => {})
        if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe.')
        throw err
      } finally {
        cli.release()
      }
    }
    try {
      const { rows } = await db.query(`UPDATE app_users SET ${sets.join(', ')}, actualizado = now() WHERE id = $1${donde} RETURNING *`, [id, ...vals])
      return fila(rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe.')
      throw err
    }
  }
  const d = leer()
  const u = d.users.find((x) => x.id === id)
  if (!u) return null
  if (cond?.sinBorradas && borradaCruda(u)) return null // NOVEDAD:seguridad-ronda-1
  if (cond?.version) {
    const v = versionDe(cond.version)
    const w = versionDe({ identidad: u.identidad, ...(u.identidad_info ?? {}) })
    if (v.identidad !== w.identidad || v.decidido !== w.decidido || v.revisado !== w.revisado) return null
    if (v.archivos != null && huellaJson(d, id) !== v.archivos) return null
  }
  const nuevo = Object.fromEntries(campos)
  if (nuevo.desactivada_por_vencimiento === null && !('desactivada_por_vencimiento' in u)) delete nuevo.desactivada_por_vencimiento // NOVEDAD:contratos-adiciones: sin marca previa no se agrega nada al archivo
  if (nuevo.usuario && d.users.some((x) => x.id !== id && x.usuario === nuevo.usuario && vivo(x))) throw new HttpError(409, 'Ese usuario ya existe.')
  Object.assign(u, nuevo)
  if (cond?.revocarActivaciones) {
    u.activacion_rev = (u.activacion_rev ?? 0) + 1
    for (const a of d.activaciones ?? []) if (a.user_id === id && a.estado === 'vigente') a.estado = 'reemplazado'
  }
  escribir(d)
  return fila(u)
}

/**
 * Al entrar: la sesión nueva queda como «última» y la que era última pasa a ser la «previa» (null si es la primera vez de la persona).
 * Devuelve a la persona ya actualizada; su sesionPrevia es lo que la guía usa para saber si es nueva o antigua.
 */
export async function registrarSesion(id) {
  const u = await usuarioPorId(id)
  if (!u) return null
  return actualizarUsuario(id, { sesion_previa: u.ultimaSesion, ultima_sesion: new Date().toISOString() })
}

/** Para el Centro: cuántas actas hay (borradores y finalizadas). */
export async function contarActas() {
  const db = await pg()
  return db ? (await db.query('SELECT COUNT(*)::int AS n FROM app_actas WHERE eliminado IS NULL')).rows[0].n : (leer().actas ?? []).filter((a) => !a.eliminado).length
}

/** Para el Centro: actas finalizadas y visitas desde una fecha, borradores abiertos y la última acta finalizada. */
export async function resumenActas(desde) {
  const db = await pg()
  if (db) {
    const r = (await db.query("SELECT COUNT(*) FILTER (WHERE estado = 'finalizada' AND finalizado >= $1)::int AS fin, COUNT(*) FILTER (WHERE estado = 'borrador')::int AS bor FROM app_actas WHERE eliminado IS NULL", [desde])).rows[0]
    const u = (await db.query("SELECT numero, finalizado FROM app_actas WHERE estado = 'finalizada' AND eliminado IS NULL ORDER BY finalizado DESC NULLS LAST, id DESC LIMIT 1")).rows[0]
    const vis = (await db.query(`SELECT COUNT(*)::int AS n FROM app_visits WHERE at >= $1 AND ${V()}`, [desde])).rows[0].n
    return { finalizadasMes: r.fin, borradores: r.bor, visitasMes: vis, ultima: u ? { numero: u.numero, en: new Date(u.finalizado).toISOString() } : null }
  }
  const d = leer()
  const actas = (d.actas ?? []).filter((a) => !a.eliminado)
  const fin = actas.filter((a) => a.estado === 'finalizada').sort((a, b) => (a.finalizado < b.finalizado ? 1 : -1))
  return {
    finalizadasMes: fin.filter((a) => a.finalizado >= desde).length,
    borradores: actas.filter((a) => a.estado === 'borrador').length,
    visitasMes: (d.visits ?? []).filter((v) => v.at >= desde && vivo(v)).length,
    ultima: fin[0] ? { numero: fin[0].numero, en: new Date(fin[0].finalizado).toISOString() } : null,
  }
}

export async function contarUsuariosActivos() {
  const db = await pg()
  return db ? (await db.query(`SELECT COUNT(*)::int AS n FROM app_users WHERE activo AND ${V()}`)).rows[0].n : leer().users.filter((u) => u.activo !== false && vivo(u)).length
}

// ---------- visitas ----------
/** La fecha y hora la pone el servidor (no el celular), así no se puede falsear. */
export async function crearVisita(v) {
  const db = await pg()
  if (db) {
    const { rows } = await db.query('INSERT INTO app_visits (user_id, nombre, tipo, establecimiento, nota, lat, lng, precision, municipio) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *', [v.userId, v.nombre, v.tipo, v.establecimiento, v.nota, v.lat, v.lng, v.precision, v.municipio ?? null])
    return visita(rows[0])
  }
  const d = leer()
  const r = { id: ++d.seq.visits, user_id: v.userId, nombre: v.nombre, tipo: v.tipo, establecimiento: v.establecimiento, nota: v.nota, lat: v.lat, lng: v.lng, precision: v.precision, municipio: v.municipio ?? null, at: new Date().toISOString() }
  d.visits.push(r)
  escribir(d)
  return visita(r)
}

/** Más recientes primero. filtros: { userId?, tipo?, desde?, limite } */
export async function listarVisitas({ userId, tipo, desde, limite = 500 } = {}) {
  const db = await pg()
  if (db) {
    const cond = [V()] // NOVEDAD:eliminar-logico
    const vals = []
    if (userId) cond.push(`user_id = $${vals.push(userId)}`)
    if (tipo) cond.push(`tipo = $${vals.push(tipo)}`)
    if (desde) cond.push(`at >= $${vals.push(desde)}`)
    const { rows } = await db.query(`SELECT * FROM app_visits WHERE ${cond.join(' AND ')} ORDER BY at DESC, id DESC LIMIT ${Number(limite) || 500}`, vals)
    return rows.map(visita)
  }
  return leer()
    .visits.filter((r) => vivo(r) && (!userId || r.user_id === userId) && (!tipo || r.tipo === tipo) && (!desde || r.at >= desde))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id))
    .slice(0, limite)
    .map(visita)
}

export async function visitaPorId(id) {
  const db = await pg()
  return visita(db ? (await db.query(`SELECT * FROM app_visits WHERE id = $1 AND ${V()}`, [id])).rows[0] : leer().visits.find((v) => v.id === id && vivo(v)))
}

// ---------- archivos (cédula en PDF, foto, cara de la cédula): llegan ya cifrados (ver archivos.js) ----------
/** NOVEDAD:seguridad-ronda-1 — `sinBorradas`: bloquea la cuenta y comprueba, en la misma transacción (o la misma lectura/escritura del archivo), que NO se le hayan borrado los datos. → true si guardó, false si el borrado ganó. */
export async function guardarArchivo(userId, tipo, mime, datos, { sinBorradas = false } = {}) {
  const db = await pg()
  const SQL = 'INSERT INTO app_archivos (user_id, tipo, mime, datos) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, tipo) DO UPDATE SET mime = $3, datos = $4, creado = now()'
  if (db) {
    if (!sinBorradas) {
      await db.query(SQL, [userId, tipo, mime, datos])
      return true
    }
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const u = (await cli.query('SELECT borrado, acceso FROM app_users WHERE id = $1 FOR UPDATE', [userId])).rows[0]
      if (!u || borradaCruda(u)) {
        await cli.query('ROLLBACK')
        return false
      }
      await cli.query(SQL, [userId, tipo, mime, datos])
      await cli.query('COMMIT')
      return true
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  if (sinBorradas) {
    const u = d.users.find((x) => x.id === userId)
    if (!u || borradaCruda(u)) return false
  }
  d.archivos = { ...(d.archivos ?? {}), [`${userId}:${tipo}`]: { mime, datos: datos.toString('base64') } }
  escribir(d)
  return true
}

export async function leerArchivo(userId, tipo) {
  const db = await pg()
  if (db) {
    const r = (await db.query('SELECT mime, datos FROM app_archivos WHERE user_id = $1 AND tipo = $2 AND eliminado IS NULL', [userId, tipo])).rows[0]
    return r ? { mime: r.mime, datos: r.datos } : null
  }
  const a = leer().archivos?.[`${userId}:${tipo}`]
  return a && vivo(a) ? { mime: a.mime, datos: Buffer.from(a.datos, 'base64') } : null
}

/**
 * Borrado lógico: el archivo queda guardado (con otro tipo «firma:borrado:<fecha>», para que se pueda cargar uno nuevo) con la fecha
 * y quién lo borró. fisico: true solo para «Eliminación de datos personales» (la ley obliga a suprimirlos de verdad).
 */
export async function borrarArchivo(userId, tipo, { por = null, fisico = false } = {}) {
  const db = await pg()
  const guardado = `${tipo}:borrado:${new Date().toISOString()}`
  if (db) {
    if (fisico) await db.query('DELETE FROM app_archivos WHERE user_id = $1 AND (tipo = $2 OR tipo LIKE $3)', [userId, tipo, `${tipo}:borrado:%`])
    else await db.query('UPDATE app_archivos SET tipo = $3, eliminado = now(), eliminado_por = $4 WHERE user_id = $1 AND tipo = $2 AND eliminado IS NULL', [userId, tipo, guardado, por])
    return
  }
  const d = leer()
  const k = `${userId}:${tipo}`
  if (d.archivos?.[k]) {
    if (fisico) for (const x of Object.keys(d.archivos)) { if (x === k || x.startsWith(`${k}:borrado:`)) delete d.archivos[x] }
    else {
      d.archivos[`${userId}:${guardado}`] = { ...d.archivos[k], eliminado: new Date().toISOString(), eliminado_por: por }
      delete d.archivos[k]
    }
  } else if (fisico && d.archivos) for (const x of Object.keys(d.archivos)) if (x.startsWith(`${k}:borrado:`)) delete d.archivos[x]
  escribir(d)
}

// ---------- avisos (la campana de notificaciones) ----------
const aviso = (r) => r && { id: r.id, titulo: r.titulo, texto: r.texto || '', ruta: r.ruta || null, leido: Boolean(r.leido_at), creado: new Date(r.creado).toISOString() }

export async function crearAviso(userId, { titulo, texto = '', ruta = null }) {
  const db = await pg()
  if (db) {
    await db.query('INSERT INTO app_avisos (user_id, titulo, texto, ruta) VALUES ($1, $2, $3, $4)', [userId, titulo, texto, ruta])
    return
  }
  const d = leer()
  d.seq.avisos = (d.seq.avisos ?? 0) + 1
  d.avisos = [...(d.avisos ?? []), { id: d.seq.avisos, user_id: userId, titulo, texto, ruta, leido_at: null, creado: new Date().toISOString() }]
  escribir(d)
}

/** Borra los avisos de una persona (al borrar sus datos personales). */
export async function borrarAvisos(userId) {
  const db = await pg()
  if (db) {
    await db.query('DELETE FROM app_avisos WHERE user_id = $1', [userId])
    return
  }
  const d = leer()
  d.avisos = (d.avisos ?? []).filter((a) => a.user_id !== userId)
  escribir(d)
}

/**
 * NOVEDAD:seguridad-ronda-1 — «Eliminación de datos personales» TODO JUNTO (o queda todo o nada): borra los archivos (cédula, foto, firma), borra los avisos, revoca los enlaces de primer
 * ingreso vigentes y deja la cuenta desactivada, con el correo y los datos con que firmaba vacíos. En Postgres es UNA transacción que bloquea primero la fila de la persona (app_users): un
 * reenvío a la vez espera y encuentra `borrado.hecho` ya puesto; con archivo, todo ocurre en una sola escritura. El hash de la clave inservible llega ya calculado.
 * La ficha del contrato NO se toca (decisión del dueño). → { estado: 'ok', usuario } | { estado: 'ya-borrada' } | { estado: 'sin-persona' }
 */
export async function borrarDatosDePersona({ id, hash, por }) {
  const TIPOS = ['cedula_pdf', 'cara_cedula', 'foto', 'firma', 'avatar'] // el avatar y sus copias archivadas («avatar:borrado:…») también
  const hecho = new Date().toISOString()
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const u = (await cli.query(`SELECT * FROM app_users WHERE id = $1 AND ${V()} FOR UPDATE`, [id])).rows[0]
      if (!u) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-persona' }
      }
      if (u.borrado && typeof u.borrado === 'object' && u.borrado.hecho) {
        // limpieza idempotente: si quedó algún archivo suelto (p. ej. un avatar de antes de esta corrección), se borra aunque ya estuviera marcada
        for (const t of TIPOS) await cli.query('DELETE FROM app_archivos WHERE user_id = $1 AND (tipo = $2 OR tipo LIKE $3)', [id, t, `${t}:borrado:%`])
        await cli.query('COMMIT')
        return { estado: 'ya-borrada' }
      }
      for (const t of TIPOS) await cli.query('DELETE FROM app_archivos WHERE user_id = $1 AND (tipo = $2 OR tipo LIKE $3)', [id, t, `${t}:borrado:%`])
      await cli.query('DELETE FROM app_avisos WHERE user_id = $1', [id])
      await cli.query("UPDATE app_activaciones SET estado = 'reemplazado' WHERE user_id = $1 AND estado = 'vigente'", [id])
      const nuevo = (
        await cli.query(
          `UPDATE app_users SET acceso = CASE WHEN acceso IS NOT NULL AND acceso <> '' THEN 'borrada' ELSE acceso END, usuario = $2, email = NULL, hash = $3, activo = false, desactivada_por_vencimiento = NULL, permisos = '[]'::jsonb, perfil = '{}'::jsonb, identidad = NULL, identidad_info = '{}'::jsonb, borrado = $4::jsonb, actualizado = now() WHERE id = $1 RETURNING *`,
          [id, `borrado-${id}`, hash, JSON.stringify({ ...(u.borrado && typeof u.borrado === 'object' ? u.borrado : {}), hecho, por })],
        )
      ).rows[0]
      await cli.query('COMMIT')
      return { estado: 'ok', usuario: fila(nuevo) }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe.')
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const u = d.users.find((x) => x.id === id && vivo(x))
  if (!u) return { estado: 'sin-persona' }
  const yaBorrada = Boolean(u.borrado && typeof u.borrado === 'object' && u.borrado.hecho)
  for (const t of TIPOS) {
    const k = `${id}:${t}`
    for (const x of Object.keys(d.archivos ?? {})) if (x === k || x.startsWith(`${k}:borrado:`)) delete d.archivos[x]
  }
  if (yaBorrada) {
    escribir(d)
    return { estado: 'ya-borrada' }
  }
  d.avisos = (d.avisos ?? []).filter((a) => a.user_id !== id)
  for (const a of d.activaciones ?? []) if (a.user_id === id && a.estado === 'vigente') a.estado = 'reemplazado'
  if (u.acceso) u.acceso = 'borrada'
  if ('desactivada_por_vencimiento' in u) u.desactivada_por_vencimiento = null
  Object.assign(u, { usuario: `borrado-${id}`, email: null, hash, activo: false, permisos: [], perfil: {}, identidad: null, identidad_info: {}, borrado: { ...(u.borrado && typeof u.borrado === 'object' ? u.borrado : {}), hecho, por } })
  escribir(d)
  return { estado: 'ok', usuario: fila(u) }
}

// ---------- correos dados de baja (el enlace «No quiero recibir más correos») ----------
export async function darDeBaja(correo) {
  const c = String(correo).trim().toLowerCase()
  const db = await pg()
  if (db) {
    await db.query('INSERT INTO app_bajas (correo) VALUES ($1) ON CONFLICT (correo) DO NOTHING', [c])
    return
  }
  const d = leer()
  if (!(d.bajas ?? []).some((b) => b.correo === c)) d.bajas = [...(d.bajas ?? []), { correo: c, creado: new Date().toISOString() }]
  escribir(d)
}

export async function estaDeBaja(correo) {
  const c = String(correo).trim().toLowerCase()
  const db = await pg()
  if (db) return (await db.query('SELECT 1 FROM app_bajas WHERE correo = $1', [c])).rowCount > 0
  return (leer().bajas ?? []).some((b) => b.correo === c)
}

/** A todos los administradores activos (y a los administradores de componente del componente de esa persona, si se indica). */
export async function avisarAdmins(datos, { componenteId = null } = {}) {
  for (const u of await listarUsuarios())
    if (u.activo && (u.rol === 'admin' || (componenteId != null && u.rol === 'admin-componente' && u.adminComponentes.includes(componenteId)))) await crearAviso(u.id, datos)
}

export async function listarAvisos(userId, limite = 30) {
  const db = await pg()
  const rows = db
    ? (await db.query('SELECT * FROM app_avisos WHERE user_id = $1 ORDER BY creado DESC, id DESC LIMIT $2', [userId, limite])).rows
    : (leer().avisos ?? []).filter((a) => a.user_id === userId).sort((a, b) => b.id - a.id).slice(0, limite)
  return rows.map(aviso)
}

export async function marcarAvisosLeidos(userId) {
  const db = await pg()
  if (db) {
    await db.query('UPDATE app_avisos SET leido_at = now() WHERE user_id = $1 AND leido_at IS NULL', [userId])
    return
  }
  const d = leer()
  for (const a of d.avisos ?? []) if (a.user_id === userId && !a.leido_at) a.leido_at = new Date().toISOString()
  escribir(d)
}

// ---------- componentes (Salud Ambiental = SA…) ----------
const componente = (r) => r && { id: r.id, nombre: r.nombre, sigla: r.sigla, activo: r.activo !== false, creado: new Date(r.creado).toISOString(), formatos: Array.isArray(r.formatos) ? r.formatos.map(String) : null }

export async function listarComponentes() {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_componentes WHERE ${V()} ORDER BY nombre`)).rows : (leer().componentes ?? []).filter(vivo).sort((a, b) => a.nombre.localeCompare(b.nombre))
  return rows.map(componente)
}

export async function componentePorId(id) {
  const db = await pg()
  return componente(db ? (await db.query(`SELECT * FROM app_componentes WHERE id = $1 AND ${V()}`, [id])).rows[0] : (leer().componentes ?? []).find((c) => c.id === id && vivo(c)))
}

export async function crearComponente({ nombre, sigla }) {
  const db = await pg()
  if (db) {
    try {
      return componente((await db.query('INSERT INTO app_componentes (nombre, sigla) VALUES ($1, $2) RETURNING *', [nombre, sigla])).rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, `Ya hay un componente con la sigla «${sigla}».`)
      throw err
    }
  }
  const d = leer()
  d.componentes = d.componentes ?? []
  if (d.componentes.some((c) => c.sigla === sigla && vivo(c))) throw new HttpError(409, `Ya hay un componente con la sigla «${sigla}».`)
  d.seq.componentes = (d.seq.componentes ?? 0) + 1
  const c = { id: d.seq.componentes, nombre, sigla, activo: true, creado: new Date().toISOString() }
  d.componentes.push(c)
  escribir(d)
  return componente(c)
}

export async function actualizarComponente(id, patch) {
  const db = await pg()
  const campos = Object.entries(patch).filter(([k, v]) => ['nombre', 'sigla', 'activo', 'formatos'].includes(k) && v !== undefined)
  if (!campos.length) return componentePorId(id)
  if (db) {
    try {
      const sets = campos.map(([k], i) => `${k} = $${i + 2}`).join(', ')
      const { rows } = await db.query(`UPDATE app_componentes SET ${sets} WHERE id = $1 RETURNING *`, [id, ...campos.map(([k, v]) => (k === 'formatos' ? JSON.stringify(v) : v))])
      return componente(rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ya hay un componente con esa sigla.')
      throw err
    }
  }
  const d = leer()
  const c = (d.componentes ?? []).find((x) => x.id === id)
  if (!c) return null
  const nuevo = Object.fromEntries(campos)
  if (nuevo.sigla && d.componentes.some((x) => x.id !== id && x.sigla === nuevo.sigla && vivo(x))) throw new HttpError(409, 'Ya hay un componente con esa sigla.')
  Object.assign(c, nuevo)
  escribir(d)
  return componente(c)
}

// ---------- subcomponentes (solo para ordenar las evidencias) ----------
const subcomponente = (r) => r && { id: r.id, componenteId: r.componente_id, nombre: r.nombre, activo: r.activo !== false, creado: new Date(r.creado).toISOString(), formatos: Array.isArray(r.formatos) ? r.formatos.map(String) : null }

export async function listarSubcomponentes() {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_subcomponentes WHERE ${V()} ORDER BY nombre`)).rows : (leer().subcomponentes ?? []).filter(vivo).sort((a, b) => a.nombre.localeCompare(b.nombre))
  return rows.map(subcomponente)
}

export async function subcomponentePorId(id) {
  const db = await pg()
  return subcomponente(db ? (await db.query(`SELECT * FROM app_subcomponentes WHERE id = $1 AND ${V()}`, [id])).rows[0] : (leer().subcomponentes ?? []).find((s) => s.id === id && vivo(s)))
}

export async function crearSubcomponente({ componenteId, nombre }) {
  const db = await pg()
  if (db) {
    try {
      return subcomponente((await db.query('INSERT INTO app_subcomponentes (componente_id, nombre) VALUES ($1, $2) RETURNING *', [componenteId, nombre])).rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, `Ese componente ya tiene el subcomponente «${nombre}».`)
      throw err
    }
  }
  const d = leer()
  d.subcomponentes = d.subcomponentes ?? []
  if (d.subcomponentes.some((s) => vivo(s) && s.componente_id === componenteId && s.nombre.toLowerCase() === nombre.toLowerCase())) throw new HttpError(409, `Ese componente ya tiene el subcomponente «${nombre}».`)
  d.seq.subcomponentes = (d.seq.subcomponentes ?? 0) + 1
  const s = { id: d.seq.subcomponentes, componente_id: componenteId, nombre, activo: true, creado: new Date().toISOString() }
  d.subcomponentes.push(s)
  escribir(d)
  return subcomponente(s)
}

export async function actualizarSubcomponente(id, patch) {
  const db = await pg()
  const campos = Object.entries(patch).filter(([k, v]) => ['nombre', 'activo', 'formatos'].includes(k) && v !== undefined)
  if (!campos.length) return subcomponentePorId(id)
  if (db) {
    try {
      const sets = campos.map(([k], i) => `${k} = $${i + 2}`).join(', ')
      return subcomponente((await db.query(`UPDATE app_subcomponentes SET ${sets} WHERE id = $1 RETURNING *`, [id, ...campos.map(([k, v]) => (k === 'formatos' ? JSON.stringify(v) : v))])).rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ese componente ya tiene un subcomponente con ese nombre.')
      throw err
    }
  }
  const d = leer()
  const s = (d.subcomponentes ?? []).find((x) => x.id === id)
  if (!s) return null
  Object.assign(s, Object.fromEntries(campos))
  escribir(d)
  return subcomponente(s)
}

// ---------- actas ----------
const acta = (r) =>
  r && {
    id: r.id,
    tipo: r.tipo,
    estado: r.estado,
    numero: r.numero ?? null,
    componenteId: r.componente_id ?? null,
    userId: r.user_id,
    datos: r.datos && typeof r.datos === 'object' ? r.datos : {},
    creado: new Date(r.creado).toISOString(),
    actualizado: new Date(r.actualizado).toISOString(),
    finalizadoEn: r.finalizado ? new Date(r.finalizado).toISOString() : null,
    envios: Array.isArray(r.envios) ? r.envios : [],
    visitaId: r.visita_id ?? null,
    subcomponenteId: r.subcomponente_id ?? null,
  }

export async function crearActa({ tipo, userId, componenteId, datos, visitaId = null, subcomponenteId = null }) {
  const db = await pg()
  if (db) return acta((await db.query('INSERT INTO app_actas (tipo, user_id, componente_id, datos, visita_id, subcomponente_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', [tipo, userId, componenteId, JSON.stringify(datos), visitaId, subcomponenteId])).rows[0])
  const d = leer()
  d.seq.actas = (d.seq.actas ?? 0) + 1
  const ahora = new Date().toISOString()
  const r = { id: d.seq.actas, tipo, estado: 'borrador', numero: null, componente_id: componenteId, user_id: userId, datos, creado: ahora, actualizado: ahora, finalizado: null, envios: [], visita_id: visitaId, subcomponente_id: subcomponenteId }
  d.actas = [...(d.actas ?? []), r]
  escribir(d)
  return acta(r)
}

export async function actaPorId(id) {
  const db = await pg()
  return acta(db ? (await db.query('SELECT * FROM app_actas WHERE id = $1 AND eliminado IS NULL', [id])).rows[0] : (leer().actas ?? []).find((a) => a.id === id && !a.eliminado))
}

/** Más recientes primero. userId: solo las de esa persona. */
export async function listarActas({ userId } = {}) {
  const db = await pg()
  const rows = db
    ? (await db.query(`SELECT * FROM app_actas WHERE eliminado IS NULL ${userId ? 'AND user_id = $1' : ''} ORDER BY actualizado DESC, id DESC LIMIT 500`, userId ? [userId] : [])).rows
    : (leer().actas ?? []).filter((a) => !a.eliminado && (!userId || a.user_id === userId)).sort((a, b) => (a.actualizado < b.actualizado ? 1 : -1))
  return rows.map(acta)
}

export async function guardarDatosActa(id, datos) {
  const db = await pg()
  if (db) return acta((await db.query("UPDATE app_actas SET datos = $2, actualizado = now() WHERE id = $1 AND estado = 'borrador' AND eliminado IS NULL RETURNING *", [id, JSON.stringify(datos)])).rows[0])
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador')
  if (!a) return null
  a.datos = datos
  a.actualizado = new Date().toISOString()
  escribir(d)
  return acta(a)
}

// NOVEDAD:guardado-sin-pisar — el borrador cambió en otro equipo o pestaña desde que se leyó: no se pisa
const actaCambio = () => new HttpError(409, 'Esta acta cambió en otro equipo o pestaña: no se guardó encima. Recarga para ver la versión guardada.', { code: 'ACTA_CAMBIO' })
/** Como guardarDatosActa, pero SOLO si `sigue(lo guardado)`: la comparación y el cambio van juntos (fila bloqueada, o síncrono en archivo). */
export async function guardarDatosActaSi(id, datos, sigue) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const a = (await cli.query("SELECT datos FROM app_actas WHERE id = $1 AND estado = 'borrador' AND eliminado IS NULL FOR UPDATE", [id])).rows[0]
      if (!a || !sigue(a.datos)) throw actaCambio()
      const { rows } = await cli.query('UPDATE app_actas SET datos = $2, actualizado = now() WHERE id = $1 RETURNING *', [id, JSON.stringify(datos)])
      await cli.query('COMMIT')
      return acta(rows[0])
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador' && !x.eliminado)
  if (!a || !sigue(a.datos)) throw actaCambio()
  a.datos = datos
  a.actualizado = new Date().toISOString()
  escribir(d)
  return acta(a)
}

/**
 * Finaliza el acta y le asigna el siguiente número de su componente y año: SSD-SIGLA-AÑO-#.
 * El consecutivo es de todo el componente (lo comparten sus funcionarios) y nunca se repite: en Postgres se toma con una sola sentencia
 * atómica dentro de una transacción (si algo falla, el número no se gasta).
 */
export async function finalizarActa(id, { anio, numerar, datos, estricto = false, sinSenal = null, diaVisita = false, envio = null, sigue = null }) {
  // NOVEDAD:sin-senal-actas — `sinSenal` = { antes, fecha, subidaId }: solo finaliza si el borrador sigue como se revisó (si no, 409 sin gastar número) y conserva la fecha de la visita
  // NOVEDAD:seguridad-ronda-1 — `estricto`: el acta eliminada no se finaliza (409) y, si la actualización final no toca ninguna fila, se lanza 409 y el ROLLBACK deshace el consecutivo gastado
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const a = (await cli.query(`SELECT * FROM app_actas WHERE id = $1 AND estado = 'borrador'${estricto ? ' AND eliminado IS NULL' : ''} FOR UPDATE`, [id])).rows[0]
      if (!a) throw new HttpError(409, 'Esta acta ya se finalizó.')
      if (sinSenal && estable(a.datos) !== estable(sinSenal.antes)) throw cambioEnServidor() // NOVEDAD:sin-senal-actas
      if (sigue && !sigue(a.datos)) throw actaCambio() // NOVEDAD:guardado-sin-pisar (antes de gastar número)
      const sigla = (await cli.query('SELECT sigla FROM app_componentes WHERE id = $1', [a.componente_id])).rows[0]?.sigla
      if (!sigla) throw new HttpError(409, 'El componente del acta ya no existe.')
      const n = (
        await cli.query(
          'INSERT INTO app_consecutivos (componente_id, anio, ultimo) VALUES ($1, $2, 1) ON CONFLICT (componente_id, anio) DO UPDATE SET ultimo = app_consecutivos.ultimo + 1 RETURNING ultimo',
          [a.componente_id, anio],
        )
      ).rows[0].ultimo
      const { rows } = await cli.query("UPDATE app_actas SET estado = 'finalizada', numero = $2, datos = $3, finalizado = now(), actualizado = now() WHERE id = $1 AND eliminado IS NULL RETURNING *", [id, numerar(sigla, anio, n), JSON.stringify(datos)])
      if (estricto && !rows[0]) throw new HttpError(409, 'Esta acta ya no se puede finalizar (se eliminó o cambió).')
      // NOVEDAD:sin-senal-actas
      const conFecha = sinSenal && rows[0] ? (await cli.query('UPDATE app_actas SET finalizado = COALESCE($2::timestamptz, finalizado), subida_id = $3, subida_en = now(), dia_visita = true, subida_huella = $4 WHERE id = $1 RETURNING *', [id, sinSenal.fecha, sinSenal.subidaId, sinSenal.huella])).rows[0] : null
      if (envio && rows[0]) await cli.query('UPDATE app_actas SET subida_id = $2, subida_huella = $3 WHERE id = $1', [id, envio.id, envio.huella]) // NOVEDAD:sin-senal-actas
      if (diaVisita && !sinSenal && rows[0]) await cli.query('UPDATE app_actas SET dia_visita = true WHERE id = $1', [id]) // NOVEDAD:acta-fecha-del-dia
      await cli.query('COMMIT')
      return acta(conFecha ?? rows[0])
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador' && (!estricto || !x.eliminado))
  if (!a) throw new HttpError(409, 'Esta acta ya se finalizó.')
  if (sinSenal && estable(a.datos) !== estable(sinSenal.antes)) throw cambioEnServidor() // NOVEDAD:sin-senal-actas
  if (sigue && !sigue(a.datos)) throw actaCambio() // NOVEDAD:guardado-sin-pisar
  const sigla = (d.componentes ?? []).find((c) => c.id === a.componente_id)?.sigla
  if (!sigla) throw new HttpError(409, 'El componente del acta ya no existe.')
  d.consecutivos = d.consecutivos ?? {}
  const clave = `${a.componente_id}:${anio}`
  d.consecutivos[clave] = (d.consecutivos[clave] ?? 0) + 1
  const ahora = new Date().toISOString()
  Object.assign(a, { estado: 'finalizada', numero: numerar(sigla, anio, d.consecutivos[clave]), datos, finalizado: ahora, actualizado: ahora })
  if (sinSenal) Object.assign(a, { finalizado: sinSenal.fecha ?? ahora, subida_id: sinSenal.subidaId, subida_en: ahora, dia_visita: true, subida_huella: sinSenal.huella }) // NOVEDAD:sin-senal-actas
  if (envio) Object.assign(a, { subida_id: envio.id, subida_huella: envio.huella }) // NOVEDAD:sin-senal-actas
  if (diaVisita) a.dia_visita = true // NOVEDAD:acta-fecha-del-dia
  escribir(d)
  return acta(a)
}

// ---------- NOVEDAD:sin-senal-actas: subidas desde el teléfono ----------
const cambioEnServidor = () => new HttpError(409, 'Este borrador cambió en el servidor después de que lo abriste en el celular: no se reemplazó.', { code: 'BORRADOR_CAMBIO' })

/** El acta que nació con ese identificador del teléfono (aunque la hayan eliminado). → { id, eliminado } o null. */
export async function actaDeOrigen(userId, origenId) {
  const db = await pg()
  const r = db
    ? (await db.query('SELECT id, eliminado FROM app_actas WHERE user_id = $1 AND origen_id = $2', [userId, origenId])).rows[0]
    : (leer().actas ?? []).find((a) => a.user_id === userId && a.origen_id === origenId)
  return r ? { id: r.id, eliminado: Boolean(r.eliminado) } : null
}

/** De esos borradores, los que no han cambiado desde que subieron del celular. → Set de ids. */
export async function borradoresRecienSubidos(ids) {
  if (!ids.length) return new Set()
  const db = await pg()
  const filas = db
    ? (await db.query('SELECT id FROM app_actas WHERE id = ANY($1::int[]) AND subida_en IS NOT NULL AND actualizado = subida_en', [ids])).rows
    : (leer().actas ?? []).filter((a) => ids.includes(a.id) && a.subida_en && a.actualizado === a.subida_en)
  return new Set(filas.map((x) => x.id))
}

/** Las marcas de subida de un acta (aunque esté eliminada): no salen en ninguna respuesta. */
export async function marcasDeSubida(id) {
  const db = await pg()
  const r = db
    ? (await db.query('SELECT user_id, eliminado, creado, origen_id, subida_id, subida_huella, nacida_telefono, dia_visita FROM app_actas WHERE id = $1', [id])).rows[0]
    : (leer().actas ?? []).find((a) => a.id === id)
  return r ? { userId: r.user_id, eliminado: Boolean(r.eliminado), creado: new Date(r.creado).toISOString(), origenId: r.origen_id ?? null, subidaId: r.subida_id ?? null, subidaHuella: r.subida_huella ?? null, nacidaTelefono: Boolean(r.nacida_telefono), diaVisita: Boolean(r.dia_visita) } : null
}

/**
 * Crea (una sola vez por persona e identificador) el acta que viene del teléfono, y con ella su visita si es nueva: las dos o ninguna.
 * → { acta, repetida }
 */
export async function crearActaDeOrigen({ tipo, userId, componenteId, datos, subcomponenteId = null, visitaId = null, visita = null, origenId, huella, creado = null, delTelefono = false }) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      let idVisita = visitaId
      if (visita) {
        idVisita = (await cli.query('INSERT INTO app_visits (user_id, nombre, tipo, establecimiento, nota, lat, lng, precision, municipio, at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, now())) RETURNING id', [visita.userId, visita.nombre, visita.tipo, visita.establecimiento, visita.nota, visita.lat, visita.lng, visita.precision, visita.municipio ?? null, visita.at ?? null])).rows[0].id
      }
      const { rows } = await cli.query(
        `INSERT INTO app_actas (tipo, user_id, componente_id, datos, visita_id, subcomponente_id, origen_id, subida_id, subida_huella, creado, nacida_telefono, subida_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, COALESCE($9::timestamptz, now()), $10::boolean, CASE WHEN $10::boolean THEN now() END)
         ON CONFLICT (user_id, origen_id) WHERE origen_id IS NOT NULL DO NOTHING RETURNING *`,
        [tipo, userId, componenteId, JSON.stringify(datos), idVisita, subcomponenteId, origenId, huella, creado, delTelefono],
      )
      if (!rows[0]) {
        await cli.query('ROLLBACK') // otra petición igual llegó primero: no queda ni la visita
        // con la MISMA conexión: pedir otra al grupo sin soltar esta lo puede dejar trabado
        const ya = (await cli.query('SELECT * FROM app_actas WHERE user_id = $1 AND origen_id = $2', [userId, origenId])).rows[0]
        return { acta: ya && !ya.eliminado ? acta(ya) : null, repetida: true }
      }
      await cli.query('COMMIT')
      return { acta: acta(rows[0]), repetida: false }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  // versión en archivo: todo síncrono, así dos peticiones iguales no se cruzan
  const d = leer()
  const ya = (d.actas ?? []).find((a) => a.user_id === userId && a.origen_id === origenId)
  if (ya) return { acta: ya.eliminado ? null : acta(ya), repetida: true }
  const ahora = new Date().toISOString()
  let idVisita = visitaId
  if (visita) {
    const v = { id: ++d.seq.visits, user_id: visita.userId, nombre: visita.nombre, tipo: visita.tipo, establecimiento: visita.establecimiento, nota: visita.nota, lat: visita.lat, lng: visita.lng, precision: visita.precision, municipio: visita.municipio ?? null, at: visita.at ?? ahora }
    d.visits.push(v)
    idVisita = v.id
  }
  d.seq.actas = (d.seq.actas ?? 0) + 1
  const r = { id: d.seq.actas, tipo, estado: 'borrador', numero: null, componente_id: componenteId, user_id: userId, datos, creado: creado ?? ahora, actualizado: ahora, finalizado: null, envios: [], visita_id: idVisita, subcomponente_id: subcomponenteId, origen_id: origenId, subida_id: origenId, subida_huella: huella, ...(delTelefono ? { nacida_telefono: true, subida_en: ahora } : {}) }
  d.actas = [...(d.actas ?? []), r]
  escribir(d)
  return { acta: acta(r), repetida: false }
}

/** Reemplaza el borrador SOLO si sigue como se revisó (`antes`); si cambió entre tanto → 409. */
export async function aplicarSubida(id, { antes, datos, subidaId, huella, nacida = false }) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const a = (await cli.query("SELECT datos FROM app_actas WHERE id = $1 AND estado = 'borrador' AND eliminado IS NULL FOR UPDATE", [id])).rows[0]
      if (!a || estable(a.datos) !== estable(antes)) throw cambioEnServidor()
      const { rows } = await cli.query('UPDATE app_actas SET datos = $2, actualizado = now(), subida_id = $3, subida_huella = $4, subida_en = now(), nacida_telefono = nacida_telefono OR $5::boolean WHERE id = $1 RETURNING *', [id, JSON.stringify(datos), subidaId, huella, nacida])
      await cli.query('COMMIT')
      return acta(rows[0])
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador' && !x.eliminado)
  if (!a || estable(a.datos) !== estable(antes)) throw cambioEnServidor()
  const ahora = new Date().toISOString()
  Object.assign(a, { datos, actualizado: ahora, subida_id: subidaId, subida_huella: huella, subida_en: ahora, ...(nacida ? { nacida_telefono: true } : {}) })
  escribir(d)
  return acta(a)
}

export async function registrarEnvio(id, envio) {
  const db = await pg()
  if (db) {
    await db.query('UPDATE app_actas SET envios = envios || $2::jsonb WHERE id = $1', [id, JSON.stringify([envio])])
    return
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id)
  if (a) {
    a.envios = [...(a.envios ?? []), envio]
    escribir(d)
  }
}

// ---------- NOVEDAD:sin-senal-correo: envíos con identificador del celular ----------
/** Lo que se sabe de ese envío. → [{ destino, actaId, estado, en }] */
export async function correosUnicos(userId, id) {
  const db = await pg()
  const filas = db
    ? (await db.query('SELECT destino, acta_id, estado, en FROM app_correos_unicos WHERE user_id = $1 AND id = $2', [userId, id])).rows
    : (leer().correos_unicos ?? []).filter((x) => x.user_id === userId && x.id === id)
  return filas.map((x) => ({ destino: x.destino, actaId: x.acta_id, estado: x.estado, en: new Date(x.en).toISOString() }))
}

/** Aparta ese destinatario para enviarlo, UNA sola petición a la vez: solo si nunca se intentó o se sabe que no salió. → true si es de quien llama. */
export async function tomarCorreoUnico(userId, id, destino, actaId) {
  const db = await pg()
  if (db) {
    const r = await db.query(
      `INSERT INTO app_correos_unicos (user_id, id, destino, acta_id, estado) VALUES ($1, $2, $3, $4, 'enviando')
       ON CONFLICT (user_id, id, destino) DO UPDATE SET estado = 'enviando', en = now() WHERE app_correos_unicos.estado = 'fallo' AND app_correos_unicos.acta_id = EXCLUDED.acta_id
       RETURNING 1`,
      [userId, id, destino, actaId],
    )
    return r.rowCount > 0
  }
  // versión en archivo: todo síncrono, así dos peticiones iguales no se cruzan
  const d = leer()
  const ya = (d.correos_unicos ?? []).find((x) => x.user_id === userId && x.id === id && x.destino === destino)
  if (ya && (ya.estado !== 'fallo' || ya.acta_id !== actaId)) return false
  if (ya) Object.assign(ya, { estado: 'enviando', en: new Date().toISOString() })
  else d.correos_unicos = [...(d.correos_unicos ?? []), { user_id: userId, id, destino, acta_id: actaId, estado: 'enviando', en: new Date().toISOString() }]
  escribir(d)
  return true
}

/** No salió ('fallo') o no se puede saber ('dudoso'). */
export async function soltarCorreoUnico(userId, id, destino, estado) {
  const db = await pg()
  if (db) {
    await db.query("UPDATE app_correos_unicos SET estado = $4, en = now() WHERE user_id = $1 AND id = $2 AND destino = $3 AND estado = 'enviando'", [userId, id, destino, estado])
    return
  }
  const d = leer()
  const x = (d.correos_unicos ?? []).find((y) => y.user_id === userId && y.id === id && y.destino === destino && y.estado === 'enviando')
  if (!x) return
  Object.assign(x, { estado, en: new Date().toISOString() })
  escribir(d)
}

/** Salió: la marca y el «Enviado a» del acta quedan juntos (los dos o ninguno). */
export async function confirmarCorreoUnico(userId, id, destino, actaId, envio) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      await cli.query("UPDATE app_correos_unicos SET estado = 'enviado', en = now() WHERE user_id = $1 AND id = $2 AND destino = $3", [userId, id, destino])
      await cli.query('UPDATE app_actas SET envios = envios || $2::jsonb WHERE id = $1', [actaId, JSON.stringify([envio])])
      await cli.query('COMMIT')
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
    return
  }
  const d = leer()
  const x = (d.correos_unicos ?? []).find((y) => y.user_id === userId && y.id === id && y.destino === destino)
  if (x) Object.assign(x, { estado: 'enviado', en: new Date().toISOString() })
  const a = (d.actas ?? []).find((y) => y.id === actaId)
  if (a) a.envios = [...(a.envios ?? []), envio]
  escribir(d)
}

/** Borrado lógico del borrador (y de sus fotos, si quedó alguna): queda guardado con la fecha y quién lo borró. */
export async function borrarBorrador(id, por = null) {
  const db = await pg()
  if (db) {
    const ok = (await db.query("UPDATE app_actas SET eliminado = now(), eliminado_por = $2 WHERE id = $1 AND estado = 'borrador' AND eliminado IS NULL", [id, por])).rowCount > 0
    if (ok) await db.query('UPDATE app_evidencias SET eliminado = now(), eliminado_por = $2 WHERE acta_id = $1 AND eliminado IS NULL', [id, por])
    return ok
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador' && !x.eliminado)
  if (!a) return false
  const ahora = new Date().toISOString()
  Object.assign(a, { eliminado: ahora, eliminado_por: por })
  for (const e of d.evidencias ?? []) if (e.acta_id === id && !e.eliminado) Object.assign(e, { eliminado: ahora, eliminado_por: por })
  escribir(d)
  return true
}

// ---------- historial ----------
const movimiento = (r) => ({
  id: Number(r.id), en: new Date(r.en).toISOString(), userId: r.user_id ?? null, nombre: r.nombre || '', rol: r.rol || null, componenteId: r.componente_id ?? null,
  objetivo: r.objetivo || null, objetivoComponenteId: r.objetivo_componente_id ?? null, modulo: r.modulo, accion: r.accion, detalle: r.detalle && typeof r.detalle === 'object' ? r.detalle : {}, ip: r.ip || null,
})

// `destino` (opcional, lo usa NOVEDAD:almacen-pdf-neutro para dejar la constancia en la MISMA transacción que el PDF): { cli } = cliente de Postgres ya dentro de una transacción. Sin él, todo igual que siempre.
export async function agregarHistorial(evento, destino = {}) {
  // NOVEDAD:historial-sin-correo — dentro de una transacción ajena (`destino.cli`) no se lee nada: quien llama ya lo trae tapado
  const e = destino.cli ? evento : (await taparSiCorresponde())(evento)
  const db = destino.cli ?? (await pg())
  const vals = [e.userId, e.nombre ?? '', e.rol, e.componenteId, e.objetivo, e.objetivoComponenteId, e.modulo, e.accion, JSON.stringify(e.detalle ?? {}), e.metodo, e.ruta, e.ip]
  if (db) {
    await db.query('INSERT INTO app_historial (user_id, nombre, rol, componente_id, objetivo, objetivo_componente_id, modulo, accion, detalle, metodo, ruta, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', vals)
    return
  }
  const d = leer()
  anotarHistorialLocal(d, e)
  escribir(d)
}
/** NOVEDAD:historial-sin-correo — la función que deja un evento listo para guardar según lo aprobado. */
export async function taparSiCorresponde() {
  return (await novedadActiva(NOVEDAD_SIN_CORREO)) ? sinCorreos : (e) => e
}
/** Síncrona (sin esperas): agrega el evento a los datos locales que quien llama escribe después. */
export function anotarHistorialLocal(d, e) {
  d.seq.historial = (d.seq.historial ?? 0) + 1
  d.historial = [...(d.historial ?? []), { id: d.seq.historial, en: new Date().toISOString(), user_id: e.userId, nombre: e.nombre ?? '', rol: e.rol, componente_id: e.componenteId, objetivo: e.objetivo, objetivo_componente_id: e.objetivoComponenteId, modulo: e.modulo, accion: e.accion, detalle: e.detalle ?? {}, metodo: e.metodo, ruta: e.ruta, ip: e.ip }]
}

/**
 * NOVEDAD:seguridad-ronda-1 — un intento de entrada fallido se guarda como MÁXIMO UNA fila por IP y persona cada 10 minutos, con un contador (`detalle.intentos`): el segundo intento en esa
 * ventana solo suma uno al contador de la fila ya guardada. Nada de lo ya guardado se toca ni se borra (solo se suma a filas marcadas por esta novedad, con `ultimoIntento`; nunca a las de antes). Queda documentado: con «historial-campos-seguros» apagada dos cuentas con el mismo nombre visible desde la misma IP comparten fila. En Postgres un candado por IP+persona evita que dos intentos a la vez creen dos filas.
 */
export async function agregarFalloAgrupado(e, { ventanaMin = 10 } = {}) {
  const db = await pg()
  const ultimo = new Date().toISOString()
  const nuevo = { ...e, detalle: { ...(e.detalle ?? {}), intentos: 1, ultimoIntento: ultimo } }
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      await cli.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`hist-fallo|${e.ip ?? ''}|${e.objetivo ?? ''}`])
      const r = await cli.query(
        `UPDATE app_historial SET detalle = detalle || jsonb_build_object('intentos', COALESCE((detalle->>'intentos')::int, 1) + 1, 'ultimoIntento', $4::text)
         WHERE id = (SELECT id FROM app_historial WHERE accion = $5 AND metodo IS NOT DISTINCT FROM $6 AND ruta IS NOT DISTINCT FROM $7 AND ip IS NOT DISTINCT FROM $1 AND objetivo IS NOT DISTINCT FROM $2 AND detalle->>'fallido' = 'true' AND detalle->>'ultimoIntento' IS NOT NULL AND detalle->>'usuario' IS NOT DISTINCT FROM $8 AND en > now() - make_interval(mins => $3) ORDER BY id DESC LIMIT 1)`,
        [e.ip ?? null, e.objetivo ?? null, ventanaMin, ultimo, e.accion, e.metodo ?? null, e.ruta ?? null, e.detalle?.usuario ?? null],
      )
      if (!r.rowCount) await cli.query('INSERT INTO app_historial (user_id, nombre, rol, componente_id, objetivo, objetivo_componente_id, modulo, accion, detalle, metodo, ruta, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [nuevo.userId, nuevo.nombre ?? '', nuevo.rol, nuevo.componenteId, nuevo.objetivo, nuevo.objetivoComponenteId, nuevo.modulo, nuevo.accion, JSON.stringify(nuevo.detalle), nuevo.metodo, nuevo.ruta, nuevo.ip])
      await cli.query('COMMIT')
      return r.rowCount ? 'sumado' : 'nuevo'
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const desde = Date.now() - ventanaMin * 60000
  const previa = [...(d.historial ?? [])].reverse().find((x) => x.accion === e.accion && (x.metodo ?? null) === (e.metodo ?? null) && (x.ruta ?? null) === (e.ruta ?? null) && (x.detalle?.usuario ?? null) === (e.detalle?.usuario ?? null) && (x.ip ?? null) === (e.ip ?? null) && (x.objetivo ?? null) === (e.objetivo ?? null) && x.detalle?.fallido === true && x.detalle?.ultimoIntento && Date.parse(x.en) > desde)
  if (previa) {
    previa.detalle = { ...previa.detalle, intentos: (Number(previa.detalle.intentos) || 1) + 1, ultimoIntento: ultimo }
    escribir(d)
    return 'sumado'
  }
  await agregarHistorial(nuevo)
  return 'nuevo'
}

/**
 * Una página del historial, lo más reciente primero. comps: solo lo de esos componentes (quien lo hizo o sobre quien fue);
 * filtros: userId, modulo, desde/hasta (ISO), q (texto en la acción, la persona o sobre quién).
 */
export async function listarHistorial({ comps = null, userId, modulo, desde, hasta, q, limite = 50, saltar = 0, enDetalle = false } = {}) {
  const db = await pg()
  if (db) {
    const w = []
    const v = []
    // cada valor va como parámetro ($1, $2…)
    const p = (val) => {
      v.push(val)
      return `$${v.length}`
    }
    if (comps) {
      const x = p(comps)
      w.push(`(componente_id = ANY(${x}) OR objetivo_componente_id = ANY(${x}))`)
    }
    if (userId) w.push(`user_id = ${p(userId)}`)
    if (modulo) w.push(`modulo = ${p(modulo)}`)
    if (desde) w.push(`en >= ${p(desde)}`)
    if (hasta) w.push(`en < ${p(hasta)}`)
    if (q) {
      const x = p(`%${q}%`)
      // NOVEDAD:historial-detalle-completo (enDetalle): la búsqueda también mira dentro del detalle y la IP
      w.push(`(accion ILIKE ${x} OR nombre ILIKE ${x} OR COALESCE(objetivo, '') ILIKE ${x}${enDetalle ? ` OR COALESCE(detalle->'completo'->>'buscable', '') ILIKE ${x} OR COALESCE(ip, '') ILIKE ${x}` : ''})`)
    }
    const donde = w.length ? `WHERE ${w.join(' AND ')}` : ''
    const total = (await db.query(`SELECT COUNT(*)::int AS n FROM app_historial ${donde}`, v)).rows[0].n
    const rows = (await db.query(`SELECT * FROM app_historial ${donde} ORDER BY en DESC, id DESC LIMIT ${Number(limite)} OFFSET ${Number(saltar)}`, v)).rows
    return { total, movimientos: rows.map(movimiento) }
  }
  const t = (q ?? '').toLowerCase()
  const lista = (leer().historial ?? [])
    .filter((r) => (!comps || comps.includes(r.componente_id) || comps.includes(r.objetivo_componente_id)) && (!userId || r.user_id === userId) && (!modulo || r.modulo === modulo) && (!desde || r.en >= desde) && (!hasta || r.en < hasta))
    .filter((r) => !t || `${r.accion} ${r.nombre} ${r.objetivo ?? ''}${enDetalle ? ` ${r.detalle?.completo?.buscable ?? ''} ${r.ip ?? ''}` : ''}`.toLowerCase().includes(t))
    .sort((a, b) => (a.en < b.en ? 1 : a.en > b.en ? -1 : b.id - a.id))
  return { total: lista.length, movimientos: lista.slice(saltar, saltar + limite).map(movimiento) }
}

/**
 * NOVEDAD:historial-detalle-completo: lo mínimo del acta para el historial, SIN firmas, fotos ni textos: sus datos de control y una huella
 * (md5) de cada campo, para saber QUÉ campos cambiaron sin leer su contenido. En Postgres las huellas se calculan en la base.
 */
export async function actaLiviana(id) {
  const db = await pg()
  const NOMBRES = ['nombreComercial', 'nombre', 'establecimiento', 'razonSocial', 'propietario', 'placa']
  if (db) {
    const r = (await db.query(`SELECT id, tipo, estado, numero, componente_id, subcomponente_id, visita_id, (eliminado IS NOT NULL) AS en_papelera,
      CASE WHEN jsonb_typeof(envios) = 'array' THEN jsonb_array_length(envios) ELSE 0 END AS envios,
      ${NOMBRES.map((n, i) => `datos->>'${n}' AS n${i}`).join(', ')},
      (SELECT COALESCE(jsonb_object_agg(k, md5(v::text)), '{}'::jsonb) FROM jsonb_each(CASE WHEN jsonb_typeof(datos) = 'object' THEN datos ELSE '{}'::jsonb END) AS t(k, v)) AS h,
      (SELECT COALESCE(jsonb_object_agg(k, md5(v::text)), '{}'::jsonb) FROM jsonb_each(CASE WHEN jsonb_typeof(datos->'respuestas') = 'object' THEN datos->'respuestas' ELSE '{}'::jsonb END) AS t(k, v)) AS hr
      FROM app_actas WHERE id = $1`, [id])).rows[0]
    if (!r) return null
    const huellas = { ...r.h }
    for (const [k, v] of Object.entries(r.hr ?? {})) huellas[`respuestas.${k}`] = v
    return { id: r.id, tipo: r.tipo, estado: r.estado, numero: r.numero ?? null, componenteId: r.componente_id ?? null, subcomponenteId: r.subcomponente_id ?? null, visitaId: r.visita_id ?? null, envios: r.envios, enPapelera: r.en_papelera, establecimiento: NOMBRES.map((_, i) => String(r['n' + i] ?? '').trim()).find(Boolean) ?? '', huellas }
  }
  const r = (leer().actas ?? []).find((a) => a.id === id)
  if (!r) return null
  const datos = r.datos && typeof r.datos === 'object' ? r.datos : {}
  const md5 = (v) => crypto.createHash('md5').update(JSON.stringify(v) ?? '').digest('hex')
  const huellas = Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, md5(v)]))
  if (datos.respuestas && typeof datos.respuestas === 'object') for (const [k, v] of Object.entries(datos.respuestas)) huellas[`respuestas.${k}`] = md5(v)
  return { id: r.id, tipo: r.tipo, estado: r.estado, numero: r.numero ?? null, componenteId: r.componente_id ?? null, subcomponenteId: r.subcomponente_id ?? null, visitaId: r.visita_id ?? null, envios: Array.isArray(r.envios) ? r.envios.length : 0, enPapelera: Boolean(r.eliminado), establecimiento: NOMBRES.map((n) => String(datos[n] ?? '').trim()).find(Boolean) ?? '', huellas }
}

/** NOVEDAD:historial-detalle-completo: una foto de evidencia SIN su imagen: a qué acta pertenece, su municipio y si está en la papelera. */
export async function evidenciaLiviana(id) {
  const db = await pg()
  if (db) {
    const r = (await db.query('SELECT acta_id, municipio, (eliminado IS NOT NULL) AS en_papelera FROM app_evidencias WHERE id = $1', [id])).rows[0]
    return r ? { actaId: r.acta_id, municipio: r.municipio || null, enPapelera: r.en_papelera } : null
  }
  const e = (leer().evidencias ?? []).find((x) => x.id === id)
  return e ? { actaId: e.acta_id, municipio: e.municipio || null, enPapelera: Boolean(e.eliminado) } : null
}

/** El acta aunque esté en la papelera (para el historial). */
export async function actaCualquiera(id) {
  const db = await pg()
  return acta(db ? (await db.query('SELECT * FROM app_actas WHERE id = $1', [id])).rows[0] : (leer().actas ?? []).find((a) => a.id === id))
}

/** Papelera: lo borrado con borrado lógico (actas y fotos de actas que no están borradas), lo más reciente primero. */
export async function listarEliminados() {
  const db = await pg()
  const conMarca = (r) => ({ eliminado: r.eliminado ? new Date(r.eliminado).toISOString() : null, eliminadoPor: r.eliminado_por ?? null })
  if (db) {
    const actas = (await db.query('SELECT * FROM app_actas WHERE eliminado IS NOT NULL AND eliminado_lote IS NULL ORDER BY eliminado DESC LIMIT 300')).rows
    const evid = (await db.query('SELECT e.id, e.acta_id, e.eliminado, e.eliminado_por, a.numero, a.componente_id, a.tipo, a.datos FROM app_evidencias e JOIN app_actas a ON a.id = e.acta_id WHERE e.eliminado IS NOT NULL AND e.eliminado_lote IS NULL AND a.eliminado IS NULL ORDER BY e.eliminado DESC LIMIT 300')).rows
    return {
      actas: actas.map((r) => ({ ...acta(r), ...conMarca(r) })),
      evidencias: evid.map((r) => ({ id: r.id, actaId: r.acta_id, numero: r.numero ?? null, componenteId: r.componente_id ?? null, tipo: r.tipo, datos: r.datos ?? {}, ...conMarca(r) })),
    }
  }
  const d = leer()
  const todas = d.actas ?? []
  const desc = (a, b) => (a.eliminado < b.eliminado ? 1 : -1)
  return {
    actas: todas.filter((a) => a.eliminado && !a.eliminado_lote).sort(desc).map((r) => ({ ...acta(r), ...conMarca(r) })),
    evidencias: (d.evidencias ?? [])
      .filter((e) => e.eliminado && !e.eliminado_lote)
      .map((e) => ({ e, a: todas.find((x) => x.id === e.acta_id) }))
      .filter(({ a }) => a && !a.eliminado)
      .sort((x, y) => desc(x.e, y.e))
      .map(({ e, a }) => ({ id: e.id, actaId: e.acta_id, numero: a.numero ?? null, componenteId: a.componente_id ?? null, tipo: a.tipo, datos: a.datos ?? {}, ...conMarca(e) })),
  }
}

/** Saca el acta de la papelera (y las fotos que se borraron con ella). */
export async function recuperarActa(id) {
  const db = await pg()
  if (db) {
    // primero las fotos que se borraron junto con el acta (en el mismo momento), luego el acta
    await db.query("UPDATE app_evidencias SET eliminado = NULL, eliminado_por = NULL WHERE acta_id = $1 AND eliminado IS NOT NULL AND eliminado_lote IS NULL AND eliminado >= (SELECT eliminado - interval '1 minute' FROM app_actas WHERE id = $1 AND eliminado IS NOT NULL)", [id])
    return (await db.query('UPDATE app_actas SET eliminado = NULL, eliminado_por = NULL WHERE id = $1 AND eliminado IS NOT NULL AND eliminado_lote IS NULL', [id])).rowCount > 0
  }
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.eliminado && !x.eliminado_lote)
  if (!a) return false
  for (const e of d.evidencias ?? []) if (e.acta_id === id && e.eliminado && e.eliminado >= a.eliminado) Object.assign(e, { eliminado: null, eliminado_por: null })
  Object.assign(a, { eliminado: null, eliminado_por: null })
  escribir(d)
  return true
}

/**
 * Saca una foto de la papelera. NOVEDAD:seguridad-ronda-1 — con `max`, la foto solo vuelve si el acta no pasa de ese tope de fotos visibles (con el MISMO bloqueo del acta que usan las cargas);
 * si no cabe se queda en la papelera. → true | false (no estaba en la papelera) | 'llena'
 */
export async function recuperarEvidencia(id, { max = null } = {}) {
  const db = await pg()
  if (db && max) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const e = (await cli.query('SELECT acta_id FROM app_evidencias WHERE id = $1 AND eliminado IS NOT NULL AND eliminado_lote IS NULL', [id])).rows[0]
      if (!e) {
        await cli.query('ROLLBACK')
        return false
      }
      await cli.query('SELECT id FROM app_actas WHERE id = $1 FOR UPDATE', [e.acta_id])
      const n = Number((await cli.query('SELECT count(*)::int AS n FROM app_evidencias WHERE acta_id = $1 AND eliminado IS NULL', [e.acta_id])).rows[0].n)
      if (n >= max) {
        await cli.query('ROLLBACK')
        return 'llena'
      }
      const r = await cli.query('UPDATE app_evidencias SET eliminado = NULL, eliminado_por = NULL WHERE id = $1 AND eliminado IS NOT NULL AND eliminado_lote IS NULL', [id])
      await cli.query('COMMIT')
      return r.rowCount > 0
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  if (db) return (await db.query('UPDATE app_evidencias SET eliminado = NULL, eliminado_por = NULL WHERE id = $1 AND eliminado IS NOT NULL AND eliminado_lote IS NULL', [id])).rowCount > 0
  const d = leer()
  const e = (d.evidencias ?? []).find((x) => x.id === id && x.eliminado && !x.eliminado_lote)
  if (!e) return false
  if (max && (d.evidencias ?? []).filter((x) => x.acta_id === e.acta_id && !x.eliminado).length >= max) return 'llena'
  Object.assign(e, { eliminado: null, eliminado_por: null })
  escribir(d)
  return true
}

/** Las actas hechas en una visita. */
export async function actasDeVisita(visitaId) {
  const db = await pg()
  const rows = db ? (await db.query('SELECT * FROM app_actas WHERE visita_id = $1 AND eliminado IS NULL ORDER BY creado, id', [visitaId])).rows : (leer().actas ?? []).filter((a) => a.visita_id === visitaId && !a.eliminado)
  return rows.map(acta)
}

/** Une el acta con la visita en que se hizo (evidencias). */
export async function ponerVisitaActa(id, visitaId) {
  const db = await pg()
  if (db) return acta((await db.query('UPDATE app_actas SET visita_id = $2 WHERE id = $1 AND eliminado IS NULL RETURNING *', [id, visitaId])).rows[0])
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id)
  if (!a) return null
  a.visita_id = visitaId
  escribir(d)
  return acta(a)
}

// ---------- evidencias (fotos de la visita con su georreferencia): llegan ya cifradas ----------
const evidencia = (r) =>
  r && {
    id: r.id,
    actaId: r.acta_id,
    userId: r.user_id,
    lat: r.lat == null ? null : Number(r.lat),
    lng: r.lng == null ? null : Number(r.lng),
    precision: r.precision == null ? null : Number(r.precision),
    municipio: r.municipio || null,
    tomada: r.tomada ? new Date(r.tomada).toISOString() : null,
    creado: new Date(r.creado).toISOString(),
  }

/**
 * NOVEDAD:seguridad-ronda-1 — con `max`, el tope de fotos por acta es ATÓMICO: en Postgres se bloquea la fila del acta dentro de una transacción, se cuentan las fotos vivas y se inserta
 * solo si caben (dos cargas a la vez no pasan del tope); con archivo todo ocurre en una sola escritura. Devuelve null si el acta ya está llena. Nunca borra nada.
 */
export async function crearEvidencia(e, { max = null } = {}) {
  const db = await pg()
  if (db && max) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const acta = (await cli.query('SELECT id FROM app_actas WHERE id = $1 FOR UPDATE', [e.actaId])).rows[0]
      const n = acta ? Number((await cli.query('SELECT count(*)::int AS n FROM app_evidencias WHERE acta_id = $1 AND eliminado IS NULL', [e.actaId])).rows[0].n) : max
      if (!acta || n >= max) {
        await cli.query('ROLLBACK')
        return null
      }
      const { rows } = await cli.query(
        'INSERT INTO app_evidencias (acta_id, user_id, lat, lng, precision, municipio, tomada, mime, datos) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, acta_id, user_id, lat, lng, precision, municipio, tomada, creado',
        [e.actaId, e.userId, e.lat, e.lng, e.precision, e.municipio, e.tomada, e.mime, e.datos],
      )
      await cli.query('COMMIT')
      return evidencia(rows[0])
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  if (db) {
    const { rows } = await db.query(
      'INSERT INTO app_evidencias (acta_id, user_id, lat, lng, precision, municipio, tomada, mime, datos) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, acta_id, user_id, lat, lng, precision, municipio, tomada, creado',
      [e.actaId, e.userId, e.lat, e.lng, e.precision, e.municipio, e.tomada, e.mime, e.datos],
    )
    return evidencia(rows[0])
  }
  const d = leer()
  if (max && (d.evidencias ?? []).filter((x) => x.acta_id === e.actaId && !x.eliminado).length >= max) return null
  d.seq.evidencias = (d.seq.evidencias ?? 0) + 1
  const r = { id: d.seq.evidencias, acta_id: e.actaId, user_id: e.userId, lat: e.lat, lng: e.lng, precision: e.precision, municipio: e.municipio, tomada: e.tomada, mime: e.mime, datos: e.datos.toString('base64'), creado: new Date().toISOString() }
  d.evidencias = [...(d.evidencias ?? []), r]
  escribir(d)
  return evidencia(r)
}

// NOVEDAD:sin-senal-fotos — la foto que llega con identificador del celular. `eliminada`: está en la papelera (el servidor la tiene igual).
const CON_ORIGEN = 'SELECT id, acta_id, user_id, lat, lng, precision, municipio, tomada, creado, (eliminado IS NOT NULL) AS borrada FROM app_evidencias WHERE user_id = $1 AND origen_id = $2'
const deOrigen = (r) => r && { actaId: r.acta_id, evidencia: r.borrada || r.eliminado ? null : evidencia(r) }

/** → { actaId, evidencia (null si está en la papelera) } o null si nunca llegó. */
export async function evidenciaDeOrigen(userId, origen) {
  const db = await pg()
  if (db) return deOrigen((await db.query(CON_ORIGEN, [userId, origen])).rows[0]) ?? null
  return deOrigen((leer().evidencias ?? []).find((x) => x.user_id === userId && x.origen_id === origen)) ?? null
}

/**
 * Guarda la foto UNA sola vez por identificador, aunque lleguen dos peticiones iguales a la vez, y con el tope por acta dentro de la
 * misma operación. → { actaId, evidencia, repetida } o null si el acta ya está llena.
 */
export async function crearEvidenciaUnica(e, origen, max) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const acta = (await cli.query('SELECT id FROM app_actas WHERE id = $1 FOR UPDATE', [e.actaId])).rows[0]
      let ya = deOrigen((await cli.query(CON_ORIGEN, [e.userId, origen])).rows[0])
      const n = acta ? Number((await cli.query('SELECT count(*)::int AS n FROM app_evidencias WHERE acta_id = $1 AND eliminado IS NULL', [e.actaId])).rows[0].n) : max
      if (ya || !acta || n >= max) {
        await cli.query('ROLLBACK')
        return ya ? { ...ya, repetida: true } : null
      }
      const { rows } = await cli.query(
        'INSERT INTO app_evidencias (acta_id, user_id, lat, lng, precision, municipio, tomada, mime, datos, origen_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (user_id, origen_id) WHERE origen_id IS NOT NULL DO NOTHING RETURNING id, acta_id, user_id, lat, lng, precision, municipio, tomada, creado',
        [e.actaId, e.userId, e.lat, e.lng, e.precision, e.municipio, e.tomada, e.mime, e.datos, origen],
      )
      if (rows[0]) {
        await cli.query('COMMIT')
        return { actaId: e.actaId, evidencia: evidencia(rows[0]), repetida: false }
      }
      // otra petición con el mismo identificador (en otra acta) ganó
      await cli.query('ROLLBACK')
      ya = deOrigen((await cli.query(CON_ORIGEN, [e.userId, origen])).rows[0])
      return ya ? { ...ya, repetida: true } : null
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  // versión en archivo: todo síncrono, así dos peticiones iguales no se cruzan
  const d = leer()
  const ya = deOrigen((d.evidencias ?? []).find((x) => x.user_id === e.userId && x.origen_id === origen))
  if (ya) return { ...ya, repetida: true }
  if ((d.evidencias ?? []).filter((x) => x.acta_id === e.actaId && !x.eliminado).length >= max) return null
  d.seq.evidencias = (d.seq.evidencias ?? 0) + 1
  const r = { id: d.seq.evidencias, acta_id: e.actaId, user_id: e.userId, lat: e.lat, lng: e.lng, precision: e.precision, municipio: e.municipio, tomada: e.tomada, mime: e.mime, datos: e.datos.toString('base64'), creado: new Date().toISOString(), origen_id: origen }
  d.evidencias = [...(d.evidencias ?? []), r]
  escribir(d)
  return { actaId: e.actaId, evidencia: evidencia(r), repetida: false }
}

/** Las evidencias de varias actas (sin la imagen). */
export async function listarEvidencias(actaIds) {
  if (!actaIds.length) return []
  const db = await pg()
  if (db) return (await db.query('SELECT id, acta_id, user_id, lat, lng, precision, municipio, tomada, creado FROM app_evidencias WHERE acta_id = ANY($1) AND eliminado IS NULL ORDER BY creado, id', [actaIds])).rows.map(evidencia)
  return (leer().evidencias ?? []).filter((e) => actaIds.includes(e.acta_id) && !e.eliminado).map(evidencia)
}

export async function imagenEvidencia(id) {
  const db = await pg()
  if (db) {
    const r = (await db.query('SELECT acta_id, mime, datos FROM app_evidencias WHERE id = $1 AND eliminado IS NULL', [id])).rows[0]
    return r ? { actaId: r.acta_id, mime: r.mime, datos: r.datos } : null
  }
  const e = (leer().evidencias ?? []).find((x) => x.id === id && !x.eliminado)
  return e ? { actaId: e.acta_id, mime: e.mime, datos: Buffer.from(e.datos, 'base64') } : null
}

/** Borrado lógico de una foto: queda guardada con la fecha y quién la borró. */
export async function borrarEvidencia(id, por = null) {
  const db = await pg()
  if (db) return (await db.query('UPDATE app_evidencias SET eliminado = now(), eliminado_por = $2 WHERE id = $1 AND eliminado IS NULL', [id, por])).rowCount > 0
  const d = leer()
  const e = (d.evidencias ?? []).find((x) => x.id === id && !x.eliminado)
  if (!e) return false
  Object.assign(e, { eliminado: new Date().toISOString(), eliminado_por: por })
  escribir(d)
  return true
}

// ---------- contratos iniciales (NOVEDAD:contratos-carga) ----------
const contrato = (r) =>
  r && {
    id: r.id,
    numero: r.numero,
    userId: r.user_id,
    componenteId: r.componente_id ?? null,
    cargadoPor: r.cargado_por,
    ficha: r.ficha && typeof r.ficha === 'object' ? r.ficha : {},
    obligaciones: Array.isArray(r.obligaciones) ? r.obligaciones.map(String) : [],
    creado: new Date(r.creado).toISOString(),
    actualizado: new Date(r.actualizado).toISOString(),
    // NOVEDAD:contratos-actas-inicio: se llenan al cargar el acta
    fechaInicio: r.fecha_inicio || null,
    fechaFin: r.fecha_fin || null,
    fechaSuscripcion: r.fecha_suscripcion || null,
    anticipo: r.anticipo === null || r.anticipo === undefined ? null : Number(r.anticipo),
    // NOVEDAD:contratos-elegir-dato
    elecciones: r.elecciones && typeof r.elecciones === 'object' && !Array.isArray(r.elecciones) ? r.elecciones : {},
    // NOVEDAD:contratos-adiciones: solo salen si el contrato tiene adiciones (los demás, idénticos a hoy)
    ...(Number(r.valor_adiciones) > 0 ? { valorAdiciones: Number(r.valor_adiciones) } : {}),
    ...(r.fecha_fin_original ? { fechaFinOriginal: r.fecha_fin_original } : {}),
  }

export async function listarContratos() {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_contratos WHERE ${V()} ORDER BY id DESC`)).rows : (leer().contratos ?? []).filter(vivo).sort((a, b) => b.id - a.id)
  return rows.map(contrato)
}
/** NOVEDAD:contratos-mi-ficha — los contratos (vivos) de los que esta persona es titular, del más nuevo al más viejo. */
export async function contratosDeUsuario(userId) {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_contratos WHERE user_id = $1 AND ${V()} ORDER BY id DESC`, [userId])).rows : (leer().contratos ?? []).filter((c) => c.user_id === userId && vivo(c)).sort((a, b) => b.id - a.id)
  return rows.map(contrato)
}
export async function contratoPorId(id) {
  const db = await pg()
  return contrato(db ? (await db.query(`SELECT * FROM app_contratos WHERE id = $1 AND ${V()}`, [id])).rows[0] : (leer().contratos ?? []).find((c) => c.id === id && vivo(c)))
}
/**
 * NOVEDAD:contratos-elegir-dato — fija (valor 'contrato' | 'acta') o quita (valor null) la elección de un dato que difiere. Idempotente: repetirla no cambia nada.
 * No toca el dato del contrato ni el del acta. → { estado: 'sin-contrato' | 'igual' | 'cambiado' }
 */
export async function fijarEleccion({ contratoId, campo, valor, userId }) {
  const db = await pg()
  const cuando = new Date().toISOString()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT elecciones FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato' }
      }
      const e = c.elecciones && typeof c.elecciones === 'object' ? c.elecciones : {}
      if ((e[campo]?.valor ?? null) === valor) {
        await cli.query('ROLLBACK')
        return { estado: 'igual' }
      }
      const nuevo = { ...e }
      if (valor === null) delete nuevo[campo]
      else nuevo[campo] = { valor, por: userId, cuando }
      await cli.query('UPDATE app_contratos SET elecciones = $2 WHERE id = $1', [contratoId, JSON.stringify(nuevo)])
      await cli.query('COMMIT')
      return { estado: 'cambiado' }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const c = (d.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato' }
  const e = c.elecciones && typeof c.elecciones === 'object' ? c.elecciones : {}
  if ((e[campo]?.valor ?? null) === valor) return { estado: 'igual' }
  if (valor === null) delete e[campo]
  else e[campo] = { valor, por: userId, cuando }
  c.elecciones = e
  escribir(d)
  return { estado: 'cambiado' }
}
export async function contratoPorNumero(numero) {
  const db = await pg()
  return contrato(db ? (await db.query(`SELECT * FROM app_contratos WHERE numero = $1 AND ${V()}`, [numero])).rows[0] : (leer().contratos ?? []).find((c) => c.numero === numero && vivo(c)))
}

/**
 * Guarda un contrato y, si la cédula (usuario) no tiene cuenta, la cuenta «pendiente» (inactiva, contraseña al azar, rol usuario), todo junto:
 * o quedan las dos cosas o ninguna. Idempotente por número: si ya estaba cargado devuelve { estado: 'ya-existia' } sin tocar nada.
 * validarCuenta(u) puede lanzar para rechazar una cuenta que ya existía (por ejemplo, de otro componente).
 */
export async function crearContratoConCuenta({ numero, ficha, obligaciones, componenteId, cargadoPor, usuario, nombre, hash, validarCuenta }) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const ya = (await cli.query(`SELECT * FROM app_contratos WHERE numero = $1 AND ${V()}`, [numero])).rows[0]
      if (ya) {
        await cli.query('ROLLBACK')
        return { estado: 'ya-existia', contrato: contrato(ya) }
      }
      let u = (await cli.query(`SELECT * FROM app_users WHERE usuario = $1 AND ${V()}`, [usuario])).rows[0]
      let cuentaNueva = false
      if (u) validarCuenta?.(fila(u))
      else {
        const ins = (await cli.query("INSERT INTO app_users (usuario, nombre, rol, permisos, activo, hash, componente_id, acceso) VALUES ($1, $2, 'usuario', '[]', false, $3, $4, 'pendiente') ON CONFLICT DO NOTHING RETURNING *", [usuario, nombre, hash, componenteId])).rows[0]
        if (ins) [u, cuentaNueva] = [ins, true]
        else {
          u = (await cli.query(`SELECT * FROM app_users WHERE usuario = $1 AND ${V()}`, [usuario])).rows[0]
          validarCuenta?.(fila(u))
        }
      }
      const c = (await cli.query('INSERT INTO app_contratos (numero, user_id, componente_id, cargado_por, ficha, obligaciones) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', [numero, u.id, componenteId, cargadoPor, JSON.stringify(ficha), JSON.stringify(obligaciones)])).rows[0]
      await cli.query('COMMIT')
      return { estado: 'creado', contrato: contrato(c), cuentaNueva, usuario: fila(u) }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      // dos envíos a la vez del mismo contrato: gana uno; el otro lo encuentra ya cargado
      if (err.code === '23505') {
        const ya = await contratoPorNumero(numero)
        if (ya) return { estado: 'ya-existia', contrato: ya }
      }
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  d.contratos = d.contratos ?? []
  const ya = d.contratos.find((c) => c.numero === numero && vivo(c))
  if (ya) return { estado: 'ya-existia', contrato: contrato(ya) }
  let u = d.users.find((x) => x.usuario === usuario && vivo(x))
  let cuentaNueva = false
  if (u) validarCuenta?.(fila(u))
  else {
    u = { id: ++d.seq.users, usuario, nombre, rol: 'usuario', permisos: [], activo: false, hash, creado: new Date().toISOString(), componente_id: componenteId, admin_componentes: [], acceso: 'pendiente' }
    d.users.push(u)
    cuentaNueva = true
  }
  d.seq.contratos = (d.seq.contratos ?? 0) + 1
  const ahora = new Date().toISOString()
  const c = { id: d.seq.contratos, numero, user_id: u.id, componente_id: componenteId, cargado_por: cargadoPor, ficha, obligaciones, creado: ahora, actualizado: ahora }
  d.contratos.push(c)
  escribir(d)
  return { estado: 'creado', contrato: contrato(c), cuentaNueva, usuario: fila(u) }
}

// ---------- actas de inicio (NOVEDAD:contratos-actas-inicio) ----------
const actaInicio = (r) =>
  r && {
    id: r.id,
    contratoId: r.contrato_id,
    numeroActa: r.numero_acta,
    datos: r.datos && typeof r.datos === 'object' ? r.datos : {},
    impuestos: Array.isArray(r.impuestos) ? r.impuestos : [],
    garantias: Array.isArray(r.garantias) ? r.garantias : [],
    cargadoPor: r.cargado_por,
    creado: new Date(r.creado).toISOString(),
  }
// NOVEDAD:contratos-pagos-marcados: pagadoEn / pagadoPor / fechaPagoReal solo existen si el pago está marcado (sin marcar, el pago es idéntico al de siempre)
const pagoContrato = (r) => ({ id: r.id, contratoId: r.contrato_id, item: r.item, fecha: r.fecha || '', desde: r.desde || '', hasta: r.hasta || '', valor: Number(r.valor), descripcion: r.descripcion || '', origen: r.origen || 'acta', reparto: Array.isArray(r.reparto) ? r.reparto : [], ...(r.pagado_en ? { pagadoEn: new Date(r.pagado_en).toISOString(), pagadoPor: r.pagado_por ?? null, fechaPagoReal: r.fecha_pago_real || '' } : {}) })
const supervisorContrato = (r) => ({ id: r.id, contratoId: r.contrato_id, nombre: r.nombre, identificacion: r.identificacion || '', desde: r.desde || '', hasta: r.hasta ?? null, actual: r.actual === true })

export async function actaDeContrato(contratoId) {
  const db = await pg()
  return actaInicio(db ? (await db.query(`SELECT * FROM app_contrato_actas WHERE contrato_id = $1 AND ${V()}`, [contratoId])).rows[0] : (leer().contrato_actas ?? []).find((a) => a.contrato_id === contratoId && vivo(a)))
}
export async function pagosDeContrato(contratoId) {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_contrato_pagos WHERE contrato_id = $1 AND ${V()} ORDER BY item, id`, [contratoId])).rows : (leer().contrato_pagos ?? []).filter((p) => p.contrato_id === contratoId && vivo(p)).sort((a, b) => a.item - b.item || a.id - b.id)
  return rows.map(pagoContrato)
}
/**
 * NOVEDAD:contratos-pagos-marcados — marca (pagado = true) o quita la marca (pagado = false) del pago `item` del cronograma TAL COMO SE LEE. El pago se RECONSTRUYE aquí, con el contrato ya bloqueado (la misma
 * lectura que ve la persona: unirPagosAdiciones con saldos), y se compara su referencia (`ref`: huella de sus filas, periodo, valor y reparto) con la que la persona vio al confirmar: si cambió (otra adición
 * o corrección en el medio) no se marca nada y devuelve 'cambio'. Antes de marcar, `revisar({ pagos, adiciones, pago, pagado })` (de la ruta) valida los topes de los RP afectados y puede devolver { motivo }.
 * Un pago que se lee unido (el mes donde cambia el RP) son varias filas guardadas: se marcan todas. Solo escribe pagado_en / pagado_por / fecha_pago_real: nunca el valor, el reparto ni nada de lo demás.
 * Idempotente: lo que ya está en ese estado no se toca. En Postgres el contrato se bloquea (FOR UPDATE) y todo queda o no queda; el archivo es síncrono.
 * → { estado: 'cambiado' | 'sin-cambio' | 'sin-pago' | 'sin-contrato' | 'cambio' | 'tope', cambiados: n, motivo? }
 */
export async function marcarPagosDeContrato({ contratoId, item, ref, pagado, fechaPago = '', userId, rpActa = '', revisar, rellenar = false }) {
  const decidir = (filasPagos, filasAdics) => {
    const pagos = filasPagos.map(pagoContrato)
    const lista = unirPagosAdiciones(pagos, { rpActa, saldos: true, ...(rellenar ? { adiciones: filasAdics.map(adicionContrato) } : {}) }) // NOVEDAD:adiciones-rp2-numero-despues: el número escrito después se lee en los pagos
    const pago = lista.find((x) => x.item === item)
    if (!pago || !pago.ids?.length) return { estado: 'sin-pago', cambiados: 0 }
    if (referenciaDePago(pago) !== ref) return { estado: 'cambio', cambiados: 0 }
    const v = revisar?.({ pagos: lista, adiciones: filasAdics.map(adicionContrato), pago, pagado })
    if (v?.motivo) return { estado: 'tope', cambiados: 0, motivo: v.motivo }
    return { estado: 'ok', ids: pago.ids }
  }
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT id FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato', cambiados: 0 }
      }
      const filasPagos = (await cli.query(`SELECT * FROM app_contrato_pagos WHERE contrato_id = $1 AND ${V()} ORDER BY item, id`, [contratoId])).rows
      const filasAdics = (await cli.query('SELECT * FROM app_contrato_adiciones WHERE contrato_id = $1 ORDER BY numero_adicion', [contratoId])).rows
      const d = decidir(filasPagos, filasAdics)
      if (d.estado !== 'ok') {
        await cli.query('ROLLBACK')
        return d
      }
      const filas = filasPagos.filter((f) => d.ids.includes(f.id))
      const cambia = filas.filter((f) => Boolean(f.pagado_en) !== pagado).map((f) => f.id)
      if (cambia.length) {
        if (pagado) await cli.query('UPDATE app_contrato_pagos SET pagado_en = now(), pagado_por = $2, fecha_pago_real = $3 WHERE id = ANY($1::int[])', [cambia, userId, fechaPago || null])
        else await cli.query('UPDATE app_contrato_pagos SET pagado_en = NULL, pagado_por = NULL, fecha_pago_real = NULL WHERE id = ANY($1::int[])', [cambia])
      }
      await cli.query('COMMIT')
      return { estado: cambia.length ? 'cambiado' : 'sin-cambio', cambiados: cambia.length }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const c = (d.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato', cambiados: 0 }
  const filasPagos = (d.contrato_pagos ?? []).filter((p) => p.contrato_id === contratoId && vivo(p)).sort((x, y) => x.item - y.item || x.id - y.id)
  const filasAdics = (d.contrato_adiciones ?? []).filter((x) => x.contrato_id === contratoId).sort((x, y) => x.numero_adicion - y.numero_adicion)
  const dec = decidir(filasPagos, filasAdics)
  if (dec.estado !== 'ok') return dec
  const cambia = filasPagos.filter((f) => dec.ids.includes(f.id) && Boolean(f.pagado_en) !== pagado)
  for (const f of cambia) {
    if (pagado) Object.assign(f, { pagado_en: new Date().toISOString(), pagado_por: userId, fecha_pago_real: fechaPago || null })
    else Object.assign(f, { pagado_en: null, pagado_por: null, fecha_pago_real: null })
  }
  if (cambia.length) escribir(d)
  return { estado: cambia.length ? 'cambiado' : 'sin-cambio', cambiados: cambia.length }
}

export async function supervisoresDeContrato(contratoId) {
  const db = await pg()
  const rows = db ? (await db.query(`SELECT * FROM app_supervisores WHERE contrato_id = $1 AND ${V()} ORDER BY actual DESC, id`, [contratoId])).rows : (leer().supervisores ?? []).filter((s) => s.contrato_id === contratoId && vivo(s)).sort((a, b) => Number(b.actual) - Number(a.actual) || a.id - b.id)
  return rows.map(supervisorContrato)
}

/**
 * Guarda el acta de inicio de un contrato YA cargado, todo junto (queda todo o nada): el acta, las fechas del contrato (inicio, fin, suscripción y
 * anticipo), el cronograma de pagos (origen 'acta'), el supervisor (el primero queda como actual) y el estado de la cuenta, que pasa de 'pendiente'
 * a 'completa' (tiene contrato y acta: lista para activar; sigue inactiva y sin correo). Idempotente: la misma acta del mismo contrato devuelve
 * { estado: 'ya-existia' } sin tocar nada; otra acta para un contrato que ya tiene una (o la misma en otro contrato) devuelve { estado: 'conflicto', motivo }.
 * Los envíos a la vez del mismo contrato se serializan (FOR UPDATE en Postgres) y la restricción UNIQUE cubre cualquier carrera.
 */
export async function guardarActaDeContrato({ contratoId, acta: a, cargadoPor }) {
  const { impuestos, garantias, cronograma, supervisores, ...datos } = a
  const decidir = (ya) => (ya.numeroActa === a.numeroActa ? { estado: 'ya-existia', acta: ya } : { estado: 'conflicto', motivo: 'Ese contrato ya tiene su acta de inicio.' })
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT * FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato' }
      }
      const ya = (await cli.query(`SELECT * FROM app_contrato_actas WHERE contrato_id = $1 AND ${V()}`, [contratoId])).rows[0]
      if (ya) {
        await cli.query('ROLLBACK')
        return decidir(actaInicio(ya))
      }
      const otra = (await cli.query(`SELECT contrato_id FROM app_contrato_actas WHERE numero_acta = $1 AND ${V()}`, [a.numeroActa])).rows[0]
      if (otra) {
        await cli.query('ROLLBACK')
        return { estado: 'conflicto', motivo: 'Esa acta ya está cargada en otro contrato.' }
      }
      const ins = (await cli.query('INSERT INTO app_contrato_actas (contrato_id, numero_acta, datos, impuestos, garantias, cargado_por) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', [contratoId, a.numeroActa, JSON.stringify(datos), JSON.stringify(impuestos), JSON.stringify(garantias), cargadoPor])).rows[0]
      const con = (await cli.query('UPDATE app_contratos SET fecha_inicio = $2, fecha_fin = $3, fecha_suscripcion = $4, anticipo = $5, actualizado = now() WHERE id = $1 RETURNING *', [contratoId, a.fechaInicio, a.fechaFin, a.fechaSuscripcion || null, a.anticipo])).rows[0]
      for (const p of cronograma) await cli.query("INSERT INTO app_contrato_pagos (contrato_id, item, fecha, desde, hasta, valor, descripcion, origen, reparto) VALUES ($1, $2, $3, $4, $5, $6, $7, 'acta', '[]')", [contratoId, p.item, p.fecha, p.desde, p.hasta, p.valor, p.descripcion])
      for (const [i, s] of supervisores.entries()) await cli.query('INSERT INTO app_supervisores (contrato_id, nombre, identificacion, desde, hasta, actual) VALUES ($1, $2, $3, $4, NULL, $5)', [contratoId, s.nombre, s.identificacion, s.fechaDesignacion, i === 0])
      const u = (await cli.query("UPDATE app_users SET acceso = 'completa' WHERE id = $1 AND acceso = 'pendiente' RETURNING id", [c.user_id])).rows[0]
      await cli.query('COMMIT')
      return { estado: 'creado', acta: actaInicio(ins), contrato: contrato(con), cuentaCompleta: Boolean(u) }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      // dos envíos a la vez: gana uno; el otro encuentra el acta ya cargada
      if (err.code === '23505') {
        const ya = await actaDeContrato(contratoId)
        if (ya) return decidir(ya)
        return { estado: 'conflicto', motivo: 'Esa acta ya está cargada en otro contrato.' }
      }
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const c = (d.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato' }
  d.contrato_actas = d.contrato_actas ?? []
  const ya = d.contrato_actas.find((x) => x.contrato_id === contratoId && vivo(x))
  if (ya) return decidir(actaInicio(ya))
  if (d.contrato_actas.some((x) => x.numero_acta === a.numeroActa && vivo(x))) return { estado: 'conflicto', motivo: 'Esa acta ya está cargada en otro contrato.' }
  d.seq.actas = (d.seq.actas ?? 0) + 1
  const ahora = new Date().toISOString()
  const filaActa = { id: d.seq.actas, contrato_id: contratoId, numero_acta: a.numeroActa, datos, impuestos, garantias, cargado_por: cargadoPor, creado: ahora }
  d.contrato_actas.push(filaActa)
  Object.assign(c, { fecha_inicio: a.fechaInicio, fecha_fin: a.fechaFin, fecha_suscripcion: a.fechaSuscripcion || null, anticipo: a.anticipo, actualizado: ahora })
  d.contrato_pagos = d.contrato_pagos ?? []
  for (const p of cronograma) d.contrato_pagos.push({ id: (d.seq.pagos = (d.seq.pagos ?? 0) + 1), contrato_id: contratoId, item: p.item, fecha: p.fecha, desde: p.desde, hasta: p.hasta, valor: p.valor, descripcion: p.descripcion, origen: 'acta', reparto: [], creado: ahora })
  d.supervisores = d.supervisores ?? []
  for (const [i, s] of supervisores.entries()) d.supervisores.push({ id: (d.seq.supervisores = (d.seq.supervisores ?? 0) + 1), contrato_id: contratoId, nombre: s.nombre, identificacion: s.identificacion, desde: s.fechaDesignacion, hasta: null, actual: i === 0, creado: ahora })
  const u = d.users.find((x) => x.id === c.user_id)
  const cuentaCompleta = Boolean(u && u.acceso === 'pendiente')
  if (cuentaCompleta) u.acceso = 'completa'
  escribir(d)
  return { estado: 'creado', acta: actaInicio(filaActa), contrato: contrato(c), cuentaCompleta }
}

// ---------- adiciones (NOVEDAD:contratos-adiciones) ----------
// Una adición EXTIENDE un contrato ya cargado (con acta): registra la adición, mueve fecha_fin (conserva fecha_fin_original), suma el valor, agrega los pagos nuevos al cronograma
// (origen 'calculado', con su reparto por RP en la columna `reparto`) y decide qué pasa con la cuenta. Todo junto: o queda todo o nada.
// CUENTA (decisión del dueño): si el SISTEMA la desactivó por vencimiento (marca desactivada_por_vencimiento) y la nueva fecha de fin es futura, se REACTIVA sola.
// Si la desactivó una PERSONA a mano (o no se sabe), NO se toca: se devuelve `preguntarActivar` y la persona decide con activarCuentaDeContrato.
const adicionContrato = (r) =>
  r && {
    id: r.id,
    contratoId: r.contrato_id,
    numeroAdicion: r.numero_adicion,
    datos: r.datos && typeof r.datos === 'object' ? r.datos : {},
    plazoMeses: r.plazo_meses ?? 0,
    plazoDias: r.plazo_dias ?? 0,
    valor: Number(r.valor),
    finAnterior: r.fin_anterior,
    finNuevo: r.fin_nuevo,
    rp2: r.rp2 && typeof r.rp2 === 'object' ? r.rp2 : {},
    cdp: r.cdp && typeof r.cdp === 'object' ? r.cdp : {},
    cargadoPor: r.cargado_por,
    creado: new Date(r.creado).toISOString(),
  }

export async function adicionesDeContrato(contratoId) {
  const db = await pg()
  const rows = db ? (await db.query('SELECT * FROM app_contrato_adiciones WHERE contrato_id = $1 ORDER BY numero_adicion', [contratoId])).rows : (leer().contrato_adiciones ?? []).filter((a) => a.contrato_id === contratoId).sort((a, b) => a.numero_adicion - b.numero_adicion)
  return rows.map(adicionContrato)
}

const normNombre = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Lo que se decide con la cuenta al llegar una adición: 'reactivar' | 'preguntar' | null. */
function decidirCuenta(u, finCuenta, hoy, ronda = false) {
  if (ronda && u && borradaCruda(u)) return null // NOVEDAD:seguridad-ronda-1: a una cuenta con los datos borrados una adición nunca la reactiva
  if (!u || u.acceso !== 'activa' || u.activo !== false || !finCuenta || !hoy || finCuenta < hoy) return null
  return u.desactivada_por_vencimiento ? 'reactivar' : 'preguntar'
}

// el RP del tramo anterior y el día lógico del fin SIEMPRE se sacan de las adiciones previas leídas DENTRO de la transacción (con el contrato bloqueado): determinista aunque lleguen dos a la vez
function planAdicion({ finActual, finOriginal, previas, rpActa, a, mensualidad, reglas = null, pagos = [] }) {
  const numeros = previas.map((x) => x.numero_adicion)
  const ultima = [...previas].sort((x, y) => x.numero_adicion - y.numero_adicion).at(-1)
  const rp1 = String(ultima ? (ultima.rp2?.numero ?? '') : (rpActa ?? ''))
  const diaFin = finLogico360(finActual, finOriginal || finActual, previas.reduce((s, x) => s + Number(x.plazo_meses) * 30 + Number(x.plazo_dias), 0)) ?? undefined
  if (!finActual) return { estado: 'sin-acta', motivo: 'Este contrato todavía no tiene su acta de inicio: carga primero el acta.' }
  const n = Number(a.numeroAdicion)
  const max = numeros.length ? Math.max(...numeros) : 0
  if (n < max) return { estado: 'conflicto', motivo: `El contrato ya tiene cargada la adición ${max}: carga las adiciones en orden.` }
  const calc = calcularAdicion({ finOriginal: finActual, meses: a.plazoMeses, dias: a.plazoDias, valorAdicion: a.valorAdicion, mensualidad, rp1, rp2: a.rp2?.numero ?? '', numeroAdicion: n, diaFin })
  if (!calc.ok || calc.suma !== a.valorAdicion) return { estado: 'conflicto', motivo: 'Los pagos nuevos no suman el valor de la adición: corrige el plazo o el valor.' }
  // NOVEDAD:contratos-cronograma-saldos — reglas que se revisan AQUÍ, con el contrato bloqueado: la adición exige su RP 2 con número y valor, y un pago no puede tener dos adiciones
  if (reglas?.rp2Exigido && ((!a.rp2?.numero && !reglas.rp2NumeroDespues) || !(Number(a.rp2?.valor) > 0))) // NOVEDAD:adiciones-rp2-numero-despues: sin número se guarda si la novedad está aprobada; el valor sigue siendo obligatorio
    return { estado: 'conflicto', motivo: 'Escribe el número y el valor del RP 2: cada adición lleva su RP 2 con número y valor.' }
  // NOVEDAD:adiciones-rp2-numero-despues: con ella, el número del RP 2 no puede ser el del RP del acta ni el de otra adición del contrato (la carga normal también lo revisa, con el contrato bloqueado)
  if (reglas?.rp2NumeroDespues && a.rp2?.numero && (String(rpActa ?? '') === a.rp2.numero || previas.some((x) => String(x.rp2?.numero ?? '') === a.rp2.numero)))
    return { estado: 'conflicto', motivo: 'Ese número de RP 2 ya es el de otro RP de este contrato (el del acta o el de otra adición). Revísalo.' }
  if (reglas?.unaPorPago) {
    const ultimo = unirPagosAdiciones(pagos, { rpActa, saldos: true, ...(reglas.rp2NumeroDespues ? { adiciones: previas.map(adicionContrato) } : {}) }).at(-1) ?? null
    const unido = calcularAdicionUnida({ finOriginal: finActual, meses: a.plazoMeses, dias: a.plazoDias, valorAdicion: a.valorAdicion, mensualidad, rp1, rp2: a.rp2?.numero ?? '', numeroAdicion: n, diaFin }, ultimo)
    const mezcla = pagoMezclaDosAdiciones(ultimo, unido.filas)
    if (mezcla) return { estado: 'conflicto', motivo: MENSAJE_DOS_ADICIONES(mezcla.item) }
  }
  return { calc }
}

/**
 * Guarda una adición ya validada. a = datos limpios (validarAdicion); mensualidad y rpActa (el RP del acta) salen del contrato y su acta; el RP 1 del reparto se decide dentro, con el contrato bloqueado; hoy = AAAA-MM-DD de Colombia.
 * Idempotente: la misma adición (mismo número) del mismo contrato devuelve { estado: 'ya-existia' } sin tocar nada. Los envíos a la vez del mismo contrato se serializan
 * (FOR UPDATE en Postgres) y UNIQUE (contrato_id, numero_adicion) cubre cualquier carrera. → { estado: 'creado' | 'ya-existia' | 'sin-contrato' | 'sin-acta' | 'conflicto', ... }
 */
export async function guardarAdicionDeContrato({ contratoId, adicion: a, mensualidad = null, rpActa = '', cargadoPor, hoy = '', ronda = false, reglas = null }) {
  // reglas (NOVEDAD:contratos-cronograma-saldos, solo con ella): { rp2Exigido, unaPorPago, revisar({ contrato, pagos, adiciones, calc }) → { error } | { datos } } — todo se revisa con el contrato bloqueado
  const datos = { ...a }
  const filaAdicion = (calc, finAnterior) => ({ numero_adicion: Number(a.numeroAdicion), datos, plazo_meses: a.plazoMeses, plazo_dias: a.plazoDias, valor: a.valorAdicion, fin_anterior: finAnterior, fin_nuevo: calc.finNuevo, rp2: { numero: a.rp2?.numero ?? '', valor: a.rp2?.valor ?? a.valorAdicion }, cdp: a.cdp ?? {} })
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT * FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato' }
      }
      const previas = (await cli.query('SELECT * FROM app_contrato_adiciones WHERE contrato_id = $1', [contratoId])).rows
      const ya = previas.find((x) => x.numero_adicion === Number(a.numeroAdicion))
      if (ya) {
        await cli.query('ROLLBACK')
        return { estado: 'ya-existia', adicion: adicionContrato(ya) }
      }
      const pagosRows = reglas ? (await cli.query(`SELECT * FROM app_contrato_pagos WHERE contrato_id = $1 AND ${V()} ORDER BY item, id`, [contratoId])).rows : []
      const plan = planAdicion({ finActual: c.fecha_fin, finOriginal: c.fecha_fin_original, previas, rpActa, a, mensualidad, reglas, pagos: pagosRows.map(pagoContrato) })
      if (!plan.calc) {
        await cli.query('ROLLBACK')
        return plan
      }
      const rev = reglas?.revisar?.({ contrato: contrato(c), pagos: pagosRows.map(pagoContrato), adiciones: previas.map(adicionContrato), calc: plan.calc })
      if (rev?.error) {
        await cli.query('ROLLBACK')
        return { estado: 'conflicto', motivo: rev.error }
      }
      if (rev?.datos) Object.assign(datos, rev.datos)
      const f = filaAdicion(plan.calc, c.fecha_fin)
      const ins = (await cli.query('INSERT INTO app_contrato_adiciones (contrato_id, numero_adicion, datos, plazo_meses, plazo_dias, valor, fin_anterior, fin_nuevo, rp2, cdp, cargado_por) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *', [contratoId, f.numero_adicion, JSON.stringify(f.datos), f.plazo_meses, f.plazo_dias, f.valor, f.fin_anterior, f.fin_nuevo, JSON.stringify(f.rp2), JSON.stringify(f.cdp), cargadoPor])).rows[0]
      const con = (await cli.query('UPDATE app_contratos SET fecha_fin = $2, fecha_fin_original = COALESCE(fecha_fin_original, $3), valor_adiciones = valor_adiciones + $4, actualizado = now() WHERE id = $1 RETURNING *', [contratoId, plan.calc.finNuevo, c.fecha_fin, a.valorAdicion])).rows[0]
      let item = Number((await cli.query('SELECT COALESCE(max(item), 0) AS m FROM app_contrato_pagos WHERE contrato_id = $1', [contratoId])).rows[0].m)
      for (const p of plan.calc.filas) await cli.query("INSERT INTO app_contrato_pagos (contrato_id, item, fecha, desde, hasta, valor, descripcion, origen, reparto) VALUES ($1, $2, '', $3, $4, $5, $6, 'calculado', $7)", [contratoId, ++item, p.desde, p.hasta, p.valor, p.descripcion, JSON.stringify(p.reparto)])
      if (a.supervisor) {
        const act = (await cli.query(`SELECT * FROM app_supervisores WHERE contrato_id = $1 AND actual AND ${V()}`, [contratoId])).rows[0]
        if (!act || normNombre(act.nombre) !== normNombre(a.supervisor)) {
          if (act) await cli.query('UPDATE app_supervisores SET actual = false, hasta = $2 WHERE id = $1', [act.id, a.fechaSuscripcion || c.fecha_fin])
          await cli.query("INSERT INTO app_supervisores (contrato_id, nombre, identificacion, desde, hasta, actual) VALUES ($1, $2, '', $3, NULL, true)", [contratoId, a.supervisor, a.fechaSuscripcion || plan.calc.filas[0]?.desde || ''])
        }
      }
      const u = (await cli.query('SELECT * FROM app_users WHERE id = $1', [c.user_id])).rows[0]
      const finCuenta = (await cli.query(`SELECT max(fecha_fin) AS f FROM app_contratos WHERE user_id = $1 AND ${V()}`, [c.user_id])).rows[0]?.f
      const que = decidirCuenta(u, finCuenta, hoy, ronda)
      if (que === 'reactivar') await cli.query(`UPDATE app_users SET activo = true, desactivada_por_vencimiento = NULL, actualizado = now() WHERE id = $1${ronda ? " AND COALESCE(borrado->>'hecho', '') = '' AND COALESCE(acceso, '') <> 'borrada'" : ''}`, [u.id])
      await cli.query('COMMIT')
      return { estado: 'creado', adicion: adicionContrato(ins), contrato: contrato(con), calculo: plan.calc, reactivada: que === 'reactivar', preguntarActivar: que === 'preguntar' }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      if (err.code === '23505') {
        const ya = (await adicionesDeContrato(contratoId)).find((x) => x.numeroAdicion === Number(a.numeroAdicion))
        if (ya) return { estado: 'ya-existia', adicion: ya }
        return { estado: 'conflicto', motivo: 'Otra carga a la vez tocó este contrato: inténtalo de nuevo.' }
      }
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const c = (d.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato' }
  d.contrato_adiciones = d.contrato_adiciones ?? []
  const previas = d.contrato_adiciones.filter((x) => x.contrato_id === contratoId)
  const ya = previas.find((x) => x.numero_adicion === Number(a.numeroAdicion))
  if (ya) return { estado: 'ya-existia', adicion: adicionContrato(ya) }
  const pagosRows = reglas ? (d.contrato_pagos ?? []).filter((p) => p.contrato_id === contratoId && vivo(p)).sort((x, y) => x.item - y.item || x.id - y.id) : []
  const plan = planAdicion({ finActual: c.fecha_fin, finOriginal: c.fecha_fin_original, previas, rpActa, a, mensualidad, reglas, pagos: pagosRows.map(pagoContrato) })
  if (!plan.calc) return plan
  const rev = reglas?.revisar?.({ contrato: contrato(c), pagos: pagosRows.map(pagoContrato), adiciones: previas.map(adicionContrato), calc: plan.calc })
  if (rev?.error) return { estado: 'conflicto', motivo: rev.error }
  if (rev?.datos) Object.assign(datos, rev.datos)
  const f = filaAdicion(plan.calc, c.fecha_fin)
  const ahora = new Date().toISOString()
  d.seq.adiciones = (d.seq.adiciones ?? 0) + 1
  const fila = { id: d.seq.adiciones, contrato_id: contratoId, ...f, cargado_por: cargadoPor, creado: ahora }
  d.contrato_adiciones.push(fila)
  c.fecha_fin_original = c.fecha_fin_original || c.fecha_fin
  c.valor_adiciones = Number(c.valor_adiciones ?? 0) + a.valorAdicion
  c.fecha_fin = plan.calc.finNuevo
  c.actualizado = ahora
  d.contrato_pagos = d.contrato_pagos ?? []
  let item = Math.max(0, ...d.contrato_pagos.filter((p) => p.contrato_id === contratoId).map((p) => p.item))
  for (const p of plan.calc.filas) d.contrato_pagos.push({ id: (d.seq.pagos = (d.seq.pagos ?? 0) + 1), contrato_id: contratoId, item: ++item, fecha: '', desde: p.desde, hasta: p.hasta, valor: p.valor, descripcion: p.descripcion, origen: 'calculado', reparto: p.reparto, creado: ahora })
  if (a.supervisor) {
    d.supervisores = d.supervisores ?? []
    const act = d.supervisores.find((s) => s.contrato_id === contratoId && s.actual && vivo(s))
    if (!act || normNombre(act.nombre) !== normNombre(a.supervisor)) {
      if (act) Object.assign(act, { actual: false, hasta: a.fechaSuscripcion || f.fin_anterior })
      d.supervisores.push({ id: (d.seq.supervisores = (d.seq.supervisores ?? 0) + 1), contrato_id: contratoId, nombre: a.supervisor, identificacion: '', desde: a.fechaSuscripcion || plan.calc.filas[0]?.desde || '', hasta: null, actual: true, creado: ahora })
    }
  }
  const u = d.users.find((x) => x.id === c.user_id)
  const finCuenta = (d.contratos ?? []).filter((x) => x.user_id === c.user_id && vivo(x)).map((x) => x.fecha_fin).filter(Boolean).sort().at(-1)
  const que = decidirCuenta(u ? { ...u, activo: u.activo !== false } : null, finCuenta, hoy, ronda)
  if (que === 'reactivar') Object.assign(u, { activo: true, desactivada_por_vencimiento: null })
  escribir(d)
  return { estado: 'creado', adicion: adicionContrato(fila), contrato: contrato(c), calculo: plan.calc, reactivada: que === 'reactivar', preguntarActivar: que === 'preguntar' }
}

/**
 * NOVEDAD:adiciones-rp2-numero-despues — escribe el número del RP 2 de una adición que se guardó sin él. SOLO se escribe una vez (si ya tiene, no se cambia nada) y no puede repetir el RP del acta ni el de otra
 * adición del mismo contrato. Todo se revisa con el contrato bloqueado (FOR UPDATE en Postgres). Escribe únicamente el número (en la columna y en la copia de los datos de la adición): los pagos NO se tocan, porque
 * se leen con el número ya puesto (unirPagosAdiciones con `adiciones`), así lo ya pagado queda intacto.
 * → { estado: 'escrito' | 'sin-contrato' | 'sin-adicion' | 'ya-tiene' | 'repetido' }
 */
export async function escribirRp2DeAdicion({ contratoId, numeroAdicion, numero, rpActa = '' }) {
  const decidir = (filas) => {
    const fila = filas.find((x) => Number(x.numero_adicion) === numeroAdicion)
    if (!fila) return { estado: 'sin-adicion' }
    if (String(fila.rp2?.numero ?? '') !== '') return { estado: 'ya-tiene' }
    if (numero === String(rpActa ?? '') || filas.some((x) => x !== fila && String(x.rp2?.numero ?? '') === numero)) return { estado: 'repetido' }
    return { estado: 'escrito', fila }
  }
  const nuevos = (fila) => ({ rp2: { ...(fila.rp2 && typeof fila.rp2 === 'object' ? fila.rp2 : {}), numero }, datos: { ...(fila.datos && typeof fila.datos === 'object' ? fila.datos : {}), rp2: { ...(fila.datos?.rp2 && typeof fila.datos.rp2 === 'object' ? fila.datos.rp2 : {}), numero } } })
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT id FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato' }
      }
      const filas = (await cli.query('SELECT * FROM app_contrato_adiciones WHERE contrato_id = $1 ORDER BY numero_adicion', [contratoId])).rows
      const d = decidir(filas)
      if (d.estado !== 'escrito') {
        await cli.query('ROLLBACK')
        return { estado: d.estado }
      }
      const n = nuevos(d.fila)
      await cli.query('UPDATE app_contrato_adiciones SET rp2 = $2, datos = $3 WHERE id = $1', [d.fila.id, JSON.stringify(n.rp2), JSON.stringify(n.datos)])
      await cli.query('COMMIT')
      return { estado: 'escrito' }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const dd = leer()
  const c = (dd.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato' }
  const d = decidir((dd.contrato_adiciones ?? []).filter((x) => x.contrato_id === contratoId))
  if (d.estado !== 'escrito') return { estado: d.estado }
  Object.assign(d.fila, nuevos(d.fila))
  escribir(dd)
  return { estado: 'escrito' }
}

/**
 * Activa A PETICIÓN la cuenta de la persona de un contrato (la que alguien inactivó a mano y que ahora tiene contrato vigente por una adición). Revalida: la cuenta debe estar
 * inactiva y activada alguna vez ('activa') y la fecha de fin de su contrato debe ser de hoy en adelante. Idempotente: si ya está activa devuelve 'ya-activa'.
 * → { estado: 'activada' | 'ya-activa' | 'sin-contrato' | 'no-aplica' | 'fin-pasado', fin }
 */
export async function activarCuentaDeContrato({ contratoId, hoy, ronda = false }) {
  const c = await contratoPorId(contratoId)
  if (!c) return { estado: 'sin-contrato' }
  const u = await usuarioPorId(c.userId)
  if (!u || u.acceso !== 'activa' || (ronda && borradaCruda(u))) return { estado: 'no-aplica' } // NOVEDAD:seguridad-ronda-1: una cuenta con los datos borrados no se activa desde aquí
  const { fin } = await vigenciaDeCuenta(u.id)
  if (u.activo) return { estado: 'ya-activa', fin }
  if (!fin || !hoy || fin < hoy) return { estado: 'fin-pasado', fin }
  if (ronda) {
    if (!(await actualizarUsuario(u.id, { activo: true, desactivada_por_vencimiento: null }, { sinBorradas: true }))) return { estado: 'no-aplica' }
    return { estado: 'activada', fin }
  }
  await actualizarUsuario(u.id, { activo: true, desactivada_por_vencimiento: null })
  return { estado: 'activada', fin }
}

// ---------- NOVEDAD:primer-ingreso-cedula: enlaces de primer ingreso de un solo uso ----------
// Solo se guarda el HASH del enlace. Estados: 'vigente' (se puede usar hasta que venza), 'usado' (ya se usó: nunca más) y 'reemplazado' (se mandó uno nuevo).
const activacion = (r) =>
  r && {
    id: r.id,
    userId: r.user_id,
    contratoId: r.contrato_id,
    correo: r.correo,
    estado: r.estado,
    vence: new Date(r.vence).toISOString(),
    creadoPor: r.creado_por ?? null,
    creado: new Date(r.creado).toISOString(),
    usado: r.usado ? new Date(r.usado).toISOString() : null,
  }

/** Las fechas de la cuenta: el inicio más temprano y el fin más tardío de todos sus contratos con acta (null = sin esa fecha). Fechas AAAA-MM-DD. */
export async function vigenciaDeCuenta(userId) {
  const db = await pg()
  if (db) {
    const r = (await db.query(`SELECT min(fecha_inicio) AS i, max(fecha_fin) AS f FROM app_contratos WHERE user_id = $1 AND ${V()}`, [userId])).rows[0]
    return { inicio: r?.i || null, fin: r?.f || null }
  }
  const cs = (leer().contratos ?? []).filter((c) => c.user_id === userId && vivo(c))
  return { inicio: cs.map((c) => c.fecha_inicio).filter(Boolean).sort()[0] ?? null, fin: cs.map((c) => c.fecha_fin).filter(Boolean).sort().at(-1) ?? null }
}

/** NOVEDAD:seguridad-ronda-1 — al borrar los datos de una persona, sus enlaces de primer ingreso todavía vigentes dejan de servir (pasan a «reemplazado»). Devuelve cuántos. */
export async function revocarActivacionesDeUsuario(userId) {
  const db = await pg()
  if (db) {
    await db.query('UPDATE app_users SET activacion_rev = activacion_rev + 1 WHERE id = $1', [userId])
    return (await db.query("UPDATE app_activaciones SET estado = 'reemplazado' WHERE user_id = $1 AND estado = 'vigente'", [userId])).rowCount
  }
  const d = leer()
  const vigentes = (d.activaciones ?? []).filter((a) => a.user_id === userId && a.estado === 'vigente')
  for (const a of vigentes) a.estado = 'reemplazado'
  const dueno = d.users.find((x) => x.id === userId)
  if (dueno) dueno.activacion_rev = (dueno.activacion_rev ?? 0) + 1
  if (vigentes.length || dueno) escribir(d)
  return vigentes.length
}

/** El último enlace mandado a esa persona (el más reciente), sea cual sea su estado. */
export async function ultimaActivacionDeUsuario(userId) {
  const db = await pg()
  if (db) return activacion((await db.query(`SELECT * FROM app_activaciones WHERE user_id = $1 AND ${V()} ORDER BY id DESC LIMIT 1`, [userId])).rows[0])
  return activacion((leer().activaciones ?? []).filter((a) => a.user_id === userId && vivo(a)).sort((a, b) => b.id - a.id)[0])
}

/** Solo mira (no cambia nada): el enlace con ese hash y la persona a la que es. null si no existe. */
export async function consultarActivacion(tokenHash) {
  const db = await pg()
  const a = activacion(db ? (await db.query(`SELECT * FROM app_activaciones WHERE token_hash = $1 AND ${V()}`, [tokenHash])).rows[0] : (leer().activaciones ?? []).find((x) => x.token_hash === tokenHash && vivo(x)))
  if (!a) return null
  return { activacion: a, usuario: await usuarioPorId(a.userId) }
}

const cambioObservado = (o, c, u) =>
  Boolean(o) &&
  // el correo de la ficha se compara SIEMPRE (con o sin soloFicha); soloFicha solo decide si luego se escribe; y la revisión de enlaces dice si hubo una revocación desde que se empezó
  ((o.correo !== undefined && String(c.ficha?.correo ?? '').trim().toLowerCase() !== String(o.correo ?? '').trim().toLowerCase()) || (o.hash !== undefined && (u.hash !== o.hash || (u.activo !== false) !== (o.activo !== false))) || (o.rev !== undefined && (u.activacion_rev ?? 0) !== o.rev))

/**
 * Guarda un enlace nuevo para el contrato (todo junto: o queda todo o nada): los enlaces vigentes de esa persona pasan a «reemplazado», la cuenta pasa a
 * 'invitada' y el correo queda en la ficha del contrato. Solo si la cuenta está 'completa' (tiene contrato y acta) o 'invitada' (reenvío).
 * NOVEDAD:seguridad-ronda-1 — `observado` ({ soloFicha, correo, hash, activo }, opcional) es lo que el envío VIO al empezar: bajo el bloqueo del contrato y de la persona se compara con lo vigente; si el correo de la
 * ficha, la clave o el «activo» de la cuenta cambiaron mientras tanto → { estado: 'cambio' } y no se escribe nada (con soloFicha, además, nunca se reescribe el correo de la ficha).
 * Queda sin cubrir (documentado): un cambio que vuelve al valor anterior entre lectura y escritura (A→B→A) no se distingue.
 * → { estado: 'creado', activacion, usuario } | { estado: 'sin-contrato' } | { estado: 'no-aplica', acceso } | { estado: 'cambio' }
 */
export async function crearActivacion({ contratoId, tokenHash, correo, vence, creadoPor, observado = null }) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const c = (await cli.query(`SELECT * FROM app_contratos WHERE id = $1 AND ${V()} FOR UPDATE`, [contratoId])).rows[0]
      if (!c) {
        await cli.query('ROLLBACK')
        return { estado: 'sin-contrato' }
      }
      const u = (await cli.query(`SELECT * FROM app_users WHERE id = $1 AND ${V()} FOR UPDATE`, [c.user_id])).rows[0]
      if (!u || !['completa', 'invitada'].includes(u.acceso)) {
        await cli.query('ROLLBACK')
        return { estado: 'no-aplica', acceso: u?.acceso ?? null }
      }
      if (cambioObservado(observado, c, u)) {
        await cli.query('ROLLBACK')
        return { estado: 'cambio' }
      }
      await cli.query("UPDATE app_activaciones SET estado = 'reemplazado' WHERE user_id = $1 AND estado = 'vigente'", [u.id])
      const ins = (await cli.query('INSERT INTO app_activaciones (user_id, contrato_id, token_hash, correo, vence, creado_por) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *', [u.id, contratoId, tokenHash, correo, new Date(vence).toISOString(), creadoPor])).rows[0]
      const nuevo = (await cli.query("UPDATE app_users SET acceso = 'invitada', actualizado = now() WHERE id = $1 RETURNING *", [u.id])).rows[0]
      if (!observado?.soloFicha) await cli.query('UPDATE app_contratos SET ficha = $2, actualizado = now() WHERE id = $1', [contratoId, JSON.stringify({ ...(c.ficha && typeof c.ficha === 'object' ? c.ficha : {}), correo })])
      await cli.query('COMMIT')
      return { estado: 'creado', activacion: activacion(ins), usuario: fila(nuevo) }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const c = (d.contratos ?? []).find((x) => x.id === contratoId && vivo(x))
  if (!c) return { estado: 'sin-contrato' }
  const u = d.users.find((x) => x.id === c.user_id && vivo(x))
  if (!u || !['completa', 'invitada'].includes(u.acceso)) return { estado: 'no-aplica', acceso: u?.acceso ?? null }
  if (cambioObservado(observado, c, u)) return { estado: 'cambio' }
  d.activaciones = d.activaciones ?? []
  for (const a of d.activaciones) if (a.user_id === u.id && a.estado === 'vigente') a.estado = 'reemplazado'
  d.seq.activaciones = (d.seq.activaciones ?? 0) + 1
  const ahora = new Date().toISOString()
  const a = { id: d.seq.activaciones, user_id: u.id, contrato_id: contratoId, token_hash: tokenHash, correo, estado: 'vigente', vence: new Date(vence).toISOString(), creado_por: creadoPor ?? null, creado: ahora, usado: null }
  d.activaciones.push(a)
  u.acceso = 'invitada'
  if (!observado?.soloFicha) {
    c.ficha = { ...(c.ficha ?? {}), correo }
    c.actualizado = ahora
  }
  escribir(d)
  return { estado: 'creado', activacion: activacion(a), usuario: fila(u) }
}

/**
 * Gasta el enlace y activa la cuenta, todo junto y UNA sola vez (a prueba de doble envío y de carreras: en Postgres la persona y el enlace se bloquean
 * en un orden fijo; con archivo, todo el cambio ocurre sin esperas). Respeta las fechas del acta (hoy = AAAA-MM-DD de Colombia): antes del inicio o
 * después del fin NO se gasta el enlace y no se cambia nada. `identidad`/`identidadInfo` (opcionales) se aplican a la persona en el mismo paso.
 * → { estado: 'ok', usuario } | { estado: 'invalido' } | { estado: 'antes', inicio } | { estado: 'despues', fin }
 */
export async function activarCuenta({ tokenHash, hash, correo, hoy, identidad, identidadInfo, rechazarBorrados = false }) {
  // NOVEDAD:seguridad-ronda-1 — con `rechazarBorrados`, una persona a la que ya se le borraron los datos personales nunca se activa (ni por la rama de Postgres ni por la del archivo)
  const borrada = (u) => rechazarBorrados && Boolean(u?.borrado && typeof u.borrado === 'object' && u.borrado.hecho)
  const fuera = (v) => (v.inicio && hoy < v.inicio ? { estado: 'antes', inicio: v.inicio } : v.fin && hoy > v.fin ? { estado: 'despues', fin: v.fin } : null)
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const previa = (await cli.query(`SELECT user_id FROM app_activaciones WHERE token_hash = $1 AND ${V()}`, [tokenHash])).rows[0]
      if (!previa) {
        await cli.query('ROLLBACK')
        return { estado: 'invalido' }
      }
      const u = (await cli.query(`SELECT * FROM app_users WHERE id = $1 AND ${V()} FOR UPDATE`, [previa.user_id])).rows[0]
      const a = (await cli.query('SELECT * FROM app_activaciones WHERE token_hash = $1 FOR UPDATE', [tokenHash])).rows[0]
      if (!u || !a || a.estado !== 'vigente' || new Date(a.vence).getTime() <= Date.now() || u.acceso !== 'invitada' || borrada(u)) {
        await cli.query('ROLLBACK')
        return { estado: 'invalido' }
      }
      const v = (await cli.query(`SELECT min(fecha_inicio) AS i, max(fecha_fin) AS f FROM app_contratos WHERE user_id = $1 AND ${V()}`, [u.id])).rows[0]
      const no = fuera({ inicio: v?.i || null, fin: v?.f || null })
      if (no) {
        await cli.query('ROLLBACK')
        return no
      }
      await cli.query("UPDATE app_activaciones SET estado = 'usado', usado = now() WHERE id = $1", [a.id])
      const sets = ['hash = $2', 'email = $3', 'activo = true', "acceso = 'activa'", 'desactivada_por_vencimiento = NULL', 'actualizado = now()'] // NOVEDAD:contratos-adiciones: la marca solo existe con la novedad aprobada; sin ella ya es NULL (no cambia nada)
      const vals = [u.id, hash, correo]
      if (identidad !== undefined) {
        vals.push(identidad)
        sets.push(`identidad = $${vals.length}`)
      }
      if (identidadInfo) {
        vals.push(JSON.stringify(identidadInfo))
        sets.push(`identidad_info = COALESCE(identidad_info, '{}'::jsonb) || $${vals.length}::jsonb`)
      }
      const nuevo = (await cli.query(`UPDATE app_users SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, vals)).rows[0]
      await cli.query('COMMIT')
      return { estado: 'ok', usuario: fila(nuevo) }
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  const d = leer()
  const a = (d.activaciones ?? []).find((x) => x.token_hash === tokenHash && vivo(x))
  const u = a && d.users.find((x) => x.id === a.user_id && vivo(x))
  if (!a || !u || a.estado !== 'vigente' || new Date(a.vence).getTime() <= Date.now() || u.acceso !== 'invitada' || borrada(u)) return { estado: 'invalido' }
  const cs = (d.contratos ?? []).filter((c) => c.user_id === u.id && vivo(c))
  const no = fuera({ inicio: cs.map((c) => c.fecha_inicio).filter(Boolean).sort()[0] ?? null, fin: cs.map((c) => c.fecha_fin).filter(Boolean).sort().at(-1) ?? null })
  if (no) return no
  Object.assign(a, { estado: 'usado', usado: new Date().toISOString() })
  Object.assign(u, { hash, email: correo, activo: true, acceso: 'activa' })
  if ('desactivada_por_vencimiento' in u) delete u.desactivada_por_vencimiento // NOVEDAD:contratos-adiciones: activarse por enlace borra la marca (solo si la había)
  if (identidad !== undefined) u.identidad = identidad
  if (identidadInfo) u.identidad_info = { ...(u.identidad_info ?? {}), ...identidadInfo }
  escribir(d)
  return { estado: 'ok', usuario: fila(u) }
}
