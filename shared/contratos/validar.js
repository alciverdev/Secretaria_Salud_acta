// NOVEDAD:contratos-carga — revisa y limpia los datos de UNA ficha de contrato (lo usa el servidor sin confiar en el cliente; la web puede usarla para avisar antes).
// No lanza nunca: { ok, errores: [{ campo, mensaje }], ficha } (ficha = datos ya limpios y con sus tipos).
import { camposVacios } from './analizar.js'
import { correoValido, fechaIsoValida, limpiarTexto, normalizarCedula, normalizarNumeroContrato, soloDigitos } from './normalizar.js'

export const MAX_FILAS = 5
// campo → [largo máximo, obligatorio]
export const CAMPOS_TEXTO = {
  numeroProceso: [40, false], modalidad: [120, false], justificacion: [250, false], tipo: [120, false], entidad: [120, false], nit: [30, false],
  nombres: [60, true], apellidos: [60, false], lugarExpedicion: [60, false], direccion: [160, false], ciudad: [60, false],
  usuarioSecop: [60, false], objeto: [3000, true], areaConocimiento: [120, false], nucleoBasico: [150, false], componenteTexto: [120, false],
  lugarEjecucion: [120, false], formaPago: [200, false], concepto: [200, false],
}
const TIPOS_DOC = ['CC', 'CE', 'PA', 'TI']
const MAX_OBLIGACIONES = 80
const MAX_OBLIGACION = 1500

const texto = (v, max) => String(limpiarTexto(v)).replace(/\s+/g, ' ').trim().slice(0, max + 1)
const esTextoOVacio = (v) => v === undefined || v === null || typeof v === 'string' || typeof v === 'number'
/** Un entero: acepta número o texto con solo dígitos; null si viene vacío; NaN si no es un entero. */
const entero = (v) => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : Number.NaN
  if (typeof v === 'string' && /^\d{1,15}$/.test(v.trim())) return Number(v.trim())
  return Number.NaN
}

export function validarFicha(fila) {
  const errores = []
  const mal = (campo, mensaje) => errores.push({ campo, mensaje })
  const f = camposVacios()
  const o = fila && typeof fila === 'object' && !Array.isArray(fila) ? fila : null
  if (!o) {
    mal('', 'Los datos del contrato no vienen en el formato esperado.')
    return { ok: false, errores, ficha: f }
  }
  // textos
  for (const [campo, [max, obligatorio]] of Object.entries(CAMPOS_TEXTO)) {
    const v = o[campo]
    if (!esTextoOVacio(v)) {
      mal(campo, 'Este dato debe ser un texto.')
      continue
    }
    const t = texto(v ?? '', max)
    if (t.length > max) mal(campo, `Es demasiado largo (máximo ${max} caracteres).`)
    else if (obligatorio && t.length < (campo === 'objeto' ? 10 : 2)) mal(campo, campo === 'objeto' ? 'Escribe el objeto del contrato.' : 'Este dato es obligatorio.')
    f[campo] = t.slice(0, max)
  }
  if (f.usuarioSecop && !/^[\w.@-]{1,60}$/.test(f.usuarioSecop)) mal('usuarioSecop', 'El usuario de SECOP solo lleva letras, números, punto, guion, guion bajo o arroba.')
  if (f.nit && !/^[0-9.-]{5,30}$/.test(f.nit)) mal('nit', 'El NIT solo lleva números, puntos y guion.')
  if (f.numeroProceso && !/^[A-Za-z0-9][A-Za-z0-9._/-]{2,39}$/.test(f.numeroProceso)) mal('numeroProceso', 'El número del proceso no es válido (letras, números y guiones).')
  // número de contrato (solo dígitos, único)
  if (!esTextoOVacio(o.numeroContrato)) mal('numeroContrato', 'El número del contrato debe ser un texto o un número.')
  f.numeroContrato = normalizarNumeroContrato(o.numeroContrato)
  if (!/^\d{4,30}$/.test(f.numeroContrato)) mal('numeroContrato', 'El número del contrato lleva solo números (entre 4 y 30).')
  // cédula
  if (!esTextoOVacio(o.numeroDocumento)) mal('numeroDocumento', 'La cédula debe ser un texto o un número.')
  f.numeroDocumento = normalizarCedula(o.numeroDocumento).valor
  if (!/^\d{5,15}$/.test(f.numeroDocumento)) mal('numeroDocumento', 'La cédula lleva solo números (entre 5 y 15).')
  const td = String(o.tipoDocumento ?? 'CC').toUpperCase()
  if (TIPOS_DOC.includes(td)) f.tipoDocumento = td
  else mal('tipoDocumento', 'El tipo de documento no es válido.')
  // teléfono y correo
  if (!esTextoOVacio(o.telefono)) mal('telefono', 'El teléfono debe ser un texto o un número.')
  f.telefono = soloDigitos(o.telefono, 16)
  if (f.telefono && (f.telefono.length < 7 || f.telefono.length > 12)) mal('telefono', 'El teléfono lleva entre 7 y 12 números.')
  const correo = typeof o.correo === 'string' ? o.correo.trim().toLowerCase() : ''
  if (o.correo !== undefined && o.correo !== null && typeof o.correo !== 'string') mal('correo', 'El correo debe ser un texto.')
  else if (correo && !correoValido(correo)) mal('correo', 'El correo no es válido.')
  else f.correo = correo
  // vigencia
  if (!esTextoOVacio(o.vigencia)) mal('vigencia', 'La vigencia debe ser un año.')
  f.vigencia = String(o.vigencia ?? '').trim()
  if (f.vigencia && !/^(19|20)\d{2}$/.test(f.vigencia)) mal('vigencia', 'La vigencia es un año de cuatro cifras.')
  // plazo
  const meses = entero(o.plazoMeses ?? 0) ?? 0
  const dias = entero(o.plazoDias ?? 0) ?? 0
  if (Number.isNaN(meses) || meses < 0 || meses > 120) mal('plazoMeses', 'Los meses del plazo van de 0 a 120.')
  else f.plazoMeses = meses
  if (Number.isNaN(dias) || dias < 0 || dias > 3650) mal('plazoDias', 'Los días del plazo van de 0 a 3650.')
  else f.plazoDias = dias
  if (!errores.some((e) => e.campo === 'plazoMeses' || e.campo === 'plazoDias') && f.plazoMeses + f.plazoDias <= 0) mal('plazoMeses', 'El plazo del contrato debe ser de al menos un día.')
  // dinero (pesos enteros)
  const total = entero(o.valorTotal)
  if (total === null || Number.isNaN(total) || total <= 0 || total > 1e13) mal('valorTotal', 'El valor total es un número entero de pesos mayor que cero.')
  else f.valorTotal = total
  const mens = entero(o.mensualidad)
  if (Number.isNaN(mens) || (mens !== null && (mens < 0 || mens > 1e13))) mal('mensualidad', 'La mensualidad es un número entero de pesos.')
  else if (mens !== null && f.valorTotal !== null && mens > f.valorTotal) mal('mensualidad', 'La mensualidad no puede ser mayor que el valor total.')
  else f.mensualidad = mens
  const bf = entero(o.baseFraccion ?? 30) ?? 30
  if (Number.isNaN(bf) || bf < 1 || bf > 365) mal('baseFraccion', 'La base de la fracción son los días del mes (por ejemplo 30).')
  else f.baseFraccion = bf
  // CDP
  const cdp = String(o.cdpNumero ?? '').trim()
  if (cdp && !/^\d{1,12}$/.test(cdp)) mal('cdpNumero', 'El número del CDP lleva solo números.')
  else f.cdpNumero = cdp
  const fecha = String(o.cdpFecha ?? '').trim()
  if (fecha && !fechaIsoValida(fecha)) mal('cdpFecha', 'La fecha del CDP debe ser AAAA-MM-DD.')
  else f.cdpFecha = fecha
  const rubro = String(o.rubro ?? '').replace(/\s+/g, '')
  if (rubro && !/^[0-9A-Za-z.-]{1,120}$/.test(rubro)) mal('rubro', 'El rubro solo lleva números, letras, puntos y guiones.')
  else f.rubro = rubro
  // obligaciones (una por fila)
  if (o.obligaciones !== undefined && !Array.isArray(o.obligaciones)) mal('obligaciones', 'Las obligaciones deben ser una lista.')
  else {
    const lista = (o.obligaciones ?? []).slice(0, MAX_OBLIGACIONES + 1)
    if (lista.length > MAX_OBLIGACIONES) mal('obligaciones', `Hay demasiadas obligaciones (máximo ${MAX_OBLIGACIONES}).`)
    for (const [i, x] of lista.entries()) {
      if (typeof x !== 'string') {
        mal('obligaciones', `La obligación ${i + 1} debe ser un texto.`)
        continue
      }
      const t = texto(x, MAX_OBLIGACION)
      if (t.length > MAX_OBLIGACION) mal('obligaciones', `La obligación ${i + 1} es demasiado larga (máximo ${MAX_OBLIGACION} caracteres).`)
      else if (t.length >= 3) f.obligaciones.push(t)
    }
  }
  return { ok: errores.length === 0, errores, ficha: f }
}
