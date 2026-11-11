import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import path from 'node:path'
import { DESCARGAS, NOMBRE_OK } from './descargas.js'
import configRoutes from './routes/config.js'
import controlRoutes from './routes/control.js'
import sessionRoutes from './routes/session.js'
import usuariosRoutes from './routes/usuarios.js'
import permisosRoutes from './routes/permisos.js'
import identidadRoutes from './routes/identidad.js'
import avisosRoutes from './routes/avisos.js'
import componentesRoutes from './routes/componentes.js'
import perfilRoutes from './routes/perfil.js'
import actasRoutes from './routes/actas.js'
import evidenciasRoutes from './routes/evidencias.js'
import legalRoutes from './routes/legal.js'
import misDatosRoutes from './routes/misdatos.js'
import visitasRoutes from './routes/visitas.js'
import papeleraRoutes from './routes/papelera.js'
import historialRoutes from './routes/historial.js'
import { registrarMovimientos } from './historial.js'
import { asegurarAdmin } from './auth.js'
import { ensureDatosReady } from './datos.js'
import { validarRegistro } from './novedades.js'
import { checkSecrets, confianzaProxy, corsOptions, securityHeaders } from './security.js'
import { pauseGuard } from './service.js'
import { contenidoCorto } from './novedadCache.js'
import { ensureStoreReady } from './store.js'

export const app = express()

validarRegistro() // una novedad sin guía impide arrancar
app.disable('x-powered-by')
app.set('trust proxy', confianzaProxy()) // TRUST_PROXY (por defecto 1, como siempre)
checkSecrets()
app.use(securityHeaders)
app.use(cors(corsOptions))
// la cédula en PDF y la foto llegan en el cuerpo: solo esas dos rutas aceptan hasta 6 MB; todo lo demás, 100 KB
const conArchivos = express.json({ limit: '6mb' })
const normal = express.json({ limit: '100kb' })
const grande = (req) => (req.method === 'POST' && /^\/api\/(identidad\/(cedula|foto)|evidencias)$/.test(req.path)) || (['PUT', 'POST'].includes(req.method) && /^\/api\/(actas(\/|$)|perfil\/(firma|foto)$)/.test(req.path))
app.use((req, res, next) => (grande(req) ? conArchivos : normal)(req, res, next))
app.use(pauseGuard) // app en pausa por el proveedor: todo responde 503 salvo el aviso y su control
// NOVEDAD:acceso-bloqueo-justo — antes de crear personas o cambiar contraseñas se lee lo aprobado, para que la política de clave fuerte esté al día en esta instancia
app.use(['/api/usuarios', '/api/session'], (req, res, next) => (req.method === 'GET' ? next() : contenidoCorto().then(() => next())))

app.get('/api/health', (req, res) => res.json({ ok: true }))
// Historial: cada movimiento queda registrado al terminar la respuesta (ver server/src/historial.js)
app.use('/api', registrarMovimientos)
app.use('/api/config', configRoutes)
app.use('/api/control', controlRoutes)
app.use('/api/session', sessionRoutes)
app.use('/api/usuarios', usuariosRoutes)
app.use('/api/permisos', permisosRoutes)
app.use('/api/identidad', identidadRoutes)
app.use('/api/avisos', avisosRoutes)
app.use('/api/componentes', componentesRoutes)
app.use('/api/perfil', perfilRoutes)
app.use('/api/actas', actasRoutes)
app.use('/api/evidencias', evidenciasRoutes)
app.use('/api/papelera', papeleraRoutes)
app.use('/api/historial', historialRoutes)
app.use('/api/legal', legalRoutes)
app.use('/api/mis-datos', misDatosRoutes)
app.use('/api/visitas', visitasRoutes)

// Descarga directa de la app móvil (APK) por internet: archivos de la carpeta server/descargas (o DESCARGAS_DIR). Solo .apk/.aab con nombre simple.
app.get('/descargas/:file', (req, res) => {
  const f = req.params.file
  if (!NOMBRE_OK.test(f)) return res.status(404).end()
  res.download(path.join(DESCARGAS, f), f, (err) => {
    if (err && !res.headersSent) res.status(404).end()
  })
})

app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado.' }))

// Errores: los de validación (HttpError) muestran su mensaje; cualquier otro se registra y el cliente recibe uno genérico.
app.use((err, req, res, _next) => {
  if (err?.expose) return res.status(err.status || 400).json({ error: err.message, ...(err.code ? { code: err.code } : {}) })
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido.' })
  console.error(err)
  res.status(500).json({ error: 'Error del servidor.' })
})

// Antes de atender: tablas listas y el administrador de las variables creado (solo la primera vez).
let listo = null
export function ensureReady() {
  listo ??= (async () => {
    await ensureStoreReady()
    await ensureDatosReady()
    await asegurarAdmin()
  })().catch((err) => {
    listo = null
    throw err
  })
  return listo
}
