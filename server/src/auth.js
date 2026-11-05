import crypto from 'node:crypto'
import { permisosDe } from '../../shared/visitas.js'
import { crearUsuario, usuarioPorId, usuarioPorNombre } from './datos.js'
import { HttpError } from './security.js'

// Contraseñas (scrypt, con sal) y sesiones firmadas con JWT_SECRET. La sesión dura 30 días y deja de servir si la persona cambia de contraseña
// o el administrador la desactiva.

const scrypt = (clave, sal) => new Promise((ok, mal) => crypto.scrypt(clave, sal, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? mal(e) : ok(k))))

export async function hashClave(clave) {
  const sal = crypto.randomBytes(16)
  return `scrypt$${sal.toString('base64')}$${(await scrypt(String(clave), sal)).toString('base64')}`
}

export async function claveCorrecta(clave, guardado) {
  const [tipo, sal, hash] = String(guardado ?? '').split('$')
  if (tipo !== 'scrypt' || !sal || !hash) return false
  const a = await scrypt(String(clave), Buffer.from(sal, 'base64'))
  const b = Buffer.from(hash, 'base64')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export const USUARIO_OK = /^[a-z0-9._-]{3,40}$/
export function validarClave(clave) {
  const c = String(clave ?? '')
  if (c.length < 8 || c.length > 200) throw new HttpError(400, 'La contraseña debe tener al menos 8 caracteres.')
  return c
}

const secreto = () => {
  const s = process.env.JWT_SECRET || ''
  if (s.length < 32) throw new HttpError(503, 'Falta configurar JWT_SECRET (mínimo 32 caracteres) en las variables del servidor.', { code: 'NO_SECRET' })
  return s
}
const huella = (hash) => crypto.createHash('sha256').update(String(hash)).digest('base64url').slice(0, 12)
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const firma = (datos) => crypto.createHmac('sha256', secreto()).update(datos).digest('base64url')

export function crearToken(u) {
  const datos = b64({ sub: u.id, st: huella(u.hash), exp: Math.floor(Date.now() / 1000) + 30 * 86400 })
  return `${datos}.${firma(datos)}`
}

async function usuarioDelToken(token) {
  const [datos, f] = String(token ?? '').split('.')
  if (!datos || !f) return null
  const esperada = Buffer.from(firma(datos))
  const dada = Buffer.from(f)
  if (esperada.length !== dada.length || !crypto.timingSafeEqual(esperada, dada)) return null
  let p
  try {
    p = JSON.parse(Buffer.from(datos, 'base64url').toString())
  } catch {
    return null
  }
  if (!Number.isInteger(p.sub) || !(p.exp > Date.now() / 1000)) return null
  const u = await usuarioPorId(p.sub)
  if (!u || !u.activo || huella(u.hash) !== p.st) return null
  return u
}

/** Lo que se puede mostrar de una persona (nunca el hash). */
export const publico = (u) => u && { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, permisos: permisosDe(u), activo: u.activo, creado: u.creado }

export function requireAuth(req, res, next) {
  const h = String(req.headers.authorization ?? '')
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  usuarioDelToken(token)
    .then((u) => {
      if (!u) return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a entrar.', code: 'NO_SESSION' })
      req.user = u
      next()
    })
    .catch(next)
}

export const requirePerm = (perm) => (req, res, next) => (permisosDe(req.user).includes(perm) ? next() : res.status(403).json({ error: 'No tienes permiso para esto.', code: 'NO_PERM' }))

/**
 * El administrador sale de las variables ADMIN_USER y ADMIN_PASSWORD: se crea la primera vez que arranca el servidor. Si ya existe, no se toca
 * (su contraseña la cambia él desde «Mi cuenta»).
 */
export async function asegurarAdmin() {
  const usuario = String(process.env.ADMIN_USER ?? '').trim().toLowerCase()
  const clave = String(process.env.ADMIN_PASSWORD ?? '')
  if (!usuario || !clave) return
  if (!USUARIO_OK.test(usuario) || clave.length < 8) {
    console.warn('ADMIN_USER debe tener 3 a 40 letras minúsculas, números, punto o guion y ADMIN_PASSWORD al menos 8 caracteres: no se creó el administrador.')
    return
  }
  if (await usuarioPorNombre(usuario)) return
  await crearUsuario({ usuario, nombre: 'Administrador', rol: 'admin', permisos: [], hash: await hashClave(clave) }).catch((err) => {
    if (err.status !== 409) throw err
  })
}
