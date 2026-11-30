import assert from 'node:assert/strict'
import { test } from 'node:test'

// Novedad «guia-legal-solo-visible»: el paso «Legal» solo sale si la sección se pinta.
process.env.DATABASE_URL = ''

test('sin ella igual que hoy; con ella solo si hay alguna página legal aprobada', async () => {
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const { PAGINAS_LEGALES } = await import('../shared/legal.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-legal-solo-visible')
  assert.ok(n.interna && !n.pasos)
  for (const g of [GUIA, GUIA_ORDENADA]) {
    const m = g.find((x) => x.modulo === 'ajustes')
    const sale = (...aprobadas) => pasosDeModulo(m, { aprobada: (id) => aprobadas.includes(id), permitido: () => true, ruta: () => true }).some((p) => p.objetivo === 'legal-enlaces')
    // la guía anterior pide además «guia-cubre-todo» para este paso
    const base = g === GUIA ? ['guia-cubre-todo'] : []
    assert.equal(sale(...base), true)
    assert.equal(sale(...base, 'guia-legal-solo-visible'), false)
    for (const p of PAGINAS_LEGALES) assert.equal(sale(...base, 'guia-legal-solo-visible', p.novedad), true, p.novedad)
  }
})
