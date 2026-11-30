import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before } from 'node:test'
import { diaCO } from '../../shared/fechaActa.js'

// Banco aislado para pruebas de servidor: archivos temporales, nunca la base real. Cada archivo de prueba corre en su propio proceso.
export function banco(nombre) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${nombre}-`))
  Object.assign(process.env, {
    STATE_FILE: path.join(dir, 'estado.json'),
    DATOS_FILE: path.join(dir, 'datos.json'),
    DEV_KEY: 'clave-de-prueba-larga-123-para-el-centro',
    JWT_SECRET: 'x'.repeat(40),
    ARCHIVOS_KEY: 'k'.repeat(40),
    ADMIN_USER: 'admin',
    ADMIN_PASSWORD: 'Admin-1234',
    CORREO_SIMULADO: path.join(dir, 'correos.json'),
    DATABASE_URL: '', // vacía: dotenv no la vuelve a cargar del .env
  })
  const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../../public/favicon.png', import.meta.url)).toString('base64')
  const b = {}
  let server
  let u
  b.call = async (method, p, { body, token, headers } = {}) => {
    const r = await fetch(u + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null }
  }
  b.entrar = async (usuario, clave) => (await b.call('POST', '/session', { body: { usuario, clave } })).data?.token
  b.aprobar = (novedades) => b.call('PUT', '/control/novedades', { body: { novedades }, headers: { 'x-dev-key': process.env.DEV_KEY } })
  b.enDisco = () => JSON.parse(fs.readFileSync(process.env.DATOS_FILE, 'utf8'))
  b.DATOS = () => ({
    ciudad: 'Valledupar', fecha: diaCO(), funcionarios: 'PRUEBA UNO', entidad: 'Secretaría de Salud Departamental del Cesar', establecimiento: 'Establecimiento de Ejemplo', direccion: 'Calle 1 # 2-3',
    correo: 'persona@ejemplo.com', fin: 'verificar condiciones', atendido: 'PRUEBA ATIENDE', atendidoCc: '1000000009', atendidoCalidad: 'administrador', objetivo: 'Inspección', antecedentes: 'NO', desarrollo: 'Recorrido.',
    firmas: { funcionarios: [{ nombre: 'PRUEBA UNO', firma: FIRMA }], establecimiento: [{ nombre: 'PRUEBA ATIENDE', documento: '1000000009', cargo: 'Administrador', firma: FIRMA }] },
  })
  before(async () => {
    const { app, ensureReady } = await import('../../server/src/app.js')
    await ensureReady()
    await new Promise((ok) => { server = app.listen(0, ok) })
    u = `http://localhost:${server.address().port}/api`
    await b.aprobar({ 'usuarios-acceso': true, componentes: true, 'firma-usuario': true, 'actas-digitales': true, 'actas-formatos-completos': true, historial: true })
    b.admin = await b.entrar('admin', 'Admin-1234')
    const comp = (await b.call('POST', '/componentes', { token: b.admin, body: { nombre: 'Componente de Prueba', sigla: 'CP' } })).data.componente.id
    b.unoId = (await b.call('POST', '/usuarios', { token: b.admin, body: { usuario: 'prueba.uno', nombre: 'PRUEBA UNO', clave: 'Prueba-1234' } })).data.usuario.id
    await b.call('PUT', `/componentes/usuario/${b.unoId}`, { token: b.admin, body: { componenteId: comp } })
    b.uno = await b.entrar('prueba.uno', 'Prueba-1234')
  })
  after(() => {
    server.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return b
}
