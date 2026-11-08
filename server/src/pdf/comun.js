// Piezas comunes de los PDF de los formatos: logos, textos seguros, fechas, firmas, párrafos con espacios llenos y una «hoja»
// con las herramientas de dibujo (celdas, textos, barras grises, casillas con X, salto de página).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import { imagenSana } from '../imagenes.js'

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets')
const leer = (f) => fs.readFileSync(path.join(ASSETS, f))
export const LOGOS = {
  invima: leer('invima.jpg'),
  gobernacion: leer('gobernacion-cesar.png'),
  ministerio: leer('ministerio.png'),
  prosperidad: leer('prosperidad.png'),
  pieGobernacion: leer('pie-gobernacion.png'),
}
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
// tonos de los formatos oficiales: barras y subtítulos en gris oscuro, cabeceras de bloque en gris claro, filas sin «AR» en gris medio
export const GRIS = '#a6a6a6'
export const GRIS_CLARO = '#d9d9d9'
export const GRIS_MEDIO = '#bfbfbf'
export const MARCA = '#1f3a8a' // las X se ven como marcadas a mano, en azul oscuro

/** Las fuentes estándar del PDF solo tienen el alfabeto latino: lo demás (emojis, otros alfabetos) se cambia por «?». */
export const limpio = (v) =>
  String(v ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\n\r\t\x20-\x7E -ÿ–—…€•]/g, '?')
export const fechaPartes = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (!m) return { dia: '', mes: '', anio: '', corta: '', dd: '', mm: '' }
  return { dia: String(Number(m[3])), mes: MESES[Number(m[2]) - 1], anio: m[1], corta: `${m[3]}/${m[2]}/${m[1]}`, dd: m[3], mm: m[2] }
}
/** «14:30» → «2:30 p.m.» */
export const horaCorta = (h) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(h ?? ''))
  if (!m) return limpio(h)
  const n = Number(m[1])
  return `${((n + 11) % 12) + 1}:${m[2]} ${n < 12 ? 'a.m.' : 'p.m.'}`
}
export const imagenDe = (dataUrl) => {
  const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
  if (!m) return null
  const buf = Buffer.from(m[2], 'base64')
  return imagenSana(buf) ? buf : null
}
/** Valor de una lista de casillas o de una opción: ¿está marcada? */
export const marcado = (valor, opcion) => (Array.isArray(valor) ? valor.includes(opcion) : valor === opcion)

export function nuevoDoc(size, layout = 'portrait') {
  return new PDFDocument({ size, layout, margins: { top: 20, bottom: 6, left: 20, right: 20 }, bufferPages: true, info: { Producer: 'Secretaría de Salud', Creator: 'Actas Salud' } })
}
export const terminar = (doc) =>
  new Promise((ok, mal) => {
    const partes = []
    doc.on('data', (p) => partes.push(p))
    doc.on('end', () => ok(Buffer.concat(partes)))
    doc.on('error', mal)
    doc.end()
  })

export function marcaX(doc, x, y, w, h, m = 3) {
  doc.save().lineWidth(1.4).strokeColor(MARCA)
  doc.moveTo(x + m, y + m).lineTo(x + w - m, y + h - m).stroke()
  doc.moveTo(x + w - m, y + m).lineTo(x + m, y + h - m).stroke()
  doc.restore()
}
export function casilla(doc, x, y, lado, marcada, alto = lado) {
  doc.rect(x, y, lado, alto).lineWidth(0.8).strokeColor('#000').stroke()
  if (marcada) marcaX(doc, x, y, lado, alto, Math.min(3, lado / 4))
}

/**
 * Párrafo del formato con sus espacios llenos: los valores van en negrita y subrayados (con un margen a cada lado, como la raya
 * del formato) y cada renglón, menos el último, se justifica repartiendo el sobrante entre las palabras. Se arma a mano porque
 * el texto justificado por partes de pdfkit dejaba huecos grandes y rayas sueltas al final de algunos renglones.
 * segmentos: [texto] · [valor, true] · [texto, 'b'] (negrita sin raya). Devuelve la «y» de debajo del párrafo.
 * Un valor vacío deja la raya del formato (ancho «blanco»).
 */
export function parrafoLleno(doc, segmentos, x, y, ancho, { size = 9.5, paso = 17.5, justificar = true, blanco = 60, fuente = 'Helvetica', negrita = 'Helvetica-Bold', medir: soloMedir = false } = {}) {
  const medir = (t, bold) => doc.font(bold ? negrita : fuente).fontSize(size).widthOfString(t)
  const sp = medir(' ', false)
  const cajas = []
  const poner = (pieza, pegada) => (pegada && cajas.length ? cajas[cajas.length - 1].push(pieza) : cajas.push([pieza]))
  let pegarSiguiente = false
  segmentos.forEach(([t, modo], s) => {
    const texto = limpio(t)
    if (modo === true || modo === 1) {
      const palabras = texto.trim().split(/\s+/).filter(Boolean)
      if (!palabras.length) poner({ texto: '', bold: true, valor: s, ancho: blanco, izq: 0, der: 0 }, pegarSiguiente)
      palabras.forEach((p, i) => poner({ texto: p, bold: true, valor: s, ancho: medir(p, true), izq: i === 0 ? sp : 0, der: i === palabras.length - 1 ? sp : 0 }, i === 0 && pegarSiguiente))
      pegarSiguiente = false
    } else {
      const bold = modo === 'b'
      // los saltos de renglón del texto fijo se respetan
      texto.split(/(\n)/).forEach((trozo) => {
        if (trozo === '\n') {
          cajas.push([{ salto: true }])
          pegarSiguiente = false
          return
        }
        trozo.split(' ').forEach((p, i) => p && poner({ texto: p, bold, valor: null, ancho: medir(p, bold), izq: 0, der: 0 }, i === 0 && pegarSiguiente))
        pegarSiguiente = trozo !== '' && !trozo.endsWith(' ')
      })
    }
  })
  const anchoCaja = (c) => c.reduce((a, p) => a + (p.salto ? 0 : p.izq + p.ancho + p.der), 0)
  const lineas = []
  let actual = []
  let natural = 0
  for (const caja of cajas) {
    if (caja[0].salto) {
      lineas.push({ cajas: actual, natural, ultima: true })
      actual = []
      natural = 0
      continue
    }
    const w = anchoCaja(caja)
    if (actual.length && natural + sp + w > ancho) {
      lineas.push({ cajas: actual, natural })
      actual = [caja]
      natural = w
    } else {
      natural += (actual.length ? sp : 0) + w
      actual.push(caja)
    }
  }
  if (actual.length) lineas.push({ cajas: actual, natural, ultima: true })
  // solo medir: dónde terminaría (para saber si cabe en la hoja antes de dibujarlo)
  if (soloMedir) return y + lineas.length * paso
  doc.fontSize(size)
  const bajoTexto = doc.currentLineHeight() - 0.5
  const subrayar = (a, b, yy) => doc.moveTo(a, yy + bajoTexto).lineTo(b, yy + bajoTexto).lineWidth(0.5).strokeColor('#000').stroke()
  for (const ln of lineas) {
    const huecos = ln.cajas.length - 1
    const hueco = sp + (justificar && !ln.ultima && huecos ? (ancho - ln.natural) / huecos : 0)
    let cx = x
    let previa = null
    ln.cajas.forEach((caja, ci) => {
      if (ci > 0) {
        if (previa?.valor != null && previa.valor === caja[0].valor) subrayar(cx, cx + hueco, y)
        cx += hueco
      }
      for (const p of caja) {
        const w = p.izq + p.ancho + p.der
        if (p.texto) doc.font(p.bold ? negrita : fuente).fontSize(size).fillColor('#000').text(p.texto, cx + p.izq, y, { lineBreak: false })
        if (p.valor != null) subrayar(cx, cx + w, y)
        cx += w
        previa = p
      }
    })
    y += paso
  }
  return y
}

/** Parte un texto en renglones del ancho dado (respeta los saltos de renglón). */
export function partirRenglones(doc, texto, ancho, { size = 9.5, fuente = 'Helvetica' } = {}) {
  doc.font(fuente).fontSize(size)
  const lineas = []
  const cuerpo = limpio(texto).trim()
  for (const parrafo of cuerpo ? cuerpo.split(/\r?\n/) : []) {
    let actual = ''
    for (const palabra of parrafo.split(/\s+/)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra
      if (doc.widthOfString(prueba) > ancho && actual) {
        lineas.push(actual)
        actual = palabra
      } else actual = prueba
    }
    lineas.push(actual)
  }
  return lineas
}

/**
 * «Firmas acompañadas»: el generador marca con `ancla` el inicio de cada sección o bloque (clase 'cuerpo' o 'firmas'). Se dibuja una
 * vez; si la última hoja queda casi vacía (solo firmas, o menos de ~120 pt antes de ellas), `conFirmasAcompanadas` la dibuja otra vez
 * saltando de hoja en un inicio de bloque de la hoja anterior, para que las firmas viajen con lo que las precede. Los inicios se numeran en orden, así que el mismo número es el mismo bloque en cada pasada.
 */
export class Corte {
  constructor(forzar = []) {
    this.forzar = new Set(forzar)
    this.anclas = []
    this.paginas = new Map() // número de hoja → { top, fin }
  }
  /** ¿hay que saltar de hoja aquí? (el que llama hace el salto) */
  ancla(doc, y, clase = 'cuerpo') {
    const i = this.anclas.length
    this.pend = { i, pag: doc.bufferedPageRange().count, y, clase }
    this.anclas.push(this.pend)
    return this.forzar.has(i)
  }
  /** el bloque que acaba de empezar no tuvo que saltar de hoja: su posición es la registrada */
  sinSalto() {
    this.pend = null
  }
  /** se llama al abrir una hoja nueva: cierra la anterior en `finAnterior` y fija dónde empieza el contenido de la nueva */
  paginaNueva(doc, finAnterior, top) {
    const n = doc.bufferedPageRange().count
    // el bloque que iba a empezar en la hoja anterior empieza arriba en la nueva
    if (this.pend) Object.assign(this.pend, { pag: n, y: top })
    this.pend = null
    const previa = this.paginas.get(n - 1) ?? {}
    this.paginas.set(n - 1, { ...previa, fin: finAnterior })
    this.paginas.set(n, { top })
  }
  /** fin del contenido de la última hoja */
  cerrar(doc, y) {
    const n = doc.bufferedPageRange().count
    this.paginas.set(n, { ...(this.paginas.get(n) ?? {}), fin: y })
    this.ultima = n
  }
  topDe(n) {
    return this.paginas.get(n)?.top ?? Math.min(...this.anclas.filter((a) => a.pag === n).map((a) => a.y))
  }
  /** ¿la última hoja quedó casi vacía o con las firmas sin contenido que las acompañe? */
  debil({ minimo = 120, total = 150 } = {}) {  // minimo: pt de contenido que debe haber antes de las firmas en la última hoja
    const n = this.ultima
    if (!n || n < 2) return false
    const top = this.topDe(n)
    const fin = this.paginas.get(n)?.fin ?? top
    const primeraFirma = this.anclas.find((a) => a.pag === n && a.clase === 'firmas')
    // solo firmas: ningún inicio de otra sección en la hoja, o muy poco contenido antes de las firmas
    const soloFirmas = this.anclas.filter((a) => a.pag === n).every((a) => a.clase === 'firmas')
    return fin - top < total || soloFirmas || Boolean(primeraFirma && primeraFirma.y - top < minimo)
  }
  /** bloques de la hoja anterior donde se puede saltar de hoja, del más cercano al final al más lejano (con al menos ~120 pt de contenido detrás) */
  candidatas({ minimo = 120 } = {}) {
    const n = this.ultima
    const finPrev = this.paginas.get(n - 1)?.fin
    const topPrev = this.topDe(n - 1)
    const lista = this.anclas.filter((a) => a.pag === n - 1 && a.y - topPrev >= 60).reverse()
    return [...lista.filter((a) => finPrev - a.y >= minimo), ...lista.filter((a) => finPrev - a.y < minimo && finPrev - a.y >= 60)].map((a) => a.i)
  }
}
/**
 * Dibuja el documento con `generar(corte)`. Si la última hoja queda casi vacía, vuelve a dibujarlo saltando de hoja en un bloque de la
 * hoja anterior (probando del más cercano al más lejano) hasta que la última hoja vaya acompañada; si ninguno lo logra, deja el primero.
 */
export async function conFirmasAcompanadas(generar) {
  const corte = new Corte()
  const primero = await generar(corte)
  if (!corte.debil()) return primero
  // primero se busca que las firmas lleven ≥ 120 pt de lo anterior; si ningún salto lo logra, vale la sección anterior completa (≥ 40 pt)
  const intentos = []
  for (const i of corte.candidatas().slice(0, 6)) {
    const otro = new Corte([i])
    const buf = await generar(otro)
    if (!otro.debil()) return buf
    intentos.push([otro, buf])
  }
  for (const [otro, buf] of intentos) if (!otro.debil({ minimo: 40 })) return buf
  return primero
}

/**
 * Una hoja para dibujar: guarda la «y» actual y sabe saltar de página (con su encabezado).
 *   h.celda(x, y, w, h, { fill })     recuadro (con relleno opcional)
 *   h.txt(t, x, y, w, { size, bold, italic, align, color, h, valign })
 *   h.necesita(alto)                  salta de página si no cabe
 */
export class Hoja {
  constructor(doc, { L, R, FIN, arriba = 26, encabezado = null, alSaltar = null, corte = null } = {}) {
    this.doc = doc
    this.corte = corte
    this.L = L
    this.R = R
    this.W = R - L
    this.FIN = FIN
    this.arriba = arriba
    this.encabezado = encabezado
    this.alSaltar = alSaltar
    this.y = arriba
  }
  celda(x, y, w, h, { fill, sinBorde, grosor = 0.6 } = {}) {
    if (fill) this.doc.save().rect(x, y, w, h).fill(fill).restore()
    if (!sinBorde) this.doc.rect(x, y, w, h).lineWidth(grosor).strokeColor('#000').stroke()
  }
  txt(t, x, y, w, { size = 8, bold, italic, align = 'left', color = '#000', h, valign, fuente, lineGap = 0, subrayado } = {}) {
    const f = fuente ?? (bold ? (italic ? 'Helvetica-BoldOblique' : 'Helvetica-Bold') : italic ? 'Helvetica-Oblique' : 'Helvetica')
    this.doc.font(f).fontSize(size).fillColor(color)
    let ty = y
    if (h && valign === 'center') ty = y + Math.max(0, (h - this.doc.heightOfString(limpio(t), { width: w, lineGap })) / 2)
    this.doc.text(limpio(t), x, ty, { width: w, align, height: h, ellipsis: Boolean(h), lineGap, underline: Boolean(subrayado) })
  }
  alto(t, w, { size = 8, bold, italic, lineGap = 0 } = {}) {
    this.doc.font(bold ? 'Helvetica-Bold' : italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(size)
    return this.doc.heightOfString(limpio(t), { width: w, lineGap })
  }
  linea(x1, y1, x2, y2, grosor = 0.6) {
    this.doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(grosor).strokeColor('#000').stroke()
  }
  pagina() {
    const fin = this.y
    this.doc.addPage()
    this.y = this.arriba
    if (this.encabezado) this.encabezado(this)
    if (this.alSaltar) this.alSaltar(this)
    this.corte?.paginaNueva(this.doc, fin, this.y)
  }
  /** inicio de un bloque (clase 'cuerpo' o 'firmas'): con «firmas acompañadas» puede saltar de hoja aquí */
  ancla(clase = 'cuerpo') {
    if (this.corte?.ancla(this.doc, this.y, clase)) this.pagina()
  }
  /** fin del documento (para medir la última hoja) */
  cerrar() {
    this.corte?.cerrar(this.doc, this.y)
  }
  necesita(h) {
    if (this.y + h > this.FIN) {
      this.pagina()
      return true
    }
    this.corte?.sinSalto()
    return false
  }
  /** imagen de firma (si es válida) centrada en el recuadro */
  firma(dataUrl, x, y, w, h) {
    const img = imagenDe(dataUrl)
    if (img) this.doc.image(img, x, y, { fit: [w, h], align: 'center', valign: 'bottom' })
  }
  casilla(x, y, lado, marcada, alto) {
    casilla(this.doc, x, y, lado, marcada, alto)
  }
  marcaX(x, y, w, h, m) {
    marcaX(this.doc, x, y, w, h, m)
  }
}

/** Escribe el número de página en cada hoja (abajo a la derecha, como en los formatos de Excel). */
export function numerarPaginas(doc, x, y, { total = false, size = 7 } = {}) {
  const paginas = doc.bufferedPageRange()
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(size).fillColor('#000').text(total ? `Página ${i + 1} de ${paginas.count}` : String(i + 1), x, y, { width: 100, align: 'right', lineBreak: false })
  }
}
