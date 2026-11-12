// NOVEDAD:contratos-carga (parte B) — lo puro de las pantallas: límite por tanda, tandas de 5, ZIP, edición de la ficha y guía.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { MAX_PDF_TANDA, MAX_FILAS, aFila, editableDe, erroresDe, leerZip, mensajeDeAnalisis, particionar, revisarTanda, esDeSistema, quitar, reiniciar, pagina, avisosDeZip, MENSAJE_SIN_ZIP, MENSAJE_ZIP_GRANDE, MAX_ZIP_BYTES, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO, MENSAJE_NO_ES_CONTRATO } from '../shared/contratos/index.js'

test('límite por tanda: 30 en un solo sitio; si se pasa, no entra ninguno y el aviso dice cuántos, el máximo y qué hacer', () => {
  assert.equal(MAX_PDF_TANDA, 30)
  assert.equal(revisarTanda(0, 30).ok, true)
  assert.equal(revisarTanda(10, 20).ok, true)
  const r = revisarTanda(0, 31)
  assert.equal(r.ok, false)
  assert.match(r.mensaje, /31/)
  assert.match(r.mensaje, /30/)
  assert.match(r.mensaje, /tandas/)
  const s = revisarTanda(25, 10)
  assert.equal(s.ok, false)
  assert.equal(s.total, 35)
  assert.match(s.mensaje, /25/)
  assert.match(s.mensaje, /No se agregó ninguno/)
})

test('tandas de 5 para guardar', () => {
  assert.equal(MAX_FILAS, 5)
  assert.deepEqual(particionar([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]).map((t) => t.length), [5, 5, 1])
  assert.deepEqual(particionar([]), [])
})

// un ZIP de verdad (con y sin compresión) armado a mano
function crearZip(archivos) {
  const partes = []
  const central = []
  let off = 0
  for (const { nombre, datos, metodo } of archivos) {
    const nom = Buffer.from(nombre)
    const comp = metodo === 8 ? zlib.deflateRawSync(datos) : datos
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(metodo, 8)
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(datos.length, 22); lh.writeUInt16LE(nom.length, 26)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(metodo, 10)
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(datos.length, 24); ch.writeUInt16LE(nom.length, 28); ch.writeUInt32LE(off, 42)
    central.push(ch, nom)
    partes.push(lh, nom, comp)
    off += 30 + nom.length + comp.length
  }
  const cd = Buffer.concat(central)
  const fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(off, 16)
  return new Uint8Array(Buffer.concat([...partes, cd, fin]))
}

test('ZIP: lista solo los PDF (sin __MACOSX ni ocultos), cuenta los que no lo son y los descomprime de a uno', async () => {
  const a = Buffer.from('%PDF-1.4 contenido A '.repeat(50))
  const b = Buffer.from('%PDF-1.4 contenido B')
  const zip = crearZip([
    { nombre: 'carpeta/uno.pdf', datos: a, metodo: 8 },
    { nombre: 'dos.PDF', datos: b, metodo: 0 },
    { nombre: 'notas.txt', datos: Buffer.from('hola'), metodo: 8 },
    { nombre: '__MACOSX/._uno.pdf', datos: Buffer.from('x'), metodo: 0 },
    { nombre: 'carpeta/', datos: Buffer.alloc(0), metodo: 0 },
  ])
  const r = leerZip(zip)
  assert.deepEqual(r.entradas.map((e) => e.nombre), ['uno.pdf', 'dos.PDF'])
  assert.equal(r.omitidas, 1) // notas.txt
  assert.equal(r.ignoradas, 1) // __MACOSX
  assert.deepEqual(Buffer.from(await r.entradas[0].leer()), a)
  assert.deepEqual(Buffer.from(await r.entradas[1].leer()), b)
  assert.throws(() => leerZip(new Uint8Array(50)), /no es un ZIP válido/)
  assert.ok(esDeSistema('a/.oculto.pdf') && esDeSistema('__MACOSX/x.pdf') && !esDeSistema('a/b.pdf'))
})

test('ZIP: un archivo que al descomprimirse pasa el tope se rechaza (ZIP bomba)', async () => {
  const grande = Buffer.alloc(200000, 65)
  const r = leerZip(crearZip([{ nombre: 'g.pdf', datos: grande, metodo: 8 }]), { maxPdf: 300000 })
  assert.equal(r.entradas.length, 1)
  // mismo ZIP pero con tope menor que lo real al inflar: la lectura falla aunque lo declarado cupiera
  const z = crearZip([{ nombre: 'g.pdf', datos: grande, metodo: 8 }])
  z.set(new Uint8Array([0x10, 0x00, 0x00, 0x00]), z.length - 22 - (46 + 5) + 24) // usize declarado = 16 bytes
  const m = leerZip(z, { maxPdf: 1000 })
  assert.equal(m.entradas.length, 1)
  await assert.rejects(() => m.entradas[0].leer(), /demasiado grande/)
})

test('edición de la ficha: texto en pantalla → fila para el servidor con números y obligaciones', () => {
  const ed = editableDe({ numeroContrato: '20260123', valorTotal: 12000000, mensualidad: null, plazoMeses: 6, plazoDias: 0, obligaciones: ['Uno', 'Dos'] })
  assert.equal(ed.valorTotal, '12000000')
  assert.equal(ed.mensualidad, '')
  assert.equal(ed.obligaciones, 'Uno\nDos')
  const f = aFila({ ...ed, obligaciones: 'Uno\n\n  Dos  \n' }, 7)
  assert.equal(f.valorTotal, 12000000)
  assert.equal(f.mensualidad, null)
  assert.deepEqual(f.obligaciones, ['Uno', 'Dos'])
  assert.equal(f.componenteId, 7)
  assert.equal(aFila(ed, '').componenteId, null)
  // la revisión avisa antes de enviar
  const e = erroresDe({ ...ed, valorTotal: '' })
  assert.ok(e.some((x) => x.campo === 'valorTotal'))
})

test('mensajes cuando el PDF no se puede leer', () => {
  assert.equal(mensajeDeAnalisis({ ok: false, ilegible: true }), MENSAJE_ILEGIBLE)
  assert.equal(mensajeDeAnalisis({ ok: false, fragmentado: true }), MENSAJE_FRAGMENTADO)
  assert.equal(mensajeDeAnalisis({ ok: false }), MENSAJE_NO_ES_CONTRATO)
  assert.equal(mensajeDeAnalisis({ ok: true }), '')
})

test('la guía de la novedad señala data-guia que existen en las pantallas y no hay alert/confirm/prompt ni consola en la carga', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-carga')
  const fuente = ['src/pages/Contratos.tsx', 'src/pages/contratos/Cargar.tsx', 'src/pages/contratos/Ficha.tsx'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  for (const p of n.pasos) assert.ok(fuente.includes(`data-guia="${p.objetivo}"`), `falta data-guia ${p.objetivo}`)
  assert.match(n.pasos.at(-1).texto, /30/)
  assert.doesNotMatch(fuente, /window\.(alert|confirm|prompt)|\b(alert|confirm|prompt)\(|console\./)
})

test('ZIP sin DecompressionStream (simulado): avisa en español y no lista ni cuenta nada', () => {
  const real = globalThis.DecompressionStream
  const z = crearZip([{ nombre: 'a.pdf', datos: Buffer.from('%PDF-1.4 x'), metodo: 0 }])
  try {
    globalThis.DecompressionStream = undefined
    assert.throws(() => leerZip(z), (e) => e.message === MENSAJE_SIN_ZIP)
  } finally {
    globalThis.DecompressionStream = real
  }
  assert.equal(MENSAJE_SIN_ZIP, 'Tu navegador no puede abrir ZIP: usa la carpeta o los PDF sueltos.')
  assert.equal(leerZip(z).entradas.length, 1)
})

test('ZIP: PDF de más de 30 MB, rutas peligrosas o de sistema y ZIP gigante tienen su propio aviso (no «no son PDF»)', () => {
  const z = crearZip([
    { nombre: 'ok.pdf', datos: Buffer.from('%PDF-1.4 ok'), metodo: 0 },
    { nombre: 'pesado.pdf', datos: Buffer.alloc(2000, 66), metodo: 0 },
    { nombre: '../fuera.pdf', datos: Buffer.from('x'), metodo: 0 },
    { nombre: '/abs/otro.pdf', datos: Buffer.from('x'), metodo: 0 },
    { nombre: 'C:' + String.fromCharCode(92) + 'x.pdf', datos: Buffer.from('x'), metodo: 0 },
    { nombre: '__MACOSX/._ok.pdf', datos: Buffer.from('x'), metodo: 0 },
    { nombre: 'a/.DS_Store', datos: Buffer.from('x'), metodo: 0 },
    { nombre: 'notas.txt', datos: Buffer.from('x'), metodo: 0 },
  ])
  const r = leerZip(z, { maxPdf: 1000 })
  assert.deepEqual(r.entradas.map((e) => e.nombre), ['ok.pdf'])
  assert.equal(r.grandes, 1)
  assert.equal(r.ignoradas, 5)
  assert.equal(r.omitidas, 1)
  const av = avisosDeZip('x.zip', r, 30)
  assert.ok(av.some((a) => /1 PDF del ZIP .* pesan más de 30 MB y no se leyeron/.test(a)))
  assert.ok(av.some((a) => /5 archivos del ZIP se ignoraron por su nombre o ruta/.test(a)))
  assert.ok(!av.some((a) => /no son PDF/.test(a)))
  assert.match(MENSAJE_ZIP_GRANDE, /200 MB/)
  assert.equal(MAX_ZIP_BYTES, 200 * 1024 * 1024)
})

test('los PDF de dentro de un ZIP cuentan para el máximo de 30', () => {
  const z = crearZip(Array.from({ length: 31 }, (_, i) => ({ nombre: `c${i}.pdf`, datos: Buffer.from('%PDF-1.4 ' + i), metodo: 0 })))
  const { entradas } = leerZip(z)
  assert.equal(entradas.length, 31)
  assert.equal(revisarTanda(0, entradas.length).ok, false)
  assert.equal(revisarTanda(0, 30).ok, true)
})

test('«Empezar otra tanda» y «Quitar»: la tanda baja, no se quita lo que se lee ni lo guardado, y tras reiniciar cabe otra de 30', () => {
  const lista = [{ id: 1, estado: 'listo' }, { id: 2, estado: 'leyendo' }, { id: 3, estado: 'listo', res: { estado: 'creado' } }, { id: 4, estado: 'rechazado' }]
  assert.equal(quitar(lista, 1).length, 3)
  assert.equal(quitar(lista, 4).length, 3)
  assert.equal(quitar(lista, 2).length, 4)
  assert.equal(quitar(lista, 3).length, 4)
  assert.equal(quitar(lista, 99).length, 4)
  const llena = Array.from({ length: 30 }, (_, i) => ({ id: i, estado: 'listo' }))
  assert.equal(revisarTanda(llena.length, 1).ok, false)
  assert.equal(revisarTanda(quitar(llena, 0).length, 1).ok, true)
  const e = reiniciar()
  assert.deepEqual([e.items, e.avisos, e.limite], [[], [], ''])
  assert.equal(revisarTanda(e.items.length, 30).ok, true)
})

test('lista de contratos por páginas de 10', () => {
  const l = Array.from({ length: 41 }, (_, i) => i)
  const p = pagina(l, 1, 10)
  assert.equal(p.items.length, 10)
  assert.equal(p.paginas, 5)
  assert.equal(p.total, 41)
  assert.deepEqual(pagina(l, 5, 10).items, [40])
  assert.equal(pagina(l, 99, 10).pagina, 5)
  assert.equal(pagina(l, 0, 10).pagina, 1)
  assert.deepEqual(pagina([], 3, 10), { items: [], pagina: 1, paginas: 1, total: 0 })
})

test('controles táctiles de contratos: nada de min-h-11 (mide 42 px); todo en min-h-[44px]', () => {
  for (const f of ['src/pages/Contratos.tsx', 'src/pages/contratos/Cargar.tsx', 'src/pages/contratos/Ficha.tsx']) {
    const t = fs.readFileSync(f, 'utf8')
    assert.doesNotMatch(t, /min-h-11(?![\w[])/, f)
    assert.match(t, /min-h-\[44px\]/, f)
  }
})

// ---------- NOVEDAD:contratos-actas-inicio (parte B): pantallas y guía ----------
const leer = (f) => fs.readFileSync(f, 'utf8')

test('actas de inicio: la novedad ya no es interna, requiere la carga, va a quien tiene el permiso y trae 3 pasos con data-guia que existen', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'contratos-actas-inicio')
  assert.ok(n)
  assert.ok(!n.interna)
  assert.ok(n.requiere.includes('contratos-carga'))
  assert.deepEqual(n.perm, ['usuarios.admin', 'contratos.actas'])
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(n.pasos.length, 3)
  const fuente = ['src/pages/Contratos.tsx', 'src/pages/contratos/Actas.tsx'].map(leer).join('\n')
  for (const p of n.pasos) assert.ok(fuente.includes(`data-guia="${p.objetivo}"`), `falta data-guia ${p.objetivo}`)
  assert.deepEqual(n.pasos.map((p) => p.ruta), ['/contratos', '/contratos/actas', '/contratos/actas'])
  assert.notEqual(n.pasos[1].objetivo, n.pasos[2].objetivo)
  // la vista previa existe siempre (vacía y con ejemplo rotulado cuando no hay datos)
  assert.match(leer('src/pages/contratos/Actas.tsx'), /<h3 data-guia="actas-vista-previa" data-vacio=/)
  // la guía apunta a elementos chicos, nunca al bloque alto: el botón «Carpeta» y el encabezado
  const t = leer('src/pages/contratos/Actas.tsx')
  assert.match(t, /<button ref=\{botonCarpeta\} data-guia="actas-origen"/)
  assert.doesNotMatch(t, /<(div|section)[^>]*data-guia="actas-(origen|vista-previa)"/)
  assert.match(n.pasos[2].ejemplo.etiqueta, /ilustrativo/i)
  assert.doesNotMatch(JSON.stringify(n.pasos), /\d{7,}/) // sin cédulas ni números reales
})

test('actas de inicio: el botón y la ruta solo con la novedad aprobada y el permiso; sin ellos la lista queda como hoy', () => {
  const t = leer('src/pages/Contratos.tsx')
  assert.match(t, /puedeActas = novedadAprobada\(content, 'contratos-actas-inicio'\) && puede\(usuario, 'contratos\.actas'\)/)
  assert.match(t, /puedeActas \? <a data-guia="cargar-actas" href="#\/contratos\/actas"/)
  assert.match(t, /resto === 'actas'\) return novedadAprobada\(content, 'contratos-actas-inicio'\) && puede\(usuario, 'contratos\.actas'\) \? <Actas \/> : <ListaContratos \/>/)
  assert.match(leer('src/lib/acceso-rutas.ts'), /puede\(u, 'contratos\.actas'\)/)
  assert.match(t, /NOVEDAD:contratos-actas-inicio/)
})

test('actas de inicio: la ficha muestra fechas, supervisor, cronograma y garantías solo si vienen en la respuesta', () => {
  const t = leer('src/pages/contratos/Ficha.tsx')
  assert.match(t, /d\.fechas \?/)
  assert.match(t, /d\.cronograma \?/)
  assert.match(t, /d\.garantias\?\.length/)
  assert.match(t, /Supervisor actual/)
  assert.match(leer('src/lib/contratos/formato.ts'), /completa: 'Cuenta completa: lista para activar'/)
})

test('actas de inicio: la pantalla guarda de 5 en 5, confirma con el diálogo propio, usa el lector común y respeta las reglas táctiles', () => {
  const t = leer('src/pages/contratos/Actas.tsx')
  assert.match(t, /particionar\(porGuardar, MAX_FILAS_ACTAS\)/)
  assert.match(t, /\/contratos\/actas\/analizar/)
  assert.match(t, /\/contratos\/actas\/guardar/)
  assert.match(t, /entradasDe, textoDePdf/)
  assert.match(t, /ConfirmarGuardar/)
  assert.match(t, /aria-live="polite"/)
  assert.match(t, /Empezar otra tanda/)
  assert.match(t, /Quitar de la tanda/)
  assert.match(t, /Carga primero el contrato/)
  assert.match(t, /min-h-\[44px\]/)
  assert.doesNotMatch(t, /min-h-11(?![\w[])/)
  assert.doesNotMatch(t, /window\.(alert|confirm|prompt)|\b(alert|confirm|prompt)\(|console\./)
  assert.match(t, /NOVEDAD:contratos-actas-inicio/)
})

test('actas de inicio: el permiso contratos.actas se ofrece con su texto y solo con su novedad', async () => {
  const v = await import('../shared/visitas.js')
  const lista = Object.values(v).find((x) => Array.isArray(x) && x.some((p) => p?.id === 'contratos.actas'))
  const p = lista.find((x) => x.id === 'contratos.actas')
  assert.equal(p.novedad, 'contratos-actas-inicio')
  assert.match(p.label, /actas de inicio/)
  assert.ok(p.desc.length > 20)
})

test('actas de inicio: una fila rechazada por el servidor se puede corregir y reintentar; las cargadas no', () => {
  const t = leer('src/pages/contratos/Actas.tsx')
  assert.match(t, /const editar = \(x: Item\) => \(x\.res\?\.estado === 'error' \? \{ res: undefined, incluir: true \} : \{\}\)/)
  assert.equal((t.match(/\.\.\.editar\(x\)/g) ?? []).length, 4) // cambiarS, cambiarL, quitarEn, ponerEn
  assert.match(t, /porGuardar = listos\.filter\(\(x\) => x\.incluir && !x\.res\)/) // creado/ya-existia siguen fuera
})
