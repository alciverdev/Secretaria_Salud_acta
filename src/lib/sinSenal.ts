import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { novedadAprobada, type Content } from '../../shared/control.js'
import { ID_NOVEDAD, crearMotor, type Entrada, type Respaldo } from '../../shared/sinSenal.js'

// NOVEDAD:sin-senal-lectura — solo en la app para Android: en la web, en el computador y en iPhone nada de esto actúa.
// Aquí va lo propio del teléfono (IndexedDB, plataforma, archivos); las reglas están en shared/sinSenal.js.
// No importa api.ts ni control.tsx (ellos importan esto).

export const esAndroid = () => Capacitor.getPlatform() === 'android'

// ---- almacén ----
// La versión 1 solo tiene las copias para ver. La cola de envío (partes siguientes) irá en otro almacén («cola», versión 2),
// también por cuenta, y borrar las copias no la toca.
const BASE = 'sin-senal'
const COPIAS = 'copias'
let abierta: Promise<IDBDatabase> | null = null
const abrir = () =>
  (abierta ??= new Promise<IDBDatabase>((ok, mal) => {
    const r = indexedDB.open(BASE, 1)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(COPIAS)) r.result.createObjectStore(COPIAS, { keyPath: 'clave' })
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
  }).catch((e) => {
    abierta = null
    throw e
  }))

async function operar<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise<T>((ok, mal) => {
    const t = db.transaction(COPIAS, modo)
    const r = f(t.objectStore(COPIAS))
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => mal(t.error)
  })
}

const respaldo: Respaldo = {
  leer: (clave) => operar<Entrada | undefined>('readonly', (s) => s.get(clave)),
  poner: (e) => {
    marcar(true)
    return operar('readwrite', (s) => s.put(e))
  },
  quitar: (clave) => operar('readwrite', (s) => s.delete(clave)),
  listar: async () => (await operar<Entrada[]>('readonly', (s) => s.getAll())).map(({ clave, cuenta, fecha, bytes }) => ({ clave, cuenta, fecha, bytes })),
  vaciar: async () => {
    await operar('readwrite', (s) => s.clear())
    marcar(false)
  },
}

// ---- marcas pequeñas ----
const HAY = 'sin-senal-hay'
const ARCHIVOS = 'sin-senal-archivos'
function marcar(hay: boolean) {
  try {
    if (hay) localStorage.setItem(HAY, '1')
    else localStorage.removeItem(HAY)
  } catch {
    /* sin almacenamiento */
  }
}
const leerLocal = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

/** Un archivo que se dejó en el teléfono para abrirlo con otro visor: se borra junto con las copias. */
export function anotarArchivo(nombre: string) {
  try {
    const lista: string[] = JSON.parse(localStorage.getItem(ARCHIVOS) ?? '[]')
    localStorage.setItem(ARCHIVOS, JSON.stringify([...new Set([...lista, nombre])].slice(-200)))
  } catch {
    /* sin almacenamiento */
  }
}
function borrarArchivos() {
  let lista: string[] = []
  try {
    lista = JSON.parse(localStorage.getItem(ARCHIVOS) ?? '[]')
    localStorage.removeItem(ARCHIVOS)
  } catch {
    return
  }
  for (const path of lista) void Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {})
}

async function huella(token: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
}

export const motor = crearMotor({ respaldo, huella, alBorrar: borrarArchivos })

// ---- ¿está aprobada? ----
// Al abrir se lee lo último que dijo el Centro (guardado por control.tsx); después lo actualiza la respuesta del servidor.
let aprobada: boolean | null = null
export function sinSenalActivo(): boolean {
  if (!esAndroid()) return false
  if (aprobada === null) {
    try {
      const c = JSON.parse(leerLocal('control-estado') ?? 'null') as { content?: Content } | null
      aprobada = Boolean(c?.content) && novedadAprobada(c!.content, ID_NOVEDAD)
    } catch {
      aprobada = false
    }
  }
  return aprobada
}

/** NOVEDAD:sin-senal-actas — ¿está aprobada la parte 2? (según lo último que dijo el Centro) */
export function actasSinSenalAprobada(): boolean {
  if (!sinSenalActivo()) return false
  try {
    const c = JSON.parse(leerLocal('control-estado') ?? 'null') as { content?: Content } | null
    return Boolean(c?.content) && novedadAprobada(c!.content!, 'sin-senal-actas')
  } catch {
    return false
  }
}

/** El Centro contestó: si la novedad ya no está aprobada, lo guardado se borra. */
export function fijarAprobacion(content: Content) {
  if (!esAndroid()) return
  const si = novedadAprobada(content, ID_NOVEDAD)
  if (!si && leerLocal(HAY)) void motor.borrarTodo()
  aprobada = si
}

/** Cerrar sesión (con o sin señal), sesión revocada o sin sesión: se borran las copias. */
export function borrarCopias() {
  if (esAndroid() && (sinSenalActivo() || leerLocal(HAY))) void motor.borrarTodo()
}

// ---- datos que vienen de la copia ----
const copias = new WeakSet<object>()
export const marcarCopia = (d: unknown) => {
  if (d && typeof d === 'object') copias.add(d)
}
/** ¿Esta respuesta salió de lo guardado en el teléfono (no del servidor)? */
export const esCopia = (d: unknown) => Boolean(d && typeof d === 'object' && copias.has(d))
