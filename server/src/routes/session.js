import { Router } from 'express'
import { claveCorrecta, crearToken, hashClave, publico, requireAuth, validarClave } from '../auth.js'
import { actualizarUsuario, usuarioPorNombre } from '../datos.js'
import { novedadAprobada } from '../../../shared/control.js'
import { requireNovedad } from '../guardNovedad.js'
import { readContent } from '../store.js'
import { HttpError, rateLimit } from '../security.js'

// Entrar con usuario y contraseña, ver quién soy y cambiar mi contraseña. Existe solo con la novedad «Usuarios y contraseñas» aprobada.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('usuarios-acceso'))

router.post('/', rateLimit({ name: 'login', max: 10, windowSec: 900 }), h(async (req, res) => {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase()
  const clave = String(req.body?.clave ?? '')
  const u = usuario && clave ? await usuarioPorNombre(usuario) : null
  // mismo mensaje si el usuario no existe o la clave está mal (no se revela cuál)
  if (!u || !(await claveCorrecta(clave, u.hash))) throw new HttpError(401, 'Usuario o contraseña incorrectos.')
  if (!u.activo) throw new HttpError(403, 'Este usuario está desactivado. Habla con el administrador.')
  // la entrada /admin es solo para el administrador (se revisa después de la contraseña, para no revelar quién es administrador)
  if (req.body?.admin === true && u.rol !== 'admin' && novedadAprobada(await readContent(), 'admin-entrada-propia')) throw new HttpError(403, 'Esta entrada es solo para el administrador. Entra desde la dirección normal de la app.', { code: 'NOT_ADMIN' })
  req.user = u // para el historial: quién entró
  res.json({ token: crearToken(u), usuario: publico(u) })
}))

router.get('/', requireAuth, (req, res) => res.json({ usuario: publico(req.user) }))

router.put('/clave', requireAuth, rateLimit({ name: 'clave', max: 10, windowSec: 900 }), h(async (req, res) => {
  if (!(await claveCorrecta(String(req.body?.actual ?? ''), req.user.hash))) throw new HttpError(400, 'La contraseña actual no es correcta.')
  const nueva = validarClave(req.body?.nueva)
  const u = await actualizarUsuario(req.user.id, { hash: await hashClave(nueva) })
  // la sesión anterior deja de servir: se entrega una nueva
  res.json({ token: crearToken(u), usuario: publico(u) })
}))

export default router
