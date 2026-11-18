import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { clasificarFallo, esperaReintento, motivoRechazo, textoGuardado } from '../shared/autoguardado.js'

// Novedad «autoguardado-reintento»: fallo de conectividad (se reintenta solo) vs rechazo del servidor (motivo real, sin reintento a ciegas).
const leer = (f) => fs.readFileSync(f, 'utf8')

test('clasifica: sin respuesta y 502/503/504 son de conexión; 4xx y otros, rechazo del servidor', () => {
  for (const s of [0, undefined, 502, 503, 504]) assert.equal(clasificarFallo({ status: s }), 'conexion', String(s))
  assert.equal(clasificarFallo(new TypeError('Failed to fetch')), 'conexion')
  assert.equal(clasificarFallo(null), 'conexion')
  for (const s of [400, 401, 403, 409, 413, 422, 500]) assert.equal(clasificarFallo({ status: s }), 'rechazo', String(s))
})

test('la espera crece (2, 4, 8… s) y nunca pasa de 30 s', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(esperaReintento), [2000, 4000, 8000, 16000, 30000])
  assert.equal(esperaReintento(99), 30000)
  assert.equal(esperaReintento(-3), 2000)
  assert.equal(esperaReintento('x'), 2000)
})

test('el motivo es el real del servidor (acotado) o un texto claro en español', () => {
  assert.equal(motivoRechazo({ status: 400, message: 'El nombre del campo no es válido.' }), 'El nombre del campo no es válido.')
  assert.equal(motivoRechazo({ message: 'a'.repeat(500) }).length, 200)
  assert.equal(motivoRechazo({ message: '  ' }), 'El servidor no aceptó los cambios.')
  assert.equal(motivoRechazo(undefined), 'El servidor no aceptó los cambios.')
})

test('los textos: sin conexión y rechazo con su motivo; el resto no tiene texto propio', () => {
  assert.equal(textoGuardado('sinconexion'), 'Sin conexión, se guardará solo cuando vuelva')
  assert.match(textoGuardado('rechazado', 'Dato inválido.'), /^No se pudo guardar: Dato inválido\./)
  assert.match(textoGuardado('rechazado'), /El servidor no aceptó los cambios/)
  assert.equal(textoGuardado('guardado'), null)
})

for (const f of ['src/pages/EditorActa.tsx', 'src/pages/v1/EditorActa.tsx']) {
  test(`${f}: todo lo nuevo va detrás de la bandera y sin ella el camino es el de siempre`, () => {
    const s = leer(f)
    assert.match(s, /const AUTO = useNovedad\('autoguardado-reintento'\)/)
    assert.match(s, /if \(!AUTO\) return setGuardado\('error'\)/) // sin la novedad: igual que hoy
    assert.match(s, /useReintentoAutoguardado\(AUTO, guardado,/)
    assert.match(s, /if \(ultimo\.current !== enviar\) return setGuardado\('pendiente'\)/) // se sigue escribiendo: se guarda la última versión
    assert.match(s, /clasificarFallo\(e\) === 'conexion'\) return setGuardado\('sinconexion'\)/)
    assert.match(s, /setMotivoGuardado\(motivoRechazo\(e\)\)/)
    assert.match(s, /AUTO && \(guardado === 'sinconexion' \|\| guardado === 'rechazado'\)/)
    assert.match(s, /guardado === 'error' \? 'Sin conexión: se guardará al volver'/) // el texto de hoy sigue
    assert.match(s, /data-guia=\{AUTO \? 'acta-autoguardado' : undefined\}/)
    assert.match(s, /await api\(`\/actas\/\$\{id\}`, \{ method: 'PUT', body: \{ datos: enviar \} \}\)/) // sigue enviando la última versión
  })
}

test('el gancho reintenta con espera creciente y al volver la red o la pestaña, y limpia sus escuchas', () => {
  const s = leer('src/lib/autoguardado.ts')
  assert.match(s, /esperaReintento\(intentos\.current\)/)
  assert.match(s, /addEventListener\('online'/)
  assert.match(s, /addEventListener\('visibilitychange'/)
  assert.match(s, /removeEventListener\('online'/)
  assert.match(s, /removeEventListener\('visibilitychange'/)
  assert.match(s, /if \(!activa\) return/)
  assert.ok(!/\b(alert|confirm|prompt)\(/.test(s))
})

test('la novedad está registrada: nueva, antes de «primera-apertura», con su guía solo en Actas y data-guia que existen', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'autoguardado-reintento')
  assert.ok(n && !n.interna && !n.retro)
  assert.ok(n.corto.split(' ').length <= 8)
  assert.deepEqual(n.requiere, ['actas-digitales'])
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) + 1].id, 'arranque-recuperable')
  assert.equal(NOVEDADES[NOVEDADES.indexOf(n) - 1].id, 'contratos-pagos-marcados')
  assert.equal(novedadAprobada({}, 'autoguardado-reintento'), false)
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].ruta, '/actas')
  assert.ok(leer('src/pages/EditorActa.tsx').includes("'acta-autoguardado'"))
  assert.ok(leer('src/pages/ActasDigitales.tsx').includes(`data-guia="${n.pasos[0].objetivo}"`))
  const pasos = GUIA.find((m) => m.modulo === 'actas').pasos.filter((x) => x.novedad === 'autoguardado-reintento')
  assert.equal(pasos.length, 1)
  assert.equal(pasos[0].objetivoActa, 'acta-autoguardado')
  for (const m of GUIA) if (m.modulo !== 'actas') assert.ok(!m.pasos.some((x) => x.novedad === 'autoguardado-reintento'))
})
