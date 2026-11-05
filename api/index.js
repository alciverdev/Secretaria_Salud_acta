// Adaptador serverless para Vercel: reutiliza la misma app de Express que corre en local (server/src/app.js).
// vercel.json reescribe /api/* hacia esta función conservando la ruta original.
import { app, ensureReady } from '../server/src/app.js'

export default async function handler(req, res) {
  await ensureReady()
  return app(req, res)
}
