// Entrada para desarrollo local (npm run dev / npm start). En Vercel el mismo `app` se sirve desde api/index.js.
import { app, ensureReady } from './app.js'

const PORT = process.env.PORT || 4000

ensureReady()
  .then(() => app.listen(PORT, () => console.log(`API escuchando en http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('No se pudo preparar el almacenamiento:', err)
    process.exit(1)
  })
