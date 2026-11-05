// Entrada para correr en cualquier servidor (npm start / Docker / VPS) y en desarrollo. Con la web construida (dist/) sirve la web y la API juntas,
// así un solo proceso basta en Hostinger, AWS o donde sea. En Vercel no se usa: la web la sirve la plataforma y la API sale de api/index.js.
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, ensureReady } from './app.js'

const PORT = process.env.PORT || 4000
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist')

if (fs.existsSync(path.join(dist, 'index.html'))) {
  // la app móvil pide los modelos de la validación de identidad desde su propio origen
  app.use('/modelos', (req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=604800' })
    next()
  })
  app.use(express.static(dist, { index: false, maxAge: '1h' }))
  app.get(/^\/(?!api\/|descargas\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

ensureReady()
  .then(() => app.listen(PORT, () => console.log(`Escuchando en http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('No se pudo preparar el almacenamiento:', err)
    process.exit(1)
  })
