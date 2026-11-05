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

const fila = (r) => r && { id: r.id, usuario: r.usuario, nombre: r.nombre, rol: r.rol, permisos: Array.isArray(r.permisos) ? r.permisos : [], activo: r.activo !== false, hash: r.hash, creado: new Date(r.creado).toISOString() }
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
  const campos = Object.entries(patch).filter(([k, v]) => ['nombre', 'permisos', 'activo', 'hash', 'usuario'].includes(k) && v !== undefined)
  if (!campos.length) return usuarioPorId(id)
  if (db) {
    const sets = campos.map(([k], i) => `${k} = $${i + 2}`)
    const vals = campos.map(([k, v]) => (k === 'permisos' ? JSON.stringify(v) : v))
    const { rows } = await db.query(`UPDATE app_users SET ${sets.join(', ')}, actualizado = now() WHERE id = $1 RETURNING *`, [id, ...vals])
    return fila(rows[0])
  }
  const d = leer()
  const u = d.users.find((x) => x.id === id)
  if (!u) return null
  Object.assign(u, Object.fromEntries(campos))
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
