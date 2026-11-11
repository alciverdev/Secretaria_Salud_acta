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

export const ANCHO_CUADRO = 448

/**
 * NOVEDAD:guia-pantalla-baja — igual que planificar, pero (1) en pantallas anchas, si junto a lo señalado hay sitio para el cuadro,
 * lo pone a un costado (lado 'izquierda' / 'derecha', sin tapar nada) y (2) calcula el espacio extra al final de la página
 * (extra, en px) que hace falta para poder subir lo señalado por encima del cuadro: solo lo necesario, nunca un tanto fijo.
 * El desplazamiento dy siempre deja visible el COMIENZO de lo señalado.
 * anchoReal (opcional): el ancho que de verdad mide el cuadro (puede ser mayor que 28rem con letra grande); si falta, 28rem.
 * elIzq / elDer: bordes horizontales de lo señalado; ancho: ancho de la pantalla; dyMax: cuánto puede bajar la página sin espacio extra.
 * @returns {{ lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha', dy: number, tapa: number, extra: number }}
 */
export function planificarBaja({ elArriba, elAbajo, elIzq, elDer, ancho, alto, zonaArriba, zonaAbajo, dyMin, dyMax, anchoReal }) {
  const m = MARGEN_GUIA
  // NOVEDAD:guia-pantalla-baja — se usa el ancho medido del cuadro; el costado solo se elige si cabe sin tocar lo señalado
  const anchoCuadro = Math.min(Math.max(anchoReal ?? 0, ANCHO_CUADRO), ancho - 2 * m)
  if (ancho >= 640) {
    const izq = elIzq - m >= anchoCuadro + m
    const der = ancho - elDer - m >= anchoCuadro + m
    if (izq || der) {
      const libre = zonaAbajo - zonaArriba
      const dy = elAbajo - elArriba <= libre ? Math.min(Math.max(0, elAbajo - zonaAbajo), elArriba - zonaArriba) : elArriba - zonaArriba
      const dyOk = Math.max(dy, dyMin)
      return { lado: izq && (!der || elIzq >= ancho - elDer) ? 'izquierda' : 'derecha', dy: dyOk, tapa: 0, extra: Math.max(0, dyOk - dyMax) }
    }
  }
  const p = planificar({ elArriba, elAbajo, alto, zonaArriba, zonaAbajo, dyMin, dyMax: 1e9 })
  return { ...p, extra: Math.max(0, p.dy - dyMax) }
}

/**
 * NOVEDAD:guia-movimiento-natural — mide UN lado concreto con el mismo cálculo que planificar / planificarBaja hacen para ese lado:
 * cuánto habría que desplazar (dy), cuánto taparía (tapa) y el espacio extra. Para un costado que ya no cabe devuelve null.
 * @returns {{ lado: string, dy: number, tapa: number, extra: number } | null}
 */
export function evaluarLado(lado, { elArriba, elAbajo, elIzq, elDer, ancho, alto, zonaArriba, zonaAbajo, dyMin, dyMax, anchoReal }) {
  const m = MARGEN_GUIA
  if (lado === 'izquierda' || lado === 'derecha') {
    const anchoCuadro = Math.min(Math.max(anchoReal ?? 0, ANCHO_CUADRO), ancho - 2 * m)
    const cabe = ancho >= 640 && (lado === 'izquierda' ? elIzq - m >= anchoCuadro + m : ancho - elDer - m >= anchoCuadro + m)
    if (!cabe) return null
    const libre = zonaAbajo - zonaArriba
    const dy = elAbajo - elArriba <= libre ? Math.min(Math.max(0, elAbajo - zonaAbajo), elArriba - zonaArriba) : elArriba - zonaArriba
    const dyOk = Math.max(dy, dyMin)
    return { lado, dy: dyOk, tapa: 0, extra: Math.max(0, dyOk - dyMax) }
  }
  const alturaEl = elAbajo - elArriba
  const cuadroArriba = lado === 'arriba' ? zonaArriba + m : zonaAbajo - m - alto
  const cuadroAbajo = cuadroArriba + alto
  const libreArriba = lado === 'arriba' ? cuadroAbajo + m : zonaArriba
  const libreAbajo = lado === 'arriba' ? zonaAbajo : cuadroArriba - m
  const dy = alturaEl <= libreAbajo - libreArriba ? acotar(acotar(0, elAbajo - libreAbajo, elArriba - libreArriba), dyMin, 1e9) : acotar(elArriba - libreArriba, dyMin, 1e9)
  const tapa = solape(elArriba - dy, elAbajo - dy, cuadroArriba, cuadroAbajo)
  return { lado, dy, tapa, extra: Math.max(0, dy - dyMax) }
}

/** NOVEDAD:guia-movimiento-natural — desplazamientos de hasta este tamaño (px) no se hacen: no vale la pena mover la pantalla. */
export const UMBRAL_NATURAL = 8

/**
 * NOVEDAD:guia-movimiento-natural — plan con histéresis. Si hay un lado anterior y sigue sirviendo (no tapa lo señalado), se conserva:
 * así el cuadro no cambia de lado por uno o dos píxeles ni al pasar de paso cuando no hace falta. Un desplazamiento menor que `umbral`
 * no se hace (dy = 0, sin espacio extra). Devuelve el plan y `cambiaLado` (el lado es distinto del anterior).
 * @returns {{ lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha', dy: number, tapa: number, extra: number, cambiaLado: boolean }}
 */
export function planificarNatural({ anterior, umbral = UMBRAL_NATURAL, ...m }) {
  const quieto = anterior ? evaluarLado(anterior, m) : null
  const fresco = planificarBaja(m)
  // se conserva el lado anterior si no tapa, salvo que quedarse obligue a desplazar y cambiar de lado no (p. ej. ahora hay sitio al costado)
  const plan = quieto && quieto.tapa === 0 && !(Math.abs(quieto.dy) > umbral && Math.abs(fresco.dy) <= umbral) ? quieto : fresco
  const dy = Math.abs(plan.dy) <= umbral ? 0 : plan.dy
  return { lado: plan.lado, dy, tapa: plan.tapa, extra: dy ? Math.max(0, dy - m.dyMax) : 0, cambiaLado: plan.lado !== anterior }
}
