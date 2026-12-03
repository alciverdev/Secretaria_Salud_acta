import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Novedad «corrector-toda-el-acta»: el corrector revisa todos los cuadros de texto del acta. Sin ella, como estaba.
test('corrector en toda el acta: novedad nueva con guía, encima del corrector aprobado y condicionada', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'corrector-toda-el-acta')
  assert.deepEqual(n.requiere, ['actas-corrector-ortografico'])
  assert.ok(n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  assert.ok(fs.readFileSync('src/App.tsx', 'utf8').includes("todo={novedadAprobada(content, 'corrector-toda-el-acta')"))
  const c = fs.readFileSync('src/components/CorrectorOrtografico.tsx', 'utf8')
  for (const trozo of ["querySelectorAll('textarea, input')].filter(revisable).flatMap(deCampo)", 'todo = false', 'por revisar', '>Siguiente</button>', 'Cambiar a mano', 'Sugerencias de ortografía', 'No hay errores de ortografía', String.raw`/[\p{L}\p{M}\d_]/u`]) assert.ok(c.includes(trozo), trozo)
  // con la novedad el panel no deja omitir
  assert.ok(!/Omitir|Agregar al diccionario/.test(c.slice(c.indexOf('panel «Revisión», siempre activo'))))
})
