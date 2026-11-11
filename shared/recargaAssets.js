// NOVEDAD:consola-limpia — auto-reintento ante archivos de un despliegue anterior. Si el navegador guardó un index.html viejo, pide archivos con huella
// (/assets/index-XXXX.css) que ya no existen. Se recarga la página UNA sola vez para tomar el index.html nuevo. Neutro al hosting: solo usa el navegador.

export const CLAVE_MARCA = 'recarga-assets'
export const CLAVE_ACTIVA = 'consola-limpia'
const VENTANA_MS = 60_000

// Registro de pantallas con cambios sin guardar. Mientras haya alguna, la recarga automática espera.
const sucias = new Set()
let pendiente = null
export const haySucio = () => sucias.size > 0
export const marcarSucio = (clave) => void sucias.add(clave)
export function marcarLimpio(clave) {
  sucias.delete(clave)
  if (pendiente && !haySucio()) {
    const p = pendiente
    pendiente = null
    recargarUnaVez({ storage: p.storage, recargar: p.recargar })
  }
}

/** ¿Este elemento es una hoja de estilos o un script de módulo propio, de /assets (con huella)? */
export function esAssetPropio(el, origen) {
  if (!el || !el.tagName) return false
  const tag = String(el.tagName).toLowerCase()
  const url = tag === 'link' ? (String(el.rel).includes('stylesheet') ? el.href : '') : tag === 'script' && el.type === 'module' ? el.src : ''
  if (!url) return false
  try {
    const u = new URL(url, origen)
    return u.origin === origen && u.pathname.startsWith('/assets/')
  } catch {
    return false
  }
}

/** Recarga solo si no lo hizo en el último minuto (marca en sessionStorage). Sin almacenamiento no recarga, para no hacer bucles. */
export function recargarUnaVez({ storage, ahora = Date.now(), recargar }) {
  // cambios sin guardar (acta, formularios): no se recarga ahora; queda pendiente hasta que no haya (o se salga de la pantalla)
  if (haySucio()) {
    pendiente = { storage, recargar }
    return false
  }
  pendiente = null
  try {
    const antes = Number(storage.getItem(CLAVE_MARCA) || 0)
    if (antes && ahora - antes < VENTANA_MS) return false
    storage.setItem(CLAVE_MARCA, String(ahora))
  } catch {
    return false
  }
  recargar()
  return true
}

const MENSAJE = /dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading dynamically imported/i

/** Engancha los avisos del navegador. `activa()` dice si la novedad está aprobada; `storage` es sessionStorage. */
export function instalarRecargaAssets(win, { activa, storage, recargar = () => win.location.reload() }) {
  const ir = () => (activa() ? recargarUnaVez({ storage, recargar }) : false)
  win.addEventListener('vite:preloadError', (e) => {
    if (!activa()) return
    e.preventDefault?.()
    ir()
  })
  win.addEventListener(
    'error',
    (e) => {
      if (esAssetPropio(e.target, win.location.origin)) ir()
    },
    true,
  )
  win.addEventListener('unhandledrejection', (e) => {
    if (MENSAJE.test(String(e.reason?.message ?? e.reason ?? ''))) ir()
  })
}
