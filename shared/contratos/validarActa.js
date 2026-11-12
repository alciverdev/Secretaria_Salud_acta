// NOVEDAD:contratos-actas-inicio — revisa y limpia los datos de UN acta de inicio (lo usa el servidor sin confiar en el cliente; la web puede usarla para avisar antes).
// No lanza nunca: { ok, errores: [{ campo, mensaje }], acta } (acta = datos ya limpios y con sus tipos; solo salen los campos conocidos).
import { camposActaVacios, MAX_CRONOGRAMA, MAX_GARANTIAS, MAX_IMPUESTOS, MAX_SUPERVISORES } from './actas.js'
import { fechaIsoValida, limpiarTexto, normalizarCedula, normalizarNumeroContrato } from './normalizar.js'

export const MAX_FILAS_ACTAS = 5
const PELIGROSAS = ['__proto__', 'constructor', 'prototype']

const texto = (v, max) => String(limpiarTexto(v)).replace(/\s+/g, ' ').trim().slice(0, max + 1)
const esTextoOVacio = (v) => v === undefined || v === null || typeof v === 'string' || typeof v === 'number'
const esObjeto = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o) && !Object.keys(o).some((k) => PELIGROSAS.includes(k))
/** Un entero: número o texto con solo dígitos; null si viene vacío; NaN si no es un entero. */
const entero = (v) => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : Number.NaN
  if (typeof v === 'string' && /^\d{1,16}$/.test(v.trim())) return Number(v.trim())
  return Number.NaN
}

export function validarActa(fila) {
  const errores = []
  const mal = (campo, mensaje) => errores.push({ campo, mensaje })
  const a = camposActaVacios()
  if (!esObjeto(fila)) {
    mal('', 'Los datos del acta no vienen en el formato esperado.')
    return { ok: false, errores, acta: a }
  }
  const o = fila
  /** Texto con tope: lo escribe en `destino[clave]`; con `patron` (si no está vacío) debe cumplirlo. */
  const t = (destino, clave, max, { obligatorio = false, patron = null, nombre = clave, mensaje = null, fuente = o } = {}, ruta = clave) => {
    const v = fuente[clave]
    if (!esTextoOVacio(v)) {
      mal(ruta, 'Este dato debe ser un texto.')
      return
    }
    const s = texto(v ?? '', max)
    if (s.length > max) mal(ruta, `Es demasiado largo (máximo ${max} caracteres).`)
    else if (obligatorio && !s) mal(ruta, `Falta ${nombre}.`)
    else if (s && patron && !patron.test(s)) mal(ruta, mensaje ?? 'El dato no es válido.')
    else destino[clave] = s
  }
  const fecha = (destino, clave, { obligatoria = false, nombre = clave, fuente = o, nulo = false } = {}, ruta = clave) => {
    const v = fuente[clave]
    if (v === undefined || v === null || v === '') {
      if (obligatoria) mal(ruta, `Falta ${nombre}.`)
      else destino[clave] = nulo ? null : ''
      return
    }
    if (typeof v !== 'string' || !fechaIsoValida(v.trim())) mal(ruta, 'La fecha debe ser AAAA-MM-DD.')
    else destino[clave] = v.trim()
  }
  const dinero = (destino, clave, { obligatorio = false, nombre = clave, max = 1e13, minimo = 0, fuente = o } = {}, ruta = clave) => {
    const n = entero(fuente[clave])
    if (n === null) {
      if (obligatorio) mal(ruta, `Falta ${nombre}.`)
      else destino[clave] = null
    } else if (Number.isNaN(n) || n < minimo || n > max) mal(ruta, 'Debe ser un número entero mayor o igual que cero.')
    else destino[clave] = n
  }
  const PROCESO = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,39}$/
  t(a, 'numeroActa', 40, { obligatorio: true, nombre: 'el número del acta', patron: /^[A-Za-z0-9][A-Za-z0-9._/-]{3,39}$/, mensaje: 'El número del acta solo lleva letras, números y guiones.' })
  a.numeroActa = a.numeroActa.toUpperCase()
  t(a, 'formato', 20, { patron: /^[0-9A-Za-z._-]{1,20}$/ })
  t(a, 'modalidad', 120)
  t(a, 'tipoContratacion', 120)
  t(a, 'justificacion', 250)
  t(a, 'numeroProceso', 40, { patron: PROCESO, mensaje: 'El número del proceso no es válido (letras, números y guiones).' })
  // número de contrato (solo dígitos)
  if (!esTextoOVacio(o.numeroContrato)) mal('numeroContrato', 'El número del contrato debe ser un texto o un número.')
  a.numeroContrato = normalizarNumeroContrato(o.numeroContrato)
  if (!/^\d{4,30}$/.test(a.numeroContrato)) mal('numeroContrato', 'El número del contrato lleva solo números (entre 4 y 30).')
  t(a, 'numeroContratoSecop', 40, { patron: /^[A-Za-z0-9][A-Za-z0-9._-]{3,39}$/, mensaje: 'El número de SECOP II solo lleva letras, números, puntos y guiones.' })
  fecha(a, 'fechaSuscripcion', { nombre: 'la fecha de suscripción' })
  t(a, 'objeto', 3000)
  t(a, 'contratista', 120)
  // cédula (solo dígitos)
  if (!esTextoOVacio(o.identificacionContratista)) mal('identificacionContratista', 'La cédula debe ser un texto o un número.')
  a.identificacionContratista = normalizarCedula(o.identificacionContratista).valor
  if (!/^\d{5,15}$/.test(a.identificacionContratista)) mal('identificacionContratista', 'La cédula lleva solo números (entre 5 y 15).')
  t(a, 'representanteLegal', 120)
  dinero(a, 'valorContrato', { obligatorio: true, nombre: 'el valor del contrato', minimo: 1 })
  dinero(a, 'anticipo')
  t(a, 'formaPago', 4000)
  const meses = entero(o.plazoMeses ?? 0) ?? 0
  const dias = entero(o.plazoDias ?? 0) ?? 0
  if (Number.isNaN(meses) || meses < 0 || meses > 120) mal('plazoMeses', 'Los meses del plazo van de 0 a 120.')
  else a.plazoMeses = meses
  if (Number.isNaN(dias) || dias < 0 || dias > 3650) mal('plazoDias', 'Los días del plazo van de 0 a 3650.')
  else a.plazoDias = dias
  if (!errores.some((e) => e.campo === 'plazoMeses' || e.campo === 'plazoDias') && a.plazoMeses + a.plazoDias <= 0) mal('plazoMeses', 'El plazo del contrato debe ser de al menos un día.')
  t(a, 'interventor', 120)

  // listas: cada una con su tope, y cada elemento un objeto sencillo
  const lista = (clave, max, nombre) => {
    const v = o[clave]
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) {
      mal(clave, `${nombre} deben ser una lista.`)
      return []
    }
    if (v.length > max) {
      mal(clave, `Hay demasiados elementos en ${nombre.toLowerCase()} (máximo ${max}).`)
      return []
    }
    return v
  }
  for (const [i, s] of lista('supervisores', MAX_SUPERVISORES, 'Los supervisores').entries()) {
    const ruta = `supervisores.${i}`
    if (!esObjeto(s)) {
      mal(ruta, 'Los datos del supervisor no vienen en el formato esperado.')
      continue
    }
    const x = { identificacion: '', nombre: '', fechaDesignacion: '' }
    if (!esTextoOVacio(s.identificacion)) mal(`${ruta}.identificacion`, 'La identificación debe ser un texto o un número.')
    else x.identificacion = normalizarCedula(s.identificacion).valor
    if (x.identificacion && !/^\d{5,15}$/.test(x.identificacion)) mal(`${ruta}.identificacion`, 'La identificación lleva solo números (entre 5 y 15).')
    t(x, 'nombre', 120, { obligatorio: true, nombre: 'el nombre del supervisor', fuente: s }, `${ruta}.nombre`)
    fecha(x, 'fechaDesignacion', { fuente: s }, `${ruta}.fechaDesignacion`)
    a.supervisores.push(x)
  }
  for (const [clave, nombre] of [['cdp', 'el CDP'], ['rp', 'el RP']]) {
    const s = o[clave]
    if (s === undefined || s === null) continue
    if (!esObjeto(s)) {
      mal(clave, `Los datos de ${nombre} no vienen en el formato esperado.`)
      continue
    }
    const x = { numero: '', valor: null, fecha: '' }
    t(x, 'numero', 12, { patron: /^\d{1,12}$/, mensaje: `El número de ${nombre} lleva solo números.`, fuente: s }, `${clave}.numero`)
    dinero(x, 'valor', { fuente: s }, `${clave}.valor`)
    fecha(x, 'fecha', { fuente: s }, `${clave}.fecha`)
    a[clave] = x
  }
  const rubro = String(o.rubro ?? '').replace(/\s+/g, '')
  if (rubro && !/^[0-9A-Za-z.-]{1,120}$/.test(rubro)) mal('rubro', 'El rubro solo lleva números, letras, puntos y guiones.')
  else a.rubro = rubro
  t(a, 'concepto', 200)
  for (const [i, s] of lista('impuestos', MAX_IMPUESTOS, 'Los impuestos').entries()) {
    const ruta = `impuestos.${i}`
    if (!esObjeto(s)) {
      mal(ruta, 'Los datos del impuesto no vienen en el formato esperado.')
      continue
    }
    const x = { nombre: '', valorBase: null, tarifa: null, valor: null, numeroLiquidacion: '', fechaPago: null }
    t(x, 'nombre', 100, { obligatorio: true, nombre: 'el nombre del impuesto', fuente: s }, `${ruta}.nombre`)
    dinero(x, 'valorBase', { fuente: s }, `${ruta}.valorBase`)
    dinero(x, 'valor', { fuente: s }, `${ruta}.valor`)
    const tar = s.tarifa
    if (tar === undefined || tar === null || tar === '') x.tarifa = null
    else if (typeof tar === 'number' && Number.isFinite(tar) && tar >= 0 && tar <= 100) x.tarifa = Math.round(tar * 1000) / 1000
    else mal(`${ruta}.tarifa`, 'La tarifa es un número de 0 a 100.')
    t(x, 'numeroLiquidacion', 30, { patron: /^[0-9A-Za-z-]{1,30}$/, mensaje: 'El número de liquidación solo lleva letras, números y guiones.', fuente: s }, `${ruta}.numeroLiquidacion`)
    fecha(x, 'fechaPago', { fuente: s, nulo: true }, `${ruta}.fechaPago`)
    a.impuestos.push(x)
  }
  for (const [i, s] of lista('garantias', MAX_GARANTIAS, 'Las garantías').entries()) {
    const ruta = `garantias.${i}`
    if (!esObjeto(s)) {
      mal(ruta, 'Los datos de la garantía no vienen en el formato esperado.')
      continue
    }
    const x = { aseguradora: '', numeroPoliza: '', amparo: '', valorAsegurado: null, vigenciaDesde: '', vigenciaHasta: '', numeroDocumentoSoporte: '', aprobacion: '', fechaAprobacion: '' }
    t(x, 'aseguradora', 120, { fuente: s }, `${ruta}.aseguradora`)
    t(x, 'numeroPoliza', 40, { patron: /^[0-9A-Za-z.-]{1,40}$/, mensaje: 'El número de póliza solo lleva letras, números, puntos y guiones.', fuente: s }, `${ruta}.numeroPoliza`)
    t(x, 'amparo', 120, { fuente: s }, `${ruta}.amparo`)
    dinero(x, 'valorAsegurado', { fuente: s, max: 1e15 }, `${ruta}.valorAsegurado`) // en CENTAVOS
    fecha(x, 'vigenciaDesde', { fuente: s }, `${ruta}.vigenciaDesde`)
    fecha(x, 'vigenciaHasta', { fuente: s }, `${ruta}.vigenciaHasta`)
    if (x.vigenciaDesde && x.vigenciaHasta && x.vigenciaHasta < x.vigenciaDesde) mal(`${ruta}.vigenciaHasta`, 'La vigencia termina antes de empezar.')
    t(x, 'numeroDocumentoSoporte', 30, { patron: /^[0-9A-Za-z-]{1,30}$/, mensaje: 'El documento soporte solo lleva letras, números y guiones.', fuente: s }, `${ruta}.numeroDocumentoSoporte`)
    t(x, 'aprobacion', 60, { patron: /^[0-9A-Za-z._/-]{1,60}$/, mensaje: 'La resolución solo lleva letras, números, puntos, guiones y barras.', fuente: s }, `${ruta}.aprobacion`)
    fecha(x, 'fechaAprobacion', { fuente: s }, `${ruta}.fechaAprobacion`)
    a.garantias.push(x)
  }
  fecha(a, 'fechaInicio', { obligatoria: true, nombre: 'la fecha de inicio' })
  fecha(a, 'fechaFin', { obligatoria: true, nombre: 'la fecha de finalización' })
  // coherencia de fechas (suscripción ≤ inicio ≤ fin); el cliente lo muestra en vivo y el servidor lo exige igual
  if (a.fechaInicio && a.fechaFin && a.fechaFin < a.fechaInicio) mal('fechaFin', 'La fecha de finalización es anterior a la de inicio.')
  if (a.fechaSuscripcion && a.fechaInicio && a.fechaInicio < a.fechaSuscripcion) mal('fechaInicio', 'La fecha de inicio es anterior a la de suscripción del contrato.')
  t(a, 'supervisorFirma', 120)
  t(a, 'numeroFirmaContratista', 30, { patron: /^#?[0-9A-Za-z]{3,29}$/, mensaje: 'El número de firma no es válido.' })
  t(a, 'numeroFirmaSupervisor', 30, { patron: /^#?[0-9A-Za-z]{3,29}$/, mensaje: 'El número de firma no es válido.' })
  // cronograma de pagos
  const cr = lista('cronograma', MAX_CRONOGRAMA, 'Los pagos del cronograma')
  if (!cr.length && !errores.some((e) => e.campo === 'cronograma')) mal('cronograma', 'El cronograma de entregas no puede estar vacío.')
  for (const [i, s] of cr.entries()) {
    const ruta = `cronograma.${i}`
    if (!esObjeto(s)) {
      mal(ruta, 'Los datos del pago no vienen en el formato esperado.')
      continue
    }
    const x = { item: 0, fecha: '', descripcion: '', desde: '', hasta: '', valor: 0 }
    const item = entero(s.item)
    if (item === null || Number.isNaN(item) || item < 1 || item > 999) mal(`${ruta}.item`, 'El número del pago va de 1 a 999.')
    else x.item = item
    fecha(x, 'fecha', { obligatoria: true, nombre: 'la fecha del pago', fuente: s }, `${ruta}.fecha`)
    t(x, 'descripcion', 300, { fuente: s }, `${ruta}.descripcion`)
    fecha(x, 'desde', { obligatoria: true, nombre: 'el inicio del periodo', fuente: s }, `${ruta}.desde`)
    fecha(x, 'hasta', { obligatoria: true, nombre: 'el fin del periodo', fuente: s }, `${ruta}.hasta`)
    if (x.desde && x.hasta && x.hasta < x.desde) mal(`${ruta}.hasta`, 'El periodo termina antes de empezar.')
    const v = entero(s.valor)
    if (v === null || Number.isNaN(v) || v < 1 || v > 1e13) mal(`${ruta}.valor`, 'El valor del pago es un número entero de pesos mayor que cero.')
    else x.valor = v
    a.cronograma.push(x)
  }
  if (new Set(a.cronograma.map((x) => x.item)).size !== a.cronograma.length) mal('cronograma', 'Hay números de pago repetidos en el cronograma.')
  dinero(a, 'totalCronograma')
  return { ok: errores.length === 0, errores, acta: a }
}
