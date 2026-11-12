import { useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { CUENTA, pesos } from '../../lib/contratos/formato.ts'

// NOVEDAD:contratos-carga — ficha del contrato, solo lectura.
type Ficha = Record<string, string | number | null | string[]>
// NOVEDAD:contratos-actas-inicio — con la novedad la respuesta trae además fechas, supervisor, cronograma y garantías; sin ella la ficha queda idéntica
interface Pago { item: number; fecha: string; descripcion: string; desde: string; hasta: string; valor: number }
interface Garantia { aseguradora: string; numeroPoliza: string; amparo: string; valorAsegurado: number | null; vigenciaDesde: string; vigenciaHasta: string }
interface Detalle { id: number; numeroContrato: string; componente: string | null; usuario: string | null; cuenta: string; cargadoPor: string | null; creado: string; ficha: Ficha; fechas?: { suscripcion: string | null; inicio: string | null; fin: string | null }; supervisor?: { nombre: string; identificacion?: string; fechaDesignacion?: string } | null; cronograma?: Pago[]; garantias?: Garantia[] }
const fecha = (f: string | null | undefined) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—')
/** El valor asegurado viene en centavos. */
const pesosCentavos = (c: number | null | undefined) => (typeof c === 'number' ? pesos(Math.round(c / 100)) : '—')

const GRUPOS: { titulo: string; campos: [string, string][] }[] = [
  { titulo: 'Contrato', campos: [['numeroContrato', 'Número del contrato'], ['numeroProceso', 'Número del proceso'], ['vigencia', 'Vigencia'], ['modalidad', 'Modalidad'], ['justificacion', 'Justificación'], ['tipo', 'Tipo'], ['entidad', 'Entidad'], ['nit', 'NIT']] },
  { titulo: 'Persona contratista', campos: [['tipoDocumento', 'Tipo de documento'], ['numeroDocumento', 'Documento'], ['lugarExpedicion', 'Lugar de expedición'], ['direccion', 'Dirección'], ['ciudad', 'Ciudad'], ['telefono', 'Teléfono'], ['correo', 'Correo'], ['usuarioSecop', 'Usuario de SECOP']] },
  { titulo: 'Objeto y lugar', campos: [['objeto', 'Objeto'], ['areaConocimiento', 'Área del conocimiento'], ['nucleoBasico', 'Núcleo básico'], ['componenteTexto', 'Componente según el contrato'], ['lugarEjecucion', 'Lugar de ejecución']] },
  { titulo: 'CDP y rubro', campos: [['cdpNumero', 'Número del CDP'], ['cdpFecha', 'Fecha del CDP'], ['rubro', 'Rubro'], ['concepto', 'Concepto'], ['formaPago', 'Forma de pago']] },
]

export default function FichaContrato({ id }: { id: number }) {
  const [d, setD] = useState<Detalle | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api<{ contrato: Detalle }>(`/contratos/${id}`).then((r) => setD(r.contrato)).catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo cargar la ficha.'))
  }, [id])
  const f = d?.ficha ?? {}
  const meses = Number(f.plazoMeses) || 0
  const dias = Number(f.plazoDias) || 0
  const plazo = [meses ? `${meses} mes${meses === 1 ? '' : 'es'}` : '', dias ? `${dias} día${dias === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ') || '—'
  const obligaciones = Array.isArray(f.obligaciones) ? f.obligaciones : []
  return (
    <div className="space-y-4">
      <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center text-sky-800 underline">← Contratos</a>
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}
      {!d && !error ? <p className="text-slate-500">Cargando…</p> : null}
      {d ? (
        <>
          <h2 className="text-xl font-bold break-words sm:text-2xl">Contrato {d.numeroContrato} · {`${f.nombres ?? ''} ${f.apellidos ?? ''}`.trim()}</h2>
          <dl className="grid gap-2 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5 sm:grid-cols-2">
            <div><dt className="text-slate-500">Componente</dt><dd>{d.componente ?? 'Sin componente'}</dd></div>
            <div><dt className="text-slate-500">Cuenta</dt><dd>{CUENTA[d.cuenta] ?? d.cuenta}{d.usuario ? ` · usuario ${d.usuario}` : ''}</dd></div>
            <div><dt className="text-slate-500">Plazo</dt><dd>{plazo}</dd></div>
            <div><dt className="text-slate-500">Valor total</dt><dd>{pesos(f.valorTotal as number | null)}</dd></div>
            <div><dt className="text-slate-500">Mensualidad</dt><dd>{pesos(f.mensualidad as number | null)}</dd></div>
            <div><dt className="text-slate-500">Cargado por</dt><dd>{d.cargadoPor ?? '—'}</dd></div>
            {d.fechas ? <><div><dt className="text-slate-500">Inicio</dt><dd>{fecha(d.fechas.inicio)}</dd></div><div><dt className="text-slate-500">Fin</dt><dd>{fecha(d.fechas.fin)}</dd></div></> : null}
            {d.fechas ? <div><dt className="text-slate-500">Supervisor actual</dt><dd className="break-words">{d.supervisor?.nombre ?? 'Sin supervisor registrado'}</dd></div> : null}
          </dl>
          {GRUPOS.map((g) => (
            <section key={g.titulo} className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">{g.titulo}</h3>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {g.campos.filter(([k]) => f[k] !== undefined && f[k] !== '' && f[k] !== null).map(([k, r]) => (
                  <div key={k} className={k === 'objeto' ? 'sm:col-span-2' : ''}><dt className="text-slate-500">{r}</dt><dd className="break-words">{String(f[k])}</dd></div>
                ))}
              </dl>
            </section>
          ))}
          <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <h3 className="font-bold">Obligaciones</h3>
            {obligaciones.length ? <ol className="list-decimal space-y-1 pl-5 text-sm">{obligaciones.map((o, i) => <li key={i} className="break-words">{o}</li>)}</ol> : <p className="text-sm text-slate-600">Sin obligaciones registradas.</p>}
          </section>
          {d.cronograma ? (
            <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">Cronograma de pagos</h3>
              {d.cronograma.length ? (
                <ul className="space-y-2">
                  {d.cronograma.map((p) => (
                    <li key={p.item} className="rounded-xl border border-slate-200 p-3 text-sm">
                      <p className="font-semibold">Pago {p.item} · {pesos(p.valor)}</p>
                      <p className="text-slate-600">Periodo {fecha(p.desde)} al {fecha(p.hasta)} · fecha de pago {fecha(p.fecha)}</p>
                      {p.descripcion ? <p className="break-words text-slate-600">{p.descripcion}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-600">Todavía no hay acta de inicio cargada: el cronograma aparece con ella.</p>}
            </section>
          ) : null}
          {d.garantias?.length ? (
            <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">Garantías</h3>
              <ul className="space-y-2">
                {d.garantias.map((g, i) => (
                  <li key={i} className="rounded-xl border border-slate-200 p-3 text-sm">
                    <p className="font-semibold break-words">{g.aseguradora || 'Aseguradora sin nombre'} · póliza {g.numeroPoliza || '—'}</p>
                    <p className="break-words text-slate-600">{g.amparo || 'Sin amparo'} · {pesosCentavos(g.valorAsegurado)}</p>
                    <p className="text-slate-600">Vigente del {fecha(g.vigenciaDesde)} al {fecha(g.vigenciaHasta)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
