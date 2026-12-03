import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Novedad «evidencias-filtro-persona»: lista desplegable con quienes cargaron evidencias. Sin ella, como hoy.
test('quién cargó evidencias: novedad con guía y lista solo de quienes tienen fotos', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'evidencias-filtro-persona')
  assert.deepEqual(n.requiere, ['evidencias'])
  assert.ok(n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  const p = fs.readFileSync('src/pages/Evidencias.tsx', 'utf8')
  for (const trozo of ["useNovedad('evidencias-filtro-persona')", 'filter((a) => a.evidencias.length).map', 'conFiltroPersona && cargaron.some', 'data-guia="evid-persona"']) assert.ok(p.includes(trozo), trozo)
})
