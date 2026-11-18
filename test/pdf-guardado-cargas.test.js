import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

// NOVEDAD:pdf-guardado-cargas — la casilla «¿Guardar el PDF cargado?»: registro, guía solo a quien carga, y lo que hacen de verdad las tres pantallas (revisado en el código fuente: las .tsx no se pueden ejecutar aquí).
const leer = (f) => fs.readFileSync(f, 'utf8')
const PANTALLAS = ['src/pages/contratos/Cargar.tsx', 'src/pages/contratos/Actas.tsx', 'src/pages/contratos/Adiciones.tsx']

test('registro: nueva, con guía, justo después de almacen-pdf-neutro y antes de primera-apertura, y la requiere', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((n) => n.id)
  const i = ids.indexOf('pdf-guardado-cargas')
  assert.equal(ids[i - 1], 'almacen-pdf-neutro')
  assert.equal(ids[i + 1], 'primera-apertura')
  const n = NOVEDADES[i]
  assert.ok(!n.interna)
  assert.ok(n.requiere.includes('almacen-pdf-neutro'))
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.cargar', 'contratos.actas', 'contratos.adiciones'])
  assert.ok(n.corto.split(' ').length <= 8, n.corto)
  assert.deepEqual(n.pasos.map((p) => p.ruta), ['/contratos/cargar', '/contratos/actas', '/contratos/adiciones'])
  assert.ok(n.pasos.every((p) => p.ejemplo.etiqueta.startsWith('Ejemplo ilustrativo')))
  assert.match(leer('package.json'), /test\/pdf-guardado-cargas\.test\.js/)
  assert.match(leer('package.json'), /test\/almacen-pdf-postgres\.test\.js/)
})

test('guía: cada paso solo sale a quien carga ese documento (o al administrador general) y señala data-guia que existen', async () => {
  const { GUIA, guiaCompleta } = await import('../shared/guia.js')
  const pasos = GUIA.find((m) => m.modulo === 'contratos').pasos.filter((p) => p.novedad === 'pdf-guardado-cargas')
  assert.deepEqual(pasos.map((p) => p.perm[1]), ['contratos.cargar', 'contratos.actas', 'contratos.adiciones'])
  assert.ok(pasos.every((p) => p.perm.includes('usuarios.admin') && p.objetivo[0] === 'guardar-pdf'))
  const base = ['guia-por-modulo', 'contratos-carga', 'contratos-actas-inicio', 'contratos-adiciones', 'almacen-pdf-neutro', 'pdf-guardado-cargas']
  const ctx = (permisos, aprobadas = base) => ({ aprobada: (id) => aprobadas.includes(id), permitido: (p) => permisos.includes(p), ruta: () => true })
  const rutas = (c) => guiaCompleta(c, 'contratos').filter((p) => p.titulo === '¿Guardar el PDF?').map((p) => p.ruta)
  assert.deepEqual(rutas(ctx(['contratos.cargar'])), ['/contratos/cargar'])
  assert.deepEqual(rutas(ctx(['contratos.actas'])), ['/contratos/actas'])
  assert.deepEqual(rutas(ctx(['contratos.adiciones'])), ['/contratos/adiciones'])
  assert.deepEqual(rutas(ctx(['usuarios.admin'])).sort(), ['/contratos/actas', '/contratos/adiciones', '/contratos/cargar'])
  assert.deepEqual(rutas(ctx(['contratos.ver'])), []) // quien solo ve fichas no tiene estas pantallas
  assert.deepEqual(rutas(ctx(['contratos.cargar'], base.filter((x) => x !== 'pdf-guardado-cargas'))), []) // sin la novedad, nada
  // los data-guia existen en el código: el nuevo (la casilla) y el existente (la vista previa)
  assert.match(leer('src/components/GuardarPdf.tsx'), /data-guia="guardar-pdf"/)
  for (const [f, previa] of [['Cargar', 'contratos-vista-previa'], ['Actas', 'actas-vista-previa'], ['Adiciones', 'adiciones-vista-previa']]) assert.ok(leer(`src/pages/contratos/${f}.tsx`).includes(`data-guia="${previa}"`), previa)
})

test('el componente: «No guardar» viene marcado, 44 px, sin alert/confirm/prompt, y sin la novedad no se pinta', () => {
  const c = leer('src/components/GuardarPdf.tsx')
  assert.match(c, /noGuardar = true/) // marcado por defecto
  assert.match(c, /useNovedad\('pdf-guardado-cargas'\)/)
  assert.match(c, /if \(!on\) return null/)
  assert.match(c, /min-h-\[44px\]/)
  assert.match(c, /¿Guardar el PDF cargado\?/)
  assert.match(c, /No guardar/)
  assert.match(c, /LIMITE_ENVIO_PDF_BYTES/) // avisa el límite real de envío
  assert.match(c, /puede pesar hasta \{MAX_MB\} MB/) // visible con la casilla marcada o no, desde que se elige el PDF
  assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(c))
})

test('las tres pantallas: la casilla va junto a cada vista previa y el PDF solo viaja si se desmarcó «No guardar» con la novedad aprobada', () => {
  const tipos = { 'Cargar.tsx': 'contrato', 'Actas.tsx': 'acta-inicio', 'Adiciones.tsx': 'adicion' }
  for (const f of PANTALLAS) {
    const s = leer(f)
    const t = tipos[path(f)]
    assert.match(s, /<GuardarPdf tamano=\{it\.tamano\} noGuardar=\{it\.noGuardar !== false\}/, f) // sin tocar = No guardar
    assert.match(s, /noGuardar\?: boolean/, f)
    // la única llamada que manda el PDF exige la novedad, que la persona lo haya pedido y que el documento ya esté guardado
    const envios = s.match(/guardarPdfDe\(/g) ?? []
    assert.equal(envios.length, 1, f)
    assert.match(s, new RegExp(`guardarPdfDe && it\\.noGuardar === false|guardarPdfOn && it\\.noGuardar === false && \\(res\\.estado === 'creado' \\|\\| res\\.estado === 'ya-existia'\\) && res\\.contratoId\\) poner\\(it\\.id, \\{ pdf: await guardarPdfDe\\(\\{ tipoCarga: '${t}'`), f)
    // lo que ya viajaba sigue igual: solo el texto leído, nunca el archivo, en la lectura y el análisis
    assert.ok(!/analizar'[^)]*bytes/.test(s), f)
    assert.ok(!/alert\(|confirm\(|prompt\(/.test(s.replace(/\/\/.*$/gm, '')), f)
  }
  assert.match(leer('src/pages/contratos/Adiciones.tsx'), /numero: Number\(it\.ed\.numeroAdicion\)/)
  const g = leer('src/lib/contratos/guardarPdf.ts')
  assert.match(g, /LIMITE_ENVIO_PDF_BYTES/)
  assert.match(g, /application\/pdf/) // cuerpo binario crudo, sin base64
  assert.ok(!/base64/i.test(g.replace(/\/\/.*$/gm, '')))
  assert.match(g, /\/archivos-pdf\?/)
  assert.ok(g.includes('catch')) // nunca lanza: el contrato ya quedó guardado
})

const path = (f) => f.split('/').pop()

test('el texto de la introducción depende de la novedad (apagada = el de siempre) y la guía espera la casilla', () => {
  for (const f of PANTALLAS) {
    const s = leer(f)
    assert.match(s, /guardarPdfOn \? 'Solo se envía el PDF si desmarcas «No guardar»; si lo dejas marcado, solo se lee su texto\.' : 'El PDF no se guarda ni sale de tu equipo: solo se lee su texto\.'/, f)
  }
  assert.match(leer('src/lib/guia.tsx'), /esperaCasilla/) // la casilla aparece al elegir el PDF y se resalta entonces
})
