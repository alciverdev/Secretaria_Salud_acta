// NOVEDAD:contratos-adiciones — lee el TEXTO del «Anexo de adición y prórroga» (Departamento del Cesar) y lo VERIFICA contra el contrato ya cargado.
// La adición NO crea cuentas ni contratos: EXTIENDE uno ya cargado (con acta de inicio): nuevo fin, valor, cronograma de pagos y un RP 2.
// El PDF nunca viaja ni se guarda: el navegador extrae el texto (textoDePaginas) y el servidor lo vuelve a analizar con esta misma función.
// Lectura SOLO local, por etiquetas y reglas (jamás IA externa): lo que no se halla queda vacío con una advertencia; nunca se adivina.
// Tolera saltos de línea (una celda por línea o todo seguido): todo se reduce a una sola línea. Nunca lanza; las expresiones son lineales y con topes.
import { legibilidad, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO } from './analizar.js'
import { dineroDetalle, fechaDeTexto, fechaIsoValida, limpiarTexto, MAX_TEXTO, normalizarNumeroContrato, parsearPlazo, sinAcentos, soloDigitos } from './normalizar.js'
import { sumarDias } from './actas.js'

export const MENSAJE_NO_ES_ADICION = 'Este PDF no parece una adición (no se encontraron sus secciones).'
export const MAX_FILAS_ADICIONES = 5
export const MAX_PAGOS_ADICION = 400
const LIMITE_ADICION = 0.5 // la ley limita las adiciones al 50 % del valor inicial

/** Los datos de la adición, cada uno separado, todos vacíos. */
export function camposAdicionVacios() {
  return {
    numeroAdicion: '', numeroContrato: '', numeroProceso: '', contratista: '', identificacion: '', objeto: '',
    valorInicial: null, valorAdicion: null, valorTotal: null, mensualidad: null,
    plazoInicialMeses: 0, plazoInicialDias: 0, plazoMeses: 0, plazoDias: 0, plazoTotalMeses: 0, plazoTotalDias: 0,
    cdp: { numero: '', valor: null, fecha: '' }, rp2: { numero: '', valor: null }, rubro: '',
    fechaSuscripcion: '', supervisor: '',
  }
}

// ---------- fechas con la regla legal de 30 días (todos los meses cuentan 30; fin = un día antes del aniversario) ----------
const dosD = (n) => String(n).padStart(2, '0')
const iso = (y, m, d) => `${y}-${dosD(m)}-${dosD(d)}`
const parte = (s) => ({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) })
const ultimoDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const esFinDeMes = (s) => {
  const p = parte(s)
  return p.d === ultimoDia(p.y, p.m)
}
/** El día del mes en el calendario de 30 días: el último día de cualquier mes (28, 29, 30 o 31) cuenta 30. */
const dia360 = (s) => (esFinDeMes(s) ? 30 : Math.min(parte(s).d, 30))
const dmy = (s) => (fechaIsoValida(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s)

/** Fecha 30 días después contando todos los meses de 30: { fecha, dia360 } o null si no sirve. */
function avanzar360(fin, meses, dias, diaLogico) {
  if (!fechaIsoValida(fin)) return null
  const total = Number(meses) * 30 + Number(dias)
  if (!Number.isInteger(total) || total < 1 || total > 36500) return null
  const { y, m } = parte(fin)
  const r0 = y * 360 + (m - 1) * 30 + ((diaLogico ?? dia360(fin)) - 1) + total
  const y2 = Math.floor(r0 / 360)
  const rem = r0 % 360
  const m2 = Math.floor(rem / 30) + 1
  const d2 = (rem % 30) + 1
  if (y2 > 2200) return null
  const u = ultimoDia(y2, m2)
  return { fecha: iso(y2, m2, d2 === 30 ? u : Math.min(d2, u)), dia360: d2 }
}

/**
 * DECISIÓN (fin en 29 o 30 de febrero): en el calendario de 30 días un fin puede caer en el día 29 o 30 de febrero, que en el calendario real es 28 (o 29): la fecha guardada pierde
 * ese día lógico y una adición posterior lo trataría como 30 (perdería 1-2 días). Para que NO se pierda, el día lógico se DERIVA (sin guardar nada nuevo) contando siempre desde la fecha
 * de fin ORIGINAL del contrato + los días de todas las adiciones previas (la cuenta es aditiva en 30/360: mismo resultado que encadenar con el día lógico). Solo vale si reproduce
 * EXACTAMENTE el fin vigente guardado; si no (datos tocados a mano), devuelve null y se usa el día de la fecha como siempre.
 * → día 1..30 o null.
 */
export function finLogico360(finVigente, finOriginal, diasPrevios) {
  if (!fechaIsoValida(finVigente) || !fechaIsoValida(finOriginal)) return null
  const t = Number(diasPrevios)
  if (!Number.isInteger(t) || t < 1) return null
  const av = avanzar360(finOriginal, 0, t)
  return av && av.fecha === finVigente ? av.dia360 : null
}

/**
 * Nueva fecha de fin = fecha de fin original + el plazo adicional, todos los meses de 30 días. Es la misma regla de calcularFin (actas.js):
 * calcularFin(inicio, M, D) + (m, d) da lo mismo que calcularFin(inicio, M + m, D + d). El último día de un mes (28, 29, 30 o 31) cuenta como el 30.
 * '' si los datos no sirven.
 */
export function sumarPlazo30(finOriginal, meses, dias, diaLogico) {
  return avanzar360(finOriginal, meses, dias, diaLogico)?.fecha ?? ''
}
/** Días entre dos fechas con la regla de 30 días (como DAYS360 de Excel: no cuenta el día de partida). null si no sirven. */
export function dias360(desde, hasta) {
  if (!fechaIsoValida(desde) || !fechaIsoValida(hasta)) return null
  const n = (s) => parte(s).y * 360 + (parte(s).m - 1) * 30 + dia360(s)
  return n(hasta) - n(desde)
}

const redondear = (x) => Math.round(x)

/**
 * El cálculo de la adición: nuevo fin y los pagos nuevos (un pago por mes calendario, de 30 días contados con la regla legal), desde el día siguiente al fin original.
 * Si el fin original cae a mitad de mes, ese mes se REPARTE POR DÍAS entre el RP 1 (los días del contrato original, ya pagados en el pago anterior) y el RP 2 (los días de la adición):
 * el valor del pago nuevo es lo que paga la adición (RP 2), y `reparto` guarda el mes completo [{ rp, valor, dias, adicion }].
 * Redondeo: cada pago es ROUND(mensualidad × días / 30); el último absorbe hasta 1 peso de sobrante para que sumen EXACTO el valor de la adición. Si la diferencia es mayor, no se
 * toca nada (el valor del documento no sigue la fórmula) y `diferencia` lo dice.
 * o = { finOriginal, meses, dias, valorAdicion, mensualidad, rp1, rp2, numeroAdicion } → { ok, finNuevo, totalDias, filas, suma, diferencia, formula }
 */
export function calcularAdicion(o) {
  const fin = o?.finOriginal
  // diaFin (opcional, de finLogico360): el día lógico 29/30 de febrero que la fecha guardada (28/29-feb) no puede decir
  const diaFin = Number.isInteger(o?.diaFin) && o.diaFin >= 1 && o.diaFin <= 30 && fechaIsoValida(fin) && esFinDeMes(fin) ? o.diaFin : undefined
  const av = avanzar360(fin, o?.meses ?? 0, o?.dias ?? 0, diaFin)
  const valor = Number.isSafeInteger(o?.valorAdicion) && o.valorAdicion > 0 ? o.valorAdicion : null
  if (!av || valor === null) return { ok: false, finNuevo: '', totalDias: 0, filas: [], suma: 0, diferencia: 0, formula: null }
  const totalDias = Number(o.meses) * 30 + Number(o.dias)
  const m = Number.isSafeInteger(o.mensualidad) && o.mensualidad > 0 ? o.mensualidad : null
  const rp1 = String(o.rp1 ?? '')
  const rp2 = String(o.rp2 ?? '')
  const fn = parte(av.fecha)
  // el primer día de la adición
  let sy
  let sm
  let sN
  let desde
  const dFin = diaFin ?? dia360(fin)
  if (dFin === 30) {
    const f = parte(fin)
    sy = f.m === 12 ? f.y + 1 : f.y
    sm = f.m === 12 ? 1 : f.m + 1
    sN = 1
    desde = iso(sy, sm, 1)
  } else if (esFinDeMes(fin)) {
    // fin en el día lógico 29 de febrero (guardado 28 o 29-feb): queda 1 día lógico (el 30) de ESE mes, que se paga en el primer periodo
    const f = parte(fin)
    sy = f.y
    sm = f.m
    sN = dFin + 1
    desde = fin
  } else {
    desde = sumarDias(fin, 1)
    const p = parte(desde)
    sy = p.y
    sm = p.m
    sN = dFin + 1
  }
  const periodos = []
  let y = sy
  let mes = sm
  while ((y < fn.y || (y === fn.y && mes <= fn.m)) && periodos.length < 120) {
    const primero = periodos.length === 0
    const ultimo = y === fn.y && mes === fn.m
    const a = primero ? sN : 1
    const b = ultimo ? av.dia360 : 30
    const dias = b - a + 1
    if (dias >= 1) periodos.push({ desde: primero ? desde : iso(y, mes, 1), hasta: ultimo ? av.fecha : iso(y, mes, ultimoDia(y, mes)), dias, primero, ultimo, sN: a })
    if (mes === 12) [y, mes] = [y + 1, 1]
    else mes++
  }
  const suma0 = periodos.reduce((s, p) => s + p.dias, 0)
  if (!periodos.length || suma0 !== totalDias || periodos.length > MAX_PAGOS_ADICION) return { ok: false, finNuevo: av.fecha, totalDias, filas: [], suma: 0, diferencia: 0, formula: null }
  const formula = m === null ? null : redondear((m * totalDias) / 30)
  let acumDias = 0
  let acumValor = 0
  const filas = periodos.map((p, i) => {
    let v
    if (m !== null) v = redondear((m * p.dias) / 30)
    else {
      acumDias += p.dias
      const cum = redondear((valor * acumDias) / totalDias)
      v = cum - acumValor
      acumValor = cum
    }
    const f = { item: i + 1, fecha: '', desde: p.desde, hasta: p.hasta, dias: p.dias, valor: v, descripcion: '', reparto: [], origen: 'calculado' }
    f.descripcion = `Adición ${o.numeroAdicion ?? ''}: del ${dmy(p.desde)} al ${dmy(p.hasta)} (${p.dias} días)`.replace('Adición :', 'Adición:')
    if (p.primero && p.sN > 1) {
      const d1 = p.sN - 1
      const v1 = m !== null && d1 + p.dias === 30 ? m - v : m !== null ? redondear((m * d1) / 30) : 0
      f.reparto = [{ rp: rp1, valor: v1, dias: d1, adicion: false }, { rp: rp2, valor: v, dias: p.dias, adicion: true }]
    } else f.reparto = [{ rp: rp2, valor: v, dias: p.dias, adicion: true }]
    return f
  })
  const bruta = filas.reduce((s, f) => s + f.valor, 0)
  const diferencia = valor - bruta
  if (diferencia !== 0 && Math.abs(diferencia) <= 1) {
    const u = filas[filas.length - 1]
    u.valor += diferencia
    u.reparto[u.reparto.length - 1].valor += diferencia
  }
  const suma = filas.reduce((s, f) => s + f.valor, 0)
  if (o.pagoUnico === true) aplicarPagoUnico(filas, { rp1, rp2, ultimoPago: o.ultimoPago, saldos: o.saldos === true }) // NOVEDAD:contratos-adiciones-pago-unico; NOVEDAD:contratos-cronograma-saldos (saldos)
  return { ok: true, finNuevo: av.fecha, totalDias, filas, suma, diferencia, formula }
}

// ---------- NOVEDAD:contratos-adiciones-pago-unico ----------
// Regla del dueño (general): cada pago sale de un RP. Lo anterior al inicio de la adición es del RP 1 y lo posterior del RP 2; el mes donde el RP cambia es UN SOLO pago (una fecha de pago,
// un valor total) y el reparto RP 1 / RP 2 es solo informativo. DECISIÓN: la unión es de CÁLCULO Y PRESENTACIÓN, nunca de dato guardado: lo guardado (el pago parcial del acta y el pago calculado de
// la adición, con su reparto) no se toca ni se migra; se unen al leerlos (unirPagosAdiciones) y en la vista previa (calcularAdicion con pagoUnico). Sin la novedad nada de esto se llama.
const mismoMes = (a, b) => a.slice(0, 7) === b.slice(0, 7)
const entero = (x) => Number.isSafeInteger(x)
/** El RP del que sale un pago: «RP 1 (1370)», «RP 2 (10027)» o, si el mes se reparte, «RP 1 (1370) y RP 2 (10027)». */
export function rpTexto(reparto, { sinNumero = false } = {}) {
  // NOVEDAD:contratos-cronograma-saldos (sinNumero): los días de la adición sin número de RP 2 se llaman «RP 2 (sin número)» y no «RP 1»
  return (Array.isArray(reparto) ? reparto : []).map((r) => `${r.adicion ? 'RP 2' : 'RP 1'}${r.rp ? ` (${r.rp})` : sinNumero && r.adicion ? ' (sin número)' : ''}`).join(' y ')
}
/** ¿El pago calculado `cur` es la segunda mitad del mes que `prev` empezó (cambio de RP a mitad de mes, con RP 2 conocido)? Si no hay RP 2 o la adición empieza justo al inicio de un mes, no. */
function seUnen(prev, cur, sinNumero = false) {
  if (!prev || !cur || cur.origen !== 'calculado') return false
  const r = cur.reparto
  // NOVEDAD:contratos-cronograma-saldos (sinNumero): la unión del mes del cambio ya no exige el número del RP 2
  if (!Array.isArray(r) || r.length !== 2 || r[0].adicion !== false || r[1].adicion !== true || (!sinNumero && !String(r[1].rp ?? ''))) return false
  if (!fechaIsoValida(prev.desde) || !fechaIsoValida(prev.hasta) || !fechaIsoValida(cur.desde)) return false
  if (!entero(prev.valor) || !entero(cur.valor)) return false
  const contiguo = sumarDias(prev.hasta, 1) === cur.desde || prev.hasta === cur.desde
  return contiguo && mismoMes(prev.desde, cur.desde) && mismoMes(prev.hasta, cur.desde)
}
/** Vista previa: cada pago nuevo dice su RP; sin RP 2 todo sale del RP 1; si el cambio cae a mitad de mes, el primer pago se une al parcial ya cargado (`ultimoPago`, el último del cronograma). */
function aplicarPagoUnico(filas, { rp1, rp2, ultimoPago, saldos = false }) {
  const sinRp2 = !rp2 && !saldos // NOVEDAD:contratos-cronograma-saldos: con ella, sin RP 2 los días de la adición NO pasan a ser del RP 1: se llaman «RP 2 (sin número)»
  const base = Number.isInteger(ultimoPago?.item) ? ultimoPago.item : null
  let unido = false
  filas.forEach((f, i) => {
    if (sinRp2) f.reparto = [{ rp: rp1, valor: f.valor, dias: f.dias, adicion: false }]
    else if (i === 0 && base !== null && seUnen(ultimoPago, f, saldos)) {
      unido = true
      f.reparto = [{ ...f.reparto[0], valor: ultimoPago.valor }, f.reparto[1]]
      f.pago = { item: ultimoPago.item, desde: ultimoPago.desde, hasta: f.hasta, fecha: ultimoPago.fecha ?? '', descripcion: ultimoPago.descripcion ?? '', valor: ultimoPago.valor + f.valor }
    }
    f.rp = rpTexto(f.reparto, { sinNumero: saldos })
    if (base !== null) f.item = base + i + 1 - (unido ? 1 : 0)
  })
}

/**
 * NOVEDAD:contratos-adiciones-pago-unico — el cronograma tal como se LEE (los datos guardados no cambian): donde el RP cambia a mitad de mes, el pago parcial del mes y el calculado del resto se unen
 * en UN pago (periodo y valor del mes completo; conserva la fecha de pago y el texto del informe del parcial) con el reparto por RP; los pagos siguientes se renumeran (solo si hubo unión).
 * Sin RP 2 en la adición, todo sale del RP 1 y nada se une. Cada pago trae `rp` (de qué RP sale). Soporta varias adiciones seguidas.
 * pagos = [{ item, fecha, desde, hasta, valor, descripcion, origen, reparto? }] → mismos pagos, unidos y renumerados. Nunca lanza.
 */
export function unirPagosAdiciones(pagos, { rpActa = '', saldos = false, adiciones = null } = {}) {
  // NOVEDAD:adiciones-rp2-numero-despues (adiciones, solo con saldos): [{ numeroAdicion, rp2: { numero } }]. Si el número del RP 2 se escribió DESPUÉS de guardar la adición, los pagos que se guardaron sin él (rp vacío
  // en su reparto) se leen con el número ya escrito: se rellena al leer, nunca se migra ni se toca lo guardado (ni lo pagado). Sin partes vacías o sin número escrito, todo igual que antes.
  const numerosRp2 = saldos && Array.isArray(adiciones) ? new Map(adiciones.filter((a) => a && Number.isInteger(Number(a.numeroAdicion))).map((a) => [Number(a.numeroAdicion), String(a.rp2?.numero ?? '')])) : null
  // NOVEDAD:contratos-cronograma-saldos (saldos): el pago unido dice `unido: true`, trae los `ids` guardados que lo forman y cada parte del reparto sabe si ya está pagada (`pagado`) y de qué tramo viene (`tramo`:
  // 0 = el RP del acta, 1 = el de la primera adición…, por orden de aparición; así los saldos acumulan cada parte por su ORIGEN y no por la fecha). `pagado` y `pagadoParcial` salen de TODAS las filas guardadas que forman
  // el pago y, si el pago está completo, su metadata (quién, cuándo, fecha real) es la de la fila que lo completó. Sin la opción, todo igual que antes.
  // (La rama «sin número de RP 2» es heredada e inerte con la regla «una adición exige su RP 2 con número»: el servidor ya no guarda adiciones sin él; queda solo para leer datos viejos.)
  const lista = Array.isArray(pagos) ? [...pagos].filter((p) => p && typeof p === 'object').sort((a, b) => Number(a.item) - Number(b.item)) : []
  const salida = []
  const filasDe = [] // saldos: las filas guardadas de cada pago de salida
  const tramos = [String(rpActa ?? '')]
  // Un número que aparece en dos RP (datos viejos repetidos) no identifica un tramo: esas partes se asignan por la IDENTIDAD de su tramo (la adición de la que salen, que dice «Adición N:» en la descripción del pago). Con números distintos, todo igual que siempre.
  const numerosDePagos = new Map()
  // toda adición que aparece en los pagos cuenta (con o sin número): el orden sale de «Adición N:», nunca de la posición entre las que tienen número
  if (saldos) for (const q of lista) { const mq = q.origen === 'calculado' ? /^Adición (\d{1,3}):/.exec(String(q.descripcion ?? '')) : null; if (!mq) continue; const n = Number(mq[1]); const rq = Array.isArray(q.reparto) ? q.reparto.find((r) => r.adicion && r.rp) : null; if (rq || !numerosDePagos.has(n)) numerosDePagos.set(n, rq ? String(rq.rp) : numerosDePagos.get(n) ?? '') }
  const mapaRp = numerosRp2 ?? numerosDePagos
  const cuentaRp = new Map()
  if (saldos) for (const k of [String(rpActa ?? ''), ...mapaRp.values()]) if (k) cuentaRp.set(k, (cuentaRp.get(k) ?? 0) + 1)
  const ordenAdic = [...mapaRp.keys()].sort((a, b) => a - b)
  const tramoPart = (p, r) => {
    const k = String(r.rp ?? '')
    if (!k || (cuentaRp.get(k) ?? 0) < 2) return tramoDe(r.rp)
    const m = /^Adición (\d{1,3}):/.exec(String(p.descripcion ?? ''))
    const i = m ? ordenAdic.indexOf(Number(m[1])) : -1
    return i < 0 ? undefined : r.adicion ? i + 1 : i
  }
  const tramoDe = (rp) => {
    const k = String(rp ?? '')
    if (!k) return undefined
    const i = tramos.indexOf(k)
    if (i >= 0) return i
    tramos.push(k)
    return tramos.length - 1
  }
  let unidos = 0
  let rpActual = String(rpActa ?? '')
  const rt = (r) => rpTexto(r, { sinNumero: saldos })
  for (const p of lista) {
    let reparto = Array.isArray(p.reparto) ? p.reparto.map((r) => ({ ...r })) : []
    if (numerosRp2 && p.origen === 'calculado') reparto = rellenarRpDeAdicion(reparto, p.descripcion, numerosRp2, String(rpActa ?? '')) // NOVEDAD:adiciones-rp2-numero-despues
    if (!saldos && p.origen === 'calculado' && reparto.some((r) => r.adicion && !r.rp)) {
      // sin RP 2: todo sale del RP 1 (el del tramo anterior)
      const rp1 = String(reparto.find((r) => !r.adicion)?.rp || rpActual)
      const propios = reparto.filter((r) => r.adicion) // lo de este pago (los días del RP 1 ya están en el pago anterior)
      const suma = (k) => propios.reduce((s, r) => (entero(s) && entero(r[k]) ? s + r[k] : null), 0)
      reparto = [{ rp: rp1, valor: suma('valor'), dias: suma('dias'), adicion: false }]
    }
    const pagadoP = Boolean(p.pagadoEn)
    const prev = salida.at(-1)
    if (prev && seUnen(prev, { ...p, reparto }, saldos)) {
      // el mes compartido es un solo pago: el parcial de antes (con su fecha e informe) y el resto del mes
      const filas = filasDe.at(-1)
      const nuevo = saldos ? { ...reparto[1], pagado: pagadoP, tramo: tramoPart(p, reparto[1]) } : reparto[1]
      const antes = prev.valor
      prev.hasta = p.hasta
      prev.valor += p.valor
      prev.reparto = prev.reparto?.length ? [...prev.reparto, nuevo] : [saldos ? { ...reparto[0], valor: antes, pagado: pagadoDe(filas[0]), tramo: tramoPart(p, reparto[0]) } : { ...reparto[0], valor: antes }, nuevo]
      prev.rp = rt(prev.reparto)
      if (saldos) {
        filas.push(p)
        prev.unido = true
        prev.ids = [...(prev.ids ?? []), p.id].filter((x) => x !== undefined)
        completarPago(prev, filas)
      }
      unidos++
      rpActual = String(nuevo.rp ?? rpActual)
      continue
    }
    const sale = { ...p, item: Number(p.item) - unidos, rp: reparto.length ? rt(reparto) : `RP 1${rpActual ? ` (${rpActual})` : ''}` }
    if (reparto.length) sale.reparto = saldos ? reparto.map((r) => ({ ...r, pagado: pagadoP, tramo: tramoPart(p, r) })) : reparto
    if (saldos) {
      Object.assign(sale, { ids: p.id === undefined ? [] : [p.id], pagado: pagadoP, unido: false, pagadoParcial: false })
      filasDe.push([p])
    }
    const ultimo = reparto.at(-1)
    if (ultimo && ultimo.rp) rpActual = String(ultimo.rp)
    salida.push(sale)
  }
  return salida
}
/** NOVEDAD:adiciones-rp2-numero-despues — rellena las partes de un pago calculado que se guardaron sin número de RP: las de la adición N con el RP 2 de N y las del RP anterior con el de la adición anterior (o el del acta). La adición sale de «Adición N:» al inicio de la descripción. */
function rellenarRpDeAdicion(reparto, descripcion, numeros, rpActa) {
  const m = /^Adición (\d{1,3}):/.exec(String(descripcion ?? ''))
  if (!m || !reparto.some((r) => !r.rp)) return reparto
  const n = Number(m[1])
  const anteriores = [...numeros.keys()].filter((k) => k < n)
  const previo = anteriores.length ? numeros.get(Math.max(...anteriores)) : rpActa
  return reparto.map((r) => (r.rp ? r : { ...r, rp: (r.adicion ? numeros.get(n) : previo) || '' }))
}
const pagadoDe = (fila) => Boolean(fila?.pagadoEn)
/** NOVEDAD:contratos-cronograma-saldos — `pagado` y `pagadoParcial` del pago unido salen de TODAS sus filas guardadas; completo = la metadata es la de la fila que lo completó (la marcada más tarde); incompleto = sin metadata. */
function completarPago(pago, filas) {
  const marcadas = filas.filter(pagadoDe)
  pago.pagado = marcadas.length === filas.length
  pago.pagadoParcial = marcadas.length > 0 && !pago.pagado
  if (pago.pagado) {
    const ultima = marcadas.reduce((a, b) => (String(b.pagadoEn) > String(a.pagadoEn) ? b : a))
    Object.assign(pago, { pagadoEn: ultima.pagadoEn, pagadoPor: ultima.pagadoPor ?? null, fechaPagoReal: ultima.fechaPagoReal ?? '' })
  } else {
    delete pago.pagadoEn
    delete pago.pagadoPor
    delete pago.fechaPagoReal
  }
}

/**
 * NOVEDAD:contratos-cronograma-saldos — «un pago no puede tener dos adiciones»: un pago mezcla a lo sumo el RP del tramo anterior con el RP de UNA adición. Con la adición nueva `filas` (calcularAdicion con
 * pagoUnico y saldos) y el último pago del cronograma TAL COMO SE LEE, ¿el primer pago nuevo se uniría a uno que ya tiene dos partes (tres RP en un pago)? → { item } del pago afectado o null.
 */
export function pagoMezclaDosAdiciones(ultimoPago, filas) {
  const primera = Array.isArray(filas) ? filas[0] : null
  if (!primera?.pago || !ultimoPago) return null
  return Array.isArray(ultimoPago.reparto) && ultimoPago.reparto.length >= 2 ? { item: ultimoPago.item } : null
}
/** NOVEDAD:contratos-cronograma-saldos — la adición tal como se LEERÍA unida al último pago: solo para revisar la regla «un pago, una adición»; nunca se guarda. */
export const calcularAdicionUnida = (o, ultimoPago) => calcularAdicion({ ...o, pagoUnico: true, saldos: true, ultimoPago })
export const MENSAJE_DOS_ADICIONES = (item) => `Esta adición haría que el pago ${item} tenga días del RP anterior, de una adición ya cargada y de esta: un pago solo puede mezclar el RP anterior con el RP de UNA adición. Corrige el plazo o las fechas de esta adición (la anterior termina dentro del mismo mes en que empieza esta) y vuelve a intentarlo.`

// ---------- el texto ----------
const exec = (re, s, desde = 0) => {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  r.lastIndex = desde
  return r.exec(s)
}
const plano = (entrada) => limpiarTexto(String(entrada ?? '').slice(0, MAX_TEXTO)).replace(/\s+/g, ' ').trim()

/** 'ilegible' | 'fragmentado' | null (igual que el contrato y el acta). */
export function legibilidadAdicion(entrada) {
  return legibilidad(plano(entrada))
}

const ETIQUETAS = [
  ['numeroProceso', /proceso\s{0,2}no\.?\s{0,2}:?/],
  ['numeroContrato', /\bcontrato\s{0,2}no\.?\s{0,2}:?/],
  ['modalidad', /modalidad\s{1,3}de\s{1,3}contratacion\s{0,2}:?/],
  ['justificacion', /justificacion\s{1,3}de\s{1,3}la\s{1,3}modalidad\s{0,2}:?/],
  ['contratante', /\bcontratante\s{0,2}:?/],
  ['contratista', /\bcontratista\s{0,2}:?/],
  ['objeto', /\bobjeto\s{0,2}:?/],
  ['valorInicial', /valor\s{1,3}inicial\s{1,3}del\s{1,3}contrato\s{0,2}:?/],
  ['valorAdicion', /valor\s{1,3}adicional\s{0,2}:?/],
  ['valorTotal', /valor\s{1,3}total\s{1,3}del\s{1,3}contrato\s{0,2}:?/],
  ['plazoInicial', /plazo\s{1,3}inicial\s{0,2}:?/],
  ['plazoAdicional', /plazo\s{1,3}adicional\s{0,2}:?/],
  ['plazoTotal', /plazo\s{1,3}total\s{0,2}:?/],
]
const RE_CDP = /certificado\s{1,3}de\s{1,3}disponibilidad\s{1,3}presupuestal\s{0,3}(?:n|no|nro|numero)?\s{0,3}[.°º:]?\s{0,3}(\d{1,12})\s{1,3}del?\s{1,3}(\d{1,2})\s{1,3}de\s{1,3}([a-z]+)\s{1,3}de\s{1,3}(\d{4})/g

// NOVEDAD:contratos-adiciones-fechas — solo con opciones.fechasNumericas (el servidor lo pasa cuando la novedad está aprobada); sin ella, el lector es idéntico al de siempre.
// Las fechas numéricas son SIEMPRE día/mes/año (formato colombiano): «05/11/2026», «05-11-2026» o «05.11.2026». Una fecha imposible (31/02, mes 13) queda vacía.
const FECHA_LETRAS = String.raw`(\d{1,2})\s{1,3}de\s{1,3}([a-z]+)\s{1,3}de\s{1,3}(\d{4})`
const FECHA_NUM = String.raw`(\d{1,2})\s{0,2}[/.-]\s{0,2}(\d{1,2})\s{0,2}[/.-]\s{0,2}(\d{4})`
const RE_CDP_FECHAS = new RegExp(String.raw`certificado\s{1,3}de\s{1,3}disponibilidad\s{1,3}presupuestal\s{0,3}(?:n|no|nro|numero)?\s{0,3}[.°º:]?\s{0,3}(\d{1,12})\s{1,3}del?\s{1,3}(?:${FECHA_LETRAS}|${FECHA_NUM}|(\d{4})(?![\d/.-]))`, 'g')
const RE_SUSCRIPCION_FECHAS = new RegExp(String.raw`fecha\s{1,3}de\s{1,3}suscripcion(?:\s{1,3}de\s{1,3}la\s{1,3}adicion)?\s{0,3}:?\s{0,3}(?:${FECHA_LETRAS}|${FECHA_NUM})`)
/** «05» «11» «2026» (día, mes, año) → «2026-11-05»; '' si no es una fecha real (mismos años que fechaDeTexto). */
function fechaDiaMesAnio(dia, mes, anio) {
  const d = Number(dia)
  const m = Number(mes)
  const a = Number(anio)
  if (![d, m, a].every(Number.isInteger) || a < 1990 || a > 2100 || m < 1 || m > 12 || d < 1) return ''
  const f = new Date(Date.UTC(a, m - 1, d))
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : ''
}
/** La fecha de una coincidencia con grupos [letras(3), numérica(3)] desde la posición i: '' si no hay o no es válida. */
function fechaDeGrupos(m, i) {
  if (m[i] !== undefined) return fechaDeTexto(m[i], m[i + 1], m[i + 2])
  if (m[i + 3] !== undefined) return fechaDiaMesAnio(m[i + 3], m[i + 4], m[i + 5])
  return ''
}

/** NOVEDAD:contratos-adiciones-rp2-valor — si el anexo no trae el valor del RP 2, se propone el valor de la adición (editable); si lo trae, se respeta. Devuelve los mismos campos. */
export function proponerValorRp2(campos) {
  if (campos?.rp2 && campos.rp2.valor === null && Number.isSafeInteger(campos.valorAdicion)) campos.rp2.valor = campos.valorAdicion
  return campos
}

function analizar(entrada, opciones = {}) {
  const numericas = opciones?.fechasNumericas === true // NOVEDAD:contratos-adiciones-fechas
  const adv = []
  const aviso = (campo, nivel, mensaje) => adv.push({ campo, nivel, mensaje })
  const campos = camposAdicionVacios()
  const base0 = plano(entrada)
  const leg = legibilidad(base0)
  if (leg === 'ilegible') return { ok: false, ilegible: true, motivo: MENSAJE_ILEGIBLE, campos, advertencias: adv }
  if (leg === 'fragmentado') return { ok: false, ilegible: false, fragmentado: true, motivo: MENSAJE_FRAGMENTADO, campos, advertencias: adv }
  const base = base0
  const sa = sinAcentos(base)
  if (!/adicion/.test(sa) || !/valor\s{1,3}adicional/.test(sa) || !/plazo\s{1,3}adicional/.test(sa)) return { ok: false, ilegible: false, motivo: MENSAJE_NO_ES_ADICION, campos, advertencias: adv }

  // número de la adición: «ANEXO ADICIÓN Y PRORROGA No. 1 AL CONTRATO …»
  const na = exec(/(?:adicion(?:\s{1,3}y\s{1,3}prorroga)?|prorroga|modificacion|otrosi)\s{1,3}n(?:o|ro|umero)?\.?\s{0,3}[°º]?\s{0,3}(\d{1,3})\s{1,3}al\s{1,3}contrato/, sa)
  campos.numeroAdicion = na ? String(Number(na[1])) : ''
  if (!campos.numeroAdicion) aviso('numeroAdicion', 'error', 'No se encontró el número de la adición.')

  // la tabla de arriba, por etiquetas EN ORDEN
  const ini = exec(/proceso\s{0,2}no\.?\s{0,2}:?/, sa)
  const finTabla = ini ? (exec(/entre los suscritos/, sa, ini.index)?.index ?? Math.min(sa.length, ini.index + 5000)) : -1
  const tab = {}
  if (ini) {
    const hall = []
    let pos = ini.index
    for (const [k, re] of ETIQUETAS) {
      const m = exec(re, sa, pos)
      if (!m || m.index >= finTabla) continue
      hall.push({ k, i: m.index, f: m.index + m[0].length })
      pos = m.index + m[0].length
    }
    hall.forEach((h, i) => {
      const fin = i + 1 < hall.length ? hall[i + 1].i : finTabla
      tab[h.k] = { base: base.slice(h.f, Math.min(fin, h.f + (h.k === 'objeto' ? 3000 : 700))).trim(), sa: sa.slice(h.f, Math.min(fin, h.f + (h.k === 'objeto' ? 3000 : 700))).trim() }
    })
  } else aviso('general', 'revisar', 'No se encontró la tabla de datos de la adición.')
  const t = (k) => tab[k]?.base ?? ''

  const proc = t('numeroProceso').replace(/\s+/g, '')
  campos.numeroProceso = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,38}$/.test(proc) ? proc.toUpperCase() : ''
  const rawNum = t('numeroContrato').slice(0, 40)
  campos.numeroContrato = normalizarNumeroContrato(rawNum)
  if (!/^\d{4,30}$/.test(campos.numeroContrato)) {
    const h = exec(/contrato\s{1,3}electronico\s{1,3}no\.?\s{0,3}([0-9 ]{4,30}?)\s{1,3}de\s{1,3}prestacion/, sa)
    campos.numeroContrato = h ? normalizarNumeroContrato(h[1]) : ''
  }
  if (!/^\d{4,30}$/.test(campos.numeroContrato)) {
    campos.numeroContrato = ''
    aviso('numeroContrato', 'error', 'No se encontró el número del contrato.')
  }
  // contratista e identificación: «NOMBRE, IDENTIFICADO(A) CON CEDULA DE CIUDADANÍA No. 1.065.203.760 EXPEDIDA EN …»
  const c = t('contratista')
  const nom = exec(/\s{0,2},?\s{0,2}identificad/, tab.contratista?.sa ?? '')
  campos.contratista = (nom ? c.slice(0, nom.index) : c).replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!campos.contratista || campos.contratista.length >= 120) {
    campos.contratista = ''
    aviso('contratista', 'revisar', 'No se encontró el nombre de la persona contratista.')
  }
  const id = exec(/(?:ciudadania|extranjeria|pasaporte|identidad)\s{0,3}n(?:o|ro|umero)?\.?\s{0,3}[°º:]?\s{0,3}([0-9][0-9.\s]{3,18}[0-9])/, tab.contratista?.sa ?? '')
  campos.identificacion = id ? soloDigitos(id[1], 15) : ''
  if (!/^\d{5,15}$/.test(campos.identificacion)) {
    campos.identificacion = ''
    aviso('identificacion', 'error', 'No se encontró la identificación de la persona contratista.')
  }
  campos.objeto = t('objeto').replace(/\s+/g, ' ').slice(0, 3000)
  if (!campos.objeto) aviso('objeto', 'info', 'No se encontró el objeto de la adición.')

  const pesosDe = (k) => dineroDetalle(t(k))?.pesos ?? null
  campos.valorInicial = pesosDe('valorInicial')
  campos.valorAdicion = pesosDe('valorAdicion')
  campos.valorTotal = pesosDe('valorTotal')
  if (campos.valorAdicion === null) {
    // la cláusula SEGUNDO: «ADICIONAR al valor inicial del Contrato en la suma de … ($ 10.169.080,00)»
    const s2 = exec(/adicionar\s{1,3}al\s{1,3}valor\s{1,3}inicial\s{1,3}del\s{1,3}contrato\s{1,3}en\s{1,3}la\s{1,3}suma\s{1,3}de[^$]{0,300}\$\s{0,3}([0-9][0-9.,]{3,20})/, sa)
    campos.valorAdicion = s2 ? (dineroDetalle(`$ ${s2[1]}`)?.pesos ?? null) : null
  }
  if (campos.valorAdicion === null) aviso('valorAdicion', 'error', 'No se encontró el valor de la adición.')
  if (campos.valorInicial === null) aviso('valorInicial', 'info', 'No se encontró el valor inicial del contrato.')
  if (campos.valorTotal === null) aviso('valorTotal', 'info', 'No se encontró el nuevo valor total del contrato.')
  const pl = (k) => {
    const p = parsearPlazo(t(k).slice(0, 120))
    return p && p.meses + p.dias > 0 ? p : null
  }
  const pa = pl('plazoAdicional')
  if (pa) [campos.plazoMeses, campos.plazoDias] = [pa.meses, pa.dias]
  else {
    const s1 = exec(/prorrogar\s{1,3}al\s{1,3}plazo\s{1,3}inicial\s{1,3}del\s{1,3}contrato\s{1,3}(.{3,90}?)\s{1,3}calendario/, sa)
    const p1 = s1 ? parsearPlazo(base.slice(s1.index + s1[0].indexOf(s1[1]), s1.index + s1[0].indexOf(s1[1]) + s1[1].length)) : null
    if (p1 && p1.meses + p1.dias > 0) [campos.plazoMeses, campos.plazoDias] = [p1.meses, p1.dias]
    else aviso('plazoMeses', 'error', 'No se encontró el plazo adicional.')
  }
  const pi = pl('plazoInicial')
  if (pi) [campos.plazoInicialMeses, campos.plazoInicialDias] = [pi.meses, pi.dias]
  const pt = pl('plazoTotal')
  if (pt) [campos.plazoTotalMeses, campos.plazoTotalDias] = [pt.meses, pt.dias]

  // mensualidad (solo para verificar): «MENSUALIDADES CUMPLIDAS, equivalentes a la suma de … ($ 3.861.676,00)»
  const me = exec(/mensualidades\s{1,3}cumplidas,?\s{1,3}equivalentes\s{1,3}a\s{1,3}la\s{1,3}suma\s{1,3}de[^$]{0,300}\$\s{0,3}([0-9][0-9.,]{3,20})/, sa)
  campos.mensualidad = me ? (dineroDetalle(`$ ${me[1]}`)?.pesos ?? null) : null

  // CDP de la adición: SOLO el de «IMPUTACIÓN PRESUPUESTAL» (el de la cláusula 3 puede traer dos fechas: el inicial y el nuevo)
  const ip = exec(/imputacion\s{1,3}presupuestal/, sa)
  let cdpM = null
  let desde = 0
  if (ip) {
    desde = ip.index
    cdpM = exec(numericas ? RE_CDP_FECHAS : RE_CDP, sa.slice(0, ip.index + 900), ip.index)
  }
  if (!cdpM) {
    const c3 = exec(/clausula\s{1,3}3\s{0,3}[-–]?\s{0,3}valor\s{1,3}del\s{1,3}contrato/, sa)
    const zona = c3 ? sa.slice(c3.index, c3.index + 1500) : ''
    const todos = [...zona.matchAll(numericas ? RE_CDP_FECHAS : RE_CDP)].slice(0, 5)
    if (todos.length) {
      cdpM = Object.assign([...todos[todos.length - 1]], { index: (c3?.index ?? 0) + todos[todos.length - 1].index })
      desde = cdpM.index
      aviso('cdp', 'revisar', 'No se encontró la imputación presupuestal de la adición; se tomó el último CDP de la cláusula del valor. Compruébalo.')
    }
  }
  if (cdpM) {
    campos.cdp = { numero: cdpM[1], valor: null, fecha: numericas ? fechaDeGrupos(cdpM, 2) : fechaDeTexto(cdpM[2], cdpM[3], cdpM[4]) }
    // NOVEDAD:contratos-adiciones-fechas: si se leyó el número pero no la fecha (solo el año, o una fecha imposible), se avisa; nunca se toma la del contrato inicial
    if (numericas && !campos.cdp.fecha) aviso('cdp.fecha', 'revisar', `Se leyó el CDP ${cdpM[1]} de la adición, pero no su fecha completa (o no es una fecha válida): escríbela a mano.`)
    const r = exec(/con\s{1,3}rubro\s{1,3}presupuestal\s{0,3}([0-9][0-9a-z .-]{3,100}?)\s{1,3}por\s{1,3}concepto/, sa, desde)
    if (r && r.index - desde < 900) campos.rubro = r[1].replace(/\s+/g, '').slice(0, 120)
  } else aviso('cdp', 'revisar', 'No se encontró el CDP de la adición (número y fecha).')

  const fs = exec(numericas ? RE_SUSCRIPCION_FECHAS : /fecha\s{1,3}de\s{1,3}suscripcion(?:\s{1,3}de\s{1,3}la\s{1,3}adicion)?\s{0,3}:?\s{0,3}(\d{1,2})\s{1,3}de\s{1,3}([a-z]+)\s{1,3}de\s{1,3}(\d{4})/, sa)
  campos.fechaSuscripcion = fs ? (numericas ? fechaDeGrupos(fs, 1) : fechaDeTexto(fs[1], fs[2], fs[3])) : ''
  if (!campos.fechaSuscripcion) aviso('fechaSuscripcion', 'info', 'La adición no trae la fecha de suscripción.')
  const sp = exec(/nuevo\s{1,3}supervisor\s{0,3}(?:es|sera|:)?\s{0,3}([^.,;:]{5,100})/, sa)
  if (sp) campos.supervisor = base.slice(sp.index + sp[0].indexOf(sp[1]), sp.index + sp[0].indexOf(sp[1]) + sp[1].length).replace(/\s+/g, ' ').trim()
  // NOVEDAD:contratos-adiciones-rp2-valor: si el anexo no trae el valor del RP 2, se propone el de la adición (editable; si queda distinto, sigue el aviso «Revisar»); si lo trae, se respeta
  const rp2Lleno = opciones?.rp2Valor === true && campos.rp2.valor === null && Number.isSafeInteger(campos.valorAdicion) // true solo si el valor del RP 2 se llenó solo (no vino del anexo)
  if (opciones?.rp2Valor === true) proponerValorRp2(campos)
  return { ok: true, ilegible: false, campos, advertencias: adv, ...(rp2Lleno ? { rp2ValorAuto: true } : {}) }
}

/**
 * Lee el texto de la adición. Nunca lanza: { ok, ilegible?, fragmentado?, motivo?, campos, advertencias: [{ campo, nivel: 'error'|'revisar'|'info', mensaje }] }.
 * opciones.fechasNumericas (NOVEDAD:contratos-adiciones-fechas, solo si está aprobada): entiende también el CDP y la fecha de suscripción en dd/mm/aaaa.
 * opciones.rp2Valor (NOVEDAD:contratos-adiciones-rp2-valor, solo si está aprobada): el valor del RP 2 que el anexo no trae se llena con el valor de la adición.
 */
export function analizarAdicion(texto, opciones) {
  try {
    return analizar(texto, opciones)
  } catch {
    return { ok: false, ilegible: false, motivo: 'No se pudo leer la adición. Revisa que sea el anexo de adición.', campos: camposAdicionVacios(), advertencias: [] }
  }
}

// ---------- verificaciones contra el contrato ya cargado ----------
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')}`
const plazoTxt = (m, d) => [m ? `${m} mes${m === 1 ? '' : 'es'}` : '', d ? `${d} día${d === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ') || '0 días'

/**
 * Compara la adición con el contrato. contrato = { numeroDocumento, valorOriginal, valorAdiciones, plazoMeses, plazoDias, plazoAdicionalDias, mensualidad, cdpNumero, finActual, tieneActa,
 * numerosAdiciones: [n] } o null. opts = { yaCargada, hoy }. Devuelve advertencias { campo, nivel, mensaje }; los 'error' impiden guardar. NUNCA corrige nada: el documento manda.
 */
export function verificarAdicion(ad, contrato, calc, { yaCargada = false, hoy = '', rp2Exigido = false, rp2NumeroDespues = false } = {}) {
  const adv = []
  const a = (campo, nivel, mensaje) => adv.push({ campo, nivel, mensaje })
  const c = ad ?? camposAdicionVacios()
  const n = Number(c.numeroAdicion)
  if (!contrato) {
    a('numeroContrato', 'error', `Carga primero el contrato ${c.numeroContrato || ''}`.trim() + '.')
    return adv
  }
  if (String(contrato.numeroDocumento ?? '') !== String(c.identificacion ?? '')) a('identificacion', 'error', 'La cédula de la adición no es la del contrato cargado: esta adición no es de esa persona.')
  if (!contrato.tieneActa || !fechaIsoValida(contrato.finActual ?? '')) a('numeroContrato', 'error', 'Este contrato todavía no tiene su acta de inicio: la adición necesita sus fechas. Carga primero el acta.')
  const previas = Array.isArray(contrato.numerosAdiciones) ? contrato.numerosAdiciones : []
  if (yaCargada) a('numeroAdicion', 'info', 'Esta adición ya existía para ese contrato: no se cambia nada.')
  else if (Number.isInteger(n) && n >= 1) {
    const max = previas.length ? Math.max(...previas) : 0
    if (n < max) a('numeroAdicion', 'error', `El contrato ya tiene cargada la adición ${max}: carga las adiciones en orden.`)
    else if (n !== max + 1) a('numeroAdicion', 'revisar', `La adición ${n} no sigue a la última cargada (${max ? `la ${max}` : 'ninguna'}). Comprueba el número.`)
  }
  if (yaCargada) return adv
  if (hoy && fechaIsoValida(contrato.finActual ?? '') && hoy > contrato.finActual) a('fechaFin', 'revisar', `El contrato ya terminó el ${dmy(contrato.finActual)}: la adición se puede cargar, pero comprueba que sea la correcta.`)
  if (!(Number(c.plazoMeses) + Number(c.plazoDias) > 0)) a('plazoMeses', 'error', 'La adición debe traer un plazo adicional de al menos un día.')
  if (!Number.isSafeInteger(c.valorAdicion) || c.valorAdicion < 1) a('valorAdicion', 'error', 'La adición debe traer un valor adicional mayor que cero.')
  if (!c.cdp?.numero) a('cdp', 'revisar', 'No hay CDP para la adición: escríbelo a mano.')
  else if (contrato.cdpNumero && String(contrato.cdpNumero) === String(c.cdp.numero)) a('cdp', 'info', 'El CDP de la adición es el mismo del contrato inicial.')
  if (rp2Exigido) {
    // NOVEDAD:contratos-cronograma-saldos: una adición exige su RP 2 con número y con valor (error: no se guarda sin ellos)
    // NOVEDAD:adiciones-rp2-numero-despues: con ella el número del RP 2 puede quedar vacío (Revisar) y escribirse después; el valor sigue siendo obligatorio
    if (!c.rp2?.numero) a('rp2.numero', rp2NumeroDespues ? 'revisar' : 'error', rp2NumeroDespues ? 'Falta el número del RP 2: puedes guardar sin él.' : 'Escribe el número del RP 2: cada adición lleva su RP 2 con número y valor, y el anexo no lo trae.')
    if (!Number.isSafeInteger(c.rp2?.valor) || c.rp2.valor < 1) a('rp2.valor', 'error', 'Escribe el valor del RP 2: cada adición lleva su RP 2 con número y valor.')
  } else if (!c.rp2?.numero) a('rp2.numero', 'revisar', 'Escribe el número del RP 2 (el de la adición): el anexo no lo trae.')
  if (Number.isSafeInteger(c.valorAdicion) && Number.isSafeInteger(c.rp2?.valor) && c.rp2.valor !== c.valorAdicion) a('rp2.valor', 'revisar', `El valor del RP 2 (${pesos(c.rp2.valor)}) no es el de la adición (${pesos(c.valorAdicion)}).`)
  const previoValor = (contrato.valorOriginal ?? 0) + (contrato.valorAdiciones ?? 0)
  if (Number.isSafeInteger(c.valorTotal) && Number.isSafeInteger(c.valorAdicion) && Number.isSafeInteger(contrato.valorOriginal) && c.valorTotal !== previoValor + c.valorAdicion) a('valorTotal', 'revisar', `El nuevo valor total del anexo (${pesos(c.valorTotal)}) no es el valor anterior (${pesos(previoValor)}) más la adición (${pesos(c.valorAdicion)}).`)
  if (Number.isSafeInteger(c.valorInicial) && Number.isSafeInteger(contrato.valorOriginal) && c.valorInicial !== contrato.valorOriginal && c.valorInicial !== previoValor) a('valorInicial', 'revisar', `El valor inicial del anexo (${pesos(c.valorInicial)}) no es el del contrato cargado (${pesos(contrato.valorOriginal)}).`)
  if (Number.isSafeInteger(contrato.valorOriginal) && contrato.valorOriginal > 0 && Number.isSafeInteger(c.valorAdicion) && (contrato.valorAdiciones ?? 0) + c.valorAdicion > contrato.valorOriginal * LIMITE_ADICION) a('valorAdicion', 'revisar', `Las adiciones suman más del 50 % del valor inicial del contrato (${pesos((contrato.valorAdiciones ?? 0) + c.valorAdicion)} de ${pesos(contrato.valorOriginal)}): la ley lo limita. Comprueba.`)
  const totalPlazoDias = (contrato.plazoMeses ?? 0) * 30 + (contrato.plazoDias ?? 0) + (contrato.plazoAdicionalDias ?? 0) + Number(c.plazoMeses) * 30 + Number(c.plazoDias)
  if (c.plazoTotalMeses + c.plazoTotalDias > 0 && c.plazoTotalMeses * 30 + c.plazoTotalDias !== totalPlazoDias) a('plazoTotalMeses', 'revisar', `El plazo total del anexo (${plazoTxt(c.plazoTotalMeses, c.plazoTotalDias)}) no es el plazo anterior más el adicional (${plazoTxt(Math.floor(totalPlazoDias / 30), totalPlazoDias % 30)}).`)
  const m = Number.isSafeInteger(contrato.mensualidad) && contrato.mensualidad > 0 ? contrato.mensualidad : null
  if (m !== null && Number.isSafeInteger(c.mensualidad) && c.mensualidad !== m) a('mensualidad', 'revisar', `La mensualidad del anexo (${pesos(c.mensualidad)}) no es la del contrato (${pesos(m)}).`)
  if (m === null) a('valorAdicion', 'info', 'No se conoce la mensualidad del contrato: no se pudo comprobar el valor contra la fórmula.')
  // el valor contra la fórmula: ROUND(mensualidad × días de la adición / 30). El documento manda: solo se avisa.
  if (calc?.ok) {
    if (calc.formula !== null && Number.isSafeInteger(c.valorAdicion) && Math.abs(calc.formula - c.valorAdicion) > 1) a('valorAdicion', 'revisar', `Con la mensualidad (${pesos(m)}) por ${calc.totalDias} días la adición sería de ${pesos(calc.formula)}, pero el anexo dice ${pesos(c.valorAdicion)}. El documento manda; comprueba.`)
    if (calc.suma !== c.valorAdicion) a('cronograma', 'error', `La suma de los pagos nuevos (${pesos(calc.suma)}) no es el valor de la adición (${pesos(c.valorAdicion)}). Corrige el plazo o el valor.`)
    else if (calc.diferencia !== 0) a('cronograma', 'info', `El último pago absorbió ${pesos(Math.abs(calc.diferencia))} de redondeo para que los pagos sumen el valor de la adición.`)
  } else if (Number(c.plazoMeses) + Number(c.plazoDias) > 0 && contrato.tieneActa) a('cronograma', 'error', 'No se pudo calcular el nuevo fin ni los pagos nuevos con esos datos.')
  return adv
}

// ---------- NOVEDAD:contratos-adiciones-rp2-valor — partes puras de la pantalla (las usan Adiciones.tsx y las pruebas) ----------
/** El aviso local «Revisar» del valor del RP 2 (solo con la novedad aprobada: rp2On). valorRp2 y valorAdicion son números; null si no hay aviso. */
export function avisoRp2Valor({ rp2On, valorAdicion, valorRp2 }) {
  if (rp2On !== true || !Number.isSafeInteger(valorAdicion) || !Number.isSafeInteger(valorRp2) || valorRp2 === valorAdicion) return null
  return { campo: 'rp2.valor', nivel: 'revisar', mensaje: `El valor del RP 2 (${pesos(valorRp2)}) no es el de la adición (${pesos(valorAdicion)}).` }
}
/** ¿Al corregir el valor de la adición, el del RP 2 la sigue? Solo si se llenó solo (rp2Auto) y la persona no lo ha tocado. Si lo trajo el anexo, nunca. */
export function acompanaRp2({ rp2Auto, tocados }, campo) {
  return rp2Auto === true && campo === 'valorAdicion' && !(tocados ?? []).includes('rp2.valor')
}
/** Los avisos del servidor que siguen valiendo: sin lo que la persona ya tocó ni el cálculo viejo; con la novedad (rp2On) el de «rp2.valor» lo da siempre el aviso local (así no sale repetido). */
export function avisosServidorVigentes(adv, { tocados = [], rp2On = false } = {}) {
  const tocado = (c) => tocados.includes(c) || tocados.includes(String(c).split('.')[0])
  return (Array.isArray(adv) ? adv : []).filter((a) => !tocado(a.campo) && !(rp2On && a.campo === 'rp2.valor') && !(a.campo === 'cronograma' && (tocado('plazoMeses') || tocado('plazoDias') || tocado('valorAdicion'))))
}
