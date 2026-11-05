import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import configRoutes from './routes/config.js'
import controlRoutes from './routes/control.js'
import { validarRegistro } from './novedades.js'
import { checkSecrets, corsOptions, securityHeaders } from './security.js'
import { pauseGuard } from './service.js'
import { ensureStoreReady } from './store.js'

export const app = express()

validarRegistro() // una novedad sin guía impide arrancar
app.disable('x-powered-by')
app.set('trust proxy', 1)
checkSecrets()
app.use(securityHeaders)
app.use(cors(corsOptions))
app.use(express.json({ limit: '100kb' }))
app.use(pauseGuard) // app en pausa por el proveedor: todo responde 503 salvo el aviso y su control

app.get('/api/health', (req, res) => res.json({ ok: true }))
app.use('/api/config', configRoutes)
app.use('/api/control', controlRoutes)

// Descarga directa de la app móvil (APK) por internet: archivos de la carpeta server/descargas (o DESCARGAS_DIR). Solo .apk/.aab con nombre simple.
const DESCARGAS = process.env.DESCARGAS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'descargas')
app.get('/descargas/:file', (req, res) => {
  const f = req.params.file
  if (!/^[A-Za-z0-9._-]{1,120}\.(apk|aab)$/.test(f)) return res.status(404).end()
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

export { ensureStoreReady as ensureReady }
