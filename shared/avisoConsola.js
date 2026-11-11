// NOVEDAD:consola-aviso — aviso anti self-XSS en la consola del navegador. Se imprime UNA vez por carga de la página, solo con la novedad aprobada.
// Usa console.log (no error ni warn) para no ensuciar los errores de la consola.
export const CLAVE_AVISO = 'consola-aviso'
export const TITULO_AVISO = '¡Detente!'
export const TEXTO_AVISO = 'Esto es para desarrolladores. Si alguien te pidió pegar algo aquí, es un engaño para robar tu sesión. No pegues nada que no entiendas.'

/** Imprime el aviso si no se había impreso en esta carga. → true si lo imprimió. */
export function imprimirAviso(consola, estado) {
  if (!consola || typeof consola.log !== 'function' || estado.impreso) return false
  estado.impreso = true
  consola.log(`%c${TITULO_AVISO}`, 'color:#d80018;font-size:48px;font-weight:800')
  consola.log(`%c${TEXTO_AVISO}`, 'font-size:16px')
  return true
}
