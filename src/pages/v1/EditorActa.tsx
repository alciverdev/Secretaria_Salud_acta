/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { calificar, formulario, type Campo, type Formulario, type Item } from '../../../shared/formularios/v1/index.js'
import { CONCEPTOS_ULTIMA, IDENTIFICACION, MOTIVOS, REQUERIMIENTO_FIJO } from '../../../shared/formularios/v1/inspeccion-comun.js'
import { fechaCO } from '../../../shared/visitas.js'
import CampoFechaFija from '../../components/CampoFechaFija.tsx' // NOVEDAD:acta-fecha-del-dia
import ConflictoActa from '../../components/ConflictoActa.tsx' // NOVEDAD:guardado-sin-pisar
import { guardadoActa } from '../../lib/guardadoActa.ts' // NOVEDAD:guardado-sin-pisar
import { useConflictoActa } from '../../lib/conflictoActa.ts' // NOVEDAD:guardado-sin-pisar
import { useAvisoAlSalir } from '../../lib/salidaActa.ts' // NOVEDAD:guardado-sin-pisar
import SalirSinGuardar from '../../components/SalirSinGuardar.tsx' // NOVEDAD:guardado-sin-pisar
import { ACTA_CAMBIO, ID_GUARDADO, SIN_GUARDAR_CAMBIO } from '../../../shared/guardadoSeguro.js' // NOVEDAD:guardado-sin-pisar
import { ID_FECHA, diaCO, tieneFecha } from '../../../shared/fechaActa.js' // NOVEDAD:acta-fecha-del-dia
import PanelFirma from '../../components/PanelFirma.tsx'
import { API, api, leerToken } from '../../lib/api.ts'
import { clasificarFallo, motivoRechazo, textoGuardado } from '../../../shared/autoguardado.js'
import { useReintentoAutoguardado } from '../../lib/autoguardado.ts'
import { useNovedad } from '../../lib/novedad.ts'

// Editor de una acta: se llena en la visita, se guarda solo mientras se escribe, calcula la calificación en vivo (inspección),
// recoge las firmas y, al finalizar, recibe el número SSD-SIGLA-AÑO-#. Después: PDF igual al formato oficial y envío por correo.

type Datos = { [k: string]: any }
interface Acta {
  id: number
  tipo: string
  estado: 'borrador' | 'finalizada'
  numero: string | null
  datos: Datos
  finalizadoEn: string | null
  envios: { para: string; en: string }[]
}

const inp = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:bg-slate-50 disabled:text-slate-700'
const COLOR_CONCEPTO: Record<string, string> = { FAVORABLE: 'bg-green-100 text-green-900', 'FAVORABLE CON REQUERIMIENTOS': 'bg-amber-100 text-amber-900', DESFAVORABLE: 'bg-red-100 text-red-900' }

function Tarjeta({ titulo, children, guia }: { titulo: string; children: ReactNode; guia?: string }) {
  return (
    <section data-guia={guia} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h3 className="font-bold">{titulo}</h3>
      {children}
    </section>
  )
}

function CampoForm({ c, valor, cambiar }: { c: Campo; valor: any; cambiar: (v: any) => void }) {
  const etiqueta = (
    <span className="text-sm font-medium">
      {c.etiqueta}
      {c.obligatorio && <span className="text-red-700"> *</span>}
    </span>
  )
  if (c.tipo === 'parrafo')
    return (
      <label className="block space-y-1 sm:col-span-2">
        {etiqueta}
        <textarea rows={4} value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} className={`${inp} py-2`} />
        {c.ayuda && <span className="block text-xs text-slate-500">{c.ayuda}</span>}
      </label>
    )
  if (c.tipo === 'sino')
    return (
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{c.etiqueta}{c.obligatorio && <span className="text-red-700"> *</span>}</legend>
        <div className="flex gap-2">
          {['SI', 'NO'].map((o) => (
            <button key={o} type="button" aria-pressed={valor === o} onClick={() => cambiar(o)} className="min-h-11 min-w-20 rounded-lg border border-slate-300 px-4 font-semibold aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white">
              {o === 'SI' ? 'Sí' : 'No'}
            </button>
          ))}
        </div>
      </fieldset>
    )
  if (c.tipo === 'opcion')
    return (
      <label className="block space-y-1">
        {etiqueta}
        <select value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} className={inp}>
          <option value="">Elige…</option>
          {c.opciones?.map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
    )
  return (
    <label className="block space-y-1">
      {etiqueta}
      <input
        type={c.tipo === 'fecha' ? 'date' : c.tipo === 'correo' ? 'email' : 'text'}
        inputMode={c.tipo === 'numero' ? 'numeric' : c.tipo === 'correo' ? 'email' : undefined}
        value={valor ?? ''}
        onChange={(e) => cambiar(e.target.value)}
        className={inp}
      />
      {c.ayuda && <span className="block text-xs text-slate-500">{c.ayuda}</span>}
    </label>
  )
}

/** Un aspecto a evaluar: A / AR / I / NA, crítico y hallazgos. */
function Aspecto({ it, r, cambiar }: { it: Item; r: Datos; cambiar: (r: Datos) => void }) {
  const opciones: [string, string, number | null][] = [
    ['A', 'Aceptable', it.puntos.A],
    ['AR', 'Acept. con requerim.', it.puntos.AR],
    ['I', 'Inaceptable', it.puntos.I],
    ['NA', 'No aplica', null],
  ]
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <p className="font-semibold">
        <span className="text-sky-800">{it.codigo}</span> {it.texto}
      </p>
      <p className="text-xs italic text-slate-500">({it.norma})</p>
      {it.ayuda && (
        <details className="text-sm text-slate-700">
          <summary className="min-h-11 cursor-pointer py-2 text-sky-800">¿Qué revisar?</summary>
          <p className="pb-2">{it.ayuda}</p>
        </details>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={`Calificación ${it.codigo}`}>
        {opciones.map(([k, nombre, pts]) => {
          const noPermite = k === 'AR' && pts == null
          return (
            <button
              key={k}
              type="button"
              disabled={noPermite}
              aria-pressed={r.cal === k}
              onClick={() => cambiar({ ...r, cal: k })}
              className="min-h-12 rounded-xl border border-slate-300 px-2 text-sm aria-pressed:border-sky-700 aria-pressed:bg-sky-700 aria-pressed:text-white disabled:cursor-not-allowed disabled:bg-slate-900 disabled:text-slate-500"
            >
              <span className="block font-bold">{k}{pts != null ? ` · ${String(pts).replace('.', ',')}` : ''}</span>
              <span className="block text-[0.7rem] leading-tight">{noPermite ? 'No aplica en este aspecto' : nombre}</span>
            </button>
          )
        })}
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={Boolean(r.critico)} onChange={(e) => cambiar({ ...r, critico: e.target.checked })} />
        Crítico (C): el incumplimiento afecta la inocuidad y obliga a medida sanitaria
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Hallazgos{r.cal === 'NA' && <span className="text-red-700"> * (justifica el no aplica)</span>}</span>
        <textarea rows={2} value={r.hallazgos ?? ''} onChange={(e) => cambiar({ ...r, hallazgos: e.target.value })} className={`${inp} py-2`} />
      </label>
    </li>
  )
}

/** Quien firma: datos y firma (dibujada o cargada). */
function Firmante({ titulo, p, cambiar, institucion, nota, alFirmar }: { titulo: string; p: Datos; cambiar: (p: Datos) => void; institucion?: boolean; nota?: string; alFirmar: () => void }) {
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <p className="font-semibold">{titulo}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1"><span className="text-sm">Nombre</span><input value={p.nombre ?? ''} onChange={(e) => cambiar({ ...p, nombre: e.target.value })} className={inp} /></label>
        <label className="block space-y-1"><span className="text-sm">Documento de identidad</span><input value={p.documento ?? ''} onChange={(e) => cambiar({ ...p, documento: e.target.value })} className={inp} /></label>
        <label className="block space-y-1"><span className="text-sm">Cargo</span><input value={p.cargo ?? ''} onChange={(e) => cambiar({ ...p, cargo: e.target.value })} className={inp} /></label>
        {institucion && <label className="block space-y-1"><span className="text-sm">Institución</span><input value={p.institucion ?? ''} onChange={(e) => cambiar({ ...p, institucion: e.target.value })} className={inp} /></label>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-20 w-48 place-items-center rounded-lg border border-slate-200 bg-white">
          {p.firma ? <img src={p.firma} alt={`Firma de ${p.nombre || titulo}`} className="max-h-16 max-w-44 object-contain" /> : <span className="px-2 text-center text-xs text-slate-500">{nota ?? 'Sin firma'}</span>}
        </div>
        <button type="button" onClick={alFirmar} className="min-h-11 rounded-lg border border-sky-700 px-4 font-medium text-sky-800">{p.firma ? 'Firmar de nuevo' : 'Firmar'}</button>
        {p.firma && <button type="button" onClick={() => cambiar({ ...p, firma: undefined })} className="min-h-11 px-2 text-sm underline">Quitar firma</button>}
      </div>
    </div>
  )
}

async function abrirPdf(id: number, numero: string | null) {
  const r = await fetch(`${API}/api/actas/${id}/pdf`, { headers: { authorization: `Bearer ${leerToken()}` } })
  if (!r.ok) throw new Error('No se pudo generar el PDF.')
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `${numero ?? `borrador-${id}`}.pdf`
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export default function EditorActa({ id }: { id: number }) {
  const [acta, setActa] = useState<Acta | null>(null)
  const [propia, setPropia] = useState(false)
  const [datos, setDatos] = useState<Datos>({})
  const [guardado, setGuardado] = useState<'listo' | 'pendiente' | 'guardando' | 'guardado' | 'error' | 'sinconexion' | 'rechazado'>('listo')
  const [error, setError] = useState('')
  const [firmando, setFirmando] = useState<null | { grupo: 'funcionarios' | 'establecimiento'; i: number }>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [para, setPara] = useState('')
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null)
  const ultimo = useRef<Datos | null>(null)

  // NOVEDAD:guardado-sin-pisar — sin ella se guarda como siempre
  const SEGURO = useNovedad(ID_GUARDADO)
  const leerActa = () => api<{ acta: Acta; propia: boolean }>(`/actas/${id}`)
  const ponerLeida = (d: Awaited<ReturnType<typeof leerActa>>) => {
    setActa(d.acta)
    setPropia(d.propia)
    setDatos(d.acta.datos)
    setPara(d.acta.datos.correo ?? '')
  }
  const conf = useConflictoActa({
    id,
    activo: SEGURO,
    leer: leerActa,
    aplicar: (d) => {
      ultimo.current = null
      setFirmando(null)
      setConfirmar(false)
      setGuardado('listo')
      setError('')
      ponerLeida(d)
    },
  })
  const { conflicto, setConflicto } = conf

  useEffect(() => {
    ;(SEGURO ? guardadoActa.reposo(id).then(leerActa) : leerActa())
      .then((d) => {
        if (conf.hay.current) return // NOVEDAD:guardado-sin-pisar
        void guardadoActa.cargada(id, d.acta.datos) // NOVEDAD:guardado-sin-pisar (solo memoria)
        ponerLeida(d)
      })
      .catch((e) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- no se vuelve a leer porque cambie lo aprobado
  }, [id])

  const def: Formulario | null = acta ? formulario(acta.tipo) : null
  // NOVEDAD:acta-fecha-del-dia — la fecha principal es el día en que se creó el acta
  const conFechaDelDia = useNovedad(ID_FECHA)
  const creadaEn = (acta as { creado?: string } | null)?.creado
  // el servidor la impone al guardar y al finalizar: aquí solo se muestra fija
  const fechaFija = conFechaDelDia && def && acta?.estado === 'borrador' && creadaEn && tieneFecha(def) ? diaCO(creadaEn) : ''
  const editable = Boolean(acta && acta.estado === 'borrador' && propia)

  const [motivoGuardado, setMotivoGuardado] = useState('')
  const AUTO = useNovedad('autoguardado-reintento') // NOVEDAD:autoguardado-reintento: sin ella, el guardado se queda como hoy
  const reintentoYa = useRef(false) // NOVEDAD:autoguardado-reintento: el guardado que nace de un reintento sale al instante, sin sumar la espera de 1,5 s
  const cambiar = useCallback((k: string, v: any) => {
    if (conf.quieto.current) return // NOVEDAD:guardado-sin-pisar: recargando
    setDatos((d) => {
      const n = { ...d, [k]: v }
      ultimo.current = n
      return n
    })
    setGuardado('pendiente')
  }, [conf.quieto])

  // guardado automático (1,5 s después del último cambio)
  useEffect(() => {
    if (!editable || guardado !== 'pendiente' || conflicto) return // NOVEDAD:guardado-sin-pisar
    const inmediato = AUTO && reintentoYa.current
    const t = window.setTimeout(async () => {
      reintentoYa.current = false
      const enviar = ultimo.current
      if (!enviar) return
      setGuardado('guardando')
      try {
        if (SEGURO) {
          // NOVEDAD:guardado-sin-pisar: de a uno y diciendo sobre qué versión
          const lo = fechaFija ? { ...enviar, fecha: fechaFija } : enviar
          await guardadoActa.guardar(id, lo, (bases) => api<{ acta: Acta }>(`/actas/${id}`, { method: 'PUT', body: { datos: lo, ...(bases ? { bases } : {}) } }))
        } else await guardadoActa.anotar(id, fechaFija ? { ...enviar, fecha: fechaFija } : enviar, (async () => await api(`/actas/${id}`, { method: 'PUT', body: { datos: enviar } }))()) // NOVEDAD:guardado-sin-pisar: mismo envío, anotado en memoria
        setGuardado(ultimo.current === enviar ? 'guardado' : 'pendiente')
      } catch (e) {
        // NOVEDAD:guardado-sin-pisar
        if ((e as { code?: string }).code === ACTA_CAMBIO) {
          setConflicto(true)
          return setGuardado('rechazado')
        }
        if (!AUTO) return setGuardado('error')
        // NOVEDAD:autoguardado-reintento: sin respuesta o servidor caído → reintenta solo; el servidor dijo que no → motivo real, sin reintento a ciegas
        if (ultimo.current !== enviar) return setGuardado('pendiente') // se siguió escribiendo: se guarda la última versión
        if (clasificarFallo(e) === 'conexion') return setGuardado('sinconexion')
        setMotivoGuardado(motivoRechazo(e))
        setGuardado('rechazado')
      }
    }, inmediato ? 0 : 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lo demás se lee al momento de guardar
  }, [datos, guardado, editable, id, AUTO, conflicto, SEGURO])
  useReintentoAutoguardado(AUTO, guardado, () => { reintentoYa.current = true; setGuardado('pendiente') }) // NOVEDAD:autoguardado-reintento
  const salida = useAvisoAlSalir({ conflicto: SEGURO && conflicto, guardado }) // NOVEDAD:guardado-sin-pisar

  const cal = useMemo(() => (def?.familia === 'inspeccion' ? calificar(def, datos.respuestas) : null), [def, datos.respuestas])

  if (error && !acta) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>
  if (!acta || !def) return <p className="text-slate-500">Cargando el acta…</p>

  const firmas = datos.firmas ?? { funcionarios: [], establecimiento: [] }
  const ponerFirmante = (grupo: 'funcionarios' | 'establecimiento', i: number, p: Datos) => {
    const lista = [...(firmas[grupo] ?? [])]
    lista[i] = p
    cambiar('firmas', { ...firmas, [grupo]: lista })
  }
  const respuesta = (codigo: string) => datos.respuestas?.[codigo] ?? {}
  const ponerRespuesta = (codigo: string, r: Datos) => cambiar('respuestas', { ...(datos.respuestas ?? {}), [codigo]: r })

  const finalizar = async () => {
    setConfirmar(false)
    if (conf.quieto.current || conflicto) return // NOVEDAD:guardado-sin-pisar
    setOcupado('Finalizando…')
    setError('')
    try {
      const sobre = (bases: string[] | null) => api<{ acta: Acta }>(`/actas/${id}/finalizar`, { method: 'POST', body: { datos, ...(bases ? { bases } : {}) } })
      const { acta: final } = await (SEGURO ? guardadoActa.guardar(id, datos, sobre) : sobre(null)) // NOVEDAD:guardado-sin-pisar
      setActa(final)
      setDatos(final.datos)
      setPara(final.datos.correo ?? '')
      setGuardado('listo')
      setAviso({ ok: true, t: `Acta finalizada con el número ${final.numero}.` })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      if ((e as { code?: string }).code === ACTA_CAMBIO) return setConflicto(true) // NOVEDAD:guardado-sin-pisar
      setError((e as Error).message)
    } finally {
      setOcupado('')
    }
  }
  const enviarCorreo = async () => {
    setOcupado('Enviando…')
    setAviso(null)
    try {
      await api(`/actas/${id}/enviar`, { method: 'POST', body: { para } })
      const d = await api<{ acta: Acta }>(`/actas/${id}`)
      setActa(d.acta)
      setAviso({ ok: true, t: `Acta enviada a ${para}.` })
    } catch (e) {
      setAviso({ ok: false, t: (e as Error).message })
    } finally {
      setOcupado('')
    }
  }
  const verPdf = async () => {
    setAviso(null)
    try {
      await abrirPdf(id, acta.numero)
    } catch (e) {
      setAviso({ ok: false, t: (e as Error).message })
    }
  }

  return (
    <div ref={conf.raiz} className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center gap-3">
        <a href="#/actas" className="min-h-11 py-2 text-sm text-sky-800 underline">← Actas</a>
        {editable && <span data-guia={AUTO ? 'acta-autoguardado' : undefined} className={`ml-auto text-xs ${guardado === 'rechazado' ? 'font-semibold text-red-700' : 'text-slate-500'}`} aria-live="polite">{conflicto ? SIN_GUARDAR_CAMBIO : AUTO && (guardado === 'sinconexion' || guardado === 'rechazado') ? textoGuardado(guardado, motivoGuardado) : guardado === 'guardando' ? 'Guardando…' : guardado === 'guardado' ? 'Guardado ✓' : guardado === 'error' ? 'Sin conexión: se guardará al volver' : guardado === 'pendiente' ? 'Cambios sin guardar…' : ''}</span>}
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-800">{acta.estado === 'finalizada' ? 'Acta finalizada' : 'Borrador'}</p>
        <h2 className="text-xl font-bold sm:text-2xl">{acta.numero ?? def.corto}</h2>
        <p className="text-sm text-slate-600">{def.titulo}</p>
      </div>

      {conflicto && <ConflictoActa estado={conf.recarga} alRecargar={conf.recargar} alSeguir={conf.seguir} />}
      {salida.destino !== null && <SalirSinGuardar alSeguir={salida.seguir} alSalir={salida.salir} />}

      {aviso && <p role="status" className={`rounded-xl p-3 text-sm ${aviso.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{aviso.t}</p>}

      {acta.estado === 'finalizada' && (
        <section className="space-y-3 rounded-2xl border border-green-200 bg-green-50 p-4">
          <p className="font-semibold text-green-900">Número {acta.numero} · {acta.finalizadoEn ? fechaCO(acta.finalizadoEn) : ''}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={verPdf} className="min-h-11 rounded-xl bg-sky-700 px-4 font-semibold text-white">Descargar PDF</button>
          </div>
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Enviar al correo del establecimiento</span>
              <input type="email" value={para} onChange={(e) => setPara(e.target.value)} className={inp} />
            </label>
            <button type="button" disabled={Boolean(ocupado)} onClick={enviarCorreo} className="min-h-11 rounded-xl border border-sky-700 bg-white px-4 font-semibold text-sky-800 disabled:opacity-60">Enviar el acta con el PDF</button>
            {acta.envios.length > 0 && (
              <ul className="text-sm text-slate-700">
                {acta.envios.map((e, i) => <li key={i}>Enviada a {e.para} · {fechaCO(e.en)}</li>)}
              </ul>
            )}
          </div>
        </section>
      )}

      <fieldset disabled={!editable} className="space-y-4">
        {def.familia === 'diligencia' &&
          def.secciones!.map((s) => (
            <Tarjeta key={s.titulo} titulo={s.titulo}>
              <div className="grid gap-3 sm:grid-cols-2">
                {s.campos.map((c) => (c.id === 'fecha' && fechaFija ? <CampoFechaFija key={c.id} guia="acta-fecha" etiqueta={c.etiqueta} valor={fechaFija} /> : <CampoForm key={c.id} c={c} valor={datos[c.id]} cambiar={(v) => cambiar(c.id, v)} />))}
              </div>
            </Tarjeta>
          ))}

        {def.familia === 'inspeccion' && (
          <>
            <Tarjeta titulo="Datos de la visita">
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoForm c={{ id: 'ciudad', etiqueta: 'Ciudad', tipo: 'texto', obligatorio: true }} valor={datos.ciudad} cambiar={(v) => cambiar('ciudad', v)} />
                {fechaFija ? <CampoFechaFija guia="acta-fecha" etiqueta="Fecha" valor={fechaFija} /> : <CampoForm c={{ id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true }} valor={datos.fecha} cambiar={(v) => cambiar('fecha', v)} />}
                <CampoForm c={{ id: 'entidad', etiqueta: 'Entidad territorial de salud', tipo: 'texto' }} valor={datos.entidad} cambiar={(v) => cambiar('entidad', v)} />
                {def.tipos?.length ? (
                  <CampoForm c={{ id: 'tipo', etiqueta: 'Tipo de establecimiento', tipo: 'opcion', opciones: [...def.tipos, 'Otro'], obligatorio: true }} valor={datos.tipo} cambiar={(v) => cambiar('tipo', v)} />
                ) : null}
                {datos.tipo === 'Otro' && <CampoForm c={{ id: 'tipoCual', etiqueta: 'Cuál', tipo: 'texto' }} valor={datos.tipoCual} cambiar={(v) => cambiar('tipoCual', v)} />}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Identificación del establecimiento">
              <div className="grid gap-3 sm:grid-cols-2">
                {IDENTIFICACION.filter((c) => !c.si || Object.entries(c.si).every(([k, v]) => datos[k] === v)).map((c) => (
                  <CampoForm key={c.id} c={c} valor={datos[c.id]} cambiar={(v) => cambiar(c.id, v)} />
                ))}
              </div>
            </Tarjeta>
            <Tarjeta titulo="Concepto sanitario de la última visita">
              <div className="grid gap-3 sm:grid-cols-3">
                <CampoForm c={{ id: 'ultimaFecha', etiqueta: 'Fecha de la última inspección', tipo: 'fecha' }} valor={datos.ultimaFecha} cambiar={(v) => cambiar('ultimaFecha', v)} />
                <CampoForm c={{ id: 'ultimoConcepto', etiqueta: 'Concepto', tipo: 'opcion', opciones: CONCEPTOS_ULTIMA }} valor={datos.ultimoConcepto} cambiar={(v) => cambiar('ultimoConcepto', v)} />
                <CampoForm c={{ id: 'ultimoPorcentaje', etiqueta: '% de cumplimiento', tipo: 'numero' }} valor={datos.ultimoPorcentaje} cambiar={(v) => cambiar('ultimoPorcentaje', v)} />
              </div>
            </Tarjeta>
            <Tarjeta titulo="Motivo de la visita *">
              <div className="grid gap-2 sm:grid-cols-2">
                {MOTIVOS.map((m) => (
                  <label key={m} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-sm">
                    <input type="radio" name="motivo" className="size-5" checked={datos.motivo === m} onChange={() => cambiar('motivo', m)} />
                    {m}
                  </label>
                ))}
              </div>
              {datos.motivo === 'OTRO' && <CampoForm c={{ id: 'motivoOtro', etiqueta: 'Especifique', tipo: 'texto' }} valor={datos.motivoOtro} cambiar={(v) => cambiar('motivoOtro', v)} />}
            </Tarjeta>

            {cal && (
              <div className="sticky top-16 z-[900] flex flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-3 shadow-md ring-1 ring-black/5 backdrop-blur md:top-4">
                <span className="text-sm">Cumplimiento</span>
                <span className="text-xl font-extrabold">{String(cal.porcentaje).replace('.', ',')} %</span>
                <span className={`rounded-md px-2 py-1 text-xs font-bold ${COLOR_CONCEPTO[cal.concepto] ?? ''}`}>{cal.concepto}</span>
                {cal.sinCalificar > 0 && <span className="text-xs text-slate-600">{cal.sinCalificar} sin calificar</span>}
                {cal.criticoInaceptable && <span className="basis-full text-xs text-red-800">Hay un aspecto crítico inaceptable: el concepto es DESFAVORABLE y corresponde aplicar medida sanitaria.</span>}
              </div>
            )}
            {def.bloques.map((b, bi) => (
              <Tarjeta key={b.codigo} titulo={`${b.codigo}. ${b.titulo} · ${String(cal?.bloques[bi]?.obtenido ?? 0).replace('.', ',')} de ${b.peso}`}>
                <ul className="divide-y divide-slate-100">
                  {b.items.map((it) => <Aspecto key={it.codigo} it={it} r={respuesta(it.codigo)} cambiar={(r) => ponerRespuesta(it.codigo, r)} />)}
                </ul>
              </Tarjeta>
            ))}
            <Tarjeta titulo="Muestras tomadas">
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoForm c={{ id: 'muestrasTotal', etiqueta: 'Número total de muestras tomadas', tipo: 'numero' }} valor={datos.muestrasTotal} cambiar={(v) => cambiar('muestrasTotal', v)} />
                <CampoForm c={{ id: 'muestrasActa', etiqueta: 'Número del acta de toma de muestras', tipo: 'texto' }} valor={datos.muestrasActa} cambiar={(v) => cambiar('muestrasActa', v)} />
              </div>
            </Tarjeta>
            <Tarjeta titulo="Requerimientos sanitarios">
              <p className="text-sm text-slate-700">{REQUERIMIENTO_FIJO}</p>
              <CampoForm c={{ id: 'requerimientos', etiqueta: 'Requerimientos adicionales', tipo: 'parrafo' }} valor={datos.requerimientos} cambiar={(v) => cambiar('requerimientos', v)} />
            </Tarjeta>
            <Tarjeta titulo="Aplicación de medida sanitaria de seguridad">
              <CampoForm c={{ id: 'medida', etiqueta: '¿Se aplica medida sanitaria?', tipo: 'sino', obligatorio: true }} valor={datos.medida} cambiar={(v) => cambiar('medida', v)} />
              {datos.medida === 'SI' && <CampoForm c={{ id: 'medidaCual', etiqueta: 'Cuál', tipo: 'texto' }} valor={datos.medidaCual} cambiar={(v) => cambiar('medidaCual', v)} />}
            </Tarjeta>
            <Tarjeta titulo="Observaciones">
              <div className="grid gap-3">
                <CampoForm c={{ id: 'observacionesAutoridad', etiqueta: 'Por parte de la autoridad sanitaria', tipo: 'parrafo' }} valor={datos.observacionesAutoridad} cambiar={(v) => cambiar('observacionesAutoridad', v)} />
                <CampoForm c={{ id: 'observacionesEstablecimiento', etiqueta: 'Por parte del establecimiento', tipo: 'parrafo' }} valor={datos.observacionesEstablecimiento} cambiar={(v) => cambiar('observacionesEstablecimiento', v)} />
              </div>
            </Tarjeta>
          </>
        )}

        <Tarjeta titulo="Firmas" guia="acta-firmas">
          <p className="text-sm font-semibold text-slate-700">{def.familia === 'inspeccion' ? 'Por parte de los funcionarios que realizan la visita' : 'Por la Entidad Territorial'}</p>
          {[0, 1].map((i) => (
            <Firmante
              key={`f${i}`}
              titulo={i === 0 ? 'Funcionario (tú)' : 'Segundo funcionario (opcional)'}
              p={firmas.funcionarios?.[i] ?? {}}
              institucion={def.familia === 'inspeccion'}
              nota={i === 0 ? 'Al finalizar se pone tu firma guardada (Ajustes → Mi firma)' : undefined}
              cambiar={(p) => ponerFirmante('funcionarios', i, p)}
              alFirmar={() => setFirmando({ grupo: 'funcionarios', i })}
            />
          ))}
          <p className="pt-2 text-sm font-semibold text-slate-700">{def.familia === 'inspeccion' ? 'Por parte del establecimiento' : 'Responsable del establecimiento'}</p>
          {[0, 1].map((i) => (
            <Firmante
              key={`e${i}`}
              titulo={i === 0 ? 'Quien atiende la visita *' : 'Segunda persona (opcional)'}
              p={firmas.establecimiento?.[i] ?? {}}
              cambiar={(p) => ponerFirmante('establecimiento', i, p)}
              alFirmar={() => setFirmando({ grupo: 'establecimiento', i })}
            />
          ))}
        </Tarjeta>
      </fieldset>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {editable && (
        <div className="pb-safe fixed inset-x-0 bottom-[4.5rem] z-[950] border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:bottom-0 md:left-72">
          <div className="mx-auto flex max-w-6xl flex-wrap justify-end gap-2">
            <button type="button" onClick={verPdf} className="min-h-12 rounded-xl border border-slate-300 px-4 font-medium">Ver PDF</button>
            <button type="button" disabled={Boolean(ocupado) || conflicto} onClick={() => setConfirmar(true)} className="min-h-12 rounded-xl bg-sky-700 px-5 font-bold text-white disabled:opacity-60">Finalizar acta</button>
          </div>
        </div>
      )}

      {confirmar && (
        <div role="dialog" aria-modal="true" aria-label="Finalizar acta" className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-bold">¿Finalizar el acta?</h3>
            <p className="text-sm text-slate-700">Se le asigna el siguiente número de tu componente y ya no se podrá cambiar. Revisa que todo esté bien.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmar(false)} className="min-h-12 rounded-xl border border-slate-300">Revisar</button>
              <button type="button" onClick={finalizar} className="min-h-12 rounded-xl bg-sky-700 font-bold text-white">Finalizar</button>
            </div>
          </div>
        </div>
      )}
      {ocupado && (
        <div role="status" className="fixed inset-0 z-[1300] grid place-items-center bg-black/30">
          <p className="rounded-xl bg-white px-5 py-3 font-semibold shadow-xl">{ocupado}</p>
        </div>
      )}
      {firmando && (
        <PanelFirma
          titulo="Firma"
          alCerrar={() => setFirmando(null)}
          alGuardar={(png) => {
            const lista = firmas[firmando.grupo] ?? []
            ponerFirmante(firmando.grupo, firmando.i, { ...(lista[firmando.i] ?? {}), firma: png })
            setFirmando(null)
          }}
        />
      )}
    </div>
  )
}
