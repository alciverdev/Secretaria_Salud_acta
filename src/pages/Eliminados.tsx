import { useCallback, useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { fechaCO } from '../../shared/visitas.js'
import { api, ApiError } from '../lib/api.ts'
import type { TipoEliminable } from '../components/Eliminar.tsx'

// NOVEDAD:eliminar-logico — «Eliminados» (#/eliminados): solo el administrador general. Lista por tipo, con buscador y páginas; «Restaurar» devuelve todo lo que cayó junto.
interface Item { id: number; tipo: TipoEliminable; titulo: string; detalle: string; eliminado: string | null; por: string; razon: string; resumen: { texto: string }[] }
interface Lista { tipo: TipoEliminable; total: number; pagina: number; paginas: number; items: Item[]; conteos: Record<string, number> }
const TIPOS: [TipoEliminable, string][] = [['persona', 'Personas'], ['contrato', 'Contratos'], ['acta-contrato', 'Actas de contrato'], ['acta', 'Actas de evaluación'], ['evidencia', 'Evidencias'], ['visita', 'Visitas'], ['componente', 'Componentes'], ['subcomponente', 'Subcomponentes']]

export default function Eliminados() {
  const [tipo, setTipo] = useState<TipoEliminable>('persona')
  const [q, setQ] = useState('')
  const [pag, setPag] = useState(1)
  const [d, setD] = useState<Lista | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [confirmar, setConfirmar] = useState<Item | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const dialogo = useRef<HTMLDivElement>(null)

  const cargar = useCallback(() => {
    const ac = new AbortController()
    api<Lista>(`/eliminados?tipo=${tipo}&q=${encodeURIComponent(q.trim())}&pagina=${pag}&limite=10`, { signal: ac.signal })
      .then((r) => { setD(r); setMsg((m) => (m?.ok ? m : null)) })
      .catch((e) => { if (!ac.signal.aborted) setMsg({ ok: false, t: e instanceof ApiError ? e.message : 'No se pudo cargar la lista.' }) })
    return () => ac.abort()
  }, [tipo, q, pag])
  useEffect(() => cargar(), [cargar])

  useEffect(() => {
    if (!confirmar) return
    dialogo.current?.querySelector<HTMLElement>('button')?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !ocupado && setConfirmar(null)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      if (opener.current && document.contains(opener.current)) opener.current.focus()
    }
  }, [confirmar, ocupado])
  const atrapar = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const bs = Array.from(dialogo.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])
    if (!bs.length) return
    if (e.shiftKey && document.activeElement === bs[0]) { e.preventDefault(); bs[bs.length - 1].focus() }
    else if (!e.shiftKey && document.activeElement === bs[bs.length - 1]) { e.preventDefault(); bs[0].focus() }
  }

  const restaurar = async (it: Item) => {
    if (ocupado) return
    setOcupado(true)
    try {
      await api('/eliminados/restaurar', { method: 'POST', body: { tipo: it.tipo, id: it.id } })
      setMsg({ ok: true, t: `Restaurado: ${it.titulo}.` })
      setConfirmar(null)
      cargar()
    } catch (e) {
      setMsg({ ok: false, t: e instanceof ApiError ? e.message : 'No se pudo restaurar.' })
      setConfirmar(null)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold sm:text-2xl">Eliminados</h2>
      <p className="text-sm text-slate-600">Nada se borra de verdad: lo eliminado queda aquí con quién y cuándo. «Restaurar» devuelve todo lo que cayó junto.</p>
      <div role="group" aria-label="Tipo de registro" className="flex flex-wrap gap-2">
        {TIPOS.map(([k, r]) => (
          <button key={k} type="button" aria-pressed={tipo === k} onClick={() => { setTipo(k); setPag(1) }} className="min-h-[44px] min-w-[44px] rounded-full border border-slate-300 bg-white px-4 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
            {r}{d?.conteos?.[k] ? ` (${d.conteos[k]})` : ''}
          </button>
        ))}
      </div>
      <label className="relative block">
        <span className="sr-only">Buscar entre lo eliminado</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500" />
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPag(1) }} placeholder="Buscar" className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-10" />
      </label>
      <div aria-live="polite">{msg ? <p role={msg.ok ? 'status' : 'alert'} className={`rounded-lg p-3 text-sm ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`}>{msg.t}</p> : null}</div>
      <ul data-guia="eliminados-lista" data-vacio={d && !d.items.length ? '' : undefined} aria-busy={!d} className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-black/5">
        {!d ? <li className="p-4 text-slate-500">Cargando…</li> : null}
        {d && !d.items.length ? <li className="p-4 text-slate-600">{q.trim() ? 'Nada coincide con la búsqueda.' : 'No hay nada eliminado de este tipo.'}</li> : null}
        {d?.items.map((it) => (
          <li key={it.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-48 flex-1">
              <p className="font-semibold break-words">{it.titulo}</p>
              {it.detalle ? <p className="text-sm break-words text-slate-600">{it.detalle}</p> : null}
              <p className="text-xs text-slate-600">Eliminado {it.por ? `por ${it.por} ` : ''}{it.eliminado ? `el ${fechaCO(it.eliminado)}` : ''}{it.razon ? ` · Motivo: ${it.razon}` : ''}</p>
              {it.resumen.length ? <p className="text-xs text-slate-600">Cayó con ello: {it.resumen.map((r) => r.texto).join(', ')}</p> : null}
            </div>
            <button type="button" onClick={(e) => { opener.current = e.currentTarget; setConfirmar(it) }} className="min-h-[44px] min-w-[44px] rounded-lg border border-sky-700 px-4 text-sm font-semibold text-sky-800">Restaurar</button>
          </li>
        ))}
      </ul>
      {d && d.paginas > 1 ? (
        <nav aria-label="Páginas de lo eliminado" className="flex items-center justify-between gap-2">
          <button type="button" disabled={d.pagina <= 1} onClick={() => setPag(d.pagina - 1)} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-50">Anterior</button>
          <span aria-live="polite" className="text-sm text-slate-600 tabular-nums">Página {d.pagina} de {d.paginas}</span>
          <button type="button" disabled={d.pagina >= d.paginas} onClick={() => setPag(d.pagina + 1)} className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-50">Siguiente</button>
        </nav>
      ) : null}
      {confirmar ? (
        <div className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
          <div ref={dialogo} onKeyDown={atrapar} role="alertdialog" aria-modal="true" aria-labelledby="rest-t" aria-describedby="rest-d" className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 id="rest-t" className="text-lg font-bold">¿Restaurar?</h3>
            <p id="rest-d" className="text-sm break-words text-slate-700">{confirmar.titulo}. Vuelve con todo lo que cayó junto{confirmar.resumen.length ? `: ${confirmar.resumen.map((r) => r.texto).join(', ')}` : ''}.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={ocupado} onClick={() => setConfirmar(null)} className="min-h-[48px] rounded-xl border border-slate-300 font-medium">Cancelar</button>
              <button type="button" disabled={ocupado} onClick={() => void restaurar(confirmar)} className="min-h-[48px] rounded-xl bg-sky-700 font-bold text-white disabled:opacity-60">{ocupado ? 'Restaurando…' : 'Sí, restaurar'}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
