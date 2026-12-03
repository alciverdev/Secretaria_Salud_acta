import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useSinSenalActivo, useVueltaDeSenal } from '../../lib/sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { CUENTA, pesos } from '../../lib/contratos/formato.ts'
import BotonEliminar from '../../components/Eliminar.tsx' // NOVEDAD:eliminar-logico
import { navegar } from '../../lib/ruta.ts'
import { useNovedad } from '../../lib/novedad.ts' // NOVEDAD:mi-contrato-mas-claro
import type { SaldosContrato } from '../../../shared/contratos/index.js'

// NOVEDAD:contratos-carga — ficha del contrato, solo lectura.
type Ficha = Record<string, string | number | null | string[]>
// NOVEDAD:contratos-actas-inicio — con la novedad la respuesta trae además fechas, supervisor, cronograma y garantías; sin ella la ficha queda idéntica
interface Pago { item: number; fecha: string; descripcion: string; desde: string; hasta: string; valor: number | null; origen?: string; rp?: string; reparto?: { rp: string; valor: number | null; dias: number; adicion?: boolean }[]; unido?: boolean; pagado?: boolean; pagadoEn?: string | null; fechaPagoReal?: string; pagadoPor?: string | null; pagadoParcial?: boolean; ref?: string; ventana?: VentanaPago } // NOVEDAD:contratos-cronograma-saldos: unido · NOVEDAD:contratos-pagos-marcados: pagado, pagadoEn, fechaPagoReal, pagadoPor, pagadoParcial
// NOVEDAD:contratos-pagos-marcados: `ref` (huella del pago que se ve; el servidor la compara antes de marcar) y `ventana` (días 1 a 10 del mes siguiente; `puede` incluye al administrador general)
interface VentanaPago { abierta: boolean; puede: boolean; mensaje: string; fechaSugerida: string }
// NOVEDAD:contratos-cronograma-saldos — el valor del CONTRATO antes y después de cada adición (el valor de cada RP va aparte) y con qué CDP se respalda su RP
interface ValorContratoFicha { inicial: number; adicionesPrevias: number; antes: number; adicion: number | null; despues: number | null }
interface RepartoCdpFicha { numero: string; parte: number | null; nuevo: boolean; fecha?: string }
// NOVEDAD:contratos-adiciones — con la novedad la ficha trae las adiciones, el fin original y, si la cuenta quedó inactiva a mano con el contrato vigente, la opción de activarla
interface AdicionFicha { numeroAdicion: number; plazoMeses: number; plazoDias: number; valor: number | null; finAnterior: string; finNuevo: string; rp2: { numero?: string; valor?: number | null }; cdp: { numero?: string }; fechaSuscripcion: string; valorContrato?: ValorContratoFicha | null; repartoCdp?: RepartoCdpFicha[] }
interface ActivarCuentaInfo { puede: boolean; nuevoFin: string; desactivadaPor: 'vencimiento' | 'persona' }
interface Garantia { aseguradora: string; numeroPoliza: string; amparo: string; valorAsegurado: number | null; vigenciaDesde: string; vigenciaHasta: string }
// NOVEDAD:contratos-ficha-unica — con la novedad la respuesta trae `vigente`: cada dato del contrato y del acta una sola vez, con su origen (el acta manda) y las diferencias; sin ella la ficha queda idéntica
interface Dato { valor: string | number; origen: 'acta' | 'contrato' | 'adicion' }
// NOVEDAD:contratos-elegir-dato — con la novedad cada diferencia trae `eleccion` (null = automático: vale el del acta) y `puedeElegir` dice si esta persona puede elegir
interface Diferencia { campo: string; etiqueta: string; contrato: string | number; acta: string | number; eleccion?: 'contrato' | 'acta' | null; elegible?: boolean }
interface Vigente { origen: 'acta' | 'contrato'; campos: Record<string, Dato>; diferencias: Diferencia[]; puedeElegir?: boolean }
interface Detalle { vigente?: Vigente; id: number; numeroContrato: string; componente: string | null; usuario: string | null; cuenta: string; cargadoPor: string | null; creado: string; ficha: Ficha; activacion?: Activacion; fechas?: { suscripcion: string | null; inicio: string | null; fin: string | null; finOriginal?: string }; supervisor?: { nombre: string; identificacion?: string; fechaDesignacion?: string } | null; cronograma?: Pago[]; pagoUnico?: boolean; saldosNovedad?: boolean; puedePagos?: boolean; saldos?: SaldosContrato; valorContrato?: ValorContratoFicha | null; garantias?: Garantia[]; adiciones?: AdicionFicha[]; activarCuenta?: ActivarCuentaInfo; puedeEscribirRp2?: boolean /* NOVEDAD:adiciones-rp2-numero-despues */ }
// NOVEDAD:primer-ingreso-cedula — con la novedad, quien puede mandar el enlace de primer ingreso recibe esto; los demás no
interface Activacion { puede: boolean; correo: string; enviado: string | null; vence: string | null; estado: string | null }
const diaHora = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleDateString('es-CO') : '—')
const fecha = (f: string | null | undefined) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—')
const segun = (o: 'acta' | 'contrato' | 'adicion') => (o === 'acta' ? 'según el acta' : o === 'adicion' ? 'con la adición' : 'según el contrato')
/** NOVEDAD:contratos-ficha-unica — de dónde viene el dato, en letra pequeña pero legible. */
const Origen = ({ o }: { o: 'acta' | 'contrato' | 'adicion' }) => <span className="ml-1 text-xs font-normal text-slate-600">({segun(o)})</span>
const ver = (v: string | number) => (typeof v === 'number' ? pesos(v) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? fecha(v) : v)
/** El valor asegurado viene en centavos. */
const pesosCentavos = (c: number | null | undefined) => (typeof c === 'number' ? pesos(Math.round(c / 100)) : '—')

const GRUPOS: { titulo: string; campos: [string, string][] }[] = [
  { titulo: 'Contrato', campos: [['numeroContrato', 'Número del contrato'], ['numeroProceso', 'Número del proceso'], ['vigencia', 'Vigencia'], ['modalidad', 'Modalidad'], ['justificacion', 'Justificación'], ['tipo', 'Tipo'], ['entidad', 'Entidad'], ['nit', 'NIT']] },
  { titulo: 'Persona contratista', campos: [['tipoDocumento', 'Tipo de documento'], ['numeroDocumento', 'Documento'], ['lugarExpedicion', 'Lugar de expedición'], ['direccion', 'Dirección'], ['ciudad', 'Ciudad'], ['telefono', 'Teléfono'], ['correo', 'Correo'], ['usuarioSecop', 'Usuario de SECOP']] },
  { titulo: 'Objeto y lugar', campos: [['objeto', 'Objeto'], ['areaConocimiento', 'Área del conocimiento'], ['nucleoBasico', 'Núcleo básico'], ['componenteTexto', 'Componente según el contrato'], ['lugarEjecucion', 'Lugar de ejecución']] },
  { titulo: 'CDP y rubro', campos: [['cdpNumero', 'Número del CDP'], ['cdpFecha', 'Fecha del CDP'], ['rubro', 'Rubro'], ['concepto', 'Concepto'], ['formaPago', 'Forma de pago']] },
]

/** NOVEDAD:contratos-ficha-unica — la sección «CDP y rubro» con los datos vigentes (los del acta si hay acta). */
const CAMPOS_CDP: [string, string][] = [['cdpNumero', 'Número del CDP'], ['cdpFecha', 'Fecha del CDP'], ['cdpValor', 'Valor del CDP'], ['rpNumero', 'Número del RP'], ['rpValor', 'Valor del RP'], ['rpFecha', 'Fecha del RP'], ['rubro', 'Rubro'], ['concepto', 'Concepto'], ['formaPago', 'Forma de pago']]
function SeccionCdp({ v, claro }: { v: Vigente; claro?: boolean }) {
  const filas = CAMPOS_CDP.filter(([k]) => v.campos[k])
  return (
    <section data-guia="ficha-cdp" className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 className="font-bold">CDP y rubro <span className="text-xs font-normal text-slate-600">({segun(v.origen)})</span></h3>
      {filas.length ? (
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {filas.map(([k, r]) => (
            <div key={k} className={claro && ver(v.campos[k].valor).length > LARGO ? 'sm:col-span-2' : undefined}><dt className="text-slate-500">{r}{v.campos[k].origen !== v.origen ? <Origen o={v.campos[k].origen} /> : null}</dt><dd className="break-words">{claro ? <TextoLargo t={ver(v.campos[k].valor)} nombre={r} /> : ver(v.campos[k].valor)}</dd></div>
          ))}
        </dl>
      ) : <p className="text-sm text-slate-600">Todavía no hay datos de CDP.</p>}
    </section>
  )
}

const LARGO = 160
/** NOVEDAD:mi-contrato-mas-claro — un texto largo sale recortado con «Ver todo»; abierto, cada PARÁGRAFO va en su propio párrafo. */
function TextoLargo({ t, nombre }: { t: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false)
  if (t.length <= LARGO) return <>{t}</>
  return (
    <div data-guia="ficha-texto-largo" className="max-w-prose space-y-2">
      {abierto ? t.split(/(?=PAR[AÁ]GRAFO\s)/i).map((p, i) => <p key={i}>{p.trim()}</p>) : <p>{t.slice(0, t.lastIndexOf(' ', LARGO) || LARGO)}…</p>}
      <button type="button" aria-expanded={abierto} aria-label={`${abierto ? 'Ver menos' : 'Ver todo'}: ${nombre}`} onClick={() => setAbierto(!abierto)} className="min-h-[44px] min-w-[44px] font-semibold text-sky-800 underline">{abierto ? 'Ver menos' : 'Ver todo'}</button>
    </div>
  )
}
/** NOVEDAD:contratos-elegir-dato — un texto; si pasa de ~160 caracteres se pliega con «Ver más». */
function TextoDato({ rotulo, v }: { rotulo: string; v: string | number }) {
  const t = ver(v)
  return (
    <div className="rounded-lg bg-white/70 p-2">
      <p className="text-xs font-semibold text-slate-700">{rotulo}</p>
      {t.length > LARGO ? <details><summary className="min-h-[44px] cursor-pointer break-words py-2 text-sm">{t.slice(0, LARGO)}… <span className="font-semibold underline">Ver más</span></summary><p className="break-words text-sm">{t}</p></details> : <p className="break-words text-sm">{t}</p>}
    </div>
  )
}

/** NOVEDAD:contratos-elegir-dato — cada diferencia con los dos textos y, para quien puede, los botones para elegir cuál vale; sin elegir vale el del acta (automático). */
function AvisoElegir({ lista, id, puede, alCambiar }: { lista: Diferencia[]; id: number; puede: boolean; alCambiar: () => void }) {
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const elegir = async (campo: string, valor: 'contrato' | 'acta' | null) => {
    if (ocupado) return
    setOcupado(campo)
    setError('')
    try {
      await api(`/contratos/${id}/eleccion`, { method: 'PUT', body: { campo, valor } })
      alCambiar()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la elección. Inténtalo de nuevo.')
    } finally {
      setOcupado('')
    }
  }
  const boton = 'min-h-[44px] min-w-[44px] rounded-xl border border-amber-700 bg-white px-3 text-sm font-semibold text-amber-950 disabled:opacity-60'
  // una vez elegido, el dato sale del aviso; las elegidas quedan en un plegado (solo para quien puede elegir) por si cambia de opinión
  const pendientes = lista.filter((x) => !x.eleccion)
  const elegidas = puede ? lista.filter((x) => x.eleccion) : []
  const fila = (x: Diferencia) => (
    <li key={x.campo} className="space-y-2 break-words text-sm">
      <p className="font-semibold">{x.etiqueta}</p>
      <div className="grid gap-2 sm:grid-cols-2"><TextoDato rotulo="El contrato dice" v={x.contrato} /><TextoDato rotulo="El acta dice" v={x.acta} /></div>
      <p>{x.eleccion === 'contrato' ? 'Vale el del contrato (elegido).' : x.eleccion === 'acta' ? 'Vale el del acta (elegido).' : 'Vale el del acta (automático).'}</p>
      {puede && x.elegible ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(ocupado)} aria-pressed={x.eleccion === 'contrato'} onClick={() => void elegir(x.campo, 'contrato')} className={boton}>Usar el del contrato</button>
          <button type="button" disabled={Boolean(ocupado)} aria-pressed={x.eleccion === 'acta'} onClick={() => void elegir(x.campo, 'acta')} className={boton}>Usar el del acta</button>
          {x.eleccion ? <button type="button" disabled={Boolean(ocupado)} onClick={() => void elegir(x.campo, null)} className={boton}>Volver al automático</button> : null}
        </div>
      ) : null}
    </li>
  )
  if (!pendientes.length && !elegidas.length) return null
  return (
    <div className="space-y-3">
      {pendientes.length ? (
        <section role="note" data-guia="ficha-elegir" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <h3 className="font-bold">El contrato y el acta no coinciden</h3>
          <ul className="space-y-3">{pendientes.map(fila)}</ul>
        </section>
      ) : null}
      {elegidas.length ? (
        <details data-guia={pendientes.length ? undefined : 'ficha-elegir'} className="rounded-2xl border border-slate-200 bg-white p-2 text-sm">
          <summary className="flex min-h-[44px] cursor-pointer items-center px-2 font-semibold text-slate-700">Datos que elegiste ({elegidas.length})</summary>
          <ul className="space-y-3 p-2">{elegidas.map(fila)}</ul>
        </details>
      ) : null}
      <div aria-live="polite">{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
    </div>
  )
}

/** NOVEDAD:contratos-ficha-unica — aviso cuando el contrato y el acta dicen cosas distintas: vale lo del acta. */
function AvisoDiferencias({ lista, id, elegir, puede, alCambiar }: { lista: Diferencia[]; id: number; elegir: boolean; puede: boolean; alCambiar: () => void }) {
  if (elegir) return <AvisoElegir lista={lista} id={id} puede={puede} alCambiar={alCambiar} />
  return (
    <section role="note" className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <h3 className="font-bold">El contrato y el acta no coinciden</h3>
      <ul className="space-y-1 text-sm">
        {lista.map((x) => <li key={x.campo} className="break-words"><strong>{x.etiqueta}:</strong> el contrato dice «{ver(x.contrato)}», el acta dice «{ver(x.acta)}». Vale el del acta.</li>)}
      </ul>
    </section>
  )
}

/** NOVEDAD:primer-ingreso-cedula — confirmar el correo de la persona y mandarle el enlace de primer ingreso (un solo uso, 7 días). */
function ActivarCuenta({ id, cuenta, act, alCambiar }: { id: number; cuenta: string; act: Activacion; alCambiar: () => void }) {
  const [correo, setCorreo] = useState(act.correo)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [enlace, setEnlace] = useState('')
  const [copiado, setCopiado] = useState(false)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    setError('')
    setAviso('')
    setEnlace('')
    setCopiado(false)
    try {
      const r = await api<{ enviado: boolean; mensaje: string; enlace?: string }>(`/contratos/${id}/activacion`, { method: 'POST', body: { correo: correo.trim() } })
      setAviso(r.mensaje)
      if (r.enlace) setEnlace(r.enlace)
      alCambiar()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo mandar el enlace. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace)
      setCopiado(true)
    } catch {
      setError('No se pudo copiar: selecciona el enlace y cópialo a mano.')
    }
  }
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 className="font-bold">Primer ingreso de la persona</h3>
      {act.puede ? (
        <form onSubmit={(e) => void enviar(e)} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-sm text-slate-700">Correo de la persona (confirma o corrige antes de enviar)</span>
            <input data-guia="activar-correo" type="email" inputMode="email" autoComplete="off" maxLength={254} required value={correo} onChange={(e) => setCorreo(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3" />
          </label>
          <p className="text-sm text-slate-600">{cuenta === 'invitada' ? 'Ya se mandó un enlace. Si lo vuelves a mandar, el anterior deja de servir.' : 'El enlace sirve una sola vez y vence a los 7 días.'}</p>
          <button data-guia="activar-enviar" disabled={enviando} className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">{enviando ? 'Enviando…' : cuenta === 'invitada' ? 'Reenviar enlace de primer ingreso' : 'Enviar enlace de primer ingreso'}</button>
        </form>
      ) : (
        <p className="text-sm text-slate-600">{cuenta === 'activa' ? 'La cuenta ya está activa.' : 'El enlace se podrá mandar cuando el contrato tenga su acta de inicio.'}</p>
      )}
      {act.enviado ? <p className="text-sm text-slate-700">Último enlace mandado el {diaHora(act.enviado)}{act.vence ? `; vence el ${diaHora(act.vence)}` : act.estado === 'usado' ? '; ya se usó' : '; ya no sirve'}.</p> : null}
      <div aria-live="polite">
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}
        {aviso ? <p role="status" className="rounded-lg bg-green-50 p-3 text-green-900">{aviso}</p> : null}
      </div>
      {enlace ? (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <label className="block space-y-1">
            <span className="text-sm font-semibold">Enlace de un solo uso (solo se muestra ahora)</span>
            <input readOnly value={enlace} onFocus={(e) => e.currentTarget.select()} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" />
          </label>
          <button type="button" onClick={() => void copiar()} className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-400 bg-white px-4 font-semibold">{copiado ? 'Copiado' : 'Copiar enlace'}</button>
        </div>
      ) : null}
    </section>
  )
}

/** NOVEDAD:adiciones-rp2-numero-despues — escribir el número del RP 2 que faltaba al guardar la adición (solo se escribe una vez; el servidor revisa permiso, formato y que no se repita). */
function EscribirRp2({ id, n, alCambiar }: { id: number; n: number; alCambiar: () => void }) {
  const [numero, setNumero] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (ocupado) return
    const limpio = numero.trim()
    if (!/^\d{1,12}$/.test(limpio)) return setError('El número del RP 2 lleva solo números (hasta 12).')
    setOcupado(true)
    setError('')
    try {
      await api(`/contratos/${id}/adiciones/${n}/rp2`, { method: 'PUT', body: { numero: limpio } })
      setNumero('')
      alCambiar()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el número. Inténtalo de nuevo.')
      if (err instanceof ApiError && err.status === 409) alCambiar() // ya lo tenía o se repite: se vuelve a leer la ficha
    } finally {
      setOcupado(false)
    }
  }
  return (
    <form onSubmit={(e) => void enviar(e)} className="mt-2 flex flex-wrap items-end gap-2" noValidate>
      <label className="block space-y-1">
        <span className="text-sm text-slate-700">Número del RP 2 de la adición {n}</span>
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={12} value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D+/g, ''))} aria-invalid={error ? true : undefined} aria-describedby={error ? `rp2-error-${n}` : undefined} className="min-h-[44px] w-full max-w-[12rem] rounded-lg border border-slate-300 bg-white px-3" />
      </label>
      <button type="submit" disabled={ocupado || !numero.trim()} className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">{ocupado ? 'Guardando…' : 'Escribir número'}</button>
      <div aria-live="polite" className="w-full">{error ? <p id={`rp2-error-${n}`} role="alert" className="text-sm text-red-900">{error}</p> : null}</div>
    </form>
  )
}

/** NOVEDAD:contratos-adiciones — la sección «Adiciones»: número, plazo, valor (solo con montos), nuevo fin y RP 2. */
function SeccionAdiciones({ lista, total, id, puedeRp2, alCambiar }: { lista: AdicionFicha[]; total?: ValorContratoFicha | null; id: number; puedeRp2?: boolean; alCambiar: () => void }) {
  const primeraSinNumero = lista.find((x) => !x.rp2?.numero)?.numeroAdicion
  const plazoDe = (m: number, d: number) => [m ? `${m} mes${m === 1 ? '' : 'es'}` : '', d ? `${d} día${d === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ') || '—'
  return (
    <section data-guia="ficha-adiciones" className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 className="font-bold">Adiciones</h3>
      {/* NOVEDAD:contratos-cronograma-saldos: lo que cambia con las adiciones es el valor del contrato (el valor de cada RP va aparte); solo para quien ve montos */}
      {total ? <p className="break-words text-sm text-slate-800">Valor del contrato: inicial <strong>{pesos(total.inicial)}</strong> + adiciones <strong>{pesos(total.adicionesPrevias)}</strong> = valor actualizado <strong>{pesos(total.antes)}</strong></p> : null}
      <ul className="space-y-2">
        {lista.map((a) => (
          <li key={a.numeroAdicion} className="rounded-xl border border-slate-200 p-3 text-sm">
            <p className="font-semibold">Adición {a.numeroAdicion}{typeof a.valor === 'number' ? ` · ${pesos(a.valor)}` : ''}</p>
            {a.valorContrato ? <p className="break-words text-slate-800">Valor del contrato: antes <strong>{pesos(a.valorContrato.antes)}</strong> → después <strong>{typeof a.valorContrato.despues === 'number' ? pesos(a.valorContrato.despues) : '—'}</strong></p> : null}
            <p className="text-slate-600">Plazo adicional {plazoDe(a.plazoMeses, a.plazoDias)} · el contrato pasó de terminar el {fecha(a.finAnterior)} a terminar el {fecha(a.finNuevo)}</p>
            <p className="text-slate-600">RP 2: {a.rp2?.numero || 'sin número'}{typeof a.rp2?.valor === 'number' ? ` · ${pesos(a.rp2.valor)} (aparte del valor del contrato)` : ''}{a.cdp?.numero ? ` · CDP ${a.cdp.numero}` : ''}{a.fechaSuscripcion ? ` · suscrita el ${fecha(a.fechaSuscripcion)}` : ''}</p>
            {puedeRp2 && !a.rp2?.numero ? (a.numeroAdicion === primeraSinNumero ? <div data-guia="ficha-rp2-numero"><EscribirRp2 id={id} n={a.numeroAdicion} alCambiar={alCambiar} /></div> : <EscribirRp2 id={id} n={a.numeroAdicion} alCambiar={alCambiar} />) : null}
            {a.repartoCdp && a.repartoCdp.length > 1 ? <p className="break-words text-slate-600">El RP 2 se respalda con dos CDP (los pagos salen primero del existente): {a.repartoCdp.map((r) => `CDP ${r.numero}${typeof r.parte === 'number' ? ` ${pesos(r.parte)}` : ''}${r.nuevo ? ' (nuevo)' : ''}`).join(' + ')}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** NOVEDAD:contratos-pagos-marcados — «Marcar como pagado» / «Quitar marca de pagado» de un pago del cronograma (permiso «contratos.pagos»). Marcar el pago ES el registro del pago: va consumiendo el RP y el CDP. La fecha de pago real es opcional. */
function MarcaPago({ id, p, alCambiar }: { id: number; p: Pago; alCambiar: () => void }) {
  // la fecha de pago real (opcional) se propone como el día 10 del mes siguiente (o hoy, si todavía no llega); se puede cambiar o borrar
  const [fechaPago, setFechaPago] = useState(p.ventana?.fechaSugerida ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const bloqueado = p.ventana ? !p.ventana.puede : false
  const enviar = async (pagado: boolean) => {
    if (ocupado || bloqueado) return
    setOcupado(true)
    setError('')
    try {
      await api(`/contratos/${id}/pagos`, { method: 'PUT', body: { item: p.item, pagado, ref: p.ref, ...(pagado && fechaPago ? { fechaPago } : {}) } })
      alCambiar()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la marca. Inténtalo de nuevo.')
      if (err instanceof ApiError && err.status === 409) alCambiar() // el pago cambió: se vuelve a leer la ficha para ver lo vigente
    } finally {
      setOcupado(false)
    }
  }
  return (
    <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
      {!p.pagado ? (
        <label className="block space-y-1">
          <span className="text-sm text-slate-700">Fecha de pago real (opcional)</span>
          <input type="date" disabled={bloqueado} value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} className="min-h-[44px] w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 disabled:opacity-60" />
        </label>
      ) : null}
      <button type="button" data-guia="ficha-pagar" disabled={ocupado || bloqueado} aria-pressed={Boolean(p.pagado)} aria-describedby={p.ventana ? `ventana-${p.item}` : undefined} onClick={() => void enviar(!p.pagado)} className={`min-h-[44px] min-w-[44px] rounded-xl px-4 font-semibold disabled:opacity-60 ${p.pagado ? 'border border-slate-400 bg-white text-slate-900' : 'bg-sky-700 text-white'}`}>
        {ocupado ? 'Guardando…' : p.pagado ? 'Quitar marca de pagado' : 'Marcar como pagado'}
      </button>
      {p.ventana ? <p id={`ventana-${p.item}`} className={`text-sm ${bloqueado ? 'text-amber-900' : 'text-slate-600'}`}>{p.ventana.mensaje}{!p.ventana.abierta && p.ventana.puede ? ' Como administrador general, puedes hacerlo igual.' : ''}</p> : null}
      <div aria-live="polite">{error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}</div>
    </div>
  )
}

/** NOVEDAD:contratos-cronograma-saldos — saldos por RP y por CDP «según los RP cargados» en este contrato (solo para quien ve montos). */
function SeccionSaldos({ s }: { s: SaldosContrato }) {
  const sv = (n: number | null | undefined) => (typeof n === 'number' ? pesos(n) : 'sin valor')
  return (
    <section data-guia="ficha-saldos" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-black/5">
      <h3 className="font-bold">Saldos por RP y por CDP</h3>
      <p className="text-sm text-slate-600">Salen del cronograma de pagos y de los RP cargados en este contrato. Es lo identificado aquí: la disponibilidad real del CDP también depende de los otros compromisos de la entidad.</p>
      <ul className="space-y-2">
        {s.rps.map((r) => (
          <li key={r.clave} className="rounded-xl border border-slate-200 p-3 text-sm">
            <p className="font-semibold">{r.clave}{r.numero ? ` (${r.numero})` : ' (sin número)'}{r.estado === 'revisar' ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-900">Revisar</span> : null}</p>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <div><dt className="text-slate-500">Valor del RP</dt><dd>{sv(r.valor)}</dd></div>
              <div><dt className="text-slate-500">Asignado al cronograma</dt><dd>{pesos(r.asignado)}</dd></div>
              <div><dt className="text-slate-500">Pagado</dt><dd>{pesos(r.pagado)}</dd></div>
              <div><dt className="text-slate-500">Pendiente por pagar</dt><dd>{pesos(r.pendientePorPagar)}</dd></div>
              <div><dt className="text-slate-500">Saldo sin asignar</dt><dd>{sv(r.sinAsignar)}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      <ul className="space-y-2">
        {s.cdps.map((c) => (
          <li key={c.numero || 'sin'} className="rounded-xl border border-slate-200 p-3 text-sm">
            <p className="font-semibold">CDP {c.numero || 'sin número'} <span className="text-xs font-normal text-slate-600">(identificado según los RP cargados: {c.rps.join(' + ')})</span></p>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <div><dt className="text-slate-500">Valor del CDP</dt><dd>{sv(c.valor)}</dd></div>
              <div><dt className="text-slate-500">Comprometido por los RP</dt><dd>{c.completo ? pesos(c.comprometido) : `${pesos(c.comprometido)} (falta el valor de algún RP)`}</dd></div>
              <div><dt className="text-slate-500">Pagado</dt><dd>{pesos(c.pagado)}</dd></div>
              <div><dt className="text-slate-500">Por pagar</dt><dd>{pesos(c.porPagar)}</dd></div>
              <div><dt className="text-slate-500">Disponible</dt><dd>{sv(c.disponible)}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      {s.avisos.length ? <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{s.avisos.map((a, i) => <li key={i} className="break-words"><strong>Revisar:</strong> {a.mensaje}</li>)}</ul> : null}
    </section>
  )
}

/** NOVEDAD:contratos-adiciones — la cuenta que alguien inactivó a mano y cuyo contrato sigue vigente por una adición: quien puede decide si la activa. */
function ActivarCuentaInactiva({ id, info, alCambiar }: { id: number; info: ActivarCuentaInfo; alCambiar: () => void }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const activar = async () => {
    setOcupado(true)
    setError('')
    try {
      await api(`/contratos/${id}/activar-cuenta`, { method: 'POST', body: {} })
      alCambiar()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo activar la cuenta. Inténtalo de nuevo.')
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
      <p className="font-semibold">Cuenta inactiva ({info.desactivadaPor === 'vencimiento' ? 'desactivada por vencimiento' : 'desactivada a mano'}). El contrato llega hasta el {fecha(info.nuevoFin)}.</p>
      <button type="button" disabled={ocupado} onClick={() => void activar()} className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">{ocupado ? 'Activando…' : 'Activar'}</button>
      <div aria-live="polite">{error ? <p role="alert" className="text-red-900">{error}</p> : null}</div>
    </section>
  )
}

// NOVEDAD:contratos-mi-ficha — `propia`: la ficha dentro de «Mi contrato», solo para consultar (sin volver a Contratos ni botones de gestión, aunque la persona tenga permisos)
export default function FichaContrato({ id, propia = false }: { id: number; propia?: boolean }) {
  const [d, setD] = useState<Detalle | null>(null)
  const [error, setError] = useState('')
  const claro = useNovedad('mi-contrato-mas-claro') && propia // NOVEDAD:mi-contrato-mas-claro: en «Mi contrato» no sale ese aviso (aunque la persona tenga permisos) y los textos largos van recogidos
  const recogidosAdmin = useNovedad('contratos-textos-recogidos') && !propia // NOVEDAD:contratos-textos-recogidos: en «Contratos» los textos largos van a todo lo ancho, recortados y por párrafos
  const recoger = claro || recogidosAdmin
  const sinSenal = useSinSenalActivo() // NOVEDAD:sin-senal-lectura: al cargar bien se quita el aviso de fallo anterior (solo en Android con la novedad)
  const cargar = useCallback(() => api<{ contrato: Detalle }>(`/contratos/${id}`).then((r) => { if (sinSenal) setError(''); setD(r.contrato) }).catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo cargar la ficha.')), [id, sinSenal])
  const vuelta = useVueltaDeSenal(propia) // NOVEDAD:sin-senal-lectura: «Mi contrato» se refresca al volver la señal
  useEffect(() => {
    void cargar()
  }, [cargar, vuelta])
  const f = d?.ficha ?? {}
  const meses = Number(f.plazoMeses) || 0
  const dias = Number(f.plazoDias) || 0
  const plazo = [meses ? `${meses} mes${meses === 1 ? '' : 'es'}` : '', dias ? `${dias} día${dias === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ') || '—'
  const obligaciones = Array.isArray(f.obligaciones) ? f.obligaciones : []
  const vig = d?.vigente // NOVEDAD:contratos-ficha-unica
  return (
    <div className="space-y-4">
      {propia ? null : <a href="#/contratos" className="inline-flex min-h-[44px] min-w-[44px] items-center text-sky-800 underline">← Contratos</a>}
      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p> : null}
      {!d && !error ? <p className="text-slate-500">Cargando…</p> : null}
      {d ? (
        <>
          <h2 className="text-xl font-bold break-words sm:text-2xl">Contrato {d.numeroContrato} · {`${f.nombres ?? ''} ${f.apellidos ?? ''}`.trim()}</h2>
          {propia ? null : <BotonEliminar tipo="contrato" id={d.id} nombre={`el contrato ${d.numeroContrato}`} etiqueta="Eliminar contrato" data-guia="contrato-eliminar" alHecho={() => navegar('/contratos')} />}
          <dl className="grid gap-2 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5 sm:grid-cols-2">
            <div><dt className="text-slate-500">Componente</dt><dd>{d.componente ?? 'Sin componente'}</dd></div>
            <div><dt className="text-slate-500">Cuenta</dt><dd>{CUENTA[d.cuenta] ?? d.cuenta}{d.usuario ? ` · usuario ${d.usuario}` : ''}</dd></div>
            <div><dt className="text-slate-500">Plazo{vig?.campos.plazo ? <Origen o={vig.campos.plazo.origen} /> : null}</dt><dd>{vig?.campos.plazo ? String(vig.campos.plazo.valor) : plazo}</dd></div>
            {vig && typeof f.valorTotal !== 'number' && !vig.campos.valorTotal ? null : <div><dt className="text-slate-500">Valor total{vig ? <Origen o={vig.campos.valorTotal?.origen ?? 'contrato'} /> : null}</dt><dd>{vig?.campos.valorTotal ? pesos(Number(vig.campos.valorTotal.valor)) : pesos(f.valorTotal as number | null)}</dd></div>}
            {vig && typeof f.mensualidad !== 'number' ? null : <div><dt className="text-slate-500">Mensualidad{vig ? <Origen o="contrato" /> : null}</dt><dd>{pesos(f.mensualidad as number | null)}</dd></div>}
            <div><dt className="text-slate-500">Cargado por</dt><dd>{d.cargadoPor ?? '—'}</dd></div>
            {d.fechas ? <><div><dt className="text-slate-500">Inicio{vig ? <Origen o="acta" /> : null}</dt><dd>{fecha(d.fechas.inicio)}</dd></div>{d.fechas.finOriginal ? <div><dt className="text-slate-500">Fin original{vig ? <Origen o="acta" /> : null}</dt><dd>{fecha(d.fechas.finOriginal)}</dd></div> : null}<div><dt className="text-slate-500">{d.fechas.finOriginal ? 'Fin vigente' : 'Fin'}{vig ? <Origen o={d.fechas.finOriginal ? 'adicion' : 'acta'} /> : null}</dt><dd>{fecha(d.fechas.fin)}</dd></div></> : null}
            {d.fechas ? <div><dt className="text-slate-500">Supervisor actual</dt><dd className="break-words">{d.supervisor?.nombre ?? 'Sin supervisor registrado'}</dd></div> : null}
          </dl>
          {!propia && d.activarCuenta?.puede ? <ActivarCuentaInactiva id={d.id} info={d.activarCuenta} alCambiar={() => void cargar()} /> : null}
          {d.adiciones?.length ? <SeccionAdiciones lista={d.adiciones} total={d.valorContrato} id={d.id} puedeRp2={!propia && d.puedeEscribirRp2} alCambiar={() => void cargar()} /> : null}
          {!propia && d.activacion ? <ActivarCuenta id={d.id} cuenta={d.cuenta} act={d.activacion} alCambiar={() => void cargar()} /> : null}
          {!claro && vig?.diferencias.length ? <AvisoDiferencias lista={vig.diferencias} id={d.id} elegir={vig.puedeElegir !== undefined} puede={!propia && Boolean(vig.puedeElegir)} alCambiar={() => void cargar()} /> : null}
          {vig ? <SeccionCdp v={vig} claro={recoger} /> : null}
          {GRUPOS.filter((g) => !(vig && g.titulo === 'CDP y rubro')).map((g) => (
            <section key={g.titulo} className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">{g.titulo}</h3>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {g.campos.filter(([k]) => f[k] !== undefined && f[k] !== '' && f[k] !== null).map(([k, r]) => (
                  <div key={k} className={k === 'objeto' || (recoger && String(vig?.campos[k]?.valor ?? f[k]).length > LARGO) ? 'sm:col-span-2' : ''}><dt className="text-slate-500">{r}{vig?.campos[k] ? <Origen o={vig.campos[k].origen} /> : null}</dt><dd className="break-words">{recoger ? <TextoLargo t={String(vig?.campos[k]?.valor ?? f[k])} nombre={r} /> : vig?.campos[k] ? String(vig.campos[k].valor) : String(f[k])}</dd></div>
                ))}
              </dl>
            </section>
          ))}
          <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <h3 className="font-bold">Obligaciones</h3>
            {obligaciones.length ? <ol className="list-decimal space-y-1 pl-5 text-sm">{obligaciones.map((o, i) => <li key={i} className="break-words">{o}</li>)}</ol> : <p className="text-sm text-slate-600">Sin obligaciones registradas.</p>}
          </section>
          {d.saldos ? <SeccionSaldos s={d.saldos} /> : null}
          {d.cronograma ? (
            <section data-guia="ficha-cronograma" data-vacio={!d.cronograma.length ? "" : undefined} className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-black/5">
              <h3 className="font-bold">Cronograma de pagos</h3>
              {d.cronograma.length ? (
                <ul className="space-y-2">
                  {d.cronograma.map((p) => (
                    <li key={p.item} className="rounded-xl border border-slate-200 p-3 text-sm">
                      <p className="font-semibold">Pago {p.item}{typeof p.valor === 'number' ? ` · ${pesos(p.valor)}` : ''}{p.origen === 'calculado' ? <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-normal">calculado</span> : null}</p>
                      <p className="text-slate-600">Periodo {fecha(p.desde)} al {fecha(p.hasta)} · fecha de pago {fecha(p.fecha)}</p>
                      {p.descripcion ? <p className="break-words text-slate-600">{p.descripcion}</p> : null}
                      {d.pagoUnico && p.rp ? <p className="text-slate-600">Sale del {p.rp}</p> : null}{/* NOVEDAD:contratos-adiciones-pago-unico */}
                      {d.pagoUnico && p.reparto && p.reparto.length > 1 ? (
                        <>
                          {/* NOVEDAD:contratos-cronograma-saldos: «Se paga todo junto» solo si el pago de verdad se unió; las partes sin número de RP 2 se llaman «RP 2 (sin número)» */}
                          <p className="mt-1 text-slate-600">{!d.saldosNovedad || p.unido ? 'Se paga todo junto; el reparto solo dice de qué RP sale cada parte:' : 'Reparto por RP:'}</p>
                          <ul className="list-disc pl-5 text-slate-600">{p.reparto.map((r, i) => <li key={i}>{r.adicion ? 'RP 2' : 'RP 1'}{r.rp ? ` (${r.rp})` : d.saldosNovedad && r.adicion ? ' (sin número)' : ''}: {r.dias} días{typeof r.valor === 'number' ? ` · ${pesos(r.valor)}` : ''}</li>)}</ul>
                        </>
                      ) : d.pagoUnico ? null : p.reparto?.length && (p.reparto.length > 1 || p.reparto.some((r) => !r.adicion)) ? (
                        <ul className="mt-1 list-disc pl-5 text-slate-600">{p.reparto.map((r, i) => <li key={i}>{r.adicion ? 'RP 2' : 'RP 1'}{r.rp ? ` (${r.rp})` : ''}: {r.dias} días{typeof r.valor === 'number' ? ` · ${pesos(r.valor)}` : ''}{r.adicion ? '' : ' (ya está en el pago anterior)'}</li>)}</ul>
                      ) : null}
                      {/* NOVEDAD:contratos-pagos-marcados: quien tiene «contratos.pagos» marca o desmarca el pago; los demás solo ven si está pagado */}
                      {p.pagadoParcial ? <p role="note" className="mt-1 text-amber-900"><strong>Revisar:</strong> una parte de este pago ya estaba pagada y la otra no. Marca el pago para completarlo.</p> : null}
                      {p.pagado ? <p className="mt-1 font-semibold text-emerald-900">Pagado{p.fechaPagoReal ? ` · fecha de pago real ${fecha(p.fechaPagoReal)}` : ''}{p.pagadoPor ? ` · lo marcó ${p.pagadoPor}` : ''}</p> : null}
                      {!propia && d.puedePagos ? <MarcaPago id={d.id} p={p} alCambiar={() => void cargar()} /> : null}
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
                    <p className="break-words text-slate-600">{g.amparo || 'Sin amparo'}{typeof g.valorAsegurado === 'number' ? ` · ${pesosCentavos(g.valorAsegurado)}` : ''}</p>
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
