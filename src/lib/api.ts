import { NECESITA_CONEXION } from '../../shared/sinSenal.js' // NOVEDAD:sin-senal-lectura
import { actasSinSenalAprobada, marcarCopia, motor, sinSenalActivo } from './sinSenal.ts' // NOVEDAD:sin-senal-lectura

// Llamadas a la API. En la web se usa el mismo dominio; en la app móvil, la dirección del servidor del cliente (VITE_API_URL al construirla).
export const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

const TOKEN = 'sesion-token'
export const leerToken = () => {
  try {
    return localStorage.getItem(TOKEN) ?? ''
  } catch {
    return ''
  }
}
export const guardarToken = (t: string) => {
  try {
    if (t) localStorage.setItem(TOKEN, t)
    else localStorage.removeItem(TOKEN)
  } catch {
    /* sin almacenamiento: la sesión dura lo que dure la pantalla */
  }
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Avisa a la app cuando la sesión ya no sirve (para volver a pedir usuario y contraseña). */
export const SESION_TERMINADA = 'sesion-terminada'
/** El servidor contestó que la app está en pausa (Centro de control). */
export const APP_EN_PAUSA = 'app-en-pausa'

type Opciones = { method?: string; body?: unknown; crudo?: Blob; headers?: Record<string, string>; signal?: AbortSignal }

export async function api<T>(ruta: string, opciones: Opciones = {}): Promise<T> {
  // NOVEDAD:sin-senal-lectura: sin la novedad (y en la web) la llamada es la de siempre
  if (!sinSenalActivo()) return pedirRed<T>(ruta, opciones)
  const { method = 'GET', body, signal } = opciones
  const token = leerToken()
  if (method === 'GET') {
    // las consultas tienen tiempo límite y, si falla la señal, salen de lo guardado en el teléfono
    try {
      const r = await motor.pedir<T>(ruta, token, (s) => pedirRed<T>(ruta, { ...opciones, signal: s }, true), { senal: signal })
      if (r.copia) marcarCopia(r.datos)
      return r.datos
    } catch (e) {
      if (e instanceof ApiError) throw e
      const x = e as { status?: number; message: string; code?: string }
      throw new ApiError(x.status ?? 0, x.message, x.code)
    }
  }
  // los cambios nunca se fingen: sin respuesta del servidor se dice «Necesita conexión»
  try {
    // NOVEDAD:sin-senal-actas: se anota de qué cuenta salió el cambio; si al responder ya hay otra sesión, no se tocan las copias
    const deCuenta = actasSinSenalAprobada() ? motor.cuenta() : undefined
    const r = await pedirRed<T>(ruta, opciones, true)
    if (deCuenta !== undefined && leerToken() !== token) return r
    await motor.escrito(ruta, method, body, r, token, deCuenta)
    return r
  } catch (e) {
    if (e instanceof ApiError && e.status === 0 && !signal?.aborted) {
      motor.fallo()
      throw new ApiError(0, NECESITA_CONEXION, 'SIN_CONEXION')
    }
    throw e
  }
}

async function pedirRed<T>(ruta: string, { method = 'GET', body, crudo, headers, signal }: Opciones, completa = false): Promise<T> {
  const token = leerToken()
  let r: Response
  try {
    r = await fetch(`${API}/api${ruta}`, {
      method,
      headers: { ...(crudo ? { 'content-type': crudo.type } : body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: crudo ?? (body ? JSON.stringify(body) : undefined),
      signal,
    })
  } catch {
    throw new ApiError(0, 'Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && data?.code === 'NO_SESSION') window.dispatchEvent(new Event(SESION_TERMINADA))
    // el servidor dice que la app está en pausa: que la pantalla lo revise ya (ver control.tsx)
    if (r.status === 503 && data?.code === 'PAUSED') window.dispatchEvent(new Event(APP_EN_PAUSA))
    throw new ApiError(r.status, data?.error || 'Algo salió mal. Inténtalo de nuevo.', data?.code)
  }
  // NOVEDAD:sin-senal-lectura: una respuesta cortada a la mitad no es una respuesta (ni se guarda ni se da por hecha)
  if (completa && data === null && r.status !== 204) throw new ApiError(0, 'Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.')
  return data as T
}

/** NOVEDAD:consola-limpia: con ella aprobada (marca guardada por la web) se pide que «sin archivo» llegue como 204 y no como 404 rojo en la consola. */
export const cabeceraSin404 = (): Record<string, string> => {
  try {
    return localStorage.getItem('consola-limpia') === '1' ? { 'X-Sin-404': '1' } : {}
  } catch {
    return {}
  }
}

/** Un archivo protegido (con la sesión) como dirección local para mostrarlo en pantalla. */
export async function archivoLocal(ruta: string): Promise<string | null> {
  const r = await fetch(`${API}/api${ruta}`, { headers: { authorization: `Bearer ${leerToken()}`, ...cabeceraSin404() } }).catch(() => null)
  if (!r?.ok) return null
  if (r.status === 204) return null // NOVEDAD:consola-limpia: «sin archivo» llega como 204 (sin cuerpo), no como error; sin la novedad nunca llega 204
  return URL.createObjectURL(await r.blob())
}
