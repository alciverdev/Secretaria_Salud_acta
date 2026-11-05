import { moduloEncendido, novedadAprobada } from '../../shared/control.js'
import { hasDevKey } from './security.js'
import { readContent } from './store.js'

// Lo que no está aprobado (o está apagado) se rechaza igual que si no existiera. El desarrollador, con su clave, puede probarlo siempre.

export const requireNovedad = (id) => async (req, res, next) => {
  try {
    if (hasDevKey(req) || novedadAprobada(await readContent(), id)) return next()
    res.status(403).json({ error: 'Esta opción no está disponible.', code: 'NOVELTY_PENDING' })
  } catch (err) {
    next(err)
  }
}

export const requireModulo = (key) => async (req, res, next) => {
  try {
    if (hasDevKey(req) || moduloEncendido(await readContent(), key)) return next()
    res.status(403).json({ error: 'Esta opción no está disponible.', code: 'MODULE_OFF' })
  } catch (err) {
    next(err)
  }
}
