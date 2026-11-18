import crypto from 'node:crypto'
import { Router } from 'express'
import { MARCA_CONFIG, PERMISOS, PERMISOS_GESTION, PERMISO_LIDERES, ROL_ADMIN_COMPONENTE, tiene } from '../../../shared/visitas.js'
import { cuentaBorrada, hashClave, publico, requireAuth, requireIdentidad, USUARIO_OK, validarClave } from '../auth.js'
import { actualizarUsuario, borrarArchivo, borrarAvisos, borrarDatosDePersona, crearUsuario, listarComponentes, listarUsuarios, usuarioPorId } from '../datos.js'
import { adminComponenteActivo, exigirGestiona, exigirPermisosContratos, exigirPermisosDelegables, gestiona, liderAdminActivo, permisosPropiosActivos, requireGestion } from '../gestion.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { assertLimit } from '../service.js'

// Panel del administrador: crear usuarios, darles permisos, desactivarlos y ponerles una contraseña nueva si la olvidan.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
// «Administradores de componente»: el administrador de componente entra, pero solo ve y controla a las personas de sus componentes
router.use(requireNovedad('usuarios-acceso'), requireModulo('usuarios'), requireAuth, requireIdentidad, requireGestion('usuarios.componente')) // seguridad: quien gestiona personas también valida su identidad (el administrador general no la necesita)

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

// «Permisos del administrador de componente»: los que el general le da a un administrador de componente (de trabajo y de gestión); se agrega la marca interna
const permisosAdminOk = (v) => {
  if (!Array.isArray(v)) throw new HttpError(400, 'Permisos: formato no válido.')
  for (const p of v) if (!PERMISOS.some((x) => x.id === p) && !PERMISOS_GESTION.some((x) => x.id === p)) throw new HttpError(400, `Permiso "${p}" no existe.`)
  return [...new Set([...v, MARCA_CONFIG])]
}

/** Componentes activos que existen, o los de su alcance (ids válidos). */
async function componentesOk(ids, g) {
  if (!Array.isArray(ids) || !ids.length || ids.some((x) => !Number.isInteger(x))) throw new HttpError(400, 'Elige al menos un componente.')
  const activos = (await listarComponentes()).filter((c) => c.activo).map((c) => c.id)
  for (const id of ids) if (!activos.includes(id) || !(g.todo || g.comps.has(id))) throw new HttpError(400, 'Uno de los componentes no existe o está desactivado.')
  return [...new Set(ids)]
}

router.get('/', h(async (req, res) => {
  const g = req.gestion
  const usuarios = (await listarUsuarios()).filter((u) => g.todo || gestiona(g, u)).map(publico)
  // «Administradores de componente»: los componentes con los que se puede crear (el general: todos; el de componente: los suyos)
  if (!(await adminComponenteActivo(req))) return res.json({ usuarios })
  const componentes = (await listarComponentes()).filter((c) => c.activo && (g.todo || g.comps.has(c.id))).map((c) => ({ id: c.id, nombre: c.nombre, sigla: c.sigla }))
  res.json({ usuarios, componentes, general: g.todo })
}))

// «Eliminación de datos personales»: borra los archivos (cédula, foto, firma), el correo, los datos con que firmaba y sus avisos, y
// desactiva la cuenta. Se conservan el nombre y las actas y visitas que hizo: son documentos públicos que la Secretaría debe guardar.
router.post('/:id/borrar-datos', requireNovedad('borrar-mis-datos'), h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  if (!u) throw new HttpError(404, 'Esa persona no existe.')
  if (u.rol === 'admin') throw new HttpError(400, 'La cuenta del administrador no se borra.')
  if (!req.gestion.todo) exigirGestiona(req.gestion, u)
  if (req.body?.confirmo !== true) throw new HttpError(400, 'Confirma que quieres borrar los datos personales de esta persona.')
  // NOVEDAD:seguridad-ronda-1 — con ella, sus enlaces de primer ingreso vigentes dejan de servir y, si la cuenta venía de un contrato, su acceso queda en un estado final («borrada»):
  // ningún enlace la reactiva. La ficha del contrato se CONSERVA tal cual (decisión del dueño). Además todo el borrado (archivos, avisos, enlaces y cuenta) se confirma JUNTO,
  // en una sola transacción que bloquea primero a la persona: un reenvío a la vez no deja un enlace vigente ni la cuenta habilitada tras un borrado a medias, y un segundo borrado
  // de quien ya tiene `borrado.hecho` se rechaza.
  const ronda = await rondaActiva(req)
  if (ronda) {
    const hash = await hashClave(crypto.randomBytes(24).toString('base64url')) // antes de escribir nada
    const r = await borrarDatosDePersona({ id: u.id, hash, por: req.user.id })
    if (r.estado === 'ya-borrada') throw new HttpError(409, 'A esta persona ya se le borraron los datos personales.', { code: 'YA_BORRADA' })
    if (r.estado !== 'ok') throw new HttpError(404, 'Esa persona no existe.')
    return res.json({ usuario: publico(r.usuario) })
  }
  // la ley obliga a suprimirlos de verdad (incluidos los que se habían borrado antes y quedaron guardados)
  for (const t of ['cedula_pdf', 'cara_cedula', 'foto', 'firma']) await borrarArchivo(u.id, t, { fisico: true })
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
  const clave = validarClave(req.body?.clave, { usuario, nombre })
  const g = req.gestion
  // «Permisos del administrador de componente»: sin «Permisos de su gente», la persona nueva entra con el permiso básico
  const sinPermisos = !g.todo && (await permisosPropiosActivos()) && !tiene(req.user, 'permisos.componente')
  const permisos = permisosOk(sinPermisos ? ['visitas.registrar'] : (req.body?.permisos ?? ['visitas.registrar']))
  if (!sinPermisos) await exigirPermisosDelegables(req, permisos) // NOVEDAD:permisos-delegados-acotados
  if (!sinPermisos) await exigirPermisosContratos(req, permisos) // NOVEDAD:contratos-carga
  // «Administradores de componente»: el general crea administradores de componente (con sus componentes) y personas en un componente;
  // el de componente, solo personas en uno de sus componentes
  const conRol = await adminComponenteActivo(req)
  const rol = conRol && g.todo && req.body?.rol === ROL_ADMIN_COMPONENTE ? ROL_ADMIN_COMPONENTE : 'usuario'
  let componenteId = null
  let adminComponentes = []
  if (rol === ROL_ADMIN_COMPONENTE) {
    adminComponentes = await componentesOk(req.body?.adminComponentes, g)
    componenteId = adminComponentes[0]
  } else if (!g.todo) {
    const pedido = req.body?.componenteId ?? (g.comps.size === 1 ? [...g.comps][0] : undefined)
    componenteId = (await componentesOk([pedido], g))[0]
  } else if (conRol && req.body?.componenteId != null) componenteId = (await componentesOk([req.body.componenteId], g))[0]
  await assertLimit('users')
  const u = await crearUsuario({ usuario, nombre, rol, permisos: rol === 'usuario' ? permisos : [], hash: await hashClave(clave), componenteId, adminComponentes })
  res.status(201).json({ usuario: publico(u) })
}))

// { nombre?, permisos?, activo?, clave? }
router.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id)
  const u = Number.isInteger(id) ? await usuarioPorId(id) : null
  if (!u) throw new HttpError(404, 'Ese usuario no existe.')
  if (u.rol === 'admin') throw new HttpError(400, 'El administrador se maneja desde las variables del servidor y su contraseña desde «Mi cuenta».')
  // el de componente solo toca a las personas de sus componentes; a los administradores de componente, solo el general
  exigirGestiona(req.gestion, u)
  const b = req.body ?? {}
  const patch = {}
  // «Líderes por administrador de componente»: solo el administrador general, y solo a un administrador de componente
  if (b.puedeLideres !== undefined) {
    if (typeof b.puedeLideres !== 'boolean' || u.rol !== ROL_ADMIN_COMPONENTE || !req.gestion.todo || !(await liderAdminActivo(req))) throw new HttpError(400, 'Ese permiso no se puede cambiar así.')
    const otros = (u.permisos ?? []).filter((p) => p !== PERMISO_LIDERES)
    patch.permisos = b.puedeLideres ? [...otros, PERMISO_LIDERES] : otros
  }
  if (b.adminComponentes !== undefined) {
    if (u.rol !== ROL_ADMIN_COMPONENTE || !(await adminComponenteActivo(req))) throw new HttpError(400, 'Esa persona no es administradora de componente.')
    patch.adminComponentes = await componentesOk(b.adminComponentes, req.gestion)
    if (!patch.adminComponentes.includes(u.componenteId)) patch.componenteId = patch.adminComponentes[0]
  }
  if (b.nombre !== undefined) patch.nombre = nombreOk(b.nombre)
  if (b.permisos !== undefined) {
    if (u.rol === ROL_ADMIN_COMPONENTE && req.gestion.todo && (await permisosPropiosActivos())) {
      patch.permisos = permisosAdminOk(b.permisos)
      await exigirPermisosContratos(req, patch.permisos, u.permisos) // NOVEDAD:contratos-carga
    }
    else {
      // un administrador de componente sin «Permisos de su gente» no cambia permisos por aquí
      if (!req.gestion.todo && (await permisosPropiosActivos()) && !tiene(req.user, 'permisos.componente')) throw new HttpError(403, 'No tienes permiso para esto.', { code: 'NO_PERM' })
      patch.permisos = permisosOk(b.permisos)
      await exigirPermisosDelegables(req, patch.permisos, u.permisos) // NOVEDAD:permisos-delegados-acotados
      await exigirPermisosContratos(req, patch.permisos, u.permisos) // NOVEDAD:contratos-carga
    }
  }
  if (b.activo !== undefined) {
    if (typeof b.activo !== 'boolean') throw new HttpError(400, 'activo debe ser true o false.')
    if (b.activo && !u.activo) await assertLimit('users')
    patch.activo = b.activo
  }
  if (b.clave !== undefined) patch.hash = await hashClave(validarClave(b.clave, { usuario: u.usuario, nombre: patch.nombre ?? u.nombre }))
  // NOVEDAD:seguridad-ronda-1 — a una cuenta a la que ya se le borraron los datos no se le puede reactivar ni ponerle clave nueva (la actualización es condicional: si otro borrado ocurre
  // a la vez, no se aplica); y desactivar o cambiar la clave de una cuenta deja sin servir sus enlaces de primer ingreso vigentes (si no, el enlace la reactivaría).
  if (await rondaActiva(req)) {
    const reactiva = patch.activo === true || patch.hash !== undefined
    const msg = 'A esta cuenta ya se le borraron los datos personales: no se puede reactivar ni cambiarle la clave.'
    if (reactiva && cuentaBorrada(u)) throw new HttpError(409, msg, { code: 'CUENTA_BORRADA' })
    // cuenta y enlaces en UNA transacción (los que se mandan a la vez ven el cambio y no dejan un enlace vigente)
    const revocar = patch.activo === false || patch.hash !== undefined
    const cond = { ...(reactiva ? { sinBorradas: true } : {}), ...(revocar ? { revocarActivaciones: true } : {}) }
    const n = await actualizarUsuario(id, patch, Object.keys(cond).length ? cond : null)
    if (!n) throw new HttpError(409, msg, { code: 'CUENTA_BORRADA' })
    return res.json({ usuario: publico(n) })
  }
  res.json({ usuario: publico(await actualizarUsuario(id, patch)) })
}))

export default router
