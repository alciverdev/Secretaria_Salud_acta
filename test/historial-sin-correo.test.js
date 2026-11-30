import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { banco } from './fixtures/banco.js'

// Novedad «historial-sin-correo». Archivos temporales; nunca la base real.
const T = banco('histcorreo')

const esperar = () => new Promise((ok) => setTimeout(ok, 350)) // el historial se guarda al terminar la respuesta
const historial = async () => (await T.call('GET', '/historial?por_pagina=100', { token: T.admin })).data.movimientos
const finalizada = async () => {
  const a = (await T.call('POST', '/actas', { token: T.uno, body: { tipo: 'diligencia-ivc' } })).data.acta
  const r = await T.call('POST', `/actas/${a.id}/finalizar`, { token: T.uno, body: { datos: T.DATOS() } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return a.id
}
const enviar = (id, para) => T.call('POST', `/actas/${id}/enviar`, { token: T.uno, body: { para, acepta: true } })

test('sin aprobar queda como hoy; aprobada, lo nuevo sale tapado y lo viejo no se toca', async () => {
  const id = await finalizada()
  assert.equal((await enviar(id, 'antes@ejemplo.com')).status, 200)
  await esperar()
  const viejo = (await historial()).find((m) => m.accion.includes('por correo'))
  assert.equal(viejo.accion, 'Envió el acta por correo a antes@ejemplo.com')
  assert.equal(viejo.detalle.para, 'antes@ejemplo.com')

  assert.equal((await T.aprobar({ 'historial-sin-correo': true, 'historial-detalle-completo': true })).status, 200)
  assert.equal((await enviar(id, 'despues@ejemplo.com')).status, 200)
  await esperar()
  const todos = await historial()
  const nuevo = todos.find((m) => m.accion.includes('por correo'))
  assert.equal(nuevo.accion, 'Envió el acta por correo a d******@ejemplo.com')
  assert.ok(!JSON.stringify(nuevo).includes('despues@'), JSON.stringify(nuevo))
  assert.equal(todos.find((m) => m.id === viejo.id).accion, viejo.accion)
})

test('varias direcciones y otros campos de correo también se tapan; el nombre no cambia', async () => {
  const { sinCorreos, taparEnTexto } = await import('../server/src/sinCorreo.js')
  const c = sinCorreos({ para: 'uno@ejemplo.com, dos@ejemplo.com', correo: ['tres@ejemplo.com', { x: 'cuatro@ejemplo.com' }], email: { y: 'z@ejemplo.com' }, nombre: 'PRUEBA UNO', activo: true })
  assert.ok(!/uno@|dos@|tres@|cuatro@|z@ej/.test(JSON.stringify(c)), JSON.stringify(c))
  assert.equal(c.nombre, 'PRUEBA UNO')
  assert.equal(taparEnTexto('No se pudo: persona@ejemplo.com: rechazado'), 'No se pudo: p******@ejemplo.com: rechazado')
})

test('registro y guía: un paso en Historial para quien lo ve', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const { GUIA, GUIA_ORDENADA } = await import('../shared/guia.js')
  const n = NOVEDADES.find((x) => x.id === 'historial-sin-correo')
  assert.ok(!n.interna && n.pasos.length === 1 && n.perm.includes('historial.componente'))
  assert.ok(n.corto.split(' ').length <= 8)
  assert.ok(fs.readFileSync('src/pages/Historial.tsx', 'utf8').includes('historial-lista'))
  for (const g of [GUIA, GUIA_ORDENADA]) assert.equal(g.find((m) => m.modulo === 'historial').pasos.filter((p) => p.novedad === 'historial-sin-correo').length, 1)
})

// 3) ningún campo de un registro nuevo conserva una dirección completa
const SIN = /(secreto\.(nombre|motivo|directo)|oculto|entidad\.nueva)@/

test('motivo, nombre, usuario, texto de búsqueda y datos de la entidad salen tapados', async () => {
  assert.equal((await T.aprobar({ 'historial-sin-correo': true, 'identidad-verificacion': true, 'historial-detalle-completo': true, 'legal-privacidad': true, 'legal-datos-entidad': true, 'historial-campos-seguros': true })).status, 200)
  const yo = (await T.call('POST', '/usuarios', { token: T.admin, body: { usuario: 'secreto.dos', nombre: 'secreto.nombre@ejemplo.com', clave: 'Prueba-1234' } })).data.usuario
  // se deja «en revisión» en el archivo temporal para poder rechazarla con motivo
  const d = T.enDisco()
  d.users.find((x) => x.id === yo.id).identidad = 'en_revision'
  fs.writeFileSync(process.env.DATOS_FILE, JSON.stringify(d))
  const r = await T.call('PUT', `/identidad/${yo.id}/decision`, { token: T.admin, body: { aprobar: false, motivo: 'Confirma tu correo secreto.motivo@ejemplo.com' } })
  const ent = await T.call('PUT', '/legal/entidad', { token: T.admin, body: { entidad: { correo: 'entidad.nueva@ejemplo.com', nombre: 'Entidad oculto@ejemplo.com' }, correo: 'entidad.nueva@ejemplo.com' } })
  assert.equal(ent.status, 200, JSON.stringify(ent.data))
  await esperar()
  const crudo = JSON.stringify(T.enDisco().historial.slice(-4))
  assert.ok(!SIN.test(crudo), crudo)
  const todos = await historial()
  assert.ok(todos.some((m) => m.accion.startsWith('Creó a la persona «s******@ejemplo.com»')), JSON.stringify(todos.slice(0, 5).map((m) => m.accion)))
  assert.ok(JSON.stringify(todos).includes('e******@ejemplo.com'))
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const rechazo = todos.find((m) => m.accion.includes('Rechazó su identidad'))
  assert.equal(rechazo.detalle.motivo, 'Confirma tu correo s******@ejemplo.com')
  assert.ok(todos.some((m) => m.accion.includes('Rechazó su identidad: Confirma tu correo s******@ejemplo.com')))
})

test('el tapado es total: cortes, varias direcciones, nombres de campo, anidado y textos enormes', async () => {
  const { sinCorreos, taparEnTexto } = await import('../server/src/sinCorreo.js')
  for (const t of ['persona@', 'a:persona@x.co/otra.persona@y.co', 'correo=persona@x.co', '<persona@x.co>', 'persona@x@otra@y']) assert.ok(!/persona|otra(?!\.p)@/.test(taparEnTexto(t)), taparEnTexto(t))
  assert.equal(taparEnTexto('p******@ejemplo.com'), 'p******@ejemplo.com')
  const r = sinCorreos({ detalle: { motivo: 'x persona@x.co', completo: { buscable: 'persona@x.co', cambios: [{ antes: 'persona@x.co' }] } }, 'persona@x.co': 1 })
  assert.ok(!JSON.stringify(r).includes('persona'), JSON.stringify(r))
  const t = Date.now()
  taparEnTexto('a'.repeat(200000) + '@')
  assert.ok(Date.now() - t < 1000)
})

test('los registros que no pasan por las rutas generales también se tapan', async () => {
  const { agregarHistorial } = await import('../server/src/datos.js')
  await agregarHistorial({ userId: null, nombre: 'secreto.directo@ejemplo.com', rol: null, componenteId: null, objetivo: null, objetivoComponenteId: null, modulo: 'Contratos', accion: 'Aviso a secreto.directo@ejemplo.com', detalle: {}, metodo: 'POST', ruta: '/x', ip: '' })
  assert.ok(!SIN.test(JSON.stringify(T.enDisco().historial.at(-1))))
  assert.match(fs.readFileSync('server/src/almacen.js', 'utf8'), /tapa\(evento\(nuevo\)\), \{ cli \}/)
})

test('signos pegados antes del «@» no dejan la dirección a la vista, y el texto normal no cambia', async () => {
  const { taparEnTexto } = await import('../server/src/sinCorreo.js')
  for (const x of "/='{}|+!#%&*?^`~$-_.\\") {
    const r = taparEnTexto(`De ana${x}@ejemplo.com hoy`)
    assert.ok(!r.includes('ana') && r.startsWith('De a*') && r.endsWith('@ejemplo.com hoy'), `${x}: ${r}`)
  }
  const normal = "Cambió «a/b = c» {d|e} y/o 'f' (g)"
  assert.equal(taparEnTexto(normal), normal)
  assert.equal(taparEnTexto(`${normal} p@ejemplo.com`), `${normal} p*@ejemplo.com`)
})
