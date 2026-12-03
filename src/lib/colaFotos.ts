import { useEffect, useState, useSyncExternalStore } from 'react'
import { moduloEncendido } from '../../shared/control.js'
import { ID_FOTOS, NO_PREPARADA, crearColaFotos, type AlmacenFotos, type FotoPendiente } from '../../shared/sinSenalFotos.js'
import './colaCorreo.ts' // va primero: aquí se encadenan los avisos de las actas que ya usa el correo
import { API, SESION_TERMINADA, api, leerToken } from './api.ts'
import { cola, ganchos, subirAhora, useSinSenalActas } from './colaActas.ts'
import { useControl } from './control.tsx'
import { lineasMarca, prepararFoto } from './evidencias.ts'
import { useNovedad } from './novedad.ts'
import { motor } from './sinSenal.ts'
import type { Usuario } from './sesion.tsx'

// NOVEDAD:sin-senal-fotos — lo propio del teléfono para las fotos de evidencia en cola; las reglas están en shared/sinSenalFotos.js.
// Van en su propia base dentro de la app («sin-senal-fotos»): los datos en una tabla y las imágenes en otra, así anotar algo de una foto
// no vuelve a escribir la imagen. Cerrar sesión no la borra. Sin la novedad (y fuera de la app para Android) no se abre.

const BASE = 'sin-senal-fotos'
const TABLA = 'fotos'
const IMAGENES = 'imagenes'
/** Si en este celular alguna vez se dejó una foto en cola: solo entonces se mira la base. */
const HAY = 'sin-senal-fotos'
let abierta: Promise<IDBDatabase> | null = null
const abrir = () =>
  (abierta ??= new Promise<IDBDatabase>((ok, mal) => {
    const r = indexedDB.open(BASE, 1)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(TABLA)) r.result.createObjectStore(TABLA, { keyPath: 'clave' })
      if (!r.result.objectStoreNames.contains(IMAGENES)) r.result.createObjectStore(IMAGENES)
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
    // que el sistema no borre lo pendiente si le falta espacio
    void navigator.storage?.persist?.().catch(() => false)
  }).catch((e) => {
    abierta = null
    throw e
  }))

/** Una operación; solo se da por hecha cuando la transacción termina (si no hay espacio, falla). */
async function operar<T>(modo: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise<T>((ok, mal) => {
    const t = db.transaction([TABLA, IMAGENES], modo, modo === 'readwrite' ? { durability: 'strict' } : undefined)
    const r = f(t)
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => mal(t.error ?? new Error('No se pudo guardar.'))
  })
}

const usada = () => {
  try {
    return localStorage.getItem(HAY) === '1'
  } catch {
    return false
  }
}

const almacen: AlmacenFotos<Blob> = {
  listar: async () => (usada() ? operar<FotoPendiente[]>('readonly', (t) => t.objectStore(TABLA).getAll()) : []),
  leer: async (clave) => (usada() ? operar<FotoPendiente | undefined>('readonly', (t) => t.objectStore(TABLA).get(clave)) : undefined),
  poner: async (x, imagen) => {
    localStorage.setItem(HAY, '1')
    await operar('readwrite', (t) => {
      if (imagen) t.objectStore(IMAGENES).put(imagen, x.clave)
      return t.objectStore(TABLA).put(x)
    })
  },
  quitar: (clave) =>
    operar('readwrite', (t) => {
      t.objectStore(IMAGENES).delete(clave)
      return t.objectStore(TABLA).delete(clave)
    }),
  imagen: (clave) => operar<Blob | undefined>('readonly', (t) => t.objectStore(IMAGENES).get(clave)),
}

const comoTexto = (blob: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => mal(r.error)
    r.readAsDataURL(blob)
  })

/** La imagen preparada (data URL) como archivo para guardarla. Sin `fetch`: la política de la página no deja pedir direcciones data:. */
export function comoArchivo(data: string) {
  const crudo = atob(data.slice(data.indexOf(',') + 1))
  const b = new Uint8Array(crudo.length)
  for (let i = 0; i < crudo.length; i++) b[i] = crudo.charCodeAt(i)
  return new Blob([b], { type: 'image/jpeg' })
}

async function enviar(x: FotoPendiente, imagen: Blob, token: string) {
  if (navigator.onLine === false) return { status: 0, sinSalir: true } // sin red: se sabe que no se pidió
  const pos = x.lat != null && x.lng != null ? { lat: x.lat, lng: x.lng, precision: x.precision } : null
  let data: string
  try {
    // la que se tomó sin número del acta recibe aquí su marca de agua, ya con el número
    data = x.marca
      ? await prepararFoto(imagen, lineasMarca({ numero: x.numero, establecimiento: x.marca.establecimiento, pos, origen: x.marca.origen ?? undefined, municipio: x.municipio ?? '', cuando: new Date(x.tomada), quien: x.marca.quien }))
      : await comoTexto(imagen)
  } catch {
    return { status: 599, data: { error: NO_PREPARADA } }
  }
  const ac = new AbortController()
  const t = window.setTimeout(() => ac.abort(), 90000)
  try {
    const r = await fetch(`${API}/api/evidencias`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ actaId: x.actaId, imagen: data, lat: x.lat, lng: x.lng, precision: x.precision, municipio: x.municipio, tomada: x.tomada, idFoto: x.clave, cuenta: x.cuenta }),
      signal: ac.signal,
    })
    const d = await r.json().catch(() => null)
    if (r.status === 401 && d?.code === 'NO_SESSION' && leerToken() === token) window.dispatchEvent(new Event(SESION_TERMINADA))
    return { status: r.status, data: d }
  } catch {
    motor.fallo()
    return { status: 0 }
  } finally {
    window.clearTimeout(t)
  }
}

export const fotos = crearColaFotos<Blob>({ almacen, enviar, pendiente: (cuenta, id) => cola.leer(cuenta, id) })

// lo que le pasa a un acta pendiente se refleja en sus fotos; los avisos que ya había (el correo) siguen igual
const previos = { ...ganchos }
const sinFrenar = (f: () => Promise<unknown>) => f().catch(() => {})
// enlazar las fotos con su acta no se puede perder: si falla, lanza y la cola de actas conserva el pendiente
ganchos.enlazar = (p, acta) => fotos.actaSubida(p, acta)
ganchos.enlazarAparte = (p, otro) => fotos.actaAparte(p, otro)
ganchos.alRechazar = async (p, motivo) => {
  await sinFrenar(() => fotos.actaRechazada(p, motivo))
  await previos.alRechazar?.(p, motivo)
}
ganchos.alDescartar = async (p) => {
  if (p) await sinFrenar(() => fotos.actaDescartada(p))
  await previos.alDescartar?.(p)
}

/** ¿Está aprobada (con las evidencias y las del trabajo sin señal), esto es la app para Android y las actas están encendidas? */
export function useFotosEnCola() {
  const actas = useSinSenalActas()
  const { content } = useControl()
  const evidencias = useNovedad('evidencias')
  return useNovedad(ID_FOTOS) && evidencias && actas && moduloEncendido(content, 'actas')
}

let cuentaActual: number | null = null
/** Sube lo que toca de la cuenta que está dentro (o solo una: «Subir ahora», «Reintentar»). */
export async function subirFotos(solo?: string, volvio = false) {
  const cuenta = cuentaActual
  const token = leerToken()
  if (cuenta === null || !token) return 'sesion' as const
  return fotos.procesar(cuenta, token, { solo: solo ?? null, volvio, sigue: () => cuentaActual === cuenta && leerToken() === token }).catch(() => 'conexion' as const)
}

/** Las fotos en cola suben al abrir la app, al volver la señal, cuando sube un acta y cada medio minuto. Vive donde la sesión. */
export function useSubidaDeFotos(usuario: Usuario | null) {
  const activa = useFotosEnCola()
  const id = usuario?.id ?? null
  useEffect(() => {
    if (!activa || id === null) return
    cuentaActual = id
    const probar = (volvio = false) => {
      if (document.visibilityState !== 'visible' || (!volvio && motor.estado().sin)) return
      void subirFotos(undefined, volvio)
    }
    const alVer = () => {
      void subirAhora().finally(() => probar(true)) // primero las actas, después sus fotos
    }
    alVer()
    const t = window.setInterval(() => probar(), 30000)
    const quitar = motor.alVolver(alVer)
    const subida = cola.alSubida(() => probar(true))
    // lo guardado para ver sin señal queda al día con la foto que subió (solo si sigue la misma cuenta)
    const foto = fotos.alSubir((s) => {
      if (s.cuenta !== id || leerToken() !== s.token) return
      void motor
        .escrito('/evidencias', 'POST', { actaId: s.actaId }, s.data, s.token, id)
        .then(() => api(`/actas/${s.actaId}`))
        .catch(() => {})
    })
    window.addEventListener('online', alVer)
    document.addEventListener('visibilitychange', alVer)
    return () => {
      cuentaActual = null
      window.clearInterval(t)
      quitar()
      subida()
      foto()
      window.removeEventListener('online', alVer)
      document.removeEventListener('visibilitychange', alVer)
    }
  }, [activa, id])
}

export const useVersionFotos = () => useSyncExternalStore(fotos.suscribir, fotos.version)

/** Las fotos en cola de esa cuenta (y solo de ella). `items` null mientras se lee o si no se pudo leer (`fallo`). Con `cuenta` null no se abre nada. */
export function useLecturaFotos(cuenta: number | null) {
  const version = useVersionFotos()
  const [lista, setLista] = useState<{ cuenta: number; items: FotoPendiente[] | null } | null>(null)
  useEffect(() => {
    if (cuenta === null) return
    let vivo = true
    fotos
      .listar(cuenta)
      .then((items) => vivo && setLista({ cuenta, items }))
      .catch(() => vivo && setLista({ cuenta, items: null }))
    return () => {
      vivo = false
    }
  }, [cuenta, version])
  const suya = lista && lista.cuenta === cuenta ? lista : null
  return { items: suya?.items ?? null, fallo: Boolean(suya && !suya.items) }
}
export const useFotos = (cuenta: number | null) => useLecturaFotos(cuenta).items
