import { useEffect, useState, useSyncExternalStore } from 'react'
import { moduloEncendido, novedadAprobada, type Content } from '../../shared/control.js'
import { ID_ACTAS, SIN_HORA, crearCola, crearSerie, huellaDatos, momentoDelTelefono, type Almacen, type Ganchos, type HoraDelServidor, type Pendiente } from '../../shared/sinSenalActas.js'
import { API, SESION_TERMINADA, api, leerToken } from './api.ts'
import { useNovedad } from './novedad.ts'
import { motor } from './sinSenal.ts'
import { useSinSenalActivo } from './sinSenalPantalla.ts'
import type { Usuario } from './sesion.tsx'

// NOVEDAD:sin-senal-actas — lo propio del teléfono para las actas hechas sin señal; las reglas están en shared/sinSenalActas.js.
// Van en una base APARTE de las copias de lectura («sin-senal»): cerrar sesión o borrar copias nunca toca lo pendiente de subir.
// Sin la novedad (y fuera de la app para Android) nada de esto se llama: la base ni siquiera se abre.

const BASE = 'sin-senal-cola'
const TABLA = 'pendientes'
let abierta: Promise<IDBDatabase> | null = null
const abrir = () =>
  (abierta ??= new Promise<IDBDatabase>((ok, mal) => {
    const r = indexedDB.open(BASE, 1)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(TABLA)) r.result.createObjectStore(TABLA, { keyPath: 'id' })
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
    // que el sistema no borre lo pendiente si le falta espacio
    void navigator.storage?.persist?.().catch(() => false)
  }).catch((e) => {
    abierta = null
    throw e
  }))

async function operar<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise<T>((ok, mal) => {
    const t = db.transaction(TABLA, modo)
    const r = f(t.objectStore(TABLA))
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => mal(t.error)
  })
}

const almacen: Almacen = {
  listar: () => operar<Pendiente[]>('readonly', (s) => s.getAll()),
  leer: (id) => operar<Pendiente | undefined>('readonly', (s) => s.get(id)),
  poner: (p) => operar('readwrite', (s) => s.put(p)),
  quitar: (id) => operar('readwrite', (s) => s.delete(id)),
}

type ActaSubida = { id: number; datos: unknown; estado: string }

async function enviar(cuerpo: Record<string, unknown>, token: string) {
  const ac = new AbortController()
  const t = window.setTimeout(() => ac.abort(), 90000)
  try {
    const r = await fetch(`${API}/api/actas/sin-senal`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo), signal: ac.signal })
    const d = await r.json().catch(() => null)
    if (!r.ok) {
      if (r.status === 401 && d?.code === 'NO_SESSION' && leerToken() === token) window.dispatchEvent(new Event(SESION_TERMINADA))
      throw Object.assign(new Error(d?.error || (r.status === 413 ? 'El acta es demasiado grande (revisa el tamaño de las firmas).' : 'El servidor no aceptó el acta.')), { status: r.status, code: d?.code })
    }
    if (!d) throw Object.assign(new Error('La respuesta llegó incompleta.'), { status: 0 })
    return d as { acta: ActaSubida }
  } catch (e) {
    if ((e as { status?: number }).status === undefined) {
      motor.fallo()
      throw Object.assign(new Error('Sin conexión.'), { status: 0 })
    }
    throw e
  } finally {
    window.clearTimeout(t)
  }
}

/** Las copias para ver quedan al día con lo que se subió: SOLO si sigue dentro la misma cuenta (una respuesta tardía no toca las de otra). */
async function alSubir(p: Pendiente, acta: ActaSubida, token: string) {
  if (leerToken() !== token || cuentaActual !== p.cuenta) return
  if (acta.estado === 'finalizada') await motor.escrito(`/actas/${acta.id}/finalizar`, 'POST', {}, { acta }, token, p.cuenta)
  else await motor.escrito(`/actas/${acta.id}`, 'PUT', { datos: acta.datos }, { acta }, token, p.cuenta)
}

/** Los guardados con señal de cada acta, en fila (ver shared). */
export const serie = crearSerie()
export const ganchos: Ganchos = {} // NOVEDAD:sin-senal-correo: los llena lib/colaCorreo.ts
export const cola = crearCola({ almacen, enviar, alSubir, enCamino: serie.enCamino, ganchos })
// cuando termina lo que iba en camino, sube lo que esperaba
serie.alLiberar(() => void subirAhora())

/** Manda un guardado (o el finalizar) de un acta: espera su turno y queda anotado como algo que el servidor puede tener. */
export function enviarEnSerie<T>(cuenta: number, actaId: number, datos: Pendiente['datos'], tarea: () => Promise<T>) {
  const r = serie.encolar(actaId, datos, tarea)
  void huellaDatos(datos)
    .then((h) => cola.anotarBases(cuenta, actaId, [h]))
    .catch(() => {})
  return r
}

let cuentaActual: number | null = null
/** Intenta subir lo pendiente de la cuenta que está dentro (o solo uno: «Reintentar», «Subir ahora»). */
export async function subirAhora(solo?: string) {
  const cuenta = cuentaActual
  const token = leerToken()
  if (cuenta === null || !token) return 'sesion' as const
  return cola.subir(cuenta, token, { solo: solo ?? null, sigue: () => cuentaActual === cuenta && leerToken() === token }).catch(() => 'conexion' as const)
}

/** ¿Está aprobada (con la de lectura) y esto es la app para Android? */
export function useSinSenalActas() {
  const lectura = useSinSenalActivo()
  return useNovedad(ID_ACTAS) && lectura
}

// lo único que se recuerda de «Mi firma»: si la persona tiene una guardada (sí o no), para avisar antes de finalizar sin señal
const CLAVE_FIRMA = (cuenta: number) => `acta-firma-guardada-${cuenta}`
export function tieneFirmaGuardada(cuenta: number): boolean | null {
  try {
    const v = localStorage.getItem(CLAVE_FIRMA(cuenta))
    return v === null ? null : v === '1'
  } catch {
    return null
  }
}

// la hora del servidor (firmada) de la última conexión: desde ella se cuenta la fecha de lo que se haga sin señal
const CLAVE_HORA = (cuenta: number) => `acta-hora-${cuenta}`
function leerHora(cuenta: number): HoraDelServidor | null {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_HORA(cuenta)) ?? 'null') as HoraDelServidor | null
  } catch {
    return null
  }
}
async function pedirHora(cuenta: number) {
  const antes = leerHora(cuenta)
  if (antes?.asignacion && Date.now() >= antes.local && Date.now() - antes.local < 2 * 60000) return
  const d = await api<{ t: number; sello: string; asignacion?: { subcomponenteId: number | null } }>('/actas/sello')
  const local = Date.now()
  localStorage.setItem(CLAVE_HORA(cuenta), JSON.stringify({ t: d.t, sello: d.sello, local, visto: local, asignacion: d.asignacion }))
}
/** La fecha y hora de ahora para un acta hecha sin señal ({ iso, sello }), o por qué no se puede saber ({ motivo }). */
export async function momentoActual(cuenta: number) {
  const r = leerHora(cuenta)
  const m = momentoDelTelefono(r, Date.now(), (await motor.horaVista().catch(() => null)) ?? 0)
  if (r && m.iso) {
    try {
      localStorage.setItem(CLAVE_HORA(cuenta), JSON.stringify({ ...r, visto: Math.max(r.visto ?? r.local, Date.now()) }))
    } catch {
      /* sin almacenamiento */
    }
  }
  return { ...m, asignacion: r?.asignacion }
}
/** Para CREAR sin señal además hay que saber con qué subcomponente: si no, no se crea. */
export async function momentoParaCrear(cuenta: number): Promise<{ iso?: string; sello?: string; motivo?: string; asignacion?: { subcomponenteId: number | null } }> {
  const m = await momentoActual(cuenta)
  if (!m.iso) return m
  return m.asignacion ? m : { motivo: SIN_HORA }
}

/** Sube lo pendiente al entrar, al volver la señal y cada medio minuto. Vive donde la sesión. */
export function useSubidaDePendientes(usuario: Usuario | null, content: Content) {
  const activa = useSinSenalActas() && moduloEncendido(content, 'actas')
  const conFirma = novedadAprobada(content, 'firma-usuario')
  const id = usuario?.id ?? null
  useEffect(() => {
    if (!activa || id === null) return
    cuentaActual = id
    const hora = () => {
      if (!motor.estado().sin) void pedirHora(id).catch(() => {})
    }
    const probar = () => {
      if (document.visibilityState !== 'visible') return
      hora()
      void subirAhora()
    }
    const firma = () => {
      if (!conFirma || motor.estado().sin) return
      void api<{ tieneFirma?: boolean }>('/perfil')
        .then((d) => localStorage.setItem(CLAVE_FIRMA(id), d.tieneFirma ? '1' : '0'))
        .catch(() => {})
    }
    probar()
    firma()
    const t = window.setInterval(probar, 30000)
    const quitar = motor.alVolver(() => {
      probar()
      firma()
    })
    window.addEventListener('online', probar)
    document.addEventListener('visibilitychange', probar)
    return () => {
      cuentaActual = null
      window.clearInterval(t)
      quitar()
      window.removeEventListener('online', probar)
      document.removeEventListener('visibilitychange', probar)
    }
  }, [activa, id, conFirma])
}

export const useVersionCola = () => useSyncExternalStore(cola.suscribir, cola.version)

/** Lo pendiente de esa cuenta (y solo de ella). null mientras se lee. */
export function usePendientes(cuenta: number | null) {
  const version = useVersionCola()
  const [lista, setLista] = useState<{ cuenta: number; items: Pendiente[] } | null>(null)
  useEffect(() => {
    if (cuenta === null) return
    let vivo = true
    cola
      .listar(cuenta)
      .then((items) => vivo && setLista({ cuenta, items }))
      .catch(() => vivo && setLista({ cuenta, items: [] }))
    return () => {
      vivo = false
    }
  }, [cuenta, version])
  return lista && lista.cuenta === cuenta ? lista.items : null
}
