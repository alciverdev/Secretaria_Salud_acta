import type { ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
import { moduloEncendido } from '../../shared/control.js'
import { useControl } from '../lib/control.tsx'

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

/** Botón para bajar la app de Android. Solo en la web (dentro de la propia app no tiene sentido), solo si el servidor tiene un APK y si el Centro no lo apagó. */
export default function DescargarApk({ className = '', icono }: { className?: string; icono?: ReactNode }) {
  const { apk, content } = useControl()
  if (!apk || Capacitor.isNativePlatform() || !moduloEncendido(content, 'apk')) return null
  const mb = (apk.size / 1048576).toFixed(1)
  return (
    <a
      href={`${API}/descargas/${encodeURIComponent(apk.file)}`}
      download
      className={`flex min-h-11 items-center gap-3 rounded-lg bg-sky-700 px-3 font-medium text-white hover:bg-sky-800 ${className}`}
    >
      {icono ?? <span aria-hidden>📲</span>}
      <span>
        Descargar app
        <span className="block text-xs font-normal opacity-80">Android · {mb} MB</span>
      </span>
    </a>
  )
}
