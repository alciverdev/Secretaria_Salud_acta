import { useCallback, useEffect, useState } from 'react'
import { fechaCO } from '../../shared/visitas.js'
import { api } from '../lib/api.ts'

// «Papelera»: lo que se borró (borradores de actas y fotos de evidencias) queda guardado; el administrador lo recupera de aquí.
interface ActaBorrada { id: number; formulario: string; establecimiento: string; autor: string; eliminado: string; por: string }
interface FotoBorrada { id: number; actaId: number; numero: string | null; establecimiento: string; eliminado: string; por: string }

export default function Papelera() {
  const [d, setD] = useState<{ actas: ActaBorrada[]; evidencias: FotoBorrada[] } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [ocupado, setOcupado] = useState('')

  const cargar = useCallback(() => {
    api<{ actas: ActaBorrada[]; evidencias: FotoBorrada[] }>('/papelera')
      .then(setD)
      .catch((e) => setMsg({ ok: false, t: e.message }))
  }, [])
  useEffect(cargar, [cargar])

  const recuperar = async (que: 'actas' | 'evidencias', id: number, texto: string) => {
    setOcupado(`${que}-${id}`)
    setMsg(null)
    try {
      await api(`/papelera/${que}/${id}/recuperar`, { method: 'POST' })
      setMsg({ ok: true, t: `Recuperado: ${texto}.` })
      cargar()
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message })
    } finally {
      setOcupado('')
    }
  }

  const vacio = d && !d.actas.length && !d.evidencias.length
  const quien = (por: string, cuando: string) => `Borrado ${por ? `por ${por} ` : ''}el ${fechaCO(cuando)}`
  return (
    <section data-guia="papelera" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="font-semibold">Papelera</h3>
        <p className="text-sm text-slate-600">Lo que se borra queda guardado aquí. Si fue un error, recupéralo y vuelve a su lugar.</p>
      </div>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{msg.t}</p>}
      {!d && !msg && <p className="text-sm text-slate-500">Cargando…</p>}
      {vacio && <p className="text-sm text-slate-600">La papelera está vacía.</p>}
      {d && d.actas.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-slate-700">Actas en borrador ({d.actas.length})</h4>
          <ul className="divide-y divide-slate-100">
            {d.actas.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">{a.formulario}{a.establecimiento ? ` · ${a.establecimiento}` : ''}</p>
                  <p className="text-xs text-slate-600">De {a.autor || '—'} · {quien(a.por, a.eliminado)}</p>
                </div>
                <button type="button" disabled={Boolean(ocupado)} onClick={() => recuperar('actas', a.id, `el borrador de ${a.formulario}`)} className="min-h-11 rounded-lg border border-sky-700 px-4 text-sm font-semibold text-sky-800 disabled:opacity-60">
                  {ocupado === `actas-${a.id}` ? 'Recuperando…' : 'Recuperar'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d && d.evidencias.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-slate-700">Fotos de evidencias ({d.evidencias.length})</h4>
          <ul className="divide-y divide-slate-100">
            {d.evidencias.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">Foto del acta {e.numero ?? `#${e.actaId}`}{e.establecimiento ? ` · ${e.establecimiento}` : ''}</p>
                  <p className="text-xs text-slate-600">{quien(e.por, e.eliminado)}</p>
                </div>
                <button type="button" disabled={Boolean(ocupado)} onClick={() => recuperar('evidencias', e.id, `la foto del acta ${e.numero ?? e.actaId}`)} className="min-h-11 rounded-lg border border-sky-700 px-4 text-sm font-semibold text-sky-800 disabled:opacity-60">
                  {ocupado === `evidencias-${e.id}` ? 'Recuperando…' : 'Recuperar'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
