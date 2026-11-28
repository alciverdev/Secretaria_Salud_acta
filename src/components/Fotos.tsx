import { useEffect, useRef, useState } from 'react'
import { fechaCorta, urlFoto, type Evidencia } from '../lib/evidencias.ts'
import { useNovedad } from '../lib/novedad.ts'
import { abrirArchivo } from '../lib/archivos.ts'
import { motor } from '../lib/sinSenal.ts' // NOVEDAD:sin-senal-lectura: solo marca «sin señal» con la novedad aprobada en Android

/** La foto de una evidencia en pequeño; se baja solo cuando se muestra (por eso las listas van de 10 en 10). */
export function Miniatura({ e, alt, onAbrir, className = '' }: { e: Evidencia; alt: string; onAbrir?: () => void; className?: string }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let vivo = true
    urlFoto(e.id)
      .then((u) => vivo && setSrc(u))
      .catch(() => vivo && setError(true))
    return () => {
      vivo = false
    }
  }, [e.id])
  // «Fotos completas con su marca»: la foto entera (sin recortar), así la franja de la marca de agua siempre se ve
  const completa = useNovedad('evidencias-foto-completa')
  const ajuste = completa ? 'object-contain bg-slate-900' : 'object-cover'
  const caja = `grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-slate-100 ${className}`
  if (error) return <div className={`${caja} text-xs text-slate-500`}>{motor.estado().sin ? 'Necesita conexión' : 'No se pudo abrir la foto'}</div>
  if (!src) return <div className={`${caja} animate-pulse text-xs text-slate-500`}>Cargando foto…</div>
  if (!onAbrir) return <img src={src} alt={alt} className={`${caja} ${ajuste}`} />
  return (
    <button type="button" onClick={onAbrir} className={`${caja} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700`} aria-label={`Ver en grande: ${alt}`}>
      <img src={src} alt={alt} className={`size-full ${ajuste}`} />
    </button>
  )
}

/** Los datos de la foto debajo de la miniatura. */
export function DatosFoto({ e }: { e: Evidencia }) {
  return (
    <p className="text-xs text-slate-600">
      {e.tomada ? fechaCorta(e.tomada) : fechaCorta(e.creado)}
      {e.municipio ? ` · ${e.municipio}` : ''}
      {e.lat != null && e.lng != null ? ` · ${e.lat.toFixed(5)}, ${e.lng.toFixed(5)}` : ' · sin ubicación'}
    </p>
  )
}

/** La foto en grande (con su marca de agua), sobre la pantalla. Se cierra con Esc, con el botón o tocando afuera. */
export function VisorFoto({ e, alt, alCerrar }: { e: Evidencia; alt: string; alCerrar: () => void }) {
  const [src, setSrc] = useState('')
  const completa = useNovedad('evidencias-foto-completa')
  // «Descargar las fotos»: la foto tal como quedó guardada (con su marca de agua); en el celular se abre con su visor para guardarla o compartirla
  const descargable = useNovedad('evidencias-descargar')
  const nativo = useNovedad('app-abrir-archivos')
  const [fallo, setFallo] = useState('')
  const descargar = async () => {
    setFallo('')
    try {
      const blob = await (await fetch(src)).blob()
      await abrirArchivo(blob, `evidencia-acta-${e.actaId}-foto-${e.id}.jpg`, { descargar: true, nativo })
    } catch (err) {
      setFallo((err as Error).message || 'No se pudo descargar la foto.')
    }
  }
  const cerrar = useRef<HTMLButtonElement>(null)
  const alSalir = useRef(alCerrar)
  useEffect(() => {
    alSalir.current = alCerrar
  }, [alCerrar])
  useEffect(() => {
    urlFoto(e.id).then(setSrc).catch(() => {})
    // el foco vuelve a donde estaba al cerrar
    const antes = document.activeElement as HTMLElement | null
    cerrar.current?.focus()
    const tecla = (ev: KeyboardEvent) => ev.key === 'Escape' && alSalir.current()
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      antes?.focus?.()
    }
  }, [e.id])
  // «Visor sin taparse con la barra del celular»: deja el espacio de la barra de arriba (hora, batería) y de la de abajo
  const conBorde = useNovedad('visor-borde-celular')
  const borde = conBorde ? { paddingTop: 'calc(env(safe-area-inset-top) + 0.75rem)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' } : undefined
  const altoImg = conBorde ? 'max-h-[calc(100dvh-6rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]' : 'max-h-[calc(100dvh-6rem)]'
  return (
    <div role="dialog" aria-modal="true" aria-label={alt} style={borde} className="fixed inset-0 z-[1400] flex flex-col bg-black/90 p-3" onClick={alCerrar}>
      <div className="flex flex-wrap items-center justify-end gap-2" onClick={(ev) => ev.stopPropagation()}>
        {fallo && <p role="alert" className="mr-auto rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{fallo}</p>}
        {descargable && src && (
          <button type="button" onClick={descargar} data-guia="foto-descargar" className="min-h-11 rounded-lg border border-white px-4 font-semibold text-white">Descargar</button>
        )}
        <button ref={cerrar} type="button" onClick={alCerrar} className="min-h-11 rounded-lg bg-white px-4 font-semibold text-slate-900">Cerrar</button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center p-2">
        {src ? <img src={src} alt={alt} className={completa ? `${altoImg} max-w-full object-contain` : 'max-h-full max-w-full object-contain'} onClick={(ev) => ev.stopPropagation()} /> : <p className="text-white">Cargando foto…</p>}
      </div>
    </div>
  )
}
