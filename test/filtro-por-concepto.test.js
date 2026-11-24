import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FORMULARIOS, formulario } from '../shared/formularios/index.js'
import { conceptoDeActa } from '../server/src/conceptoActa.js'

// NOVEDAD:filtro-por-concepto — el concepto del acta se calcula con las reglas del PDF; datos inventados, sin nada real
const insp = FORMULARIOS.find((f) => f.familia === 'inspeccion')
const todos = (cal) => ({ respuestas: Object.fromEntries(insp.bloques.flatMap((b) => b.items).map((it) => [it.codigo, { cal }])) })

test('registro: nueva, con guía en Actas y en Evidencias, justo antes de primera-apertura (tras el RP 2)', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const i = NOVEDADES.findIndex((n) => n.id === 'filtro-por-concepto')
  assert.ok(i > 0)
  assert.ok(!NOVEDADES[i].interna && NOVEDADES[i].pasos.length === 2)
  assert.equal(NOVEDADES[i - 1].id, 'adiciones-rp2-numero-despues')
  assert.ok(NOVEDADES[i].corto.split(' ').length <= 8)
})

test('un acta de inspección con todo cumplido es favorable; con todo incumplido, desfavorable', () => {
  assert.ok(insp)
  assert.equal(conceptoDeActa(insp, todos('A'), true), 'favorable')
  assert.equal(conceptoDeActa(insp, todos('I'), true), 'desfavorable')
})

test('sin ninguna respuesta calificada NO hay concepto (no es «desfavorable»)', () => {
  assert.equal(conceptoDeActa(insp, { respuestas: {} }, true), null)
  assert.equal(conceptoDeActa(insp, {}, true), null)
  assert.equal(conceptoDeActa(insp, null, true), null)
})

test('los formatos que no califican y los datos raros devuelven null sin romper', () => {
  const otro = FORMULARIOS.find((f) => f.familia !== 'inspeccion')
  if (otro) assert.equal(conceptoDeActa(otro, todos('A'), true), null)
  assert.equal(conceptoDeActa(null, {}, true), null)
  assert.equal(conceptoDeActa(formulario('no-existe'), {}, true), null)
  assert.equal(conceptoDeActa(insp, { respuestas: 'x' }, true), null)
})
