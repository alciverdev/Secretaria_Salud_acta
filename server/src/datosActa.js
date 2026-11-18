import { novedadAprobada } from '../../shared/control.js'
import { camposIdentificacion } from '../../shared/formularios/index.js'
import { readContent } from './store.js'

// NOVEDAD:actas-datos-validados — al GUARDAR solo se rechaza lo peligroso o desmesurado (claves __proto__/constructor/prototype, firmas con
// dirección web, textos enormes); todo lo demás se guarda TAL CUAL. Al LEER, los listados, el PDF y el correo toleran datos mal formados
// (los muestran vacíos) sin escribirlos de vuelta. Sin la novedad aprobada nada de esto se usa: el servidor guarda y lee como antes.
export const NOVEDAD_DATOS = 'actas-datos-validados'
export const datosValidados = async () => novedadAprobada(await readContent(), NOVEDAD_DATOS)

const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype'])
export const MAX_TEXTO = 100000
export const MAX_CELDA = 10000
const MAX_PROFUNDIDAD = 40

// las claves que lee nombreDe y el correo: siempre texto
const CLAVES_TEXTO = ['nombreComercial', 'nombre', 'establecimiento', 'razonSocial', 'propietario', 'placa', 'correo', 'ciudad', 'municipio']
const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const esEscalar = (v) => v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))
const esImagen = (f) => typeof f === 'string' && f.startsWith('data:image')

/** Texto de cualquier valor sin lanzar nunca: lo que no es texto, número ni sí/no queda vacío. */
export function textoSeguro(v) {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

/**
 * Para GUARDAR: devuelve el mensaje (en español) de lo que no se puede guardar, o null. Nunca modifica nada: lo que pasa se guarda tal cual.
 * Se rechaza: claves __proto__/constructor/prototype a cualquier nivel, firmas que no sean una imagen (por ejemplo una dirección web: el
 * navegador de quien abra el acta la pediría), textos de más de 100 000 caracteres (10 000 en las celdas de una tabla) y datos con demasiados niveles.
 */
export function problemaDeDatos(datos) {
  let problema = null
  const ver = (v, donde, prof, celda) => {
    if (problema) return
    if (prof > MAX_PROFUNDIDAD) {
      problema = `«${donde}» tiene demasiados niveles.`
    } else if (typeof v === 'string') {
      const tope = celda ? MAX_CELDA : MAX_TEXTO
      if (v.length > tope) problema = `«${donde}» es demasiado largo (máximo ${tope} caracteres).`
    } else if (Array.isArray(v)) {
      for (const x of v) ver(x, donde, prof + 1, celda || esObjeto(x))
    } else if (esObjeto(v)) {
      for (const k of Object.keys(v)) {
        if (PROHIBIDAS.has(k)) {
          problema = `«${donde}» trae un nombre de campo que no se permite.`
          return
        }
        if (k === 'firma' && v[k] != null && v[k] !== '') {
          if (!esImagen(v[k])) {
            problema = 'Una firma del acta no es una imagen hecha en la app (no se admiten direcciones web). Vuelve a firmar.'
            return
          }
          continue // el tamaño de las firmas lo cuida el tope del acta entera y la revisión de la imagen
        }
        ver(v[k], k === 'firmas' || prof > 0 ? donde : k, prof + 1, celda)
      }
    }
  }
  ver(datos, 'datos', 0, false)
  return problema
}

/**
 * NOVEDAD:seguridad-ronda-1 — textos que ya estaban guardados y se conservan sin cambios (los de más de 1 500 caracteres y las imágenes): no se vuelven a medir al guardar o finalizar
 * (política de compatibilidad: un borrador anterior con un texto largo o una firma grande se sigue pudiendo corregir y finalizar; solo se valida lo nuevo o reemplazado).
 */
export function valoresHeredados(previo, prof = 0, set = new Set(), ruta = '') {
  if (prof > MAX_PROFUNDIDAD) return set
  if (typeof previo === 'string') {
    if (previo.length > 1500 || /^data:image[/]/i.test(previo)) set.add(`${ruta}${previo}`) // la excepción es POR UBICACIÓN (campo, fila y celda), no por contenido: copiar un texto antiguo a otro sitio sí se mide
  } else if (Array.isArray(previo)) previo.forEach((x, i) => valoresHeredados(x, prof + 1, set, `${ruta}/${i}`))
  else if (esObjeto(previo)) for (const k of Object.keys(previo)) if (!PROHIBIDAS.has(k)) valoresHeredados(previo[k], prof + 1, set, `${ruta}/${k}`)
  return set
}

/** Los campos que declara el formato: id → tipo («tabla», «casillas», texto…). */
const camposDe = (def) => tiposDeclarados(def)

/**
 * NOVEDAD:seguridad-ronda-1 — tope de longitud de cada texto libre del acta (también sin «actas-datos-validados»): un texto larguísimo sin espacios hace que el PDF haga cuentas
 * desmesuradas. Devuelve el aviso (en español) o null; nunca modifica nada. Las firmas (imágenes) las cuida analizarFirmas.
 * Con la definición del formulario (`def`) cada valor se mide según el FORMATO REAL: solo las columnas de un campo de tabla del formato tienen el máximo de celda (2 000); la imagen de
 * firma solo se exceptúa en el campo «firma» de quien firma (datos.firmas); todo lo demás es texto (5 000), una imagen en un campo de texto incluida. Sin `def`, por la forma del JSON como antes.
 * `heredadas`: valores que ya estaban guardados y se conservan sin cambios (ver valoresHeredados).
 */
export function problemaDeTextoLargo(datos, { texto = 5000, celda = 2000, def = null, heredadas = null } = {}) {
  let problema = null
  const marcar = (donde, tope) => {
    problema ??= `«${donde}» es demasiado largo (máximo ${tope} caracteres).`
  }
  const medir = (v, donde, tope, ruta) => {
    if (typeof v === 'string' && v.length > tope && !heredadas?.has(`${ruta}${v}`)) marcar(donde, tope)
  }
  const caminar = (v, donde, tope, prof, ruta) => {
    if (problema || prof > MAX_PROFUNDIDAD) return
    if (typeof v === 'string') medir(v, donde, tope, ruta)
    else if (Array.isArray(v)) v.forEach((x, i) => caminar(x, donde, tope, prof + 1, `${ruta}/${i}`))
    else if (esObjeto(v)) for (const k of Object.keys(v)) if (!PROHIBIDAS.has(k)) caminar(v[k], donde, tope, prof + 1, `${ruta}/${k}`)
  }
  if (!def) {
    // sin la definición: por la forma del JSON (como antes)
    const ver = (v, donde, prof, enCelda, ruta) => {
      if (problema || prof > MAX_PROFUNDIDAD) return
      if (typeof v === 'string') {
        if (!/^data:image[/]/i.test(v)) medir(v, donde, enCelda ? celda : texto, ruta)
      } else if (Array.isArray(v)) v.forEach((x, i) => ver(x, donde, prof + 1, enCelda || esObjeto(x), `${ruta}/${i}`))
      else if (esObjeto(v)) for (const k of Object.keys(v)) if (!PROHIBIDAS.has(k)) ver(v[k], prof > 0 ? donde : k, prof + 1, enCelda, `${ruta}/${k}`)
    }
    ver(datos, 'datos', 0, false, '')
    return problema
  }
  const tipos = camposDe(def)
  if (!esObjeto(datos)) return null
  for (const k of Object.keys(datos)) {
    if (problema) break
    if (PROHIBIDAS.has(k)) continue
    const v = datos[k]
    if (k === 'firmas' && esObjeto(v)) {
      for (const g of Object.keys(v)) (Array.isArray(v[g]) ? v[g] : []).forEach((persona, i) => {
        const r = `/${k}/${g}/${i}`
        if (!esObjeto(persona)) caminar(persona, 'firmas', texto, 1, r)
        else for (const c of Object.keys(persona)) if (c !== 'firma' && !PROHIBIDAS.has(c)) caminar(persona[c], 'firmas', texto, 2, `${r}/${c}`) // «firma» es la imagen: la mide analizarFirmas
      })
    } else if (tipos.get(k) === 'tabla' && Array.isArray(v)) {
      v.forEach((fila, i) => {
        if (esObjeto(fila)) for (const c of Object.keys(fila)) if (!PROHIBIDAS.has(c)) caminar(fila[c], k, celda, 2, `/${k}/${i}/${c}`)
        else caminar(fila, k, celda, 1, `/${k}/${i}`)
      })
    } else caminar(v, k, texto, 1, `/${k}`)
  }
  return problema
}

/**
 * NOVEDAD:seguridad-ronda-1 — copia SOLO PARA EL PDF: las palabras larguísimas sin espacios se parten (con un espacio) para que el PDF no se trabe. Nunca se guarda.
 * Con la definición del formulario (`def`), la única cadena que no se corta es la imagen de la firma de quien firma (datos.firmas[grupo][i].firma); todo lo demás es texto y se corta, igual
 * que se mide al guardarlo. Sin `def`, como antes (no se cortan las cadenas «data:»).
 */
export function conPalabrasCortas(valor, cortar, def = null, prof = 0, enFirma = false) {
  if (typeof valor === 'string') return enFirma || (!def && /^data:/i.test(valor)) ? valor : cortar(valor)
  if (prof > MAX_PROFUNDIDAD || valor === null || typeof valor !== 'object') return valor
  if (Array.isArray(valor)) return valor.map((x) => conPalabrasCortas(x, cortar, def, prof + 1, enFirma))
  const r = {}
  for (const k of Object.keys(valor)) {
    if (PROHIBIDAS.has(k)) continue
    // dentro de datos.firmas: datos.firmas → grupo → lista → persona → «firma» es la imagen (la única que se conserva tal cual)
    const hijoFirmas = def && prof === 0 && k === 'firmas'
    r[k] = hijoFirmas ? cortarFirmas(valor[k], cortar, def) : conPalabrasCortas(valor[k], cortar, def, prof + 1, false)
  }
  return r
}
function cortarFirmas(firmas, cortar, def) {
  if (!esObjeto(firmas)) return conPalabrasCortas(firmas, cortar, def, 1)
  const r = {}
  for (const g of Object.keys(firmas)) {
    if (PROHIBIDAS.has(g)) continue
    r[g] = Array.isArray(firmas[g])
      ? firmas[g].map((p) => (esObjeto(p) ? Object.fromEntries(Object.keys(p).filter((c) => !PROHIBIDAS.has(c)).map((c) => [c, conPalabrasCortas(p[c], cortar, def, 3, c === 'firma')])) : conPalabrasCortas(p, cortar, def, 2)))
      : conPalabrasCortas(firmas[g], cortar, def, 2)
  }
  return r
}

/** Para ABRIR: exactamente lo guardado, salvo que se quitan las firmas con dirección web (el navegador la pediría). */
export function sinFirmasExternas(valor, prof = 0) {
  if (prof > MAX_PROFUNDIDAD || valor === null || typeof valor !== 'object') return valor
  if (Array.isArray(valor)) return valor.map((x) => sinFirmasExternas(x, prof + 1))
  const r = {}
  for (const k of Object.keys(valor)) {
    if (PROHIBIDAS.has(k)) continue
    if (k === 'firma' && valor[k] != null && valor[k] !== '' && !esImagen(valor[k])) continue
    r[k] = sinFirmasExternas(valor[k], prof + 1)
  }
  return r
}

function tiposDeclarados(def) {
  const tipos = new Map()
  try {
    for (const c of camposIdentificacion(def)) tipos.set(c.id, c.tipo)
  } catch {
    // los formatos de la versión anterior no declaran su identificación
  }
  for (const s of def?.secciones ?? []) for (const c of s.campos ?? []) tipos.set(c.id, c.tipo)
  return tipos
}

const comoTexto = (v) => {
  if (esEscalar(v)) return v
  try {
    return JSON.stringify(v) ?? ''
  } catch {
    return ''
  }
}

/**
 * Copia SOLO PARA LEER (PDF, correo, listados): cada valor mal tipado queda como texto o vacío para que nada lance un error.
 * Nunca se guarda ni se devuelve a la pantalla: lo guardado no cambia.
 */
export function vistaSegura(def, datos) {
  if (!esObjeto(datos)) return {}
  const tipos = tiposDeclarados(def)
  const plano = (o) => (esObjeto(o) ? Object.fromEntries(Object.keys(o).filter((k) => !PROHIBIDAS.has(k)).map((k) => [k, comoTexto(o[k])])) : {})
  const limpio = {}
  for (const k of Object.keys(datos)) {
    if (PROHIBIDAS.has(k)) continue
    const v = datos[k]
    const tipo = tipos.get(k)
    if (k === 'firmas') {
      limpio.firmas = {}
      if (esObjeto(v))
        for (const g of Object.keys(v)) {
          if (PROHIBIDAS.has(g)) continue
          limpio.firmas[g] = (Array.isArray(v[g]) ? v[g] : []).map((p) => {
            const x = plano(p)
            if (esObjeto(p) && esImagen(p.firma)) x.firma = p.firma
            else delete x.firma
            return x
          })
        }
    } else if (k === 'respuestas') {
      limpio.respuestas = {}
      if (esObjeto(v)) for (const c of Object.keys(v)) if (!PROHIBIDAS.has(c)) limpio.respuestas[c] = plano(v[c])
    } else if (tipo === 'tabla') limpio[k] = Array.isArray(v) ? v.map(plano) : []
    else if (tipo === 'casillas') limpio[k] = Array.isArray(v) ? v.map(comoTexto) : comoTexto(v)
    else limpio[k] = tipo || CLAVES_TEXTO.includes(k) ? comoTexto(v) : v
  }
  return limpio
}

/** ¿El error es de tipo o forma de los datos (algo que no es texto, lista u objeto como se esperaba)? Los demás (base de datos, red, HttpError) siguen su camino. */
export const esErrorDeForma = (err) => err instanceof TypeError || err instanceof RangeError
