import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

// NOVEDAD:cdp-carga / rp-carga / cdp-rp-ocr — los lectores (solo texto), los cruces, el catálogo y las zonas. SOLO textos y coordenadas INVENTADOS (la forma de los documentos reales, nunca sus datos).
process.env.DATABASE_URL = ''
const M = await import('../shared/contratos/index.js')
const leer = (f) => fs.readFileSync(f, 'utf8')

// forma de un CDP digital limpio y de uno con los errores típicos del OCR
const RELLENO = ' Texto de relleno inventado para completar la hoja de ejemplo sin datos reales.'.repeat(3)
const CDP_LIMPIO = `CERTIFICADO DE DISPONIBILIDAD PRESUPUESTAL Certificado No. 234 Fecha de Vencimiento 31/12/2026 Vigencia Fiscal: 2026 Fecha de Expedición: 20 de enero de 2026
Objeto: CODIGO BPIN: 2026000000099 - PROYECTO INVENTADO MGA: 1999999; CUIPO: 2.3.2.02 Solicitante: SECRETARIA DE EJEMPLO
05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO 48.123.724,00 TOTAL CERTIFICADO 48.123.724,00${RELLENO}`
const CDP_CON_ERRORES = `CERTIFICADO DE DISPONIBILIDAD PRESUPUESTAL Certificado No. 1 234 Fecha de Vencimiento 31/12/2026 Prórroga: 0 Vigencia Fiscal: 2.026 Fecha de Expedición: 20 ene. 2026
Objeto: CODIGO BPIN: 2O26OOOOOOO99 - PROYECTO INVENTADO MGA: 1999999; CUIBO: 2.3.2.02 Solicitante: SECRETARIA DE EJEMPLO
05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO 48.123.724,00 TOTAL CERTIFICADO 48.123.724,00${RELLENO}`
const RP_ESCANEADO = `ALCALDIA DE PRUEBA REGISTRO PRESUPUESTAL DE COMPROMISOS Registro No. 99012 Vigencia: 2.026 Fecha de Compromiso: 25 delseptiembre de 2026
Beneficiario — PERSONA DE EJEMPLO UNO Nit: 1.000.000.001 No. C.D.P. : 2l4 Fecha de Expedición del C.D.P.: 20 de enero de 2026
Tipo de Compromiso ADICION CONT.ELECTRONICO ADICION CONT. ELECTRONICO: 2026000777-1 Fecha:25/09/2026 Vence: 22/12/2026
Objeto: CODIGO BPIN: 2026000000099 - PROYECTO INVENTADO MGA: 1999999; CUIBO: 2.3.2.02
05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO 10.169.080,00
Clasificadores 2.3.2.02.02.009 10.169.080,00
Programación de Pagos Septiembre $2.445.728,00 Octubre 3.861.676,00 Noviembre 3.861.676,00`

test('CDP: el texto limpio y el que trae errores típicos del OCR dan el mismo documento (las dos fuentes alimentan al mismo lector)', () => {
  const a = M.analizarCdp(CDP_LIMPIO)
  const b = M.analizarCdp(CDP_CON_ERRORES)
  assert.equal(a.util, true)
  assert.equal(b.util, true)
  for (const c of [a.campos, b.campos]) {
    assert.equal(c.numero, '234')
    assert.equal(c.fecha, '2026-01-20')
    assert.equal(c.valor, 48123724)
    assert.equal(c.vigencia, '2026')
    assert.equal(c.cuipo, '2.3.2.02')
    assert.equal(c.mga, '1999999')
    assert.equal(c.rubro, '05-3.8.1.1.1.1-2.3.2.02.02.009.41-20')
  }
  assert.equal(a.campos.bpin, '2026000000099')
  assert.equal(b.campos.bpin, '2026000000099') // O→0 en un campo numérico
  assert.ok(b.advertencias.some((x) => x.campo === 'numero' && x.nivel === 'revisar')) // «1 234»: se lee 234 y se pide confirmarlo
})

test('RP escaneado: número, fecha pegada, nit, contrato-adición, CDP, rubro, programación y tipo', () => {
  const r = M.analizarRp(RP_ESCANEADO)
  assert.equal(r.util, true)
  const c = r.campos
  assert.equal(c.numero, '99012')
  assert.equal(c.fecha, '2026-09-25') // «25 delseptiembre de 2026»
  assert.equal(c.vigencia, '2026') // «2.026»
  assert.equal(c.nit, '1000000001')
  assert.equal(c.cdpNumero, '214') // «2l4» → 214
  assert.equal(c.cdpFecha, '2026-01-20')
  assert.equal(c.contratoNumero, '2026000777')
  assert.equal(c.adicionNumero, '1')
  assert.equal(c.tipo, 'adicional')
  assert.equal(c.valor, 10169080)
  assert.equal(c.cuipo, '2.3.2.02') // «CUIBO»
  assert.deepEqual(c.programacion.map((p) => p.valor), [2445728, 3861676, 3861676])
  assert.equal(c.programacion.reduce((s, p) => s + p.valor, 0), c.valor) // la suma de la programación = el valor del RP
  assert.equal(r.advertencias.filter((a) => a.nivel === 'revisar').length, 0)
  // si la programación no suma, avisa
  const malo = M.analizarRp(RP_ESCANEADO.replace('Noviembre 3.861.676,00', 'Noviembre 3.861.000,00'))
  assert.ok(malo.advertencias.some((a) => a.campo === 'programacion'))
})

test('la capa de texto basura de un escaneo no es «útil»: pasa al escaneado; una imagen sin texto lo dice claro', () => {
  const basura = M.analizarCdp('CERTIFIC aDO DE DISPOMBSLIDAD PRLSUPUESTAL No 12 ' + 'ruido xq '.repeat(60))
  assert.equal(basura.util, false)
  const imagen = M.analizarRp('')
  assert.equal(imagen.sinTexto, true)
  assert.equal(imagen.util, false)
  assert.match(imagen.advertencias[0].mensaje, /imagen escaneada/)
  assert.match(M.MENSAJE_SIN_TEXTO_A_MANO, /imagen escaneada: revisa cada dato contra la imagen/)
  // los lectores nunca lanzan
  for (const x of [null, undefined, 42, {}, 'x'.repeat(300000)]) assert.doesNotThrow(() => [M.analizarCdp(x), M.analizarRp(x)])
})

test('dinero y fechas: formato colombiano y de EE. UU., en letras, abreviadas y numéricas', () => {
  assert.equal(M.parsearDinero('$30.893.408,00'), 30893408)
  assert.equal(M.parsearDinero('30,893,408.00'), 30893408)
  assert.equal(M.parsearDinero('3861676'), 3861676)
  assert.equal(M.parsearFecha('20 ene. 2026'), '2026-01-20')
  assert.equal(M.parsearFecha('25 delseptiembre de 2026'), '2026-09-25')
  assert.equal(M.parsearFecha('31/12/2026'), '2026-12-31')
  assert.equal(M.parsearFecha('12/31/2026'), '2026-12-31') // mes/día/año si el segundo pasa de 12
  assert.equal(M.parsearFecha('31/02/2026'), '')
})

test('validar CDP y RP: número, valor y fecha; el RP exige el CDP y el tipo', () => {
  assert.equal(M.validarCdp({ numero: '234', valor: '48.123.724', fecha: '2026-01-20' }).ok, true)
  assert.equal(M.validarCdp({ numero: '2x4', valor: 0, fecha: '20/01/2026' }).errores.length, 3)
  const rp = M.validarRp({ numero: '1370', valor: 30893408, fecha: '2026-01-20', cdpNumero: '234', tipo: 'inicial', programacion: [{ mes: 'Septiembre', anio: 2026, valor: 100 }], nit: '1.000.000.001' })
  assert.equal(rp.ok, true)
  assert.equal(rp.datos.nit, '1000000001')
  assert.equal(rp.datos.programacion[0].mes, 'septiembre')
  assert.deepEqual(M.validarRp({ numero: '1', valor: 5, fecha: '2026-01-20' }).errores.map((e) => e.campo), ['cdpNumero', 'tipo'])
})

test('lo ya conocido: se asocia por número, lo del acta manda y, si el documento difiere, se conserva lo cargado con «Revisar» y ambos valores', () => {
  const docs = [
    { contratoId: 1, ficha: { cdpNumero: '234', cdpFecha: '2026-01-19', rubro: '2.3.2', concepto: 'Concepto del contrato' }, acta: { cdp: { numero: '234', valor: 48123724, fecha: '2026-01-20' }, rp: { numero: '1370', valor: 30893408, fecha: '2026-01-25' }, rubro: '2.3.2.02', concepto: '' }, adiciones: [{ numeroAdicion: 1, cdp: { numero: '234' }, rp2: { numero: '10027', valor: 10169080 }, datos: { rubro: '2.3.2.02' } }] },
  ]
  const refs = docs.flatMap((d) => M.referenciasDeContrato(d).map((r) => ({ ...r, contratoId: d.contratoId })))
  const c = M.conocidoDeRefs('cdp', '0234', refs)
  assert.deepEqual(c.contratos, [1])
  assert.deepEqual(c.campos.valor, { valor: 48123724, origen: 'acta' })
  assert.equal(c.campos.fecha.origen, 'acta') // el acta manda sobre la ficha
  assert.equal(c.campos.concepto.origen, 'contrato') // el acta no trae concepto: sale del contrato
  const rp1 = M.conocidoDeRefs('rp', '1370', refs)
  assert.equal(rp1.campos.tipo.valor, 'inicial')
  assert.equal(rp1.campos.cdpNumero.valor, '234')
  const rp2 = M.conocidoDeRefs('rp', '10027', refs)
  assert.equal(rp2.campos.tipo.valor, 'adicional')
  assert.equal(rp2.campos.fecha, undefined) // el RP 2 de la adición no trae fecha: la pone el documento
  const comb = M.combinarConConocido('cdp', { numero: '234', valor: 40000000, fecha: '2026-01-20', bpin: '2026000000099' }, c)
  assert.equal(comb.efectivo.valor, 48123724) // no se sobrescribe lo cargado
  assert.equal(comb.origenes.valor, 'acta')
  assert.equal(comb.origenes.bpin, 'documento')
  assert.deepEqual(comb.avisos.map((a) => [a.campo, a.documento, a.conocido]), [['valor', 40000000, 48123724]])
  assert.deepEqual(comb.faltantes, [])
  // sin lo conocido, el documento es la fuente
  const solo = M.combinarConConocido('rp', { numero: '5', valor: 9 }, M.conocidoDeRefs('rp', '5', refs))
  assert.deepEqual(solo.faltantes.sort(), ['cdpNumero', 'fecha', 'tipo'])
  assert.match(M.avisoDeDiferencia({ valor: 1, fecha: '2026-01-20' }, { valor: 2, fecha: '2026-01-20', origen: 'adicion:1' }), /de la adición 1/)
})

test('catálogo de valores conocidos: corrige por cercanía, sin empate y siempre a la vista', () => {
  const cat = { bpin: ['202600000000099', '202600000000123'], mga: ['1999999'], cuipo: ['2.3.2.02'], rubro: [], vigencia: ['2026'] }
  // el OCR perdió ceros: «2026000000099» vs el conocido «202600000000099»
  const r = M.aplicarCatalogo({ bpin: '2026000000099', mga: '1999999', cuipo: '2.3.2.0', vigencia: '2026' }, cat)
  assert.equal(r.campos.bpin, '202600000000099')
  assert.equal(r.campos.cuipo, '2.3.2.02')
  assert.deepEqual(r.corregidos.map((x) => [x.campo, x.leido, x.conocido]), [['bpin', '2026000000099', '202600000000099'], ['cuipo', '2.3.2.0', '2.3.2.02']])
  assert.equal(M.aplicarCatalogo({ bpin: '202600000000099' }, cat).corregidos.length, 0) // ya es conocido
  assert.equal(M.aplicarCatalogo({ bpin: '999999999999999' }, cat).corregidos.length, 0) // nada se parece
  assert.equal(M.aplicarCatalogo({ bpin: '202600000000111' }, { bpin: ['202600000000112', '202600000000113'] }).corregidos.length, 0) // empate: no se adivina
  assert.equal(M.distanciaEdicion('kitten', 'sitting'), 3)
})

test('cruces del RP con su CDP: BPIN, MGA y CUIPO deben ser los mismos; si difieren, «Revisar» con ambos', () => {
  const rp = M.analizarRp(RP_ESCANEADO).campos
  assert.deepEqual(M.crucesRpCdp(rp, { numero: '214', bpin: '2026000000099', mga: '1999999', cuipo: '2.3.2.02', vigencia: '2026' }), [])
  const r = M.crucesRpCdp(rp, { numero: '214', bpin: '2026000000098', mga: '1999999', cuipo: '2.3.2.02' })
  assert.equal(r.length, 1)
  assert.match(r[0].mensaje, /2026000000099.*2026000000098/)
  assert.deepEqual(M.crucesRpCdp(rp, null), [])
})

test('zonas por etiqueta con coordenadas inventadas: la zona queda a la derecha de la etiqueta, y confianza y recorte salen de las palabras', () => {
  const p = (texto, x0, y0, x1, conf = 90) => ({ texto, conf, x0, y0, x1, y1: y0 + 20 })
  const palabras = [p('Registro', 10, 100, 80), p('No.', 90, 100, 120), p('99012', 130, 100, 200, 62), p('Nit:', 300, 100, 340), p('1.000.000.001', 350, 100, 480), p('Fecha', 10, 160, 60), p('de', 70, 160, 90), p('Compromiso:', 100, 160, 230), p('25', 240, 160, 260), p('septiembre', 270, 160, 360), p('de', 370, 160, 390), p('2026', 400, 160, 440)]
  const z = M.zonaTrasEtiqueta(palabras, ['registro', 'no'], 1000)
  assert.ok(z.x0 >= 120 && z.x1 >= 480 && z.y0 <= 100 && z.y1 >= 120)
  assert.equal(M.textoEnZona(palabras, z).split(' ')[0], '99012')
  const zf = M.zonaTrasEtiqueta(palabras, ['fecha', 'de', 'compromiso'], 1000)
  assert.equal(M.valorDeZona('fecha', M.textoEnZona(palabras, zf)), '2026-09-25')
  assert.equal(M.valorDeZona('digitos', 'O99O12'), '99012') // O→0 solo en campos numéricos
  assert.equal(M.valorDeZona('dinero', '$ 3.861.676,00'), 3861676)
  assert.equal(M.zonaTrasEtiqueta(palabras, ['no', 'existe']), null)
  // reconciliación: si la zona difiere, se conserva el texto completo y el campo queda dudoso
  const rec = M.reconciliarZonas({ numero: '99012', nit: '' }, { numero: '99013', nit: '1000000001', fecha: null })
  assert.equal(rec.campos.numero, '99012')
  assert.equal(rec.campos.nit, '1000000001')
  assert.deepEqual(rec.dudosos.map((d) => d.campo), ['numero'])
  // evidencia: caja y confianza de donde salió el dato
  const ev = M.evidenciaPorCampo(palabras, { numero: '99012', nit: '1000000001', fecha: '2026-09-25' })
  assert.equal(ev.numero.conf, 62)
  assert.equal(M.esDudoso(ev.numero), true) // confianza baja
  assert.equal(M.esDudoso(ev.nit), false)
  assert.equal(M.esDudoso(undefined), true) // sin caja de imagen
})

test('el usuario no ve la sigla «OCR»: ni en la pantalla, ni en la guía, ni en las novedades, ni en los mensajes del lector', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const visible = (s) => String(s).replace(/\/\/.*$/gm, '') // los comentarios del código pueden decir «ocr»
  const sinOcr = (t, donde) => assert.ok(!/\bOCR\b/i.test(t), `«OCR» visible en ${donde}`)
  // la pantalla: solo los textos (cadenas y JSX), no los nombres internos (origen === 'ocr', leerConOcr…)
  const pantalla = visible(leer('src/pages/contratos/CargarCdpRp.tsx'))
  for (const m of pantalla.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*?)\1/g)) if (/\s/.test(m[2])) sinOcr(m[2], 'CargarCdpRp.tsx')
  // el texto suelto dentro del JSX (entre etiquetas)
  for (const m of pantalla.matchAll(/>([^<>{}\n]*[a-záéíóú][^<>{}\n]*)</gi)) if (!/[;=]|\bRecord\b|\bPartial\b/.test(m[1])) sinOcr(m[1], 'CargarCdpRp.tsx (JSX)')
  assert.match(pantalla, /Escaneado \(imagen\)/)
  assert.match(pantalla, /Leer con/)
  for (const n of NOVEDADES.filter((x) => ['cdp-rp-tablas', 'cdp-rp-permiso-carga', 'cdp-carga', 'rp-carga', 'cdp-rp-ocr'].includes(x.id))) {
    sinOcr([n.titulo, n.corto, n.desc, ...(n.pasos ?? []).flatMap((p) => [p.titulo, p.texto, p.ejemplo?.etiqueta, ...(p.ejemplo?.filas ?? []).flatMap((f) => [f.principal, f.secundario])])].join(' '), `novedad ${n.id}`)
  }
  for (const p of GUIA.find((m) => m.modulo === 'contratos').pasos.filter((x) => String(x.novedad).startsWith('cdp') || x.novedad === 'rp-carga')) sinOcr([p.titulo, p.texto, p.ejemplo?.etiqueta, ...(p.ejemplo?.filas ?? []).flatMap((f) => [f.principal, f.secundario])].join(' '), `guía ${p.novedad}`)
  for (const t of [M.MENSAJE_SIN_TEXTO, M.MENSAJE_SIN_TEXTO_A_MANO, M.MENSAJE_NO_ES_CDP, M.MENSAJE_NO_ES_RP, ...M.crucesRpCdp({ bpin: '1' }, { bpin: '2' }).map((a) => a.mensaje), ...M.analizarRp(RP_ESCANEADO.replace('Noviembre 3.861.676,00', 'Noviembre 3.000.000,00')).advertencias.map((a) => a.mensaje)]) sinOcr(t, 'mensajes del lector')
  assert.match(leer('src/lib/contratos/ocr.ts').split('\n').filter((l) => /avance\(/.test(l)).join(' '), /Leyendo/) // los avisos de avance existen y hablan de «leer»
  for (const l of leer('src/lib/contratos/ocr.ts').split('\n').filter((l) => /avance\(['`]/.test(l))) sinOcr(l, 'avance de ocr.ts')
})
