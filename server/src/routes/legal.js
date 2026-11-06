import crypto from 'node:crypto'
import { Router } from 'express'
import { novedadAprobada, opcionVisible } from '../../../shared/control.js'
import { CORREO_OK } from '../../../shared/identidad.js'
import { ENTIDAD_CAMPOS, entidadDe } from '../../../shared/legal.js'
import { requireAuth, requirePerm } from '../auth.js'
import { darDeBaja, estaDeBaja } from '../datos.js'
import { requireNovedad } from '../guardNovedad.js'
import { HttpError, hasDevKey, rateLimit } from '../security.js'
import { readContent, writeContent } from '../store.js'

// Cumplimiento legal:
//   GET  /api/legal              (público) los datos de la entidad para las páginas legales («Datos de la entidad»)
//   PUT  /api/legal/entidad      el administrador los guarda (Ajustes → Datos de la entidad)
//   GET  /api/legal/baja?t=…     (público) para la página «No quiero recibir más correos»
//   POST /api/legal/baja?t=…     (público) la baja con un clic; también la usan los programas de correo (List-Unsubscribe-Post)
// La baja funciona siempre: un enlace que ya salió en un correo debe seguir sirviendo.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

router.get('/', h(async (req, res) => {
  const c = await readContent()
  res.set('Cache-Control', 'no-store').json({ entidad: entidadDe(novedadAprobada(c, 'legal-datos-entidad') ? c : {}) })
}))

router.put('/entidad', requireNovedad('legal-datos-entidad'), requireAuth, requirePerm('usuarios.admin'), h(async (req, res) => {
  const c = await readContent()
  if (!hasDevKey(req) && !opcionVisible(c, 'entidad')) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'SETTING_OFF' })
  const b = req.body ?? {}
  const entidad = {}
  for (const campo of ENTIDAD_CAMPOS) {
    const v = String(b[campo.id] ?? '').trim().replace(/\s+/g, ' ')
    if (v.length > campo.max) throw new HttpError(400, `${campo.etiqueta}: máximo ${campo.max} caracteres.`)
    if (v && campo.tipo === 'correo' && !CORREO_OK.test(v)) throw new HttpError(400, 'Escribe un correo válido.')
    if (v && campo.tipo === 'url' && !/^https?:\/\/\S+$/i.test(v)) throw new HttpError(400, 'La página web debe empezar por https://')
    if (v) entidad[campo.id] = v
  }
  await writeContent({ ...(await readContent()), entidad })
  res.json({ entidad: entidadDe({ entidad }) })
}))

// ---------- baja de correos: el enlace lleva el correo y una firma (no se puede dar de baja a otro) ----------
// sin un secreto de verdad la firma no protege nada: se rechaza (igual que las sesiones sin JWT_SECRET)
const secreto = () => {
  const s = process.env.JWT_SECRET || process.env.ARCHIVOS_KEY || ''
  if (s.length < 32) throw new HttpError(503, 'Falta configurar JWT_SECRET (mínimo 32 caracteres) en las variables del servidor.', { code: 'NO_SECRET' })
  return s
}
const firmaBaja = (correo) => crypto.createHmac('sha256', secreto()).update(`baja:${correo.toLowerCase()}`).digest('base64url').slice(0, 32)
export const tokenBaja = (correo) => `${Buffer.from(correo.toLowerCase()).toString('base64url')}.${firmaBaja(correo)}`
function correoDe(t) {
  const [a, f] = String(t ?? '').split('.')
  const correo = a ? Buffer.from(a, 'base64url').toString('utf8') : ''
  if (!CORREO_OK.test(correo) || !f || f.length !== 32) return null
  return crypto.timingSafeEqual(Buffer.from(f), Buffer.from(firmaBaja(correo))) ? correo : null
}
/** a****@correo.co (no se muestra completo a quien abra el enlace) */
const tapar = (c) => c.replace(/^(.)([^@]*)(@.*)$/, (_, a, b, d) => a + '*'.repeat(Math.min(Math.max(b.length, 1), 6)) + d)

router.get('/baja', h(async (req, res) => {
  const correo = correoDe(req.query.t)
  if (!correo) throw new HttpError(400, 'El enlace no es válido. Cópialo completo desde el correo.')
  res.set('Cache-Control', 'no-store').json({ correo: tapar(correo), deBaja: await estaDeBaja(correo) })
}))

router.post('/baja', rateLimit({ name: 'baja', max: 60, windowSec: 3600 }), h(async (req, res) => {
  const correo = correoDe(req.query.t ?? req.body?.t)
  if (!correo) throw new HttpError(400, 'El enlace no es válido. Cópialo completo desde el correo.')
  await darDeBaja(correo)
  res.json({ ok: true, correo: tapar(correo) })
}))

export default router
