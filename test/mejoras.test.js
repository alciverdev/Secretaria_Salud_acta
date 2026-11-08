import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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
