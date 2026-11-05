import { useState, type FormEvent } from 'react'
import { useEscape } from '../lib/teclado.ts'
import { api } from '../lib/api.ts'

// Modo desarrollador (novedad interna «modo-desarrollador»): se abre tocando 4 veces el título de Ajustes y pide la clave del
// desarrollador (DEV_KEY). Aquí se configura la cuenta de correo de la app. La clave se guarda solo mientras la pestaña esté abierta.

interface Correo {
  host: string
  port: number
  user: string
  from: string
  tieneClave: boolean
  origen: string | null
}

const CLAVE = 'dev-key'
const leerClave = () => {
  try {
    return sessionStorage.getItem(CLAVE) ?? ''
  } catch {
    return ''
  }
}
const campo = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3'

export default function ModoDesarrollador({ alCerrar }: { alCerrar: () => void }) {
  // «App accesible»: se cierra con Esc
  useEscape(true, alCerrar)
  const [clave, setClave] = useState(leerClave)
  const [entrado, setEntrado] = useState(false)
  const [f, setF] = useState({ host: '', port: 587, user: '', from: '', pass: '' })
  const [info, setInfo] = useState<Correo | null>(null)
  const [para, setPara] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const dev = { 'x-dev-key': clave }

  const entrar = async (e?: FormEvent) => {
    e?.preventDefault()
    setMsg(null)
    try {
      const c = await api<Correo>('/control/correo', { headers: dev })
      try {
        sessionStorage.setItem(CLAVE, clave)
      } catch {
        /* sin almacenamiento */
      }
      setInfo(c)
      setF({ host: c.host, port: c.port, user: c.user, from: c.from, pass: '' })
      setEntrado(true)
    } catch {
      setMsg({ ok: false, t: 'Clave del desarrollador incorrecta.' })
    }
  }

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    try {
      await api('/control/correo', { method: 'PUT', body: f, headers: dev })
      setMsg({ ok: true, t: f.host ? 'Correo guardado.' : 'Configuración borrada: se usarán las variables SMTP del servidor, si las hay.' })
      setInfo(await api<Correo>('/control/correo', { headers: dev }))
      setF((x) => ({ ...x, pass: '' }))
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  const probar = async () => {
    setMsg(null)
    try {
      await api('/control/correo/prueba', { method: 'POST', body: { para }, headers: dev })
      setMsg({ ok: true, t: `Correo de prueba enviado a ${para}.` })
    } catch (err) {
      setMsg({ ok: false, t: (err as Error).message })
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Modo desarrollador" className="fixed inset-0 z-[1300] overflow-y-auto bg-black/60 p-3 sm:p-6">
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold">Modo desarrollador</h3>
          <button type="button" onClick={alCerrar} className="min-h-11 px-2 text-sm underline">Cerrar</button>
        </div>
        {!entrado ? (
          <form onSubmit={entrar} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Clave del desarrollador</span>
              <input type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} className={campo} autoFocus />
            </label>
            <button className="min-h-11 rounded-xl bg-slate-900 px-5 font-semibold text-white">Entrar</button>
          </form>
        ) : (
          <>
            <form onSubmit={guardar} className="space-y-3">
              <h4 className="font-semibold">Correo de la app</h4>
              <p className="text-sm text-slate-600">
                Con este correo salen los enlaces para confirmar el correo de cada persona. Ahora se usa: <strong>{info?.origen ?? 'ninguno (no se pueden enviar correos)'}</strong>.
              </p>
              <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                <label className="block space-y-1"><span className="text-sm">Servidor (SMTP)</span><input value={f.host} placeholder="smtp.gmail.com" onChange={(e) => setF({ ...f, host: e.target.value })} className={campo} /></label>
                <label className="block space-y-1"><span className="text-sm">Puerto</span>
                  <select value={f.port} onChange={(e) => setF({ ...f, port: Number(e.target.value) })} className={campo}>
                    {[587, 465, 25, 2525].map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
              </div>
              <label className="block space-y-1"><span className="text-sm">Usuario</span><input value={f.user} autoComplete="off" onChange={(e) => setF({ ...f, user: e.target.value })} className={campo} /></label>
              <label className="block space-y-1">
                <span className="text-sm">Contraseña {info?.tieneClave && <span className="text-slate-500">(guardada; escribe solo si la cambias)</span>}</span>
                <input type="password" value={f.pass} autoComplete="new-password" onChange={(e) => setF({ ...f, pass: e.target.value })} className={campo} />
              </label>
              <label className="block space-y-1"><span className="text-sm">Remitente</span><input value={f.from} placeholder="Secretaría de Salud <correo@dominio.co>" onChange={(e) => setF({ ...f, from: e.target.value })} className={campo} /></label>
              <p className="text-xs text-slate-500">Gmail: usa una «contraseña de aplicación», no la normal. Deja el servidor vacío y guarda para borrar esta configuración.</p>
              <button className="min-h-11 rounded-xl bg-slate-900 px-5 font-semibold text-white">Guardar correo</button>
            </form>
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h4 className="font-semibold">Probar</h4>
              <div className="flex flex-wrap gap-2">
                <input type="email" value={para} placeholder="a qué correo" onChange={(e) => setPara(e.target.value)} className={`${campo} flex-1`} />
                <button type="button" onClick={probar} className="min-h-11 rounded-xl border border-slate-300 px-4">Enviar prueba</button>
              </div>
            </div>
          </>
        )}
        {msg && <p role="status" className={`rounded-xl p-3 text-sm ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{msg.t}</p>}
      </div>
    </div>
  )
}
