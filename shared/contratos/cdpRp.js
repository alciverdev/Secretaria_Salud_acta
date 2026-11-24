// NOVEDAD:cdp-rp-tablas / cdp-carga / rp-carga / cdp-rp-ocr — lectura y revisión del CDP (certificado de disponibilidad presupuestal) y del RP (registro presupuestal).
// Funciones PURAS: reciben SOLO TEXTO (el de la capa de texto del PDF o el que sugiere la lectura del escaneado local; nunca dependen de pdfjs ni de tesseract), nunca lanzan, recortan el texto a 200 KB y usan expresiones lineales con topes.
// Toleran los errores típicos dla lectura del escaneado (O/0, l/1, S/5, «delseptiembre», «2.026», «CUIBO», fechas abreviadas «20 ene. 2026»). Lo que no se halla queda vacío con su advertencia: la captura manual siempre es posible.
// La lectura del escaneado (y la capa de texto) SOLO SUGIEREN: la persona confirma cada campo; por eso hay cruces (suma de la programación, valor del rubro contra el total, BPIN/MGA/CUIPO entre RP y CDP).
import { MAX_TEXTO, comparable, dineroDetalle, fechaDeTexto, fechaIsoValida, limpiarTexto, palabrasANumero, sinAcentos } from './normalizar.js'

export const MENSAJE_SIN_TEXTO = 'Este PDF es una imagen escaneada (no trae texto): se intenta leer como escaneado en tu equipo; revisa cada dato contra la imagen y llena a mano lo que falte.'
export const MENSAJE_SIN_TEXTO_A_MANO = 'Este PDF es una imagen escaneada: revisa cada dato contra la imagen y llena a mano lo que falte.'
export const MENSAJE_NO_ES_CDP = 'Este PDF no parece un certificado de disponibilidad presupuestal (CDP): revisa que sea el documento correcto.'
export const MENSAJE_NO_ES_RP = 'Este PDF no parece un registro presupuestal (RP): revisa que sea el documento correcto.'
export const TIPOS_RP = ['inicial', 'adicional']
/** Cuántos CDP o RP se guardan por envío al servidor (la tanda de la pantalla llega a 30 y se parte en envíos de 5). */
export const MAX_FILAS_CDP_RP = 5

/** El número tal como se compara: solo dígitos y sin ceros a la izquierda («0234» y «234» son el mismo). */
export const normNumero = (v) => String(v ?? '').replace(/\D+/g, '').replace(/^0+(?=\d)/, '').slice(0, 12)

const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES = NOMBRES_MES
const MES_POR_PREFIJO = Object.fromEntries(NOMBRES_MES.map((m) => [m.slice(0, 3), m]))
const ALT_MES = '(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)'
const ETIQUETAS_CORTE = /\b(?:valor(?: total| del [a-z]{2,12})?|fecha(?: de [a-z]{2,12})?|vigencia(?: fiscal)?|rubro|bpin|producto mga|mga|cuipo|nombre del proyecto|proyecto|concepto|objeto|beneficiario|identificacion|nit|cdp|numero|tipo|solicitante|certificado|total certificado)\b\s{0,3}[:.]/

/** Letras que la lectura del escaneado confunde con dígitos, ya en minúsculas y sin tildes: o→0, l/i→1, s→5. */
export const corregirDigitos = (s) => String(s ?? '').replace(/o/g, '0').replace(/[li|]/g, '1').replace(/s/g, '5')
const DIG = '[\\dolis|]'

/** Arregla lo típico dla lectura del escaneado en un texto (conserva el sentido; no cambia las mayúsculas): «2.026» → «2026», «delseptiembre» → «de septiembre», «CUIBO» → «CUIPO». */
export function normalizarOcr(texto) {
  return String(texto ?? '')
    .replace(/(?<![\d.,$])2\.0([23]\d)(?![\d]|[.,]\d)/g, '20$1') // un año partido por la lectura («2.026»); nunca un monto («$2.000», «2.000.000», «2.045.000»)
    .replace(new RegExp(`\\bdel?(?=${ALT_MES}\\b)`, 'gi'), 'de ')
    .replace(/\bcui[bp0]o\b/gi, 'CUIPO')
}

/** Dinero en formato colombiano («30.893.408,00»), de EE. UU. («30,893,408.00») o plano; también con letras «(TREINTA MILLONES…)». null si no hay. */
export function parsearDinero(texto) {
  const s = String(texto ?? '').slice(0, 300)
  const m = /\$?\s{0,3}(\d[\d.,]{0,24})/.exec(s)
  if (m) {
    let n = m[1].replace(/[.,]+$/, '')
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(n)) n = n.replace(/,/g, '').replace(/\.\d{1,2}$/, '') // EE. UU.
    else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(n)) n = n.replace(/\./g, '').replace(/,\d{1,2}$/, '') // colombiano
    else if (/^\d+[.,]\d{1,2}$/.test(n)) n = n.replace(/[.,]\d{1,2}$/, '') // plano con centavos
    n = n.replace(/[.,]/g, '')
    if (n && n.length <= 13) {
      const v = Number(n)
      if (Number.isSafeInteger(v)) return v
    }
  }
  const letras = /\(([^)]{3,160})\)/.exec(s)
  if (letras) return palabrasANumero(letras[1])
  return dineroDetalle(s)?.pesos ?? null
}

/** Fecha en letras («20 de enero de 2026», «25 delseptiembre de 2026», «20 ene. 2026»), numérica dd/mm/aaaa (también dd-mm-aaaa, dd.mm.aaaa y mm/dd/aaaa si el segundo número pasa de 12) o ISO. '' si no hay una válida. */
export function parsearFecha(texto) {
  const s = sinAcentos(normalizarOcr(String(texto ?? '').slice(0, 200)))
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s)
  if (m && fechaIsoValida(m[0])) return m[0]
  for (const x of s.matchAll(/\b(\d{1,2})\s{0,2}(?:de\s{1,3})?([a-z]{3,10})\.?\s{0,2}(?:de(?:l)?\s{1,3})?(\d{4})\b/g)) {
    const mes = NOMBRES_MES.includes(x[2]) ? x[2] : x[2] === 'setiembre' ? 'septiembre' : MES_POR_PREFIJO[x[2].slice(0, 3)]
    const f = mes ? fechaDeTexto(x[1], mes, x[3]) : ''
    if (f) return f
  }
  m = /\b(\d{1,2})\s{0,2}[/.-]\s{0,2}(\d{1,2})\s{0,2}[/.-]\s{0,2}(\d{4})\b/.exec(s)
  if (m) {
    let [, a, b] = m
    if (Number(b) > 12 && Number(a) <= 12) [a, b] = [b, a] // formato EE. UU. (mes/día/año)
    const f = `${m[3]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`
    if (fechaIsoValida(f)) return f
  }
  return ''
}

/** Lo que sigue a la primera etiqueta que coincida: hasta `largo` caracteres y sin pasar de la siguiente etiqueta. null si ninguna aparece. */
function tras(t, sa, etiquetas, largo = 120) {
  for (const re of etiquetas) {
    const m = re.exec(sa)
    if (!m) continue
    let v = t.slice(m.index + m[0].length, m.index + m[0].length + largo)
    const corte = ETIQUETAS_CORTE.exec(sinAcentos(v))
    if (corte && corte.index > 0) v = v.slice(0, corte.index)
    return v.replace(/^[\s:.\-–—]+/, '').trim()
  }
  return null
}
/** Número tras una etiqueta; tolera letras que la lectura del escaneado confunde con dígitos. «1 234» (basura delante) se lee 234 y se marca dudoso. → { numero, dudoso } */
function numeroDe(sa, regs) {
  for (const re of regs) {
    const m = re.exec(sa)
    if (!m) continue
    const crudo = corregirDigitos(m[1]).trim()
    const partido = /^(\d) (\d{2,6})$/.exec(crudo)
    const n = normNumero(partido ? partido[2] : crudo.replace(/\s+/g, ''))
    if (n) return { numero: n, dudoso: Boolean(partido) }
  }
  return { numero: '', dudoso: false }
}
const aviso = (campo, mensaje, nivel = 'revisar') => ({ campo, nivel, mensaje })
const preparar = (texto) => {
  const t = normalizarOcr(limpiarTexto(String(texto ?? '').slice(0, MAX_TEXTO))).replace(/ {2,}/g, ' ').trim()
  return { t, sa: sinAcentos(t) }
}
/** ¿El texto es una imagen sin capa de texto (o está ilegible)? */
const sinTexto = (t) => t.replace(/\s+/g, '').length < 120

const NUM = '(?:no\\.?|n[°º]|numero|num\\.?|#)'
const SEP = '\\s{0,3}[:.-]?\\s{0,3}'
const MONEDA = '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d{4,13})'

/** La línea de rubro: «05-3.8.1.1.1.1-2.3.2.02.02.009.41 -20 TALENTO HUMANO 10.169.080,00» → { rubro (código sin espacios), valor }. */
function lineaRubro(t, sa) {
  const m = /\b(\d{1,2}\s?-\s?\d(?:\.\d+){2,}\s?-\s?\d(?:\.\d+){3,}(?:\s?-\s?\d{1,3})?)/.exec(sa)
  if (!m) return null
  const resto = t.slice(m.index + m[1].length, m.index + m[1].length + 160)
  const d = /(\d{1,3}(?:\.\d{3})+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2})/.exec(resto)
  return { rubro: m[1].replace(/\s+/g, ''), valor: d ? parsearDinero(d[1]) : null }
}
const codigos = (t, sa) => ({
  bpin: corregirDigitos(/\bbpin\s{0,3}[:.-]?\s{0,3}(\d[\dolis|]{4,17})/.exec(sa)?.[1] ?? ''),
  mga: corregirDigitos(/(?:producto mga|codigo mga|\bmga)\s{0,3}[:.-]?\s{0,3}(\d[\dolis|.]{2,24})/.exec(sa)?.[1] ?? '').replace(/\.+$/, ''),
  cuipo: corregirDigitos(/\bcuipo\s{0,3}[:.-]?\s{0,3}(\d[\dolis|.]{0,28})/.exec(sa)?.[1] ?? '').replace(/\.+$/, ''),
})

/**
 * Lee el texto de un CDP. → { sinTexto, util, parece, campos: { numero, fecha, valor, vigencia, rubro, bpin, mga, cuipo, proyecto, concepto }, advertencias: [{ campo, nivel, mensaje }] }
 * `util` = se encontró limpia la etiqueta «CERTIFICADO DE DISPONIBILIDAD PRESUPUESTAL» y un número: si no, la pantalla pasa al OCR. Siempre devuelve campos (vacíos si no se hallan).
 */
export function analizarCdp(texto) {
  const { t, sa } = preparar(texto)
  const campos = { numero: '', fecha: '', valor: null, vigencia: '', rubro: '', bpin: '', mga: '', cuipo: '', proyecto: '', concepto: '' }
  const advertencias = []
  if (sinTexto(t)) return { sinTexto: true, util: false, parece: false, campos, advertencias: [aviso('texto', MENSAJE_SIN_TEXTO, 'info')] }
  const clave = /certificado de disponibilidad presupuestal/.test(sa)
  const parece = clave || /\bcdp\b|disponibilidad presupuestal/.test(sa)
  if (!parece) advertencias.push(aviso('texto', MENSAJE_NO_ES_CDP))
  const n = numeroDe(sa, [
    new RegExp(`\\bcertificado${SEP}${NUM}${SEP}(${DIG}[\\dolis| ]{0,8})`),
    new RegExp(`\\bcdp${SEP}${NUM}?${SEP}(${DIG}{1,12})\\b`),
    new RegExp(`disponibilidad presupuestal${SEP}${NUM}${SEP}(${DIG}{1,12})\\b`),
    new RegExp(`\\b${NUM}${SEP}(?:de\\s{1,3})?(?:cdp|certificado)?${SEP}(${DIG}{1,12})\\b`),
  ])
  campos.numero = n.numero
  if (n.dudoso) advertencias.push(aviso('numero', `El número salió como ${n.numero} pero el texto traía algo más delante: confírmalo.`))
  const f = tras(t, sa, [/\bfecha de expedicion\s{0,3}[:.-]?/, /\bfecha(?: de)?(?: elaboracion| del documento| de registro| del cdp)?\s{0,3}[:.-]?/])
  campos.fecha = (f && parsearFecha(f)) || parsearFecha(t.slice(0, 1500))
  const linea = lineaRubro(t, sa)
  for (const re of [/\btotal certificado\s{0,3}[:.-]?/, /\bvalor total(?: del cdp| certificado)?\s{0,3}[:.-]?/, /\bvalor(?: del cdp| certificado| disponible)?\s{0,3}[:.-]?/]) {
    const v = tras(t, sa, [re], 90)
    const x = v === null ? null : parsearDinero(v)
    if (x !== null && x > 0) {
      campos.valor = x
      break
    }
  }
  if (campos.valor === null && linea?.valor) campos.valor = linea.valor
  else if (linea?.valor && campos.valor !== linea.valor) advertencias.push(aviso('valor', 'El valor de la línea del rubro no es el del total certificado: revisa cuál es el correcto (la lectura del escaneado puede equivocarse en un dígito).'))
  campos.vigencia = /vigencia(?: fiscal)?\s{0,3}[:.-]?\s{0,3}(20\d{2})/.exec(sa)?.[1] ?? ''
  campos.rubro = linea?.rubro ?? (tras(t, sa, [/\b(?:rubro presupuestal|codigo presupuestal|rubro)\s{0,3}[:.-]?/], 120) ?? '').slice(0, 120)
  Object.assign(campos, codigos(t, sa))
  campos.proyecto = (tras(t, sa, [/\b(?:nombre del proyecto|proyecto)\s{0,3}[:.-]?/], 160) ?? '').slice(0, 160)
  campos.concepto = (tras(t, sa, [/\b(?:concepto|objeto)\s{0,3}[:.-]?/], 300) ?? '').slice(0, 300)
  for (const [k, nombre] of [['numero', 'el número del CDP'], ['fecha', 'la fecha'], ['valor', 'el valor']]) if (campos[k] === '' || campos[k] === null) advertencias.push(aviso(k, `No se encontró ${nombre}: escríbelo a mano.`))
  for (const [k, nombre] of [['vigencia', 'la vigencia'], ['rubro', 'el rubro'], ['bpin', 'el BPIN'], ['mga', 'el producto MGA'], ['cuipo', 'el CUIPO'], ['proyecto', 'el proyecto'], ['concepto', 'el concepto']]) if (!campos[k]) advertencias.push(aviso(k, `No se encontró ${nombre} (opcional).`, 'info'))
  return { sinTexto: false, util: clave && Boolean(campos.numero), parece, campos, advertencias }
}

/**
 * Lee el texto de un RP. → { sinTexto, util, parece, campos: { numero, valor, fecha, cdpNumero, cdpFecha, tipo, vigencia, contratoNumero, adicionNumero, nit, beneficiario, rubro, bpin, mga, cuipo, programacion: [{ mes, anio, valor }] }, advertencias }
 El Nit del beneficiario es la cédula de la persona contratista; «ADICION CONT. ELECTRONICO: contrato-adición» dice el contrato y la adición a los que pertenece (y por tanto el tipo adicional).
 `util` = se encontró limpia la etiqueta «REGISTRO PRESUPUESTAL» y un número. Si el RP nombra dos CDP se queda con el primero y lo avisa. El tipo se deduce solo si el texto lo dice.
 */
export function analizarRp(texto) {
  const { t, sa } = preparar(texto)
  const campos = { numero: '', valor: null, fecha: '', cdpNumero: '', cdpFecha: '', tipo: '', vigencia: '', contratoNumero: '', adicionNumero: '', nit: '', beneficiario: '', rubro: '', bpin: '', mga: '', cuipo: '', programacion: [] }
  const advertencias = []
  if (sinTexto(t)) return { sinTexto: true, util: false, parece: false, campos, advertencias: [aviso('texto', MENSAJE_SIN_TEXTO, 'info')] }
  const clave = /registro presupuestal/.test(sa)
  const parece = clave || /\brp\b|compromiso presupuestal/.test(sa)
  if (!parece) advertencias.push(aviso('texto', MENSAJE_NO_ES_RP))
  const n = numeroDe(sa, [
    new RegExp(`\\bregistro${SEP}(?:no|n[°º]|numero)\\.?${SEP}(${DIG}[\\dolis| ]{0,8})`),
    new RegExp(`registro presupuestal(?: de compromisos?)?${SEP}${NUM}${SEP}(${DIG}{1,12})\\b`),
    new RegExp(`\\brp${SEP}${NUM}?${SEP}(${DIG}{1,12})\\b`),
  ])
  campos.numero = n.numero
  if (n.dudoso) advertencias.push(aviso('numero', `El número salió como ${n.numero} pero el texto traía algo más delante: confírmalo.`))
  const cdps = []
  for (const re of [new RegExp(`\\bn[o°º]?\\.?\\s{0,2}c\\.?\\s?d\\.?\\s?p\\.?${SEP}(${DIG}{1,12})\\b`, 'g'), new RegExp(`\\bcdp${SEP}${NUM}?${SEP}(${DIG}{1,12})\\b`, 'g'), new RegExp(`certificado de disponibilidad(?: presupuestal)?${SEP}${NUM}${SEP}(${DIG}{1,12})\\b`, 'g')]) {
    for (const m of sa.matchAll(re)) {
      const x = normNumero(corregirDigitos(m[1]))
      if (x && cdps.length < 6 && !cdps.includes(x)) cdps.push(x)
    }
  }
  campos.cdpNumero = cdps[0] ?? ''
  if (cdps.length > 1) advertencias.push(aviso('cdpNumero', `El RP nombra más de un CDP (${cdps.join(', ')}): se tomó el primero; revisa cuál lo respalda.`))
  campos.cdpFecha = parsearFecha(tras(t, sa, [/\bfecha de expedicion del c\.?\s?d\.?\s?p\.?\s{0,3}[:.-]?/], 60) ?? '')
  const f = tras(t, sa, [/\bfecha de compromiso\s{0,3}[:.-]?/, /\bfecha(?: de)?(?: registro| elaboracion| del documento| del rp)\s{0,3}[:.-]?/], 60)
  campos.fecha = (f && parsearFecha(f)) || ''
  campos.vigencia = /vigencia(?: fiscal)?\s{0,3}[:.-]?\s{0,3}(20\d{2})/.exec(sa)?.[1] ?? ''
  const linea = lineaRubro(t, sa)
  const ex = tras(t, sa, [/\bvalor(?: del registro| del compromiso| comprometido| total)?\s{0,3}[:.-]?/], 90)
  const vEx = ex === null ? null : parsearDinero(ex)
  campos.valor = vEx !== null && vEx > 0 ? vEx : (linea?.valor ?? null)
  if (linea?.valor && campos.valor !== linea.valor) advertencias.push(aviso('valor', 'El valor de la línea del rubro no es el del valor del RP: revisa cuál es el correcto (la lectura del escaneado puede equivocarse en un dígito).'))
  campos.rubro = linea?.rubro ?? ''
  Object.assign(campos, codigos(t, sa))
  // contratista: «Beneficiario — NOMBRE Nit: cédula» (su Nit ES la cédula)
  const b = /beneficiario\s{0,3}[-–—:]?\s{0,3}(.{3,90}?)\s{1,3}nit\s{0,3}[:.]?\s{0,3}(\d[\dolis|.\s]{4,16})/.exec(sa)
  if (b) {
    campos.beneficiario = t.slice(b.index, b.index + b[0].length).replace(/^beneficiario\s{0,3}[-–—:]?\s{0,3}/i, '').replace(/\s{1,3}nit.*$/i, '').trim().slice(0, 90)
    campos.nit = corregirDigitos(b[2]).replace(/\D+/g, '').slice(0, 15)
  }
  // contrato y adición a los que pertenece: «ADICION CONT. ELECTRONICO: 2026021213-1 Fecha:… Vence:…»
  const ad = new RegExp(`adicion${SEP}cont\\.?\\s{0,2}electronico${SEP}(${DIG}{4,14})\\s{0,2}-\\s{0,2}(${DIG}{1,3})\\b`).exec(sa)
  if (ad) {
    campos.contratoNumero = corregirDigitos(ad[1])
    campos.adicionNumero = corregirDigitos(ad[2])
  }
  const tc = /tipo de compromiso\s{0,3}[:.-]?\s{0,3}([a-z .]{3,40})/.exec(sa)
  campos.tipo = campos.adicionNumero || /\badicion(?:al)?\b/.test(tc?.[1] ?? sa) ? 'adicional' : /\binicial\b/.test(sa) ? 'inicial' : tc ? 'inicial' : ''
  if (tc && !campos.adicionNumero && !/\binicial\b/.test(sa) && campos.tipo === 'inicial') advertencias.push(aviso('tipo', 'El tipo de compromiso no dice «adición»: se sugiere «inicial», confírmalo.', 'info'))
  const desde = Math.max(0, sa.search(/programacion de pagos/))
  const prog = []
  for (const m of sa.slice(desde).matchAll(new RegExp(`\\b(${ALT_MES})\\s{0,3}(?:de\\s{1,3})?(20\\d{2})?\\s{0,3}[:-]?\\s{0,3}\\$?\\s{0,3}${MONEDA}`, 'g'))) {
    const v = parsearDinero(`$${m[3]}`)
    if (prog.length < 24 && v !== null) prog.push({ mes: m[1] === 'setiembre' ? 'septiembre' : m[1], anio: m[2] ? Number(m[2]) : null, valor: v })
  }
  campos.programacion = prog
  const bajos = prog.filter((x) => x.valor > 0 && x.valor < 10000)
  if (bajos.length) advertencias.push(aviso('programacion', `El valor leído para ${bajos.map((x) => x.mes).join(', ')} es muy bajo (menos de 10.000 pesos): casi seguro la lectura se cortó; compáralo con el documento.`))
  const suma = prog.reduce((s, x) => s + x.valor, 0)
  if (prog.length && campos.valor !== null && Math.abs(suma - campos.valor) > 1) advertencias.push(aviso('programacion', 'La programación de pagos no suma el valor del RP: revisa los meses y sus valores (la lectura del escaneado puede equivocarse en un dígito).'))
  for (const [k, nombre] of [['numero', 'el número del RP'], ['valor', 'el valor'], ['fecha', 'la fecha'], ['cdpNumero', 'el número del CDP que lo respalda']]) if (campos[k] === '' || campos[k] === null) advertencias.push(aviso(k, `No se encontró ${nombre}: escríbelo a mano.`))
  if (!campos.tipo) advertencias.push(aviso('tipo', 'No se pudo saber si es un RP inicial o adicional: elígelo.'))
  return { sinTexto: false, util: clave && Boolean(campos.numero), parece, campos, advertencias }
}

/** Cruces del RP contra el CDP que lo respalda (BPIN, MGA, CUIPO, vigencia): los que difieren salen como «Revisar» con ambos valores. Devuelve [] si coinciden o si falta alguno. */
export function crucesRpCdp(rp, cdp) {
  const salida = []
  if (!rp || !cdp) return salida
  for (const [k, nombre] of [['bpin', 'el BPIN'], ['mga', 'el MGA'], ['cuipo', 'el CUIPO'], ['vigencia', 'la vigencia']]) {
    const a = String(rp[k] ?? '').trim()
    const b = String(cdp[k] ?? '').trim()
    if (a && b && a !== b) salida.push(aviso(k, `Revisar: ${nombre} del RP (${a}) no es el del CDP ${cdp.numero ?? ''} (${b}). La lectura del escaneado se equivoca a veces en los dígitos: confirma cuál es el correcto.`))
  }
  return salida
}

// oxlint-disable-next-line no-control-regex
const SOLO_TEXTO = /^[^\u0000-\u001f\u007f<>]*$/
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const pesosEnteros = (v) => (typeof v === 'number' ? v : /^\d{1,13}$/.test(String(v ?? '').replace(/[.\s]/g, '')) ? Number(String(v).replace(/[.\s]/g, '')) : null)
const mal = (errores, campo, mensaje) => errores.push({ campo, mensaje })

/** Revisa y limpia los datos de UN CDP (lo usa el servidor sin confiar en el cliente; la web lo usa para avisar). → { ok, datos, errores: [{ campo, mensaje }] } */
export function validarCdp(o) {
  const errores = []
  const x = o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  const numero = String(x.numero ?? '').trim()
  if (!/^\d{1,12}$/.test(numero)) mal(errores, 'numero', 'El número del CDP lleva solo números (hasta 12).')
  const valor = pesosEnteros(x.valor)
  if (!(valor !== null && Number.isSafeInteger(valor) && valor > 0)) mal(errores, 'valor', 'Escribe el valor del CDP en pesos (un número mayor que cero).')
  if (!fechaIsoValida(String(x.fecha ?? ''))) mal(errores, 'fecha', 'Escribe la fecha del CDP (día, mes y año).')
  const vigencia = String(x.vigencia ?? '').trim()
  if (vigencia && !/^20\d{2}$/.test(vigencia)) mal(errores, 'vigencia', 'La vigencia es un año de cuatro cifras (por ejemplo 2026).')
  const datos = { numero: normNumero(numero), fecha: String(x.fecha ?? ''), valor, vigencia, rubro: texto(x.rubro, 120), bpin: texto(x.bpin, 20), mga: texto(x.mga, 25), cuipo: texto(x.cuipo, 30), proyecto: texto(x.proyecto, 160), concepto: texto(x.concepto, 300) }
  for (const k of ['rubro', 'bpin', 'mga', 'cuipo', 'proyecto', 'concepto']) if (!SOLO_TEXTO.test(String(x[k] ?? ''))) mal(errores, k, 'Ese campo trae caracteres no permitidos.')
  return { ok: errores.length === 0, datos, errores }
}

/** Igual para un RP. El CDP que lo respalda y el tipo (inicial o adicional) son obligatorios. */
export function validarRp(o) {
  const errores = []
  const x = o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  const numero = String(x.numero ?? '').trim()
  if (!/^\d{1,12}$/.test(numero)) mal(errores, 'numero', 'El número del RP lleva solo números (hasta 12).')
  const valor = pesosEnteros(x.valor)
  if (!(valor !== null && Number.isSafeInteger(valor) && valor > 0)) mal(errores, 'valor', 'Escribe el valor del RP en pesos (un número mayor que cero).')
  if (!fechaIsoValida(String(x.fecha ?? ''))) mal(errores, 'fecha', 'Escribe la fecha del RP (día, mes y año).')
  const cdpNumero = String(x.cdpNumero ?? '').trim()
  if (!/^\d{1,12}$/.test(cdpNumero)) mal(errores, 'cdpNumero', 'Escribe el número del CDP que respalda este RP (solo números).')
  const tipo = String(x.tipo ?? '').trim()
  if (!TIPOS_RP.includes(tipo)) mal(errores, 'tipo', 'Elige si es un RP inicial o adicional.')
  const programacion = []
  if (x.programacion !== undefined && x.programacion !== null) {
    if (!Array.isArray(x.programacion)) mal(errores, 'programacion', 'La programación presupuestal no viene en el formato esperado.')
    else
      for (const p of x.programacion.slice(0, 24)) {
        const mes = comparable(p?.mes)
        const v = pesosEnteros(p?.valor)
        const anio = p?.anio === null || p?.anio === undefined || p?.anio === '' ? null : Number(p.anio)
        if (!MESES.includes(mes) || v === null || v < 0 || (anio !== null && !(Number.isInteger(anio) && anio >= 2000 && anio <= 2100))) {
          mal(errores, 'programacion', 'Cada mes de la programación lleva su nombre, el año (opcional) y su valor.')
          break
        }
        programacion.push({ mes, anio, valor: v })
      }
  }
  const contratoNumero = String(x.contratoNumero ?? '').replace(/\D+/g, '').slice(0, 14)
  const adicionNumero = String(x.adicionNumero ?? '').replace(/\D+/g, '').slice(0, 3)
  const nit = String(x.nit ?? '').replace(/\D+/g, '').slice(0, 15)
  const vigencia = String(x.vigencia ?? '').trim()
  if (vigencia && !/^20\d{2}$/.test(vigencia)) mal(errores, 'vigencia', 'La vigencia es un año de cuatro cifras (por ejemplo 2026).')
  return { ok: errores.length === 0, datos: { numero: normNumero(numero), fecha: String(x.fecha ?? ''), valor, cdpNumero: normNumero(cdpNumero), tipo, programacion, contratoNumero, adicionNumero, nit, vigencia, rubro: texto(x.rubro, 120), bpin: texto(x.bpin, 20), mga: texto(x.mga, 25), cuipo: texto(x.cuipo, 30) }, errores }
}

/**
 * Lo que un contrato, su acta y sus adiciones YA citan de CDP y de RP, con de dónde sale cada dato (para asignar un CDP/RP cargado al contrato que lo nombra, en los dos sentidos, y para no volver a pedir lo ya conocido).
 * d = { ficha, acta (los datos del acta o null), adiciones: [{ numeroAdicion, cdp, rp2, datos }] }
 * → [{ tipo: 'cdp' | 'rp', numero (normalizado), origen: 'contrato' | 'acta' | 'adicion:N', valor, fecha, rubro, concepto, cdpNumero (solo RP: el CDP que lo respalda), reparto (solo RP de adición: partes por CDP) }]
 */
export function referenciasDeContrato(d) {
  const salida = []
  const dinero = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  const poner = (tipo, o, origen, extra = {}) => {
    const numero = normNumero(o?.numero ?? '')
    if (!numero) return
    salida.push({ tipo, numero, origen, valor: dinero(o?.valor), fecha: typeof o?.fecha === 'string' ? o.fecha : '', rubro: '', concepto: '', ...extra })
  }
  const f = d?.ficha ?? {}
  if (f.cdpNumero) poner('cdp', { numero: f.cdpNumero, fecha: f.cdpFecha }, 'contrato', { rubro: String(f.rubro ?? ''), concepto: String(f.concepto ?? '') })
  const a = d?.acta
  if (a?.cdp) poner('cdp', a.cdp, 'acta', { rubro: String(a.rubro ?? ''), concepto: String(a.concepto ?? '') })
  if (a?.rp) poner('rp', a.rp, 'acta', { cdpNumero: normNumero(a.cdp?.numero ?? f.cdpNumero ?? '') })
  for (const x of d?.adiciones ?? []) {
    const origen = `adicion:${x.numeroAdicion}`
    if (x?.cdp) poner('cdp', x.cdp, origen, { rubro: String(x.datos?.rubro ?? '') })
    const reparto = Array.isArray(x?.datos?.repartoCdp) ? x.datos.repartoCdp : null
    if (x?.rp2) poner('rp', x.rp2, origen, { cdpNumero: normNumero(reparto?.[0]?.numero ?? x.cdp?.numero ?? ''), ...(reparto ? { reparto } : {}) })
  }
  return salida
}

const PRIORIDAD = (o) => (o === 'acta' ? 0 : o === 'contrato' ? 1 : 2) // lo del acta manda sobre lo del contrato y este sobre lo de las adiciones
/**
 * Lo que ya se conoce de un número por las cargas de contratos, actas y adiciones. refs = las de referenciasDeContrato (con `contratoId`), de cualquier número.
 * → { campos: { campo: { valor, origen } }, contratos: [ids] }. Para el RP, el tipo sale de dónde se encontró (acta = inicial, adición = adicional).
 */
export function conocidoDeRefs(tipo, numero, refs) {
  const n = normNumero(numero)
  const mias = (refs ?? []).filter((r) => r.tipo === tipo && r.numero === n && n).sort((a, b) => PRIORIDAD(a.origen) - PRIORIDAD(b.origen))
  const campos = {}
  const quiero = tipo === 'cdp' ? ['valor', 'fecha', 'rubro', 'concepto'] : ['valor', 'fecha', 'cdpNumero', 'reparto']
  for (const k of quiero) {
    const r = mias.find((x) => (k === 'valor' ? x.valor !== null && x.valor !== undefined : Array.isArray(x[k]) ? x[k].length : Boolean(x[k])))
    if (r) campos[k] = { valor: r[k], origen: r.origen }
  }
  if (tipo === 'rp' && mias[0]) campos.tipo = { valor: mias[0].origen === 'acta' ? 'inicial' : 'adicional', origen: mias[0].origen }
  return { campos, contratos: [...new Set(mias.map((r) => r.contratoId).filter((x) => x !== undefined))] }
}

const vacio = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
const igual = (campo, a, b) => (campo === 'valor' ? Number(a) === Number(b) : String(a ?? '').replace(/\s+/g, '').toLowerCase() === String(b ?? '').replace(/\s+/g, '').toLowerCase())
/**
 * Junta lo que trae el documento (o se capturó a mano) con lo ya conocido: lo YA cargado se queda (no se sobrescribe nada) y, si el documento dice otra cosa, sale un aviso «Revisar» con ambos valores.
 * Lo que nunca se llenó lo pone el documento. → { efectivo, origenes: { campo: 'documento' | 'contrato' | 'acta' | 'adicion:N' }, avisos: [{ campo, documento, conocido, origen }], faltantes: [campos que siguen vacíos] }
 */
export function combinarConConocido(tipo, fila, conocido) {
  const x = fila && typeof fila === 'object' ? fila : {}
  const efectivo = { ...x }
  const origenes = {}
  const avisos = []
  const comparables = tipo === 'cdp' ? ['valor', 'fecha', 'rubro'] : ['valor', 'fecha', 'cdpNumero', 'tipo']
  for (const [k, c] of Object.entries(conocido?.campos ?? {})) {
    efectivo[k] = c.valor
    origenes[k] = c.origen
    if (comparables.includes(k) && !vacio(x[k]) && !igual(k, x[k], c.valor)) avisos.push({ campo: k, documento: x[k], conocido: c.valor, origen: c.origen })
  }
  for (const [k, v] of Object.entries(x)) if (!(k in origenes) && !vacio(v)) origenes[k] = 'documento'
  const requeridos = tipo === 'cdp' ? ['numero', 'valor', 'fecha'] : ['numero', 'valor', 'fecha', 'cdpNumero', 'tipo']
  return { efectivo, origenes, avisos, faltantes: requeridos.filter((k) => vacio(efectivo[k])) }
}

/** «del acta», «del contrato», «de la adición 2», «del documento». */
export const rotuloOrigen = (o) => (o === 'acta' ? 'del acta' : o === 'contrato' ? 'del contrato' : String(o).startsWith('adicion:') ? `de la adición ${String(o).slice(8)}` : 'del documento')

/** «Revisar» corto (sin cifras) cuando el número coincide pero el valor o la fecha del documento no son los que el contrato ya trae. '' si coinciden (o si el contrato no trae el dato). */
export function avisoDeDiferencia(doc, ref) {
  const dif = []
  if (ref?.valor !== null && ref?.valor !== undefined && doc?.valor !== null && doc?.valor !== undefined && Number(doc.valor) !== Number(ref.valor)) dif.push('el valor')
  if (ref?.fecha && doc?.fecha && ref.fecha !== doc.fecha) dif.push('la fecha')
  return dif.length ? `Revisar: ${dif.join(' y ')} del documento no coincide con lo que ya está cargado ${rotuloOrigen(ref.origen)}. Se asignó igual y no se cambió nada de lo ya cargado.` : ''
}

const pesosTexto = (n) => '$ ' + Number(n).toLocaleString('es-CO')
/**
 * El «Revisar» con ambos valores cuando el documento dice otra cosa que lo ya cargado. `montos` = quien lo mira puede ver los montos de ese origen: si no, el mensaje no lleva cifras.
 * Lo usan la pantalla (con lo conocido que le devolvió el servidor por número) y el servidor (al guardar, que vuelve a comparar).
 */
export function mensajeDeAviso(a, montos) {
  const v = (x) => (a.campo === 'valor' ? (montos ? pesosTexto(x) : null) : String(x))
  const nombre = { valor: 'el valor', fecha: 'la fecha', rubro: 'el rubro', cdpNumero: 'el CDP que lo respalda', tipo: 'el tipo' }[a.campo] ?? a.campo
  return v(a.documento) === null ? `Revisar: ${nombre} del documento no coincide con el ${rotuloOrigen(a.origen)}. Se conserva lo ya cargado.` : `Revisar: el documento dice ${nombre} ${v(a.documento)} y ${rotuloOrigen(a.origen)} dice ${v(a.conocido)}. Se conserva lo ya cargado.`
}
