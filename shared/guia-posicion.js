// Novedad «guia-no-tapa»: dónde va el cuadro de la guía y cuánto hay que desplazar la pantalla para no tapar lo que señala.
// Lógica pura (se prueba sin navegador). Todas las medidas son píxeles de la pantalla visible.
export const MARGEN_GUIA = 12

const solape = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1))
const acotar = (v, min, max) => Math.min(Math.max(v, min), max)

/**
 * Elige el lado del cuadro (arriba o abajo de la zona visible, sin contar encabezado ni barra inferior) y el desplazamiento
 * (positivo = bajar la página) que deja lo señalado fuera del cuadro. Prueba los dos lados y se queda con el que menos tapa;
 * si empatan, el de menos desplazamiento y luego el contrario a la mitad en que está el elemento.
 * Si lo señalado es más alto que el espacio libre, alinea su parte de arriba con el inicio de ese espacio (se ve el comienzo).
 * dyMin / dyMax: lo que la página puede desplazarse hacia arriba (negativo) y hacia abajo (positivo).
 * @param {{ elArriba: number, elAbajo: number, alto: number, zonaArriba: number, zonaAbajo: number, dyMin: number, dyMax: number }} m
 * @returns {{ lado: 'arriba' | 'abajo', dy: number, tapa: number }} tapa = píxeles de alto del elemento que quedan bajo el cuadro
 */
export function planificar({ elArriba, elAbajo, alto, zonaArriba, zonaAbajo, dyMin, dyMax }) {
  const m = MARGEN_GUIA
  const alturaEl = elAbajo - elArriba
  const centro = (elArriba + elAbajo) / 2
  const contrario = centro > (zonaArriba + zonaAbajo) / 2 ? 'arriba' : 'abajo'
  const candidatos = ['abajo', 'arriba'].map((lado) => {
    const cuadroArriba = lado === 'arriba' ? zonaArriba + m : zonaAbajo - m - alto
    const cuadroAbajo = cuadroArriba + alto
    const libreArriba = lado === 'arriba' ? cuadroAbajo + m : zonaArriba
    const libreAbajo = lado === 'arriba' ? zonaAbajo : cuadroArriba - m
    let dy
    if (alturaEl <= libreAbajo - libreArriba) dy = acotar(acotar(0, elAbajo - libreAbajo, elArriba - libreArriba), dyMin, dyMax)
    else dy = acotar(elArriba - libreArriba, dyMin, dyMax)
    const tapa = solape(elArriba - dy, elAbajo - dy, cuadroArriba, cuadroAbajo)
    return { lado, dy, tapa }
  })
  candidatos.sort((a, b) => a.tapa - b.tapa || Math.abs(a.dy) - Math.abs(b.dy) || (a.lado === contrario ? -1 : 1))
  return candidatos[0]
}
