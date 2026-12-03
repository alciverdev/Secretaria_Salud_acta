import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { crearCorrector } from '../shared/ortografia.js'

// Novedad «actas-corrector-ortografico»: diccionario local de español de Colombia. Textos de prueba, sin datos reales.
const leer = (f) => fs.readFileSync(`node_modules/dictionary-es-co/${f}`, 'utf8')
const c = crearCorrector(leer('index.aff'), leer('index.dic'), ['invima', 'Valledupar'])

test('corrector: acepta palabras bien escritas, con plurales, conjugaciones y mayúsculas', () => {
  const bien = 'El establecimiento cumple las condiciones sanitarias. Se realizó la inspección y se observaron los requerimientos. Deberán corregirse inmediatamente. ALIMENTOS Y BEBIDAS en Valledupar, INVIMA.'
  assert.deepEqual(c.revisar(bien).map((e) => e.palabra), [])
})

test('corrector: señala el error y propone la palabra correcta', () => {
  for (const [mal, buena] of [['observasion', 'observación'], ['higuiene', 'higiene'], ['inspeccion', 'inspección'], ['vasura', 'basura'], ['ABITACION', 'HABITACIÓN'], ['establesimiento', 'establecimiento'], ['alimetos', 'alimentos']]) {
    const [e] = c.revisar(`se revisa ${mal} del lugar`)
    assert.equal(e?.palabra, mal)
    assert.ok(e.sugerencias.includes(buena), `${mal}: ${e.sugerencias}`)
  }
})

test('corrector: no juzga lo que se está escribiendo, correos, códigos, siglas, nombres propios ni lo ignorado', () => {
  assert.deepEqual(c.revisar('una observasion', { escribiendo: 15 }), [])
  assert.deepEqual(c.revisar('escribir a prueba@xyzq.com o www.xyzq.co, acta SSD-014 con NIT y Zyxqwor presente'), [])
  assert.deepEqual(c.revisar('una observasion', { ignoradas: new Set(['observasion']) }), [])
  assert.ok(c.revisar('xq '.repeat(500)).length <= 5)
})

test('corrector: novedad registrada con guía, condicionada y sin servicios externos', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'actas-corrector-ortografico')
  assert.deepEqual(n.requiere, ['actas-digitales'])
  assert.ok(n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  assert.ok(fs.readFileSync('src/App.tsx', 'utf8').includes("novedadAprobada(content, 'actas-corrector-ortografico')"))
  const comp = fs.readFileSync('src/components/CorrectorOrtografico.tsx', 'utf8')
  assert.ok(comp.includes('data-guia="acta-corrector"') && !/https?:\/\//.test(comp))
  assert.ok(fs.readFileSync('scripts/modelos.mjs', 'utf8').includes("'public', 'diccionario'"))
})
