// NOVEDAD:contratos-actas-inicio — lee el TEXTO del «Acta de inicio» (SIRCC II, Formato No. 1088) y la VERIFICA contra el contrato ya cargado.
// El PDF nunca viaja ni se guarda: el navegador extrae el texto (textoDePaginas) y el servidor lo vuelve a analizar con esta misma función.
// Lectura SOLO local, por etiquetas y reglas (jamás IA externa): lo que no se halla queda vacío con una advertencia; nunca se adivina.
// Es tolerante a saltos de línea: la tabla puede salir una celda por línea (etiqueta, luego valor) o con la etiqueta y el valor en la misma línea;
// todo se reduce a una sola línea y se parte por las etiquetas. Nunca lanza; las expresiones son lineales y con topes (sin retroceso catastrófico).
import { legibilidad, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO } from './analizar.js'
import { dineroDetalle, fechaDeTexto, fechaIsoValida, limpiarTexto, MAX_TEXTO, normalizarNumeroContrato, parsearPlazo, sinAcentos, soloDigitos } from './normalizar.js'

export const MENSAJE_NO_ES_ACTA = 'Este PDF no parece un acta de inicio (no se encontraron sus secciones).'
export const MAX_CRONOGRAMA = 60
export const MAX_IMPUESTOS = 20
export const MAX_GARANTIAS = 10
export const MAX_SUPERVISORES = 10

/** Los datos del acta, cada uno separado, todos vacíos. */
export function camposActaVacios() {
  return {
    numeroActa: '', formato: '', modalidad: '', tipoContratacion: '', justificacion: '', numeroProceso: '', numeroContrato: '', numeroContratoSecop: '', fechaSuscripcion: '',
    objeto: '', contratista: '', identificacionContratista: '', representanteLegal: '', valorContrato: null, anticipo: null, formaPago: '', plazoMeses: 0, plazoDias: 0, interventor: '',
    supervisores: [],
    cdp: { numero: '', valor: null, fecha: '' }, rp: { numero: '', valor: null, fecha: '' }, rubro: '', concepto: '',
    impuestos: [], garantias: [],
    fechaInicio: '', fechaFin: '', supervisorFirma: '', numeroFirmaContratista: '', numeroFirmaSupervisor: '',
    cronograma: [], totalCronograma: null,
  }
}

// ---------- fechas y dinero ----------
const dosD = (n) => String(n).padStart(2, '0')
const iso = (y, m, d) => `${y}-${dosD(m)}-${dosD(d)}`
const partes = (s) => ({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) })
const diasDelMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const msDe = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
export const sumarDias = (s, n) => new Date(msDe(s) + n * 86400000).toISOString().slice(0, 10)
export const diasEntre = (a, b) => Math.round((msDe(b) - msDe(a)) / 86400000)
/** «2/2/2026» → «2026-02-02»; '' si no es una fecha válida. */
export function fechaDMA(d, m, a) {
  const y = Number(a)
  const mm = Number(m)
  const dd = Number(d)
  if (!Number.isInteger(y) || !Number.isInteger(mm) || !Number.isInteger(dd) || y < 1990 || y > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return ''
  const s = iso(y, mm, dd)
  return fechaIsoValida(s) ? s : ''
}
/** «$ 3.089.340,80» → 308934080 (centavos); null si no es dinero. */
export function dineroCentavos(texto) {
  const d = dineroDetalle(texto)
  if (!d) return null
  const c = d.pesos * 100 + Number(String(d.decimales).padEnd(2, '0').slice(0, 2) || 0)
  return Number.isSafeInteger(c) ? c : null
}
const pesosDe = (t) => dineroDetalle(t)?.pesos ?? null

/**
 * Fecha de finalización según la regla legal de 30 días: todos los meses cuentan 30; del mes de inicio van los días reales hasta fin de mes
 * (tope 30; si empieza el día 1 cuenta el mes entero, 30), luego meses de 30 y el resto en el último. Solo se usa para ADVERTIR: el acta manda.
 * '' si los datos no sirven.
 */
export function calcularFin(inicio, meses, dias) {
  if (!fechaIsoValida(inicio)) return ''
  const total = Number(meses) * 30 + Number(dias)
  if (!Number.isInteger(total) || total < 1 || total > 36500) return ''
  const { y, m, d } = partes(inicio)
  const hastaFinDeMes = diasDelMes(y, m) - d + 1
  const primero = d === 1 ? 30 : Math.min(30, hastaFinDeMes)
  if (total <= primero) return sumarDias(inicio, total - 1)
  const resto = total - primero
  const completos = Math.floor(resto / 30)
  const sobra = resto % 30
  const mes0 = y * 12 + (m - 1)
  const fm = (k) => ({ y: Math.floor((mes0 + k) / 12), m: ((mes0 + k) % 12) + 1 })
  if (sobra === 0) {
    const f = fm(completos)
    return iso(f.y, f.m, diasDelMes(f.y, f.m))
  }
  const f = fm(completos + 1)
  return iso(f.y, f.m, sobra)
}
const ultimoDiaDelMes = (s) => {
  const { y, m } = partes(s)
  return iso(y, m, diasDelMes(y, m))
}
/** Días que cuenta un periodo de pago (mes completo = 30; si no, los días reales con tope 30); null si abarca varios meses o no se entiende. */
export function diasDePeriodo(desde, hasta) {
  if (!fechaIsoValida(desde) || !fechaIsoValida(hasta) || hasta < desde) return null
  if (desde.slice(0, 7) !== hasta.slice(0, 7)) return null
  if (desde.slice(8) === '01' && hasta === ultimoDiaDelMes(desde)) return 30
  return Math.min(30, diasEntre(desde, hasta) + 1)
}

// ---------- el texto ----------
const exec = (re, s, desde = 0) => {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  r.lastIndex = desde
  return r.exec(s)
}
const NA = (v) => /^(?:n\s?\/\s?a|no aplica|ninguno|-)$/i.test(String(v ?? '').trim())
const sinNA = (v) => (NA(v) ? '' : String(v ?? '').trim())

// una línea «a b c d e f» con casi todo en letras sueltas (la cabecera de SIRCC II sale así con pdfjs)
function lineaEspaciada(l) {
  const toks = l.trim().split(/\s+/)
  if (toks.length < 8) return false
  let cortos = 0
  for (const t of toks) if (t.length <= 2) cortos++
  return cortos / toks.length >= 0.7
}

/** 'ilegible' | 'fragmentado' | null: igual que para el contrato, pero sin contar la cabecera espaciada que el acta trae en cada página. */
export function legibilidadActa(entrada) {
  const raw = limpiarTextoLineas(String(entrada ?? '').slice(0, MAX_TEXTO))
  const lineas = raw.split('\n')
  const buenas = []
  let malas = 0
  let total = 0
  for (const l of lineas) {
    const n = l.replace(/\s+/g, '').length
    total += n
    if (lineaEspaciada(l)) malas += n
    else buenas.push(l)
  }
  if (total >= 300 && malas / total > 0.6) return 'fragmentado'
  return legibilidad(buenas.join(' ').replace(/ {2,}/g, ' ').trim())
}

// como limpiarTexto, pero conservando los saltos de línea (para reconocer las líneas espaciadas)
function limpiarTextoLineas(t) {
  return t.split(/\r\n?|\n/).map((l) => limpiarTexto(l)).join('\n')
}

function prepararActa(entrada) {
  const raw = limpiarTextoLineas(String(entrada ?? '').slice(0, MAX_TEXTO))
  const buenas = []
  const espaciadas = []
  for (const l of raw.split('\n')) (lineaEspaciada(l) ? espaciadas : buenas).push(l)
  const plano = buenas.join(' ').replace(/\s+/g, ' ').trim()
  const compacto = espaciadas.map((l) => l.replace(/\s+/g, '')).join(' ')
  return { base: plano, sa: sinAcentos(plano), compacto: sinAcentos(compacto) }
}

// la cabecera sin espaciar que se repite en cada página (formato PyMuPDF u otros lectores)
function quitarEncabezadosActa(base, sa) {
  const rangos = []
  for (const m of sa.matchAll(/documento no\.?\s{0,2}:?\s{0,2}[a-z0-9][a-z0-9-]{3,40} gobernacion del cesar acta de inicio pagina \d{1,3} de \d{1,3}/g)) rangos.push([m.index, m.index + m[0].length])
  for (const m of sa.matchAll(/impreso por .{0,400}?todos los derechos reservados\.?/g)) rangos.push([m.index, m.index + m[0].length])
  if (!rangos.length) return { base, sa }
  rangos.sort((a, b) => a[0] - b[0])
  let b = ''
  let s = ''
  let pos = 0
  for (const [i, f] of rangos) {
    if (i < pos) continue
    b += `${base.slice(pos, i)} `
    s += `${sa.slice(pos, i)} `
    pos = f
  }
  return { base: b + base.slice(pos), sa: s + sa.slice(pos) }
}

/** Parte [desde, hasta) por las etiquetas halladas EN ORDEN: { clave: texto }. Una etiqueta que no aparece se salta. */
function porEtiquetas(base, sa, etiquetas, desde, hasta) {
  const halladas = []
  let pos = desde
  for (const [clave, re] of etiquetas) {
    const m = exec(re, sa, pos)
    if (!m || m.index >= hasta) continue
    halladas.push({ clave, ini: m.index, fin: m.index + m[0].length })
    pos = m.index + m[0].length
  }
  const out = {}
  halladas.forEach((h, i) => {
    const fin = i + 1 < halladas.length ? halladas[i + 1].ini : hasta
    out[h.clave] = base.slice(h.fin, Math.min(fin, h.fin + 4000)).trim()
  })
  return out
}

const ETIQUETAS_GENERALES = [
  ['modalidad', /modalidad de contratacion/],
  ['tipoContratacion', /tipo de contratacion/],
  ['justificacion', /justificacion de contratacion/],
  ['numeroProceso', /no\.?\s{0,2}del proceso de seleccion/],
  ['numeroContrato', /numero del contrato\s{0,2}\/\s{0,2}convenio/],
  ['numeroContratoSecop', /numero del contrato secop\s{0,2}ii/],
  ['fechaSuscripcion', /fecha de suscripcion del contrato/],
  ['objeto', /objeto del contrato/],
  ['contratista', /\bcontratista\b/],
  ['identificacionContratista', /identificacion del contratista/],
  ['representanteLegal', /representante legal/],
  ['identificacionRepresentante', /identificacion del representante legal/],
  ['valorContrato', /valor del contrato/],
  ['anticipo', /anticipo\s{0,2}\(\s{0,2}[0-9.,]{1,8}\s{0,2}%\s{0,2}\)\s{0,2}valor del contrato/],
  ['formaPago', /forma de pago o desembolsos?/],
  ['plazo', /\bplazo(?=\s{1,3}\d{1,4}\s{1,3}(?:mes|dia))/],
  ['interventor', /\binterventor\b/],
  ['supervisores', /supervisores del contrato/],
]

const RE_FECHA_LARGA = '(\\d{1,2})\\s{1,3}de\\s{1,3}([a-z]+)\\s{1,3}de\\s{1,3}(\\d{4})'
const RE_PRESUPUESTO = new RegExp(`n\\s{0,2}[°º.]?\\s{0,2}(\\d{1,12})\\s{1,3}valor\\s{1,3}\\$\\s{0,3}([0-9][0-9.,]{0,24})\\s{1,3}fecha\\s{1,3}${RE_FECHA_LARGA}`, 'g')

function leerPresupuesto(base, sa, desde, hasta, nombre, aviso) {
  const trozo = sa.slice(desde, hasta)
  const todas = [...trozo.matchAll(RE_PRESUPUESTO)].slice(0, 5)
  if (!todas.length) {
    aviso(nombre.toLowerCase(), 'revisar', `No se encontró el ${nombre} (número, valor y fecha).`)
    return { numero: '', valor: null, fecha: '' }
  }
  if (todas.length > 1) aviso(nombre.toLowerCase(), 'revisar', `El acta trae más de un ${nombre}; se tomó el primero. Revisa los demás.`)
  const m = todas[0]
  const valor = pesosDe(`$ ${m[2]}`)
  const fecha = fechaDeTexto(m[3], m[4], m[5])
  if (!fecha) aviso(nombre.toLowerCase(), 'revisar', `No se entendió la fecha del ${nombre}.`)
  return { numero: m[1], valor, fecha }
}

const RE_IMPUESTO = /([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ .-]{2,80}?)\s{1,3}\$\s{0,3}([0-9][0-9.,]{0,24})\s{1,3}([0-9][0-9.,]{0,6})\s{0,2}%\s{1,3}\$\s{0,3}([0-9][0-9.,]{0,24})\s{1,3}(\d{3,20}|-)\s{1,3}(\d{1,2}\/\d{1,2}\/\d{4}|-)/g
const RE_GARANTIA = /([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ .,&-]{2,100}?)\s{1,3}([A-Za-z0-9.-]{0,12}\d[A-Za-z0-9.-]{2,38})\s{1,3}([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ ,/.-]{2,100}?)\s{1,3}\$\s{0,3}([0-9][0-9.,]{0,24})\s{1,3}(\d{1,2}\/\d{1,2}\/\d{4})\s{1,3}(?:al|a)\s{1,3}(\d{1,2}\/\d{1,2}\/\d{4})(?:\s{1,3}([0-9A-Za-z-]{3,30}))?/gi
const RE_APROBACION = new RegExp(`([A-Za-z0-9][A-Za-z0-9.\\-/]{3,40})\\s{1,3}del\\s{1,3}${RE_FECHA_LARGA}`, 'gi')
const RE_SUPERVISOR = new RegExp(`(\\d{5,15})\\s{1,3}([A-ZÁÉÍÓÚÑ][^\\d]{2,119}?)\\s{1,3}${RE_FECHA_LARGA}`, 'gi')
const RE_CRONOGRAMA = /(?:^|\s)(\d{1,3})\s{1,3}(\d{1,2})\/(\d{1,2})\/(\d{4})\s{1,3}([^$]{3,400}?)\s{0,3}\$\s{0,3}([0-9][0-9.,]{0,24})/g
const RE_FIRMA = /firmado electronicamente en sircc\s{0,2}ii\s{0,3}(#[a-z0-9]{3,24})\s{1,3}([^#]{3,140}?)\s{1,3}(contratista|supervisor|interventor|representante legal)\b/dg

const limpiarNombre = (s, max = 120) => String(s ?? '').replace(/-\s+/g, '-').replace(/\s+/g, ' ').trim().slice(0, max)

function leerImpuestos(base, sa, desde, hasta, aviso) {
  let ini = desde
  const enc = exec(/fecha de\s{1,3}pago/, sa, desde)
  if (enc && enc.index < hasta) ini = enc.index + enc[0].length
  const trozo = base.slice(ini, hasta).slice(0, 8000)
  const out = []
  for (const m of trozo.matchAll(RE_IMPUESTO)) {
    if (out.length >= MAX_IMPUESTOS) {
      aviso('impuestos', 'revisar', `Hay más de ${MAX_IMPUESTOS} impuestos; solo se leyeron los primeros.`)
      break
    }
    const fp = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(m[6])
    out.push({
      nombre: limpiarNombre(m[1], 100),
      valorBase: pesosDe(`$ ${m[2]}`),
      tarifa: Number(m[3].replace(/\./g, '').replace(',', '.')) || 0,
      valor: pesosDe(`$ ${m[4]}`),
      numeroLiquidacion: m[5] === '-' ? '' : m[5],
      fechaPago: fp ? fechaDMA(fp[1], fp[2], fp[3]) || null : null,
    })
  }
  return out
}

function leerGarantias(base, sa, desde, hasta, aprobDesde, aprobHasta, aviso) {
  let ini = desde
  const enc = exec(/documento\s{1,3}soporte/, sa, desde)
  if (enc && enc.index < hasta) ini = enc.index + enc[0].length
  const trozo = base.slice(ini, hasta).slice(0, 8000)
  const out = []
  for (const m of trozo.matchAll(RE_GARANTIA)) {
    if (out.length >= MAX_GARANTIAS) {
      aviso('garantias', 'revisar', `Hay más de ${MAX_GARANTIAS} garantías; solo se leyeron las primeras.`)
      break
    }
    const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(m[5])
    const h = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(m[6])
    out.push({
      aseguradora: limpiarNombre(m[1], 120),
      numeroPoliza: m[2],
      amparo: limpiarNombre(m[3], 120),
      valorAsegurado: dineroCentavos(`$ ${m[4]}`),
      vigenciaDesde: d ? fechaDMA(d[1], d[2], d[3]) : '',
      vigenciaHasta: h ? fechaDMA(h[1], h[2], h[3]) : '',
      numeroDocumentoSoporte: m[7] ?? '',
      aprobacion: '',
      fechaAprobacion: '',
    })
  }
  // «APROBACIÓN DE GARANTÍAS - RESOLUCIÓN Y FECHA»: «CO1.WRT.… DEL 2 DE FEBRERO DE 2026» (una por garantía, o una sola para todas)
  if (aprobDesde >= 0) {
    const t = base.slice(aprobDesde, aprobHasta).slice(0, 2000)
    const aps = [...t.matchAll(RE_APROBACION)].slice(0, MAX_GARANTIAS).map((m) => ({ aprobacion: m[1].slice(0, 60), fechaAprobacion: fechaDeTexto(m[2], m[3], m[4]) }))
    if (aps.length === out.length) out.forEach((g, i) => Object.assign(g, aps[i]))
    else if (aps.length === 1) out.forEach((g) => Object.assign(g, aps[0]))
    else if (out.length) aviso('garantias', 'revisar', 'No se pudo emparejar la aprobación de cada garantía; complétala a mano.')
  }
  return out
}

function leerCronograma(base, sa, desde, hasta, aviso) {
  let ini = desde
  const enc = exec(/item\s{1,3}fecha\s{1,3}descripcion\s{1,3}valor/, sa, desde)
  if (enc && enc.index < hasta) ini = enc.index + enc[0].length
  // el total cierra la tabla («TOTAL $ …»)
  const tot = exec(/\btotal\s{0,2}\$\s{0,3}([0-9][0-9.,]{0,24})/, sa, ini)
  const finFilas = tot && tot.index < hasta ? tot.index : hasta
  const trozo = base.slice(ini, finFilas).slice(0, 20000)
  const filas = []
  for (const m of trozo.matchAll(RE_CRONOGRAMA)) {
    if (filas.length >= MAX_CRONOGRAMA) {
      aviso('cronograma', 'revisar', `El cronograma tiene más de ${MAX_CRONOGRAMA} pagos; solo se leyeron los primeros.`)
      break
    }
    const descripcion = limpiarNombre(m[5], 300)
    let desdeP = ''
    let hastaP = ''
    const rango = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s{1,3}al\s{1,3}(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(descripcion)
    if (rango) {
      desdeP = fechaDMA(rango[1], rango[2], rango[3])
      hastaP = fechaDMA(rango[4], rango[5], rango[6])
    } else {
      const mes = /\bperiodo\s{1,3}([a-záéíóúñ]+)\s{1,3}de\s{1,3}(\d{4})/i.exec(descripcion)
      const primero = mes ? fechaDeTexto(1, mes[1], mes[2]) : ''
      if (primero) [desdeP, hastaP] = [primero, ultimoDiaDelMes(primero)]
    }
    const item = Number(m[1])
    if (!desdeP || !hastaP) aviso('cronograma', 'revisar', `No se entendió el periodo del pago ${item}; complétalo a mano.`)
    filas.push({ item, fecha: fechaDMA(m[2], m[3], m[4]), descripcion, desde: desdeP, hasta: hastaP, valor: pesosDe(`$ ${m[6]}`) })
  }
  return { filas, total: tot && tot.index < hasta ? pesosDe(`$ ${tot[1]}`) : null }
}

function analizar(entrada) {
  const adv = []
  const aviso = (campo, nivel, mensaje) => adv.push({ campo, nivel, mensaje })
  const campos = camposActaVacios()
  const leg = legibilidadActa(entrada)
  if (leg === 'ilegible') return { ok: false, ilegible: true, motivo: MENSAJE_ILEGIBLE, campos, advertencias: adv }
  if (leg === 'fragmentado') return { ok: false, ilegible: false, fragmentado: true, motivo: MENSAJE_FRAGMENTADO, campos, advertencias: adv }

  const p = prepararActa(entrada)
  const sa0 = p.sa
  if (!/acta de inicio/.test(sa0) || !(exec(/datos generales del contrato/, sa0) || exec(/cronograma de entregas/, sa0))) return { ok: false, ilegible: false, motivo: MENSAJE_NO_ES_ACTA, campos, advertencias: adv }

  // cabecera: número del acta y formato (antes de quitar las cabeceras repetidas)
  const doc = exec(/documento no\.?\s{0,2}:?\s{0,2}([a-z0-9][a-z0-9-]{3,40})/, sa0)
  if (doc) campos.numeroActa = p.base.slice(doc.index + doc[0].length - doc[1].length, doc.index + doc[0].length).toUpperCase()
  else aviso('numeroActa', 'error', 'No se encontró el número del acta (Documento No.).')
  const fmt = exec(/formato\s{0,2}no\.?\s{0,2}(\d{3,5})/, sa0) ?? exec(/formato\s{0,2}no\.?\s{0,2}(\d{3,5})/, p.compacto)
  campos.formato = fmt ? fmt[1] : ''
  if (!campos.formato) aviso('formato', 'info', 'No se encontró el número del formato.')
  else if (campos.formato !== '1088') aviso('formato', 'revisar', `El formato es el ${campos.formato} y no el 1088: revisa que sea un acta de inicio.`)

  const { base, sa } = quitarEncabezadosActa(p.base, sa0)
  const fin = sa.length

  // ---------- secciones ----------
  const idx = (re, desde = 0) => exec(re, sa, desde)?.index ?? -1
  const i1 = idx(/1\.\s{0,2}datos generales del contrato/)
  const i2 = idx(/2\.\s{0,2}datos financieros/, Math.max(0, i1))
  const i3 = idx(/3\.\s{0,2}pagos de impuestos/, Math.max(0, i2))
  const i4 = idx(/4\.\s{0,2}garantias constituidas/, Math.max(0, i3, i2))
  const i5 = idx(/5\.\s{0,2}cronograma de entregas/, Math.max(0, i4, i3, i2))
  const sig = (...c) => c.filter((x) => x >= 0).sort((a, b) => a - b)
  const despuesDe = (i, ...otros) => sig(...otros).find((x) => x > i) ?? fin

  // ---------- 1. datos generales ----------
  if (i1 < 0) aviso('general', 'revisar', 'No se encontró la sección «Datos generales del contrato».')
  const ini1 = i1 >= 0 ? i1 : 0
  const fin1 = i1 >= 0 ? despuesDe(i1, i2, i3, i4, i5) : despuesDe(0, i2, i3, i4, i5)
  const tab = {}
  {
    // «contratista» se busca a mano: es la última aparición de la palabra antes de «IDENTIFICACIÓN DEL CONTRATISTA» (el objeto puede nombrarla)
    const etiquetas = ETIQUETAS_GENERALES.filter(([k]) => k !== 'contratista')
    const t0 = porEtiquetas(base, sa, etiquetas, ini1, fin1)
    Object.assign(tab, t0)
    const iObj = exec(/objeto del contrato/, sa, ini1)
    const iId = exec(/identificacion del contratista/, sa, ini1)
    if (iObj && iId && iObj.index < iId.index) {
      let ult = -1
      const re = /\bcontratista\b/g
      re.lastIndex = iObj.index + iObj[0].length
      for (let m = re.exec(sa); m && m.index < iId.index; m = re.exec(sa)) ult = m.index
      if (ult >= 0) {
        tab.objeto = base.slice(iObj.index + iObj[0].length, ult).trim().slice(0, 3000)
        tab.contratista = base.slice(ult + 'contratista'.length, iId.index).trim()
      }
    }
  }
  const corto = (clave, max, etiqueta) => {
    const v = (tab[clave] ?? '').replace(/\s+/g, ' ').trim()
    if (!v) {
      aviso(clave, 'revisar', `No se encontró ${etiqueta}.`)
      return ''
    }
    if (v.length > max) {
      aviso(clave, 'revisar', `${etiqueta[0].toUpperCase()}${etiqueta.slice(1)} salió demasiado largo: no se tomó, escríbelo a mano.`)
      return ''
    }
    return v
  }
  campos.modalidad = corto('modalidad', 120, 'la modalidad de contratación')
  campos.tipoContratacion = corto('tipoContratacion', 120, 'el tipo de contratación')
  campos.justificacion = corto('justificacion', 250, 'la justificación de la contratación')
  const proc = (tab.numeroProceso ?? '').replace(/\s+/g, '')
  campos.numeroProceso = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,38}$/.test(proc) ? proc.toUpperCase() : ''
  if (!campos.numeroProceso) aviso('numeroProceso', 'revisar', 'No se encontró el número del proceso de selección.')
  const rawNumero = (tab.numeroContrato ?? '').replace(/\s+/g, ' ').trim()
  campos.numeroContrato = rawNumero.length <= 40 ? normalizarNumeroContrato(rawNumero) : ''
  if (!/^\d{4,30}$/.test(campos.numeroContrato)) {
    campos.numeroContrato = ''
    aviso('numeroContrato', 'error', 'No se encontró el número del contrato.')
  } else if (/[A-Za-z]/.test(rawNumero)) aviso('numeroContrato', 'revisar', 'El número del contrato traía letras; se tomaron solo los números. Revísalo.')
  const secop = (tab.numeroContratoSecop ?? '').replace(/\s+/g, '')
  campos.numeroContratoSecop = /^[A-Za-z0-9][A-Za-z0-9._-]{3,39}$/.test(secop) ? secop.toUpperCase() : ''
  if (!campos.numeroContratoSecop) aviso('numeroContratoSecop', 'info', 'No se encontró el número del contrato en SECOP II.')
  const fs = /^(\d{1,2})\s{1,3}de\s{1,3}([a-záéíóúñ]+)\s{1,3}de\s{1,3}(\d{4})\s*$/i.exec((tab.fechaSuscripcion ?? '').slice(0, 60))
  campos.fechaSuscripcion = fs ? fechaDeTexto(fs[1], fs[2], fs[3]) : ''
  if (!campos.fechaSuscripcion) aviso('fechaSuscripcion', 'revisar', 'No se encontró la fecha de suscripción del contrato.')
  campos.objeto = (tab.objeto ?? '').replace(/\s+/g, ' ').trim().slice(0, 3000)
  if (!campos.objeto) aviso('objeto', 'info', 'No se encontró el objeto del contrato.')
  campos.contratista = corto('contratista', 120, 'el nombre del contratista')
  const ident = (tab.identificacionContratista ?? '').replace(/\s+/g, '')
  campos.identificacionContratista = /^[0-9.]{5,20}$/.test(ident) ? soloDigitos(ident, 15) : ''
  if (!campos.identificacionContratista) aviso('identificacionContratista', 'error', 'No se encontró la identificación del contratista.')
  campos.representanteLegal = sinNA((tab.representanteLegal ?? '').replace(/\s+/g, ' ').slice(0, 120))
  campos.valorContrato = pesosDe(tab.valorContrato ?? '')
  if (campos.valorContrato === null) aviso('valorContrato', 'error', 'No se encontró el valor del contrato.')
  campos.anticipo = pesosDe(tab.anticipo ?? '')
  if (campos.anticipo === null) aviso('anticipo', 'info', 'No se encontró el anticipo.')
  campos.formaPago = (tab.formaPago ?? '').replace(/\s+/g, ' ').trim().slice(0, 4000)
  if (!campos.formaPago) aviso('formaPago', 'info', 'No se encontró la forma de pago.')
  // plazo: «8 MESES Y 0 DÍAS»
  const plazo = parsearPlazo((tab.plazo ?? '').slice(0, 80))
  if (plazo && plazo.meses + plazo.dias > 0) [campos.plazoMeses, campos.plazoDias] = [plazo.meses, plazo.dias]
  else aviso('plazoMeses', 'revisar', 'No se encontró el plazo del contrato.')
  // interventor (casi siempre «N/A»)
  const inter = /nombre del interventor\s{1,3}(.{1,120}?)\s{1,3}fecha de designacion/.exec(sinAcentos(tab.interventor ?? '').slice(0, 600))
  if (inter) campos.interventor = sinNA((tab.interventor ?? '').slice(inter.index + 'nombre del interventor'.length, inter.index + inter[0].length - 'fecha de designacion'.length).replace(/\s+/g, ' ').slice(0, 120))

  // supervisores del contrato: filas «identificación NOMBRE fecha de designación»
  {
    let t = tab.supervisores ?? ''
    const enc = /fecha designacion/.exec(sinAcentos(t.slice(0, 400)))
    if (enc) t = t.slice(enc.index + enc[0].length)
    for (const m of t.slice(0, 6000).matchAll(RE_SUPERVISOR)) {
      if (campos.supervisores.length >= MAX_SUPERVISORES) {
        aviso('supervisores', 'revisar', `Hay más de ${MAX_SUPERVISORES} supervisores; solo se leyeron los primeros.`)
        break
      }
      campos.supervisores.push({ identificacion: soloDigitos(m[1], 15), nombre: limpiarNombre(m[2], 120), fechaDesignacion: fechaDeTexto(m[3], m[4], m[5]) })
    }
    if (!campos.supervisores.length) aviso('supervisores', 'revisar', 'No se encontró el supervisor del contrato.')
    else if (campos.supervisores.length > 1) aviso('supervisores', 'info', 'El acta trae varios supervisores; el primero queda como el actual.')
  }

  // ---------- 2. datos financieros ----------
  if (i2 < 0) aviso('cdp', 'revisar', 'No se encontró la sección «Datos financieros».')
  const ini2 = i2 >= 0 ? i2 : 0
  const fin2 = i2 >= 0 ? despuesDe(i2, i3, i4, i5) : fin
  const iCdp = exec(/disponibilidad presupuestal\s{0,2}-\s{0,2}cdp/, sa, ini2)
  const iRp = exec(/registro\(?s?\)?\s{0,2}presupuestal\(?es\)?\s{0,2}-\s{0,2}rp/, sa, ini2)
  const iRub = exec(/rubro\(?s?\)?\s{0,2}presupuestal\(?es\)?\s{0,2}afectado\(?s?\)?/, sa, ini2)
  const tope = (a, ...otros) => (a ? ([...otros.filter((o) => o && o.index > a.index).map((o) => o.index), fin2].sort((x, y) => x - y)[0]) : -1)
  if (iCdp && iCdp.index < fin2) campos.cdp = leerPresupuesto(base, sa, iCdp.index + iCdp[0].length, tope(iCdp, iRp, iRub), 'CDP', aviso)
  else aviso('cdp', 'revisar', 'No se encontró el CDP.')
  if (iRp && iRp.index < fin2) campos.rp = leerPresupuesto(base, sa, iRp.index + iRp[0].length, tope(iRp, iCdp, iRub), 'RP', aviso)
  else aviso('rp', 'revisar', 'No se encontró el RP.')
  if (iRub && iRub.index < fin2) {
    const t = base.slice(iRub.index + iRub[0].length, fin2).replace(/\s+/g, ' ').trim().slice(0, 400)
    // «05 - 3.8.1.1.1.1 - 2.3.2.02.02.009.41 - 20 - TALENTO HUMANO»: el código sin espacios y, al final, el concepto
    const k = /^([0-9][0-9A-Za-z.\s-]{0,118}?)\s-\s([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ ,./()-]{1,199})$/.exec(t)
    if (k) [campos.rubro, campos.concepto] = [k[1].replace(/\s+/g, ''), k[2].trim()]
    else if (/^[0-9][0-9A-Za-z.\s-]{0,118}$/.test(t)) campos.rubro = t.replace(/\s+/g, '')
    else aviso('rubro', 'revisar', 'No se entendió el rubro presupuestal; escríbelo a mano.')
    if (campos.rubro && !campos.concepto) aviso('concepto', 'info', 'No se encontró el concepto del rubro.')
  } else aviso('rubro', 'revisar', 'No se encontró el rubro presupuestal.')

  // ---------- 3. impuestos ----------
  if (i3 >= 0) campos.impuestos = leerImpuestos(base, sa, i3, despuesDe(i3, i4, i5), aviso)
  else aviso('impuestos', 'info', 'No se encontró la sección de impuestos.')
  if (i3 >= 0 && !campos.impuestos.length) aviso('impuestos', 'info', 'No se pudo leer ningún impuesto.')

  // ---------- 4. garantías ----------
  if (i4 >= 0) {
    const finG = despuesDe(i4, i5)
    const ap = exec(/aprobacion de garantias\s{0,2}-?\s{0,2}resolucion y\s{1,3}fecha/, sa, i4)
    const iAp = ap && ap.index < finG ? ap : null
    const iCuerpo = exec(/(?:el dia\s{1,3}\d{1,2}\s{1,3}de\s{1,3}[a-z]+\s{1,3}de\s{1,3}\d{4},?\s{1,3}se reunieron)/, sa, iAp ? iAp.index : i4)
    const finAp = iCuerpo && iCuerpo.index < finG ? iCuerpo.index : finG
    campos.garantias = leerGarantias(base, sa, i4, iAp ? iAp.index : finG, iAp ? iAp.index + iAp[0].length : -1, finAp, aviso)
    if (!campos.garantias.length) aviso('garantias', 'info', 'No se pudo leer ninguna garantía.')
  } else aviso('garantias', 'info', 'No se encontró la sección de garantías.')

  // ---------- el cuerpo del acta: fecha de inicio y de finalización ----------
  const cuerpoDesde = Math.max(0, i4, i3, i2)
  const mi = exec(new RegExp(`el dia\\s{1,3}${RE_FECHA_LARGA}\\s{0,2},?\\s{1,3}se reunieron`), sa, cuerpoDesde)
  campos.fechaInicio = mi ? fechaDeTexto(mi[1], mi[2], mi[3]) : ''
  if (!campos.fechaInicio) aviso('fechaInicio', 'error', 'No se encontró la fecha de inicio del contrato (el acta dice «El día … se reunieron»).')
  const mf = exec(/finalizacion\s{1,3}el\s{1,3}dia\s{1,3}(\d{1,2})\s{1,3}(?:del?\s{1,3}mes\s{1,3}de\s{1,3}|de\s{1,3})([a-z]+)\s{1,3}(?:del\s{1,3}ano|del?)\s{1,3}(\d{4})/, sa, cuerpoDesde)
  campos.fechaFin = mf ? fechaDeTexto(mf[1], mf[2], mf[3]) : ''
  if (!campos.fechaFin) aviso('fechaFin', 'error', 'No se encontró la fecha de finalización del contrato.')

  // ---------- 5. cronograma ----------
  if (i5 >= 0) {
    const c = leerCronograma(base, sa, i5, fin, aviso)
    campos.cronograma = c.filas
    campos.totalCronograma = c.total
    if (!c.filas.length) aviso('cronograma', 'error', 'No se pudo leer el cronograma de entregas.')
    if (c.total === null && c.filas.length) aviso('totalCronograma', 'info', 'No se encontró el total del cronograma.')
  } else aviso('cronograma', 'error', 'No se encontró el cronograma de entregas.')

  // ---------- firmas (SIRCC II): solo como texto ----------
  const hayFirmas = i5 >= 0 ? sa.slice(i5) : sa
  const baseFirmas = i5 >= 0 ? base.slice(i5) : base
  for (const m of hayFirmas.matchAll(RE_FIRMA)) {
    const num = baseFirmas.slice(m.indices[1][0], m.indices[1][1]).toUpperCase().slice(0, 30)
    const nombre = limpiarNombre(baseFirmas.slice(m.indices[2][0], m.indices[2][1]), 120)
    if (m[3] === 'supervisor' && !campos.supervisorFirma) [campos.supervisorFirma, campos.numeroFirmaSupervisor] = [nombre, num]
    else if (m[3] === 'contratista' && !campos.numeroFirmaContratista) campos.numeroFirmaContratista = num
  }
  if (!campos.supervisorFirma) aviso('supervisorFirma', 'revisar', 'No se encontró la firma del supervisor.')

  return { ok: true, ilegible: false, campos, advertencias: adv }
}

/** Lee el texto del acta de inicio. Nunca lanza: { ok, ilegible?, fragmentado?, motivo?, campos, advertencias: [{ campo, nivel: 'error'|'revisar'|'info', mensaje }] }. */
export function analizarActa(texto) {
  try {
    return analizar(texto)
  } catch {
    return { ok: false, ilegible: false, motivo: 'No se pudo leer el acta. Revisa que sea el acta de inicio.', campos: camposActaVacios(), advertencias: [] }
  }
}

// ---------- verificaciones contra el contrato ya cargado ----------
const nombreDeMes = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fechaLinda = (s) => (fechaIsoValida(s) ? `${Number(s.slice(8))} de ${nombreDeMes[Number(s.slice(5, 7)) - 1]} de ${s.slice(0, 4)}` : s)
const pesos = (n) => `$ ${Number(n).toLocaleString('es-CO')}`
const sumaTotal = (filas) => filas.reduce((a, f) => a + (Number.isSafeInteger(f?.valor) ? f.valor : 0), 0)

/**
 * Compara el acta con el contrato ya cargado. contrato = { numeroContrato, numeroDocumento, valorTotal, mensualidad, cdpNumero, plazoMeses, plazoDias } o null.
 * Devuelve advertencias { campo, nivel, mensaje }; los 'error' impiden guardar. NUNCA corrige nada: el acta manda.
 */
export function verificarActa(acta, contrato, { tieneActa = false, yaCargada = false } = {}) {
  const adv = []
  const a = (campo, nivel, mensaje) => adv.push({ campo, nivel, mensaje })
  const c = acta ?? camposActaVacios()
  if (!contrato) {
    a('numeroContrato', 'error', `Carga primero el contrato ${c.numeroContrato || ''}`.trim() + '.')
  } else {
    if (String(contrato.numeroDocumento ?? '') !== String(c.identificacionContratista ?? '')) a('identificacionContratista', 'error', 'La cédula del acta no es la del contrato cargado: este acta no es de esa persona.')
    if (Number.isSafeInteger(contrato.valorTotal) && c.valorContrato !== contrato.valorTotal) a('valorContrato', 'revisar', `El valor del acta (${c.valorContrato === null ? 'sin leer' : pesos(c.valorContrato)}) no es el del contrato cargado (${pesos(contrato.valorTotal)}). Comprueba.`)
    if (contrato.cdpNumero && c.cdp?.numero && String(contrato.cdpNumero) !== String(c.cdp.numero)) a('cdp', 'revisar', `El CDP del acta (${c.cdp.numero}) no es el que cita el contrato (${contrato.cdpNumero}). Comprueba.`)
    if (Number.isInteger(contrato.plazoMeses) && (contrato.plazoMeses !== c.plazoMeses || (contrato.plazoDias ?? 0) !== c.plazoDias)) a('plazoMeses', 'revisar', 'El plazo del acta no es el del contrato cargado. Comprueba.')
  }
  if (tieneActa && yaCargada) a('numeroActa', 'info', 'Esta acta ya existía para ese contrato: no se cambia nada.')
  else if (tieneActa) a('numeroActa', 'error', 'Ese contrato ya tiene su acta de inicio.')

  // fechas en orden: suscripción ≤ inicio ≤ fin
  const { fechaSuscripcion: fs, fechaInicio: fi, fechaFin: ff } = c
  if (fi && ff && ff < fi) a('fechaFin', 'error', 'La fecha de finalización es anterior a la de inicio.')
  if (fs && fi && fi < fs) a('fechaInicio', 'error', 'La fecha de inicio es anterior a la de suscripción del contrato.')
  // plazo contra fin con la regla legal de 30 días (el acta manda: solo se avisa)
  if (fi && ff && (c.plazoMeses || c.plazoDias)) {
    const calc = calcularFin(fi, c.plazoMeses, c.plazoDias)
    if (calc && calc !== ff) a('fechaFin', 'revisar', `Con la regla de 30 días el contrato terminaría el ${fechaLinda(calc)}, pero el acta dice ${fechaLinda(ff)}. El acta manda; comprueba.`)
  }
  // cronograma
  const cr = Array.isArray(c.cronograma) ? c.cronograma : []
  if (cr.length) {
    const esperado = contrato && Number.isSafeInteger(contrato.valorTotal) ? contrato.valorTotal : c.valorContrato
    const suma = sumaTotal(cr)
    if (esperado !== null && suma !== esperado) a('cronograma', 'error', `La suma del cronograma (${pesos(suma)}) no es el valor del contrato (${pesos(esperado)}).`)
    if (c.totalCronograma !== null && c.totalCronograma !== suma) a('totalCronograma', 'revisar', `El total que dice el acta (${pesos(c.totalCronograma)}) no es la suma de sus pagos (${pesos(suma)}).`)
    const mens = contrato && Number.isSafeInteger(contrato.mensualidad) && contrato.mensualidad > 0 ? contrato.mensualidad : mensualidadDeTexto(c.formaPago)
    if (mens) {
      for (const f of cr) {
        const dias = diasDePeriodo(f.desde, f.hasta)
        if (dias === null || !Number.isSafeInteger(f.valor)) continue
        const esp = Math.round((mens * dias) / 30)
        if (Math.abs(esp - f.valor) > 1) a('cronograma', 'revisar', `El pago ${f.item} (${pesos(f.valor)}) no cuadra con la mensualidad por ${dias} días (${pesos(esp)}). Comprueba.`)
      }
    } else a('cronograma', 'info', 'No se pudo comprobar cada pago contra la mensualidad (no se conoce la mensualidad).')
    // periodos seguidos, sin huecos ni cruces, desde el inicio hasta el fin
    let sinPeriodo = false
    let prev = null
    for (const [i, f] of cr.entries()) {
      if (!fechaIsoValida(f.desde) || !fechaIsoValida(f.hasta)) {
        sinPeriodo = true
        continue
      }
      if (f.hasta < f.desde) a('cronograma', 'revisar', `El periodo del pago ${f.item} termina antes de empezar.`)
      if (i === 0 && fi && f.desde !== fi) a('cronograma', 'revisar', `El primer periodo del cronograma empieza el ${fechaLinda(f.desde)} y el contrato el ${fechaLinda(fi)}.`)
      else if (prev && f.desde !== sumarDias(prev.hasta, 1)) a('cronograma', 'revisar', `Entre el pago ${prev.item} y el ${f.item} hay un hueco o un cruce de periodos.`)
      prev = f
    }
    if (prev && ff && prev.hasta !== ff && !sinPeriodo) a('cronograma', 'revisar', `El último periodo del cronograma termina el ${fechaLinda(prev.hasta)} y el contrato el ${fechaLinda(ff)}.`)
    if (sinPeriodo) a('cronograma', 'revisar', 'No se pudieron comprobar los periodos del cronograma (alguno no se entendió).')
  }
  // supervisor
  if (!Array.isArray(c.supervisores) || !c.supervisores.length) a('supervisores', 'revisar', 'El acta no trae supervisor. Escríbelo a mano.')
  // garantías vigentes hasta el fin del contrato
  for (const g of Array.isArray(c.garantias) ? c.garantias : []) {
    if (g.vigenciaHasta && ff && g.vigenciaHasta < ff) a('garantias', 'info', `La garantía ${g.numeroPoliza || ''} vence el ${fechaLinda(g.vigenciaHasta)}, antes del fin del contrato (${fechaLinda(ff)}).`.replace('  ', ' '))
  }
  return adv
}

function mensualidadDeTexto(formaPago) {
  const m = /\$\s{0,2}([0-9][0-9.,]{0,24})\s{0,3}m\/cte/i.exec(String(formaPago ?? '').slice(0, 4000))
  return m ? pesosDe(`$ ${m[1]}`) : null
}
