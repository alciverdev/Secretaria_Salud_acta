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

export async function api<T>(ruta: string, { method = 'GET', body, headers, signal }: { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const token = leerToken()
  let r: Response
  try {
    r = await fetch(`${API}/api${ruta}`, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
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
  return data as T
}

/** Un archivo protegido (con la sesión) como dirección local para mostrarlo en pantalla. */
export async function archivoLocal(ruta: string): Promise<string | null> {
  const r = await fetch(`${API}/api${ruta}`, { headers: { authorization: `Bearer ${leerToken()}` } }).catch(() => null)
  if (!r?.ok) return null
  return URL.createObjectURL(await r.blob())
}
