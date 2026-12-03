import { useState } from 'react'
import { formulario, nombreDe } from '../../shared/formularios/index.js'
import { PENDIENTE_NUMERO, SOLO_APARTE, SOLO_EN_ESTE_CELULAR, SOLO_EN_ESTE_CELULAR_VARIAS, type Pendiente } from '../../shared/sinSenalActas.js'
import { fechaCO } from '../../shared/visitas.js'
import { cola, subirAhora, usePendientes } from '../lib/colaActas.ts'
import { useCorreoEnCola, useCorreos } from '../lib/colaCorreo.ts' // NOVEDAD:sin-senal-correo
import { SIN_ENLACE, SIN_SEPARAR, SEPARADA_A_MEDIAS, avisoAlDescartar, cuantasFotos } from '../../shared/sinSenalFotos.js' // NOVEDAD:sin-senal-fotos
import { fotos, useFotos, useFotosEnCola } from '../lib/colaFotos.ts' // NOVEDAD:sin-senal-fotos
import { puede, useSesion } from '../lib/sesion.tsx'
import ConfirmarBorrar from './ConfirmarBorrar.tsx'

// NOVEDAD:sin-senal-actas — las actas que están en este celular y todavía no están en el servidor (solo las de la cuenta que entró).

const boton = 'min-h-[44px] min-w-[44px] rounded-lg border px-3 text-sm font-semibold disabled:opacity-60'

export default function PendientesActas({ cuenta }: { cuenta: number }) {
  const items = usePendientes(cuenta)
  const conCorreo = useCorreoEnCola() // NOVEDAD:sin-senal-correo
  const enCola = useCorreos(conCorreo ? cuenta : null)
  const conFotos = useFotosEnCola() // NOVEDAD:sin-senal-fotos
  const misFotos = useFotos(conFotos ? cuenta : null)
  const fotosDe = (id: string) => (conFotos ? (misFotos?.filter((x) => x.local === id).length ?? 0) : 0)
  // permiso individual (sin señal vale el que quedó guardado con la cuenta)
  const puedeDescartar = puede(useSesion().usuario, 'actas.descartar')
  const [borrar, setBorrar] = useState<{ p: Pendiente; paso: 1 | 2 } | null>(null)
  const [aviso, setAviso] = useState('')

  const reintentar = async (p: Pendiente) => {
    setAviso('')
    const r = await subirAhora(p.id)
    if (r === 'conexion') setAviso('Todavía no hay señal: se sube sola cuando vuelva.')
  }
  const aparte = async (p: Pendiente) => {
    setAviso('')
    try {
      const otro = await cola.comoNueva(cuenta, p.id)
      if (otro) await reintentar(otro)
    } catch (e) {
      setAviso((e as Error).message === SEPARADA_A_MEDIAS ? SEPARADA_A_MEDIAS : SIN_SEPARAR) // NOVEDAD:sin-senal-fotos
    }
  }
  const descartar = async (p: Pendiente) => {
    setBorrar(null)
    const conSusFotos = fotosDe(p.id) > 0 // NOVEDAD:sin-senal-fotos: solo se quitan si la pregunta lo advirtió
    if (!(await cola.descartar(cuenta, p.id))) return
    if (conSusFotos) await fotos.quitarDeActa(cuenta, p.id)
    setAviso('Se quitó de este celular.')
  }

  return (
    <section data-guia="actas-pendientes" data-vacio={items && !items.length ? '' : undefined} data-cargando={items ? undefined : ''} aria-label="Pendientes de subir" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
      <h3 className="font-bold">Pendientes de subir{items?.length ? ` (${items.length})` : ''}</h3>
      <p role="status" className="text-sm empty:hidden">{aviso}</p>
      {Boolean(items?.length) && <p className="rounded-lg border border-amber-500 bg-amber-100 p-2 text-sm font-semibold">{items!.length === 1 ? SOLO_EN_ESTE_CELULAR : SOLO_EN_ESTE_CELULAR_VARIAS}</p>}
      {items && !items.length && <p className="text-sm">No hay actas pendientes en este celular. Las que hagas sin señal salen aquí hasta que suban.</p>}
      <ul className="space-y-2">
        {items?.map((p) => {
          const def = formulario(p.tipo)
          const nombre = nombreDe(def, p.datos, true)
          const subiendo = cola.estaSubiendo(p.id)
          const rechazada = p.estado === 'rechazada'
          return (
            <li key={p.id} className="space-y-2 rounded-lg border border-amber-200 bg-white p-3 text-slate-900">
              <p className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{p.finalizar ? PENDIENTE_NUMERO : 'Borrador en este celular'}</span>
                <span className="min-w-0 break-words text-sm font-semibold">{p.formulario}{nombre ? ` · ${nombre}` : ''}</span>
              </p>
              <p className="text-xs text-slate-600">{p.finalizar ? 'Finalizada' : 'Empezada'} el {fechaCO(p.finalizadoEn ?? p.creado)}</p>
              {fotosDe(p.id) > 0 && <p className="text-sm font-semibold text-amber-900">{cuantasFotos(fotosDe(p.id))}</p>}{/* NOVEDAD:sin-senal-fotos */}
              {conFotos && fotos.faltaEnlazar(p.id) ? (
                <p role="alert" className="break-words text-sm text-red-800">{SIN_ENLACE}</p> /* NOVEDAD:sin-senal-fotos */
              ) : rechazada ? (
                <p role="alert" className="break-words text-sm text-red-800"><strong>No se pudo subir:</strong> {p.motivo} Lo escrito sigue guardado en este celular.</p>
              ) : (
                <p className="text-sm text-slate-700">{subiendo ? 'Subiendo…' : 'Sin subir: se sube sola cuando haya señal.'}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <a href={p.actaId ? `#/actas/${p.actaId}` : `#/actas/local-${p.id}`} className={`${boton} inline-flex items-center border-sky-700 text-sky-800`}>Abrir</a>
                <button type="button" disabled={subiendo} onClick={() => void reintentar(p)} className={`${boton} border-sky-700 bg-sky-700 text-white`}>{rechazada ? 'Reintentar' : 'Subir ahora'}</button>
                {rechazada && SOLO_APARTE.includes(p.code) && (
                  <button type="button" disabled={subiendo} onClick={() => void aparte(p)} className={`${boton} border-sky-700 text-sky-800`}>Subir como acta aparte</button>
                )}
                {puedeDescartar && (rechazada || !p.finalizar) && (
                  <button type="button" disabled={subiendo} onClick={() => setBorrar({ p, paso: 1 })} className={`${boton} border-red-300 text-red-800`}>Descartar</button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {borrar && (
        <ConfirmarBorrar
          paso={borrar.paso}
          nombre={borrar.p.formulario}
          textos={{
            titulo: ['¿Quitar lo escrito en este celular?', 'Última confirmación'],
            texto: [`${borrar.p.formulario}: lo que no se ha subido solo está en este celular. Lo que ya esté en el servidor no se toca.${enCola?.some((x) => x.local === borrar.p.id) ? ' Su correo en cola también se quita y no sale.' /* NOVEDAD:sin-senal-correo */ : ''}${fotosDe(borrar.p.id) ? avisoAlDescartar(fotosDe(borrar.p.id)) /* NOVEDAD:sin-senal-fotos */ : ''}`, `Se pierde lo escrito y las firmas que no se hayan subido${fotosDe(borrar.p.id) ? `, y ${cuantasFotos(fotosDe(borrar.p.id))}` : ''}. No se puede deshacer.`],
            boton: ['Sí, quitar', 'Quitar para siempre'],
          }}
          alSeguir={() => (borrar.paso === 1 ? setBorrar({ ...borrar, paso: 2 }) : void descartar(borrar.p))}
          alCancelar={() => setBorrar(null)}
        />
      )}
    </section>
  )
}
