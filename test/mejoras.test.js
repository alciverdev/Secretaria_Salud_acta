import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, test } from 'node:test'
import { formulario } from '../shared/formularios/index.js'

// Cuatro novedades: «La visita del acta es obligatoria», «Ver las actas de todo el equipo», «PDF sin espacios vacíos» y la interna
// «Estado de la app en el Centro y pausa en la web y el celular». Cada una apagada no cambia nada. Archivos temporales; nunca la base real.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actas-mejoras-'))
Object.assign(process.env, {
  STATE_FILE: path.join(dir, 'estado.json'),
  DATOS_FILE: path.join(dir, 'datos.json'),
  DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
  JWT_SECRET: 'x'.repeat(40),
  ARCHIVOS_KEY: 'k'.repeat(40),
  ADMIN_USER: 'admin',
  ADMIN_PASSWORD: 'Admin-1234',
  CORREO_SIMULADO: path.join(dir, 'correos.json'),
  DATABASE_URL: '',
})

let server
let u
const DEV = { 'x-dev-key': process.env.DEV_KEY, 'content-type': 'application/json' }
const call = async (method, p, { body, token, headers } = {}) => {
  const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const tipo = r.headers.get('content-type') || ''
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null, buf: tipo.includes('json') ? null : Buffer.from(await r.arrayBuffer()) }
}
const entrar = async (usuario, clave) => (await call('POST', '/session', { body: { usuario, clave } })).data?.token
const aprobar = (novedades) => call('PUT', '/control/novedades', { body: { novedades }, headers: DEV })
const ANIO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())
const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/favicon.png', import.meta.url)).toString('base64')
const FOTO = 'data:image/jpeg;base64,' + fs.readFileSync(new URL('./fixtures/evidencia.jpg', import.meta.url)).toString('base64')
const paginas = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length

before(async () => {
  const { app, ensureReady } = await import('../server/src/app.js')
  await ensureReady()
  await new Promise((ok) => { server = app.listen(0, ok) })
  u = `http://localhost:${server.address().port}/api`
})
after(() => {
  server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

let admin
let ana
let luis
let idLuis
const preparacion = formulario('inspeccion-preparacion')
const datosPrep = (base) => ({
  ...base,
  ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Restaurante', nit: '900.123.456-7', inscripcion: 'INS-1', nombreComercial: 'Asadero El Fogón', direccion: 'Cra 9 # 5-10', municipio: 'Valledupar',
  representante: 'Ana', representanteDocTipo: 'C.C.', representanteDoc: '49111222', direccionNotificacion: 'Cra 9', municipioNotificacion: 'Valledupar', horario: 'L-S', trabajadores: '5',
  motivo: 'PROGRAMACIÓN', medida: 'NO',
  respuestas: Object.fromEntries(preparacion.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal: 'A' }]))),
  firmas: { funcionarios: base.firmas.funcionarios, establecimiento: [{ nombre: 'Ana', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }] },
})
const VISITA = { visita: { lat: 10.47, lng: -73.24, municipio: 'Valledupar' } }

test('preparación: Ana y Luis en Salud Ambiental', async () => {
  await aprobar({ 'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, 'visitas-mapa': true, evidencias: true, 'permisos-modulo': true, notificaciones: true })
  await call('PUT', '/control/permisos', { body: { permisos: { 'visitas-mapa': true } }, headers: DEV })
  admin = await entrar('admin', 'Admin-1234')
  const comp = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Salud Ambiental', sigla: 'SA' } })).data.componente
  for (const [usuario, nombre] of [['ana', 'Ana Ríos'], ['luis', 'Luis Díaz']]) {
    const id = (await call('POST', '/usuarios', { token: admin, body: { usuario, nombre, clave: `${usuario}-12345` } })).data.usuario.id
    await call('PUT', `/componentes/usuario/${id}`, { token: admin, body: { componenteId: comp.id } })
    if (usuario === 'luis') idLuis = id
  }
  ana = await entrar('ana', 'ana-12345')
  luis = await entrar('luis', 'luis-12345')
  for (const t of [ana, luis]) await call('PUT', '/perfil/firma', { token: t, body: { imagen: FIRMA } })
})

test('«La visita del acta es obligatoria»: sin aprobarla se crea sin visita; aprobada, no', async () => {
  assert.equal((await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc' } })).status, 201, 'como antes')
  await aprobar({ 'visita-obligatoria': true })
  const r = await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc' } })
  assert.equal(r.status, 400)
  assert.equal(r.data.code, 'SIN_VISITA')
  const ok = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', ...VISITA } })
  assert.equal(ok.status, 201)
  assert.ok(ok.data.acta.visitaId)
})

let actaAna
test('«Ver las actas de todo el equipo»: con el permiso ve y baja las de todos, sin poder cambiarlas', async () => {
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', ...VISITA } })
  const f = await call('POST', `/actas/${c.data.acta.id}/finalizar`, { token: ana, body: { datos: datosPrep(c.data.acta.datos) } })
  assert.equal(f.status, 200, f.data?.error)
  actaAna = f.data.acta
  const e = await call('POST', '/evidencias', { token: ana, body: { actaId: actaAna.id, imagen: FOTO, municipio: 'Valledupar' } })
  assert.equal(e.status, 201)
  // sin la novedad: Luis solo ve las suyas
  assert.ok(!(await call('GET', '/actas', { token: luis })).data.actas.some((a) => a.id === actaAna.id))
  assert.equal((await call('GET', `/actas/${actaAna.id}`, { token: luis })).status, 404)
  await aprobar({ 'actas-ver-todas': true })
  const per = (await call('GET', '/permisos', { token: admin })).data
  assert.ok(per.permisos.some((p) => p.id === 'actas.todas'), 'el permiso sale en Permisos')
  assert.equal((await call('GET', `/actas/${actaAna.id}`, { token: luis })).status, 404, 'aprobada, pero sin el permiso: igual')
  assert.equal((await call('PUT', `/permisos/${idLuis}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.todas'] } })).status, 200)
  const lista = (await call('GET', '/actas', { token: luis })).data.actas
  const deAna = lista.find((a) => a.id === actaAna.id)
  assert.ok(deAna, 've las de Ana')
  assert.equal(deAna.propia, false)
  const det = await call('GET', `/actas/${actaAna.id}`, { token: luis })
  assert.equal(det.status, 200)
  assert.equal(det.data.propia, false)
  assert.equal((await call('GET', `/actas/${actaAna.id}/pdf`, { token: luis })).buf.subarray(0, 5).toString(), '%PDF-', 'baja su PDF')
  assert.equal((await call('GET', `/evidencias/${e.data.evidencia.id}/imagen`, { token: luis })).status, 200, 've sus fotos')
  // pero no las cambia ni las envía
  assert.equal((await call('POST', `/actas/${actaAna.id}/enviar`, { token: luis, body: { para: 'x@correo.co' } })).status, 404)
  const borrador = await call('POST', '/actas', { token: ana, body: { tipo: 'inspeccion-preparacion', ...VISITA } })
  assert.equal((await call('PUT', `/actas/${borrador.data.acta.id}`, { token: luis, body: { datos: {} } })).status, 404)
  assert.equal((await call('POST', `/actas/${borrador.data.acta.id}/finalizar`, { token: luis, body: {} })).status, 404)
})

test('«PDF sin espacios vacíos»: las secciones siguen en la misma hoja y el PDF queda con menos hojas', async () => {
  const antes = paginas((await call('GET', `/actas/${actaAna.id}/pdf`, { token: ana })).buf)
  await aprobar({ 'actas-pdf-continuo': true })
  const despues = paginas((await call('GET', `/actas/${actaAna.id}/pdf`, { token: ana })).buf)
  assert.ok(despues <= antes, `${despues} hojas (antes ${antes})`)
  // la diligencia: sin los renglones vacíos de más, de 3 hojas a menos
  const c = await call('POST', '/actas', { token: ana, body: { tipo: 'diligencia-ivc', ...VISITA } })
  const pdf = (await call('GET', `/actas/${c.data.acta.id}/pdf`, { token: ana })).buf
  assert.ok(paginas(pdf) < 3, `diligencia en ${paginas(pdf)} hoja(s)`)
})

test('«Estado de la app en el Centro» (interna): el tablero propio y las actas reales para el tope', async () => {
  let s = (await call('GET', '/control', { headers: DEV })).data.status
  assert.equal(s.panel, undefined, 'sin aprobarla, como antes')
  assert.equal(s.actas, 0)
  await aprobar({ 'centro-estado-app': true })
  s = (await call('GET', '/control', { headers: DEV })).data.status
  assert.equal(s.panel.noun, 'app')
  assert.equal(s.panel.scope, 'la web y la app del celular')
  assert.equal(s.panel.cards.find((c) => c.label === 'actas finalizadas este mes').value, 1)
  assert.ok(s.panel.cards.find((c) => c.label === 'borradores abiertos').value >= 3)
  assert.match(s.panel.facts.find((f) => f.label === 'Última acta').value, new RegExp(actaAna.numero))
  assert.equal(s.panel.facts.find((f) => f.label === 'Correo de la app').tone, 'warn', 'sin correo configurado')
  assert.ok(s.actas >= 4, 'cuenta las actas reales')
  const lim = (await call('GET', '/control', { headers: DEV })).data.limits.find((l) => l.key === 'actas')
  assert.equal(lim.used, s.actas)
})

test('«Permisos con nombres claros»: cada módulo dice «solo las suyas» o «de todos»', async () => {
  const antes = (await call('GET', '/permisos', { token: admin })).data.permisos.map((p) => p.label)
  assert.ok(antes.includes('Registrar visitas'), 'sin aprobarla, como antes')
  await aprobar({ 'permisos-nombres-claros': true })
  const despues = (await call('GET', '/permisos', { token: admin })).data.permisos.map((p) => p.label)
  for (const n of ['Visitas: solo las suyas', 'Actas: de todos']) assert.ok(despues.includes(n), `${n} en ${despues}`)
})

test('«Equipo por subcomponente»: formatos por subcomponente, elegir el subcomponente y el líder ve todo lo de su subcomponente', async () => {
  const comps = (await call('GET', '/componentes', { token: admin })).data
  const comp = comps.componentes[0]
  const ali = (await call('POST', `/componentes/${comp.id}/subcomponentes`, { token: admin, body: { nombre: 'Alimentos' } })).data.subcomponente
  const sqp = (await call('POST', `/componentes/${comp.id}/subcomponentes`, { token: admin, body: { nombre: 'SQP' } })).data.subcomponente
  const idAna = comps.usuarios.find((u) => u.usuario === 'ana').id
  assert.equal((await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { lider: true } })).status, 403, 'sin aprobarla, no hay líder')
  await aprobar({ 'equipo-subcomponentes': true })
  await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { subcomponenteId: ali.id } })
  await call('PUT', `/componentes/usuario/${idLuis}`, { token: admin, body: { subcomponenteId: sqp.id, apoyo: [ali.id] } })
  // Alimentos usa los 22 formatos; SQP, ninguno hasta que se elijan
  const f = (await call('GET', '/actas/formularios', { token: luis })).data.subcomponentes
  assert.deepEqual(f.map((s) => [s.nombre, s.principal, s.formatos.length]), [['SQP', true, 0], ['Alimentos', false, 22]])
  assert.equal((await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', ...VISITA } })).data.code, 'ELIGE_SUBCOMPONENTE')
  assert.equal((await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', subcomponenteId: sqp.id, ...VISITA } })).status, 400, 'no es formato de SQP')
  await call('PUT', `/componentes/subcomponentes/${sqp.id}`, { token: admin, body: { formatos: ['diligencia-ivc'] } })
  const deLuis = (await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', subcomponenteId: sqp.id, ...VISITA } })).data.acta
  assert.equal(deLuis.subcomponenteId, sqp.id)
  const enAli = (await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', subcomponenteId: ali.id, ...VISITA } })).data.acta
  // Ana (normal) solo ve las suyas; como líder de Alimentos ve la de Luis en Alimentos, pero no la de SQP
  await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  let deAna = (await call('GET', '/actas', { token: ana })).data.actas.map((a) => a.id)
  assert.ok(!deAna.includes(enAli.id))
  assert.equal((await call('PUT', `/componentes/usuario/${idAna}`, { token: admin, body: { lider: true } })).status, 200)
  deAna = (await call('GET', '/actas', { token: ana })).data.actas.map((a) => a.id)
  assert.ok(deAna.includes(enAli.id), 'la líder ve las actas de su subcomponente')
  assert.ok(!deAna.includes(deLuis.id), 'pero no las de otro subcomponente')
  assert.equal((await call('GET', `/actas/${enAli.id}`, { token: ana })).status, 200)
  assert.equal((await call('GET', `/actas/${deLuis.id}`, { token: ana })).status, 404)
  // Permisos manda los subcomponentes y quién es líder
  const per = (await call('GET', '/permisos', { token: admin })).data
  assert.ok(per.subcomponentes.some((s) => s.nombre === 'Alimentos'))
  assert.equal(per.usuarios.find((u) => u.id === idAna).lider, true)
})

test('«Actas de Salud Ambiental»: el acta general (todos) y la de vivienda transitoria (Respel), con C / CP / NC y su PDF', async () => {
  const comps = (await call('GET', '/componentes', { token: admin })).data
  const comp = comps.componentes[0]
  const respel = (await call('POST', `/componentes/${comp.id}/subcomponentes`, { token: admin, body: { nombre: 'Respel' } })).data.subcomponente
  // sin aprobarla: no se ofrecen ni se pueden crear
  let f = (await call('GET', '/actas/formularios', { token: luis })).data
  assert.ok(!f.formularios.some((x) => x.id === 'acta-general'))
  assert.equal(f.formularios.length, 22)
  assert.ok(!f.subcomponentes.some((s) => s.formatos.includes('acta-general')))
  assert.equal((await call('POST', '/actas', { token: luis, body: { tipo: 'acta-general', subcomponenteId: f.subcomponentes[0].id, ...VISITA } })).status, 400)
  assert.equal((await call('PUT', `/componentes/subcomponentes/${respel.id}`, { token: admin, body: { formatos: ['vivienda-transitoria'] } })).status, 400, 'sin aprobarla no existe')
  await aprobar({ 'actas-salud-ambiental': true })
  await call('PUT', `/componentes/usuario/${idLuis}`, { token: admin, body: { apoyo: [respel.id] } })
  f = (await call('GET', '/actas/formularios', { token: luis })).data
  assert.ok(f.grupos.some((g) => g.id === 'salud-ambiental'))
  assert.equal(f.formularios.length, 24)
  const porNombre = Object.fromEntries(f.subcomponentes.map((s) => [s.nombre, s.formatos]))
  assert.ok(porNombre.SQP.includes('acta-general') && !porNombre.SQP.includes('vivienda-transitoria'), 'el acta general va en todos')
  assert.ok(porNombre.Respel.includes('vivienda-transitoria') && porNombre.Respel.includes('acta-general'), 'Respel tiene la de vivienda transitoria')
  assert.equal((await call('POST', '/actas', { token: luis, body: { tipo: 'vivienda-transitoria', subcomponenteId: (f.subcomponentes.find((s) => s.nombre === 'SQP')).id, ...VISITA } })).status, 400, 'no es de SQP')
  const acta = (await call('POST', '/actas', { token: luis, body: { tipo: 'vivienda-transitoria', subcomponenteId: respel.id, ...VISITA } })).data.acta
  assert.ok(acta?.id)
  // calificación: 95 % o más favorable; NC en un crítico, desfavorable
  const { calificar } = await import('../shared/formularios/index.js')
  const def = formulario('vivienda-transitoria')
  const todas = (cal) => Object.fromEntries(def.bloques.flatMap((b) => b.items.map((it) => [it.codigo, { cal }])))
  assert.equal(calificar(def, todas('A')).concepto, 'FAVORABLE')
  assert.equal(calificar(def, { ...todas('A'), '1.1': { cal: 'AR' } }).concepto, 'FAVORABLE')
  assert.equal(calificar(def, { ...todas('A'), '3.4.2': { cal: 'I', critico: true } }).concepto, 'DESFAVORABLE')
  assert.equal(calificar(def, todas('AR')).porcentaje < 95, true)
  // el PDF sale en hoja oficio larga (1008 pt) con la revisión documental y la escala C / CP / NC
  const datos = { ...acta.datos, ciudad: 'Valledupar', fecha: `${ANIO}-11-05`, tipo: 'Hotel', revision: { 0: { v: 'SI', obs: 'Vigente' } }, medida: 'SI', medidaTipos: ['Decomiso'], plazoDias: '10' }
  await call('PUT', `/actas/${acta.id}`, { token: luis, body: { datos } })
  const pdf = await call('GET', `/actas/${acta.id}/pdf`, { token: luis })
  assert.equal(pdf.status, 200)
  assert.match(pdf.buf.toString('latin1'), /MediaBox \[0 0 612 1008\]/)
})

test('«Administradores de componente»: el general lo crea con sus componentes y él solo maneja y ve lo de su componente', async () => {
  const comps = (await call('GET', '/componentes', { token: admin })).data.componentes
  const sa = comps.find((c) => c.sigla === 'SA')
  const ve = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Vigilancia Epidemiológica', sigla: 'VE' } })).data.componente
  // sin aprobarla: se crea una persona normal aunque pidan el rol
  let r = await call('POST', '/usuarios', { token: admin, body: { usuario: 'carla0', nombre: 'Carla Cero', clave: 'carla-12345', rol: 'admin-componente', adminComponentes: [sa.id] } })
  assert.equal(r.data.usuario.rol, 'usuario')
  await aprobar({ 'admin-componente': true, 'buscadores-usuarios': true })
  assert.equal((await call('POST', '/usuarios', { token: admin, body: { usuario: 'carla1', nombre: 'Carla Sin', clave: 'carla-12345', rol: 'admin-componente', adminComponentes: [] } })).status, 400, 'necesita al menos un componente')
  r = await call('POST', '/usuarios', { token: admin, body: { usuario: 'carla', nombre: 'Carla Admin', clave: 'carla-12345', rol: 'admin-componente', adminComponentes: [sa.id] } })
  assert.equal(r.status, 201)
  assert.deepEqual([r.data.usuario.rol, r.data.usuario.adminComponentes, r.data.usuario.componenteId], ['admin-componente', [sa.id], sa.id])
  const vero = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'vero', nombre: 'Vero VE', clave: 'vero-123456', componenteId: ve.id } })).data.usuario
  assert.equal(vero.componenteId, ve.id)
  const carla = await entrar('carla', 'carla-12345')
  // ve Usuarios y Permisos solo con la gente de su componente; Componentes no
  const lista = (await call('GET', '/usuarios', { token: carla })).data
  assert.equal(lista.general, false)
  assert.deepEqual(lista.componentes.map((c) => c.sigla), ['SA'])
  const nombres = lista.usuarios.map((u) => u.usuario)
  assert.ok(nombres.includes('ana') && nombres.includes('luis'))
  assert.ok(!nombres.includes('vero') && !nombres.includes('admin') && !nombres.includes('carla'), 'ni otro componente, ni administradores')
  assert.equal((await call('GET', '/componentes', { token: carla })).status, 403)
  assert.ok((await call('GET', '/permisos', { token: carla })).data.usuarios.every((u) => ['ana', 'luis', 'carla0'].includes(u.usuario) || u.componenteId === sa.id))
  // crea personas solo en su componente
  const pedro = (await call('POST', '/usuarios', { token: carla, body: { usuario: 'pedro', nombre: 'Pedro SA', clave: 'pedro-12345' } })).data.usuario
  assert.equal(pedro.componenteId, sa.id)
  assert.equal((await call('POST', '/usuarios', { token: carla, body: { usuario: 'pedro2', nombre: 'Pedro VE', clave: 'pedro-12345', componenteId: ve.id } })).status, 400)
  assert.equal((await call('POST', '/usuarios', { token: carla, body: { usuario: 'jefe', nombre: 'Otro Admin', clave: 'jefe-123456', rol: 'admin-componente', adminComponentes: [sa.id] } })).data.usuario.rol, 'usuario', 'no crea administradores')
  // controla solo a los suyos
  assert.equal((await call('PUT', `/usuarios/${vero.id}`, { token: carla, body: { activo: false } })).status, 404)
  assert.equal((await call('PUT', `/usuarios/${idLuis}`, { token: carla, body: { clave: 'luis-nueva-123' } })).status, 200)
  assert.equal((await call('PUT', `/permisos/${vero.id}`, { token: carla, body: { permisos: [] } })).status, 404)
  assert.notEqual((await call('GET', `/identidad/${vero.id}`, { token: carla })).status, 200, 'no ve la identidad de otro componente')
  // ve todas las actas de su componente
  const actas = (await call('GET', '/actas', { token: carla })).data.actas
  assert.ok(actas.length > 0 && actas.some((a) => !a.propia), 've las actas de su gente')
  // el general le cambia los componentes
  r = await call('PUT', `/usuarios/${lista.usuarios.length ? (await call('GET', '/usuarios', { token: admin })).data.usuarios.find((u) => u.usuario === 'carla').id : 0}`, { token: admin, body: { adminComponentes: [sa.id, ve.id] } })
  assert.deepEqual(r.data.usuario.adminComponentes, [sa.id, ve.id])
  const carla2 = await entrar('carla', 'carla-12345')
  assert.ok((await call('GET', '/usuarios', { token: carla2 })).data.usuarios.some((u) => u.usuario === 'vero'), 'ahora también ve VE')
})

test('Borrado lógico: el borrador borrado deja de verse pero queda guardado con fecha y quién; y el componente cambia de nombre', async () => {
  const datos = await import('../server/src/datos.js')
  luis = await entrar('luis', 'luis-nueva-123') // la prueba anterior le puso contraseña nueva
  const nueva = (await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', subcomponenteId: (await call('GET', '/actas/formularios', { token: luis })).data.subcomponentes.find((s) => s.formatos.includes('diligencia-ivc')).id, ...VISITA } })).data.acta
  assert.ok(nueva?.id)
  assert.equal(await datos.borrarBorrador(nueva.id, idLuis), true)
  assert.ok(!(await datos.actaPorId(nueva.id)), 'ya no se ve')
  assert.ok(!(await datos.listarActas()).some((a) => a.id === nueva.id))
  const guardada = JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')).actas.find((a) => a.id === nueva.id)
  assert.ok(guardada && guardada.eliminado && guardada.eliminado_por === idLuis, 'sigue guardada con la fecha y quién la borró')
  assert.equal(await datos.borrarBorrador(nueva.id, idLuis), false, 'no se borra dos veces')
  // «Papelera»: sin aprobarla no está; aprobada, el administrador la ve y la recupera
  assert.equal((await call('GET', '/papelera', { token: admin })).status, 403)
  await aprobar({ papelera: true })
  assert.equal((await call('GET', '/papelera', { token: luis })).status, 403, 'solo administradores')
  const pap = (await call('GET', '/papelera', { token: admin })).data
  const enPap = pap.actas.find((a) => a.id === nueva.id)
  assert.ok(enPap && enPap.por === 'Luis Díaz', 'sale con quién la borró')
  assert.equal((await call('POST', `/papelera/actas/${nueva.id}/recuperar`, { token: admin })).status, 200)
  assert.ok(await datos.actaPorId(nueva.id), 'volvió a su lugar')
  assert.equal((await call('POST', `/papelera/actas/${nueva.id}/recuperar`, { token: admin })).status, 404)
  await datos.borrarBorrador(nueva.id, idLuis)
  // la firma borrada queda guardada aparte y se puede cargar otra
  await datos.guardarArchivo(idLuis, 'firma', 'image/png', Buffer.from('uno'))
  await datos.borrarArchivo(idLuis, 'firma', { por: idLuis })
  assert.ok(!(await datos.leerArchivo(idLuis, 'firma')))
  assert.ok(Object.keys(JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')).archivos).some((k) => k.startsWith(`${idLuis}:firma:borrado:`)))
  // «Eliminación de datos personales»: ahí sí se suprime todo (también lo guardado)
  await datos.borrarArchivo(idLuis, 'firma', { fisico: true })
  assert.ok(!Object.keys(JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8')).archivos).some((k) => k.startsWith(`${idLuis}:firma`)))
  // cambiar el nombre del componente: la sigla sigue igual
  const sa = (await call('GET', '/componentes', { token: admin })).data.componentes.find((c) => c.sigla === 'SA')
  const r = await call('PUT', `/componentes/${sa.id}`, { token: admin, body: { nombre: 'Salud Ambiental y Sanitaria' } })
  assert.deepEqual([r.data.componente.nombre, r.data.componente.sigla], ['Salud Ambiental y Sanitaria', 'SA'])
})

test('Historial: todo queda registrado; el general ve todo, el de componente solo lo suyo, por páginas y con filtros', async () => {
  await new Promise((ok) => setTimeout(ok, 300)) // se guarda al terminar cada respuesta
  assert.equal((await call('GET', '/historial', { token: admin })).status, 403, 'sin aprobarla no se ve')
  await aprobar({ historial: true })
  const todo = (await call('GET', '/historial', { token: admin })).data
  assert.ok(todo.total > 20 && todo.movimientos.length === 50, 'trae páginas de 50')
  const acciones = (await call('GET', '/historial?q=' + encodeURIComponent('Creó a la persona'), { token: admin })).data.movimientos.map((m) => m.accion)
  assert.ok(acciones.some((a) => a.includes('Pedro SA')))
  // nunca se guardan contraseñas
  const claves = (await call('GET', '/historial?modulo=Usuarios', { token: admin })).data.movimientos
  assert.ok(claves.length && claves.every((m) => !('clave' in m.detalle) && !JSON.stringify(m.detalle).includes('12345')))
  assert.ok((await call('GET', '/historial?modulo=Sesión', { token: admin })).data.movimientos.some((m) => m.accion === 'Entró a la app'))
  const p2 = (await call('GET', '/historial?pagina=2', { token: admin })).data
  assert.notEqual(p2.movimientos[0]?.id, todo.movimientos[0].id)
  // el de componente: solo lo de sus componentes; quien no administra, nada
  const carla = await entrar('carla', 'carla-12345')
  const suyo = (await call('GET', '/historial', { token: carla })).data
  assert.ok(suyo.total > 0 && suyo.total < todo.total)
  assert.ok(!suyo.movimientos.some((m) => m.accion.includes('Vigilancia Epidemiológica')), 'no ve la creación del componente VE (lo hizo el general, sin componente)')
  assert.equal((await call('GET', '/historial', { token: ana })).status, 403)
})

test('Formatos por componente, municipio desde el GPS y visitas con el establecimiento', async () => {
  const { municipioCercano } = await import('../shared/municipios.js')
  assert.equal(municipioCercano(10.4631, -73.2532), 'Valledupar')
  assert.equal(municipioCercano(10.04, -73.24), 'Agustín Codazzi')
  assert.equal(municipioCercano(4.6, -74.08), null, 'Bogotá no es del Cesar')
  const comps = (await call('GET', '/componentes', { token: admin })).data.componentes
  const ve = comps.find((c) => c.sigla === 'VE')
  const sub = (await call('POST', `/componentes/${ve.id}/subcomponentes`, { token: admin, body: { nombre: 'Rabia' } })).data.subcomponente
  // sin aprobarla: el subcomponente nuevo de VE trae el acta general (como hoy)
  let s = (await call('GET', '/componentes', { token: admin })).data.subcomponentes.find((x) => x.id === sub.id)
  assert.ok(s.formatos.includes('acta-general'))
  await aprobar({ 'formatos-por-componente': true })
  let d = (await call('GET', '/componentes', { token: admin })).data
  assert.equal(d.porComponente, true)
  assert.deepEqual(d.componentes.find((c) => c.id === ve.id).formatos, [], 'un componente nuevo no trae formatos')
  assert.ok(d.componentes.find((c) => c.sigla === 'SA').formatos.length >= 22, 'Salud Ambiental conserva los suyos')
  assert.deepEqual(d.subcomponentes.find((x) => x.id === sub.id).formatos, [])
  assert.equal((await call('PUT', `/componentes/subcomponentes/${sub.id}`, { token: admin, body: { formatos: ['diligencia-ivc'] } })).status, 400, 'no es de su componente')
  // migrar: ahora sus subcomponentes eligen entre esos
  assert.equal((await call('PUT', `/componentes/${ve.id}`, { token: admin, body: { formatos: ['diligencia-ivc', 'acta-general'] } })).status, 200)
  assert.equal((await call('PUT', `/componentes/subcomponentes/${sub.id}`, { token: admin, body: { formatos: ['diligencia-ivc'] } })).status, 200)
  d = (await call('GET', '/componentes', { token: admin })).data
  s = d.subcomponentes.find((x) => x.id === sub.id)
  assert.deepEqual(s.formatos.sort(), ['acta-general', 'diligencia-ivc'])
  // visitas: el nombre del establecimiento
  await aprobar({ 'visitas-establecimiento': true })
  const subDe = (await call('GET', '/actas/formularios', { token: luis })).data.subcomponentes.find((x) => x.formatos.includes('diligencia-ivc'))
  const ac = (await call('POST', '/actas', { token: luis, body: { tipo: 'diligencia-ivc', subcomponenteId: subDe.id, ...VISITA } })).data.acta
  await call('PUT', `/actas/${ac.id}`, { token: luis, body: { datos: { ...ac.datos, establecimiento: 'Panadería La Espiga' } } })
  const v = (await call('GET', '/visitas', { token: luis })).data.visitas
  assert.equal(v.find((x) => x.id === ac.visitaId)?.lugar, 'Panadería La Espiga', 'la visita trae el nombre del establecimiento')
})

test('«Mi firma» obligatoria para crear actas (firma, documento, cargo e institución) y foto de perfil propia', async () => {
  const pedro = await entrar('pedro', 'pedro-12345')
  await call('PUT', `/permisos/${(await call('GET', '/usuarios', { token: admin })).data.usuarios.find((u) => u.usuario === 'pedro').id}`, { token: admin, body: { permisos: ['actas.usar', 'visitas.registrar'] } })
  assert.equal((await call('PUT', '/perfil/foto', { token: pedro, body: { imagen: FIRMA } })).status, 403, 'sin aprobarla no hay foto propia')
  await aprobar({ 'perfil-completo': true })
  // sin firma ni cargo: dice qué falta y no deja crear
  const f = (await call('GET', '/actas/formularios', { token: pedro })).data
  assert.ok(f.perfilFalta.includes('tu firma') && f.perfilFalta.includes('cargo'))
  const r = await call('POST', '/actas', { token: pedro, body: { tipo: 'diligencia-ivc', ...VISITA } })
  assert.equal(r.data.code, 'PERFIL_INCOMPLETO')
  assert.equal((await call('PUT', '/perfil', { token: pedro, body: { documento: '123', cargo: '', institucion: 'SSD' } })).status, 400, 'el cargo es obligatorio')
  assert.equal((await call('PUT', '/perfil', { token: pedro, body: { documento: '123', cargo: 'Técnico', institucion: 'SSD' } })).status, 200)
  assert.deepEqual((await call('GET', '/actas/formularios', { token: pedro })).data.perfilFalta, ['tu firma'])
  await call('PUT', '/perfil/firma', { token: pedro, body: { imagen: FIRMA } })
  assert.equal((await call('GET', '/actas/formularios', { token: pedro })).data.perfilFalta, undefined, 'completo')
  // foto de perfil propia
  assert.equal((await call('PUT', '/perfil/foto', { token: pedro, body: { imagen: FIRMA } })).status, 200)
  assert.equal((await call('GET', '/perfil/foto', { token: pedro })).status, 200)
  assert.equal((await call('DELETE', '/perfil/foto', { token: pedro })).status, 204)
  assert.equal((await call('GET', '/perfil/foto', { token: pedro })).status, 404)
})

test('seguridad: la información de una visita solo dentro del alcance (componente del administrador de componente, subcomponente del equipo)', async () => {
  await (await import('../server/src/security.js')).reiniciarLimites() // las pruebas anteriores ya entraron muchas veces
  await aprobar({ 'visitas-ver-equipo': true })
  const ot = (await call('POST', '/componentes', { token: admin, body: { nombre: 'Otro Territorio', sigla: 'OT' } })).data.componente
  const otto = (await call('POST', '/usuarios', { token: admin, body: { usuario: 'otto', nombre: 'Otto OT', clave: 'otto-123456', componenteId: ot.id } })).data.usuario
  const tOtto = await entrar('otto', 'otto-123456')
  const vi = await call('POST', '/visitas', { token: tOtto, body: { tipo: 'ivc', lat: 10.4, lng: -73.2, municipio: 'Valledupar' } })
  assert.equal(vi.status, 201)
  const id = vi.data.visita.id
  assert.equal((await call('GET', `/visitas/${id}/info`, { token: tOtto })).status, 200, 'la suya')
  assert.equal((await call('GET', `/visitas/${id}/info`, { token: admin })).status, 200, 'el administrador general, todas')
  // la administradora de componente (SA y VE) no ve la de OT, aunque tenga «Ver visitas de todos»
  const carla = await entrar('carla', 'carla-12345')
  assert.equal((await call('GET', `/visitas/${id}/info`, { token: carla })).status, 404)
  // con «Equipo por subcomponente», «de todos» es de sus subcomponentes: Ana (SA) no ve la de alguien de OT
  const idAna = (await call('GET', '/usuarios', { token: admin })).data.usuarios.find((x) => x.usuario === 'ana').id
  assert.equal((await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar', 'visitas.ver'] } })).status, 200)
  assert.equal((await call('GET', `/visitas/${id}/info`, { token: await entrar('ana', 'ana-12345') })).status, 404)
  // al darle OT a la administradora de componente, ya la ve
  const idCarla = (await call('GET', '/usuarios', { token: admin })).data.usuarios.find((x) => x.usuario === 'carla').id
  const sa = (await call('GET', '/componentes', { token: admin })).data.componentes.find((c) => c.sigla === 'SA')
  await call('PUT', `/usuarios/${idCarla}`, { token: admin, body: { adminComponentes: [sa.id, ot.id] } })
  assert.equal((await call('GET', `/visitas/${id}/info`, { token: await entrar('carla', 'carla-12345') })).status, 200)
  void otto
})

test('Líder por administradora de componente (con permiso del general) y Evidencias por año', async () => {
  const lista = (await call('GET', '/usuarios', { token: admin })).data.usuarios
  const carlaId = lista.find((u) => u.usuario === 'carla').id
  const pedroId = lista.find((u) => u.usuario === 'pedro').id
  const veId = lista.find((u) => u.usuario === 'vero').id
  const carla = await entrar('carla', 'carla-12345')
  // sin aprobar la novedad: no puede (como antes)
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla, body: { lider: true } })).status, 403)
  await aprobar({ 'lideres-admin-componente': true })
  // aprobada pero sin el permiso del general: tampoco
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla, body: { lider: true } })).status, 403)
  // solo el general da el permiso, y solo a un administrador de componente
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: admin, body: { puedeLideres: true } })).status, 400)
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: carla, body: { puedeLideres: true } })).status, 404, 'ella no se lo da a sí misma')
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { puedeLideres: true } })).status, 200)
  const carla2 = await entrar('carla', 'carla-12345')
  assert.ok((await call('GET', '/session', { token: carla2 })).data.usuario.permisos.includes('lideres.marcar'))
  // con el permiso: marca líder a su gente (solo `lider`), no a la de otro componente
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla2, body: { lider: true } })).status, 200)
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla2, body: { lider: false, subcomponenteId: null } })).status, 404, 'solo puede cambiar el líder')
  assert.equal((await call('PUT', `/componentes/usuario/${veId}`, { token: carla2, body: { lider: true } })).status, 404, 'otro componente')
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla2, body: { lider: false } })).status, 200)
  // quitárselo
  await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { puedeLideres: false } })
  const carla3 = await entrar('carla', 'carla-12345')
  assert.equal((await call('PUT', `/componentes/usuario/${pedroId}`, { token: carla3, body: { lider: true } })).status, 403)
})

test('Historial: «A quién» y las dos líneas son de la novedad «historial-quien-a-quien»: sin aprobarla no se guarda; aprobada, sí', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const listaAntes = (await call('GET', '/usuarios', { token: admin })).data.usuarios
  const pedroAntes = listaAntes.find((x) => x.usuario === 'pedro')
  await call('PUT', `/permisos/${pedroAntes.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })
  await new Promise((ok) => setTimeout(ok, 300))
  const sin = (await call('GET', '/historial?q=' + encodeURIComponent('Cambió sus permisos'), { token: admin })).data.movimientos
  assert.ok(!sin.some((m) => m.modulo === 'Permisos' && m.objetivo === pedroAntes.nombre), 'sin la novedad queda como hoy (sin a quién)')
  await aprobar({ 'historial-quien-a-quien': true })
  const lista = (await call('GET', '/usuarios', { token: admin })).data.usuarios
  const pedro = lista.find((x) => x.usuario === 'pedro')
  assert.equal((await call('PUT', `/permisos/${pedro.id}`, { token: admin, body: { permisos: ['visitas.registrar'] } })).status, 200)
  await new Promise((ok) => setTimeout(ok, 300)) // se guarda al terminar la respuesta
  const mov = (await call('GET', '/historial?q=' + encodeURIComponent('Cambió sus permisos'), { token: admin })).data.movimientos
  const el = mov.find((m) => m.modulo === 'Permisos' && m.objetivo === pedro.nombre)
  assert.ok(el, 'el movimiento dice a quién (Pedro SA)')
  assert.equal(el.nombre, 'Administrador')
  // las novedades están registradas con su guía y sin aprobar no están activas
  for (const id of ['historial-quien-a-quien', 'componentes-sin-admin', 'lider-opciones-editables', 'admin-componente-permisos']) {
    assert.ok(NOVEDADES.find((n) => n.id === id)?.pasos?.length, id)
    assert.equal(novedadAprobada({}, id), false)
  }
})

test('«Opciones de la líder editables»: sin aprobarla la líder ve todo su subcomponente; aprobada, solo lo que tenga marcado', async () => {
  const lista = (await call('GET', '/usuarios', { token: admin })).data.usuarios
  const idAna = lista.find((x) => x.usuario === 'ana').id
  assert.equal((await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar'] } })).status, 200)
  const ids = async () => (await call('GET', '/actas', { token: ana })).data.actas.map((a) => a.id)
  const antes = await ids()
  assert.ok(antes.length > 1, 'como líder ve las de su subcomponente (como hoy)')
  await aprobar({ 'lider-opciones-editables': true })
  const sinMarcar = await ids()
  assert.ok(sinMarcar.length < antes.length, 'ser líder ya no basta: falta la casilla «Ver las actas»')
  assert.equal((await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar', 'actas.todas'] } })).status, 200)
  assert.deepEqual((await ids()).sort(), [...antes].sort(), 'con la casilla marcada vuelve a ver todo su subcomponente')
  await aprobar({ 'lider-opciones-editables': false })
  assert.equal((await call('PUT', `/permisos/${idAna}`, { token: admin, body: { permisos: ['visitas.registrar'] } })).status, 200)
  assert.deepEqual((await ids()).sort(), [...antes].sort(), 'apagada vuelve a como estaba')
})

test('«Permisos del administrador de componente»: sin aprobarla tiene todo; aprobada, solo lo que el general le marca; sin escalada', async () => {
  const lista = async () => (await call('GET', '/usuarios', { token: admin })).data.usuarios
  const carlaId = (await lista()).find((x) => x.usuario === 'carla').id
  const pedroId = (await lista()).find((x) => x.usuario === 'pedro').id
  const sesion = async (t) => (await call('GET', '/session', { token: t })).data.usuario.permisos
  const carla = await entrar('carla', 'carla-12345')
  // sin aprobar: como hoy (todo), aunque el general le guarde permisos
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['actas.borrar'] } })).status, 200)
  let p = await sesion(carla)
  assert.ok(['usuarios.componente', 'actas.todas', 'visitas.ver'].every((x) => p.includes(x)) && !p.includes('permisos.componente') && !p.includes('__config'))
  for (const r of ['/usuarios', '/permisos', '/historial', '/papelera']) assert.equal((await call('GET', r, { token: carla })).status, 200, `sin aprobar ${r}`)
  // aprobada, pero sin que el general le guarde permisos: sigue con todo (compatibilidad)
  await aprobar({ 'admin-componente-permisos': true })
  p = await sesion(carla)
  assert.ok(['usuarios.componente', 'permisos.componente', 'historial.componente', 'papelera.componente', 'identidad.componente', 'actas.todas'].every((x) => p.includes(x)) && !p.includes('__config'))
  for (const r of ['/usuarios', '/permisos', '/historial', '/papelera']) assert.equal((await call('GET', r, { token: carla })).status, 200, `compat ${r}`)
  // el general no puede mandar ids que no existen ni la marca interna
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['nada.raro'] } })).status, 400)
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['__config'] } })).status, 400)
  // el general le deja solo «Usuarios de su componente»
  const r = await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['usuarios.componente', 'visitas.registrar'] } })
  assert.equal(r.status, 200)
  assert.deepEqual([...r.data.usuario.permisos].sort(), ['usuarios.componente', 'visitas.registrar'], 'la marca interna no se muestra')
  assert.deepEqual([...(await sesion(carla))].sort(), ['usuarios.componente', 'visitas.registrar'])
  assert.equal((await call('GET', '/usuarios', { token: carla })).status, 200)
  for (const x of ['/permisos', '/historial', '/papelera', `/identidad/${pedroId}`]) assert.equal((await call('GET', x, { token: carla })).status, 403, `sin permiso ${x}`)
  assert.equal((await call('PUT', `/permisos/${pedroId}`, { token: carla, body: { permisos: [] } })).status, 403)
  // sin «Permisos de su gente» no cambia permisos por Usuarios ni al crear
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: carla, body: { permisos: ['visitas.registrar'] } })).status, 403)
  const nuevo = await call('POST', '/usuarios', { token: carla, body: { usuario: 'rosa', nombre: 'Rosa SA', clave: 'rosa-123456', componenteId: (await lista()).find((x) => x.usuario === 'pedro').componenteId, permisos: ['visitas.registrar', 'actas.todas'] } })
  assert.equal(nuevo.status, 201)
  assert.deepEqual(nuevo.data.usuario.permisos, ['visitas.registrar'])
  // sin «Ver todas las actas»: solo lo suyo; con él, lo de sus componentes
  assert.equal((await call('GET', '/actas', { token: carla })).data.actas.length, 0)
  await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['usuarios.componente', 'actas.todas', 'permisos.componente', 'historial.componente', 'papelera.componente'] } })
  assert.ok((await call('GET', '/actas', { token: carla })).data.actas.length > 1, 've las actas de sus componentes')
  for (const x of ['/permisos', '/historial', '/papelera']) assert.equal((await call('GET', x, { token: carla })).status, 200, `con permiso ${x}`)
  assert.equal((await call('PUT', `/permisos/${pedroId}`, { token: carla, body: { permisos: ['visitas.registrar'] } })).status, 200)
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: carla, body: { permisos: ['visitas.registrar'] } })).status, 200)
  // escalada imposible: ni a sí misma, ni a otro administrador, ni con permisos de gestión a una persona
  assert.equal((await call('PUT', `/usuarios/${carlaId}`, { token: carla, body: { permisos: ['historial.componente'] } })).status, 404)
  assert.equal((await call('PUT', `/permisos/${carlaId}`, { token: carla, body: { permisos: [] } })).status, 404)
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: carla, body: { permisos: ['usuarios.componente'] } })).status, 400)
  assert.equal((await call('PUT', `/usuarios/${pedroId}`, { token: ana, body: { permisos: [] } })).status, 403)
  // identidad: solo con «Revisar la identidad de su gente»
  await aprobar({ 'identidad-verificacion': true })
  assert.equal((await call('GET', `/identidad/${pedroId}`, { token: carla })).status, 403)
  await call('PUT', `/usuarios/${carlaId}`, { token: admin, body: { permisos: ['usuarios.componente', 'identidad.componente'] } })
  assert.equal((await call('GET', `/identidad/${pedroId}`, { token: carla })).status, 200)
  await aprobar({ 'identidad-verificacion': false })
  // el general siempre pasa
  for (const x of ['/usuarios', '/permisos', '/historial', '/papelera']) assert.equal((await call('GET', x, { token: admin })).status, 200)
  // apagada la novedad: vuelve a tener todo, como hoy
  await aprobar({ 'admin-componente-permisos': false })
  p = await sesion(carla)
  assert.ok(['usuarios.componente', 'actas.todas', 'visitas.ver'].every((x) => p.includes(x)) && !p.includes('__config') && !p.includes('identidad.componente'))
  for (const x of ['/permisos', '/historial', '/papelera']) assert.equal((await call('GET', x, { token: carla })).status, 200, `apagada ${x}`)
})


test('«Las firmas nunca quedan solas en una hoja»: la diligencia lleva el bloque de firmas con lo que lo precede y el PDF no cambia sin la novedad', async () => {
  const { Corte, conFirmasAcompanadas } = await import('../server/src/pdf/comun.js')
  const { pdfDiligencia } = await import('../server/src/pdf/diligencia.js')
  const { pdfActa } = await import('../server/src/pdf/actas.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const nov = NOVEDADES.find((n) => n.id === 'pdf-firmas-acompanadas')
  assert.ok(nov, 'la novedad existe')
  assert.deepEqual(nov.requiere, ['actas-formatos-completos'])
  assert.ok(!nov.perm, 'sin permiso: la ve quien ve las actas')
  const def = formulario('diligencia-ivc')
  const acta = { id: 1, tipo: 'diligencia-ivc', estado: 'finalizada', numero: 'SSD-SA-2026-01', datos: { firmas: {} }, finalizadoEn: '2026-11-05T15:00:00.000Z' }
  // como hoy: «Responsable del establecimiento» queda solo en la segunda hoja
  const hoy = new Corte()
  await pdfDiligencia(acta, def, { continuo: true, corte: hoy })
  assert.equal(hoy.ultima, 2)
  assert.ok(hoy.debil(), 'se detecta la hoja final con solo firmas')
  // con la novedad: la última hoja lleva las dos firmas y contenido de la sección anterior
  const cortes = []
  const pdf = await conFirmasAcompanadas((corte) => {
    cortes.push(corte)
    return pdfDiligencia(acta, def, { continuo: true, corte })
  })
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  const fin = cortes.at(-1)
  assert.ok(cortes.length > 1 && !fin.debil(), 'la última hoja ya va acompañada')
  assert.equal(fin.ultima, 2)
  const enUltima = fin.anclas.filter((a) => a.pag === fin.ultima)
  assert.ok(enUltima.some((a) => a.clase === 'cuerpo'), 'hay contenido de la sección anterior en la hoja de las firmas')
  assert.equal(enUltima.filter((a) => a.clase === 'firmas').length, 2, 'las dos firmas van juntas')
  const sin = await pdfActa(acta, { continuo: true })
  const con = await pdfActa(acta, { continuo: true, acompanadas: true })
  assert.equal(paginas(sin), paginas(con))
  assert.notEqual(sin.length, con.length, 'con la novedad el PDF es otro')
  // un motivo muy largo del levantamiento ya no se sale de la hoja (hojas con solo «Nombre»)
  const lev = { id: 2, tipo: 'medida-levantamiento', estado: 'finalizada', numero: 'SSD-SA-2026-02', datos: { motivo: 'Se corrigieron los hallazgos. '.repeat(120), firmas: {} }, finalizadoEn: '2026-11-05T15:00:00.000Z' }
  const largo = await pdfActa(lev, { acompanadas: true })
  assert.ok(paginas(largo) <= 3, `levantamiento en ${paginas(largo)} hojas`)
})

test('«Toma de muestras de alimentos»: sin aprobarla no se ofrece ni se crea; aprobada, sale en Alimentos, se llena, se finaliza y da su PDF', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const nov = NOVEDADES.find((n) => n.id === 'acta-toma-muestras-alimentos')
  assert.ok(nov, 'la novedad existe')
  assert.deepEqual(nov.requiere, ['actas-formatos-completos', 'equipo-subcomponentes'])
  assert.ok(!nov.perm, 'sin permiso: la ve quien ve las actas')
  assert.equal(nov.pasos[0].ruta, '/actas')
  assert.equal(nov.pasos[0].objetivo, 'actas-nueva')
  const comp = (await call('GET', '/componentes', { token: admin })).data
  const ali = comp.subcomponentes.find((s) => s.nombre === 'Alimentos')
  await aprobar({ 'equipo-subcomponentes': true, 'actas-salud-ambiental': true, 'perfil-completo': false, 'acta-toma-muestras-alimentos': false })
  // sin aprobarla: nada cambia
  let f = (await call('GET', '/actas/formularios', { token: ana })).data
  assert.ok(!f.formularios.some((x) => x.id === 'toma-muestras-alimentos'))
  assert.ok(!f.grupos.some((g) => g.id === 'toma-muestras'))
  assert.ok(!f.subcomponentes.some((s) => s.formatos.includes('toma-muestras-alimentos')))
  assert.equal((await call('POST', '/actas', { token: ana, body: { tipo: 'toma-muestras-alimentos', subcomponenteId: ali.id, ...VISITA } })).status, 400)
  assert.equal((await call('PUT', `/componentes/subcomponentes/${ali.id}`, { token: admin, body: { formatos: ['toma-muestras-alimentos'] } })).status, 400, 'sin aprobarla no existe')
  // aprobada: sale en el grupo «Toma de muestras» y, por defecto, en Alimentos
  await aprobar({ 'acta-toma-muestras-alimentos': true })
  f = (await call('GET', '/actas/formularios', { token: ana })).data
  assert.ok(f.formularios.some((x) => x.id === 'toma-muestras-alimentos' && x.grupo === 'toma-muestras'))
  assert.ok(f.grupos.some((g) => g.id === 'toma-muestras' && g.titulo === 'Toma de muestras'))
  const enAli = f.subcomponentes.find((s) => s.nombre === 'Alimentos')
  assert.ok(enAli.formatos.includes('toma-muestras-alimentos'), 'Alimentos la tiene por defecto')
  assert.equal(enAli.formatos.length, 24, 'los 22 de siempre, el acta general y la toma de muestras')
  const sqp = (await call('GET', '/actas/formularios', { token: luis })).data.subcomponentes.find((s) => s.nombre === 'SQP')
  assert.ok(!sqp.formatos.includes('toma-muestras-alimentos'), 'los demás subcomponentes no')
  const deSqp = await call('POST', '/actas', { token: luis, body: { tipo: 'toma-muestras-alimentos', subcomponenteId: sqp.id, ...VISITA } })
  assert.equal(deSqp.status, 400, `no es de SQP: ${JSON.stringify(deSqp.data)}`)
  // se crea, se llena, se finaliza y da su PDF
  const crear = await call('POST', '/actas', { token: ana, body: { tipo: 'toma-muestras-alimentos', subcomponenteId: ali.id, ...VISITA } })
  assert.equal(crear.status, 201)
  const acta = crear.data.acta
  const def = formulario('toma-muestras-alimentos')
  assert.equal(def.secciones.flatMap((s) => s.campos).find((c) => c.id === 'muestras').filas, 7)
  const datos = {
    ...acta.datos, fecha: `${ANIO}-11-05`, hora: '09:30', objeto: 'CONTROL DE CALIDAD', establecimiento: 'Carnicería El Buen Corte', direccion: 'Cra 9 # 5-10', ciudad: 'Valledupar', departamento: 'Cesar', representante: 'Ana Ríos',
    muestras: [{ orden: '1', unidades: '3', contenido: '500 g', producto: 'Salchicha Zenú', temperatura: '4', envase: 'Bolsa', lote: 'L1', registro: 'RSAA1' }],
    contramuestraOficial: 'SI', contramuestraInteresado: 'NO', analisis: 'Microbiológico', recibeFecha: `${ANIO}-11-05`, recibeHora: '14:10', recibeTemperatura: '5 °C',
    firmas: { funcionarios: acta.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Ana Ríos', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }], laboratorio: [{ nombre: 'Marta Pérez', firma: FIRMA }] },
  }
  const fin = await call('POST', `/actas/${acta.id}/finalizar`, { token: ana, body: { datos } })
  assert.equal(fin.status, 200, JSON.stringify(fin.data))
  const pdf = await call('GET', `/actas/${acta.id}/pdf`, { token: ana })
  assert.equal(pdf.status, 200)
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
  assert.match(pdf.buf.toString('latin1'), /MediaBox \[0 0 792 612\]/)
  // en Componentes se ve el grupo y se puede dar a otro subcomponente
  assert.equal((await call('PUT', `/componentes/subcomponentes/${sqp.id}`, { token: admin, body: { formatos: ['toma-muestras-alimentos'] } })).status, 200)
  // vuelve a apagarse: ya no se ofrece
  await aprobar({ 'acta-toma-muestras-alimentos': false })
  assert.ok(!(await call('GET', '/actas/formularios', { token: ana })).data.formularios.some((x) => x.id === 'toma-muestras-alimentos'))
})

test('«Toma de muestras de alimentos»: los textos largos de la tabla se ajustan en varios renglones y el PDF no los trunca con «…»', async () => {
  await aprobar({ 'equipo-subcomponentes': true, 'actas-salud-ambiental': true, 'perfil-completo': false, 'acta-toma-muestras-alimentos': true })
  const comp = (await call('GET', '/componentes', { token: admin })).data
  const ali = comp.subcomponentes.find((s) => s.nombre === 'Alimentos')
  const crear = await call('POST', '/actas', { token: ana, body: { tipo: 'toma-muestras-alimentos', subcomponenteId: ali.id, ...VISITA } })
  assert.equal(crear.status, 201)
  const acta = crear.data.acta
  const largo = (i) => ({
    orden: String(i + 1), unidades: '3', contenido: '450 g', temperatura: '4',
    producto: 'Galletas de vainilla rellenas de crema 450 g Marca Dulce Sabor',
    envase: 'Bolsa plástica sellada de polipropileno', lote: `L2026-11-00${80 + i} vence 12/2027`, registro: 'INVIMA RSAA-0001234-2026',
  })
  const datos = {
    ...acta.datos, fecha: `${ANIO}-11-05`, hora: '09:30', objeto: 'CONTROL DE CALIDAD', establecimiento: 'Panadería El Trigal', direccion: 'Cra 9 # 5-10', representante: 'Ana Ríos', ciudad: 'Valledupar', departamento: 'Cesar',
    muestras: Array.from({ length: 7 }, (_, i) => largo(i)), contramuestraOficial: 'SI', contramuestraInteresado: 'NO', analisis: 'Microbiológico',
    firmas: { funcionarios: acta.datos.firmas.funcionarios, establecimiento: [{ nombre: 'Ana Ríos', documento: '49111222', cargo: 'Propietaria', firma: FIRMA }], laboratorio: [{ nombre: 'Marta Pérez', firma: FIRMA }] },
  }
  const fin = await call('POST', `/actas/${acta.id}/finalizar`, { token: ana, body: { datos } })
  assert.equal(fin.status, 200, JSON.stringify(fin.data))
  const pdf = await call('GET', `/actas/${acta.id}/pdf`, { token: ana })
  assert.equal(pdf.status, 200)
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-')
  if (process.env.MUESTRAS_PDF_OUT) fs.writeFileSync(process.env.MUESTRAS_PDF_OUT, pdf.buf)
  const texto = pdf.buf.toString('latin1')
  assert.ok(!texto.includes('…') && !texto.includes('...'), 'no hay texto truncado con puntos suspensivos')
  await aprobar({ 'acta-toma-muestras-alimentos': false })
})

test('«Permisos del administrador de componente en Permisos»: novedad nueva con su guía, sin aprobar no cambia nada y exige sus tres requisitos', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const n = NOVEDADES.find((x) => x.id === 'admin-permisos-en-permisos')
  assert.ok(n, 'está registrada')
  assert.equal(n.modulo, 'Permisos')
  assert.equal(n.perm, 'usuarios.admin')
  assert.deepEqual([...n.requiere].sort(), ['admin-componente-permisos', 'equipo-subcomponentes', 'permisos-modulo'])
  assert.equal(n.pasos[0].ruta, '/permisos')
  assert.equal(n.pasos[0].objetivo, 'admin-permisos')
  assert.equal(novedadAprobada({}, n.id), false)
  // el panel de Permisos lleva la marca de la guía
  assert.ok(fs.readFileSync(new URL('../src/components/PermisosEquipo.tsx', import.meta.url), 'utf8').includes('data-guia="admin-permisos"'))
  // aprobarla sola (sin sus requisitos) no la activa
  assert.equal(novedadAprobada({ devNovedades: { [n.id]: true } }, n.id), false)
})

test('«Guía por módulo»: novedad nueva, todas las novedades visibles traen su frase corta y la guía solo señala pantallas que existen', async () => {
  const { NOVEDADES, novedadAprobada } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-por-modulo')
  assert.ok(n, 'está registrada')
  assert.equal(n.modulo, 'Guía')
  assert.deepEqual(n.requiere, ['diseno-ajustes'])
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  assert.equal(novedadAprobada({}, n.id), false)
  // aviso corto: toda novedad no interna trae su frase de 8 palabras o menos
  for (const x of NOVEDADES.filter((y) => !y.interna)) {
    assert.ok(typeof x.corto === 'string' && x.corto.trim(), `${x.id}: falta corto`)
    assert.ok(x.corto.trim().split(/\s+/).length <= 8, `${x.id}: corto muy largo`)
  }
  // los data-guia que existen en las pantallas
  const existentes = new Set()
  const leer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const ruta = path.join(d, f.name)
      if (f.isDirectory()) leer(ruta)
      else if (/\.tsx$/.test(f.name)) for (const m of fs.readFileSync(ruta, 'utf8').matchAll(/(?:data-guia|[ {]guia)="([^"]+)"/g)) existentes.add(m[1])
    }
  }
  leer(fileURLToPath(new URL('../src', import.meta.url)))
  assert.deepEqual(GUIA.map((m) => m.modulo), ['inicio', 'actas', 'visitas', 'evidencias', 'usuarios', 'componentes', 'permisos', 'historial', 'mi-contrato', 'contratos', 'eliminados', 'ajustes'])
  for (const m of GUIA) {
    assert.ok(m.pasos.filter((p) => !p.conNovedad).length >= 3 && m.pasos.filter((p) => !p.conNovedad).length <= (m.modulo === 'contratos' ? 27 : 6), `${m.modulo}: de 3 a 6 pasos`)
    for (const p of m.pasos) {
      assert.ok(p.titulo.split(/\s+/).length <= 4, `${m.modulo}/${p.titulo}: título largo`)
      assert.ok(p.texto.split(/\s+/).length <= 14, `${m.modulo}/${p.titulo}: texto largo`)
      if (p.novedad) assert.ok(NOVEDADES.some((x) => x.id === p.novedad), `${p.novedad} no existe`)
      for (const o of [p.objetivo].flat().filter(Boolean)) assert.ok(existentes.has(o), `${m.modulo}: el data-guia «${o}» no existe en src`)
    }
  }
  for (const x of NOVEDADES.filter((y) => !y.interna)) for (const p of x.pasos) if (p.objetivo && x.id === 'guia-por-modulo') assert.ok(existentes.has(p.objetivo))
})

test('«Guía por módulo»: cada quien ve los módulos y pasos que tiene, sin repetir', async () => {
  const { GUIA, guiaCompleta, pasosDeModulo } = await import('../shared/guia.js')
  const todo = { aprobada: () => true, permitido: () => true, ruta: () => true }
  const completa = guiaCompleta(todo)
  assert.ok(completa.length >= 25 && completa.length < 91)
  assert.equal(new Set(completa.map((p) => `${p.ruta}|${p.titulo}|${p.texto}`)).size, completa.length, 'sin pasos repetidos')
  // sin acceso a Permisos ni Componentes, esos módulos no salen; sin permiso, el paso del administrador tampoco
  const sinAdmin = { aprobada: () => true, permitido: (p) => p !== 'usuarios.admin', ruta: (r) => !['/permisos', '/componentes'].includes(r) }
  assert.ok(!guiaCompleta(sinAdmin).some((p) => p.ruta === '/permisos' || p.ruta === '/componentes'))
  assert.equal(guiaCompleta(sinAdmin, 'permisos').length, 0)
  // sin la función aprobada, su paso no sale
  const sinAnio = { ...todo, aprobada: (id) => id !== 'evidencias-por-anio' }
  const ev = GUIA.find((m) => m.modulo === 'evidencias')
  assert.equal(pasosDeModulo(ev, sinAnio).length, pasosDeModulo(ev, todo).length - 1)
  // la guía de un solo módulo
  assert.ok(guiaCompleta(todo, 'visitas').every((p) => p.ruta === '/visitas'))
})

test('«Guía por módulo»: el servidor guarda la sesión anterior; la primera vez es null y la segunda trae la fecha', async () => {
  await (await import('../server/src/security.js')).reiniciarLimites() // las pruebas anteriores ya entraron muchas veces
  await aprobar({ 'usuarios-acceso': true })
  const nuevo = await call('POST', '/usuarios', { token: admin, body: { usuario: 'zoe-sesion', nombre: 'Zoe Sesión', clave: 'zoe-sesion-123' } })
  assert.equal(nuevo.status, 201)
  const a = await call('POST', '/session', { body: { usuario: 'zoe-sesion', clave: 'zoe-sesion-123' } })
  assert.equal(a.status, 200)
  assert.equal(a.data.usuario.anterior, null, 'primera vez')
  assert.equal((await call('GET', '/session', { token: a.data.token })).data.usuario.anterior, null, 'sigue siendo nueva al recargar')
  const b = await call('POST', '/session', { body: { usuario: 'zoe-sesion', clave: 'zoe-sesion-123' } })
  assert.ok(Number.isFinite(Date.parse(b.data.usuario.anterior)), 'la segunda trae la fecha de la primera')
  assert.equal((await call('GET', '/session', { token: b.data.token })).data.usuario.anterior, b.data.usuario.anterior)
  const c = await call('POST', '/session', { body: { usuario: 'zoe-sesion', clave: 'zoe-sesion-123' } })
  assert.ok(Date.parse(c.data.usuario.anterior) >= Date.parse(b.data.usuario.anterior))
})

test('«Novedades»: la persona nueva no ve el aviso y la antigua solo ve lo aprobado después de su última sesión', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { novedadesParaAviso, pasosDeAviso } = await import('../shared/guia.js')
  const content = { devNovedades: { 'evidencias-por-anio': '2026-11-05T10:00:00.000Z', 'historial-quien-a-quien': '2026-10-01T10:00:00.000Z', 'guia-por-modulo': '2026-11-06T10:00:00.000Z', 'admin-desde-variables': '2026-11-06T10:00:00.000Z' } }
  const base = { novedades: NOVEDADES, content, descartadas: [], aprobada: (id) => Boolean(content.devNovedades[id]), permitida: () => true, rutaOk: () => true }
  assert.deepEqual(novedadesParaAviso({ ...base, anterior: null }), [], 'nueva: nada')
  assert.deepEqual(novedadesParaAviso({ ...base, anterior: undefined }), [], 'sin dato: nada')
  const antigua = novedadesParaAviso({ ...base, anterior: '2026-11-01T00:00:00.000Z' }).map((n) => n.id)
  assert.deepEqual(antigua, ['evidencias-por-anio', 'guia-por-modulo'], 'solo lo reciente y no interno')
  assert.deepEqual(novedadesParaAviso({ ...base, anterior: '2026-11-01T00:00:00.000Z', descartadas: ['guia-por-modulo'] }).map((n) => n.id), ['evidencias-por-anio'])
  assert.deepEqual(novedadesParaAviso({ ...base, anterior: '2026-11-01T00:00:00.000Z', rutaOk: (r) => r !== '/evidencias' }).map((n) => n.id), ['guia-por-modulo'], 'sin acceso a la pantalla, no')
  // «Ver»: un paso corto por novedad, en la pantalla de su primer paso
  const pasos = pasosDeAviso(novedadesParaAviso({ ...base, anterior: '2026-11-01T00:00:00.000Z' }), () => true)
  assert.equal(pasos.length, 2)
  assert.equal(pasos[0].ruta, '/evidencias')
  assert.equal(pasos[0].texto, 'Evidencias por año')
})

test('«guia-con-ejemplos»: novedad que depende de la guía por módulo y todo paso de lista trae un ejemplo corto', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'guia-con-ejemplos')
  assert.ok(n && !n.interna)
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.ok(n.corto.split(' ').length <= 8)
  assert.equal(n.pasos.length, 1)
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  let conEjemplo = 0
  for (const m of GUIA) {
    for (const p of m.pasos) {
      if (p.objetivo) assert.ok(p.ejemplo || p.fijo, `${m.modulo}: «${p.titulo}» necesita ejemplo o fijo`)
      if (!p.ejemplo) continue
      conEjemplo++
      assert.ok(p.ejemplo.filas.length >= 1 && p.ejemplo.filas.length <= 3)
      for (const f of p.ejemplo.filas) {
        assert.ok(f.principal.length <= 70 && (f.secundario ?? '').length <= 70 && (f.marca ?? '').length <= 70, f.principal)
      }
    }
  }
  assert.ok(conEjemplo >= 10)
})

test('«guia-con-ejemplos»: cada objetivo con ejemplo está marcado con data-vacio en su pantalla', async () => {
  const { GUIA } = await import('../shared/guia.js')
  const { readFileSync, readdirSync, statSync } = await import('node:fs')
  const { join } = await import('node:path')
  const archivos = []
  const recorre = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) recorre(p); else if (/\.tsx$/.test(n)) archivos.push(readFileSync(p, 'utf8')) })
  recorre('src')
  // este elemento solo existe cuando hay datos (la guía lo busca y, si falta, muestra el ejemplo)
  const SOLO_CON_DATOS = ['admin-permisos', 'activar-correo', 'activar-enviar', 'contrato-eliminar', 'ficha-cdp', 'ficha-elegir', 'adiciones-pagos', 'ficha-saldos', 'ficha-pagar', 'ficha-rp2-numero', 'guardar-pdf', 'aviso-sin-senal' /* NOVEDAD:sin-senal-lectura: el aviso solo existe sin señal */] // «ficha-rp2-numero» (NOVEDAD:adiciones-rp2-numero-despues): el campo vive en la ficha de un contrato con una adición sin número; «guardar-pdf» (NOVEDAD:pdf-guardado-cargas): la casilla solo existe cuando ya se leyó un documento; los dos últimos viven en la ficha de un contrato real (la guía lleva a ella); «adiciones-pagos» (NOVEDAD:contratos-adiciones-pago-unico) solo existe cuando ya se leyó una adición
  for (const m of GUIA) {
    for (const p of m.pasos) {
      if (!p.ejemplo || p.conNovedad) continue
      assert.ok(p.objetivo || p.objetivoConEjemplos, `«${p.titulo}»: un ejemplo necesita objetivo`)
      for (const o of [].concat(p.objetivo ?? p.objetivoConEjemplos)) {
        if (SOLO_CON_DATOS.includes(o)) continue
        const ok = archivos.some((t) => new RegExp(`data-guia=(?:"${o}"|\{[^}]*'${o}'[^}]*\})[^>]*data-vacio=\{`).test(t))
        assert.ok(ok, `${o}: falta data-vacio en su pantalla`)
      }
    }
  }
})

test('«guia-pasos-completos»: novedad nueva, pasos de Actas con ejemplo propio y objetivo visible en el celular', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA, ejemploDePaso, primeroVisible } = await import('../shared/guia.js')
  const { readFileSync } = await import('node:fs')
  const n = NOVEDADES.find((x) => x.id === 'guia-pasos-completos')
  assert.ok(n && !n.interna)
  assert.deepEqual(n.requiere, ['guia-por-modulo'])
  assert.ok(n.corto.split(' ').length <= 8)
  assert.equal(n.pasos[0].objetivo, 'boton-guia')
  const ids = NOVEDADES.map((x) => x.id)
  // las novedades de guía posteriores se insertan entre esta y «primera-apertura»; esta sigue estando antes y nada más se interpone
  assert.ok(ids.slice(ids.indexOf('guia-pasos-completos') + 1, ids.indexOf('primera-apertura')).every((x) => x.startsWith('guia-') || x === 'historial-detalle-completo' || x === 'acta-correo-varios' || x === 'sin-senal-fotos' || x === 'consola-limpia' || x === 'actas-datos-validados' || x === 'historial-campos-seguros' || x === 'permisos-delegados-acotados' || x === 'acceso-bloqueo-justo' || x === 'sesion-cierre-real' || x === 'csp-estricta' || x === 'consola-aviso' || x === 'contratos-textos-recogidos' || x === 'evidencias-filtro-persona' || x === 'actas-corrector-ortografico' || x === 'corrector-toda-el-acta' || x === 'arranque-recuperable' || x === 'almacen-pdf-neutro' || x === 'pdf-guardado-cargas' || x === 'contratos-carga' || x === 'contratos-actas-inicio' || x === 'primer-ingreso-cedula' || x === 'eliminar-logico' || x === 'contratos-ficha-unica' || x === 'contratos-elegir-dato' || x === 'contratos-adiciones' || x === 'contratos-adiciones-fechas' || x === 'seguridad-ronda-1' || x === 'contratos-adiciones-pago-unico' || x === 'contratos-adiciones-rp2-valor' || x === 'contratos-cronograma-saldos' || x === 'contratos-pagos-marcados' || x === 'autoguardado-reintento' || x === 'toque-44px' || x === 'adiciones-rp2-numero-despues' || x === 'filtro-por-concepto' || x === 'sin-senal-lectura' || x === 'sin-senal-actas' || x === 'acta-fecha-del-dia' || ['sin-senal-formatos', 'guardado-sin-pisar', 'toque-44px-menu', 'historial-sin-correo', 'entrada-sin-nulos', 'sin-senal-pdf', 'sin-senal-correo', 'toque-44px-acta'].includes(x)))
  const actas = GUIA.find((m) => m.modulo === 'actas')
  for (const t of ['Llena y firma', 'PDF y envío']) {
    const p = actas.pasos.find((x) => x.titulo === t)
    assert.ok(!p.objetivo && !p.ejemplo, 'sin la novedad sigue siendo solo texto')
    assert.ok(p.ejemploPasos.filas.length >= 1 && p.ejemploPasos.filas.length <= 3)
    for (const f of p.ejemploPasos.filas) assert.ok(f.principal.length <= 70 && (f.secundario ?? '').length <= 70)
    assert.equal(ejemploDePaso(p, false), null)
    assert.equal(ejemploDePaso(p, true), p.ejemploPasos)
  }
  const visible = (e) => e.alto > 0
  const oculto = { alto: 0 }
  const real = { alto: 40 }
  assert.equal(primeroVisible([oculto, real], visible), real)
  assert.equal(primeroVisible([oculto], visible), oculto)
  assert.equal(primeroVisible([], visible), null)
  const g = readFileSync('src/lib/guia.tsx', 'utf8')
  assert.match(g, /novedadAprobada\(content, 'guia-pasos-completos'\)/)
  assert.match(g, /completos\s*\?\s*primeroVisible\(/)
  assert.match(g, /titulo="Ejemplo ilustrativo"/)
})
