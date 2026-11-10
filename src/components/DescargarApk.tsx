import { useEffect, useState, type ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
import { moduloEncendido, novedadAprobada } from '../../shared/control.js'
import { useControl } from '../lib/control.tsx'

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
type Apk = { file: string; size: number; url: string }

// La app publicada vive con la web (public/app/apk.json y el .apk, ver scripts/build-movil.mjs): se pide una vez y se comparte.
let pedido: Promise<Apk | null> | null = null
const apkPublicada = () =>
  (pedido ??= fetch('/app/apk.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.file ? { file: d.file, size: d.size, url: `/app/${encodeURIComponent(d.file)}` } : null))
    .catch(() => null))

/**
 * Botón para bajar la app de Android. Lo ve todo el que entra por la web (en la propia app no tiene sentido), si hay una app publicada
 * y si el Centro no lo apagó. Primero busca la publicada con la web; si no hay, la que tenga el servidor en su carpeta de descargas.
 */
export default function DescargarApk({ className = '', icono }: { className?: string; icono?: ReactNode }) {
  const { apk: delServidor, content } = useControl()
  const [publicada, setPublicada] = useState<Apk | null>(null)
  const nativa = Capacitor.isNativePlatform()
  // «App publicada junto con la web»: se usa la que viaja con la web; sin la novedad, la del servidor (como antes)
  const conLaWeb = novedadAprobada(content, 'apk-con-la-web')
  // «App accesible»: el texto pequeño con color propio (no con transparencia), para que se lea bien
  const accesible = novedadAprobada(content, 'app-accesible')
  useEffect(() => {
    if (nativa || !conLaWeb) return
    let vivo = true
    apkPublicada().then((a) => vivo && setPublicada(a))
    return () => {
      vivo = false
    }
  }, [nativa, conLaWeb])

  const apk = (conLaWeb ? publicada : null) ?? (delServidor ? { ...delServidor, url: `${API}/descargas/${encodeURIComponent(delServidor.file)}` } : null)
  if (!apk || nativa || !moduloEncendido(content, 'apk')) return null
  const mb = (apk.size / 1048576).toFixed(1)
  return (
    <a href={apk.url} download data-guia="descargar-app" className={`flex min-h-11 items-center gap-3 rounded-lg bg-sky-700 px-3 font-medium text-white hover:bg-sky-800 ${className}`}>
      {icono ?? <span aria-hidden>📲</span>}
      <span>
        Descargar app
        <span className={`block text-xs font-normal ${accesible ? 'text-white/90' : 'opacity-80'}`}>Android · {mb} MB</span>
      </span>
    </a>
  )
}
