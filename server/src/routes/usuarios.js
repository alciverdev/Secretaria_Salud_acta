import crypto from 'node:crypto'
import { Router } from 'express'
import { PERMISOS } from '../../../shared/visitas.js'
import { hashClave, publico, requireAuth, requirePerm, USUARIO_OK, validarClave } from '../auth.js'
import { actualizarUsuario, borrarArchivo, borrarAvisos, crearUsuario, listarUsuarios, usuarioPorId } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'
import { assertLimit } from '../service.js'

// Panel del administrador: crear usuarios, darles permisos, desactivarlos y ponerles una contraseña nueva si la olvidan.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('usuarios-acceso'), requireModulo('usuarios'), requireAuth, requirePerm('usuarios.admin'))

const nombreOk = (v) => {
  const n = String(v ?? '').trim().replace(/\s+/g, ' ')
  if (n.length < 3 || n.length > 80) throw new HttpError(400, 'Escribe el nombre completo de la persona (3 a 80 caracteres).')
  return n
}
const permisosOk = (v) => {
  if (!Array.isArray(v)) throw new HttpError(400, 'Permisos: formato no válido.')
  for (const p of v) if (!PERMISOS.some((x) => x.id === p)) throw new HttpError(400, `Permiso "${p}" no existe.`)
  return [...new Set(v)]
}

router.get('/', h(async (req, res) => res.json({ usuarios: (await listarUsuarios()).map(publico) })))

// «Eliminación de datos personales»: borra los archivos (cédula, foto, firma), el correo, los datos con que firmaba y sus avisos, y
// desactiva la cuenta. Se conservan el nombre y las actas y visitas que hizo: son documentos públicos que la Secretaría debe guardar.
router.post('/:id/borrar-datos', requireNovedad('borrar-mis-datos'), h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  if (!u) throw new HttpError(404, 'Esa persona no existe.')
  if (u.rol === 'admin') throw new HttpError(400, 'La cuenta del administrador no se borra.')
  if (req.body?.confirmo !== true) throw new HttpError(400, 'Confirma que quieres borrar los datos personales de esta persona.')
  for (const t of ['cedula_pdf', 'cara_cedula', 'foto', 'firma']) await borrarArchivo(u.id, t)
  await borrarAvisos(u.id)
  const n = await actualizarUsuario(u.id, {
    usuario: `borrado-${u.id}`,
    email: null,
    hash: await hashClave(crypto.randomBytes(24).toString('base64url')),
    activo: false,
    permisos: [],
    perfil: {},
    identidad: null,
    identidadInfo: {},
    borrado: { ...u.borrado, hecho: new Date().toISOString(), por: req.user.id },
  })
  res.json({ usuario: publico(n) })
}))

router.post('/', h(async (req, res) => {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase()
  if (!USUARIO_OK.test(usuario)) throw new HttpError(400, 'El usuario lleva de 3 a 40 letras minúsculas, números, punto, guion o guion bajo (sin espacios ni tildes).')
  const nombre = nombreOk(req.body?.nombre)
  const clave = validarClave(req.body?.clave)
  const permisos = permisosOk(req.body?.permisos ?? ['visitas.registrar'])
  await assertLimit('users')
  const u = await crearUsuario({ usuario, nombre, rol: 'usuario', permisos, hash: await hashClave(clave) })
  res.status(201).json({ usuario: publico(u) })
}))

// { nombre?, permisos?, activo?, clave? }
router.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id)
  const u = Number.isInteger(id) ? await usuarioPorId(id) : null
  if (!u) throw new HttpError(404, 'Ese usuario no existe.')
  if (u.rol === 'admin') throw new HttpError(400, 'El administrador se maneja desde las variables del servidor y su contraseña desde «Mi cuenta».')
  const b = req.body ?? {}
  const patch = {}
  if (b.nombre !== undefined) patch.nombre = nombreOk(b.nombre)
  if (b.permisos !== undefined) patch.permisos = permisosOk(b.permisos)
  if (b.activo !== undefined) {
    if (typeof b.activo !== 'boolean') throw new HttpError(400, 'activo debe ser true o false.')
    if (b.activo && !u.activo) await assertLimit('users')
    patch.activo = b.activo
  }
  if (b.clave !== undefined) patch.hash = await hashClave(validarClave(b.clave))
  res.json({ usuario: publico(await actualizarUsuario(id, patch)) })
}))

export default router
