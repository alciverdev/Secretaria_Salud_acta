import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

// Novedad «guia-movimiento-natural»: lógica pura de histéresis/planificación (sin navegador) y lectura del código condicionado.
process.env.DATABASE_URL = ''

const leer = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

test('«guia-movimiento-natural»: novedad registrada antes de «primera-apertura», con su guía y lo que requiere', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-movimiento-natural')
  assert.ok(n && !n.interna)
  assert.deepEqual(n.requiere, ['guia-por-modulo', 'guia-pantalla-baja'])
  assert.ok(n.corto.split(' ').length <= 8, n.corto)
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.equal(n.pasos[0].ruta, '/inicio')
  const ids = NOVEDADES.map((x) => x.id)
  // después de las demás novedades de guía y antes de «primera-apertura» (otras novedades pueden insertarse en medio)
  assert.ok(ids.indexOf('guia-cubre-todo') < ids.indexOf('guia-movimiento-natural') && ids.indexOf('guia-movimiento-natural') < ids.indexOf('primera-apertura'))
})

test('«guia-movimiento-natural»: evaluarLado mide cada lado igual que planificar / planificarBaja', async () => {
  const { planificarBaja, evaluarLado } = await import('../shared/guia-posicion.js')
  let casos = 0
  for (const alturaPantalla of [463, 568, 800]) {
    for (const ancho of [320, 640, 1280, 1884]) {
      for (const [zA, zB] of [[0, alturaPantalla], [56, alturaPantalla - 64]]) {
        for (const alto of [120, 200, 0.45 * alturaPantalla]) {
          for (const altEl of [40, 150, zB - zA, 900]) {
            for (const [izq, der] of [[0, ancho], [300, ancho - 20], [0, 400]]) {
              for (const top of [-200, 0, 100, zB - 20, zB + 300]) {
                for (const dyMax of [0, 5000]) {
                  const m = { elArriba: top, elAbajo: top + altEl, elIzq: izq, elDer: der, ancho, alto, zonaArriba: zA, zonaAbajo: zB, dyMin: -5000, dyMax }
                  const fresco = planificarBaja(m)
                  const mismo = evaluarLado(fresco.lado, m)
                  assert.deepEqual(mismo, fresco, JSON.stringify({ m, fresco, mismo }))
                  casos++
                }
              }
            }
          }
        }
      }
    }
  }
  assert.ok(casos > 5000)
  // un costado que no cabe no se puede evaluar
  assert.equal(evaluarLado('izquierda', { elArriba: 100, elAbajo: 200, elIzq: 10, elDer: 300, ancho: 320, alto: 150, zonaArriba: 0, zonaAbajo: 568, dyMin: -100, dyMax: 500 }), null)
})

test('«guia-movimiento-natural»: histéresis: el lado se conserva mientras no tape, no se desplaza por pocos píxeles y nunca deja el cuadro tapando', async () => {
  const { planificarNatural, planificarBaja, evaluarLado, UMBRAL_NATURAL, MARGEN_GUIA } = await import('../shared/guia-posicion.js')
  const base = { elArriba: 300, elAbajo: 360, elIzq: 0, elDer: 1280, ancho: 1280, alto: 180, zonaArriba: 0, zonaAbajo: 800, dyMin: -300, dyMax: 900 }
  // sin anterior: igual que planificarBaja
  const primero = planificarNatural(base)
  const fresco = planificarBaja(base)
  assert.deepEqual([primero.lado, primero.dy, primero.tapa], [fresco.lado, fresco.dy, fresco.tapa])
  assert.equal(primero.cambiaLado, true)
  // misma pantalla otra vez: nada cambia
  const igual = planificarNatural({ ...base, anterior: primero.lado })
  assert.deepEqual([igual.lado, igual.dy, igual.extra, igual.cambiaLado], [primero.lado, 0, 0, false])
  // lo señalado se corre 2 px: se queda igual (ni lado ni desplazamiento)
  const poco = planificarNatural({ ...base, elArriba: 302, elAbajo: 362, anterior: primero.lado })
  assert.deepEqual([poco.lado, poco.dy, poco.cambiaLado], [primero.lado, 0, false])
  // desplazamiento menor que el umbral: no se hace
  const casi = planificarNatural({ ...base, elArriba: 800 - MARGEN_GUIA - 180 - MARGEN_GUIA - 60 + UMBRAL_NATURAL, elAbajo: 800 - MARGEN_GUIA - 180 - MARGEN_GUIA + UMBRAL_NATURAL, anterior: 'abajo' })
  assert.equal(casi.dy, 0)
  // lo señalado cae bajo el cuadro de abajo: se corrige (lado o desplazamiento) y no queda tapado
  const tapado = planificarNatural({ ...base, elArriba: 700, elAbajo: 760, anterior: 'abajo' })
  assert.equal(tapado.tapa, 0)
  assert.ok(tapado.cambiaLado || Math.abs(tapado.dy) > UMBRAL_NATURAL)
  // el lado anterior sigue sirviendo con un desplazamiento: se conserva el lado (no salta de lado)
  const conScroll = planificarNatural({ ...base, elArriba: 900, elAbajo: 960, anterior: 'abajo' })
  assert.deepEqual([conScroll.lado, conScroll.cambiaLado, conScroll.tapa], ['abajo', false, 0])
  assert.ok(conScroll.dy > 0)
  // un costado que ya no cabe (pantalla angosta): plan nuevo
  const angosto = planificarNatural({ ...base, elDer: 320, ancho: 320, anterior: 'derecha' })
  assert.notEqual(angosto.lado, 'derecha')
  // quedarse obligaría a desplazar y al costado no hace falta: se pasa al costado
  const costado = planificarNatural({ ...base, elIzq: 700, elDer: 1884, ancho: 1884, elArriba: 650, elAbajo: 790, anterior: 'abajo' })
  assert.equal(costado.lado, 'izquierda')
  assert.equal(costado.dy, 0)
  // en una malla de medidas, con cualquier lado anterior, el resultado nunca tapa cuando lo señalado cabe y respeta el umbral
  for (const alturaPantalla of [463, 568, 800]) {
    for (const ancho of [320, 1280, 1884]) {
      for (const alto of [120, 200]) {
        for (const altEl of [40, 150, 900]) {
          for (const top of [-200, 0, 100, alturaPantalla - 20, alturaPantalla + 300]) {
            for (const anterior of [null, 'arriba', 'abajo', 'izquierda', 'derecha']) {
              const m = { elArriba: top, elAbajo: top + altEl, elIzq: 300, elDer: ancho - 20, ancho, alto, zonaArriba: 0, zonaAbajo: alturaPantalla, dyMin: -5000, dyMax: 5000 }
              const r = planificarNatural({ ...m, anterior })
              const ctx = JSON.stringify({ m, anterior, r })
              assert.ok(r.dy === 0 || Math.abs(r.dy) > UMBRAL_NATURAL, ctx)
              if (altEl <= alturaPantalla - alto - 2 * MARGEN_GUIA) assert.equal(r.tapa, 0, ctx)
              // si se conservó el lado anterior, es porque ese lado no tapa
              if (anterior && r.lado === anterior) assert.equal(evaluarLado(anterior, m)?.tapa, 0, ctx)
              assert.equal(r.cambiaLado, r.lado !== anterior, ctx)
            }
          }
        }
      }
    }
  }
})

test('«guia-movimiento-natural»: todo el código nuevo va condicionado y sin aprobarla la guía se comporta como hoy', () => {
  const guia = leer('../src/lib/guia.tsx')
  const css = leer('../src/index.css')
  assert.ok(guia.includes("const natural = baja && novedadAprobada(content, 'guia-movimiento-natural')"))
  // sin la novedad: el cuadro vuelve a su sitio por defecto, los reintentos siguen cada 250 ms y el intervalo de 120 ms sigue
  assert.ok(guia.includes('if (!natural) setZona(null)'))
  assert.ok(guia.includes('if (!natural) t = window.setTimeout(buscar, 250)'))
  assert.ok(guia.includes('if (!noTapa || !paso || natural) return'))
  assert.ok(guia.includes('}, 120)'))
  // con la novedad: espera activa, un solo desplazamiento, movimiento con transform/opacity, «Preparando…» y tope de 2,5 s
  assert.ok(guia.includes('new MutationObserver(') && guia.includes('new ResizeObserver(') && guia.includes('new IntersectionObserver(') && guia.includes("'scrollend'"))
  assert.ok(!guia.includes('setInterval(() => {\n      if (!natural'), 'nada de intervalos en la rama natural')
  assert.ok(guia.includes('planificarNatural({ anterior: zonaRef.current?.lado'))
  assert.ok(guia.includes('Preparando…') && guia.includes('}, 500)') && guia.includes('}, 2500)'))
  assert.ok(guia.includes("caja.animate([{ opacity: 0, transform: 'translateY(8px)' }") && guia.includes('duration: 180'))
  assert.ok(!guia.includes('transition: top') && !guia.includes("'height'"))
  // el scrollIntoView de siempre queda solo en la rama sin novedad (una sola aparición) y con la novedad el desplazamiento es un único scrollBy
  assert.equal(guia.split('scrollIntoView(').length - 1, 1)
  assert.ok(guia.includes('window.scrollBy({ top: plan.dy, behavior: directo'))
  // movimiento reducido: directo
  assert.ok(guia.includes('const mover = !sinMovimiento()') && guia.includes("behavior: directo ? 'auto' : 'smooth'"))
  // el resaltado entra con fundido y sin él con movimiento reducido
  assert.ok(css.includes('.guia-foco-entra') && /prefers-reduced-motion: reduce\)\s*\{\s*\.guia-foco-entra\s*\{\s*animation: none/.test(css))
  // los comentarios NOVEDAD acompañan a cada condición (para la limpieza a los 30 días)
  assert.ok((guia.match(/NOVEDAD:guia-movimiento-natural/g) ?? []).length >= 10)
  assert.ok(leer('../shared/guia-posicion.js').includes('NOVEDAD:guia-movimiento-natural') && css.includes('NOVEDAD:guia-movimiento-natural'))
})

test('«guia-movimiento-natural»: con el tope agotado no se aplica la guardia de ruta y el tope se arma al inicio del paso', () => {
  const src = leer('../src/lib/guia.tsx').split('\r\n').join('\n')
  // la guardia de ruta solo espera mientras no se agote el tope
  assert.match(src, /const rutaMala = natural && rutaActual\(\) !== \(objReal \? rutaActa : paso\.ruta\)\n\s+if \(rutaMala && !agotado\) return/)
  assert.ok(!/if \(natural && rutaActual\(\)/.test(src))
  // con la ruta mala y el tope agotado no se señala nada de otra pantalla
  assert.match(src, /for \(const o of rutaMala \? \[\] : objs\)/)
  // el tope se arma una vez, antes de la rama que pide /actas, y no dentro de ella
  const ini = src.indexOf('    armarTope()\n    if (llevaAlActa')
  assert.ok(ini > 0)
  assert.equal(src.split('armarTope()').length - 1, 1) // llamada única (la definición es `armarTope = () =>`)
  assert.ok(!/armarTope\(\)\n\s+buscar\(\)/.test(src))
  // la petición colgada se aborta al agotarse el tope y al cambiar de paso / cerrar
  assert.match(src, /'\/actas', ac \? \{ signal: ac\.signal \} : undefined/)
  assert.match(src, /vivo = false\n\s+ac\?\.abort\(\)/)
  assert.match(src, /if \(!armado\) \{[^}]*ac\?\.abort\(\)/)
  assert.match(leer('../src/lib/api.ts'), /signal\?: AbortSignal/)
})

test('«guia-movimiento-natural»: las animaciones del cuadro se cancelan; Escape cierra y el foco va a «Siguiente», todo con la novedad', () => {
  const src = leer('../src/lib/guia.tsx').split('\r\n').join('\n')
  assert.equal(src.split('caja.animate(').length - 1, 2)
  assert.ok(src.includes('animaciones.current.push(caja.animate(') && src.includes('animaciones.current = [caja.animate('))
  assert.ok(src.split('animaciones.current.forEach((a) => a.cancel())').length - 1 >= 3)
  assert.match(src, /if \(!natural \|\| !paso\) return\n\s+botonSiguiente\.current\?\.focus\(\{ preventScroll: true \}\)/)
  assert.match(src, /e\.key !== 'Escape' \|\| e\.defaultPrevented/)
  assert.match(src, /ref=\{botonSiguiente\}/)
})
