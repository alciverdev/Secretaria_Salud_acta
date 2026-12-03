import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Novedad «contratos-textos-recogidos»: en la ficha de «Contratos» los textos largos salen recogidos. Sin ella, como hoy.
test('textos recogidos en la ficha: novedad registrada con guía y solo fuera de «Mi contrato»', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-textos-recogidos')
  assert.deepEqual(n.requiere, ['contratos-carga'])
  assert.ok(!n.interna && n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  const ficha = fs.readFileSync('src/pages/contratos/Ficha.tsx', 'utf8')
  for (const trozo of ["useNovedad('contratos-textos-recogidos') && !propia", 'const recoger = claro || recogidosAdmin', '<SeccionCdp v={vig} claro={recoger} />', 'recoger ? <TextoLargo', 'data-guia="ficha-texto-largo"']) assert.ok(ficha.includes(trozo), trozo)
})
