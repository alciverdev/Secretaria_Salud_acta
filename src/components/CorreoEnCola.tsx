import { useState } from 'react'
import { formulario } from '../../shared/formularios/index.js'
import { PENDIENTE_NUMERO } from '../../shared/sinSenalActas.js'
import { CANCELAR, EN_COLA, EN_COLA_SIN_NUMERO, PUDO_SALIR, SOLO_CON_TU_SESION, paraDe, type CorreoPendiente } from '../../shared/sinSenalCorreo.js'
import { correos, enviarCola, useCorreos, useVersionCorreos } from '../lib/colaCorreo.ts'
import { useSesion } from '../lib/sesion.tsx'
import { useRuta } from '../lib/ruta.ts'
import { NotaFotosDelActa } from './FotosEnCola.tsx' // NOVEDAD:sin-senal-fotos

// NOVEDAD:sin-senal-correo — los correos de actas que esperan en este celular (solo los de la cuenta que entró): en el acta, en la lista de
// Actas y en el aviso de arriba.

const boton = 'min-h-[44px] min-w-[44px] rounded-lg border px-3 text-sm font-semibold disabled:opacity-60'
const nombreActa = (x: { numero: string | null; tipo: string }) => `${x.numero ?? PENDIENTE_NUMERO}${formulario(x.tipo) ? ` · ${formulario(x.tipo)!.corto}` : ''}`
const hrefActa = (x: CorreoPendiente) => (x.actaId ? `#/actas/${x.actaId}` : `#/actas/local-${x.local}`)

/** Un correo en cola con su estado y lo que se puede hacer. `enActa`: ya se está dentro del acta. */
export function TarjetaCorreo({ item, enActa = false }: { item: CorreoPendiente; enActa?: boolean }) {
  useVersionCorreos()
  const [aviso, setAviso] = useState('')
  const saliendo = correos.estaEnviando(item.clave)
  const enCola = item.estado === 'cola'
  const faltan = [...paraDe(item, 'pendiente'), ...paraDe(item, 'dudoso'), ...item.destinos.filter((d) => d.estado === 'no').map((d) => d.para)]
  const yaSalio = paraDe(item, 'enviado')

  const enviar = async () => {
    setAviso('')
    if (!enCola && !(await correos.reintentar(item.cuenta, item.clave))) return
    if ((await enviarCola(item.clave)) === 'conexion') setAviso('Todavía no hay señal: sale solo cuando vuelva.')
  }
  const quitar = async () => {
    if (!(await correos.cancelar(item.cuenta, item.clave))) setAviso('Está saliendo en este momento: ya no se puede cancelar.')
  }

  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-3 text-sm text-slate-900">
      {!enActa && <p className="break-words font-semibold">{nombreActa(item)}</p>}
      <p className="break-words">Correo para {faltan.join(', ')}</p>
      {yaSalio.length > 0 && <p className="break-words text-green-900">Ya salió a {yaSalio.join(', ')}.</p>}
      {enCola ? (
        <p role="status" className="break-words font-semibold text-amber-900">{saliendo ? 'Enviando…' : item.local ? EN_COLA_SIN_NUMERO : EN_COLA}</p>
      ) : (
        <p role="alert" className="break-words text-red-800"><strong>{item.estado === 'dudoso' ? 'Hay que revisarlo:' : 'No salió:'}</strong> {item.motivo}</p>
      )}
      {enCola && !saliendo && item.motivo && <p className="break-words text-slate-600">Último intento: {item.motivo}</p>}
      {enCola && !saliendo && item.sinRespuesta && <p className="text-slate-600">{PUDO_SALIR}</p>}
      {enActa && <p className="text-slate-600">{SOLO_CON_TU_SESION}</p>}
      <NotaFotosDelActa actaId={item.actaId} local={item.local} />{/* NOVEDAD:sin-senal-fotos */}
      <p role="status" className="empty:hidden">{aviso}</p>
      <div className="flex flex-wrap gap-2">
        {!enActa && <a href={hrefActa(item)} className={`${boton} inline-flex items-center border-sky-700 text-sky-800`}>Abrir acta</a>}
        <button type="button" disabled={saliendo} onClick={() => void enviar()} className={`${boton} border-sky-700 bg-sky-700 text-white`}>{item.estado === 'dudoso' ? 'Enviar otra vez' : enCola ? 'Enviar ahora' : 'Reintentar'}</button>
        <button type="button" disabled={saliendo} onClick={() => void quitar()} className={`${boton} border-red-300 text-red-800`}>{enCola ? CANCELAR : 'Quitar'}</button>
      </div>
    </div>
  )
}

/** En Actas: todo lo que hay en cola, para que no se olvide. */
export function CorreosEnCola({ cuenta }: { cuenta: number }) {
  const items = useCorreos(cuenta)
  return (
    <section data-guia="correos-cola" data-vacio={items && !items.length ? '' : undefined} data-cargando={items ? undefined : ''} aria-label="Correos en cola" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
      <h3 className="font-bold">Correos en cola{items?.length ? ` (${items.length})` : ''}</h3>
      {items && !items.length && <p className="text-sm">No hay correos en cola. Si envías un acta sin señal, espera aquí hasta que salga.</p>}
      {Boolean(items?.length) && <p className="text-sm">{SOLO_CON_TU_SESION}</p>}
      <ul className="space-y-2">
        {items?.map((x) => (
          <li key={x.clave}>
            <TarjetaCorreo item={x} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Arriba en cualquier pantalla: cuántos esperan o no salieron, y (flotando) los que acaban de salir. */
export function AvisoCorreos({ className = '' }: { className?: string }) {
  const cuenta = useSesion().usuario?.id ?? null
  const items = useCorreos(cuenta)
  const ruta = useRuta()
  if (cuenta === null) return null
  const esperan = items?.filter((x) => x.estado === 'cola').length ?? 0
  const revisar = (items?.length ?? 0) - esperan
  const salidos = correos.salidos(cuenta)
  return (
    <>
      {Boolean(items?.length) && ruta !== '/actas' && (
        <p className={`flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 ${className}`}>
          <span className="min-w-0 grow break-words">
            {esperan > 0 && <strong>{esperan === 1 ? '1 correo en cola. ' : `${esperan} correos en cola. `}</strong>}
            {revisar > 0 && <strong className="text-red-800">{revisar === 1 ? '1 correo no salió: revísalo.' : `${revisar} correos no salieron: revísalos.`}</strong>}
          </span>
          <a href="#/actas" className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-lg border border-amber-700 bg-white px-3 font-semibold">Ver en Actas</a>
        </p>
      )}
      <div role="status" aria-live="polite" className="fixed inset-x-3 bottom-28 z-[1250] mx-auto max-w-md space-y-2">
        {salidos.map((s) => (
          <div key={s.clave} className="flex flex-wrap items-center gap-2 rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-900 shadow-xl">
            <p className="min-w-0 grow basis-48 break-words"><strong>Salió el correo del acta {s.numero ?? ''}</strong> para {s.para.join(', ')}.</p>
            <button type="button" onClick={() => correos.entendido(s.clave)} className="min-h-[44px] min-w-[44px] rounded-lg border border-green-800 bg-white px-3 font-semibold">Entendido</button>
          </div>
        ))}
      </div>
    </>
  )
}
