import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { api, ApiError } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import { useSesion } from '../lib/sesion.tsx'

// NOVEDAD:eliminar-logico — botón «Eliminar» y su diálogo propio (sin alert/confirm/prompt). Solo lo ve el administrador general con la novedad aprobada; el
// servidor lo vuelve a exigir. El diálogo muestra lo que caerá en cascada, lo que cuelga sin caer y pide ESCRIBIR la cédula, el número o el nombre.
export type TipoEliminable = 'persona' | 'contrato' | 'acta-contrato' | 'acta' | 'evidencia' | 'visita' | 'componente' | 'subcomponente'

interface Previa {
  titulo: string
  detalle: string
  yaEliminado: boolean
  escribir: string | null
  resumen: { etiqueta: string; n: number; texto: string }[]
  cuelga: { et: string; n: number }[]
  bloqueo: string | null
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase()
const FOCALES = 'button:not([disabled]), input:not([disabled]), [href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function DialogoEliminar({ tipo, id, nombre, alCerrar, alHecho }: { tipo: TipoEliminable; id: number; nombre: string; alCerrar: () => void; alHecho: () => void }) {
  const [p, setP] = useState<Previa | null>(null)
  const [error, setError] = useState('')
  const [escrito, setEscrito] = useState('')
  const [razon, setRazon] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const cerrar = useRef(alCerrar)
  const enCurso = useRef(false)
  const uid = useId()
  useEffect(() => {
    cerrar.current = alCerrar
  }, [alCerrar])

  // el foco vuelve al botón que abrió el diálogo
  useEffect(() => {
    const abrio = document.activeElement as HTMLElement | null
    return () => {
      if (abrio && document.contains(abrio)) abrio.focus()
    }
  }, [])
  useEffect(() => {
    const ac = new AbortController()
    api<Previa>(`/eliminados/previa?tipo=${encodeURIComponent(tipo)}&id=${id}`, { signal: ac.signal })
      .then(setP)
      .catch((e) => {
        if (!ac.signal.aborted) setError(e instanceof ApiError ? e.message : 'No se pudo preparar la eliminación.')
      })
    return () => ac.abort()
  }, [tipo, id])
  useEffect(() => {
    if (p) (entrada.current ?? caja.current?.querySelector<HTMLElement>(FOCALES))?.focus()
    else caja.current?.querySelector<HTMLElement>(FOCALES)?.focus()
  }, [p])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !enCurso.current && cerrar.current()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  // Tab y Shift+Tab ciclan dentro del diálogo (el foco nunca se escapa a la pantalla de atrás)
  const atrapar = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const lista = Array.from(caja.current?.querySelectorAll<HTMLElement>(FOCALES) ?? [])
    if (!lista.length) return
    const primero = lista[0]
    const ultimo = lista[lista.length - 1]
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus() }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus() }
    else if (!caja.current?.contains(document.activeElement)) { e.preventDefault(); primero.focus() }
  }

  const cuelga = (p?.cuelga ?? []).filter((c) => c.n > 0)
  const listo = Boolean(p && p.escribir && !p.bloqueo && !p.yaEliminado && norm(escrito) === norm(p.escribir) && (!cuelga.length || entiendo))
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!listo || enCurso.current || !p?.escribir) return
    enCurso.current = true
    setOcupado(true)
    setError('')
    try {
      await api('/eliminados/eliminar', { method: 'POST', body: { tipo, id, confirmacion: escrito, razon: razon.trim() || undefined, confirmarCuelga: cuelga.length ? true : undefined } })
      alHecho()
      cerrar.current()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar. Inténtalo de nuevo.')
      enCurso.current = false
      setOcupado(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[1300] grid place-items-center overflow-y-auto bg-black/50 p-4">
      <div ref={caja} onKeyDown={atrapar} role="alertdialog" aria-modal="true" aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-d`} className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <h3 id={`${uid}-t`} className="text-lg font-bold break-words">Eliminar {nombre}</h3>
        <div id={`${uid}-d`} className="space-y-3 text-sm text-slate-700">
          {!p && !error ? <p role="status">Preparando…</p> : null}
          {p?.yaEliminado ? <p>Eso ya está eliminado. Lo encuentras en «Eliminados».</p> : null}
          {p && !p.yaEliminado ? (
            <>
              <p className="break-words font-semibold text-slate-900">{p.titulo}{p.detalle ? ` · ${p.detalle}` : ''}</p>
              <p>Nunca se borra de verdad: queda guardado y lo puedes restaurar desde «Eliminados». Caerá en cascada:</p>
              <ul className="list-disc space-y-0.5 pl-5">{p.resumen.map((r) => <li key={r.etiqueta}>{r.texto}</li>)}</ul>
              {cuelga.length ? (
                <div role="note" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                  <p className="font-semibold">Todavía cuelgan de esto: {cuelga.map((c) => `${c.n} ${c.et}`).join(' y ')}.</p>
                  <p>No se eliminan con esto: quedan como están, sin su {tipo === 'subcomponente' ? 'subcomponente' : 'componente'} a la vista.</p>
                  <label className="flex min-h-[44px] items-center gap-3">
                    <input type="checkbox" className="size-5" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
                    <span>Entiendo y quiero seguir</span>
                  </label>
                </div>
              ) : null}
              {p.bloqueo ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{p.bloqueo}</p> : null}
            </>
          ) : null}
        </div>
        {p && !p.yaEliminado && !p.bloqueo && p.escribir ? (
          <form onSubmit={(e) => void enviar(e)} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Para confirmar, escribe «{p.escribir}»</span>
              <input ref={entrada} type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} value={escrito} onChange={(e) => setEscrito(e.target.value)} aria-invalid={escrito !== '' && !listo ? true : undefined} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3" />
            </label>
            <label className="block space-y-1">
              <span className="text-sm text-slate-700">Motivo (opcional)</span>
              <input type="text" maxLength={200} autoComplete="off" value={razon} onChange={(e) => setRazon(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3" />
            </label>
            <div aria-live="polite">{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={ocupado} onClick={alCerrar} className="min-h-[48px] min-w-[44px] rounded-xl border border-slate-300 font-medium disabled:opacity-60">Cancelar</button>
              <button type="submit" disabled={!listo || ocupado} className="min-h-[48px] min-w-[44px] rounded-xl bg-red-700 font-bold text-white disabled:opacity-50">{ocupado ? 'Eliminando…' : 'Eliminar'}</button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div aria-live="polite">{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
            <button type="button" onClick={alCerrar} className="min-h-[48px] w-full min-w-[44px] rounded-xl border border-slate-300 font-medium">Cerrar</button>
          </div>
        )}
      </div>
    </div>
  )
}

/** ¿Ve esta persona los botones de eliminar? Solo el administrador general, con la novedad aprobada (el servidor lo vuelve a exigir). */
export function useEliminar() {
  const { content } = useControl()
  const { usuario } = useSesion()
  return novedadAprobada(content, 'eliminar-logico') && usuario?.rol === 'admin'
}

/** El botón «Eliminar» de cada pantalla: abre el diálogo y avisa a la pantalla (alHecho) para que recargue su lista. */
export default function BotonEliminar({ tipo, id, nombre, alHecho, 'data-guia': guia, etiqueta = 'Eliminar', className }: { tipo: TipoEliminable; id: number; nombre: string; alHecho: () => void; 'data-guia'?: string; etiqueta?: string; className?: string }) {
  const ve = useEliminar()
  const { usuario } = useSesion()
  const [abierto, setAbierto] = useState(false)
  if (!ve || (tipo === 'persona' && usuario?.id === id)) return null
  return (
    <>
      <button type="button" data-guia={guia} onClick={() => setAbierto(true)} className={className ?? 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-red-300 px-3 text-sm font-medium text-red-800'}>{etiqueta}</button>
      {abierto ? <DialogoEliminar tipo={tipo} id={id} nombre={nombre} alCerrar={() => setAbierto(false)} alHecho={alHecho} /> : null}
    </>
  )
}
