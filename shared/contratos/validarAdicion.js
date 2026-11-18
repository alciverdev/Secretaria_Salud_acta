// NOVEDAD:contratos-adiciones — revisa y limpia los datos de UNA adición (lo usa el servidor sin confiar en el cliente; la web puede usarla para avisar antes).
// No lanza nunca: { ok, errores: [{ campo, mensaje }], adicion } (adicion = datos ya limpios y con sus tipos; solo salen los campos conocidos).
import { camposAdicionVacios } from './adiciones.js'
import { fechaIsoValida, limpiarTexto, normalizarCedula, normalizarNumeroContrato } from './normalizar.js'

const PELIGROSAS = ['__proto__', 'constructor', 'prototype']
const texto = (v, max) => String(limpiarTexto(v)).replace(/\s+/g, ' ').trim().slice(0, max + 1)
const esTextoOVacio = (v) => v === undefined || v === null || typeof v === 'string' || typeof v === 'number'
const esObjeto = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o) && !Object.keys(o).some((k) => PELIGROSAS.includes(k))
const entero = (v) => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : Number.NaN
  if (typeof v === 'string' && /^\d{1,16}$/.test(v.trim())) return Number(v.trim())
  return Number.NaN
}

export function validarAdicion(fila) {
  const errores = []
  const mal = (campo, mensaje) => errores.push({ campo, mensaje })
  const a = camposAdicionVacios()
  if (!esObjeto(fila)) {
    mal('', 'Los datos de la adición no vienen en el formato esperado.')
    return { ok: false, errores, adicion: a }
  }
  const o = fila
  const t = (destino, clave, max, { obligatorio = false, nombre = clave, fuente = o } = {}, ruta = clave) => {
    const v = fuente[clave]
    if (!esTextoOVacio(v)) return mal(ruta, 'Este dato debe ser un texto.')
    const s = texto(v ?? '', max)
    if (s.length > max) mal(ruta, `Es demasiado largo (máximo ${max} caracteres).`)
    else if (obligatorio && !s) mal(ruta, `Falta ${nombre}.`)
    else destino[clave] = s
  }
  const dinero = (destino, clave, { obligatorio = false, nombre = clave, minimo = 0, fuente = o } = {}, ruta = clave) => {
    const n = entero(fuente[clave])
    if (n === null) {
      if (obligatorio) mal(ruta, `Falta ${nombre}.`)
      else destino[clave] = null
    } else if (Number.isNaN(n) || n < minimo || n > 1e13) mal(ruta, 'Debe ser un número entero de pesos mayor o igual que cero.')
    else destino[clave] = n
  }
  const fecha = (destino, clave, fuente = o, ruta = clave) => {
    const v = fuente[clave]
    if (v === undefined || v === null || v === '') destino[clave] = ''
    else if (typeof v !== 'string' || !fechaIsoValida(v.trim())) mal(ruta, 'La fecha debe ser AAAA-MM-DD.')
    else destino[clave] = v.trim()
  }
  const na = entero(o.numeroAdicion)
  if (na === null || Number.isNaN(na) || na < 1 || na > 99) mal('numeroAdicion', 'El número de la adición va de 1 a 99.')
  else a.numeroAdicion = String(na)
  if (!esTextoOVacio(o.numeroContrato)) mal('numeroContrato', 'El número del contrato debe ser un texto o un número.')
  a.numeroContrato = normalizarNumeroContrato(o.numeroContrato)
  if (!/^\d{4,30}$/.test(a.numeroContrato)) mal('numeroContrato', 'El número del contrato lleva solo números (entre 4 y 30).')
  t(a, 'numeroProceso', 40)
  t(a, 'contratista', 120)
  if (!esTextoOVacio(o.identificacion)) mal('identificacion', 'La cédula debe ser un texto o un número.')
  a.identificacion = normalizarCedula(o.identificacion).valor
  if (!/^\d{5,15}$/.test(a.identificacion)) mal('identificacion', 'La cédula lleva solo números (entre 5 y 15).')
  t(a, 'objeto', 3000)
  const meses = entero(o.plazoMeses ?? 0) ?? 0
  const dias = entero(o.plazoDias ?? 0) ?? 0
  if (Number.isNaN(meses) || meses < 0 || meses > 120) mal('plazoMeses', 'Los meses del plazo adicional van de 0 a 120.')
  else a.plazoMeses = meses
  if (Number.isNaN(dias) || dias < 0 || dias > 3650) mal('plazoDias', 'Los días del plazo adicional van de 0 a 3650.')
  else a.plazoDias = dias
  if (!errores.some((e) => e.campo === 'plazoMeses' || e.campo === 'plazoDias') && a.plazoMeses * 30 + a.plazoDias < 1) mal('plazoMeses', 'El plazo adicional debe ser de al menos un día.')
  dinero(a, 'valorAdicion', { obligatorio: true, nombre: 'el valor de la adición', minimo: 1 })
  dinero(a, 'valorInicial')
  dinero(a, 'valorTotal')
  dinero(a, 'mensualidad')
  for (const [k, n] of [['plazoInicialMeses', 120], ['plazoInicialDias', 3650], ['plazoTotalMeses', 240], ['plazoTotalDias', 7300]]) {
    const v = entero(o[k] ?? 0) ?? 0
    if (Number.isNaN(v) || v < 0 || v > n) mal(k, 'El plazo no es válido.')
    else a[k] = v
  }
  const cdp = o.cdp
  if (cdp !== undefined && cdp !== null) {
    if (!esObjeto(cdp)) mal('cdp', 'Los datos del CDP no vienen en el formato esperado.')
    else {
      const x = { numero: '', valor: null, fecha: '' }
      const num = texto(cdp.numero ?? '', 12)
      if (num && !/^\d{1,12}$/.test(num)) mal('cdp.numero', 'El número del CDP lleva solo números.')
      else x.numero = num
      dinero(x, 'valor', { fuente: cdp }, 'cdp.valor')
      fecha(x, 'fecha', cdp, 'cdp.fecha')
      a.cdp = x
    }
  }
  const rp2 = o.rp2
  if (rp2 !== undefined && rp2 !== null) {
    if (!esObjeto(rp2)) mal('rp2', 'Los datos del RP 2 no vienen en el formato esperado.')
    else {
      const x = { numero: '', valor: null }
      const num = texto(rp2.numero ?? '', 12)
      if (num && !/^\d{1,12}$/.test(num)) mal('rp2.numero', 'El número del RP 2 lleva solo números.')
      else x.numero = num
      dinero(x, 'valor', { fuente: rp2 }, 'rp2.valor')
      a.rp2 = x
    }
  }
  // NOVEDAD:contratos-cronograma-saldos: cómo se respalda el RP nuevo cuando no cabe en el CDP existente. Solo salen si vienen (sin ellos, la adición validada es la de siempre); el servidor decide si hacen falta.
  const modo = String(o.cdpModo ?? '').trim()
  if (modo) {
    if (modo !== 'cubre-todo' && modo !== 'dividir') mal('cdpModo', 'Elige si el CDP nuevo cubre todo el RP o se dividen los gastos.')
    else a.cdpModo = modo
  }
  const ex = o.cdpExistente
  if (ex !== undefined && ex !== null) {
    if (!esObjeto(ex)) mal('cdpExistente', 'Los datos del CDP existente no vienen en el formato esperado.')
    else {
      const x = { numero: '', parte: null }
      const num = texto(ex.numero ?? '', 12)
      if (num && !/^\d{1,12}$/.test(num)) mal('cdpExistente.numero', 'El número del CDP existente lleva solo números.')
      else x.numero = num
      dinero(x, 'parte', { fuente: ex }, 'cdpExistente.parte')
      a.cdpExistente = x
    }
  }
  const rubro = String(o.rubro ?? '').replace(/\s+/g, '')
  if (rubro && !/^[0-9A-Za-z.-]{1,120}$/.test(rubro)) mal('rubro', 'El rubro solo lleva números, letras, puntos y guiones.')
  else a.rubro = rubro
  fecha(a, 'fechaSuscripcion')
  t(a, 'supervisor', 120)
  return { ok: errores.length === 0, errores, adicion: a }
}
