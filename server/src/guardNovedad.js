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

// NOVEDAD:consola-limpia — con ella, pedir un archivo que la persona aún no tiene (su foto) responde 204 «sin contenido» en vez de 404, para que la
// consola del navegador no pinte en rojo algo normal. Solo si la petición trae «X-Sin-404: 1» (la web nueva lo manda con la novedad aprobada): una
// app vieja, que no entiende el 204, sigue recibiendo el 404 de siempre.
export const consolaLimpia = async (req) => req.headers['x-sin-404'] === '1' && (hasDevKey(req) || novedadAprobada(await readContent(), 'consola-limpia'))
export const sinArchivo = async (req, res) => ((await consolaLimpia(req)) ? res.status(204).end() : res.status(404).end())
