import crypto from 'node:crypto'
import { esAdminComponente, permisosDe } from '../../shared/visitas.js'
import { actualizarUsuario, crearUsuario, listarUsuarios, usuarioPorIdTodos, usuarioPorNombre } from './datos.js'
import { HttpError } from './security.js'
import { entregada, novedadAprobada } from '../../shared/control.js'
import { readContent, writeContent } from './store.js'
import { verIntento } from './intentos.js'
import { contenidoCorto, novedadActiva } from './novedadCache.js'
import { claveFuerteActiva, motivoClaveDebil } from './politicaClave.js'
import { cuentaVencida } from './activacion.js' // NOVEDAD:primer-ingreso-cedula
import { rondaActiva } from './rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1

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
export function validarClave(clave, contexto) {
  const c = String(clave ?? '')
  if (c.length < 8 || c.length > 200) throw new HttpError(400, 'La contraseña debe tener al menos 8 caracteres.')
  // NOVEDAD:acceso-bloqueo-justo — con ella, las claves NUEVAS deben ser fuertes (no afecta a quien ya tiene clave ni al ingreso)
  if (claveFuerteActiva()) {
    const motivo = motivoClaveDebil(c, contexto)
    if (motivo) throw new HttpError(400, motivo, { code: 'CLAVE_DEBIL' })
  }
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

// NOVEDAD:sesion-cierre-real — un token revocado (al cerrar sesión) se guarda en app_intentos (Postgres o archivo; sin tabla ni columna nuevas) con
// vencimiento igual al del token. Solo existen si la novedad estaba aprobada al salir, así que sin ella la búsqueda nunca encuentra nada.
export const claveRevocado = (token) => `revocado|${crypto.createHash('sha256').update(String(token)).digest('base64url')}`
// NOVEDAD:seguridad-ronda-1 — la forma canónica del token (solo «datos.firma»): la revocación se calcula sobre ella, no sobre el texto completo
export const tokenCanonico = (token) => String(token ?? '').split('.').slice(0, 2).join('.')
export function venceToken(token) {
  try {
    return Number(JSON.parse(Buffer.from(String(token).split('.')[0], 'base64url').toString()).exp) || 0
  } catch {
    return 0
  }
}


// Sin la novedad no se consulta nada (ni se crea la tabla). Con ella, la consulta tiene un tope de 300 ms y, si falla o tarda, la petición sigue (falla abierto).
async function estaRevocado(token, ronda = false) {
  if (!(await novedadActiva('sesion-cierre-real'))) return false
  let t
  try {
    const espera = new Promise((ok) => { t = setTimeout(() => ok(false), 300) })
    // NOVEDAD:seguridad-ronda-1: con ella, la revocación se lee sobre la MISMA forma canónica con que se escribe (la decisión es una sola por petición)
    return await Promise.race([verIntento(claveRevocado(ronda ? tokenCanonico(token) : token)).then((r) => r.cuenta > 0, () => false), espera])
  } catch {
    return false
  } finally {
    clearTimeout(t)
  }
}

/** NOVEDAD:seguridad-ronda-1 — ¿a esta cuenta ya se le borraron los datos personales? (estado final: no inicia sesión ni se reactiva) */
export const cuentaBorrada = (u) => Boolean(u && ((u.borrado && typeof u.borrado === 'object' && u.borrado.hecho) || u.acceso === 'borrada'))

async function usuarioDelToken(token, req) {
  const partes = String(token ?? '').split('.')
  const [datos, f] = partes
  if (!datos || !f) return null
  // NOVEDAD:seguridad-ronda-1 — UNA sola decisión por petición (aprobada o con la clave del desarrollador): decide los segmentos, la forma de la revocación y las cuentas borradas.
  const ronda = req ? await rondaActiva(req, { corta: true }) : false
  // un token con segmentos de más (D.S.x) no vale: así no se puede esquivar la revocación cambiando el texto
  if (partes.length > 2 && ronda) return null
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
  const u = await usuarioPorIdTodos(p.sub) // NOVEDAD:eliminar-logico: se lee aunque esté eliminada para poder rechazarla aquí (solo es una lectura, la misma de siempre)
  if (!u || !u.activo || huella(u.hash) !== p.st) return null
  // NOVEDAD:eliminar-logico: una cuenta eliminada deja de valer en su siguiente petición (401 como cuenta inactiva). Solo se mira lo aprobado cuando la cuenta ESTÁ eliminada
  // (la caché corta de 5 s), así que para todas las demás nada cambia. Falla CERRADO: si no se puede leer lo aprobado, una cuenta eliminada no pasa.
  if (u.eliminado) {
    const c = await contenidoCorto()
    if (!c || entregada(c, 'eliminar-logico')) return null // aprobada aunque sin permiso de uso: la cuenta eliminada sigue sin entrar
  }
  if (ronda && cuentaBorrada(u)) return null // NOVEDAD:seguridad-ronda-1: una cuenta a la que se le borraron los datos nunca vuelve a tener sesión
  if (await estaRevocado(token, ronda)) return null // NOVEDAD:sesion-cierre-real
  if (await cuentaVencida(u)) return null // NOVEDAD:primer-ingreso-cedula: pasada la fecha de fin del acta, la cuenta se desactiva (no se borra) y la sesión deja de servir
  return u
}

/** Lo que se puede mostrar de una persona (nunca el hash). */
export const publico = (u) => u && { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, permisos: permisosDe(u), activo: u.activo, creado: u.creado, email: u.email ?? null, identidad: u.identidad || 'pendiente', componenteId: u.componenteId ?? null, borradoPedido: u.borrado?.pedido ?? null, borradoHecho: u.borrado?.hecho ?? null, adminComponentes: u.adminComponentes ?? [], ...(u.acceso ? { acceso: u.acceso } : {}) /* NOVEDAD:contratos-carga: solo las cuentas pendientes lo traen */ }

/** Lo de la sesión: quién soy y, para la guía, cuándo entré la vez anterior (null = es la primera vez). */
export const deSesion = (u) => u && { ...publico(u), anterior: u.sesionPrevia ?? null }

/** Con «Validación de identidad» aprobada, quien no la ha completado no usa nada más (el administrador no la necesita). */
export async function requireIdentidad(req, res, next) {
  try {
    if (req.user?.rol === 'admin' || req.user?.identidad === 'verificada' || !novedadAprobada(await readContent(), 'identidad-verificacion')) return next()
    res.status(403).json({ error: 'Primero valida tu identidad.', code: 'IDENTIDAD_PENDIENTE' })
  } catch (err) {
    next(err)
  }
}

export function requireAuth(req, res, next) {
  const h = String(req.headers.authorization ?? '')
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  usuarioDelToken(token, req)
    .then((u) => {
      if (!u) return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a entrar.', code: 'NO_SESSION' })
      req.user = u
      // el administrador de componente depende de si «Permisos del administrador de componente» está aprobada: se lee el Centro antes de seguir
      // NOVEDAD:contratos-carga: el administrador general y quien tiene permisos de contratos también necesitan lo aprobado al día: usan la lectura
      // corta compartida (server/src/novedadCache.js, 5 s, se vence al guardar el Centro, falla abierto). El administrador de componente queda como siempre.
      const lectura = esAdminComponente(u)
        ? readContent()
        : u.rol === 'admin' || (u.permisos ?? []).some((p) => p.startsWith('contratos.'))
          ? contenidoCorto()
          : Promise.resolve()
      return lectura.then(() => next())
    })
    .catch(next)
}

export const requirePerm = (perm) => (req, res, next) => (permisosDe(req.user).includes(perm) ? next() : res.status(403).json({ error: 'No tienes permiso para esto.', code: 'NO_PERM' }))

/**
 * El administrador sale de las variables ADMIN_USER y ADMIN_PASSWORD (se cambian desde el Centro de control → Variables).
 * - La primera vez se crea con esos datos.
 * - Si después cambian en las variables, en el siguiente despliegue el administrador queda con el usuario y la contraseña nuevos.
 * - Si él cambia su contraseña en «Mi cuenta» y las variables no se tocan, se respeta la suya: manda el último cambio.
 * Para saber si las variables cambiaron se guarda una huella (scrypt, nunca la contraseña) en el contenido interno de la app (adminEnv).
 */
export async function asegurarAdmin() {
  const usuario = String(process.env.ADMIN_USER ?? '').trim().toLowerCase()
  const clave = String(process.env.ADMIN_PASSWORD ?? '')
  if (!usuario || !clave) return
  if (!USUARIO_OK.test(usuario) || clave.length < 8) {
    console.warn('ADMIN_USER debe tener 3 a 40 letras minúsculas, números, punto o guion y ADMIN_PASSWORD al menos 8 caracteres: el administrador no se creó ni se actualizó.')
    return
  }
  const content = await readContent()
  // sin la novedad «Administrador desde las variables»: como antes, solo se crea la primera vez
  if (!novedadAprobada(content, 'admin-desde-variables')) {
    if (await usuarioPorNombre(usuario)) return
    await crearUsuario({ usuario, nombre: 'Administrador', rol: 'admin', permisos: [], hash: await hashClave(clave) }).catch((err) => {
      if (err.status !== 409) throw err
    })
    return
  }
  const antes = content.adminEnv
  if (antes?.usuario === usuario && (await claveCorrecta(clave, antes.hash))) return // las variables no cambiaron

  const hash = await hashClave(clave)
  const admin = (await listarUsuarios()).find((u) => u.rol === 'admin')
  if (!admin) {
    const ocupado = await usuarioPorNombre(usuario)
    if (ocupado) {
      console.warn(`ADMIN_USER «${usuario}» ya lo usa otra persona: no se creó el administrador.`)
      return
    }
    await crearUsuario({ usuario, nombre: 'Administrador', rol: 'admin', permisos: [], hash }).catch((err) => {
      if (err.status !== 409) throw err
    })
  } else {
    const ocupado = admin.usuario !== usuario ? await usuarioPorNombre(usuario) : null
    if (ocupado) {
      console.warn(`ADMIN_USER «${usuario}» ya lo usa otra persona: el administrador sigue como «${admin.usuario}».`)
      return
    }
    await actualizarUsuario(admin.id, { usuario, hash, activo: true })
  }
  await writeContent({ ...(await readContent()), adminEnv: { usuario, hash: await hashClave(clave), at: new Date().toISOString() } })
}
