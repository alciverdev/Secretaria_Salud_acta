import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError } from './security.js'
import { pg } from './store.js'

// Usuarios y visitas. Con DATABASE_URL viven en Postgres (tablas app_users y app_visits, solo se agregan); sin ella, en un archivo local
// (server/data/datos.json o DATOS_FILE) para desarrollar y probar sin base.

const FILE = () => process.env.DATOS_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'datos.json')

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
  })()
  return ready
}

// ---------- archivo local ----------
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
    perfil: r.perfil && typeof r.perfil === 'object' ? r.perfil : {},
  }
const visita = (r) => r && { id: r.id, userId: r.user_id, nombre: r.nombre, tipo: r.tipo, establecimiento: r.establecimiento || null, nota: r.nota || '', lat: Number(r.lat), lng: Number(r.lng), precision: r.precision == null ? null : Number(r.precision), at: new Date(r.at).toISOString() }

// ---------- usuarios ----------
export async function listarUsuarios() {
  const db = await pg()
  const rows = db ? (await db.query('SELECT * FROM app_users ORDER BY rol, nombre')).rows : leer().users
  return rows.map(fila)
}

export async function usuarioPorId(id) {
  const db = await pg()
  return fila(db ? (await db.query('SELECT * FROM app_users WHERE id = $1', [id])).rows[0] : leer().users.find((u) => u.id === id))
}

export async function usuarioPorNombre(usuario) {
  const db = await pg()
  return fila(db ? (await db.query('SELECT * FROM app_users WHERE usuario = $1', [usuario])).rows[0] : leer().users.find((u) => u.usuario === usuario))
}

export async function crearUsuario({ usuario, nombre, rol = 'usuario', permisos = [], hash }) {
  const db = await pg()
  if (db) {
    try {
      const { rows } = await db.query('INSERT INTO app_users (usuario, nombre, rol, permisos, hash) VALUES ($1, $2, $3, $4, $5) RETURNING *', [usuario, nombre, rol, JSON.stringify(permisos), hash])
      return fila(rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe. Elige otro.')
      throw err
    }
  }
  const d = leer()
  if (d.users.some((u) => u.usuario === usuario)) throw new HttpError(409, 'Ese usuario ya existe. Elige otro.')
  const u = { id: ++d.seq.users, usuario, nombre, rol, permisos, activo: true, hash, creado: new Date().toISOString() }
  d.users.push(u)
  escribir(d)
  return fila(u)
}

/** patch: { nombre?, permisos?, activo?, hash?, usuario? } (usuario: solo para el administrador que sale de las variables) */
export async function actualizarUsuario(id, patch) {
  const db = await pg()
  // identidadInfo se guarda en la columna identidad_info
  const campos = Object.entries(patch)
    .map(([k, v]) => [k === 'identidadInfo' ? 'identidad_info' : k === 'componenteId' ? 'componente_id' : k, v])
    .filter(([k, v]) => ['nombre', 'permisos', 'activo', 'hash', 'usuario', 'email', 'identidad', 'identidad_info', 'componente_id', 'perfil'].includes(k) && v !== undefined)
  if (!campos.length) return usuarioPorId(id)
  if (db) {
    const sets = campos.map(([k], i) => `${k} = $${i + 2}`)
    const vals = campos.map(([k, v]) => (k === 'permisos' || k === 'identidad_info' || k === 'perfil' ? JSON.stringify(v) : v))
    try {
      const { rows } = await db.query(`UPDATE app_users SET ${sets.join(', ')}, actualizado = now() WHERE id = $1 RETURNING *`, [id, ...vals])
      return fila(rows[0])
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'Ese usuario ya existe.')
      throw err
    }
  }
  const d = leer()
  const u = d.users.find((x) => x.id === id)
  if (!u) return null
  const nuevo = Object.fromEntries(campos)
  if (nuevo.usuario && d.users.some((x) => x.id !== id && x.usuario === nuevo.usuario)) throw new HttpError(409, 'Ese usuario ya existe.')
  Object.assign(u, nuevo)
  escribir(d)
  return fila(u)
}

export async function contarUsuariosActivos() {
  const db = await pg()
  return db ? (await db.query('SELECT COUNT(*)::int AS n FROM app_users WHERE activo')).rows[0].n : leer().users.filter((u) => u.activo !== false).length
}

// ---------- visitas ----------
/** La fecha y hora la pone el servidor (no el celular), así no se puede falsear. */
export async function crearVisita(v) {
  const db = await pg()
  if (db) {
    const { rows } = await db.query('INSERT INTO app_visits (user_id, nombre, tipo, establecimiento, nota, lat, lng, precision) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *', [v.userId, v.nombre, v.tipo, v.establecimiento, v.nota, v.lat, v.lng, v.precision])
    return visita(rows[0])
  }
  const d = leer()
  const r = { id: ++d.seq.visits, user_id: v.userId, nombre: v.nombre, tipo: v.tipo, establecimiento: v.establecimiento, nota: v.nota, lat: v.lat, lng: v.lng, precision: v.precision, at: new Date().toISOString() }
  d.visits.push(r)
  escribir(d)
  return visita(r)
}

/** Más recientes primero. filtros: { userId?, tipo?, desde?, limite } */
export async function listarVisitas({ userId, tipo, desde, limite = 500 } = {}) {
  const db = await pg()
  if (db) {
    const cond = []
    const vals = []
    if (userId) cond.push(`user_id = $${vals.push(userId)}`)
    if (tipo) cond.push(`tipo = $${vals.push(tipo)}`)
    if (desde) cond.push(`at >= $${vals.push(desde)}`)
    const { rows } = await db.query(`SELECT * FROM app_visits ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''} ORDER BY at DESC, id DESC LIMIT ${Number(limite) || 500}`, vals)
    return rows.map(visita)
  }
  return leer()
    .visits.filter((r) => (!userId || r.user_id === userId) && (!tipo || r.tipo === tipo) && (!desde || r.at >= desde))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id))
    .slice(0, limite)
    .map(visita)
}

// ---------- archivos (cédula en PDF, foto, cara de la cédula): llegan ya cifrados (ver archivos.js) ----------
export async function guardarArchivo(userId, tipo, mime, datos) {
  const db = await pg()
  if (db) {
    await db.query('INSERT INTO app_archivos (user_id, tipo, mime, datos) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, tipo) DO UPDATE SET mime = $3, datos = $4, creado = now()', [userId, tipo, mime, datos])
    return
  }
  const d = leer()
  d.archivos = { ...(d.archivos ?? {}), [`${userId}:${tipo}`]: { mime, datos: datos.toString('base64') } }
  escribir(d)
}

export async function leerArchivo(userId, tipo) {
  const db = await pg()
  if (db) {
    const r = (await db.query('SELECT mime, datos FROM app_archivos WHERE user_id = $1 AND tipo = $2', [userId, tipo])).rows[0]
    return r ? { mime: r.mime, datos: r.datos } : null
  }
  const a = leer().archivos?.[`${userId}:${tipo}`]
  return a ? { mime: a.mime, datos: Buffer.from(a.datos, 'base64') } : null
}

export async function borrarArchivo(userId, tipo) {
  const db = await pg()
  if (db) {
    await db.query('DELETE FROM app_archivos WHERE user_id = $1 AND tipo = $2', [userId, tipo])
    return
  }
  const d = leer()
  if (d.archivos) delete d.archivos[`${userId}:${tipo}`]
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

/** A todos los administradores activos. */
export async function avisarAdmins(datos) {
  for (const u of await listarUsuarios()) if (u.rol === 'admin' && u.activo) await crearAviso(u.id, datos)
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
const componente = (r) => r && { id: r.id, nombre: r.nombre, sigla: r.sigla, activo: r.activo !== false, creado: new Date(r.creado).toISOString() }

export async function listarComponentes() {
  const db = await pg()
  const rows = db ? (await db.query('SELECT * FROM app_componentes ORDER BY nombre')).rows : (leer().componentes ?? []).slice().sort((a, b) => a.nombre.localeCompare(b.nombre))
  return rows.map(componente)
}

export async function componentePorId(id) {
  const db = await pg()
  return componente(db ? (await db.query('SELECT * FROM app_componentes WHERE id = $1', [id])).rows[0] : (leer().componentes ?? []).find((c) => c.id === id))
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
  if (d.componentes.some((c) => c.sigla === sigla)) throw new HttpError(409, `Ya hay un componente con la sigla «${sigla}».`)
  d.seq.componentes = (d.seq.componentes ?? 0) + 1
  const c = { id: d.seq.componentes, nombre, sigla, activo: true, creado: new Date().toISOString() }
  d.componentes.push(c)
  escribir(d)
  return componente(c)
}

export async function actualizarComponente(id, patch) {
  const db = await pg()
  const campos = Object.entries(patch).filter(([k, v]) => ['nombre', 'sigla', 'activo'].includes(k) && v !== undefined)
  if (!campos.length) return componentePorId(id)
  if (db) {
    try {
      const sets = campos.map(([k], i) => `${k} = $${i + 2}`).join(', ')
      const { rows } = await db.query(`UPDATE app_componentes SET ${sets} WHERE id = $1 RETURNING *`, [id, ...campos.map(([, v]) => v)])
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
  if (nuevo.sigla && d.componentes.some((x) => x.id !== id && x.sigla === nuevo.sigla)) throw new HttpError(409, 'Ya hay un componente con esa sigla.')
  Object.assign(c, nuevo)
  escribir(d)
  return componente(c)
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
  }

export async function crearActa({ tipo, userId, componenteId, datos }) {
  const db = await pg()
  if (db) return acta((await db.query('INSERT INTO app_actas (tipo, user_id, componente_id, datos) VALUES ($1, $2, $3, $4) RETURNING *', [tipo, userId, componenteId, JSON.stringify(datos)])).rows[0])
  const d = leer()
  d.seq.actas = (d.seq.actas ?? 0) + 1
  const ahora = new Date().toISOString()
  const r = { id: d.seq.actas, tipo, estado: 'borrador', numero: null, componente_id: componenteId, user_id: userId, datos, creado: ahora, actualizado: ahora, finalizado: null, envios: [] }
  d.actas = [...(d.actas ?? []), r]
  escribir(d)
  return acta(r)
}

export async function actaPorId(id) {
  const db = await pg()
  return acta(db ? (await db.query('SELECT * FROM app_actas WHERE id = $1', [id])).rows[0] : (leer().actas ?? []).find((a) => a.id === id))
}

/** Más recientes primero. userId: solo las de esa persona. */
export async function listarActas({ userId } = {}) {
  const db = await pg()
  const rows = db
    ? (await db.query(`SELECT * FROM app_actas ${userId ? 'WHERE user_id = $1' : ''} ORDER BY actualizado DESC, id DESC LIMIT 500`, userId ? [userId] : [])).rows
    : (leer().actas ?? []).filter((a) => !userId || a.user_id === userId).sort((a, b) => (a.actualizado < b.actualizado ? 1 : -1))
  return rows.map(acta)
}

export async function guardarDatosActa(id, datos) {
  const db = await pg()
  if (db) return acta((await db.query("UPDATE app_actas SET datos = $2, actualizado = now() WHERE id = $1 AND estado = 'borrador' RETURNING *", [id, JSON.stringify(datos)])).rows[0])
  const d = leer()
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador')
  if (!a) return null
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
export async function finalizarActa(id, { anio, numerar, datos }) {
  const db = await pg()
  if (db) {
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const a = (await cli.query("SELECT * FROM app_actas WHERE id = $1 AND estado = 'borrador' FOR UPDATE", [id])).rows[0]
      if (!a) throw new HttpError(409, 'Esta acta ya se finalizó.')
      const sigla = (await cli.query('SELECT sigla FROM app_componentes WHERE id = $1', [a.componente_id])).rows[0]?.sigla
      if (!sigla) throw new HttpError(409, 'El componente del acta ya no existe.')
      const n = (
        await cli.query(
          'INSERT INTO app_consecutivos (componente_id, anio, ultimo) VALUES ($1, $2, 1) ON CONFLICT (componente_id, anio) DO UPDATE SET ultimo = app_consecutivos.ultimo + 1 RETURNING ultimo',
          [a.componente_id, anio],
        )
      ).rows[0].ultimo
      const { rows } = await cli.query("UPDATE app_actas SET estado = 'finalizada', numero = $2, datos = $3, finalizado = now(), actualizado = now() WHERE id = $1 RETURNING *", [id, numerar(sigla, anio, n), JSON.stringify(datos)])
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
  const a = (d.actas ?? []).find((x) => x.id === id && x.estado === 'borrador')
  if (!a) throw new HttpError(409, 'Esta acta ya se finalizó.')
  const sigla = (d.componentes ?? []).find((c) => c.id === a.componente_id)?.sigla
  if (!sigla) throw new HttpError(409, 'El componente del acta ya no existe.')
  d.consecutivos = d.consecutivos ?? {}
  const clave = `${a.componente_id}:${anio}`
  d.consecutivos[clave] = (d.consecutivos[clave] ?? 0) + 1
  const ahora = new Date().toISOString()
  Object.assign(a, { estado: 'finalizada', numero: numerar(sigla, anio, d.consecutivos[clave]), datos, finalizado: ahora, actualizado: ahora })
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

export async function borrarBorrador(id) {
  const db = await pg()
  if (db) return (await db.query("DELETE FROM app_actas WHERE id = $1 AND estado = 'borrador'", [id])).rowCount > 0
  const d = leer()
  const antes = (d.actas ?? []).length
  d.actas = (d.actas ?? []).filter((a) => !(a.id === id && a.estado === 'borrador'))
  escribir(d)
  return d.actas.length < antes
}
