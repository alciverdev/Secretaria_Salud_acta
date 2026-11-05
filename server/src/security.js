import crypto from 'node:crypto'

// Error con un mensaje que SÍ se puede mostrar al usuario. Cualquier otro error se registra en el servidor y el cliente solo recibe un mensaje genérico.
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.expose = true
    Object.assign(this, extra)
  }
}

// Clave del desarrollador (DEV_KEY, mínimo 16 caracteres, cabecera x-dev-key). Sin DEV_KEY en el entorno, nadie puede usar lo que la pide.
export function hasDevKey(req) {
  const want = process.env.DEV_KEY
  const given = String(req.headers['x-dev-key'] ?? '')
  if (!want || want.length < 16 || !given) return false
  const a = crypto.createHash('sha256').update(want).digest()
  const b = crypto.createHash('sha256').update(given).digest()
  return crypto.timingSafeEqual(a, b)
}

export function clientIp(req) {
  const vercel = String(req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim()
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
  return vercel || xff || req.socket?.remoteAddress || 'desconocida'
}

// La web (cuando este mismo servidor la sirve, fuera de Vercel): solo lo propio, más las imágenes del mapa (https) y la ubicación.
// la validación de identidad usa WebAssembly y procesos en segundo plano (lectura del PDF, rostros, fondo): 'wasm-unsafe-eval' y blob:
const WEB_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

export function securityHeaders(req, res, next) {
  res.removeHeader('X-Powered-By')
  const esApi = req.path.startsWith('/api') || req.path.startsWith('/descargas')
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': esApi ? 'no-referrer' : 'strict-origin-when-cross-origin',
    'Cross-Origin-Resource-Policy': 'cross-origin', // la app móvil (Capacitor) llama desde otro origen
    'Content-Security-Policy': esApi ? "default-src 'none'; frame-ancestors 'none'" : WEB_CSP,
    'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  })
  // las respuestas de la API nunca se guardan; la web sí (los archivos llevan huella en el nombre)
  if (esApi) res.set('Cache-Control', 'no-store')
  next()
}

// Orígenes que pueden llamar a la API desde el navegador. ALLOWED_ORIGINS (separados por comas) suma los propios.
// Capacitor usa https://localhost (Android) y capacitor://localhost (iOS).
const BASE_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://localhost', 'capacitor://localhost', 'http://localhost']
const allowed = () => new Set([...BASE_ORIGINS, ...String(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)])
export const corsOptions = {
  origin(origin, cb) {
    cb(null, !origin || allowed().has(origin))
  },
  methods: ['GET', 'PUT', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-dev-key'],
  maxAge: 600,
}

// Límite de intentos en memoria (por IP). En un despliegue con varias instancias cada una cuenta aparte; la clave larga es la defensa real.
const hits = new Map()
export function rateLimit({ name, max, windowSec }) {
  return (req, res, next) => {
    const now = Date.now()
    const key = `${name}|${clientIp(req)}`
    let h = hits.get(key)
    if (!h || h.reset <= now) h = { count: 0, reset: now + windowSec * 1000 }
    h.count += 1
    hits.set(key, h)
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
    if (h.count > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)))
      return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' })
    }
    next()
  }
}

/** Solo para pruebas: vacía los contadores de intentos. */
export const reiniciarLimites = () => hits.clear()

export function checkSecrets() {
  const key = process.env.DEV_KEY || ''
  if (key.length < 16) console.warn('SEGURIDAD: DEV_KEY falta o tiene menos de 16 caracteres; el Centro de control no podrá entrar.')
  if ((process.env.JWT_SECRET || '').length < 32) console.warn('SEGURIDAD: JWT_SECRET falta o tiene menos de 32 caracteres; nadie podrá iniciar sesión.')
}
