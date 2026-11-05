import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entregada, novedadAprobada, efectoActivo, publicContent } from '../shared/control.js'
import { aplicarBase, aplicarNovedades, aplicarPermisos, estadoNovedades, validarRegistro } from '../server/src/novedades.js'
import { applyLimits, applyService } from '../server/src/service.js'
import { mergeFlags } from '../server/src/devFlags.js'

const paso = [{ ruta: '/', titulo: 't', texto: 'x' }]
const L = [
  { id: 'busca', modulo: 'Actas', titulo: 'Buscador', desc: 'd', pasos: paso },
  { id: 'firma', modulo: 'Actas', titulo: 'Firma', desc: 'd', funcional: true, requiere: ['busca'], pasos: paso },
  { id: 'vieja', modulo: 'Actas', titulo: 'De siempre', desc: 'd', retro: true, pasos: paso },
]

test('registro: exige guía, ids válidos y requisitos existentes', () => {
  validarRegistro(L)
  assert.throws(() => validarRegistro([{ ...L[0], pasos: [] }]), /guía/)
  assert.throws(() => validarRegistro([{ ...L[0], id: 'Mal Id' }]), /minúsculas/)
  assert.throws(() => validarRegistro([{ ...L[1] }]), /no existe/)
  validarRegistro([{ id: 'interna', modulo: 'x', titulo: 'x', desc: 'x', interna: true }])
})

test('aprobar / retirar y dependencias', () => {
  assert.equal(novedadAprobada({}, 'busca', L), false)
  assert.throws(() => aplicarNovedades({}, { firma: true }, L), /hace falta aprobar/)
  let { content, changed } = aplicarNovedades({}, { busca: true, firma: true }, L)
  assert.equal(changed.length, 2)
  assert.equal(entregada(content, 'firma', L), true)
  assert.equal(novedadAprobada(content, 'firma', L), false) // funcional: falta el permiso de uso
  assert.throws(() => aplicarNovedades(content, { busca: false }, L), /depende de ella/)
  ;({ content } = aplicarPermisos(content, { firma: true }, L))
  assert.equal(novedadAprobada(content, 'firma', L), true)
  // quitar el permiso: lo ya configurado se queda (efectoActivo), pero ya no se puede usar
  ;({ content } = aplicarPermisos(content, { firma: false }, L))
  assert.equal(novedadAprobada(content, 'firma', L), false)
  assert.equal(efectoActivo(content, 'firma', L), true)
  ;({ content } = aplicarNovedades(content, { firma: false, busca: false }, L))
  assert.equal(content.devNovedades, undefined)
  assert.equal(efectoActivo(content, 'firma', L), false)
})

test('permiso: solo funcionales y ya cargadas', () => {
  assert.throws(() => aplicarPermisos({}, { busca: true }, L), /no necesita permiso/)
  assert.throws(() => aplicarPermisos({}, { firma: true }, L), /Primero hay que aprobar/)
})

test('«de siempre» (retro): vienen incluidas y retirarlas las deja pendientes', () => {
  assert.equal(novedadAprobada({}, 'vieja', L), true)
  const { content } = aplicarNovedades({}, { vieja: false }, L)
  assert.equal(novedadAprobada(content, 'vieja', L), false)
  assert.equal(estadoNovedades(content, L).find((n) => n.id === 'vieja').approved, false)
  assert.equal(novedadAprobada(aplicarNovedades(content, { vieja: true }, L).content, 'vieja', L), true)
})

test('base: proyecto nuevo trae todo como suyo y no pisa lo retirado a mano', () => {
  const { content, changed } = aplicarBase({}, L)
  assert.equal(changed.length, 3)
  assert.equal(novedadAprobada(content, 'busca', L), true)
  assert.deepEqual(aplicarBase(content, L).changed, [])
})

test('módulos y opciones: solo se guardan los apagados; los fijos no se apagan', () => {
  let c = mergeFlags({}, { modules: { nueva: false }, settings: { firmas: false } })
  assert.deepEqual(c, { devModules: { nueva: false }, devSettings: { firmas: false } })
  c = mergeFlags(c, { modules: { nueva: true }, settings: { firmas: true } })
  assert.deepEqual(c, {})
  assert.throws(() => mergeFlags({}, { modules: { ajustes: false } }), /no se puede apagar/)
  assert.throws(() => mergeFlags({}, { settings: { cuenta: false } }), /no se puede apagar/)
  assert.throws(() => mergeFlags({}, { modules: { nueva: 'no' } }), /true o false/)
})

test('pausa y límites', () => {
  assert.equal(applyService({}, { paused: true, message: ' hola ' }).devService.message, 'hola')
  assert.equal(applyService({ devService: { paused: true } }, { paused: false }).devService, undefined)
  assert.throws(() => applyService({}, {}), /paused/)
  assert.deepEqual(applyLimits({}, { actas: 50 }).devLimits, { actas: 50 })
  assert.equal(applyLimits({ devLimits: { actas: 5 } }, { actas: null }).devLimits, undefined)
  assert.throws(() => applyLimits({}, { actas: -1 }), /entero/)
  assert.throws(() => applyLimits({}, { otra: 1 }), /no existe/)
})

test('contenido público: nunca expone topes ni nada ajeno', () => {
  const p = publicContent({ devLimits: { actas: 1 }, secreto: 'x', devModules: { nueva: false }, devService: { paused: true, message: 'm', at: 'z' } })
  assert.deepEqual(p, { devModules: { nueva: false }, devService: { paused: true, message: 'm' } })
})
