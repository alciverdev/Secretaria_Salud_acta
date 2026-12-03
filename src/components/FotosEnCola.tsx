import { useEffect, useState } from 'react'
import { formulario } from '../../shared/formularios/index.js'
import { PENDIENTE_NUMERO } from '../../shared/sinSenalActas.js'
import { EN_COLA, NO_SE_LEEN, NO_SE_RECUPERA, PRIMERO_EL_ACTA, PUDO_LLEGAR, SIN_LAS_FOTOS, SOLO_CON_TU_SESION, cuantasFotos, esDeActa, type FotoPendiente } from '../../shared/sinSenalFotos.js'
import { fechaCorta } from '../lib/evidencias.ts'
import { fotos, subirFotos, useFotos, useFotosEnCola, useLecturaFotos, useVersionFotos } from '../lib/colaFotos.ts'
import { useSesion } from '../lib/sesion.tsx'
import { useRuta } from '../lib/ruta.ts'
import ConfirmarBorrar from './ConfirmarBorrar.tsx'

// NOVEDAD:sin-senal-fotos — las fotos de evidencia que esperan en este celular (solo las de la cuenta que entró): en el acta, en la
// lista de Actas y en el aviso de arriba.

const boton = 'min-h-[44px] min-w-[44px] rounded-lg border px-3 text-sm font-semibold disabled:opacity-60'
const nombreActa = (x: FotoPendiente) => `${x.numero ?? PENDIENTE_NUMERO}${formulario(x.tipo) ? ` · ${formulario(x.tipo)!.corto}` : ''}`
const hrefActa = (x: FotoPendiente) => (x.local ? `#/actas/local-${x.local}` : `#/actas/${x.actaId}`)

function MiniaturaEnCola({ item, alt }: { item: FotoPendiente; alt: string }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let vivo = true
    let url = ''
    fotos
      .imagen(item.cuenta, item.clave)
      .then((b) => {
        if (!vivo) return
        if (!b) return setError(true)
        url = URL.createObjectURL(b)
        setSrc(url)
      })
      .catch(() => vivo && setError(true))
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [item.cuenta, item.clave])
  const caja = 'aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100'
  if (!src) return <div className={`${caja} grid place-items-center p-1 text-center text-xs text-slate-500`}>{error ? 'No se pudo abrir' : 'Cargando…'}</div>
  return <img src={src} alt={alt} className={`${caja} object-contain`} />
}

/** Una foto en cola con su estado y lo que se puede hacer. `enActa`: ya se está dentro del acta. */
export function TarjetaFoto({ item, enActa = false }: { item: FotoPendiente; enActa?: boolean }) {
  useVersionFotos()
  const [borrar, setBorrar] = useState<0 | 1 | 2>(0)
  const subiendo = fotos.estaSubiendo(item.clave)
  const enCola = item.estado === 'cola'
  const alt = `Foto en cola del acta ${item.numero ?? PENDIENTE_NUMERO}, tomada el ${fechaCorta(item.tomada)}`

  const subir = async () => {
    if (!enCola && !(await fotos.reintentar(item.cuenta, item.clave))) return
    await subirFotos(item.clave)
  }
  const quitar = async () => {
    setBorrar(0)
    await fotos.quitar(item.cuenta, item.clave)
  }

  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-3 text-sm text-slate-900">
      <div className="flex gap-3">
        <MiniaturaEnCola item={item} alt={alt} />
        <div className="min-w-0 space-y-1">
          {!enActa && <p className="break-words font-semibold">{nombreActa(item)}</p>}
          <p className="break-words text-slate-600">Tomada el {fechaCorta(item.tomada)}</p>
        </div>
      </div>
      {/* el estado va debajo, a todo el ancho: junto a la miniatura quedaba en muchas líneas */}
      {enCola ? (
        <p role="status" className="break-words font-semibold text-amber-900">{subiendo ? 'Subiendo…' : EN_COLA}</p>
      ) : (
        <p role="alert" className="break-words text-red-800"><strong>No subió:</strong> {item.motivo}</p>
      )}
      {enCola && !subiendo && item.local && <p className="text-slate-600">{PRIMERO_EL_ACTA}</p>}
      {enCola && !subiendo && item.red && <p className="text-slate-600">En el último intento no hubo señal.</p>}
      {enCola && !subiendo && item.motivo && <p className="break-words text-slate-600">Último intento: {item.motivo}</p>}
      <div className="flex flex-wrap gap-2">
        {!enActa && <a href={hrefActa(item)} className={`${boton} inline-flex items-center border-sky-700 text-sky-800`}>Abrir acta</a>}
        <button type="button" disabled={subiendo} onClick={() => void subir()} className={`${boton} border-sky-700 bg-sky-700 text-white`}>{enCola ? 'Subir ahora' : 'Reintentar'}</button>
        <button type="button" disabled={subiendo} onClick={() => setBorrar(1)} className={`${boton} border-red-300 text-red-800`}>Quitar</button>
      </div>
      {borrar !== 0 && !subiendo && (
        <ConfirmarBorrar
          paso={borrar}
          nombre="la foto"
          textos={{
            titulo: ['¿Quitar esta foto del celular?', 'Última confirmación'],
            texto: [`${NO_SE_RECUPERA}${item.sinRespuesta ? PUDO_LLEGAR : ''}`, 'Se pierde esta foto de la visita. No se puede deshacer.'],
            boton: ['Sí, quitar', 'Quitar para siempre'],
          }}
          alSeguir={() => (borrar === 1 ? setBorrar(2) : void quitar())}
          alCancelar={() => setBorrar(0)}
        />
      )}
    </div>
  )
}

/** En Actas: todas las fotos que esperan, para que no se olviden. */
export function FotosPendientes({ cuenta }: { cuenta: number }) {
  const { items, fallo } = useLecturaFotos(cuenta)
  return (
    <section data-guia="fotos-cola" data-vacio={items && !items.length ? '' : undefined} data-cargando={items || fallo ? undefined : ''} aria-label="Fotos en cola" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
      <h3 className="font-bold">Fotos en cola{items?.length ? ` (${items.length})` : ''}</h3>
      {fallo && <p role="alert" className="text-sm font-semibold text-red-800">{NO_SE_LEEN}</p>}
      {items && !items.length && <p className="text-sm">No hay fotos en cola. Las que tomes sin señal esperan aquí hasta que suban.</p>}
      {Boolean(items?.length) && <p className="text-sm">{SOLO_CON_TU_SESION}</p>}
      <ul className="space-y-2">
        {items?.map((x) => (
          <li key={x.clave}>
            <TarjetaFoto item={x} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Junto a un correo en cola: dice si esa acta tiene fotos que aún no suben. */
export function NotaFotosDelActa({ actaId, local }: { actaId: number | null; local: string | null }) {
  return useFotosEnCola() ? <Nota actaId={actaId} local={local} /> : null
}
function Nota({ actaId, local }: { actaId: number | null; local: string | null }) {
  const items = useFotos(useSesion().usuario?.id ?? null)
  const n = items?.filter((x) => esDeActa(x, { actaId, local })).length ?? 0
  return n ? <p className="break-words text-slate-600">Esta acta tiene {cuantasFotos(n)}. {SIN_LAS_FOTOS}</p> : null
}

/** Arriba en cualquier pantalla (menos en Actas, donde ya se ven): cuántas fotos esperan o no subieron. */
export function AvisoFotos({ className = '' }: { className?: string }) {
  const items = useFotos(useSesion().usuario?.id ?? null)
  const ruta = useRuta()
  if (!items?.length || ruta === '/actas') return null
  const esperan = items.filter((x) => x.estado === 'cola').length
  const revisar = items.length - esperan
  return (
    <p className={`flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 ${className}`}>
      <span className="min-w-0 grow break-words">
        {esperan > 0 && <strong>{cuantasFotos(esperan)}. </strong>}
        {revisar > 0 && <strong className="text-red-800">{revisar === 1 ? '1 foto no subió: revísala.' : `${revisar} fotos no subieron: revísalas.`}</strong>}
      </span>
      <a href="#/actas" className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-lg border border-amber-700 bg-white px-3 font-semibold">Ver en Actas</a>
    </p>
  )
}
