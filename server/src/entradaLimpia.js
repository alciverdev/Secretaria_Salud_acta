import { novedadActiva } from './novedadCache.js'

// NOVEDAD:entrada-sin-nulos — la base de datos no admite el carácter nulo y respondía 500. Con la novedad se rechaza antes de llegar a ninguna
// ruta. Solo se rechaza el nulo: lo muy anidado pero válido pasa. Sin la novedad todo sigue como antes.
export const ID_SIN_NULOS = 'entrada-sin-nulos'

/** ¿Trae un carácter nulo (en un texto o en el nombre de un campo)? Sin recursión: no desborda la pila; lo acota el tope del cuerpo. */
export function textoNoValido(raiz) {
  const pila = [raiz]
  while (pila.length) {
    const v = pila.pop()
    if (typeof v === 'string') {
      if (v.includes('\u0000')) return true
      continue
    }
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) continue
    for (const k of Object.keys(v)) {
      if (k.includes('\u0000')) return true
      pila.push(v[k])
    }
  }
  return false
}

// los parámetros de la ruta todavía no existen aquí: llegan en la dirección, donde el nulo se escribe %00
export function entradaSinNulos(req, res, next) {
  if (!req.path.includes('%00') && !textoNoValido(req.query) && !textoNoValido(req.body)) return next()
  // novedadActiva nunca lanza: ante un error es «no» y la petición sigue como antes
  novedadActiva(ID_SIN_NULOS).then((si) => (si ? res.status(400).json({ error: 'Texto no válido', code: 'TEXTO_INVALIDO' }) : next()))
}
