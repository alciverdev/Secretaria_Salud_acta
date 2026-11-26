import { Router } from 'express'
import { SIGLA_OK } from '../../../shared/formularios/index.js'
import { requireAuth, requireIdentidad, requirePerm } from '../auth.js'
import { novedadAprobada } from '../../../shared/control.js'
import { actualizarComponente, actualizarSubcomponente, actualizarUsuario, componentePorId, crearComponente, crearSubcomponente, listarComponentes, listarSubcomponentes, listarUsuarios, subcomponentePorId, usuarioPorId } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { gestion, gestiona, liderAdminActivo } from '../gestion.js'
import { PERMISO_LIDERES, tiene } from '../../../shared/visitas.js'
import { HttpError, hasDevKey } from '../security.js'
import { readContent } from '../store.js'
import { SIN_ACTA_GENERAL, formatosDeSub, formatosDelComponente, formatosValidos } from '../../../shared/subcomponentes.js'

// Componentes (novedad «componentes»): el administrador los crea —nombre y la sigla que sale en el número del acta (SSD-SA-2026-01)—
// y asigna a qué componente pertenece cada persona. El consecutivo de las actas es de cada componente.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
// «Líderes por administrador de componente»: la administradora con ese permiso marca líderes entre la gente de sus componentes (solo `lider`)
router.put('/usuario/:id', requireNovedad('componentes'), requireModulo('componentes'), requireAuth, requireIdentidad, (req, res, next) => Promise.resolve((async () => {
  if (tiene(req.user, 'usuarios.admin') || !tiene(req.user, PERMISO_LIDERES) || !(await liderAdminActivo(req)) || !(await conEquipo(req))) return next()
  const g = await gestion(req)
  const u = await usuarioPorId(Number(req.params.id))
  if (!g || !gestiona(g, u) || Object.keys(req.body ?? {}).some((k) => k !== 'lider') || typeof req.body?.lider !== 'boolean') throw new HttpError(404, 'Esa persona no existe.')
  const n = await actualizarUsuario(u.id, { lider: req.body.lider })
  res.json({ usuario: { id: n.id, componenteId: n.componenteId, subcomponenteId: n.subcomponenteId, apoyo: n.apoyo, lider: n.lider } })
})()).catch(next))
router.use(requireNovedad('componentes'), requireModulo('componentes'), requireAuth, requirePerm('usuarios.admin'))

const nombreOk = (v) => {
  const n = String(v ?? '').trim().replace(/\s+/g, ' ')
  if (n.length < 3 || n.length > 80) throw new HttpError(400, 'Escribe el nombre del componente (3 a 80 caracteres).')
  return n
}
const siglaOk = (v) => {
  const s = String(v ?? '').trim().toUpperCase()
  if (!SIGLA_OK.test(s)) throw new HttpError(400, 'La sigla lleva de 1 a 8 letras o números, sin espacios (por ejemplo SA).')
  return s
}

// «Evidencias de las visitas»: dentro de cada componente hay subcomponentes, solo para ordenar las evidencias (no tocan el número del acta)
const conSub = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'evidencias')
// «Equipo por subcomponente»: subcomponentes de apoyo, líder y formatos de cada subcomponente
const conEquipo = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'equipo-subcomponentes')
// «Actas de Salud Ambiental»: el acta general y la de vivienda transitoria
const conAmbiental = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'actas-salud-ambiental')
// «Toma de muestras de alimentos»: el acta del Laboratorio de Salud Pública
const conMuestras = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'acta-toma-muestras-alimentos')
// «Formatos por componente»: cada componente usa solo los formatos que se le migraron
const conPorComponente = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'formatos-por-componente')
// «El acta general se puede quitar»
const conGeneralOpcional = async (req) => hasDevKey(req) || novedadAprobada(await readContent(), 'acta-general-opcional') // NOVEDAD:acta-general-opcional
/** Los formatos de un subcomponente, dentro de los de su componente (con la novedad). */
const formatosSub = (s, comp, ambiental, porComp, muestras = false, opcional = false) => (porComp ? formatosDeSub(s, ambiental, muestras, opcional).filter((f) => formatosDelComponente(comp, ambiental, muestras).includes(f)) : formatosDeSub(s, ambiental, muestras, opcional))
const exigirEquipo = async (req) => {
  if (!(await conEquipo(req))) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
}
const exigirSub = async (req) => {
  if (!(await conSub(req))) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
}

router.get('/', h(async (req, res) => {
  const sub = await conSub(req)
  const equipo = await conEquipo(req)
  const ambiental = equipo && (await conAmbiental(req))
  const muestras = equipo && (await conMuestras(req))
  const porComp = equipo && (await conPorComponente(req))
  const opcional = ambiental && (await conGeneralOpcional(req)) // NOVEDAD:acta-general-opcional
  const comps = await listarComponentes()
  const usuarios = (await listarUsuarios()).map((u) => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, activo: u.activo, componenteId: u.componenteId, ...(sub ? { subcomponenteId: u.subcomponenteId } : {}), ...(equipo ? { apoyo: u.apoyo, lider: u.lider } : {}) }))
  const subs = sub ? (await listarSubcomponentes()).map((s) => (equipo ? { ...s, formatos: formatosSub(s, comps.find((c) => c.id === s.componenteId), ambiental, porComp, muestras, opcional) } : { id: s.id, componenteId: s.componenteId, nombre: s.nombre, activo: s.activo, creado: s.creado })) : null
  res.json({ componentes: porComp ? comps.map((c) => ({ ...c, formatos: formatosDelComponente(c, ambiental, muestras) })) : comps.map(({ formatos: _f, ...c }) => c), usuarios, ...(subs ? { subcomponentes: subs } : {}), ...(equipo ? { equipo: true } : {}), ...(ambiental ? { ambiental: true } : {}), ...(muestras ? { muestras: true } : {}), ...(porComp ? { porComponente: true } : {}) })
}))

// { nombre } — subcomponente nuevo dentro del componente
router.post('/:id/subcomponentes', h(async (req, res) => {
  await exigirSub(req)
  const c = await componentePorId(Number(req.params.id))
  if (!c) throw new HttpError(404, 'Ese componente no existe.')
  const nombre = String(req.body?.nombre ?? '').trim().replace(/\s+/g, ' ')
  if (nombre.length < 2 || nombre.length > 80) throw new HttpError(400, 'Escribe el nombre del subcomponente (2 a 80 caracteres).')
  res.status(201).json({ subcomponente: await crearSubcomponente({ componenteId: c.id, nombre }) })
}))

// { nombre?, activo? }
router.put('/subcomponentes/:id', h(async (req, res) => {
  await exigirSub(req)
  const s = await subcomponentePorId(Number(req.params.id))
  if (!s) throw new HttpError(404, 'Ese subcomponente no existe.')
  const b = req.body ?? {}
  if (b.activo !== undefined && typeof b.activo !== 'boolean') throw new HttpError(400, 'activo debe ser true o false.')
  const nombre = b.nombre !== undefined ? String(b.nombre).trim().replace(/\s+/g, ' ') : undefined
  let formatos
  const ambiental = await conAmbiental(req)
  const muestras = await conMuestras(req)
  if (b.formatos !== undefined) {
    await exigirEquipo(req)
    const porComp = await conPorComponente(req)
    const permitidos = porComp ? formatosDelComponente(await componentePorId(s.componenteId), ambiental, muestras) : formatosValidos(ambiental, muestras)
    if (!Array.isArray(b.formatos) || b.formatos.some((f) => !permitidos.includes(f))) throw new HttpError(400, porComp ? 'Ese formato no es de este componente. Migra primero el formato al componente.' : 'Formatos: alguno no existe.')
    formatos = [...new Set(b.formatos)]
    // NOVEDAD:acta-general-opcional: si se guarda sin el acta general pudiendo tenerla, se anota que se quitó (si no, volvería sola)
    if (ambiental && permitidos.includes('acta-general') && !formatos.includes('acta-general') && (await conGeneralOpcional(req))) formatos.push(SIN_ACTA_GENERAL)
  }
  if (nombre !== undefined && (nombre.length < 2 || nombre.length > 80)) throw new HttpError(400, 'Escribe el nombre del subcomponente (2 a 80 caracteres).')
  const n = await actualizarSubcomponente(s.id, { nombre, activo: b.activo, formatos })
  res.json({ subcomponente: { ...n, formatos: formatosSub(n, await componentePorId(n.componenteId), ambiental, await conPorComponente(req), muestras, ambiental && (await conGeneralOpcional(req))) } })
}))

router.post('/', h(async (req, res) => {
  res.status(201).json({ componente: await crearComponente({ nombre: nombreOk(req.body?.nombre), sigla: siglaOk(req.body?.sigla) }) })
}))

// { nombre?, sigla?, activo? } — cambiar la sigla no toca los números ya emitidos; el consecutivo sigue igual
router.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id)
  if (!(await componentePorId(id))) throw new HttpError(404, 'Ese componente no existe.')
  const b = req.body ?? {}
  if (b.activo !== undefined && typeof b.activo !== 'boolean') throw new HttpError(400, 'activo debe ser true o false.')
  // «Formatos por componente»: { formatos: [ids] } los formatos que se le migran al componente
  let formatos
  if (b.formatos !== undefined) {
    if (!(await conPorComponente(req))) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
    const validos = formatosValidos(await conAmbiental(req), await conMuestras(req))
    if (!Array.isArray(b.formatos) || b.formatos.some((f) => !validos.includes(f))) throw new HttpError(400, 'Formatos: alguno no existe.')
    formatos = [...new Set(b.formatos)]
  }
  const c = await actualizarComponente(id, { nombre: b.nombre !== undefined ? nombreOk(b.nombre) : undefined, sigla: b.sigla !== undefined ? siglaOk(b.sigla) : undefined, activo: b.activo, formatos })
  res.json({ componente: c })
}))

// { componenteId: número | null } — a qué componente pertenece esa persona
router.put('/usuario/:id', h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  if (!u) throw new HttpError(404, 'Esa persona no existe.')
  const cid = req.body?.componenteId
  if (cid !== undefined && cid !== null) {
    const c = Number.isInteger(cid) ? await componentePorId(cid) : null
    if (!c) throw new HttpError(400, 'Ese componente no existe.')
    if (!c.activo) throw new HttpError(400, 'Ese componente está desactivado.')
  }
  const patch = {}
  if (cid !== undefined) {
    patch.componenteId = cid
    // al cambiar de componente, el subcomponente de otro componente se quita
    if (u.subcomponenteId) {
      const s = await subcomponentePorId(u.subcomponenteId)
      if (!s || s.componenteId !== cid) patch.subcomponenteId = null
    }
  }
  if (req.body?.subcomponenteId !== undefined) {
    await exigirSub(req)
    const sid = req.body.subcomponenteId
    const compDe = cid !== undefined ? cid : u.componenteId
    if (sid !== null) {
      const s = Number.isInteger(sid) ? await subcomponentePorId(sid) : null
      if (!s || s.componenteId !== compDe) throw new HttpError(400, 'Ese subcomponente no es del componente de esa persona.')
      if (!s.activo) throw new HttpError(400, 'Ese subcomponente está desactivado.')
    }
    patch.subcomponenteId = sid
  }
  // { apoyo: [ids] } subcomponentes de apoyo · { lider: true|false } líder de su subcomponente principal
  if (req.body?.apoyo !== undefined) {
    await exigirEquipo(req)
    const ids = req.body.apoyo
    if (!Array.isArray(ids) || ids.some((x) => !Number.isInteger(x))) throw new HttpError(400, 'Subcomponentes de apoyo: formato no válido.')
    for (const id of ids) {
      const s = await subcomponentePorId(id)
      if (!s || !s.activo) throw new HttpError(400, 'Uno de los subcomponentes de apoyo no existe o está desactivado.')
    }
    const principal = patch.subcomponenteId !== undefined ? patch.subcomponenteId : u.subcomponenteId
    patch.apoyo = [...new Set(ids)].filter((x) => x !== principal)
  }
  if (req.body?.lider !== undefined) {
    await exigirEquipo(req)
    if (typeof req.body.lider !== 'boolean') throw new HttpError(400, 'Líder: true o false.')
    patch.lider = req.body.lider
  }
  const n = await actualizarUsuario(u.id, patch)
  res.json({ usuario: { id: n.id, componenteId: n.componenteId, subcomponenteId: n.subcomponenteId, apoyo: n.apoyo, lider: n.lider } })
}))

export default router
