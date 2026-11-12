import { useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { CUENTA, pesos } from '../../lib/contratos/formato.ts'

// NOVEDAD:contratos-carga — ficha del contrato, solo lectura.
type Ficha = Record<string, string | number | null | string[]>
interface Detalle { id: number; numeroContrato: string; componente: string | null; usuario: string | null; cuenta: string; cargadoPor: string | null; creado: string; ficha: Ficha }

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
        </>
      ) : null}
    </div>
  )
}
