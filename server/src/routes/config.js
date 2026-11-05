import { Router } from 'express'
import { publicContent } from '../../../shared/control.js'
import { ultimoApk } from '../descargas.js'
import { readState } from '../store.js'

// Lo que la app necesita al arrancar: nombre y estado del control (módulos, opciones, novedades aprobadas, pausa). Público y de solo lectura;
// nunca incluye topes ni nada más del contenido.
const router = Router()
router.get('/', async (req, res, next) => {
  try {
    const { name, content } = await readState()
    res.json({ name, content: publicContent(content), apk: ultimoApk() })
  } catch (err) {
    next(err)
  }
})
export default router
