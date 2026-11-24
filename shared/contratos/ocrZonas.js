// NOVEDAD:cdp-rp-ocr — partes PURAS de la lectura por OCR (se prueban con textos y coordenadas inventados; el reconocimiento de imagen en sí corre en el navegador, ver src/lib/contratos/ocr.ts).
// El OCR SOLO SUGIERE: aquí se corrige por cercanía con valores ya confirmados (siempre visible, nunca en silencio), se ancla por etiqueta para leer por ZONAS (número, valor, fecha, nit), se mide la confianza de cada campo
// y se saca la caja de donde salió cada dato para mostrar el recorte de la imagen junto al campo.
import { comparable } from './normalizar.js'
import { corregirDigitos, normNumero, parsearDinero, parsearFecha } from './cdpRp.js'

/** Distancia de edición (Levenshtein) entre dos textos cortos. */
export function distanciaEdicion(a, b) {
  const x = String(a ?? '').slice(0, 60)
  const y = String(b ?? '').slice(0, 60)
  let fila = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= y.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    fila = nueva
  }
  return fila[y.length]
}

export const CAMPOS_DE_CATALOGO = ['bpin', 'mga', 'cuipo', 'rubro', 'vigencia']
const sinPuntuacion = (s) => String(s ?? '').replace(/[\s.-]/g, '')
/**
 * Catálogo de valores conocidos por campo ({ bpin: [...], mga: [...], cuipo: [...], rubro: [...], vigencia: [...] }), sacado de lo ya confirmado y cargado. Si lo leído NO está en el catálogo pero se parece mucho a UNO
 * (distancia de edición pequeña y sin empate), se propone el conocido. → { campos (con el conocido puesto), corregidos: [{ campo, leido, conocido, distancia }] }. Nunca calla: la pantalla muestra «corregido por valor conocido» y la persona confirma.
 */
export function aplicarCatalogo(campos, catalogo) {
  const salida = { ...campos }
  const corregidos = []
  for (const k of CAMPOS_DE_CATALOGO) {
    const leido = String(campos?.[k] ?? '').trim()
    const lista = [...new Set((catalogo?.[k] ?? []).map(String).filter(Boolean))]
    if (!leido || !lista.length || lista.includes(leido)) continue
    const leidoN = sinPuntuacion(leido)
    const tope = Math.max(2, Math.ceil(leidoN.length * 0.25))
    const puntuados = lista.map((c) => ({ c, d: distanciaEdicion(leidoN, sinPuntuacion(c)) })).sort((a, b) => a.d - b.d)
    const mejor = puntuados[0]
    if (!mejor || mejor.d === 0 || mejor.d > tope || Math.abs(sinPuntuacion(mejor.c).length - leidoN.length) > 3) continue
    if (puntuados[1] && puntuados[1].d === mejor.d) continue // empate: no se adivina
    salida[k] = mejor.c
    corregidos.push({ campo: k, leido, conocido: mejor.c, distancia: mejor.d })
  }
  return { campos: salida, corregidos }
}

/** Palabras del OCR: { texto, conf (0-100), x0, y0, x1, y1 }. Las ordena por línea y por posición. */
export function ordenarPalabras(palabras) {
  const l = (Array.isArray(palabras) ? palabras : []).filter((p) => p && typeof p.texto === 'string' && p.texto.trim())
  return [...l].sort((a, b) => (Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) > Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.6 ? a.y0 - b.y0 : a.x0 - b.x0))
}

/**
 * La zona a la derecha de una etiqueta (la línea de la etiqueta, desde donde termina hasta donde termina la línea). `etiqueta` = lista de palabras («certificado», «no»), comparadas sin tildes ni puntuación.
 * → { x0, y0, x1, y1 } o null si la etiqueta no está. `anchoImagen` limita el lado derecho si la línea es el final.
 */
export function zonaTrasEtiqueta(palabras, etiqueta, anchoImagen = Infinity) {
  const w = ordenarPalabras(palabras)
  const toks = w.map((p) => comparable(p.texto))
  const buscada = etiqueta.map((e) => comparable(e))
  for (let i = 0; i + buscada.length <= w.length; i++) {
    if (!buscada.every((e, j) => toks[i + j] === e)) continue
    const ultima = w[i + buscada.length - 1]
    const alto = ultima.y1 - ultima.y0
    const centro = (ultima.y0 + ultima.y1) / 2
    const linea = w.filter((p) => Math.abs((p.y0 + p.y1) / 2 - centro) <= alto * 0.6 && p.x0 >= ultima.x1 - 1)
    if (!linea.length) return { x0: ultima.x1 + 2, y0: Math.max(0, ultima.y0 - 3), x1: Math.min(anchoImagen, ultima.x1 + alto * 12), y1: ultima.y1 + 3 }
    return { x0: ultima.x1 + 2, y0: Math.max(0, Math.min(...linea.map((p) => p.y0), ultima.y0) - 3), x1: Math.min(anchoImagen, Math.max(...linea.map((p) => p.x1))), y1: Math.max(...linea.map((p) => p.y1), ultima.y1) + 3 }
  }
  return null
}

/** El texto de las palabras que caen dentro de un rectángulo. */
export const textoEnZona = (palabras, r) => ordenarPalabras(palabras).filter((p) => r && (p.x0 + p.x1) / 2 >= r.x0 && (p.x0 + p.x1) / 2 <= r.x1 && (p.y0 + p.y1) / 2 >= r.y0 && (p.y0 + p.y1) / 2 <= r.y1).map((p) => p.texto).join(' ')

/** Las zonas que se leen aparte, ancladas por su etiqueta (el formato es fijo). */
export const ZONAS = {
  cdp: [
    { campo: 'numero', etiquetas: [['certificado', 'no']], tipo: 'digitos' },
    { campo: 'fecha', etiquetas: [['expedicion'], ['fecha', 'de', 'expedicion']], tipo: 'fecha' },
    { campo: 'valor', etiquetas: [['certificado'], ['total', 'certificado']], tipo: 'dinero' },
  ],
  rp: [
    { campo: 'numero', etiquetas: [['registro', 'no']], tipo: 'digitos' },
    { campo: 'fecha', etiquetas: [['fecha', 'de', 'compromiso'], ['compromiso']], tipo: 'fecha' },
    { campo: 'nit', etiquetas: [['nit']], tipo: 'digitos' },
    { campo: 'cdpNumero', etiquetas: [['c', 'd', 'p'], ['cdp']], tipo: 'digitos' },
  ],
}

/** Lo que el OCR leyó en una zona, convertido según su tipo (con corrección de confusiones SOLO en campos numéricos). null si no se entiende. */
export function valorDeZona(tipo, texto) {
  const t = String(texto ?? '')
  if (tipo === 'fecha') return parsearFecha(t) || null
  if (tipo === 'dinero') return parsearDinero(t.replace(/[^0-9$.,\s]/g, ' ').trim() ? corregirDigitos(t.toLowerCase()).replace(/[^0-9$.,\s]/g, ' ') : t)
  const n = normNumero(corregirDigitos(t.toLowerCase()).replace(/[^0-9\s]/g, ' ').replace(/\s+/g, ''))
  return n || null
}

/**
 * Compara lo que dio la lectura de todo el texto con lo que dio cada zona leída aparte. Si la zona confirma el valor, no pasa nada; si el campo estaba vacío se llena con la zona;
 * si difieren, se CONSERVA el del texto completo y se marca el campo como dudoso con ambos. → { campos, dudosos: [{ campo, texto, zona }] }
 */
export function reconciliarZonas(campos, zonas) {
  const salida = { ...campos }
  const dudosos = []
  for (const [campo, z] of Object.entries(zonas ?? {})) {
    if (z === null || z === undefined || z === '') continue
    const actual = salida[campo]
    const vacio = actual === '' || actual === null || actual === undefined
    const igual = campo === 'valor' ? Number(actual) === Number(z) : String(actual ?? '') === String(z)
    if (vacio) salida[campo] = z
    else if (!igual) dudosos.push({ campo, texto: actual, zona: z })
  }
  return { campos: salida, dudosos }
}

/** Las palabras del OCR que forman un valor (por sus dígitos o su texto) → { x0, y0, x1, y1, conf } o null. conf = media de la confianza de esas palabras (0-100). */
export function ubicarValor(palabras, valor) {
  const buscado = String(valor ?? '').replace(/\D+/g, '')
  const texto = comparable(String(valor ?? ''))
  if (!buscado && !texto) return null
  const w = ordenarPalabras(palabras)
  const hit = w.filter((p) => {
    const d = p.texto.replace(/\D+/g, '')
    return buscado.length >= 3 ? d.length >= 3 && (buscado.includes(d) || d.includes(buscado)) : comparable(p.texto) === texto
  })
  if (!hit.length) return null
  return { x0: Math.min(...hit.map((p) => p.x0)), y0: Math.min(...hit.map((p) => p.y0)), x1: Math.max(...hit.map((p) => p.x1)), y1: Math.max(...hit.map((p) => p.y1)), conf: Math.round(hit.reduce((s, p) => s + (Number(p.conf) || 0), 0) / hit.length) }
}

/** Por campo: de dónde salió (caja de la imagen) y con qué confianza. Un campo sin caja queda sin confianza (se muestra «sin dato de imagen»). */
export function evidenciaPorCampo(palabras, campos, nombres = Object.keys(campos ?? {})) {
  const salida = {}
  for (const k of nombres) {
    const v = campos?.[k]
    if (v === null || v === undefined || v === '' || Array.isArray(v)) continue
    // el número de la adición viene pegado al del contrato («2026021213-1»): es de la misma palabra, así que su recorte es el del contrato
    const u = k === 'adicionNumero' && campos?.contratoNumero ? ubicarValor(palabras, campos.contratoNumero) : ubicarValor(palabras, typeof v === 'number' ? String(v) : v)
    if (u) salida[k] = u
  }
  return salida
}

/**
 * Los campos del catálogo (BPIN, MGA, CUIPO, rubro, vigencia) leídos por la imagen que NO están entre los valores ya confirmados: sin nada con qué contrastarlos (o si no coinciden con ninguno) son dudosos, aunque la confianza sea alta.
 * Con el catálogo vacío, un BPIN alterado ya no pasa sin aviso. → lista de campos.
 */
export function dudososPorCatalogo(campos, catalogo) {
  const salida = []
  for (const k of CAMPOS_DE_CATALOGO) {
    const v = String(campos?.[k] ?? '').trim()
    if (!v) continue
    if (!(catalogo?.[k] ?? []).map((x) => String(x).trim()).includes(v)) salida.push(k)
  }
  return salida
}

/** El campo es dudoso si la confianza es baja (menos de `umbral`), si no se ubicó en la imagen o si lo marcó un cruce. */
export const esDudoso = (ev, advertido = false, umbral = 75) => advertido || !ev || ev.conf < umbral
