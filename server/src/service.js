import { novedadAprobada } from '../../shared/control.js'
import { configCorreo } from './correo.js'
import { contarActas, contarUsuariosActivos, resumenActas } from './datos.js'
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

// Lo que se puede limitar por plan. Los contadores dicen cuánto hay hoy. Las actas cuentan 0 salvo con «Estado de la app en el Centro»
// aprobada (interna), que cuenta las reales.
export const counters = { actas: async () => (novedadAprobada(await readContent(), 'centro-estado-app') ? contarActas() : 0), users: contarUsuariosActivos }
export const LIMITS = [
  { key: 'actas', label: 'Actas', desc: 'Actas guardadas en la app.', noun: 'actas' },
  { key: 'users', label: 'Usuarios', desc: 'Personas activas con acceso a la app (incluye al administrador).', noun: 'usuarios activos' },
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

const inicioDeMesCO = () => {
  const [a, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit' }).format(new Date()).split('-')
  return new Date(`${a}-${m}-01T00:00:00-05:00`).toISOString()
}
const fechaCorta = (iso) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/**
 * Estado para el Centro de control: versión y actividad. Con «Estado de la app en el Centro» (interna) va además el tablero propio de
 * esta app (status.panel): cómo llamarla, qué se pausa y sus cifras, para que el Centro no la muestre como una tienda.
 */
export async function statusOf(content = {}) {
  const base = {
    version: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7),
    versionNote: String(process.env.VERCEL_GIT_COMMIT_MESSAGE || '').split('\n')[0].slice(0, 120),
    actas: await counters.actas(),
    users: await counters.users(),
  }
  if (!novedadAprobada(content, 'centro-estado-app')) return base
  const r = await resumenActas(inicioDeMesCO())
  const correo = Boolean(await configCorreo())
  return {
    ...base,
    staff: base.users,
    mailReady: correo,
    panel: {
      noun: 'app',
      scope: 'la web y la app del celular',
      cards: [
        { value: r.finalizadasMes, label: 'actas finalizadas este mes' },
        { value: r.borradores, label: 'borradores abiertos' },
        { value: r.visitasMes, label: 'visitas este mes' },
        { value: base.users, label: 'personas activas' },
      ],
      facts: [
        { label: 'Última acta', value: r.ultima ? `${r.ultima.numero} · ${fechaCorta(r.ultima.en)}` : 'Todavía no hay actas finalizadas' },
        { label: 'Correo de la app', value: correo ? 'Listo para enviar' : 'Sin configurar', tone: correo ? 'ok' : 'warn' },
        { label: 'Actas en total', value: String(base.actas) },
      ],
    },
  }
}
