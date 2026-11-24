import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { entregada, novedadAprobada } from '../../shared/control.js'
import { fijarClaveFuerte } from './politicaClave.js'
import { fijarEliminarLogico } from './filtroEliminados.js' // NOVEDAD:eliminar-logico
import { fijarContratos, fijarContratosActas, fijarContratosActivar, fijarContratosAdiciones, fijarContratosPagos, fijarContratosCdpRp, fijarPermisosAdminComponente } from '../../shared/visitas.js'

// Dónde vive el «contenido» de la app (la misma idea que brand_settings.content en JOYERIAS): un solo documento JSON con lo que el
// desarrollador decide (devModules, devSettings, devNovedades, devService, devLimits…). El usuario de la app no puede editarlo.
//   - Con DATABASE_URL: una fila en Postgres (tabla app_settings), para producción.
//   - Sin DATABASE_URL: un archivo local server/data/estado.json, para desarrollar y probar sin base.
const FILE = process.env.STATE_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'estado.json')
const DEFAULT = { name: 'Secretaría de Salud · Actas', content: {} }

let pool = null
/** El pool de Postgres, o null si se trabaja con archivos locales. */
export async function pg() {
  if (!process.env.DATABASE_URL) return null
  if (!pool) {
    const { default: pgLib } = await import('pg')
    pool = new pgLib.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'off' ? false : { rejectUnauthorized: true } }) // DATABASE_SSL=off solo para la base de las pruebas en CI (sin TLS); en producción no se define
  }
  return pool
}

let ready = null
export function ensureStoreReady() {
  ready ??= (async () => {
    const db = await pg()
    if (!db) return
    await db.query('CREATE TABLE IF NOT EXISTS app_settings (id int PRIMARY KEY, name text NOT NULL, content jsonb NOT NULL DEFAULT \'{}\', updated_at timestamptz NOT NULL DEFAULT now())')
    await db.query('INSERT INTO app_settings (id, name, content) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [DEFAULT.name, JSON.stringify(DEFAULT.content)])
  })().catch((err) => {
    ready = null // NOVEDAD:arranque-recuperable: un fallo del arranque NO se queda guardado; la siguiente petición lo intenta de nuevo
    throw err
  })
  return ready
}

export async function readState() {
  const db = await pg()
  if (db) {
    const { rows } = await db.query('SELECT name, content FROM app_settings WHERE id = 1')
    return rows[0] ?? { ...DEFAULT }
  }
  try {
    return { ...DEFAULT, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }
  } catch {
    return { ...DEFAULT }
  }
}

export async function readContent() {
  const content = (await readState()).content ?? {}
  // «Permisos del administrador de componente»: cada vez que se lee lo aprobado se avisa si esa novedad está activa
  fijarPermisosAdminComponente(novedadAprobada(content, 'admin-componente-permisos'))
  fijarClaveFuerte(novedadAprobada(content, 'acceso-bloqueo-justo')) // NOVEDAD:acceso-bloqueo-justo: política de clave fuerte para claves nuevas
  fijarContratos(novedadAprobada(content, 'contratos-carga')) // NOVEDAD:contratos-carga: sin ella los permisos de contratos no existen en ningún rol
  fijarContratosActas(novedadAprobada(content, 'contratos-actas-inicio')) // NOVEDAD:contratos-actas-inicio: sin ella «contratos.actas» no existe en ningún rol
  fijarContratosActivar(novedadAprobada(content, 'primer-ingreso-cedula')) // NOVEDAD:primer-ingreso-cedula: sin ella «contratos.activar» no existe en ningún rol
  fijarContratosAdiciones(novedadAprobada(content, 'contratos-adiciones')) // NOVEDAD:contratos-adiciones: sin ella «contratos.adiciones» no existe en ningún rol
  fijarContratosPagos(novedadAprobada(content, 'contratos-pagos-marcados')) // NOVEDAD:contratos-pagos-marcados: sin ella «contratos.pagos» no existe en ningún rol
  fijarContratosCdpRp(novedadAprobada(content, 'cdp-rp-permiso-carga')) // NOVEDAD:cdp-rp-permiso-carga: sin ella «contratos.cdp-rp» no existe en ningún rol
  fijarEliminarLogico(entregada(content, 'eliminar-logico')) // NOVEDAD:eliminar-logico: los filtros dependen de que esté APROBADA (aunque no tenga permiso de uso: lo eliminado sigue oculto); si nunca se aprobó no se aplican en ninguna lectura
  return content
}

// NOVEDAD:historial-detalle-completo: cuenta cuántas veces se guardó lo aprobado, para que el Historial sepa cuándo volver a mirarlo sin leer en cada petición
let version = 0
export const versionContenido = () => version
export async function writeContent(content) {
  try {
    await guardarContenido(content)
  } finally {
    version++
  }
}
async function guardarContenido(content) {
  const db = await pg()
  if (db) {
    await db.query('UPDATE app_settings SET content = $1, updated_at = now() WHERE id = 1', [JSON.stringify(content)])
    return
  }
  const cur = await readState()
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  const tmp = `${FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ ...cur, content }, null, 2))
  fs.renameSync(tmp, FILE)
}
