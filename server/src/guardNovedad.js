import { moduloEncendido, novedadAprobada } from '../../shared/control.js'
import { tiene } from '../../shared/visitas.js'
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

/**
 * «Permiso para usar cada módulo»: con la novedad aprobada, la persona necesita el permiso del módulo (lo da el administrador en Permisos).
 * Va después de requireAuth.
 */
export const requireUso = (perm) => async (req, res, next) => {
  try {
    if (hasDevKey(req) || !novedadAprobada(await readContent(), 'permisos-por-modulo') || tiene(req.user, perm)) return next()
    res.status(403).json({ error: 'No tienes permiso para usar esta parte de la app. Pídeselo al administrador.', code: 'SIN_PERMISO' })
  } catch (err) {
    next(err)
  }
}
