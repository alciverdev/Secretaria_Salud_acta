import zlib from 'node:zlib'

// Topes de las imágenes PNG (firmas, fotos de perfil): de sobra para lo que hace la app (las firmas salen de hasta 1200 px) y lejos de
// lo que podría agotar la memoria del servidor al abrirlas.
export const PNG_LADO_MAX = 4000
const PNG_BYTES_MAX = 64 * 1048576
const CANALES = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
/** Cuántas veces se abrió (inflándolo) el cuerpo de una imagen: lo usan las pruebas para comprobar que lo excesivo se rechaza ANTES de abrir nada. */
export const estadoImagenes = { infladas: 0 }

/**
 * ¿La imagen está sana? (PNG: firma, bloques con su largo y los datos comprimidos se pueden abrir sin pasar de lo que corresponde a su
 * tamaño; JPG: inicio y fin correctos.)
 * Una imagen dañada (o una «bomba» que se infla al abrirla) puede trabar la generación del PDF, por eso se revisa antes de guardarla y
 * antes de ponerla en el acta.
 */
export function imagenSana(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false
  if (buf[0] === 0xff && buf[1] === 0xd8) return buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9
  const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (!buf.subarray(0, 8).equals(FIRMA_PNG)) return false
  let i = 8
  const idat = []
  let esperado = 0
  let fin = false
  while (i + 12 <= buf.length) {
    const largo = buf.readUInt32BE(i)
    const tipo = buf.subarray(i + 4, i + 8).toString('latin1')
    if (i + 12 + largo > buf.length) return false
    const datos = buf.subarray(i + 8, i + 8 + largo)
    if (tipo === 'IHDR') {
      if (largo !== 13 || esperado || i !== 8) return false // NOVEDAD:seguridad-ronda-1: un solo IHDR y primero
      const ancho = datos.readUInt32BE(0)
      const alto = datos.readUInt32BE(4)
      const bits = datos[8]
      const canales = CANALES[datos[9]]
      if (!ancho || !alto || ancho > PNG_LADO_MAX || alto > PNG_LADO_MAX || !canales || ![1, 2, 4, 8, 16].includes(bits)) return false
      // lo que miden los datos ya abiertos: cada fila con su byte de filtro (el entrelazado agrega muy poco)
      esperado = alto * (Math.ceil((ancho * canales * bits) / 8) + 1)
      if (esperado > PNG_BYTES_MAX) return false
    } else if (tipo === 'IDAT') idat.push(datos)
    else if (tipo === 'IEND') {
      fin = true
      break
    }
    i += 12 + largo
  }
  if (!esperado || !fin || !idat.length) return false
  try {
    estadoImagenes.infladas++
    zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: Math.min(PNG_BYTES_MAX, Math.ceil(esperado * 1.1) + 65536) })
    return true
  } catch {
    return false
  }
}

/** Cada imagen (data URL) dentro de los datos de un acta —las firmas— debe estar sana. Devuelve false si alguna no lo está. */
export function imagenesDeDatosSanas(valor, prof = 0) {
  if (prof > 12 || valor == null) return true
  if (typeof valor === 'string') {
    const m = /^data:image\/[a-z+]+;base64,/i.exec(valor)
    if (!m) return true
    const r = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(valor)
    return Boolean(r && imagenSana(Buffer.from(r[2], 'base64')))
  }
  if (Array.isArray(valor)) return valor.every((v) => imagenesDeDatosSanas(v, prof + 1))
  if (typeof valor === 'object') return Object.values(valor).every((v) => imagenesDeDatosSanas(v, prof + 1))
  return true
}

/** Ancho y alto en píxeles de un PNG o JPG ya revisado (sin abrir la imagen); null si no se encuentran. */
export function dimensionesDe(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null
  if (buf[0] === 0x89) return { ancho: buf.readUInt32BE(16), alto: buf.readUInt32BE(20) } // IHDR va siempre primero (imagenSana ya lo comprobó)
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null
    const m = buf[i + 1]
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7) }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return null
}

/**
 * NOVEDAD:seguridad-ronda-1 — la cabecera de un PNG o JPG leída SIN abrir la imagen (sin inflar nada): { formato, ancho, alto } o null si no es una imagen consistente
 * (firma o fin incorrectos, bloque de cabecera que no cuadra, tipo de color o profundidad desconocidos, medidas en cero o que no se encuentran). Es el ÚNICO analizador de
 * cabeceras: de él salen el formato y las medidas con que se aplican los topes antes de abrir ningún cuerpo.
 */
export function cabeceraDe(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) return null
    let i = 2
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) return null
      const m = buf[i + 1]
      if (m === 0xff) {
        i += 1 // relleno
        continue
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2
        continue
      }
      if (m === 0xd9 || m === 0xda) return null // empezaron los datos o terminó sin haber visto las medidas
      const largo = buf.readUInt16BE(i + 2)
      if (largo < 2 || i + 2 + largo > buf.length) return null
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
        if (largo < 8) return null
        const alto = buf.readUInt16BE(i + 5)
        const ancho = buf.readUInt16BE(i + 7)
        return ancho && alto ? { formato: 'jpeg', ancho, alto } : null
      }
      i += 2 + largo
    }
    return null
  }
  const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (!buf.subarray(0, 8).equals(FIRMA_PNG) || buf.readUInt32BE(8) !== 13 || buf.subarray(12, 16).toString('latin1') !== 'IHDR') return null
  // NOVEDAD:seguridad-ronda-1: un PNG con más de un IHDR (o con bloques que no caben) es ambiguo: el lector de cabecera y el que abre la imagen podrían leer medidas distintas
  for (let j = 8; j < buf.length;) {
    if (j + 12 > buf.length) return null
    const l = buf.readUInt32BE(j)
    if (j + 12 + l > buf.length) return null
    const t = buf.subarray(j + 4, j + 8).toString('latin1')
    if (j > 8 && t === 'IHDR') return null
    if (t === 'IEND') break
    j += 12 + l
  }
  const ancho = buf.readUInt32BE(16)
  const alto = buf.readUInt32BE(20)
  const canales = CANALES[buf[25]]
  if (!ancho || !alto || !canales || ![1, 2, 4, 8, 16].includes(buf[24]) || alto * (Math.ceil((ancho * canales * buf[24]) / 8) + 1) > PNG_BYTES_MAX) return null
  return { formato: 'png', ancho, alto }
}

const DATA_IMAGEN = /^data:image[/](png|jpe?g);base64,([A-Za-z0-9+/=]+)$/
const imagenesDe = (valor) => {
  const lista = []
  const ver = (v, prof) => {
    if (prof > 12 || v == null) return
    if (typeof v === 'string') {
      if (/^data:image[/]/i.test(v)) lista.push(v)
    } else if (Array.isArray(v)) for (const x of v) ver(x, prof + 1)
    else if (typeof v === 'object') for (const x of Object.values(v)) ver(x, prof + 1)
  }
  ver(valor, 0)
  return lista
}

/**
 * NOVEDAD:seguridad-ronda-1 — tope de las firmas de UN acta (no de las fotos de evidencia, que viajan aparte): cada imagen de hasta `lado` px por lado, a lo sumo `max` imágenes y
 * `pixeles` píxeles entre todas. pdfkit abre las imágenes de forma síncrona: sin topes, un acta con firmas enormes traba el servidor.
 * ORDEN: primero se lee la CABECERA de cada imagen (formato y medidas, sin inflar nada) y se aplican lado, cantidad y píxeles acumulados; recién después se abre cada cuerpo NUEVO distinto UNA vez
 * para comprobar que está sano. Medidas desconocidas o cabecera inconsistente = imagen dañada (un JPG sin medidas ya no cuenta como cero píxeles).
 * `previo` (los datos ya guardados del acta): POLÍTICA DE COMPATIBILIDAD de un borrador anterior. Las imágenes que ya estaban guardadas y viajan SIN cambios se conservan: no se les vuelve a
 * exigir el lado, no se abren otra vez y la cantidad y los píxeles totales pueden quedar donde estaban si ya pasaban del tope (nunca crecer por encima). Solo se valida lo nuevo o reemplazado.
 * Devuelve { codigo, mensaje } o null.
 */
export function analizarFirmas(valor, { lado = 1200, max = 40, pixeles = 20_000_000, previo = null } = {}) {
  const DANADA = { codigo: 'FIRMA_DANADA', mensaje: 'Una de las firmas del acta está dañada o no es una imagen PNG o JPG. Vuelve a firmar.' }
  const GRANDE = (mensaje) => ({ codigo: 'FIRMA_DEMASIADO_GRANDE', mensaje })
  const medidas = (v) => {
    const r = DATA_IMAGEN.exec(v)
    return r ? cabeceraDe(Buffer.from(r[2], 'base64')) : null
  }
  // lo que ya había guardado: qué imágenes, cuántas y cuántos píxeles (solo cabeceras)
  const heredadas = new Set()
  let baseN = 0
  let basePx = 0
  if (previo) {
    for (const v of imagenesDe(previo)) {
      heredadas.add(v)
      const c = medidas(v)
      if (c) {
        baseN++
        basePx += c.ancho * c.alto
      }
    }
  }
  const topeN = Math.max(max, baseN)
  const topePx = Math.max(pixeles, basePx)
  const cuerpos = new Map() // texto de cada imagen NUEVA → Buffer (cada cuerpo distinto se lee una sola vez)
  let n = 0
  let total = 0
  for (const v of imagenesDe(valor)) {
    const conservada = heredadas.has(v)
    let cab
    if (conservada) cab = medidas(v)
    else {
      let buf = cuerpos.get(v)
      if (buf === undefined) {
        const r = DATA_IMAGEN.exec(v)
        buf = r ? Buffer.from(r[2], 'base64') : null
        cuerpos.set(v, buf)
      }
      cab = buf ? cabeceraDe(buf) : null
      if (!cab) return DANADA
      if (cab.ancho > lado || cab.alto > lado) return GRANDE(`Una firma del acta es demasiado grande (máximo ${lado} px por lado). Vuelve a firmar.`)
    }
    if (!cab) continue // una conservada que no se lee tampoco se dibuja
    if (++n > topeN) return GRANDE(`El acta lleva demasiadas firmas (máximo ${max}).`)
    if ((total += cab.ancho * cab.alto) > topePx) return GRANDE('Las firmas del acta pesan demasiado entre todas. Vuelve a firmar con una imagen más pequeña.')
  }
  for (const buf of cuerpos.values()) if (!imagenSana(buf)) return DANADA
  return null
}

/** Lo mismo que analizarFirmas, pero devuelve solo el aviso (texto) o null. */
export const problemaDeFirmas = (valor, limites) => analizarFirmas(valor, limites)?.mensaje ?? null

/**
 * NOVEDAD:seguridad-ronda-1 — presupuesto del PDF, para el RENDERIZADOR común (descarga y correo) y ANTES de entregar ninguna imagen a pdfkit: cuenta las imágenes del acta y sus píxeles
 * leyendo solo las cabeceras (no infla nada). Cubre las firmas de perfil antiguas y las actas ya guardadas, que no pasaron por los topes de ahora. Devuelve el aviso o null.
 */
export function presupuestoPdf(valor, { max = 40, pixeles = 20_000_000 } = {}) {
  let n = 0
  let total = 0
  let problema = null
  // UN solo análisis para presupuestar Y decidir qué imagen recibe el renderizador: la que no se puede medir (cabecera ilegible o contradictoria) se sustituye por '' (no se dibuja) en la copia
  const copia = (v, prof) => {
    if (prof > 12 || v == null) return v
    if (typeof v === 'string') {
      if (!/^data:image[/]/i.test(v)) return v
      const r = DATA_IMAGEN.exec(v)
      const cab = r ? cabeceraDe(Buffer.from(r[2], 'base64')) : null
      if (!cab) return ''
      if (++n > max) problema ??= `lleva más de ${max} firmas`
      if ((total += cab.ancho * cab.alto) > pixeles) problema ??= 'tiene firmas que pesan demasiado entre todas'
      return v
    }
    if (Array.isArray(v)) return v.map((x) => copia(x, prof + 1))
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copia(x, prof + 1)]))
    return v
  }
  const datos = copia(valor, 0)
  return { problema, datos }
}
export const problemaDePresupuestoPdf = (valor, limites) => presupuestoPdf(valor, limites).problema
