import crypto from 'node:crypto'
import { Router } from 'express'
import { borrarIntento, sumarIntento, verIntento } from '../intentos.js'
import { claveCorrecta, crearToken, deSesion, hashClave, requireAuth, validarClave } from '../auth.js'
import { actualizarUsuario, registrarSesion, usuarioPorNombre } from '../datos.js'
import { novedadAprobada } from '../../../shared/control.js'
import { requireNovedad } from '../guardNovedad.js'
import { readContent } from '../store.js'
import { HttpError, rateLimit } from '../security.js'

// Entrar con usuario y contraseña, ver quién soy y cambiar mi contraseña. Existe solo con la novedad «Usuarios y contraseñas» aprobada.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('usuarios-acceso'))

// Bloqueo temporal del usuario: tras FALLOS_MAX intentos fallidos en VENTANA segundos, ese usuario no entra hasta que pase el tiempo
// (aunque cambie de IP). Vale igual si el usuario no existe, para no revelar cuáles existen.
const FALLOS_MAX = 8
const VENTANA = 900
const claveBloqueo = (usuario) => `login-usuario|${usuario.slice(0, 80)}`
// hash de una contraseña al azar: si el usuario no existe se compara igual contra él, y la respuesta tarda lo mismo
let hashFalso = null
const falso = () => (hashFalso ??= hashClave(crypto.randomBytes(18).toString('base64url')))

router.post('/', rateLimit({ name: 'login', max: 10, windowSec: 900 }), h(async (req, res) => {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase()
  const clave = String(req.body?.clave ?? '')
  if (usuario) {
    const b = await verIntento(claveBloqueo(usuario))
    if (b.cuenta >= FALLOS_MAX) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((b.reinicio - Date.now()) / 1000))))
      throw new HttpError(429, 'Este usuario quedó bloqueado unos minutos por demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.', { code: 'USUARIO_BLOQUEADO' })
    }
  }
  const u = usuario && clave ? await usuarioPorNombre(usuario) : null
  const bien = await claveCorrecta(clave, u ? u.hash : await falso())
  // mismo mensaje si el usuario no existe o la clave está mal (no se revela cuál)
  if (!u || !bien) {
    if (usuario) await sumarIntento(claveBloqueo(usuario), VENTANA)
    throw new HttpError(401, 'Usuario o contraseña incorrectos.')
  }
  await borrarIntento(claveBloqueo(usuario))
  if (!u.activo) throw new HttpError(403, 'Este usuario está desactivado. Habla con el administrador.')
  // la entrada /admin es solo para el administrador (se revisa después de la contraseña, para no revelar quién es administrador)
  if (req.body?.admin === true && u.rol !== 'admin' && novedadAprobada(await readContent(), 'admin-entrada-propia')) throw new HttpError(403, 'Esta entrada es solo para el administrador. Entra desde la dirección normal de la app.', { code: 'NOT_ADMIN' })
  req.user = u // para el historial: quién entró
  await readContent() // al administrador de componente se le muestran sus permisos según lo aprobado en el Centro
  const entro = (await registrarSesion(u.id)) ?? u
  res.json({ token: crearToken(u), usuario: deSesion(await comoAntigua(entro)) })
}))

/**
 * «Guía por módulo»: las cuentas que ya existían antes de que se aprobara esa novedad no tienen «última sesión» registrada, pero NO son
 * personas nuevas: cuentan como antiguas desde la fecha de aprobación (solo ven lo que se agregue después). Es nueva la cuenta creada
 * después de esa fecha.
 */
async function comoAntigua(u) {
  if (u.sesionPrevia) return u
  const aprobada = (await readContent())?.devNovedades?.['guia-por-modulo']
  const fecha = typeof aprobada === 'string' && !Number.isNaN(Date.parse(aprobada)) ? aprobada : null
  return fecha && u.creado && Date.parse(u.creado) < Date.parse(fecha) ? { ...u, sesionPrevia: fecha } : u
}

router.get('/', requireAuth, h(async (req, res) => res.json({ usuario: deSesion(await comoAntigua(req.user)) })))

router.put('/clave', requireAuth, rateLimit({ name: 'clave', max: 10, windowSec: 900 }), h(async (req, res) => {
  if (!(await claveCorrecta(String(req.body?.actual ?? ''), req.user.hash))) throw new HttpError(400, 'La contraseña actual no es correcta.')
  const nueva = validarClave(req.body?.nueva)
  const u = await actualizarUsuario(req.user.id, { hash: await hashClave(nueva) })
  // la sesión anterior deja de servir: se entrega una nueva
  res.json({ token: crearToken(u), usuario: deSesion(await comoAntigua(u)) })
}))

export default router
