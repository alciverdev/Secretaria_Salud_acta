import { useRef, useState } from 'react'
import { api } from '../lib/api.ts'
import { FOTO_CAMBIO, useMiFoto } from '../lib/miFoto.ts'
import { useSesion } from '../lib/sesion.tsx'

// «Perfil completo y foto de perfil»: la foto que se ve en la app. La de la validación de identidad se guarda aparte, tal cual, como prueba.

/** Recorta al centro en cuadrado y achica a 512 px (JPG). */
async function cuadrada(archivo: File): Promise<string> {
  const img = await createImageBitmap(archivo, { imageOrientation: 'from-image' }).catch(async () => {
    const i = new Image()
    i.src = URL.createObjectURL(archivo)
    await i.decode()
    return i
  })
  const lado = Math.min(img.width, img.height)
  const c = document.createElement('canvas')
  c.width = c.height = Math.min(512, lado)
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Este dispositivo no pudo preparar la foto.')
  ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

export default function FotoPerfil({ propia }: { propia: boolean }) {
  const { usuario } = useSesion()
  const foto = useMiFoto()
  const archivo = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tiene, setTiene] = useState(propia)
  const iniciales = (usuario?.nombre ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('')

  const cambiar = async (f: File | undefined) => {
    if (!f) return
    setOcupado(true)
    setMsg(null)
    try {
      await api('/perfil/foto', { method: 'PUT', body: { imagen: await cuadrada(f) } })
      setTiene(true)
      window.dispatchEvent(new Event(FOTO_CAMBIO))
      setMsg({ ok: true, t: 'Foto de perfil cambiada.' })
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message })
    } finally {
      setOcupado(false)
      if (archivo.current) archivo.current.value = ''
    }
  }
  const quitar = async () => {
    setOcupado(true)
    setMsg(null)
    try {
      await api('/perfil/foto', { method: 'DELETE' })
      setTiene(false)
      window.dispatchEvent(new Event(FOTO_CAMBIO))
      setMsg({ ok: true, t: 'Volviste a la foto de tu validación de identidad.' })
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section data-guia="foto-perfil" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Foto de perfil</h3>
      <div className="flex flex-wrap items-center gap-4">
        {foto ? (
          <img src={foto} alt="Tu foto de perfil" className="size-20 rounded-full object-cover ring-2 ring-slate-200" />
        ) : (
          <span aria-hidden className="grid size-20 place-items-center rounded-full bg-slate-100 text-xl font-bold text-slate-600">{iniciales}</span>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupado} onClick={() => archivo.current?.click()} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white disabled:opacity-60">
            {ocupado ? 'Guardando…' : 'Cambiar foto'}
          </button>
          {tiene && (
            <button type="button" disabled={ocupado} onClick={quitar} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm disabled:opacity-60">
              Usar la de mi validación
            </button>
          )}
        </div>
        <input ref={archivo} type="file" accept="image/jpeg,image/png" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => cambiar(e.target.files?.[0])} />
      </div>
      <p className="text-sm text-slate-600">Es la foto que se ve en la app. La de tu validación de identidad no cambia.</p>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-green-800' : 'text-red-700'}`}>{msg.t}</p>}
    </section>
  )
}
