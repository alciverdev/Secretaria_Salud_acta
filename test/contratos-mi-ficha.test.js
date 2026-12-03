import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Novedad «contratos-mi-ficha»: la persona titular consulta su contrato y descarga sus PDF. Sin ella, todo como hoy.
const leer = (f) => fs.readFileSync(f, 'utf8')

test('«Mi contrato»: novedad registrada con su guía y sus dependencias', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-mi-ficha')
  assert.deepEqual(n.requiere, ['contratos-ficha-unica', 'guia-segun-acceso', 'almacen-pdf-neutro'])
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.ok(n.pasos.length >= 1 && n.pasos.length <= 3)
  assert.ok(n.pasos.every((p) => p.ruta === '/mi-contrato'))
})

test('«Mi contrato»: el servidor la exige antes de pedir sesión y solo entrega lo de quien entra', () => {
  const rutas = leer('server/src/routes/contratos.js')
  assert.ok(rutas.indexOf("router.use('/mios', requireNovedad('contratos-mi-ficha'))") < rutas.indexOf("router.use(requireNovedad('contratos-carga'), requireAuth"))
  assert.ok(rutas.indexOf("router.get('/mios'") < rutas.indexOf("router.get('/:id'"))
  assert.match(rutas, /contratosDeUsuario\(req\.user\.id\)/)
  assert.match(leer('server/src/miFicha.js'), /novedadActiva\('contratos-mi-ficha'\)/)
})

test('«Mi contrato» más claro: novedad aparte, en pantalla y servidor, sin quitar el aviso a quien puede elegir', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'mi-contrato-mas-claro')
  assert.deepEqual(n.requiere, ['contratos-mi-ficha'])
  assert.ok(n.pasos.length === 1 && n.corto.split(/\s+/).length <= 8)
  assert.ok(leer('server/src/routes/contratos.js').includes("c.userId === req.user.id && !puedeElegir(req.user, c) && (await novedadActiva('mi-contrato-mas-claro'))"))
  const ficha = leer('src/pages/contratos/Ficha.tsx')
  assert.ok(ficha.includes("useNovedad('mi-contrato-mas-claro') && propia") && ficha.includes('!claro && vig?.diferencias.length') && ficha.includes('recoger ? <TextoLargo'))
})

test('«Mi contrato»: la ficha propia no trae botones de gestión', () => {
  const ficha = leer('src/pages/contratos/Ficha.tsx')
  for (const trozo of ['{propia ? null : <BotonEliminar', '!propia && d.activarCuenta', '!propia && d.puedeEscribirRp2', '!propia && d.activacion', '!propia && Boolean(vig.puedeElegir)', '!propia && d.puedePagos']) assert.ok(ficha.includes(trozo), trozo)
})
