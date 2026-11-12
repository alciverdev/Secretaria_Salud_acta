// NOVEDAD:contratos-carga — utilidades puras para leer el «Anexo al contrato electrónico» (sin dependencias).
// Todas son seguras ante cualquier entrada (nunca lanzan) y sus expresiones regulares son lineales y con topes de longitud.
import { MUNICIPIOS_CESAR } from '../municipios.js'

export const MAX_TEXTO = 200000

// caracteres de control e invisibles (sin / literales en el archivo)
// oxlint-disable-next-line no-control-regex
const CONTROL = new RegExp('[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff\u00ad]', 'g')
const ESPACIOS = new RegExp('[\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\t\r\n]', 'g')

/** Texto limpio: NFC, sin caracteres de control ni invisibles, con los espacios raros convertidos en espacio. */
export function limpiarTexto(t) {
  return String(t ?? '')
    .normalize('NFC')
    .replace(CONTROL, '')
    .replace(ESPACIOS, ' ')
}

/** Misma longitud que el original: minúsculas y sin tildes (para buscar con expresiones y cortar el original con los mismos índices). */
export function sinAcentos(s) {
  return String(s)
    .replace(/İ/g, 'I')
    .toLowerCase()
    .replace(/[áàäâã]/g, 'a')
    .replace(/[éèëê]/g, 'e')
    .replace(/[íìïî]/g, 'i')
    .replace(/[óòöôõ]/g, 'o')
    .replace(/[úùüû]/g, 'u')
    .replace(/ñ/g, 'n')
}
export const comparable = (s) => sinAcentos(String(s ?? '')).replace(/[^a-z0-9]+/g, ' ').trim()

export const soloDigitos = (v, max = 40) => String(v ?? '').replace(/\D+/g, '').slice(0, max)

/** Cédula: solo dígitos (se acepta con puntos o espacios). */
export function normalizarCedula(v) {
  const crudo = String(v ?? '').slice(0, 60)
  return { valor: soloDigitos(crudo, 15), conPuntos: /[.\s]/.test(crudo.trim()) && /\d/.test(crudo) }
}
/** Número de contrato: solo dígitos («2026 02 1213» → «2026021213»). */
export const normalizarNumeroContrato = (v) => soloDigitos(v, 30)

const UNIDADES = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 }
/** «TREINTA MILLONES OCHOCIENTOS NOVENTA Y TRES MIL CUATROCIENTOS OCHO» → 30893408; null si no es un número en letras. */
export function palabrasANumero(texto) {
  const toks = comparable(texto).split(' ').filter(Boolean).slice(0, 40)
  if (!toks.length) return null
  let total = 0
  let actual = 0
  let vio = false
  for (const t of toks) {
    if (t === 'y' || t === 'de') continue
    if (t in UNIDADES) {
      actual += UNIDADES[t]
      vio = true
    } else if (t === 'mil') {
      total += (actual || 1) * 1000
      actual = 0
      vio = true
    } else if (t === 'millon' || t === 'millones') {
      if (actual === 0 && total > 0) total *= 1000000
      else {
        total += (actual || 1) * 1000000
        actual = 0
      }
      vio = true
    } else return null
  }
  return vio ? total + actual : null
}

/** «$30.893.408,00», «($3.861.676 M/CTE)» o «30.893.408» → { pesos, decimales } o null. Pesos enteros. */
export function dineroDetalle(texto) {
  const s = String(texto ?? '').slice(0, 400)
  const m = /\$\s{0,3}([0-9][0-9.,\s]{0,24})/.exec(s) ?? /(?:^|[^\d.,])([0-9][0-9.,]{3,24})/.exec(s)
  if (!m) return null
  let n = m[1].replace(/[\s.,]+$/g, '').replace(/\s+/g, '')
  let decimales = ''
  const d = /,(\d{1,2})$/.exec(n)
  if (d) {
    decimales = d[1]
    n = n.slice(0, d.index)
  }
  const digitos = n.replace(/[.,]/g, '')
  if (!digitos || digitos.length > 13) return null
  return { pesos: Number(digitos), decimales }
}
export const dineroAPesos = (texto) => dineroDetalle(texto)?.pesos ?? null

/** El número que va justo antes de una unidad de plazo: «(08)», «8» u «OCHO». */
function cantidadAntes(sa, fin) {
  const antes = sa.slice(Math.max(0, fin - 70), fin)
  const p = /\(\s{0,2}(\d{1,4})\s{0,2}\)\s{0,3}$/.exec(antes) ?? /(?:^|\s)(\d{1,4})\s{0,3}$/.exec(antes)
  if (p) return Number(p[1])
  const sin = antes.replace(/\(\s{0,2}\d{0,4}\s{0,2}\)\s{0,3}$/, '').trim()
  const palabras = sin.split(/\s+/).slice(-4)
  for (let i = 0; i < palabras.length; i++) {
    const n = palabrasANumero(palabras.slice(i).join(' '))
    if (n !== null) return n
  }
  return null
}
/** «OCHO (08) MESES» → { meses: 8, dias: 0 }; «CUARENTA Y CINCO (45) DÍAS» → { meses: 0, dias: 45 }; null si no se entiende. */
export function parsearPlazo(texto) {
  const sa = sinAcentos(String(texto ?? '').slice(0, 200))
  let meses = 0
  let dias = 0
  let hallado = false
  for (const m of sa.matchAll(/\b(meses|mes|dias|dia)\b/g)) {
    const n = cantidadAntes(sa, m.index)
    if (n === null || n > 1000) continue
    hallado = true
    if (m[1].startsWith('mes')) meses += n
    else dias += n
  }
  return hallado ? { meses, dias } : null
}

export const CORREO_RE = /^[^\s@,;<>()]{1,64}@[^\s@,;<>()]{1,120}\.[A-Za-z]{2,24}$/
export const correoValido = (c) => typeof c === 'string' && c.length <= 120 && CORREO_RE.test(c)
/** Correo: «a@@b.co» → «a@b.co». correo queda vacío si no es válido. */
export function limpiarCorreo(crudo) {
  const original = String(crudo ?? '').trim().slice(0, 160)
  const c = original.replace(/^[<(]+|[>).,;:]+$/g, '').replace(/@{2,}/g, '@').toLowerCase()
  const ok = correoValido(c)
  return { correo: ok ? c : '', corregido: ok && c !== original.toLowerCase(), invalido: !ok }
}

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'da', 'di', 'do', 'van', 'von', 'el'])
/** Mayúscula inicial en cada palabra (PEÑALOZA → Peñaloza); «de», «del»… quedan en minúscula si no van al inicio. */
export function titulo(s) {
  return String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((p, i) => {
      const l = p.toLocaleLowerCase('es-CO')
      if (i > 0 && PARTICULAS.has(sinAcentos(l))) return l
      return l.replace(/(^|[-'’])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('es-CO'))
    })
    .join(' ')
}

/**
 * Nombres y apellidos que vienen en una sola cadena: los DOS últimos son apellidos y el resto nombres (con dos palabras: la primera
 * es el nombre y la segunda el apellido). Siempre queda «revisar».
 */
export function separarNombre(completo) {
  const palabras = String(completo ?? '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean).slice(0, 12)
  if (!palabras.length) return { nombres: '', apellidos: '', revisar: true }
  if (palabras.length === 1) return { nombres: titulo(palabras[0]), apellidos: '', revisar: true }
  if (palabras.length === 2) return { nombres: titulo(palabras[0]), apellidos: titulo(palabras[1]), revisar: true }
  // un apellido puede llevar partículas delante («de la Cruz»)
  const inicioApellido = (fin) => {
    let ini = fin - 1
    while (ini > 0 && PARTICULAS.has(sinAcentos(palabras[ini - 1]))) ini--
    return ini
  }
  const i2 = inicioApellido(palabras.length)
  const i1 = i2 > 1 ? inicioApellido(i2) : i2
  const ini = Math.max(1, i1)
  return { nombres: titulo(palabras.slice(0, ini).join(' ')), apellidos: titulo(palabras.slice(ini).join(' ')), revisar: true }
}

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 }
/** «20» «ENERO» «2026» → «2026-01-20»; '' si no es una fecha válida. */
export function fechaDeTexto(dia, mes, anio) {
  const m = MESES[sinAcentos(String(mes ?? ''))]
  const d = Number(dia)
  const a = Number(anio)
  if (!m || !Number.isInteger(d) || !Number.isInteger(a) || a < 1990 || a > 2100) return ''
  const f = new Date(Date.UTC(a, m - 1, d))
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : ''
}
export function fechaIsoValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const f = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(f.getTime()) && f.toISOString().slice(0, 10) === s
}

const OTRAS_CIUDADES = ['Bogotá', 'Barranquilla', 'Santa Marta', 'Cartagena', 'Medellín', 'Cali', 'Bucaramanga', 'Cúcuta', 'Montería', 'Sincelejo', 'Riohacha', 'Maicao', 'Ocaña']
const CIUDADES = [...MUNICIPIOS_CESAR.map((m) => m.nombre), ...OTRAS_CIUDADES].map((n) => ({ nombre: n, c: comparable(n) }))

/** Nombre oficial de un municipio conocido («CODAZZI» → «Agustín Codazzi»); si no se conoce, el texto con mayúscula inicial. */
export function ciudadOficial(texto) {
  const c = comparable(texto)
  if (!c) return { nombre: '', conocida: false }
  const exacta = CIUDADES.find((x) => x.c === c)
  if (exacta) return { nombre: exacta.nombre, conocida: true }
  const parcial = c.length >= 4 ? CIUDADES.filter((x) => x.c.endsWith(` ${c}`) || x.c.startsWith(`${c} `)) : []
  if (parcial.length === 1) return { nombre: parcial[0].nombre, conocida: true }
  return { nombre: titulo(texto), conocida: false }
}
/** Si la dirección termina con una ciudad conocida («… #19e-77 Valledupar»), la separa. */
export function separarCiudadDeDireccion(dir) {
  const d = String(dir ?? '').trim().replace(/\s+/g, ' ').slice(0, 250)
  const sa = comparable(d)
  const hit = CIUDADES.filter((x) => sa === x.c || sa.endsWith(` ${x.c}`)).sort((a, b) => b.c.length - a.c.length)[0]
  if (!hit) return { direccion: d, ciudad: '' }
  const pal = d.split(' ')
  const base = pal.slice(0, Math.max(0, pal.length - hit.nombre.split(' ').length)).join(' ').replace(/[\s,.\-–]+$/g, '')
  return { direccion: base, ciudad: hit.nombre }
}

const siglaDe = (t) => comparable(t).split(' ').filter((w) => w && !PARTICULAS.has(w)).map((w) => w[0]).join('')
/** Componente existente que corresponde al texto del objeto («SALUD AMBIENTAL»): por nombre o por sigla; null si no hay uno solo. */
export function resolverComponente(texto, lista) {
  const t = comparable(texto).replace(/^(?:el |la )?(?:componente|dimension) (?:de |del )?/, '')
  if (!t || !Array.isArray(lista)) return null
  const activos = lista.filter((c) => c && c.activo !== false)
  const igual = activos.filter((c) => comparable(c.nombre) === t || comparable(c.sigla) === t || (t.includes(' ') && comparable(c.sigla) === siglaDe(t)))
  if (igual.length === 1) return igual[0]
  if (igual.length > 1) return null
  const contiene = activos.filter((c) => {
    const n = comparable(c.nombre)
    return n.length >= 4 && (n.includes(t) || t.includes(n))
  })
  return contiene.length === 1 ? contiene[0] : null
}
