import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pg } from './store.js'

// Contadores con vencimiento (límite de intentos, bloqueo de usuarios, tope de correos por día). Se guardan para que no se pierdan al
// reiniciarse el servidor ni se cuenten aparte en cada instancia:
//   - Con DATABASE_URL: tabla app_intentos en Postgres (solo se agrega).
//   - Sin DATABASE_URL: un archivo junto a los datos locales (INTENTOS_FILE, o intentos.json al lado de DATOS_FILE).
// Si el almacenamiento falla, se cuenta en memoria para no tumbar la app.

const FILE = () =>
  process.env.INTENTOS_FILE ||
  (process.env.DATOS_FILE || process.env.STATE_FILE ? path.join(path.dirname(process.env.DATOS_FILE || process.env.STATE_FILE), 'intentos.json') : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'intentos.json'))

const memoria = new Map()
let tabla = null
async function db() {
  const p = await pg()
  if (!p) return null
  tabla ??= p.query('CREATE TABLE IF NOT EXISTS app_intentos (clave text PRIMARY KEY, cuenta int NOT NULL, reinicio timestamptz NOT NULL)').catch((err) => {
    tabla = null
    throw err
  })
  await tabla
  return p
}

const leer = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE(), 'utf8'))
  } catch {
    return {}
  }
}
const escribir = (d) => {
  fs.mkdirSync(path.dirname(FILE()), { recursive: true })
  fs.writeFileSync(`${FILE()}.tmp`, JSON.stringify(d))
  fs.renameSync(`${FILE()}.tmp`, FILE())
}
const limpiar = (d, now) => {
  for (const [k, v] of Object.entries(d)) if (v.reinicio <= now) delete d[k]
  return d
}

function sumarMemoria(clave, windowSec) {
  const now = Date.now()
  let h = memoria.get(clave)
  if (!h || h.reinicio <= now) h = { cuenta: 0, reinicio: now + windowSec * 1000 }
  h.cuenta += 1
  memoria.set(clave, h)
  if (memoria.size > 5000) for (const [k, v] of memoria) if (v.reinicio <= now) memoria.delete(k)
  return { ...h }
}

/** Suma uno a ese contador (empieza de nuevo si ya venció). → { cuenta, reinicio (ms) } */
export async function sumarIntento(clave, windowSec) {
  try {
    const p = await db()
    if (p) {
      const { rows } = await p.query(
        `INSERT INTO app_intentos (clave, cuenta, reinicio) VALUES ($1, 1, now() + make_interval(secs => $2))
         ON CONFLICT (clave) DO UPDATE SET
           cuenta = CASE WHEN app_intentos.reinicio <= now() THEN 1 ELSE app_intentos.cuenta + 1 END,
           reinicio = CASE WHEN app_intentos.reinicio <= now() THEN EXCLUDED.reinicio ELSE app_intentos.reinicio END
         RETURNING cuenta, reinicio`,
        [clave, windowSec],
      )
      // de vez en cuando se borran los vencidos
      if (Math.random() < 0.01) p.query("DELETE FROM app_intentos WHERE reinicio < now() - interval '1 day'").catch(() => {})
      return { cuenta: rows[0].cuenta, reinicio: new Date(rows[0].reinicio).getTime() }
    }
    const now = Date.now()
    const d = limpiar(leer(), now)
    const h = d[clave] ?? { cuenta: 0, reinicio: now + windowSec * 1000 }
    h.cuenta += 1
    d[clave] = h
    escribir(d)
    return { ...h }
  } catch (err) {
    console.error('intentos', err?.message)
    return sumarMemoria(clave, windowSec)
  }
}

/** Cuánto lleva ese contador (0 si no hay o ya venció). → { cuenta, reinicio (ms) } */
export async function verIntento(clave) {
  const now = Date.now()
  try {
    const p = await db()
    if (p) {
      const { rows } = await p.query('SELECT cuenta, reinicio FROM app_intentos WHERE clave = $1 AND reinicio > now()', [clave])
      return rows[0] ? { cuenta: rows[0].cuenta, reinicio: new Date(rows[0].reinicio).getTime() } : { cuenta: 0, reinicio: now }
    }
    const h = leer()[clave]
    return h && h.reinicio > now ? { ...h } : { cuenta: 0, reinicio: now }
  } catch (err) {
    console.error('intentos', err?.message)
    const h = memoria.get(clave)
    return h && h.reinicio > now ? { ...h } : { cuenta: 0, reinicio: now }
  }
}

/** Borra ese contador (por ejemplo, al entrar bien). */
export async function borrarIntento(clave) {
  memoria.delete(clave)
  try {
    const p = await db()
    if (p) return void (await p.query('DELETE FROM app_intentos WHERE clave = $1', [clave]))
    const d = leer()
    if (d[clave]) {
      delete d[clave]
      escribir(d)
    }
  } catch (err) {
    console.error('intentos', err?.message)
  }
}

/** Solo para pruebas: vacía todos los contadores (el archivo, al instante). */
export function reiniciarIntentos() {
  memoria.clear()
  if (process.env.DATABASE_URL) return db().then((p) => p?.query('DELETE FROM app_intentos'))
  try {
    fs.rmSync(FILE(), { force: true })
  } catch {
    /* no había */
  }
}
