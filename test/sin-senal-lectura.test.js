import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { NOVEDADES } from '../shared/control.js'
import { ESPERAS, LIMITES, MAX_SIN_CONTACTO, actasParaPrecargar, claseDeRuta, crearMotor, esFalloDeConexion, sobrantes, vigente } from '../shared/sinSenal.js'

// Novedad «sin-senal-lectura»: parte 1 del trabajo sin señal (solo ver lo guardado, solo en la app para Android).
process.env.DATABASE_URL = ''
const leer = (f) => fs.readFileSync(f, 'utf8')

const UNO = { id: 1, nombre: 'PRUEBA UNO', usuario: '1000000001' }
const DOS = { id: 2, nombre: 'PRUEBA DOS', usuario: '1000000002' }

function banco(opciones = {}) {
  const datos = new Map()
  const reloj = { t: Date.parse('2026-11-05T14:00:00Z') }
  let borrados = 0
  const motor = crearMotor({
    respaldo: {
      leer: async (k) => (datos.has(k) ? structuredClone(datos.get(k)) : undefined),
      poner: async (e) => void datos.set(e.clave, structuredClone(e)),
      quitar: async (k) => void datos.delete(k),
      listar: async () => [...datos.values()].map(({ clave, cuenta, fecha, bytes }) => ({ clave, cuenta, fecha, bytes })),
      vaciar: async () => datos.clear(),
    },
    huella: async (t) => `h:${t}`,
    ahora: () => reloj.t,
    esperas: { conCopia: 30, yaSinSenal: 20, sinCopia: 60, archivo: 60, sesion: 30, entreVueltas: 40 },
    alBorrar: () => borrados++,
    ...opciones,
  })
  return { motor, datos, reloj, borrados: () => borrados }
}
const da = (v) => async () => v
const caido = () => Promise.reject(Object.assign(new Error('sin red'), { status: 0 }))
const responde = (status, code) => () => Promise.reject(Object.assign(new Error('servidor'), { status, code }))
const colgado = () => new Promise(() => {})
const entrar = (m, u = UNO, token = 'token-uno') => m.pedir('/session', token, da({ usuario: u }))

test('qué se guarda: solo consultas propias de actas, contrato, visitas y documentos', () => {
  for (const r of ['/actas', '/actas/12', '/actas/formularios', '/contratos/mios', '/contratos/3', '/visitas?', '/visitas/4/info', '/legal']) assert.equal(claseDeRuta(r), 'json', r)
  for (const r of ['/actas/12/pdf', '/archivos-pdf/7']) assert.equal(claseDeRuta(r), 'archivo', r)
  for (const r of ['/usuarios', '/contratos', '/permisos', '/historial', '/componentes', '/eliminados?q=x', '/identidad/3', '/control/correo', '/perfil']) assert.equal(claseDeRuta(r), null, r)
})

test('un día desde el último contacto; un reloj atrasado a propósito no sirve', () => {
  const t = 1e12
  assert.equal(MAX_SIN_CONTACTO, 86400000)
  assert.ok(vigente(t, t + MAX_SIN_CONTACTO))
  assert.ok(!vigente(t, t + MAX_SIN_CONTACTO + 1))
  assert.ok(!vigente(t, t - 3600000))
  assert.ok(!vigente(undefined, t))
  assert.ok(ESPERAS.sesion <= 8000 && ESPERAS.conCopia <= 8000)
})

test('devolver el reloj del teléfono no salta el límite de un día', async () => {
  const t = 1e12
  assert.ok(!vigente(t, t + 3600000, t + 5 * MAX_SIN_CONTACTO))
  assert.ok(vigente(t, t + 3600000, t + 3600000 + 60000), 'un ajuste pequeño del reloj sí se tolera')
  const b = banco()
  await entrar(b.motor)
  const contacto = b.reloj.t
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  // dentro del día, usada sin señal: se anota la hora más alta
  b.reloj.t = contacto + 20 * 3600000
  await b.motor.pedir('/actas', 'token-uno', caido)
  b.reloj.t = contacto + 3600000
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  // cinco días después y luego el reloj en «contacto + 1 h»
  b.reloj.t = contacto + 5 * MAX_SIN_CONTACTO
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  b.reloj.t = contacto + 3600000
  await b.motor.guardarSesion(UNO, 'token-uno')
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  await assert.rejects(b.motor.pedir('/actas', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  // un contacto real con el servidor lo vuelve a dejar bien
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  assert.equal((await b.motor.pedir('/session', 'token-uno', caido)).datos.usuario.id, 1)
})

const rato = (ms = 5) => new Promise((ok) => setTimeout(ok, ms))

test('el PDF no se corta pronto con señal lenta; sin red abre la copia; fotos y visita la invalidan', async () => {
  assert.ok(ESPERAS.archivo >= 60000)
  const b = banco({ esperas: { conCopia: 10, yaSinSenal: 5, sinCopia: 60, archivo: 500, sesion: 30 } })
  await entrar(b.motor)
  const guardar = async () => {
    await b.motor.pedir('/actas/5/pdf', 'token-uno', da(new Blob(['viejo'])))
    await b.motor.pedir('/actas/6/pdf', 'token-uno', da(new Blob(['otro'])))
  }
  await guardar()
  const lento = await b.motor.pedir('/actas/5/pdf', 'token-uno', async () => (await rato(40), new Blob(['nuevo'])))
  assert.equal(lento.copia, undefined)
  assert.equal(await lento.datos.text(), 'nuevo')
  assert.ok((await b.motor.pedir('/actas/5/pdf', 'token-uno', caido)).copia)
  for (const [ruta, metodo, cuerpo] of [['/actas/5/visita', 'PUT', {}], ['/evidencias', 'POST', { actaId: 5 }]]) {
    await guardar()
    await b.motor.escrito(ruta, metodo, cuerpo, {}, 'token-uno')
    assert.ok(!b.datos.has('1|/actas/5/pdf') && b.datos.has('1|/actas/6/pdf'), ruta)
  }
  await guardar()
  await b.motor.escrito('/evidencias/9', 'DELETE', undefined, {}, 'token-uno')
  assert.ok(!b.datos.has('1|/actas/5/pdf') && !b.datos.has('1|/actas/6/pdf'))
  assert.match(leer('src/lib/archivos.ts'), /if \(copia\) marcarCopia\(datos\)/)
  for (const f of ['src/pages/EditorActa.tsx', 'src/pages/MiContrato.tsx']) assert.match(leer(f), /ES_COPIA_PDF\b[\s\S]*ES_COPIA_PDF/, f)
})

test('cerrar la sesión apenas empieza la consulta de quién soy no deja nada guardado', async () => {
  const b = banco()
  const p = b.motor.pedir('/session', 'token-uno', da({ usuario: UNO }))
  const borrado = b.motor.borrarTodo()
  await Promise.all([p, borrado])
  await rato()
  assert.equal(b.datos.size, 0)
  assert.match(leer('src/lib/precarga.ts'), /await pausa\(\)\r?\n\s*if \(!seguir\(\)\) return null/)
})

test('una segunda vuelta de señal antes del plazo no se pierde: queda pendiente', async () => {
  const b = banco()
  await entrar(b.motor)
  let vueltas = 0
  b.motor.alVolver(() => vueltas++)
  const caerYVolver = async () => {
    await assert.rejects(b.motor.pedir('/actas/77', 'token-uno', caido))
    await b.motor.pedir('/usuarios', 'token-uno', da({}))
  }
  await caerYVolver()
  await caerYVolver()
  assert.equal(vueltas, 1)
  await rato(80)
  assert.equal(vueltas, 2)
  // si antes de cumplirse el plazo se cerró la sesión, no se avisa
  await caerYVolver()
  await caerYVolver()
  const antes = vueltas
  await b.motor.borrarTodo()
  await rato(80)
  assert.equal(vueltas, antes)
})

test('pantallas: la copia no deja nada que cambie algo, y sin la novedad no cambian', () => {
  assert.match(leer('src/lib/sesion.tsx'), /motor\.alVolver\(\(\) => \{\r?\n\s*alDia\(\)/)
  assert.match(leer('src/pages/contratos/Ficha.tsx'), /if \(sinSenal\) setError\(''\)/)
  const editor = leer('src/pages/EditorActa.tsx')
  assert.match(editor, /const apagado = copia && !conCola/) // sin «sin-senal-correo», apagado = copia, como siempre
  assert.match(editor, /const Envio = apagado \? 'fieldset' : 'div'/)
  assert.match(editor, /\{\.\.\.\(apagado \? \{ disabled: true \} : \{\}\)\}/)
  assert.match(editor, /<EvidenciasActa soloVer=\{copia\}/)
  assert.equal(leer('src/components/EvidenciasActa.tsx').match(/disabled=\{soloVer/g).length, 4)
  const lista = leer('src/pages/ActasDigitales.tsx')
  assert.match(lista, /const cargando = sinSenal && !cargada/)
  assert.match(lista, /data-vacio=\{!actas\.length && !cargando/)
  assert.match(leer('src/lib/guia.tsx'), /el\?\.hasAttribute\('data-cargando'\)/)
  assert.match(NOVEDADES.find((x) => x.id === 'sin-senal-lectura').desc, /privacidad y de cookies, que también se ve en la web/)
})

test('fallo de conexión: sin respuesta o pasarela; un rechazo o la app en pausa no', () => {
  for (const e of [{ status: 0 }, {}, null, { status: 502 }, { status: 503 }, { status: 504 }]) assert.ok(esFalloDeConexion(e))
  for (const e of [{ status: 401 }, { status: 403 }, { status: 404 }, { status: 500 }, { status: 503, code: 'PAUSED' }]) assert.ok(!esFalloDeConexion(e))
})

test('entra sin señal y con señal débil, hasta un día; después pide conexión sin borrar nada', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  b.reloj.t += 3600000
  const s = await b.motor.pedir('/session', 'token-uno', caido)
  assert.equal(s.datos.usuario.nombre, 'PRUEBA UNO')
  assert.ok(s.copia)
  assert.equal(b.motor.estado().sin, true)
  assert.ok(b.motor.estado().fecha)
  // señal débil: la petición se cuelga y cae a lo guardado por el tiempo límite
  const l = await b.motor.pedir('/actas', 'token-uno', colgado)
  assert.deepEqual(l.datos, { actas: [1] })
  b.reloj.t += MAX_SIN_CONTACTO
  const antes = b.datos.size
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  await assert.rejects(b.motor.pedir('/actas', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
  assert.equal(b.datos.size, antes, 'no se borra nada')
  // al volver la señal entra otra vez
  assert.equal((await entrar(b.motor)).copia, undefined)
  assert.equal(b.motor.estado().sin, false)
})

test('leer lo guardado no alarga el día; solo un contacto real con el servidor', async () => {
  const b = banco()
  await entrar(b.motor)
  b.reloj.t += MAX_SIN_CONTACTO - 1000
  await b.motor.pedir('/session', 'token-uno', caido)
  await b.motor.guardarSesion(UNO, 'token-uno') // la pantalla vuelve a anotar la cuenta con la copia
  b.reloj.t += 2000
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
})

test('un 401 o 403 real del servidor no cae a lo guardado', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas/5', 'token-uno', da({ acta: { id: 5 } }))
  await assert.rejects(b.motor.pedir('/session', 'token-uno', responde(401, 'NO_SESSION')), { status: 401 })
  await assert.rejects(b.motor.pedir('/actas/5', 'token-uno', responde(403)), { status: 403 })
  assert.ok(!b.datos.has('1|/actas/5'), 'ya no puede verla: se quita la copia')
})

test('lo guardado es de una cuenta: nunca se muestra a otra ni con otra sesión', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: ['de uno'] }))
  await assert.rejects(b.motor.pedir('/session', 'otra-llave', caido), { code: 'SIN_SENAL_VENCIDA' })
  await entrar(b.motor, DOS, 'token-dos')
  assert.ok(![...b.datos.keys()].some((k) => k.startsWith('1|')), 'al entrar otra cuenta se quita lo de la anterior')
  await assert.rejects(b.motor.pedir('/actas', 'token-dos', caido), { code: 'SIN_CONEXION' })
})

test('cerrar sesión (aun sin red) borra todo, y lo que venía en camino no se vuelve a guardar', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  let soltar
  const lenta = b.motor.pedir('/actas/9', 'token-uno', () => new Promise((ok) => (soltar = ok)))
  await new Promise((ok) => setTimeout(ok, 5))
  b.motor.fallo()
  await b.motor.borrarTodo()
  soltar({ acta: { id: 9 } })
  await lenta
  let soltarSesion
  const sesion = b.motor.pedir('/session', 'token-uno', () => new Promise((ok) => (soltarSesion = ok)))
  await new Promise((ok) => setTimeout(ok, 5))
  await b.motor.borrarTodo()
  soltarSesion({ usuario: UNO })
  await sesion
  await new Promise((ok) => setTimeout(ok, 5))
  assert.equal(b.datos.size, 0)
  assert.equal(b.borrados(), 2)
})

test('pedir que borren los datos personales borra lo guardado y no se vuelve a guardar', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  await b.motor.escrito('/mis-datos/borrado', 'POST', undefined, {}, 'token-uno')
  assert.equal(b.datos.size, 0)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [1] }))
  assert.equal(b.datos.size, 0)
  await entrar(b.motor, { ...UNO, borradoPedido: '2026-11-05' })
  assert.equal(b.datos.size, 0)
  await assert.rejects(b.motor.pedir('/session', 'token-uno', caido), { code: 'SIN_SENAL_VENCIDA' })
})

test('de contratos solo lo propio, y solo los PDF de «Mi contrato» que se hayan descargado', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/contratos/mios', 'token-uno', da({ contratos: [{ id: 3, pdfs: [{ id: 7 }] }] }))
  await b.motor.pedir('/contratos/3', 'token-uno', da({ contrato: { id: 3, propio: true } }))
  await b.motor.pedir('/contratos/4', 'token-uno', da({ contrato: { id: 4, propio: false } }))
  await b.motor.pedir('/archivos-pdf/7', 'token-uno', da(new Blob(['%PDF'])))
  await b.motor.pedir('/archivos-pdf/8', 'token-uno', da(new Blob(['%PDF'])))
  await b.motor.pedir('/usuarios', 'token-uno', da({ usuarios: [] }))
  const claves = [...b.datos.keys()].sort()
  assert.deepEqual(claves, ['1|/archivos-pdf/7', '1|/contratos/3', '1|/contratos/mios', 'sesion'])
  assert.ok((await b.motor.pedir('/archivos-pdf/7', 'token-uno', caido)).datos instanceof Blob)
  await assert.rejects(b.motor.pedir('/usuarios', 'token-uno', caido), { code: 'SIN_CONEXION', message: /Necesita conexión/ })
})

test('lo que el servidor aceptó actualiza la copia: no queda un acta vieja', async () => {
  const b = banco()
  await entrar(b.motor)
  await b.motor.pedir('/actas/5', 'token-uno', da({ acta: { id: 5, estado: 'borrador', datos: { ciudad: 'A' } }, propia: true }))
  await b.motor.escrito('/actas/5', 'PUT', { datos: { ciudad: 'B' } }, {}, 'token-uno')
  assert.equal((await b.motor.pedir('/actas/5', 'token-uno', caido)).datos.acta.datos.ciudad, 'B')
  await b.motor.escrito('/actas/5/finalizar', 'POST', {}, { acta: { id: 5, estado: 'finalizada' } }, 'token-uno')
  assert.equal((await b.motor.pedir('/actas/5', 'token-uno', caido)).datos.acta.estado, 'finalizada')
  await b.motor.escrito('/actas/5', 'DELETE', undefined, {}, 'token-uno')
  assert.ok(!b.datos.has('1|/actas/5'))
})

test('al volver la señal avisa una vez para refrescar y quita el aviso', async () => {
  const b = banco()
  await entrar(b.motor)
  let vueltas = 0
  b.motor.alVolver(() => vueltas++)
  await assert.rejects(b.motor.pedir('/actas', 'token-uno', caido))
  assert.equal(b.motor.estado().sin, true)
  await b.motor.pedir('/actas', 'token-uno', da({ actas: [] }))
  assert.equal(b.motor.estado().sin, false)
  assert.equal(vueltas, 1)
})

test('topes de cantidad y tamaño, y la precarga solo de actas propias recientes', () => {
  const metas = [1, 2, 3].map((n) => ({ clave: `k${n}`, fecha: n, bytes: 10 }))
  assert.deepEqual(sobrantes(metas, { entradas: 2, bytes: 100 }), ['k1'])
  assert.deepEqual(sobrantes(metas, { entradas: 9, bytes: 15 }), ['k2', 'k1'])
  const actas = Array.from({ length: 40 }, (_, i) => ({ id: i, propia: i % 2 === 0, actualizado: `2026-11-${String((i % 28) + 1).padStart(2, '0')}` }))
  const p = actasParaPrecargar(actas)
  assert.ok(p.length <= LIMITES.actas && p.every((a) => a.propia))
  assert.ok(!/pdf/i.test(leer('src/lib/precarga.ts').replace(/\/\/.*$/gm, '')), 'la precarga no descarga PDF (cada descarga queda en el Historial)')
})

test('solo Android y solo con la novedad: sin ella las llamadas son las de siempre', () => {
  const s = leer('src/lib/sinSenal.ts')
  assert.match(s, /Capacitor\.getPlatform\(\) === 'android'/)
  assert.match(s, /if \(!esAndroid\(\)\) return false/)
  assert.match(leer('src/lib/api.ts'), /if \(!sinSenalActivo\(\)\) return pedirRed<T>\(ruta, opciones\)/)
  assert.match(leer('src/lib/archivos.ts'), /if \(sinSenalActivo\(\)\) return conCopia\(ruta\)/)
  assert.match(leer('src/lib/sesion.tsx'), /borrarCopias\(\)/)
  assert.match(leer('src/lib/control.tsx'), /fijarAprobacion\(nuevo\.content\)/)
  assert.match(leer('src/pages/EditorActa.tsx'), /acta\.estado === 'borrador' && propia && !copia/) // la copia nunca se edita ni pisa lo del servidor
  assert.ok(!/clave|password/i.test(leer('src/lib/precarga.ts')))
  const aviso = leer('src/components/AvisoSinSenal.tsx')
  assert.match(aviso, /data-guia="aviso-sin-senal"/)
  assert.match(aviso, /role="status" aria-live="polite"/)
  assert.match(aviso, /Sin conexión: ves lo último guardado/)
  assert.match(leer('src/pages/Legal.tsx'), /conSinSenal=\{novedadAprobada\(content, 'sin-senal-lectura'\)\}/)
})

test('registro y guía: antes de «primera-apertura», con 2 pasos, en los módulos que tocan y solo en Android', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { validarRegistro } = await import('../server/src/novedades.js')
  validarRegistro()
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === 'sin-senal-lectura')
  assert.ok(n && !n.interna && n.soloAndroid && !n.retro)
  assert.equal(ids.indexOf(n.id) + 1, ids.indexOf('sin-senal-actas')) // la parte 2 va entre ella y «primera-apertura»
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(novedadAprobada({}, n.id), false)
  assert.equal(n.pasos.length, 2)
  assert.ok(leer('src/pages/ActasDigitales.tsx').includes('data-guia="actas-lista"'))
  for (const guia of [GUIA, GUIA_ORDENADA]) {
    for (const modulo of ['inicio', 'actas']) {
      const m = guia.find((x) => x.modulo === modulo)
      assert.equal(m.pasos.filter((p) => p.novedad === n.id).length, 1, modulo)
      const ctx = { aprobada: (id) => id !== n.id, permitido: () => true, ruta: () => true }
      assert.ok(!pasosDeModulo(m, ctx).some((p) => p.novedad === n.id), 'sin aprobar no sale')
    }
    for (const p of guia.flatMap((m) => m.pasos).filter((p) => p.novedad === n.id)) {
      assert.ok(p.titulo.split(/\s+/).length <= 4 && p.texto.split(/\s+/).length <= 14, p.titulo)
      assert.match(p.ejemplo.etiqueta, /^Ejemplo ilustrativo/)
    }
  }
  const g = leer('src/lib/guia.tsx')
  assert.match(g, /const deEstaApp = \(id: string\) => esAndroid\(\) \|\| /)
  assert.match(g, /aprobada: \(id\) => deEstaApp\(id\) && novedadAprobada\(content, id\)/)
})

test('señal lenta sostenida: al abrir no se hace esperar y el reintento sí trae los permisos nuevos', async () => {
  const b = banco()
  await b.motor.guardarSesion(UNO, 'token-uno') // sesión ya guardada: es la app que se vuelve a abrir
  const lento = (datos) => () => new Promise((ok) => setTimeout(() => ok(datos), 45)) // más que «sesion» (30), menos que «sinCopia» (60)
  const nuevo = { ...UNO, permisos: [] }
  assert.ok((await b.motor.pedir('/session', 'token-uno', lento({ usuario: nuevo }))).copia)
  const r = await b.motor.pedir('/session', 'token-uno', lento({ usuario: nuevo }))
  assert.equal(r.copia, undefined)
  assert.deepEqual(r.datos.usuario.permisos, [])
  assert.equal(b.motor.estado().sin, false)
})
