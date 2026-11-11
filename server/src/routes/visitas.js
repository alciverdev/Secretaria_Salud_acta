import { Router } from 'express'
import { novedadAprobada } from '../../../shared/control.js'
import { ESTABLECIMIENTOS, TIPOS_VISITA, tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad, requirePerm } from '../auth.js'
import { formulario, nombreDe } from '../../../shared/formularios/index.js'
import { NOMBRES_MUNICIPIOS } from '../../../shared/municipios.js'
import { actasDeVisita, crearVisita, listarActas, listarEvidencias, listarUsuarios, listarVisitas, usuarioPorId, visitaPorId } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { HttpError, hasDevKey, rateLimit } from '../security.js'
import { alcance, equipoActivo, subsDe, veActa, veActasDeTodos } from '../acceso.js'
import { readContent } from '../store.js'
import { datosValidados } from '../datosActa.js'

// Visitas en terreno: la persona marca dónde está y qué hizo; nombre, fecha y hora las pone el servidor.
// Cada quien ve las suyas; con la novedad «Ver las visitas del equipo» y el permiso visitas.ver, las de todos.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('visitas-mapa'), requireModulo('visitas'), requireAuth, requireIdentidad)

const numero = (v, min, max, que) => {
  const n = Number(v)
  if (v === null || v === '' || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${que} no es válida.`)
  return n
}

router.post('/', requirePerm('visitas.registrar'), rateLimit({ name: 'visita', max: 120, windowSec: 3600 }), h(async (req, res) => {
  // «Visitas solo de consulta»: las visitas se marcan al crear el acta
  if (!hasDevKey(req) && novedadAprobada(await readContent(), 'visitas-solo-consulta')) throw new HttpError(403, 'Las visitas se marcan al crear el acta.', { code: 'SOLO_CONSULTA' })
  const b = req.body ?? {}
  const tipo = String(b.tipo ?? '')
  if (!TIPOS_VISITA.some((t) => t.id === tipo)) throw new HttpError(400, 'Elige el tipo de visita.')
  const establecimiento = b.establecimiento ? String(b.establecimiento) : null
  if (establecimiento && !ESTABLECIMIENTOS.some((t) => t.id === establecimiento)) throw new HttpError(400, 'Ese tipo de establecimiento no existe.')
  // «Mapa de visitas: alfileres, municipio…»: el municipio del Cesar donde se hizo la visita
  const conMunicipio = novedadAprobada(await readContent(), 'visitas-mejoras')
  const municipio = conMunicipio ? String(b.municipio ?? '') : null
  if (conMunicipio && !NOMBRES_MUNICIPIOS.includes(municipio)) throw new HttpError(400, 'Elige el municipio de la visita.')
  const v = await crearVisita({
    municipio,
    userId: req.user.id,
    nombre: req.user.nombre,
    tipo,
    establecimiento,
    nota: String(b.nota ?? '').trim().slice(0, 300),
    lat: numero(b.lat, -90, 90, 'La latitud'),
    lng: numero(b.lng, -180, 180, 'La longitud'),
    precision: b.precision == null ? null : Math.round(numero(b.precision, 0, 100000, 'La precisión')),
  })
  res.status(201).json({ visita: v })
}))

// ?todos=1&usuario=<id>&tipo=<id>&desde=<ISO>
router.get('/', h(async (req, res) => {
  let puedeTodos = novedadAprobada(await readContent(), 'visitas-ver-equipo') && tiene(req.user, 'visitas.ver')
  // «Equipo por subcomponente»: «de todos» es de su subcomponente (el líder, el principal; con el permiso, todos los suyos)
  let quienes = null
  // «Administradores de componente»: las visitas de todas las personas de sus componentes
  const alcComp = await alcance(req, 'visitas.ver')
  if (alcComp.comps?.size) {
    puedeTodos = true
    quienes = new Set((await listarUsuarios()).filter((u) => alcComp.comps.has(u.componenteId)).map((u) => u.id))
  } else if (!tiene(req.user, 'usuarios.admin') && (await equipoActivo(req))) {
    const alc = await alcance(req, 'visitas.ver')
    puedeTodos = alc.subs.size > 0
    quienes = new Set((await listarUsuarios()).filter((u) => subsDe(u).some((x) => alc.subs.has(x))).map((u) => u.id))
  }
  if (!puedeTodos && !tiene(req.user, 'visitas.registrar')) throw new HttpError(403, 'No tienes permiso para esto.')
  const todos = puedeTodos && req.query.todos === '1'
  const usuario = Number(req.query.usuario)
  const desde = req.query.desde && !Number.isNaN(Date.parse(String(req.query.desde))) ? new Date(String(req.query.desde)).toISOString() : undefined
  const visitas = await listarVisitas({
    userId: todos ? (Number.isInteger(usuario) && usuario > 0 ? usuario : undefined) : req.user.id,
    tipo: TIPOS_VISITA.some((t) => t.id === req.query.tipo) ? String(req.query.tipo) : undefined,
    desde,
  })
  const lista = quienes && todos ? visitas.filter((x) => x.userId === req.user.id || quienes.has(x.userId)) : visitas
  // «Visitas con el establecimiento»: el nombre del establecimiento visitado (de las actas hechas en esa visita)
  if (novedadAprobada(await readContent(), 'visitas-establecimiento') || hasDevKey(req)) {
    const ids = new Set(lista.map((x) => x.id))
    const tol = await datosValidados() // NOVEDAD:actas-datos-validados
    const nombres = new Map()
    for (const a of await listarActas()) if (a.visitaId && ids.has(a.visitaId)) {
      const n = nombreDe(formulario(a.tipo), a.datos, tol)
      if (n && !nombres.get(a.visitaId)?.includes(n)) nombres.set(a.visitaId, [...(nombres.get(a.visitaId) ?? []), n])
    }
    for (const x of lista) x.lugar = (nombres.get(x.id) ?? []).join(' · ') || null
  }
  res.json({ visitas: lista, todos, puedeTodos })
}))

// «Evidencias de las visitas»: las actas hechas en esa visita y sus fotos (solo las que quien pregunta puede ver)
router.get('/:id/info', h(async (req, res) => {
  const c = await readContent()
  if (!novedadAprobada(c, 'evidencias')) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
  const vi = await visitaPorId(Number(req.params.id))
  if (!vi) throw new HttpError(404, 'Esa visita no existe.')
  // seguridad: la visita de otro solo dentro de su alcance (administrador de componente: sus componentes; equipo: sus subcomponentes)
  if (vi.userId !== req.user.id && !tiene(req.user, 'usuarios.admin')) {
    const supervisa = novedadAprobada(c, 'visitas-ver-equipo') && tiene(req.user, 'visitas.ver')
    const alc = await alcance(req, 'visitas.ver', { global: supervisa })
    const autor = await usuarioPorId(vi.userId)
    const ve = alc.todas || Boolean(autor && alc.comps?.has(autor.componenteId)) || Boolean(autor && subsDe(autor).some((s) => alc.subs.has(s)))
    if (!ve) throw new HttpError(404, 'Esa visita no existe.')
  }
  // las actas de la visita y sus fotos: solo las que también podría abrir en Actas o Evidencias
  const alcEvid = await alcance(req, 'evidencias.todas', { global: tiene(req.user, 'evidencias.todas') })
  const alcActas = await alcance(req, 'actas.todas', { global: await veActasDeTodos(req) })
  const tol = await datosValidados() // NOVEDAD:actas-datos-validados
  const actas = (await actasDeVisita(vi.id)).filter((a) => a.userId === req.user.id || veActa(alcEvid, req.user, a) || veActa(alcActas, req.user, a))
  const fotos = await listarEvidencias(actas.map((a) => a.id))
  res.json({
    visita: vi,
    actas: actas.map((a) => ({ id: a.id, numero: a.numero, estado: a.estado, formulario: formulario(a.tipo)?.corto ?? a.tipo, establecimiento: nombreDe(formulario(a.tipo), a.datos, tol), evidencias: fotos.filter((e) => e.actaId === a.id) })),
  })
}))

export default router
