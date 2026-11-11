import crypto from 'node:crypto'
import { reiniciarIntentos, sumarIntento } from './intentos.js'

// Error con un mensaje que SÍ se puede mostrar al usuario. Cualquier otro error se registra en el servidor y el cliente solo recibe un mensaje genérico.
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.expose = true
    Object.assign(this, extra)
  }
}

// Clave del desarrollador (DEV_KEY, mínimo 32 caracteres, cabecera x-dev-key). Sin DEV_KEY en el entorno, nadie puede usar lo que la pide.
export const DEV_KEY_MIN = 32
export function hasDevKey(req) {
  const want = process.env.DEV_KEY
  const given = String(req.headers['x-dev-key'] ?? '')
  if (!want || want.length < DEV_KEY_MIN || !given) return false
  const a = crypto.createHash('sha256').update(want).digest()
  const b = crypto.createHash('sha256').update(given).digest()
  return crypto.timingSafeEqual(a, b)
}

// La IP de quien llama según Express (app.set('trust proxy', 1): la que puso el proxy de la plataforma). Nunca la cabecera cruda,
// que la puede escribir cualquiera.
export function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'desconocida'
}

// La web (cuando este mismo servidor la sirve, fuera de Vercel): solo lo propio, más las imágenes del mapa (https) y la ubicación.
// la validación de identidad usa WebAssembly y procesos en segundo plano (lectura del PDF, rostros, fondo): 'wasm-unsafe-eval' y blob:
const WEB_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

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
  // X-Sin-404: NOVEDAD:consola-limpia (la web nueva la manda; los clientes viejos no, y su preflight no cambia)
  allowedHeaders: ['Content-Type', 'Authorization', 'x-dev-key', 'X-Sin-404'],
  maxAge: 600,
}

// Límite de intentos por IP. Los contadores se guardan (Postgres o archivo, ver intentos.js): no se pierden al reiniciarse el servidor
// ni se cuentan aparte en cada instancia.
export function rateLimit({ name, max, windowSec }) {
  return (req, res, next) => {
    sumarIntento(`${name}|${clientIp(req)}`, windowSec)
      .then((h) => {
        if (h.cuenta > max) {
          res.set('Retry-After', String(Math.max(1, Math.ceil((h.reinicio - Date.now()) / 1000))))
          return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' })
        }
        next()
      })
      .catch(next)
  }
}

/** Solo para pruebas: vacía los contadores de intentos. */
export const reiniciarLimites = () => reiniciarIntentos()

export function checkSecrets() {
  const key = process.env.DEV_KEY || ''
  if (key.length < DEV_KEY_MIN) console.warn(`SEGURIDAD: DEV_KEY falta o tiene menos de ${DEV_KEY_MIN} caracteres; el Centro de control no podrá entrar.`)
  if ((process.env.JWT_SECRET || '').length < 32) console.warn('SEGURIDAD: JWT_SECRET falta o tiene menos de 32 caracteres; nadie podrá iniciar sesión.')
}
