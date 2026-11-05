import { readContent } from './store.js'
import { hasDevKey, HttpError } from './security.js'

// Servicio de la app según el proveedor (Centro de control): pausa y límites del plan. Viven en el contenido (devService, devLimits),
// que el usuario no puede editar. Nada de esto se anota en lo que ve el usuario.
const MESSAGE = 'El servicio de esta aplicación está en pausa. Comunícate con tu proveedor para reactivarlo.'

export const pauseOf = (content) => ({ paused: Boolean(content?.devService?.paused), message: String(content?.devService?.message || '') })

// En pausa se deja pasar lo que necesita la pantalla de aviso (/api/config) y al propio desarrollador (con su clave).
const PAUSE_OPEN = (req) => req.path === '/api/health' || req.path.startsWith('/api/control') || (req.method === 'GET' && req.path === '/api/config')
export async function pauseGuard(req, res, next) {
  try {
    if (!req.path.startsWith('/api') || PAUSE_OPEN(req) || hasDevKey(req)) return next()
    const p = pauseOf(await readContent())
    if (!p.paused) return next()
    res.status(503).json({ error: p.message || MESSAGE, code: 'PAUSED' })
  } catch (err) {
    next(err)
  }
}

// Lo que se puede limitar por plan. Los contadores dicen cuánto hay hoy; se conectan al almacenamiento real de actas/usuarios cuando exista
// (mientras tanto cuentan 0 y los topes se guardan, pero aún no hay nada que frenar).
export const counters = { actas: async () => 0, users: async () => 0 }
export const LIMITS = [
  { key: 'actas', label: 'Actas', desc: 'Actas guardadas en la app.', noun: 'actas' },
  { key: 'users', label: 'Usuarios', desc: 'Personas con acceso a la app.', noun: 'usuarios' },
]

export async function limitsState(content) {
  const out = []
  for (const l of LIMITS) {
    const v = content?.devLimits?.[l.key]
    out.push({ key: l.key, label: l.label, desc: l.desc, value: Number.isInteger(v) ? v : null, used: await counters[l.key]() })
  }
  return out
}

/** Antes de crear algo: si el plan tiene tope y ya se llegó, se rechaza con un mensaje claro. */
export async function assertLimit(key, adding = 1) {
  const l = LIMITS.find((x) => x.key === key)
  const max = (await readContent())?.devLimits?.[key]
  if (!l || !Number.isInteger(max)) return
  const n = await counters[key]()
  if (n + adding > max) throw Object.assign(new HttpError(403, `Tu plan permite hasta ${max} ${l.noun} y ya tienes ${n}. Para ampliarlo, comunícate con tu proveedor.`), { code: 'PLAN_LIMIT' })
}

/** { paused, message } → contenido nuevo */
export function applyService(content, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.paused !== 'boolean') throw new HttpError(400, 'Servicio: indica paused (true o false).')
  const next = { ...content }
  if (input.paused) next.devService = { paused: true, message: String(input.message ?? '').trim().slice(0, 300), at: new Date().toISOString() }
  else delete next.devService
  return next
}

/** { clave: entero ≥ 0 | null } → contenido nuevo (null quita el tope) */
export function applyLimits(content, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Límites: formato no válido.')
  const cur = { ...(content?.devLimits ?? {}) }
  for (const [k, v] of Object.entries(input)) {
    if (!LIMITS.some((l) => l.key === k)) throw new HttpError(400, `Límites: "${k}" no existe.`)
    if (v === null) delete cur[k]
    else if (Number.isInteger(v) && v >= 0 && v <= 1000000) cur[k] = v
    else throw new HttpError(400, `Límites: "${k}" debe ser un número entero (o vacío para quitar el tope).`)
  }
  const next = { ...content }
  if (Object.keys(cur).length) next.devLimits = cur
  else delete next.devLimits
  return next
}

/** Estado para el Centro de control: versión y actividad. */
export async function statusOf() {
  return {
    version: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7),
    versionNote: String(process.env.VERCEL_GIT_COMMIT_MESSAGE || '').split('\n')[0].slice(0, 120),
    actas: await counters.actas(),
    users: await counters.users(),
  }
}
