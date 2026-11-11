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
