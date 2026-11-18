import { novedadAprobada } from '../../shared/control.js'
import { hasDevKey } from './security.js'
import { readContent } from './store.js'
import { contenidoCorto } from './novedadCache.js'

// NOVEDAD:seguridad-ronda-1 — endurecimientos de seguridad sin pantalla (sesión, identidad, montos de la lista, borrado de datos, PDF de actas).
// Sin la novedad aprobada el servidor se comporta exactamente como antes; con ella (o con la clave del desarrollador) se aplican.
export const RONDA_1 = 'seguridad-ronda-1'
// UNA sola decisión por petición: la primera que se pide queda recordada en la propia petición (así el token, la sesión, la revocación y cada ruta usan la misma).
// `corta`: se mira lo aprobado con la lectura corta compartida (5 s, falla «sin la novedad»); lo usa la autenticación, que corre en cada petición.
const DECISION = Symbol('rondaActiva')
export function rondaActiva(req, { corta = false } = {}) {
  const memo = req && typeof req === 'object'
  if (memo && req[DECISION]) return req[DECISION]
  const p = (async () => {
    if (hasDevKey(req)) return true
    if (corta) {
      const c = await contenidoCorto()
      return c ? novedadAprobada(c, RONDA_1) : false
    }
    return novedadAprobada(await readContent(), RONDA_1)
  })()
  if (memo) {
    req[DECISION] = p
    p.catch(() => {
      if (req[DECISION] === p) delete req[DECISION]
    })
  }
  return p
}

/** ¿La novedad está APROBADA en el Centro? (sin contar la clave del desarrollador: para quien debe comportarse como HEAD con la novedad desaprobada aunque traiga una clave válida). */
export const rondaAprobada = async () => novedadAprobada(await readContent(), RONDA_1)

/**
 * La aprobación EFECTIVA: solo cuenta la novedad APROBADA en el Centro; una clave de desarrollador válida NO la enciende (como en /api/control). La usa Actas: con la ronda desaprobada y
 * la clave válida, Actas se comporta exactamente como antes. Una decisión por petición.
 */
const EFECTIVA = Symbol('rondaEfectiva')
export function rondaEfectiva(req) {
  if (req && typeof req === 'object') {
    if (!req[EFECTIVA]) {
      const p = rondaAprobada()
      req[EFECTIVA] = p
      p.catch(() => {
        if (req[EFECTIVA] === p) delete req[EFECTIVA]
      })
    }
    return req[EFECTIVA]
  }
  return rondaAprobada()
}
export const siRondaEfectiva = (mw) => async (req, res, next) => {
  try {
    if (await rondaEfectiva(req)) return mw(req, res, next)
    next()
  } catch (err) {
    next(err)
  }
}

/** Envuelve un middleware para que solo actúe con la novedad aprobada; sin ella deja pasar la petición como siempre. */
export const siRonda = (mw) => async (req, res, next) => {
  try {
    if (await rondaActiva(req)) return mw(req, res, next)
    next()
  } catch (err) {
    next(err)
  }
}

// Topes del PDF del acta (solo al GUARDAR o finalizar con la novedad; lo ya guardado se sigue generando).
export const FIRMA_LADO_MAX = 1200 // las firmas de la app salen de hasta 1200 px de lado
export const FIRMAS_MAX_POR_ACTA = 40
export const FIRMAS_PIXELES_MAX = 20_000_000 // suma de píxeles de todas las firmas de un acta
export const TEXTO_MAX = 5000 // caracteres de un campo de texto libre
export const CELDA_MAX = 2000 // caracteres de una celda de tabla
export const PALABRA_MAX = 60 // en el PDF, una palabra sin espacios más larga se corta cada tantas letras

/** Pone un espacio cada PALABRA_MAX letras seguidas sin espacio (para que el PDF no haga cuentas desmesuradas con textos larguísimos sin espacios). */
export function cortarPalabras(t) {
  return t.length > PALABRA_MAX ? t.replace(new RegExp(String.raw`(\S{${PALABRA_MAX}})(?=\S)`, 'g'), '$1 ') : t
}
