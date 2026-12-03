import { useEffect, useState, useSyncExternalStore } from 'react'
import { moduloEncendido } from '../../shared/control.js'
import { ID_CORREO, crearColaCorreo, type AlmacenCorreo, type CorreoPendiente } from '../../shared/sinSenalCorreo.js'
import { API, SESION_TERMINADA, leerToken } from './api.ts'
import { cola, ganchos, useSinSenalActas } from './colaActas.ts'
import { useControl } from './control.tsx'
import { useNovedad } from './novedad.ts'
import { motor } from './sinSenal.ts'
import type { Usuario } from './sesion.tsx'

// NOVEDAD:sin-senal-correo — lo propio del teléfono para el correo del acta en cola; las reglas están en shared/sinSenalCorreo.js.
// Va en su propia base: cerrar sesión no la borra (como lo pendiente de subir). Sin la novedad (y fuera de la app para Android) no se abre.

const BASE = 'sin-senal-correos'
const TABLA = 'correos'
/** Si en este celular alguna vez se dejó un correo en cola: solo entonces se mira la base cuando le pasa algo a un acta. */
const HAY = 'sin-senal-correos'
let abierta: Promise<IDBDatabase> | null = null
const abrir = () =>
  (abierta ??= new Promise<IDBDatabase>((ok, mal) => {
    const r = indexedDB.open(BASE, 1)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(TABLA)) r.result.createObjectStore(TABLA, { keyPath: 'clave' })
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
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

const almacen: AlmacenCorreo = {
  listar: () => operar<CorreoPendiente[]>('readonly', (s) => s.getAll()),
  leer: (clave) => operar<CorreoPendiente | undefined>('readonly', (s) => s.get(clave)),
  poner: (x) => {
    localStorage.setItem(HAY, '1')
    return operar('readwrite', (s) => s.put(x))
  },
  quitar: (clave) => operar('readwrite', (s) => s.delete(clave)),
}

async function enviar(cuerpo: Record<string, unknown>, actaId: number, token: string) {
  if (navigator.onLine === false) return { status: 0, sinSalir: true } // sin red: se sabe que no se pidió
  const ac = new AbortController()
  const t = window.setTimeout(() => ac.abort(), 90000)
  try {
    const r = await fetch(`${API}/api/actas/${actaId}/enviar`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo), signal: ac.signal })
    const data = await r.json().catch(() => null)
    if (r.status === 401 && data?.code === 'NO_SESSION' && leerToken() === token) window.dispatchEvent(new Event(SESION_TERMINADA))
    return { status: r.status, data }
  } catch {
    motor.fallo()
    return { status: 0 }
  } finally {
    window.clearTimeout(t)
  }
}

export const correos = crearColaCorreo({ almacen, enviar, pendiente: (cuenta, id) => cola.leer(cuenta, id) })

const usada = () => {
  try {
    return localStorage.getItem(HAY) === '1'
  } catch {
    return false
  }
}
// lo que le pasa a un acta pendiente se refleja en su correo (ver shared)
ganchos.antesDeQuitar = async (p, acta) => {
  if (usada()) await correos.actaSubida(p, acta)
}
ganchos.alRechazar = async (p, motivo) => {
  if (usada()) await correos.actaRechazada(p, motivo)
}
ganchos.alDescartar = async (p) => {
  if (p && usada()) await correos.actaDescartada(p)
}
ganchos.alPasarAparte = async (p, otro) => {
  if (usada()) await correos.actaAparte(p, otro)
}

/** ¿Está aprobada (con las del trabajo sin señal), esto es la app para Android y las actas están encendidas? */
export function useCorreoEnCola() {
  const actas = useSinSenalActas()
  const { content } = useControl()
  return useNovedad(ID_CORREO) && actas && moduloEncendido(content, 'actas')
}

let cuentaActual: number | null = null
/** Envía lo que toca de la cuenta que está dentro (o solo uno: «Reintentar», «Enviar ahora»). */
export async function enviarCola(solo?: string, volvio = false) {
  const cuenta = cuentaActual
  const token = leerToken()
  if (cuenta === null || !token) return 'sesion' as const
  return correos.procesar(cuenta, token, { solo: solo ?? null, volvio, sigue: () => cuentaActual === cuenta && leerToken() === token }).catch(() => 'conexion' as const)
}

/** Los correos en cola salen al abrir la app, al volver la señal, cuando sube un acta y cada medio minuto. Vive donde la sesión. */
export function useEnvioDeCorreos(usuario: Usuario | null) {
  const activa = useCorreoEnCola()
  const id = usuario?.id ?? null
  useEffect(() => {
    if (!activa || id === null) return
    cuentaActual = id
    const probar = (volvio = false) => {
      if (document.visibilityState !== 'visible' || (!volvio && motor.estado().sin)) return
      void enviarCola(undefined, volvio)
    }
    const alVer = () => probar(true)
    probar(true)
    const t = window.setInterval(() => probar(), 30000)
    const quitar = motor.alVolver(alVer)
    const subida = cola.alSubida(() => probar())
    window.addEventListener('online', alVer)
    document.addEventListener('visibilitychange', alVer)
    return () => {
      cuentaActual = null
      window.clearInterval(t)
      quitar()
      subida()
      window.removeEventListener('online', alVer)
      document.removeEventListener('visibilitychange', alVer)
    }
  }, [activa, id])
}

export const useVersionCorreos = () => useSyncExternalStore(correos.suscribir, correos.version)

/** Los correos en cola de esa cuenta (y solo de ella). null mientras se lee. Con `cuenta` null no se abre nada. */
export function useCorreos(cuenta: number | null) {
  const version = useVersionCorreos()
  const [lista, setLista] = useState<{ cuenta: number; items: CorreoPendiente[] } | null>(null)
  useEffect(() => {
    if (cuenta === null) return
    let vivo = true
    correos
      .listar(cuenta)
      .then((items) => vivo && setLista({ cuenta, items }))
      .catch(() => vivo && setLista({ cuenta, items: [] }))
    return () => {
      vivo = false
    }
  }, [cuenta, version])
  return lista && lista.cuenta === cuenta ? lista.items : null
}
