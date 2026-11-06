import { useEffect, useRef, useState } from 'react'
import { useEscape } from '../lib/teclado.ts'

/**
 * Firma: dibujada con el dedo (o el mouse) en pantalla, o cargada como imagen. Entrega un PNG (data URL) con fondo transparente.
 * Se usa en «Mi firma» (Ajustes) y en las firmas de cada acta.
 */
export default function PanelFirma({ alGuardar, alCerrar, titulo = 'Firma' }: { alGuardar: (png: string) => void; alCerrar: () => void; titulo?: string }) {
  // «App accesible»: se cierra con Esc
  useEscape(true, alCerrar)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const dibujando = useRef(false)
  const [vacio, setVacio] = useState(true)
  const [error, setError] = useState('')

  // el lienzo se ajusta al ancho de la pantalla, con buena resolución
  useEffect(() => {
    const c = lienzo.current!
    const ajustar = () => {
      const r = c.getBoundingClientRect()
      const k = window.devicePixelRatio || 1
      c.width = Math.round(r.width * k)
      c.height = Math.round(r.height * k)
      const ctx = c.getContext('2d')!
      ctx.scale(k, k)
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0b1f4d'
      setVacio(true)
    }
    ajustar()
    return () => {}
  }, [])

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = lienzo.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dibujando.current = true
    const [x, y] = punto(e)
    const ctx = lienzo.current!.getContext('2d')!
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + 0.1, y + 0.1)
    ctx.stroke()
    setVacio(false)
  }
  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return
    const [x, y] = punto(e)
    const ctx = lienzo.current!.getContext('2d')!
    ctx.lineTo(x, y)
    ctx.stroke()
  }
  const terminar = () => {
    dibujando.current = false
  }
  const borrar = () => {
    const c = lienzo.current!
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    setVacio(true)
  }

  /** Recorta lo que sobra alrededor y entrega un PNG de máximo 600 × 240. */
  const exportar = (fuente: HTMLCanvasElement) => {
    const ctx = fuente.getContext('2d')!
    const { width: w, height: h } = fuente
    const d = ctx.getImageData(0, 0, w, h).data
    let x0 = w
    let y0 = h
    let x1 = -1
    let y1 = -1
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (d[(y * w + x) * 4 + 3] > 10) {
          if (x < x0) x0 = x
          if (y < y0) y0 = y
          if (x > x1) x1 = x
          if (y > y1) y1 = y
        }
    if (x1 < 0) return null
    const m = 8
    x0 = Math.max(0, x0 - m)
    y0 = Math.max(0, y0 - m)
    x1 = Math.min(w - 1, x1 + m)
    y1 = Math.min(h - 1, y1 + m)
    const esc = Math.min(1, 600 / (x1 - x0), 240 / (y1 - y0))
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round((x1 - x0) * esc))
    out.height = Math.max(1, Math.round((y1 - y0) * esc))
    out.getContext('2d')!.drawImage(fuente, x0, y0, x1 - x0, y1 - y0, 0, 0, out.width, out.height)
    return out.toDataURL('image/png')
  }

  const usar = () => {
    const png = exportar(lienzo.current!)
    if (!png) return setError('Firma primero en el recuadro.')
    alGuardar(png)
  }

  // imagen cargada: el fondo claro se vuelve transparente, para que la firma se vea limpia sobre el acta
  const cargar = async (archivo?: File) => {
    setError('')
    if (!archivo) return
    if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) return setError('Carga una imagen PNG o JPG de tu firma.')
    const img = await createImageBitmap(archivo)
    const esc = Math.min(1, 1200 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * esc)
    c.height = Math.round(img.height * esc)
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    const d = ctx.getImageData(0, 0, c.width, c.height)
    for (let i = 0; i < d.data.length; i += 4) {
      const claro = Math.min(d.data[i], d.data[i + 1], d.data[i + 2])
      if (claro > 200) d.data[i + 3] = 0
      else if (claro > 150) d.data[i + 3] = Math.round(((200 - claro) / 50) * 255)
    }
    ctx.putImageData(d, 0, 0)
    const png = exportar(c)
    if (!png) return setError('No se ve ninguna firma en esa imagen.')
    alGuardar(png)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="panel-abajo pb-safe w-full max-w-lg space-y-3 rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">{titulo}</h3>
          <button type="button" onClick={alCerrar} className="min-h-11 px-2 text-sm underline">Cerrar</button>
        </div>
        <p className="text-sm text-slate-600">Firma con el dedo dentro del recuadro, o carga una foto de tu firma.</p>
        <canvas
          ref={lienzo}
          aria-label="Recuadro para firmar"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          className="h-48 w-full touch-none rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50"
        />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button type="button" onClick={borrar} disabled={vacio} className="min-h-12 rounded-xl border border-slate-300 disabled:opacity-50">Borrar</button>
          <label className="grid min-h-12 cursor-pointer place-items-center rounded-xl border border-sky-700 font-medium text-sky-800">
            Cargar imagen
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => cargar(e.target.files?.[0])} />
          </label>
          <button type="button" onClick={usar} className="col-span-2 min-h-12 rounded-xl bg-sky-700 font-bold text-white sm:col-span-1">Usar esta firma</button>
        </div>
      </div>
    </div>
  )
}
