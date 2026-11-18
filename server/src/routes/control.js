import { Router } from 'express'
import { catalog, mergeFlags, offState } from '../devFlags.js'
import { aplicarBase, aplicarNovedades, aplicarPermisos, estadoNovedades } from '../novedades.js'
import { applyLimits, applyService, limitsState, pauseOf, statusOf } from '../service.js'
import { hasDevKey, rateLimit } from '../security.js'
import { rondaAprobada } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { readContent, readState, writeContent } from '../store.js'
import { cifrarTexto } from '../archivos.js'
import { configCorreo, enviarCorreo } from '../correo.js'
import { HttpError } from '../security.js'

// Control del desarrollador: lo usa el Centro de control de proyectos para encender o apagar módulos y opciones de ESTA app, aprobar
// novedades, pausar el servicio y poner topes. Solo responde con la clave del desarrollador (DEV_KEY); nada queda en lo que ve el usuario.
const router = Router()
const cupoPorIp = rateLimit({ name: 'devkey', max: 60, windowSec: 900 })
router.use(
  // NOVEDAD:seguridad-ronda-1 — la clave se evalúa PRIMERO: el cupo de 60 por IP es solo para quien no trae una clave válida (las peticiones con la clave buena pasan sin tocar el contador,
  // así quien adivina la clave no puede dejar sin servicio al desarrollador desde la misma IP). Sin la novedad (y sin clave válida) el contador corre antes, como hoy.
  async (req, res, next) => {
    try {
      if (hasDevKey(req) && (await rondaAprobada())) return next() // solo con la novedad APROBADA: desaprobada, la clave válida pasa por el contador como en HEAD
      cupoPorIp(req, res, next)
    } catch (err) {
      next(err)
    }
  },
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
    res.json({ ...catalog(), project: name ?? '', off: offState(content), novedades: estadoNovedades(content), service: pauseOf(content), limits: await limitsState(content), status: await statusOf(content) })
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

// Correo de la app (modo desarrollador: 4 toques en Ajustes). La contraseña se guarda cifrada y nunca se devuelve.
router.get('/correo', async (req, res, next) => {
  try {
    const c = (await readContent()).devCorreo
    const activa = await configCorreo()
    res.json({ host: c?.host ?? '', port: c?.port ?? 587, user: c?.user ?? '', from: c?.from ?? '', tieneClave: Boolean(c?.pass), origen: activa?.origen ?? null })
  } catch (err) {
    next(err)
  }
})

router.put('/correo', change((c, req) => {
  const b = req.body ?? {}
  const host = String(b.host ?? '').trim()
  if (!host) {
    const { devCorreo: _x, ...resto } = c
    return { content: resto, body: () => ({ ok: true, borrado: true }) }
  }
  if (!/^[a-z0-9.-]{3,253}$/i.test(host)) throw new HttpError(400, 'Servidor de correo no válido.')
  const port = Number(b.port)
  if (![25, 465, 587, 2525].includes(port)) throw new HttpError(400, 'Puerto: 465, 587, 25 o 2525.')
  const pass = b.pass ? cifrarTexto(String(b.pass)) : c.devCorreo?.pass
  return { content: { ...c, devCorreo: { host, port, user: String(b.user ?? '').trim().slice(0, 200), from: String(b.from ?? '').trim().slice(0, 200), pass } }, body: () => ({ ok: true }) }
}))

router.post('/correo/prueba', async (req, res, next) => {
  try {
    const para = String(req.body?.para ?? '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) throw new HttpError(400, 'Escribe a qué correo enviar la prueba.')
    await enviarCorreo({ para, asunto: 'Prueba de correo — Secretaría de Salud', texto: 'Si recibes este mensaje, el correo de la app está bien configurado.' })
    res.json({ ok: true })
  } catch (err) {
    if (!err.expose) return next(Object.assign(new Error('No se pudo enviar: ' + String(err.message).slice(0, 200)), { status: 502, expose: true }))
    next(err)
  }
})

export default router
