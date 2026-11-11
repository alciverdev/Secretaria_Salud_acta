// NOVEDAD:csp-estricta — UNA sola definición de la política de contenido estricta. El servidor la envía como Content-Security-Policy-Report-Only
// (solo avisa, no bloquea) y scripts/generar-cabeceras.mjs la convierte en bloques para vercel.json, .htaccess (Hostinger), nginx y la APK.
// frame-ancestors no vale en Report-Only ni en <meta>: se queda solo en la política real.
export const CSP_ESTRICTA_DIRECTIVAS = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  'worker-src': ["'self'", 'blob:'],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
  'font-src': ["'self'", 'data:'],
  'connect-src': ["'self'"],
  'media-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
}

/** La política como texto de cabecera. Con `extra` se suman fuentes a una directiva (p. ej. { 'connect-src': ['https://api.cliente.com'] }). */
export function cspComoTexto(extra = {}, directivas = CSP_ESTRICTA_DIRECTIVAS) {
  return Object.entries(directivas)
    .map(([k, v]) => `${k} ${[...v, ...(extra[k] ?? [])].join(' ')}`)
    .join('; ')
}

export const CSP_ESTRICTA = cspComoTexto()
