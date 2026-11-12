// NOVEDAD:contratos-carga — lee el TEXTO del «Anexo al contrato electrónico de prestación de servicios profesionales» (Departamento del Cesar).
// El PDF nunca viaja ni se guarda: el navegador extrae el texto (ver textoDePaginas) y el servidor lo vuelve a analizar con esta misma función.
// Es tolerante a saltos de línea y espacios (todo se reduce a una sola línea) y se ancla por los títulos de las cláusulas.
// Nunca lanza. Todas las expresiones son lineales, con topes de longitud (nada de retroceso catastrófico) y el texto se recorta a 200 KB.
import { ciudadOficial, dineroDetalle, fechaDeTexto, limpiarCorreo, limpiarTexto, MAX_TEXTO, normalizarCedula, normalizarNumeroContrato, palabrasANumero, parsearPlazo, separarCiudadDeDireccion, separarNombre, sinAcentos, soloDigitos } from './normalizar.js'

export const MENSAJE_ILEGIBLE = 'Este PDF no se puede leer; descárgalo o imprímelo de nuevo como PDF.'
export const MENSAJE_FRAGMENTADO = 'La lectura del texto del PDF salió partida en letras sueltas. Vuelve a abrir el PDF e inténtalo otra vez.'
export const MENSAJE_NO_ES_CONTRATO = 'Este PDF no parece el anexo de un contrato inicial (no se encontraron sus cláusulas).'

/** Los datos de la ficha, cada uno separado, todos vacíos. */
export function camposVacios() {
  return {
    numeroContrato: '', numeroProceso: '', modalidad: '', justificacion: '', tipo: '', entidad: '', nit: '',
    nombres: '', apellidos: '', tipoDocumento: 'CC', numeroDocumento: '', lugarExpedicion: '', direccion: '', ciudad: '', telefono: '', correo: '', usuarioSecop: '',
    objeto: '', areaConocimiento: '', nucleoBasico: '', componenteTexto: '', vigencia: '',
    plazoMeses: 0, plazoDias: 0, lugarEjecucion: '',
    valorTotal: null, mensualidad: null, baseFraccion: 30, formaPago: '',
    cdpNumero: '', cdpFecha: '', rubro: '', concepto: '',
    obligaciones: [],
  }
}

const ES = new Set('de la el en del y los que por para con a se las al un una su o es como lo no son sus este esta ser entre sobre contrato contratista departamento'.split(' '))

/** 'ilegible' (casi sin texto, con caracteres de sustitución o sin palabras en español), 'fragmentado' (letras sueltas) o null. */
export function legibilidad(t) {
  let visibles = 0
  let raros = 0
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i)
    if (c > 32) visibles++
    if (c === 0xfffd || (c >= 0xe000 && c <= 0xf8ff)) raros++
  }
  if (visibles < 300) return 'ilegible'
  if (raros > 3 && raros / visibles > 0.005) return 'ilegible'
  const palabras = t.split(' ').filter(Boolean)
  if (palabras.length >= 40) {
    let es = 0
    let sueltas = 0
    for (const p of palabras) {
      if (ES.has(p.toLowerCase())) es++
      if (/^[B-DF-NP-TV-XZb-df-np-tv-xzÑñ]$/.test(p)) sueltas++
    }
    if (es / palabras.length < 0.1) return 'ilegible'
    if (sueltas / palabras.length > 0.02) return 'fragmentado'
  }
  return null
}

/** El texto de las páginas de pdfjs (getTextContent().items de cada una) como lo espera el analizador: sin espacios inventados y con salto donde hay hasEOL. */
export function textoDePaginas(paginas) {
  const lista = Array.isArray(paginas) ? paginas.slice(0, 60) : []
  return lista.map((items) => (Array.isArray(items) ? items.map((it) => (it && typeof it.str === 'string' ? it.str + (it.hasEOL ? '\n' : '') : '')).join('') : '')).join('\n')
}

const exec = (re, s, desde = 0) => {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  r.lastIndex = desde
  return r.exec(s)
}
const SEP = '[-–—]?'

// la cabecera que se repite en cada página: «SECRETARÍA DE SALUD PROCESO: … Anexo al Contrato Electrónico … Página N de M»
function quitarEncabezados(base, sa) {
  const rangos = []
  for (const re of [/secretaria de salud proceso\s?:?\s?[a-z0-9-]{3,40} anexo al contrato electronico[\s\S]{0,700}?pagina \d{1,3} de \d{1,3}/g, /anexo al contrato electronico no [0-9 ]{4,30} de prestacion[\s\S]{0,500}?pagina \d{1,3} de \d{1,3}/g]) {
    for (const m of sa.matchAll(re)) rangos.push([m.index, m.index + m[0].length])
  }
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

const ID_PERSONA = 'identificad[oa]\\s+con\\s+(?:la\\s+)?(cedula de ciudadania|cedula de extranjeria|pasaporte|tarjeta de identidad)\\s{0,3}(?:n|no|nro|numero)?\\s{0,3}[°º.:]{0,2}\\s{0,3}([0-9][0-9.\\s]{3,18}[0-9])\\s{0,3}(?:de|expedida en|expedida de)\\s{1,3}([a-z][a-z .]{1,60}?)(?=,|\\s+pagina\\b|$)'
const RE_PERSONA_CUERPO = new RegExp(`por la otra,?\\s{0,3}([^,]{3,120}),\\s{0,3}${ID_PERSONA}`, 'd')
const RE_PERSONA_CABECERA = new RegExp(`celebrado entre el departamento del cesar y ([^,]{3,120}),\\s{0,3}${ID_PERSONA}`, 'd')
const TIPO_DOC = { 'cedula de ciudadania': 'CC', 'cedula de extranjeria': 'CE', pasaporte: 'PA', 'tarjeta de identidad': 'TI' }

const ETIQUETAS_TABLA = [
  ['numeroProceso', /proceso\s{0,2}no\.?\s{0,2}:?/],
  ['numeroContrato', /contrato\s{0,2}no\.?\s{0,2}:?/],
  ['modalidad', /modalidad de contratacion\s{0,2}:?/],
  ['justificacion', /justificacion de la modalidad\s{0,2}:?/],
  ['tipo', /tipo de contrato\s{0,2}:?/],
  ['entidad', /entidad contratante\s{0,2}:?/],
  ['nit', /\bnit\s{0,2}:?/],
  ['valorTexto', /valor total del contrato\s{0,2}:?/],
  ['plazoTexto', /\bplazo\s{0,2}:?/],
]

function leerTabla(base, sa) {
  const ini = exec(/proceso\s{0,2}no\.?\s{0,2}:?/, sa)
  if (!ini) return {}
  const finTabla = exec(/entre los suscritos/, sa, ini.index)?.index ?? Math.min(sa.length, ini.index + 3500)
  const halladas = []
  let desde = ini.index
  for (const [clave, re] of ETIQUETAS_TABLA) {
    const m = exec(re, sa, desde)
    if (!m || m.index >= finTabla) continue
    halladas.push({ clave, ini: m.index, fin: m.index + m[0].length })
    desde = m.index + m[0].length
  }
  const out = {}
  halladas.forEach((h, i) => {
    const fin = i + 1 < halladas.length ? halladas[i + 1].ini : finTabla
    out[h.clave] = base.slice(h.fin, Math.min(fin, h.fin + 500)).trim()
  })
  return out
}

/** Los obligaciones numeradas «1. … 2. …» en orden: cada número se busca después del anterior. */
function partirNumeradas(txt) {
  const marcas = []
  let pos = 0
  for (let k = 1; k <= 80; k++) {
    const m = new RegExp(`(?:^|\\s)${k}\\s?[.)]\\s+(?=\\S)`, 'g')
    m.lastIndex = pos
    const r = m.exec(txt)
    if (!r) break
    marcas.push({ ini: r.index, fin: r.index + r[0].length })
    pos = r.index + r[0].length
  }
  return marcas.map((m, i) => txt.slice(m.fin, i + 1 < marcas.length ? marcas[i + 1].ini : txt.length).trim()).filter((x) => x.length >= 3)
}

function analizar(entrada) {
  const adv = []
  const aviso = (campo, nivel, mensaje) => adv.push({ campo, nivel, mensaje })
  const campos = camposVacios()
  const t = limpiarTexto(String(entrada ?? '').slice(0, MAX_TEXTO))
  const leg = legibilidad(t)
  if (leg === 'ilegible') return { ok: false, ilegible: true, motivo: MENSAJE_ILEGIBLE, campos, advertencias: adv }
  if (leg === 'fragmentado') return { ok: false, ilegible: false, fragmentado: true, motivo: MENSAJE_FRAGMENTADO, campos, advertencias: adv }

  const base0 = t.replace(/ {2,}/g, ' ').trim()
  const sa0 = sinAcentos(base0)
  if (!/anexo al contrato|contrato electronico/.test(sa0) || !exec(/clausula\s{0,2}1\b/, sa0)) return { ok: false, ilegible: false, motivo: MENSAJE_NO_ES_CONTRATO, campos, advertencias: adv }

  // número de proceso y persona según la cabecera (antes de quitarla)
  const proceso = exec(/proceso\s{0,2}:\s{0,2}([a-z]{1,8}-[a-z]{1,8}-\d{1,6}-\d{4})/, sa0)
  const mHead = RE_PERSONA_CABECERA.exec(sa0)
  const numHead = exec(/anexo al contrato electronico no\s{0,2}([0-9][0-9 ]{3,30}[0-9])/, sa0)
  const { base, sa } = quitarEncabezados(base0, sa0)
  const tab = leerTabla(base, sa)

  // ---------- identificación ----------
  campos.numeroContrato = normalizarNumeroContrato(tab.numeroContrato ?? '')
  const deCabecera = numHead ? normalizarNumeroContrato(numHead[1]) : ''
  if (!campos.numeroContrato && deCabecera) campos.numeroContrato = deCabecera
  else if (campos.numeroContrato && deCabecera && deCabecera !== campos.numeroContrato) aviso('numeroContrato', 'revisar', 'El número del contrato de la tabla no coincide con el del encabezado.')
  if (!campos.numeroContrato) aviso('numeroContrato', 'error', 'No se encontró el número del contrato.')
  const procTabla = (tab.numeroProceso ?? '').replace(/\s+/g, '')
  campos.numeroProceso = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,38}$/.test(procTabla) ? procTabla : proceso ? base0.slice(proceso.index + proceso[0].length - proceso[1].length, proceso.index + proceso[0].length).toUpperCase() : ''
  if (!campos.numeroProceso) aviso('numeroProceso', 'revisar', 'No se encontró el número del proceso.')
  campos.modalidad = (tab.modalidad ?? '').slice(0, 120)
  campos.justificacion = (tab.justificacion ?? '').slice(0, 250)
  campos.tipo = (tab.tipo ?? '').slice(0, 120)
  campos.entidad = (tab.entidad ?? '').slice(0, 120)
  campos.nit = (tab.nit ?? '').replace(/[^0-9.-]/g, '').slice(0, 30)
  for (const k of ['modalidad', 'tipo']) if (!campos[k]) aviso(k, 'info', 'No se encontró este dato en la tabla del contrato.')

  // ---------- persona ----------
  const mCuerpo = RE_PERSONA_CUERPO.exec(sa)
  const mp = mCuerpo ?? mHead
  const fuente = mCuerpo ? base : base0
  if (mp) {
    const nombreCompleto = fuente.slice(...mp.indices[1]).trim()
    const n = separarNombre(nombreCompleto)
    campos.nombres = n.nombres
    campos.apellidos = n.apellidos
    aviso('nombres', 'revisar', 'El PDF trae los nombres y apellidos juntos: se separaron tomando los dos últimos como apellidos. Revisa cómo quedaron.')
    campos.tipoDocumento = TIPO_DOC[mp[2]] ?? 'CC'
    const ced = normalizarCedula(mp[3])
    campos.numeroDocumento = ced.valor
    if (ced.conPuntos) aviso('numeroDocumento', 'info', 'La cédula venía con puntos; se guardó solo con números.')
    const lug = ciudadOficial(fuente.slice(...mp.indices[4]))
    campos.lugarExpedicion = lug.nombre
    if (lug.conocida && comparableDistinto(fuente.slice(...mp.indices[4]), lug.nombre)) aviso('lugarExpedicion', 'info', 'El lugar de expedición venía abreviado; se escribió con el nombre completo del municipio.')
    if (mCuerpo && mHead) {
      const otra = normalizarCedula(mHead[3]).valor
      if (otra && otra !== campos.numeroDocumento) aviso('numeroDocumento', 'revisar', 'La cédula del encabezado no coincide con la del texto del contrato.')
    }
  } else {
    aviso('nombres', 'error', 'No se encontró el nombre del contratista.')
    aviso('numeroDocumento', 'error', 'No se encontró la cédula del contratista.')
  }
  if (!campos.numeroDocumento) aviso('numeroDocumento', 'error', 'No se encontró la cédula del contratista.')
  else if (campos.numeroDocumento.length < 5) aviso('numeroDocumento', 'error', 'La cédula es demasiado corta.')

  // notificaciones: «II A El Contratista» (después de la cláusula 21)
  const c21 = exec(new RegExp(`clausula\\s{0,2}21\\s{0,2}${SEP}\\s{0,2}notificaciones`), sa)
  const iContratista = exec(/a el contratista\s{0,3}direccion/, sa, c21?.index ?? 0)
  const bloque = iContratista ? { b: base.slice(iContratista.index, iContratista.index + 1500), s: sa.slice(iContratista.index, iContratista.index + 1500) } : null
  if (bloque) {
    const d = exec(/direccion\s{0,2}:?\s{0,2}(.{3,200}?)\s{0,2}telefono\s{0,2}:?/d, bloque.s)
    if (d) {
      const sep = separarCiudadDeDireccion(bloque.b.slice(...d.indices[1]))
      campos.direccion = sep.direccion.slice(0, 160)
      if (sep.ciudad) {
        campos.ciudad = sep.ciudad
        aviso('ciudad', 'revisar', 'La ciudad venía pegada al final de la dirección; se separó. Revisa que sean correctas.')
      }
    }
    const tel = exec(/telefono\s{0,2}:?\s{0,2}([0-9+()\s.-]{5,30}?)\s{0,2}correo/d, bloque.s)
    if (tel) {
      let d = soloDigitos(bloque.b.slice(...tel.indices[1]), 15)
      if (d.length === 12 && d.startsWith('57')) d = d.slice(2)
      campos.telefono = d
      if (d.length < 7 || d.length > 12) aviso('telefono', 'revisar', 'El teléfono no parece tener la cantidad de números de un teléfono.')
    }
    const co = exec(/correo\s{0,2}electronico\s{0,2}:?\s{0,2}(\S{3,160})/d, bloque.s)
    if (co) {
      const l = limpiarCorreo(bloque.b.slice(...co.indices[1]))
      campos.correo = l.correo
      if (l.invalido) aviso('correo', 'revisar', 'El correo del contrato no es válido; escríbelo.')
      else if (l.corregido) aviso('correo', 'revisar', 'El correo traía arrobas de más o signos al final; se corrigió. Revisa que sea el correcto.')
    }
    const se = exec(/usuario\s{0,2}secop\s{0,2}:?\s{0,2}(\S{1,60})/d, bloque.s)
    if (se) campos.usuarioSecop = bloque.b.slice(...se.indices[1]).replace(/[^\w.@-]/g, '').slice(0, 60)
  }
  if (!campos.direccion) aviso('direccion', 'info', 'No se encontró la dirección del contratista.')
  if (!campos.ciudad) aviso('ciudad', 'info', 'No se encontró la ciudad del contratista.')
  if (!campos.telefono) aviso('telefono', 'info', 'No se encontró el teléfono del contratista.')
  if (!campos.correo && !adv.some((a) => a.campo === 'correo')) aviso('correo', 'revisar', 'No se encontró el correo del contratista.')

  // ---------- cláusulas ----------
  const c1 = exec(new RegExp(`clausula\\s{0,2}1\\s{0,2}${SEP}\\s{0,2}objeto(?: del contrato)?`), sa)
  const c2 = exec(new RegExp(`clausula\\s{0,2}2\\s{0,2}${SEP}\\s{0,2}plazo`), sa, c1?.index ?? 0)
  const c3 = exec(new RegExp(`clausula\\s{0,2}3\\s{0,2}${SEP}\\s{0,2}valor`), sa, c1?.index ?? 0)
  const c4 = exec(new RegExp(`clausula\\s{0,2}4\\s{0,2}${SEP}\\s{0,2}lugar`), sa, c3?.index ?? 0)
  const fin = (...xs) => xs.filter((x) => x != null).reduce((a, b) => Math.min(a, b), Infinity)
  const corte = (m, hasta, max) => {
    if (!m) return null
    let ini = m.index + m[0].length
    while (sa[ini] === ' ') ini++ // base y sa se cortan en el mismo punto (los índices deben coincidir)
    const f = Math.min(fin(hasta), ini + max)
    return { b: base.slice(ini, f).trim(), s: sa.slice(ini, f) }
  }
  const objeto = corte(c1, c2?.index ?? c3?.index, 3000)
  if (objeto?.b) {
    campos.objeto = objeto.b.slice(0, 3000)
    const area = exec(/area del conocimiento de ([^,]{2,100}),/d, objeto.s)
    if (area) campos.areaConocimiento = objeto.b.slice(...area.indices[1]).trim()
    const nuc = exec(/nucleo basico del conocimiento de ([^,]{2,120}?)(?:,|\s+para\b)/d, objeto.s)
    if (nuc) campos.nucleoBasico = objeto.b.slice(...nuc.indices[1]).trim()
    const comp = exec(/componente de ([a-z ]{2,80}?)\s+de la secretaria/d, objeto.s)
    if (comp) campos.componenteTexto = objeto.b.slice(...comp.indices[1]).trim()
    const vig = exec(/vigencia\s{0,2}(\d{4})/, objeto.s)
    if (vig) campos.vigencia = vig[1]
  }
  if (!campos.objeto) aviso('objeto', 'error', 'No se encontró el objeto del contrato.')
  if (!campos.componenteTexto) aviso('componenteTexto', 'revisar', 'No se encontró el componente en el objeto del contrato.')

  // plazo (cláusula 2 y, si no, la tabla)
  const pz = corte(c2, c3?.index, 600)
  let plazo = null
  if (pz) {
    const m = exec(/plazo de ejecucion[^,.]{0,80}?\bde\s([^,]{3,120}),/d, pz.s)
    plazo = parsearPlazo(m ? pz.b.slice(...m.indices[1]) : pz.b.slice(0, 160))
  }
  plazo ??= parsearPlazo(tab.plazoTexto ?? '')
  if (plazo) {
    campos.plazoMeses = plazo.meses
    campos.plazoDias = plazo.dias
  } else aviso('plazoMeses', 'error', 'No se encontró el plazo del contrato.')
  const pt = parsearPlazo(tab.plazoTexto ?? '')
  if (plazo && pt && (pt.meses !== plazo.meses || pt.dias !== plazo.dias)) aviso('plazoMeses', 'revisar', 'El plazo de la tabla no coincide con el de la cláusula 2.')

  // valor, forma de pago y presupuesto (cláusula 3)
  const v3 = corte(c3, exec(/paragrafo\s{0,2}primero/, sa, c3?.index ?? 0)?.index ?? c4?.index, 6000)
  const valTabla = dineroDetalle(tab.valorTexto ?? '')
  const montos = []
  if (v3) for (const m of v3.s.matchAll(/\$\s{0,3}[0-9][0-9.,]{0,24}/g)) montos.push({ ...dineroDetalle(m[0]), i: m.index })
  campos.valorTotal = valTabla?.pesos ?? montos[0]?.pesos ?? null
  if (campos.valorTotal === null) aviso('valorTotal', 'error', 'No se encontró el valor total del contrato.')
  else {
    if (valTabla?.decimales && Number(valTabla.decimales) > 0) aviso('valorTotal', 'revisar', 'El valor traía centavos; se guardó en pesos enteros.')
    if (valTabla && montos[0] && montos[0].pesos !== valTabla.pesos) aviso('valorTotal', 'revisar', 'El valor de la tabla no coincide con el de la cláusula 3.')
    const letras = palabrasANumero((tab.valorTexto ?? '').split(/\bpesos\b/i)[0])
    if (letras !== null && letras !== campos.valorTotal) aviso('valorTotal', 'revisar', 'El valor en letras no coincide con el valor en números.')
  }
  if (v3) {
    const eq = exec(/equivalentes?\s{0,2}a\s{0,2}la\s{0,2}suma\s{0,2}de/, v3.s)
    const mes = eq ? dineroDetalle(v3.b.slice(eq.index + eq[0].length, eq.index + eq[0].length + 400)) : montos[1]
    campos.mensualidad = mes?.pesos ?? null
    if (eq && mes) {
      const letras = palabrasANumero(v3.b.slice(eq.index + eq[0].length, eq.index + eq[0].length + 300).split(/\bpesos\b/i)[0])
      if (letras !== null && letras !== campos.mensualidad) aviso('mensualidad', 'revisar', 'La mensualidad en letras no coincide con la de números.')
    }
    const fp = exec(/de la siguiente forma\s{0,2}:?\s{0,2}([^,.;]{3,120})/d, v3.s)
    if (fp) campos.formaPago = v3.b.slice(...fp.indices[1]).trim()
    const completo3 = corte(c3, c4?.index, 8000) // el parágrafo de la fracción va después del primero
    const bf = exec(/dividira por\s{0,2}[a-z ]{0,30}?\(\s{0,2}(\d{1,3})\s{0,2}\)\s{0,2}dias/, completo3?.s ?? '')
    if (bf) campos.baseFraccion = Number(bf[1])
    else aviso('baseFraccion', 'info', 'No se encontró la base de la fracción del mes; se usó 30 días.')
    const cdp = exec(/disponibilidad presupuestal[^0-9]{0,12}(\d{1,10})\s{1,3}del?\s{1,3}(\d{1,2})\s{1,3}de\s{1,3}([a-z]{4,10})\s{1,3}(?:de|del)\s{1,3}(\d{4})/, v3.s)
    if (cdp) {
      campos.cdpNumero = cdp[1]
      campos.cdpFecha = fechaDeTexto(cdp[2], cdp[3], cdp[4])
      if (!campos.cdpFecha) aviso('cdpFecha', 'revisar', 'La fecha del certificado de disponibilidad (CDP) no se pudo leer.')
    } else aviso('cdpNumero', 'info', 'No se encontró el certificado de disponibilidad (CDP) en el contrato.')
    const rub = exec(/rubro presupuestal(?: de)?\s{1,3}([0-9][0-9.\- ]{4,80})\s{1,3}por concepto de ([^.]{2,120})/d, v3.s)
    if (rub) {
      campos.rubro = v3.b.slice(...rub.indices[1]).replace(/\s+/g, '').replace(/[.-]+$/, '')
      campos.concepto = v3.b.slice(...rub.indices[2]).trim()
    } else aviso('rubro', 'info', 'No se encontró el rubro presupuestal.')
  }
  if (campos.mensualidad === null) aviso('mensualidad', 'revisar', 'No se encontró la mensualidad.')
  else if (campos.valorTotal !== null && campos.plazoMeses > 0) {
    const esperado = campos.mensualidad * campos.plazoMeses + Math.round((campos.mensualidad / campos.baseFraccion) * campos.plazoDias)
    if (Math.abs(esperado - campos.valorTotal) > 1000) aviso('mensualidad', 'revisar', 'La mensualidad por los meses del plazo no da el valor total del contrato. Revisa los valores.')
  }
  if (!campos.formaPago) aviso('formaPago', 'info', 'No se encontró la forma de pago.')

  // lugar de ejecución (cláusula 4)
  const l4 = corte(c4, exec(/clausula\s{0,2}5\b/, sa, c4?.index ?? 0)?.index, 600)
  if (l4) {
    const m = exec(/municipio de ([a-z .]{2,60}?)(?:,|\sy\s|\.|$)/d, l4.s)
    if (m) campos.lugarEjecucion = ciudadOficial(l4.b.slice(...m.indices[1])).nombre
  }
  if (!campos.lugarEjecucion) aviso('lugarEjecucion', 'info', 'No se encontró el lugar de ejecución.')

  // obligaciones específicas: entre «5.1.2. Obligaciones Específicas» y «5.2. Obligaciones de El Departamento»
  const o1 = exec(/5\s{0,2}\.\s{0,2}1\s{0,2}\.\s{0,2}2\s{0,2}\.?\s{0,2}obligaciones\s{1,3}especificas/, sa)
  if (o1) {
    const o2 = exec(/5\s{0,2}\.\s{0,2}2\s{0,2}\.?\s{0,2}obligaciones\s{1,3}de\s{1,3}el\s{1,3}departamento/, sa, o1.index) ?? exec(/clausula\s{0,2}6\b/, sa, o1.index)
    const ini = o1.index + o1[0].length
    const f = Math.min(o2?.index ?? Infinity, ini + 30000)
    const txt = base.slice(ini, f)
    const intro = /^[^:]{0,250}:/.exec(txt)
    const items = partirNumeradas(intro && !/^\s*1\s?[.)]/.test(txt) ? txt.slice(intro[0].length) : txt)
    campos.obligaciones = items.slice(0, 80).map((x) => x.slice(0, 1500))
    if (!campos.obligaciones.length) {
      const todo = (intro ? txt.slice(intro[0].length) : txt).trim().slice(0, 1500)
      if (todo.length >= 3) campos.obligaciones = [todo]
      aviso('obligaciones', 'revisar', 'Las obligaciones específicas no venían numeradas; revisa cómo quedaron.')
    }
  }
  if (!campos.obligaciones.length) aviso('obligaciones', 'revisar', 'No se encontraron las obligaciones específicas.')

  return { ok: true, ilegible: false, campos, advertencias: adv }
}

const comparableDistinto = (a, b) => sinAcentos(String(a).trim()) !== sinAcentos(String(b).trim())

/** Lee el texto del contrato. Nunca lanza: { ok, ilegible?, motivo?, campos, advertencias: [{ campo, nivel: 'error'|'revisar'|'info', mensaje }] }. */
export function analizarContrato(texto) {
  try {
    return analizar(texto)
  } catch {
    return { ok: false, ilegible: false, motivo: 'No se pudo leer el contrato. Revisa que sea el anexo del contrato inicial.', campos: camposVacios(), advertencias: [] }
  }
}
