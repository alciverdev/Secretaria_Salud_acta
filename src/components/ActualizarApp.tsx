import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useNovedad } from '../lib/novedad.ts'

// «Botón Actualizar en la app del celular»: la app instalada como APK no se actualiza sola. Al abrirla, al volver a ella y cada media
// hora mira si hay una versión publicada más nueva (public/app/apk.json del servidor) y muestra «Actualizar»: baja la nueva en el
// navegador del celular y Android pregunta si la instala encima de la que hay (se conservan la sesión y los datos).
// La versión instalada la pone scripts/build-movil.mjs al construir la app (VITE_APK_CODE y VITE_APK_VERSION).
const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const INSTALADA = Number(import.meta.env.VITE_APK_CODE || 0)
const VERSION = String(import.meta.env.VITE_APK_VERSION || '')

type Nueva = { version: string; url: string }

export default function ActualizarApp({ className = '' }: { className?: string }) {
  const activa = useNovedad('app-actualizar')
  const nativa = Capacitor.isNativePlatform()
  const [nueva, setNueva] = useState<Nueva | null>(null)
  const [despues, setDespues] = useState(false)
  useEffect(() => {
    if (!activa || !nativa || !INSTALADA) return
    const revisar = () =>
      fetch(`${API}/app/apk.json`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.file && Number(d.code) > INSTALADA) setNueva({ version: String(d.version ?? ''), url: `${API}/app/${encodeURIComponent(d.file)}` })
        })
        .catch(() => {})
    revisar()
    const alVolver = () => document.visibilityState === 'visible' && revisar()
    document.addEventListener('visibilitychange', alVolver)
    const t = window.setInterval(revisar, 30 * 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      window.clearInterval(t)
    }
  }, [activa, nativa])
  if (!nueva || despues) return null
  // fuera de la app: el celular la baja con su navegador y luego pide instalarla
  const actualizar = () => {
    window.location.href = nueva.url
  }
  return (
    <div role="status" className={`rounded-2xl bg-sky-700 p-4 text-white shadow-sm ${className}`}>
      <p className="font-semibold">Hay una versión nueva de la app{nueva.version ? ` (${nueva.version})` : ''}</p>
      <p className="text-sm text-white/90">
        {VERSION ? `Tienes la ${VERSION}. ` : ''}Toca «Actualizar» para bajarla y, cuando el celular lo pida, instálala encima: no pierdes nada.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={actualizar} className="min-h-11 rounded-xl bg-white px-5 font-bold text-sky-800">Actualizar</button>
        <button type="button" onClick={() => setDespues(true)} className="min-h-11 rounded-xl border border-white/60 px-4 font-medium">Después</button>
      </div>
    </div>
  )
}
