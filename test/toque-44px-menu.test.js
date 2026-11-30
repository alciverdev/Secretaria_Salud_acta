import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

// Novedad «toque-44px-menu»: el botón de la cuenta mide 44 px, con atributo propio y sin tocar la regla de «toque-44px».
process.env.DATABASE_URL = ''
const leer = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')

test('interna, detrás de su atributo; la regla anterior sigue igual', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'toque-44px-menu')
  assert.ok(n.interna && !n.pasos)
  assert.deepEqual(n.requiere, ['toque-44px'])
  assert.match(leer('src/App.tsx'), /novedadAprobada\(content, 'toque-44px-menu'\)/)
  assert.match(leer('src/App.tsx'), /dataset\.toque44Menu = ''/)
  const css = leer('src/index.css')
  assert.match(css, /\[data-toque44-menu\] button\[data-guia='menu-cuenta'\] \{ width: 44px; height: 44px; \}/)
  assert.ok(css.includes('  [data-toque44] .size-10 { width: 44px; height: 44px; }\n}'))
  // 6) la tarjeta lateral usa el mismo data-guia pero no es un botón: la regla solo alcanza al botón
  const l = leer('src/components/LayoutEscudo.tsx')
  assert.match(l, /<div data-guia="menu-cuenta"/)
  assert.match(l, /<button\s+type="button"\s+data-guia="menu-cuenta"/)
  assert.ok(!/\[data-toque44-menu\] \[data-guia/.test(css))
})
