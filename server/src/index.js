// Entrada para correr en cualquier servidor (npm start / Docker / VPS) y en desarrollo. Con la web construida (dist/) sirve la web y la API juntas,
// así un solo proceso basta en Hostinger, AWS o donde sea. En Vercel no se usa: la web la sirve la plataforma y la API sale de api/index.js.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, ensureReady } from './app.js'
import { montarWeb } from './web.js'

const PORT = process.env.PORT || 4000
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist')

if (fs.existsSync(path.join(dist, 'index.html'))) {
  montarWeb(app, dist)
}

ensureReady()
  .then(() => app.listen(PORT, () => console.log(`Escuchando en http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('No se pudo preparar el almacenamiento:', err)
    process.exit(1)
  })
