import crypto from 'node:crypto'
import { CSP_ESTRICTA } from '../../shared/seguridad.js'
import { reiniciarIntentos, sumarIntento } from './intentos.js'
import { novedadActiva } from './novedadCache.js'
import net from 'node:net'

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

// «trust proxy»: cuántos proxies hay delante del servidor. Variable TRUST_PROXY: sin ella vale 1 (un proxy, como en Vercel y la mayoría de hostings);
// '0' o 'false' = sin proxy (el servidor recibe a la gente directo: así nadie puede inventar su IP con X-Forwarded-For); un número = saltos de proxy;
// o una lista separada por comas de IP/rangos de proxies de confianza (por ejemplo 'loopback, 10.0.0.0/8').
const PALABRAS_PROXY = new Set(['loopback', 'linklocal', 'uniquelocal'])
function proxyValido(x) {
  if (PALABRAS_PROXY.has(x)) return true
  const [ip, pref, ...resto] = x.split('/')
  const v = net.isIP(ip)
  if (!v || resto.length) return false
  if (pref === undefined) return true
  return /^[0-9]{1,3}$/.test(pref) && Number(pref) <= (v === 4 ? 32 : 128)
}
// Nunca lanza: un valor que no se entiende deja el valor de siempre (1) y avisa en una línea.
export function confianzaProxy(valor = process.env.TRUST_PROXY) {
  const v = String(valor ?? '').trim()
  if (!v) return 1
  if (/^(0|false|no)$/i.test(v)) return false
  if (/^[0-9]+$/.test(v)) return Number(v)
  const lista = v.split(',').map((s) => s.trim().toLowerCase())
  if (lista.every((x) => x && proxyValido(x))) return lista.join(',')
  console.warn(`TRUST_PROXY «${v.slice(0, 60)}» no es válido (usa un número, 0/false, o una lista de IP/rangos/loopback/linklocal/uniquelocal): se usa 1.`)
  return 1
}

// La IP de quien llama según Express (app.set('trust proxy', confianzaProxy()): la que puso el proxy de la plataforma). Nunca la cabecera cruda,
// que la puede escribir cualquiera.
export function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'desconocida'
}

/**
 * NOVEDAD:seguridad-ronda-1 — la «red» de una dirección para contar intentos: IPv4 (y IPv4 escrita como ::ffff:a.b.c.d) por dirección; IPv6 por su red /64 en forma canónica
 * (los primeros 64 bits, en minúsculas y sin ceros de sobra), porque cada conexión IPv6 recibe una dirección distinta dentro de su /64.
 */
export function redDe(ip) {
  let s = String(ip ?? '').split('%')[0].toLowerCase()
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s)
  if (mapeada) s = mapeada[1]
  if (net.isIPv4(s) || !net.isIPv6(s)) return s
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (v4) s = s.slice(0, v4.index) + ((Number(v4[1]) << 8) | Number(v4[2])).toString(16) + ':' + ((Number(v4[3]) << 8) | Number(v4[4])).toString(16)
  const [a, b] = s.split('::')
  const cabeza = a ? a.split(':') : []
  const cola = b ? b.split(':') : []
  const grupos = s.includes('::') ? [...cabeza, ...Array(Math.max(0, 8 - cabeza.length - cola.length)).fill('0'), ...cola] : cabeza
  return `${grupos.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':')}::/64`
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
  if (esApi) {
    res.set('Cache-Control', 'no-store')
    return next()
  }
  // NOVEDAD:csp-estricta — con ella, la web recibe ADEMÁS la política estricta en modo «solo avisar» (Report-Only: no bloquea nada). La real de arriba no cambia.
  novedadActiva('csp-estricta').then((si) => {
    if (si) res.set('Content-Security-Policy-Report-Only', CSP_ESTRICTA)
    next()
  })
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
// `origen` (opcional): función (req) → texto o promesa con lo que identifica a quien llama (por defecto, su IP). NOVEDAD:seguridad-ronda-1: el ingreso lo usa para agrupar IPv6 por /64.
export function rateLimit({ name, max, windowSec, origen }) {
  return (req, res, next) => {
    Promise.resolve(origen ? origen(req) : clientIp(req))
      .then((quien) => sumarIntento(`${name}|${quien}`, windowSec))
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
