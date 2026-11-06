import { useEffect, useState, type FormEvent } from 'react'
import { api, archivoLocal } from '../lib/api.ts'
import PanelFirma from './PanelFirma.tsx'
import FotoPerfil from './FotoPerfil.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

/** Ajustes → Mi firma (novedad «firma-usuario»): la firma (dibujada o cargada) y los datos con que firmo las actas. */
export default function MiFirma() {
  const [perfil, setPerfil] = useState({ documento: '', cargo: '', institucion: '' })
  const [firma, setFirma] = useState<string | null>(null)
  const [panel, setPanel] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  // «Perfil completo y foto de perfil»: todo obligatorio para crear actas, y la foto de perfil propia
  const [obligatorio, setObligatorio] = useState(false)
  const [tieneFoto, setTieneFoto] = useState<boolean | null>(null)

  const cargarFirma = () => archivoLocal('/perfil/firma').then(setFirma)
  useEffect(() => {
    api<{ perfil: typeof perfil; tieneFirma: boolean; obligatorio?: boolean; tieneFoto?: boolean }>('/perfil')
      .then((d) => {
        setPerfil(d.perfil)
        setObligatorio(Boolean(d.obligatorio))
        setTieneFoto(d.obligatorio ? Boolean(d.tieneFoto) : null)
        if (d.tieneFirma) void cargarFirma()
      })
      .catch((e) => setMsg({ ok: false, t: e.message }))
  }, [])

  const guardarFirma = async (png: string) => {
    setPanel(false)
    setMsg(null)
    try {
      await api('/perfil/firma', { method: 'PUT', body: { imagen: png } })
      setFirma(png)
      setMsg({ ok: true, t: 'Firma guardada. Se pondrá sola en las actas que finalices.' })
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message })
    }
  }
  const guardarDatos = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    try {
      await api('/perfil', { method: 'PUT', body: perfil })
      setMsg({ ok: true, t: obligatorio && !firma ? 'Datos guardados. Falta tu firma para poder crear actas.' : 'Datos guardados.' })
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  const estrella = obligatorio ? <span className="text-red-700"> *</span> : null
  return (
    <>
    {tieneFoto !== null && <FotoPerfil propia={tieneFoto} />}
    <section data-guia="mi-firma" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-semibold">Mi firma</h3>
      <p className="text-sm text-slate-600">Tu firma y tus datos se ponen solos en las actas que finalices.{obligatorio ? ' Son obligatorios para crear actas.' : ''}</p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-24 w-56 place-items-center rounded-xl border border-slate-200 bg-slate-50">
          {firma ? <img src={firma} alt="Tu firma" className="max-h-20 max-w-52 object-contain" /> : <span className={`text-sm ${obligatorio ? 'font-medium text-red-700' : 'text-slate-500'}`}>{obligatorio ? 'Falta tu firma *' : 'Sin firma'}</span>}
        </div>
        <button type="button" onClick={() => setPanel(true)} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">
          {firma ? 'Cambiar firma' : 'Agregar firma'}
        </button>
      </div>
      <form onSubmit={guardarDatos} className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="text-sm font-medium">Documento de identidad{estrella}</span>
          <input required={obligatorio} value={perfil.documento} onChange={(e) => setPerfil({ ...perfil, documento: e.target.value })} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Cargo{estrella}</span>
          <input required={obligatorio} placeholder={obligatorio ? 'Por ejemplo: Técnico de saneamiento' : undefined} value={perfil.cargo} onChange={(e) => setPerfil({ ...perfil, cargo: e.target.value })} className={campo} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Institución{estrella}</span>
          <input required={obligatorio} value={perfil.institucion} onChange={(e) => setPerfil({ ...perfil, institucion: e.target.value })} className={campo} />
        </label>
        <div className="sm:col-span-3">
          <button className="min-h-11 rounded-lg border border-sky-700 px-4 font-medium text-sky-800">Guardar mis datos</button>
        </div>
      </form>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-green-800' : 'text-red-700'}`}>{msg.t}</p>}
      {panel && <PanelFirma titulo="Mi firma" alGuardar={guardarFirma} alCerrar={() => setPanel(false)} />}
    </section>
    </>
  )
}
