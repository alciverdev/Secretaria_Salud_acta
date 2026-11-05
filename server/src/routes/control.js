import { Router } from 'express'
import { catalog, mergeFlags, offState } from '../devFlags.js'
import { aplicarBase, aplicarNovedades, aplicarPermisos, estadoNovedades } from '../novedades.js'
import { applyLimits, applyService, limitsState, pauseOf, statusOf } from '../service.js'
import { hasDevKey, rateLimit } from '../security.js'
import { readContent, readState, writeContent } from '../store.js'

// Control del desarrollador: lo usa el Centro de control de proyectos para encender o apagar módulos y opciones de ESTA app, aprobar
// novedades, pausar el servicio y poner topes. Solo responde con la clave del desarrollador (DEV_KEY); nada queda en lo que ve el usuario.
const router = Router()
router.use(
  rateLimit({ name: 'devkey', max: 60, windowSec: 900 }),
  (req, res, next) => (hasDevKey(req) ? next() : res.status(403).json({ error: 'Solo el desarrollador del sistema puede ver o cambiar esto.', code: 'DEV_ONLY' })),
)

// Lee el contenido, aplica el cambio, lo guarda (si algo cambió) y responde. `fn(content, req) → { content, save?, body(content) }`
const change = (fn) => async (req, res, next) => {
  try {
    const out = fn(await readContent(), req)
    if (out.save !== false) await writeContent(out.content)
    res.json(await out.body(out.content))
  } catch (err) {
    next(err)
  }
}

router.get('/', async (req, res, next) => {
  try {
    const { name, content } = await readState()
    res.json({ ...catalog(), project: name ?? '', off: offState(content), novedades: estadoNovedades(content), service: pauseOf(content), limits: await limitsState(content), status: await statusOf() })
  } catch (err) {
    next(err)
  }
})

// { modules: { clave: true|false }, settings: { id: true|false } }: false = apagado para el usuario, true = disponible
router.put('/', change((c, req) => ({ content: mergeFlags(c, req.body), body: (n) => ({ off: offState(n) }) })))

// { novedades: { id: true|false } } aprueba (true) o retira (false); { permisos: {…} } da o quita el permiso de USO; /base marca un proyecto NUEVO
// (lo que existe hoy es suyo, sin avisos de novedades).
const novedadesRoute = (aplicar) => change((c, req) => {
  const r = aplicar(c, req.body)
  return { content: r.content, save: r.changed.length > 0, body: (n) => ({ novedades: estadoNovedades(n), changed: r.changed }) }
})
router.put('/novedades', novedadesRoute((c, b) => aplicarNovedades(c, b?.novedades)))
router.put('/permisos', novedadesRoute((c, b) => aplicarPermisos(c, b?.permisos)))
router.put('/base', novedadesRoute((c) => aplicarBase(c)))

// { paused: true|false, message }: pausa (o reactiva) la app. En pausa, todo responde 503 salvo este control.
router.put('/service', change((c, req) => ({ content: applyService(c, req.body), body: (n) => ({ service: pauseOf(n) }) })))

// { limits: { clave: número | null } }: topes del plan. null quita el tope.
router.put('/limits', change((c, req) => ({ content: applyLimits(c, req.body?.limits), body: async (n) => ({ limits: await limitsState(n) }) })))

export default router
