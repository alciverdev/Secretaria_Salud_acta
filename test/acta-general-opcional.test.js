import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Novedad «acta-general-opcional»: el acta general se puede quitar de un subcomponente. Sin ella va en todos, como hoy.
test('sin la novedad el acta general va en todos, aunque esté la marca de quitada', async () => {
  const { formatosDeSub, SIN_ACTA_GENERAL } = await import('../shared/subcomponentes.js')
  const s = { nombre: 'Respel', formatos: [SIN_ACTA_GENERAL] }
  assert.ok(formatosDeSub(s, true).includes('acta-general'))
  assert.ok(!formatosDeSub(s, true).includes(SIN_ACTA_GENERAL))
})

test('con la novedad: quitada no sale; sin la marca sigue saliendo (nada se pierde al aprobar)', async () => {
  const { formatosDeSub, SIN_ACTA_GENERAL } = await import('../shared/subcomponentes.js')
  assert.deepEqual(formatosDeSub({ nombre: 'SQP', formatos: [SIN_ACTA_GENERAL] }, true, false, true), [])
  assert.ok(formatosDeSub({ nombre: 'SQP', formatos: [] }, true, false, true).includes('acta-general'))
  assert.ok(formatosDeSub({ nombre: 'Entorno', formatos: null }, true, false, true).includes('acta-general'))
})

test('registro, pantalla y servidor condicionados', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'acta-general-opcional')
  assert.ok(n && n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  assert.ok(fs.readFileSync('src/pages/Componentes.tsx', 'utf8').includes("useNovedad('acta-general-opcional')"))
  assert.ok(fs.readFileSync('server/src/routes/componentes.js', 'utf8').includes('formatos.push(SIN_ACTA_GENERAL)'))
})
