import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, test } from 'node:test'
import zlib from 'node:zlib'
import { NOVEDADES, novedadAprobada } from '../shared/control.js'
import { FORMATOS_AMBIENTAL, FORMATOS_MUESTRAS, FORMULARIOS, formulario } from '../shared/formularios/index.js'
import { PENDIENTE_NUMERO } from '../shared/sinSenalActas.js'
import { APARTE_FIRMA, crearMotor } from '../shared/sinSenal.js'
import { FALTA_MIS_DATOS, FALTA_MI_FIRMA, ID_PDF, actaParaPdf, sinHuecoDeNumero } from '../shared/sinSenalPdf.js'
import { FIRMA, datosInventados } from './fixtures/actas-inventadas.js'
import { banco } from './fixtures/banco.js'

// Novedad «sin-senal-pdf»: el PDF armado en el celular es el del servidor (mismo código) y dice «Pendiente de número».
const b = banco('sin-senal-pdf') // archivos temporales; nunca la base real

const TODOS = [...FORMULARIOS, ...FORMATOS_AMBIENTAL, ...FORMATOS_MUESTRAS]
const leer = (f) => fs.readFileSync(f, 'utf8')
const USUARIO = { id: 1, usuario: 'prueba.uno', nombre: 'PRUEBA UNO', email: 'persona@ejemplo.com' }
const MIO = { perfil: { documento: '1000000001', cargo: 'Técnico de prueba', institucion: 'Institución de prueba' }, tieneFirma: true, firma: FIRMA }
const todoAprobado = (menos = []) => ({ devNovedades: Object.fromEntries(NOVEDADES.filter((n) => !menos.includes(n.id)).map((n) => [n.id, '2026-01-01'])) })

let celular // el paquete del navegador, armado como lo arma la compilación de la app
let salida
before(async () => {
  const { build } = await import('vite')
  const { pdfTelefono } = await import('../scripts/vite-pdf-telefono.mjs')
  salida = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-celular-'))
  await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    plugins: [pdfTelefono()],
    build: { outDir: salida, emptyOutDir: true, minify: false, lib: { entry: path.resolve('src/lib/pdfTelefono/entrada.js'), formats: ['es'], fileName: () => 'entrada.mjs' } },
  })
  celular = await import(pathToFileURL(path.join(salida, 'entrada.mjs')).href)
})
after(() => fs.rmSync(salida, { recursive: true, force: true }))

async function hojas(bytes) {
  const { getDocument, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await getDocument({ data: Uint8Array.from(bytes), verbosity: VerbosityLevel.ERRORS }).promise
  const lista = []
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i)
    lista.push({ texto: (await p.getTextContent()).items.map((x) => x.str).join(' ').replace(/\s+/g, ' ').trim(), dibujo: (await p.getOperatorList()).fnArray })
  }
  await doc.destroy()
  return lista
}
const cuantas = (t, que) => t.split(que).length - 1

test('los logos y las firmas se revisan igual en el celular (dañadas o cortadas no entran)', async () => {
  const { zlib: nav } = await import('../src/lib/pdfTelefono/zlib.js')
  const bueno = zlib.deflateSync(Buffer.alloc(5000, 7))
  nav.inflateSync(bueno, { maxOutputLength: 6000 })
  assert.throws(() => nav.inflateSync(bueno, { maxOutputLength: 100 }))
  assert.throws(() => nav.inflateSync(bueno.subarray(0, bueno.length - 6)))
  assert.throws(() => nav.inflateSync(Buffer.from('esto no es una imagen comprimida')))
})

test('todos los formatos: el PDF del celular es el del servidor y dice «Pendiente de número»', async () => {
  const { pdfActa } = await import('../server/src/pdf/actas.js')
  let conMarca = 0
  assert.ok(TODOS.length >= 25)
  for (const def of TODOS) {
    for (const finalizada of [false, true]) {
      const datos = datosInventados(def)
      // en las fichas, sin y con número de inscripción
      if (def.grupo === 'fichas' && !finalizada) delete datos.inscripcion
      const r = actaParaPdf({ def, datos, finalizada, finalizadoEn: '2026-11-05T15:00:00.000Z', nacidaAqui: true, usuario: USUARIO, mio: MIO })
      assert.ok(r.acta, `${def.id}: ${r.motivo}`)
      const content = todoAprobado()
      const delCelular = await hojas(await celular.pdfEnTelefono(r.acta, content))
      const { vistaSegura, sinFirmasExternas, conPalabrasCortas } = await import('../server/src/datosActa.js')
      const { cortarPalabras } = await import('../server/src/rondaSeguridad.js')
      const vista = conPalabrasCortas(vistaSegura(def, sinFirmasExternas(r.acta.datos)), cortarPalabras, def)
      const delServidor = await hojas(await pdfActa({ ...r.acta, datos: vista, numero: PENDIENTE_NUMERO }, { ajustes: true, continuo: true, acompanadas: true }))
      const marca = sinHuecoDeNumero(def, vista)
      // en un recuadro angosto el servidor lo recortaría; el celular lo escribe más pequeño y entero (lo único que difiere)
      for (const h of delServidor) h.texto = h.texto.replace(/Pendiente de(?: n[úu]?m?e?r?)?…/g, PENDIENTE_NUMERO)
      assert.equal(delCelular.length, delServidor.length, `${def.id}: hojas`)
      delCelular.forEach((h, i) => {
        if (marca) {
          assert.ok(h.texto.endsWith(PENDIENTE_NUMERO), `${def.id} hoja ${i + 1}: marca arriba`)
          assert.equal(h.texto.slice(0, -PENDIENTE_NUMERO.length).trim(), delServidor[i].texto, `${def.id} hoja ${i + 1}: texto`)
        } else {
          assert.equal(h.texto, delServidor[i].texto, `${def.id} hoja ${i + 1}: texto`)
          assert.deepEqual(h.dibujo, delServidor[i].dibujo, `${def.id} hoja ${i + 1}: dibujo (líneas, casillas, logos y firmas)`)
        }
      })
      if (marca) conMarca++
      const todo = delCelular.map((h) => h.texto).join(' ')
      assert.ok(cuantas(todo, PENDIENTE_NUMERO) >= 1, `${def.id} (${finalizada ? 'finalizada' : 'borrador'}): falta «${PENDIENTE_NUMERO}»`)
      assert.ok(todo.includes('PRUEBA'), `${def.id}: sin datos`)
    }
  }
  assert.ok(conMarca >= 4)
})

test('de punta a punta: lo que se ve en el celular es lo que entrega el servidor después de subir, salvo el número', async () => {
  // las del PDF y las del trabajo sin señal, con todo lo que requieren
  const ids = new Set()
  const sumar = (id) => {
    if (ids.has(id)) return
    for (const r of NOVEDADES.find((n) => n.id === id).requiere ?? []) sumar(r)
    ids.add(id)
  }
  for (const id of [ID_PDF, 'actas-ajustes', 'actas-datos-validados', 'seguridad-ronda-1', 'actas-pdf-continuo', 'pdf-firmas-acompanadas', 'evidencias', 'firma-usuario', 'componentes']) sumar(id)
  const rn = await b.aprobar(Object.fromEntries([...ids].map((id) => [id, true])))
  assert.equal(rn.status, 200, JSON.stringify(rn.data))
  const content = { devNovedades: Object.fromEntries([...ids].map((id) => [id, '2026-01-01'])) }
  const token = await b.entrar('prueba.uno', 'Prueba-1234')
  assert.ok(token)
  const perfil = { documento: '1000000001', cargo: 'Técnico de prueba', institucion: 'Institución de prueba' }
  const rp = await b.call('PUT', '/perfil', { token, body: perfil })
  assert.equal(rp.status, 200, JSON.stringify(rp.data))
  const rf = await b.call('PUT', '/perfil/firma', { token, body: { imagen: FIRMA } })
  assert.equal(rf.status, 200, JSON.stringify(rf.data))
  const yo = (await b.call('GET', '/session', { token })).data.usuario
  const mio = { ...(await b.call('GET', '/perfil', { token })).data, firma: FIRMA }
  const hora = (await b.call('GET', '/actas/sello', { token })).data
  const def = formulario('diligencia-ivc')
  const datos = { ...b.DATOS(), firmas: { funcionarios: [{}], establecimiento: [{ nombre: 'PRUEBA ATIENDE', documento: '1000000009', cargo: 'Administrador', firma: FIRMA }] } }
  const creado = new Date(hora.t).toISOString()
  const r = actaParaPdf({ def, datos, finalizada: true, finalizadoEn: creado, nacidaAqui: true, usuario: yo, mio })
  assert.ok(r.acta, r.motivo)
  const delCelular = await hojas(await celular.pdfEnTelefono(r.acta, content))
  const subida = await b.call('POST', '/actas/sin-senal', { token, body: { id: crypto.randomUUID(), cuenta: yo.id, tipo: def.id, subcomponenteId: hora.asignacion?.subcomponenteId ?? null, sello: hora.sello, creadoEn: creado, finalizar: true, finalizadoEn: creado, selloFin: hora.sello, datos, visita: { lat: 10.46, lng: -73.25, municipio: 'Valledupar' } } })
  assert.equal(subida.status, 200, JSON.stringify(subida.data))
  const acta = subida.data.acta
  const { app } = await import('../server/src/app.js')
  const s = app.listen(0)
  const pdf = await fetch(`http://localhost:${s.address().port}/api/actas/${acta.id}/pdf`, { headers: { authorization: `Bearer ${token}` } })
  assert.equal(pdf.status, 200)
  const delServidor = await hojas(Buffer.from(await pdf.arrayBuffer()))
  s.close()
  assert.deepEqual(delCelular.map((h) => h.texto), delServidor.map((h) => h.texto.replaceAll(acta.numero, PENDIENTE_NUMERO)))
})

test('nunca sale un PDF incompleto en silencio', () => {
  const def = formulario('diligencia-ivc')
  const datos = { ...datosInventados(def), firmas: { funcionarios: [{}], establecimiento: [] } }
  const base = { def, datos, usuario: USUARIO, finalizada: true }
  assert.equal(actaParaPdf({ ...base, mio: null }).motivo, FALTA_MIS_DATOS)
  assert.equal(actaParaPdf({ ...base, mio: { ...MIO, firma: null } }).motivo, FALTA_MI_FIRMA)
  assert.equal(actaParaPdf({ ...base, mio: { ...MIO, tieneFirma: false, firma: null } }).motivo, FALTA_MI_FIRMA)
  assert.equal(actaParaPdf({ def, datos, usuario: USUARIO, nacidaAqui: true, mio: null }).motivo, FALTA_MIS_DATOS)
  // la firma guardada manda sobre la dibujada (como en el servidor); un borrador del servidor se dibuja tal cual
  const ok = actaParaPdf({ ...base, datos: { ...datos, firmas: { funcionarios: [{ firma: 'dibujada' }] } }, mio: MIO })
  assert.equal(ok.acta.datos.firmas.funcionarios[0].firma, FIRMA)
  assert.equal(actaParaPdf({ def, datos, usuario: USUARIO, mio: null }).acta.datos, datos)
  assert.equal(actaParaPdf({ def, datos, usuario: USUARIO, mio: null, fechaFija: '2026-11-01' }).acta.datos.fecha, '2026-11-01')
})

test('lo de «Mi firma» queda guardado por cuenta y se borra al cerrar la sesión o al cambiarla', async () => {
  const m = new Map()
  const motor = crearMotor({ respaldo: { leer: async (k) => m.get(k), poner: async (e) => m.set(e.clave, e), quitar: async (k) => m.delete(k), listar: async () => [...m.values()], vaciar: async () => m.clear() }, huella: async (t) => t })
  await motor.guardarSesion({ id: 1 }, 't', Date.now())
  await motor.guardarAparte(APARTE_FIRMA, { firma: FIRMA }, 2) // de otra cuenta: no entra
  assert.equal(await motor.leerAparte(APARTE_FIRMA), null)
  await motor.guardarAparte(APARTE_FIRMA, { firma: FIRMA }, 1)
  assert.equal((await motor.leerAparte(APARTE_FIRMA)).datos.firma, FIRMA)
  await motor.escrito('/perfil/firma', 'PUT', {}, {}, 't')
  assert.equal(await motor.leerAparte(APARTE_FIRMA), null)
  await motor.guardarAparte(APARTE_FIRMA, { firma: FIRMA }, 1)
  await motor.borrarTodo()
  assert.equal(m.size, 0)
})

test('registro y guía: antes de «primera-apertura», requiere la parte 2, solo en Android, un paso', async () => {
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === ID_PDF)
  assert.ok(n && n.soloAndroid && !n.interna && !n.retro && n.pasos.length === 1)
  assert.deepEqual(n.requiere, ['sin-senal-actas'])
  assert.equal(ids.indexOf(ID_PDF) + 2, ids.indexOf('primera-apertura')) // entre ellas, el correo en cola
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, ID_PDF), false)
  assert.ok(leer('src/components/PendientesActas.tsx').includes('data-guia="actas-pendientes"'))
  for (const g of [GUIA, GUIA_ORDENADA]) {
    const m = g.find((x) => x.modulo === 'actas')
    const ve = (si) => pasosDeModulo(m, { aprobada: (id) => (id === ID_PDF ? si : true), permitido: () => true, ruta: () => true })
    assert.equal(ve(true).length, ve(false).length, 'no suma pasos')
    assert.ok(ve(true).some((p) => /PDF/.test(p.texto) && p.novedad === 'sin-senal-actas'))
    assert.ok(!ve(false).some((p) => /PDF/.test(p.texto) && p.novedad === 'sin-senal-actas'))
  }
})

test('pantallas: detrás de la novedad, carga solo al pedirlo y sin tocar el PDF del servidor', () => {
  const lib = leer('src/lib/pdfTelefono.ts')
  assert.match(lib, /return useNovedad\(ID_PDF\) && actas/)
  assert.match(lib, /await import\('\.\/pdfTelefono\/entrada\.js'\)/)
  assert.ok(!/^import .*pdfTelefono\/entrada/m.test(lib))
  assert.ok(!/method: '(POST|PUT)'/.test(lib), 'el PDF no se envía')
  const editor = leer('src/pages/EditorActa.tsx')
  assert.match(editor, /const pdfAqui = conPdfAqui && !practica && acta\.estado === 'borrador' && !acta\.numero/)
  assert.match(editor, /\{pdfAqui \? NECESITA_INTERNET_CON_PDF : NECESITA_INTERNET\}/)
  assert.match(editor, /\(conPdfAqui \|\| \(!local && !tel\.pendiente\)\)/)
  assert.match(editor, /\{pdfAqui && !editable && <button .*min-h-\[44px\] min-w-\[44px\].*\{BOTON_PDF\}<\/button>\}/)
})

test('el PDF del celular no toma la fecha de hoy sobre lo guardado, y retirar la novedad quita la firma', async () => {
  const fs = await import('node:fs')
  const ed = fs.readFileSync('src/pages/EditorActa.tsx', 'utf8')
  assert.ok(ed.includes('finalizada || (tel.pendiente.actaId && !fechaDelServidor)') && ed.includes('fechaFija: fechaPdf'))
  assert.ok(fs.readFileSync('src/lib/pdfTelefono.ts', 'utf8').includes('const lectura = useSinSenalActivo()'))
})
