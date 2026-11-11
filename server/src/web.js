// La web construida (dist/) servida por Express. Aparte de index.js para poder probarla. Solo corre donde la app la sirve el propio servidor
// (npm start / Docker / VPS); en Vercel la sirve la plataforma (ver vercel.json).
import express from 'express'
import path from 'node:path'
import { novedadAprobada } from '../../shared/control.js'
import { readContent, versionContenido } from './store.js'

// se recuerda 5 s (y se vuelve a mirar al guardar algo en el Centro); si leerlo falla, la web sigue como hoy (sin la novedad)
let recuerdo = { v: false, t: 0, ver: -1 }
const limpia = async () => {
  try {
    if (recuerdo.ver === versionContenido() && Date.now() - recuerdo.t < 5000) return recuerdo.v
    const ver = versionContenido()
    const v = novedadAprobada(await readContent(), 'consola-limpia')
    recuerdo = { v, t: Date.now(), ver }
    return v
  } catch {
    return false
  }
}

export function montarWeb(app, dist) {
  // la app móvil pide los modelos de la validación de identidad desde su propio origen
  app.use('/modelos', (req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=604800' })
    next()
  })
  // NOVEDAD:consola-limpia: anota si está aprobada para esta petición
  app.use(async (req, res, next) => {
    if (await limpia()) req.consolaLimpia = true
    next()
  })
  app.use(
    express.static(dist, {
      index: false,
      maxAge: '1h',
      // NOVEDAD:consola-limpia: los archivos con huella de /assets no cambian nunca (immutable); la caché sigue como siempre sin la novedad.
      setHeaders: (res, file) => {
        if (res.req?.consolaLimpia && /[\\/]assets[\\/]/.test(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable')
      },
    }),
  )
  app.get(/^\/(?!api\/|descargas\/).*/, (req, res) => {
    // NOVEDAD:consola-limpia: un archivo de /assets que ya no existe (de un despliegue anterior) es un 404 de verdad, no la página de inicio
    // en HTML (el navegador lo rechazaba como hoja de estilos o script); y la página de inicio nunca se guarda para no pedir huellas viejas.
    if (req.consolaLimpia) {
      if (req.path.startsWith('/assets/')) return res.status(404).type('text/plain').send('No encontrado')
      res.set('Cache-Control', 'no-cache')
    }
    res.sendFile(path.join(dist, 'index.html'))
  })
}
