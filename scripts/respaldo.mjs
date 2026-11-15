// Copia de seguridad diaria (la corre .github/workflows/respaldo.yml a las 10:00 p. m. de Colombia), FUERA de la app:
//   1. pone la app en pausa con un aviso (si ya estaba en pausa por otra razón, la deja como estaba)
//   2. abre dos «túneles» de un solo uso: un usuario con clave nueva en la base principal y otro en la base de respaldo (Neon)
//   (pg_dump copia TODAS las tablas de la base, también las nuevas: app_contratos, la columna app_users.acceso, y (NOVEDAD:contratos-actas-inicio) app_contrato_actas, app_contrato_pagos, app_supervisores y las columnas nuevas de app_contratos, y (NOVEDAD:primer-ingreso-cedula) app_activaciones, y (NOVEDAD:contratos-adiciones) app_contrato_adiciones, las columnas app_contratos.valor_adiciones y fecha_fin_original y app_users.desactivada_por_vencimiento, y las que lleguen después; el conteo de filas las compara una por una)
//   3. copia todo a una rama nueva del respaldo con la fecha (respaldo-AAAA-MM-DD) y comprueba que las tablas quedaron iguales
//   4. cierra los túneles (borra los dos usuarios temporales y apaga el cómputo de la rama) y reactiva la app
//   5. deja solo los últimos 7 respaldos
// Las claves temporales nunca se imprimen (se enmascaran en el registro de GitHub). Pase lo que pase, los túneles se cierran y la app vuelve.
import { spawnSync } from 'node:child_process'

const env = (k) => {
  const v = process.env[k]
  if (!v) throw new Error(`Falta la variable ${k}`)
  return v
}
const API = 'https://console.neon.tech/api/v2'
const KEY = env('NEON_API_KEY')
const ORIGEN = env('NEON_ORIGEN') // proyecto Neon de la app
const RESPALDO = env('NEON_RESPALDO') // proyecto Neon del respaldo (aparte)
const APP = env('APP_URL').replace(/\/$/, '')
const DEV_KEY = env('DEV_KEY')
const GUARDAR = Number(process.env.RESPALDOS_A_GUARDAR || 7)
const MENSAJE = 'Copia de seguridad en curso. La app vuelve en unos minutos.'

const ocultar = (s) => s && process.stdout.write(`::add-mask::${s}\n`)
const log = (t) => console.log(`[respaldo] ${t}`)
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms))

async function neon(metodo, ruta, cuerpo) {
  for (let intento = 0; ; intento++) {
    const r = await fetch(API + ruta, { method: metodo, headers: { authorization: `Bearer ${KEY}`, accept: 'application/json', 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
    // 423: el proyecto tiene una operación en curso; se espera y se reintenta
    if (r.status === 423 && intento < 20) {
      await dormir(3000)
      continue
    }
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Neon ${metodo} ${ruta}: ${r.status} ${d.message ?? ''}`)
    return d
  }
}
/** Espera a que terminen las operaciones de Neon que devolvió una llamada. */
async function esperar(proyecto, d) {
  for (const op of d.operations ?? []) {
    for (let i = 0; i < 60; i++) {
      const { operation } = await neon('GET', `/projects/${proyecto}/operations/${op.id}`)
      if (operation.status === 'finished') break
      if (['failed', 'error', 'cancelled'].includes(operation.status)) throw new Error(`Neon: la operación ${op.action} falló`)
      await dormir(2000)
    }
  }
}
const principal = async (proyecto) => (await neon('GET', `/projects/${proyecto}/branches`)).branches.find((b) => b.default)
async function baseDe(proyecto, rama) {
  const { databases } = await neon('GET', `/projects/${proyecto}/branches/${rama}/databases`)
  return databases[0].name
}
async function hostDe(proyecto, rama) {
  const { endpoints } = await neon('GET', `/projects/${proyecto}/branches/${rama}/endpoints`)
  return endpoints[0]
}
/** Abre un «túnel»: un usuario temporal con clave nueva en esa rama. */
async function abrirTunel(proyecto, rama, nombre) {
  const d = await neon('POST', `/projects/${proyecto}/branches/${rama}/roles`, { role: { name: nombre } })
  ocultar(d.role.password)
  await esperar(proyecto, d)
  return d.role.password
}
/**
 * En el respaldo el túnel es el dueño de la rama con una clave NUEVA en cada copia (el usuario temporal no puede crear tablas);
 * al terminar se le vuelve a cambiar la clave sin guardarla: la que se usó queda vencida y nadie conoce la vigente.
 */
async function claveNueva(proyecto, rama, nombre) {
  const d = await neon('POST', `/projects/${proyecto}/branches/${rama}/roles/${nombre}/reset_password`)
  ocultar(d.role.password)
  await esperar(proyecto, d)
  return d.role.password
}
async function vencerClave(proyecto, rama, nombre) {
  try {
    await claveNueva(proyecto, rama, nombre)
    log(`túnel vencido en ${proyecto}`)
  } catch (err) {
    console.error(`[respaldo] NO se pudo vencer la clave en ${proyecto}: ${err.message}`)
    process.exitCode = 1
  }
}
async function duenoDe(proyecto, rama) {
  const { roles } = await neon('GET', `/projects/${proyecto}/branches/${rama}/roles`)
  return roles.find((r) => !r.protected).name
}

async function cerrarTunel(proyecto, rama, nombre) {
  try {
    await esperar(proyecto, await neon('DELETE', `/projects/${proyecto}/branches/${rama}/roles/${nombre}`))
    log(`túnel cerrado en ${proyecto}`)
  } catch (err) {
    console.error(`[respaldo] NO se pudo cerrar el túnel ${nombre} en ${proyecto}: ${err.message}`)
    process.exitCode = 1
  }
}
const url = (rol, clave, host, base) => `postgresql://${encodeURIComponent(rol)}:${encodeURIComponent(clave)}@${host}/${encodeURIComponent(base)}?sslmode=require`

async function app(metodo, ruta, cuerpo) {
  const r = await fetch(APP + ruta, { method: metodo, headers: { 'content-type': 'application/json', 'x-dev-key': DEV_KEY }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`App ${metodo} ${ruta}: ${r.status} ${d.error ?? ''}`)
  return d
}

function correr(cmd, args, entrada) {
  const r = spawnSync(cmd, args, { input: entrada, maxBuffer: 1024 * 1024 * 1024, encoding: entrada === undefined ? 'buffer' : undefined })
  if (r.status !== 0) throw new Error(`${cmd} falló: ${String(r.stderr ?? '').split('\n').slice(-5).join(' ')}`)
  return r.stdout
}
/** Filas de cada tabla (para comprobar que la copia quedó igual). */
function conteo(conexion) {
  const sql = "SELECT string_agg(format('%s=%s', c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text), ',' ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname = 'public'"
  return String(correr('psql', [conexion, '-At', '-c', sql])).trim()
}

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const sufijo = Math.random().toString(36).slice(2, 8)
const rolOrigen = `respaldo_${sufijo}`
let rolDestino = null

let pausado = false
let ramaOrigen = null
let ramaNueva = null
try {
  // 1. pausa (sin pisar una pausa que ya puso el proveedor)
  const cfg = await fetch(`${APP}/api/config`).then((r) => r.json())
  if (!cfg.content?.devService?.paused) {
    await app('PUT', '/api/control/service', { paused: true, message: MENSAJE })
    pausado = true
    log('app en pausa')
    await dormir(5000) // deja terminar lo que estaba en curso
  } else log('la app ya estaba en pausa: se deja como está')

  // 2. túneles de un solo uso
  ramaOrigen = (await principal(ORIGEN)).id
  const baseOrigen = await baseDe(ORIGEN, ramaOrigen)
  const hostOrigen = (await hostDe(ORIGEN, ramaOrigen)).host
  const claveOrigen = await abrirTunel(ORIGEN, ramaOrigen, rolOrigen)
  log('túnel abierto en la base principal')

  const madre = (await principal(RESPALDO)).id
  const nueva = await neon('POST', `/projects/${RESPALDO}/branches`, { branch: { name: `respaldo-${hoy}-${sufijo}`, parent_id: madre }, endpoints: [{ type: 'read_write' }] })
  await esperar(RESPALDO, nueva)
  ramaNueva = nueva.branch.id
  const baseDestino = await baseDe(RESPALDO, ramaNueva)
  const hostDestino = (await hostDe(RESPALDO, ramaNueva)).host
  rolDestino = await duenoDe(RESPALDO, ramaNueva)
  const claveDestino = await claveNueva(RESPALDO, ramaNueva, rolDestino)
  log(`túnel abierto en el respaldo (rama respaldo-${hoy})`)

  // 3. copia y comprobación
  const origen = url(rolOrigen, claveOrigen, hostOrigen, baseOrigen)
  const destino = url(rolDestino, claveDestino, hostDestino, baseDestino)
  const volcado = correr('pg_dump', [origen, '--no-owner', '--no-privileges', '--format=plain'])
  correr('psql', [destino, '-v', 'ON_ERROR_STOP=1', '-q'], volcado)
  const a = conteo(origen)
  const b = conteo(destino)
  if (a !== b) throw new Error(`La copia no quedó igual.\n origen:  ${a}\n destino: ${b}`)
  log(`copia verificada: ${a.split(',').length} tablas iguales (${(volcado.length / 1048576).toFixed(1)} MB)`)
} catch (err) {
  console.error(`[respaldo] ERROR: ${err.message}`)
  process.exitCode = 1
} finally {
  // 4. cerrar túneles, apagar el cómputo del respaldo y reactivar la app
  if (ramaOrigen) await cerrarTunel(ORIGEN, ramaOrigen, rolOrigen)
  if (ramaNueva) {
    if (rolDestino) await vencerClave(RESPALDO, ramaNueva, rolDestino)
    try {
      for (const e of (await neon('GET', `/projects/${RESPALDO}/branches/${ramaNueva}/endpoints`)).endpoints) await esperar(RESPALDO, await neon('DELETE', `/projects/${RESPALDO}/endpoints/${e.id}`))
      log('cómputo del respaldo apagado')
    } catch (err) {
      console.error(`[respaldo] no se pudo apagar el cómputo: ${err.message}`)
    }
  }
  if (pausado) {
    try {
      await app('PUT', '/api/control/service', { paused: false })
      log('app reactivada')
    } catch (err) {
      console.error(`[respaldo] NO se pudo reactivar la app: ${err.message}`)
      process.exitCode = 1
    }
  }
}

// 5. dejar solo los últimos N respaldos (si la copia de hoy falló, se borra su rama incompleta)
try {
  const { branches } = await neon('GET', `/projects/${RESPALDO}/branches`)
  if (process.exitCode && ramaNueva) await esperar(RESPALDO, await neon('DELETE', `/projects/${RESPALDO}/branches/${ramaNueva}`))
  const viejas = branches.filter((b) => b.name.startsWith('respaldo-') && b.id !== ramaNueva).sort((x, y) => (x.created_at < y.created_at ? 1 : -1))
  const sobran = viejas.slice(Math.max(0, GUARDAR - (process.exitCode ? 0 : 1)))
  for (const b of sobran) await esperar(RESPALDO, await neon('DELETE', `/projects/${RESPALDO}/branches/${b.id}`))
  if (sobran.length) log(`${sobran.length} respaldo(s) viejo(s) borrado(s)`)
} catch (err) {
  console.error(`[respaldo] no se pudieron limpiar los respaldos viejos: ${err.message}`)
}
