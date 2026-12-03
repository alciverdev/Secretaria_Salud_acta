import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

// Novedad «toque-44px-acta»: los pocos botones que seguían por debajo de 44 px en el celular con «toque-44px» y «toque-44px-menu».
process.env.DATABASE_URL = ''
const ID = 'toque-44px-acta'
const leer = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')

test('toque-44px-acta: registro y guía, antes de «primera-apertura», apagada sin aprobar y cada paso solo con acceso', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { novedadesParaAviso, pasosDeAviso } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === ID)
  assert.ok(n && !n.interna && !n.retro && !n.funcional)
  assert.equal(ids.indexOf(ID) + 1, ids.indexOf('primera-apertura'))
  assert.equal(n.requiere, undefined, 'la campana la ve quien no usa Actas: no se exige nada')
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, ID), false)
  assert.equal(n.pasos.length, 2)
  for (const p of n.pasos) assert.ok(p.titulo.split(/\s+/).length <= 4 && p.texto.split(/\s+/).length <= 14, p.titulo)
  const [campana, enlace] = n.pasos // la campana va primero: el aviso corto solo usa el primer paso, y ella está siempre arriba sin depender de tener actas
  assert.ok(leer('src/components/Campana.tsx').includes(`data-guia="${campana.objetivo}"`))
  assert.ok(leer('src/pages/ActasDigitales.tsx').includes(`data-guia="${enlace.objetivo}"`))
  assert.ok(leer('src/pages/EditorActa.tsx').includes(`data-guia={conEnlaceGuiado ? '${enlace.objetivoActa}' : undefined}`))
  assert.ok(enlace.ejemplo.etiqueta.startsWith('Ejemplo ilustrativo'))
  const content = { devNovedades: { [ID]: '2026-12-03T10:00:00Z' } }
  const aviso = (rutaOk) => novedadesParaAviso({ novedades: [n], content, anterior: '2026-12-01T00:00:00Z', permitida: () => true, rutaOk, aprobada: () => true })
  assert.equal(aviso(() => true).length, 1)
  assert.equal(aviso(() => false).length, 0)
  // el aviso corto enseña la campana, y quien no entra a Actas nunca es llevado allá
  assert.deepEqual(pasosDeAviso([n], () => true).map((p) => p.objetivo), ['campana'])
  assert.deepEqual(pasosDeAviso([n], (r) => r !== '/actas').map((p) => p.objetivo), ['campana'])
})

test('toque-44px-acta: cada regla detrás de su atributo, solo en celular o táctil y acotada; las anteriores siguen igual', () => {
  const app = leer('src/App.tsx')
  assert.match(app, /novedadAprobada\(content, 'toque-44px-acta'\)/)
  assert.match(app, /if \(toqueActa\) document\.documentElement\.dataset\.toque44Acta = ''\n\s+else delete document\.documentElement\.dataset\.toque44Acta/)
  const css = leer('src/index.css')
  const bloque = css.slice(css.indexOf('/* NOVEDAD:toque-44px-acta'))
  const dentro = bloque.slice(bloque.indexOf('@media (pointer: coarse), (max-width: 767px) {'), bloque.indexOf('\n}\n'))
  const selectores = dentro.split('\n').map((x) => x.trim()).filter((x) => x.startsWith('[')).flatMap((x) => x.slice(0, x.indexOf('{')).split(',').map((s) => s.trim()))
  assert.deepEqual(selectores, [
    "[data-toque44-acta] button[data-guia='campana']",
    '[data-toque44-acta] [data-acta-id] button[data-toque-no-quitar]',
    "[data-toque44-acta] [data-acta-id] button[aria-label^='Editar a ']",
    "[data-toque44-acta] [data-acta-id] a[href='#/privacidad']",
    "[data-toque44-acta] [data-guia='actas-visita'] .leaflet-control-zoom a",
  ])
  // nada general (alturas de todos los botones) y el atributo no se usa fuera de este bloque
  assert.ok(!/\.min-h-1[01]|\.size-1/.test(dentro))
  assert.equal(css.split('[data-toque44-acta]').length, dentro.split('[data-toque44-acta]').length)
  assert.ok(css.includes('  [data-toque44] .size-10 { width: 44px; height: 44px; }\n}'))
  assert.ok(css.includes("  [data-toque44-menu] button[data-guia='menu-cuenta'] { width: 44px; height: 44px; }\n}"))
})

test('toque-44px-acta: los cinco elementos conservan lo que las reglas usan', () => {
  assert.match(leer('src/components/EvidenciasActa.tsx'), /data-toque-no-quitar onClick=\{\(\) => setQuitar\(null\)\}[^>]*>No</)
  assert.match(leer('src/components/CampoDestinatarios.tsx'), /aria-label=\{`Editar a \$\{d\}`\}/)
  const editor = leer('src/pages/EditorActa.tsx')
  assert.match(editor, /data-acta-id=\{id\}/)
  assert.match(editor, /<a href="#\/privacidad"[^>]*>la página de datos personales</)
  assert.match(leer('src/components/MarcarVisita.tsx'), /data-guia="actas-visita"/)
  assert.match(leer('src/components/Campana.tsx'), /data-guia="campana"/)
})
