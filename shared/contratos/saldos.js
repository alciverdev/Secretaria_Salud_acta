// NOVEDAD:contratos-cronograma-saldos — el cronograma de pagos ES el control de pagos: de él salen los saldos por RP y por CDP.
// Solo funciones PURAS (sin base de datos, sin red). Nunca lanzan ni inventan: si falta el valor de un RP o de un CDP, ese saldo queda en «sin valor» (null), jamás en cero.
// Lo que sale del CDP es SIEMPRE «según los RP cargados» en este contrato: la disponibilidad real de un CDP depende de todos los compromisos de la entidad (otros contratos),
// que aquí no se conocen, así que NO es una disponibilidad verificada (`identificado: true`).
// Reglas del dueño (17-nov-2026): el valor de cada RP va aparte y lo que cambia con una adición es el valor del CONTRATO; el disponible del CDP = su valor − lo comprometido por sus RP (pagar solo mueve
// «pagado / por pagar»); el número y el valor de un CDP salen siempre del MISMO CDP; si el RP nuevo no cabe en el disponible del CDP existente se pregunta si el CDP nuevo cubre todo o se dividen los gastos,
// y los pagos consumen PRIMERO la parte del CDP existente y DESPUÉS la del CDP nuevo.

const entero = (x) => Number.isSafeInteger(x)
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')}`
const suma = (l) => l.reduce((s, x) => s + x, 0)
const valorOk = (v) => (entero(v) && v >= 0 ? v : null)
export const TOLERANCIA_PESOS_RP1 = 10 // diferencia de redondeo (en pesos) tolerada entre el valor del RP 1 y mensualidad × plazo; no es «un día»

/** La mensualidad de un contrato: la de su ficha o, si no la trae, valor total ÷ plazo × 30. null si no se puede. */
export function mensualidadDeFicha(ficha) {
  if (entero(ficha?.mensualidad) && ficha.mensualidad > 0) return ficha.mensualidad
  const v = ficha?.valorTotal
  const dias = (Number(ficha?.plazoMeses) || 0) * 30 + (Number(ficha?.plazoDias) || 0)
  return entero(v) && v > 0 && dias > 0 ? Math.round((v * 30) / dias) : null
}

/**
 * El CDP inicial del contrato: número y valor salen SIEMPRE del MISMO CDP. Si el acta (reconstruida) trae CDP, valen su número y su valor; si el contrato dice otro número se avisa («Revisar»).
 * Si el acta no trae número, vale el del contrato con valor desconocido (null): el valor de otro CDP nunca se le pone. → { numero, valor, aviso }
 */
export function cdpInicial(ficha, datosActa) {
  const delContrato = String(ficha?.cdpNumero ?? '').trim()
  const a = datosActa?.cdp
  const delActa = String(a?.numero ?? '').trim()
  if (delActa) {
    const aviso = delContrato && delContrato !== delActa ? `El contrato dice CDP ${delContrato} y el acta dice CDP ${delActa}: los saldos usan el del acta (número y valor del mismo CDP). Revisa cuál es.` : null
    return { numero: delActa, valor: valorOk(a?.valor), aviso }
  }
  const aviso = delContrato && valorOk(a?.valor) !== null ? `El acta trae un valor de CDP sin su número y el contrato dice CDP ${delContrato}: no se sabe si es el mismo CDP, por eso el valor queda «sin valor». Revisa el acta.` : null
  return { numero: delContrato, valor: null, aviso }
}

/**
 * El valor del CONTRATO antes y después de una adición (lo que cambia con ella; el valor de cada RP va aparte). Ejemplo: $ 30.893.408 + $ 10.169.080 = $ 41.062.488.
 * e = { valorOriginal, valoresPrevios: [valor de cada adición ya cargada], valorAdicion } → { inicial, adicionesPrevias, antes, adicion, despues } o null si no se conoce el valor inicial.
 */
export function valorDelContrato({ valorOriginal, valoresPrevios = [], valorAdicion = null } = {}) {
  if (!entero(valorOriginal)) return null
  const previas = (Array.isArray(valoresPrevios) ? valoresPrevios : []).filter(entero)
  const adicionesPrevias = suma(previas)
  const antes = valorOriginal + adicionesPrevias
  const adicion = entero(valorAdicion) ? valorAdicion : null
  return { inicial: valorOriginal, adicionesPrevias, antes, adicion, despues: adicion === null ? null : antes + adicion }
}

/** Las partes de CDP que respaldan el RP de una adición: el reparto guardado (CDP existente primero, CDP nuevo después) o, si no lo hay, su CDP entero (como siempre). */
function partesDe(a, cdpContrato) {
  const rep = (Array.isArray(a?.repartoCdp) ? a.repartoCdp : []).filter((x) => x && typeof x === 'object')
  if (rep.length) return rep.map((x) => ({ numero: String(x.numero ?? ''), parte: entero(x.parte) && x.parte >= 0 ? x.parte : null, valorCdp: valorOk(x.valorCdp) }))
  return [{ numero: String(a?.cdp?.numero ?? '') || cdpContrato, parte: null, valorCdp: valorOk(a?.cdp?.valor) }]
}

/**
 * Los saldos de un contrato.
 * e = {
 *   pagos: el cronograma TAL COMO SE LEE (con unirPagosAdiciones y `saldos: true`): [{ item, desde, hasta, valor, origen, reparto?: [{ rp, valor, dias, adicion, tramo?, pagado? }], unido?, pagado? }],
 *   rp1: { numero, valor }, cdp: { numero, valor } (los del acta: del MISMO CDP),
 *   adiciones: [{ numeroAdicion, finAnterior, rp2: { numero, valor }, cdp: { numero, valor }, repartoCdp?: [{ numero, parte, valorCdp?, nuevo? }] }],
 *   mensualidad, plazoOriginalDias
 * }
 * → { rps: [{ clave, numero, valor, asignado, pagado, pendientePorPagar, sinAsignar, cdp, partes }], cdps: [{ numero, valor, rps, comprometido, asignado, pagado, porPagar, disponible, completo, identificado }],
 *     periodos: [{ item, suma, valor, cuadra }], avisos: [{ campo, nivel: 'revisar', mensaje }], verificacionRp1, cdpVigente }
 */
export function calcularSaldos(e) {
  const avisos = []
  const aviso = (campo, mensaje) => avisos.push({ campo, nivel: 'revisar', mensaje })
  const pagos = Array.isArray(e?.pagos) ? e.pagos.filter((p) => p && typeof p === 'object') : []
  const adics = (Array.isArray(e?.adiciones) ? e.adiciones : []).filter((a) => a && typeof a === 'object').sort((a, b) => Number(a.numeroAdicion) - Number(b.numeroAdicion))
  const cdpContrato = String(e?.cdp?.numero ?? '')
  // los RP del contrato, en orden: RP 1 (el del acta) y un RP por cada adición
  const rps = [{ clave: 'RP 1', numero: String(e?.rp1?.numero ?? ''), valor: valorOk(e?.rp1?.valor), partes: [{ numero: cdpContrato, parte: null, valorCdp: valorOk(e?.cdp?.valor) }], asignado: 0, pagado: 0, ok: true }]
  adics.forEach((a, i) => rps.push({ clave: `RP ${i + 2}`, numero: String(a.rp2?.numero ?? ''), valor: valorOk(a.rp2?.valor), partes: partesDe(a, cdpContrato), asignado: 0, pagado: 0, ok: true }))
  const rotulo = (r) => `${r.clave}${r.numero ? ` (${r.numero})` : ''}`

  const periodos = []
  for (const p of pagos) {
    const reparto = Array.isArray(p.reparto) ? p.reparto : []
    const pagadoPago = Boolean(p.pagado)
    // cuántas adiciones ya empezaron cuando termina este periodo: de ahí sale cuál RP es «el de la adición» y cuál «el de antes» (solo si la parte no dice de qué tramo viene)
    const n = adics.filter((a) => typeof a.finAnterior === 'string' && typeof p.hasta === 'string' && a.finAnterior < p.hasta).length
    const nDesde = adics.filter((a) => typeof a.finAnterior === 'string' && typeof p.desde === 'string' && a.finAnterior < p.desde).length
    if (!reparto.length) {
      if (!entero(p.valor)) continue
      const r = rps[Math.min(nDesde, rps.length - 1)]
      r.asignado += p.valor
      if (pagadoPago) r.pagado += p.valor
      periodos.push({ item: p.item, suma: p.valor, valor: p.valor, cuadra: true })
      continue
    }
    // los días «del RP anterior» de un pago calculado que NO se unió ya están en el pago anterior: no se cuentan dos veces
    const cuentan = reparto.filter((r) => p.unido === true || r.adicion !== false || p.origen !== 'calculado')
    let completo = true
    let total = 0
    for (const r of cuentan) {
      if (!entero(r.valor)) {
        completo = false
        continue
      }
      total += r.valor
      // cada parte se acumula por su TRAMO DE ORIGEN (el que le puso unirPagosAdiciones al unir) y solo sin él se cae a la fecha
      const porTramo = Number.isInteger(r.tramo) && rps[r.tramo] && (!String(r.rp ?? '') || rps[r.tramo].numero === String(r.rp)) ? r.tramo : null
      const idx = porTramo ?? (r.adicion ? n : n - 1)
      const rp = rps[idx]
      if (!rp) {
        aviso('cronograma', `No se pudo saber de qué RP sale una parte del pago ${p.item}: revisa el reparto.`)
        continue
      }
      rp.asignado += r.valor
      if (r.pagado === undefined ? pagadoPago : r.pagado) rp.pagado += r.valor
    }
    const cuadra = !completo || !entero(p.valor) || total === p.valor
    periodos.push({ item: p.item, suma: total, valor: entero(p.valor) ? p.valor : null, cuadra })
    if (!cuadra) aviso('cronograma', `En el pago ${p.item} la suma de lo asignado a cada RP (${pesos(total)}) no es el valor del periodo (${pesos(p.valor)}).`)
  }

  // regla de oro: un RP no puede tener asignado más de su valor comprometido (solo aviso «Revisar»: nada ya guardado se bloquea)
  for (const r of rps) {
    if (r.valor !== null && r.asignado > r.valor) {
      r.ok = false
      aviso('rp', `El ${rotulo(r)} tiene asignado ${pesos(r.asignado)} en el cronograma, más que su valor (${pesos(r.valor)}).`)
    }
  }
  const salidaRps = rps.map((r) => ({
    clave: r.clave, numero: r.numero, valor: r.valor, cdp: r.partes[0].numero,
    ...(r.partes.length > 1 ? { partes: r.partes.map((x) => ({ numero: x.numero, parte: x.parte })) } : {}),
    asignado: r.asignado, pagado: r.pagado, pendientePorPagar: r.asignado - r.pagado,
    sinAsignar: r.valor === null ? null : r.valor - r.asignado, // negativo = se pasó (sale el aviso «Revisar»)
    estado: r.valor === null ? 'sin-valor' : r.ok ? 'ok' : 'revisar',
  }))

  // el CDP: un grupo por número. Cada RP aporta a sus CDP: un solo CDP = todo; dos CDP = los pagos consumen PRIMERO la parte del existente y DESPUÉS la del nuevo.
  const grupos = new Map()
  const grupo = (num) => {
    if (!grupos.has(num)) grupos.set(num, { numero: num, valor: null, rps: [], comprometido: 0, asignado: 0, pagado: 0, completo: true })
    return grupos.get(num)
  }
  grupo(cdpContrato)
  for (const r of rps) {
    const unico = r.partes.length === 1 || r.partes.every((x) => x.parte === null)
    let restoAsignado = r.asignado
    let restoPagado = r.pagado
    r.partes.forEach((x, i) => {
      const g = grupo(x.numero)
      if (g.valor === null && x.valorCdp !== null) g.valor = x.valorCdp
      if (!g.rps.includes(r.clave)) g.rps.push(r.clave)
      const ultima = i === r.partes.length - 1
      const tope = unico || ultima ? Number.POSITIVE_INFINITY : x.parte ?? 0
      const a = Math.min(restoAsignado, tope)
      const pg = Math.min(restoPagado, a)
      restoAsignado -= a
      restoPagado -= pg
      g.asignado += a
      g.pagado += pg
      const comprometido = unico ? r.valor : x.parte
      if (comprometido === null) g.completo = false
      else g.comprometido += comprometido
    })
  }
  const cdps = [...grupos.values()].map((g) => ({
    numero: g.numero, valor: g.valor, rps: g.rps, comprometido: g.comprometido, completo: g.completo,
    asignado: g.asignado, pagado: g.pagado, porPagar: g.asignado - g.pagado,
    disponible: g.valor === null || !g.completo ? null : g.valor - g.comprometido, // sin el valor del CDP o de algún RP, no se inventa
    identificado: true, // «según los RP cargados»: no es la disponibilidad verificada de la entidad
  })).filter((g) => g.rps.length || g.numero === cdpContrato)
  for (const c of cdps) if (c.valor !== null && c.comprometido > c.valor) aviso('cdp', `Los RP cargados (${pesos(c.comprometido)}) superan el valor del CDP ${c.numero || 'sin número'} (${pesos(c.valor)}).`)

  // verificación por saldo: el valor del RP 1 debe ser el esperado según la mensualidad y el plazo del contrato (mensualidad × plazo ÷ 30, a pesos), con la tolerancia de redondeo en PESOS; se verifica
  // desde que existan el valor del RP 1, la mensualidad y el plazo (haya o no adiciones). El cambio de RP sigue calculándose por la fecha.
  const m = entero(e?.mensualidad) && e.mensualidad > 0 ? e.mensualidad : null
  const plazo = entero(e?.plazoOriginalDias) && e.plazoOriginalDias > 0 ? e.plazoOriginalDias : null
  const rp1 = rps[0]
  let verificacionRp1 = null
  if (rp1.valor !== null && m !== null && plazo !== null) {
    const esperado = Math.round((m * plazo) / 30)
    const dias = (rp1.valor * 30) / m
    const cuadra = Math.abs(rp1.valor - esperado) <= TOLERANCIA_PESOS_RP1
    verificacionRp1 = { diasPorValor: Math.round(dias * 10) / 10, diasPorFecha: plazo, valorEsperado: esperado, cuadra }
    if (!cuadra) aviso('rp1', `El valor del RP 1 (${pesos(rp1.valor)}) no es el esperado según la mensualidad y el plazo (${pesos(esperado)}): según su valor alcanza para ${Math.round(dias * 10) / 10} días y el contrato original es de ${plazo} días (el cambio de RP se calcula por la fecha). Revisa el valor del RP 1.`)
  }
  const ultimo = rps.at(-1)
  return { rps: salidaRps, cdps, periodos, avisos, verificacionRp1, cdpVigente: ultimo.partes.at(-1)?.numero ?? cdpContrato }
}

/**
 * Los saldos de un contrato a partir de lo que guarda la app: su ficha, el acta (reconstruida), el cronograma TAL COMO SE LEE y sus adiciones (con su reparto por CDP en `datos.repartoCdp`).
 * El CDP inicial sale de cdpInicial (número y valor del mismo CDP; si el contrato y el acta dicen otro CDP, aviso «Revisar»).
 */
export function saldosDeContrato({ ficha, datosActa, lista, adiciones }) {
  const ini = cdpInicial(ficha, datosActa)
  const adics = Array.isArray(adiciones) ? adiciones : []
  const s = calcularSaldos({
    pagos: lista,
    rp1: { numero: datosActa?.rp?.numero ?? '', valor: datosActa?.rp?.valor ?? null },
    cdp: { numero: ini.numero, valor: ini.valor },
    adiciones: adics.map((x) => ({ numeroAdicion: x.numeroAdicion, finAnterior: x.finAnterior, rp2: x.rp2, cdp: x.cdp, repartoCdp: x.datos?.repartoCdp })),
    mensualidad: mensualidadDeFicha(ficha),
    plazoOriginalDias: plazoOriginalDias(ficha?.plazoMeses, ficha?.plazoDias),
  })
  if (ini.aviso) s.avisos.unshift({ campo: 'cdp', nivel: 'revisar', mensaje: ini.aviso })
  return s
}

/** Lo disponible de un CDP: el calculado o, si el CDP existe SIN valor registrado pero todos sus RP tienen valor, el provisional con el valor digitado (`tipeado`) menos lo comprometido. null si no se puede saber. */
function disponibleDe(g, tipeado) {
  if (!g) return null
  if (g.disponible !== null && g.disponible !== undefined) return g.disponible
  if (g.valor === null && g.completo && entero(tipeado)) return tipeado - g.comprometido
  return null
}

/**
 * Vista previa de una adición: ¿el CDP alcanza? Compara el valor de la adición con lo que queda disponible del CDP «según los RP cargados».
 * e = { cdps (los de calcularSaldos), cdp: { numero, valor } (el de la adición, tal como está escrito), valorAdicion }
 * → { campo: 'cdp', nivel: 'info' | 'revisar', mensaje, alcanza: boolean | null } o null si no hay nada que decir.
 */
export function evaluarCdpAdicion({ cdps, cdp, valorAdicion }) {
  const numero = String(cdp?.numero ?? '').trim()
  if (!numero || !entero(valorAdicion) || valorAdicion < 1) return null
  const lista = Array.isArray(cdps) ? cdps : []
  const nota = ' (según los RP cargados en este contrato; no es la disponibilidad verificada de la entidad)'
  const g = lista.find((x) => x.numero === numero)
  const nuevo = !g
  const tipeado = entero(cdp?.valor) ? cdp.valor : null
  const disponible = nuevo ? tipeado : disponibleDe(g, tipeado)
  const provisional = !nuevo && g.disponible === null && disponible !== null // el CDP no tiene valor registrado: se usó el que se escribió
  const quien = nuevo ? `El CDP nuevo ${numero}` : `El CDP ${numero}`
  if (disponible === null || disponible === undefined) {
    return { campo: 'cdp', nivel: 'revisar', alcanza: null, mensaje: nuevo ? `Escribe el valor del CDP nuevo ${numero} para saber si alcanza.` : `No se conoce el valor del CDP ${numero} o de algún RP: no se puede saber si alcanza para la adición.` }
  }
  const prov = provisional ? ' Se usó el valor que escribiste porque el CDP no tiene su valor registrado.' : ''
  if (valorAdicion <= disponible) return { campo: 'cdp', nivel: 'info', alcanza: true, mensaje: `${quien} alcanza (quedaría ${pesos(disponible - valorAdicion)})${nota}.${prov}` }
  return { campo: 'cdp', nivel: 'revisar', alcanza: false, mensaje: `${quien} no alcanza: tiene ${pesos(Math.max(disponible, 0))} disponibles y la adición pide ${pesos(valorAdicion)}. Solicita un CDP nuevo y escribe aquí su número, su valor y su fecha${nota}.${prov}` }
}

const fechaOk = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f)

/**
 * NOVEDAD:contratos-cronograma-saldos (regla del RP nuevo) — con qué CDP se respalda el RP de una adición. Si cabe en el disponible del CDP existente no se pregunta nada; si NO cabe, hay que
 * elegir: (a) 'cubre-todo' → CDP nuevo (número, valor, fecha) con valor ≥ el RP, el existente no se toca; (b) 'dividir' → parte del CDP existente (por defecto todo su disponible, nunca más) y el resto del
 * CDP nuevo (número, valor ≥ el resto, fecha). Cada CDP conserva su parte: nunca se cruzan los valores.
 * e = { cdps, cdpVigente (el CDP del RP más reciente), cdp: { numero, valor, fecha } (el escrito: si es uno nuevo, es el CDP nuevo), valorRp, modo: '' | 'cubre-todo' | 'dividir', existente: { numero?, parte? } }
 * → { pregunta, ok, errores: [{ campo, mensaje }], avisos, reparto: [{ numero, parte, nuevo, valorCdp?, fecha? }] | null, modo, existente: { numero, disponible } | null, restoSugerido, mensaje }
 */
export function resolverCdpAdicion({ cdps, cdpVigente, cdp, valorRp, modo = '', existente } = {}) {
  const lista = Array.isArray(cdps) ? cdps : []
  const rp = entero(valorRp) && valorRp >= 1 ? valorRp : null
  const numero = String(cdp?.numero ?? '').trim()
  const salida = { pregunta: false, ok: true, errores: [], avisos: [], reparto: null, modo: '', existente: null, restoSugerido: null, mensaje: '' }
  if (rp === null || !lista.length) return salida // sin el valor del RP no hay nada que comparar (la regla del RP 2 pide su valor)
  const pedido = String(existente?.numero ?? '').trim()
  const escritoExiste = numero ? lista.find((g) => g.numero === numero) : null
  const E = lista.find((g) => g.numero === pedido) ?? escritoExiste ?? lista.find((g) => g.numero === cdpVigente) ?? lista.at(-1)
  const esNuevo = Boolean(numero) && !escritoExiste
  const dispE = disponibleDe(E, escritoExiste ? (entero(cdp?.valor) ? cdp.valor : null) : null)
  const noCabe = dispE !== null && rp > dispE
  const err = (campo, mensaje) => salida.errores.push({ campo, mensaje })
  const nota = ' (según los RP cargados en este contrato)'
  Object.assign(salida, { pregunta: noCabe, existente: { numero: E.numero, disponible: dispE }, restoSugerido: noCabe && dispE > 0 ? rp - dispE : null })
  if (!esNuevo) {
    // el CDP escrito (o ninguno) es uno que el contrato ya tiene
    if (dispE === null) {
      salida.avisos.push({ campo: 'cdp', nivel: 'revisar', mensaje: `No se conoce lo disponible del CDP ${E.numero || 'sin número'}: no se puede saber si alcanza para el RP nuevo${nota}.` })
      salida.reparto = [{ numero: E.numero, parte: rp, nuevo: false }]
      return salida
    }
    if (!noCabe) {
      salida.mensaje = `El CDP ${E.numero} alcanza para el RP nuevo (quedaría ${pesos(dispE - rp)})${nota}.`
      salida.reparto = [{ numero: E.numero, parte: rp, nuevo: false }]
      return salida
    }
    salida.ok = false
    err('cdp.numero', `El CDP ${E.numero} no alcanza: tiene ${pesos(Math.max(dispE, 0))} disponibles y el RP nuevo pide ${pesos(rp)}. Escribe aquí el CDP nuevo (número, valor y fecha) y elige si cubre todo el RP o se dividen los gastos${nota}.`)
    return salida
  }
  // el CDP escrito es nuevo
  const valorNuevo = entero(cdp?.valor) ? cdp.valor : null
  const fecha = fechaOk(cdp?.fecha) ? cdp.fecha : ''
  const elegido = noCabe && (modo === 'cubre-todo' || modo === 'dividir') ? modo : '' // la elección solo vale cuando de verdad se pregunta (si el RP cabe en el CDP existente, una elección vieja se ignora)
  if (!noCabe && !elegido) {
    // cabe en el existente (o no se sabe): no se pregunta nada; el CDP nuevo respalda todo el RP
    salida.modo = 'cubre-todo'
    salida.reparto = [{ numero, parte: rp, nuevo: true, ...(valorNuevo !== null ? { valorCdp: valorNuevo } : {}), ...(fecha ? { fecha } : {}) }]
    if (valorNuevo === null) salida.avisos.push({ campo: 'cdp.valor', nivel: 'revisar', mensaje: `Escribe el valor del CDP nuevo ${numero} para saber si alcanza.` })
    else if (valorNuevo < rp) salida.avisos.push({ campo: 'cdp.valor', nivel: 'revisar', mensaje: `El CDP nuevo ${numero} (${pesos(valorNuevo)}) no cubre todo el RP nuevo (${pesos(rp)}): elige «Se dividen los gastos».` })
    return salida
  }
  if (!elegido) {
    salida.ok = false
    err('cdpModo', `¿El CDP nuevo cubrirá todo el RP o se dividen los gastos? El RP nuevo pide ${pesos(rp)} y el CDP ${E.numero} tiene ${pesos(Math.max(dispE ?? 0, 0))} disponibles${nota}.`)
    return salida
  }
  salida.modo = elegido
  if (valorNuevo === null) err('cdp.valor', 'Escribe el valor del CDP nuevo.')
  if (!fecha) err('cdp.fecha', 'Escribe la fecha del CDP nuevo.')
  if (elegido === 'cubre-todo') {
    if (valorNuevo !== null && valorNuevo < rp) err('cdp.valor', `El CDP nuevo debe cubrir todo el RP: su valor (${pesos(valorNuevo)}) no llega a ${pesos(rp)}.`)
    salida.reparto = [{ numero, parte: rp, nuevo: true, ...(valorNuevo !== null ? { valorCdp: valorNuevo } : {}), ...(fecha ? { fecha } : {}) }]
  } else {
    if (dispE === null || dispE < 1) err('cdpExistente.parte', `El CDP ${E.numero} no tiene nada disponible: usa «El CDP nuevo cubre todo el RP».`)
    else {
      const pidio = existente?.parte
      const parte = pidio === undefined || pidio === null || pidio === '' ? dispE : pidio
      if (!entero(parte) || parte < 1) err('cdpExistente.parte', 'Escribe cuánto sale del CDP existente (pesos, mayor que cero).')
      else if (parte > dispE) err('cdpExistente.parte', `Del CDP ${E.numero} solo se pueden usar ${pesos(dispE)} (lo que tiene disponible).`)
      else if (parte >= rp) err('cdpExistente.parte', `La parte del CDP ${E.numero} (${pesos(parte)}) cubre todo el RP (${pesos(rp)}): no hace falta CDP nuevo.`)
      else {
        const resto = rp - parte
        if (valorNuevo !== null && valorNuevo < resto) err('cdp.valor', `El CDP nuevo debe cubrir el resto del RP: su valor (${pesos(valorNuevo)}) no llega a ${pesos(resto)}.`)
        salida.restoSugerido = resto
        salida.reparto = [{ numero: E.numero, parte, nuevo: false }, { numero, parte: resto, nuevo: true, ...(valorNuevo !== null ? { valorCdp: valorNuevo } : {}), ...(fecha ? { fecha } : {}) }]
      }
    }
  }
  if (salida.errores.length) {
    salida.ok = false
    salida.reparto = null
  }
  return salida
}

/** Cuántos días tiene el contrato original (para la verificación por saldo): meses × 30 + días. */
export const plazoOriginalDias = (meses, dias) => (Number(meses) || 0) * 30 + (Number(dias) || 0)
