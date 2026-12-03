// NOVEDAD:actas-corrector-ortografico — corrector de ortografía propio y local (diccionario de español de Colombia, formato
// Hunspell). Nada de lo que se escribe sale del equipo. No corrige solo: señala la palabra y propone; la persona decide.
// Límite conocido: no ve errores de sentido entre dos palabras que sí existen («esta» / «está»).

const VOCALES = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'úü', n: 'ñ' }
const SIN_TILDE = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', ñ: 'n' }
const LETRAS = 'abcdefghijklmnopqrstuvwxyzáéíóúüñ'
// confusiones habituales al escribir en español
const CONFUSIONES = [['b', 'v'], ['v', 'b'], ['s', 'c'], ['c', 's'], ['s', 'z'], ['z', 's'], ['c', 'z'], ['z', 'c'], ['g', 'j'], ['j', 'g'], ['ll', 'y'], ['y', 'll'], ['r', 'rr'], ['rr', 'r'], ['', 'h'], ['h', ''], ['s', 'x'], ['x', 'cc'], ['cc', 'c'], ['c', 'cc'], ['m', 'n'], ['n', 'm'], ['q', 'k'], ['k', 'qu']]

function reglas(aff) {
  const sufijos = new Map()
  const prefijos = []
  const repes = []
  const cruza = new Map()
  for (const linea of aff.split(/\r?\n/)) {
    const p = linea.trim().split(/\s+/)
    if (p[0] === 'REP' && p.length === 3) repes.push([p[1], p[2]])
    if (p[0] !== 'SFX' && p[0] !== 'PFX') continue
    if (p.length === 4 && /^[YN]$/.test(p[2])) {
      cruza.set(p[0] + p[1], p[2] === 'Y')
      continue
    }
    const [tipo, bandera, quita, pone, condicion = '.'] = p
    const [anade, sigue = ''] = pone.split('/')
    const r = {
      bandera,
      quita: quita === '0' ? '' : quita,
      anade: anade === '0' ? '' : anade,
      sigue,
      cruza: cruza.get(tipo + bandera) ?? false,
      condicion: condicion === '.' ? null : new RegExp(tipo === 'SFX' ? `(?:${condicion})$` : `^(?:${condicion})`),
    }
    if (tipo === 'PFX') prefijos.push(r)
    else sufijos.set(r.anade, [...(sufijos.get(r.anade) ?? []), r])
  }
  return { sufijos, prefijos, repes }
}

/** Crea el corrector con el texto de los archivos .aff y .dic y, opcionalmente, palabras propias (municipios, siglas…). */
export function crearCorrector(aff, dic, extras = []) {
  const { sufijos, prefijos, repes } = reglas(aff)
  const palabras = new Map()
  const guardar = (w, banderas) => palabras.set(w, (palabras.get(w) ?? '') + banderas)
  for (const linea of dic.split(/\r?\n/).slice(1)) {
    const [w, banderas = ''] = linea.split(/\s/)[0].split('/')
    if (w) guardar(w, banderas)
  }
  for (const w of extras) guardar(w, '')
  const largoMax = Math.max(0, ...[...sufijos.keys()].map((k) => k.length))
  const tiene = (w, bandera) => palabras.get(w)?.includes(bandera) ?? false

  /** Las formas de las que `w` puede salir quitando un sufijo: { raiz, regla }. */
  function sinSufijo(w) {
    const r = []
    for (let n = 0; n <= Math.min(largoMax, w.length); n++) {
      for (const s of sufijos.get(w.slice(w.length - n)) ?? []) {
        const raiz = w.slice(0, w.length - n) + s.quita
        if (raiz && (!s.condicion || s.condicion.test(raiz))) r.push({ raiz, regla: s })
      }
    }
    return r
  }

  function conSufijos(w, prefijo) {
    const vale = (raiz, bandera) => tiene(raiz, bandera) && (!prefijo || tiene(raiz, prefijo.bandera))
    for (const { raiz, regla } of sinSufijo(w)) {
      if (prefijo && !regla.cruza) continue
      if (vale(raiz, regla.bandera)) return true
      for (const dentro of sinSufijo(raiz)) if (dentro.regla.sigue.includes(regla.bandera) && vale(dentro.raiz, dentro.regla.bandera)) return true
    }
    return false
  }

  const memoria = new Map()
  function exacta(w) {
    let r = memoria.get(w)
    if (r !== undefined) return r
    r = palabras.has(w) || conSufijos(w)
    for (const p of r ? [] : prefijos) {
      if (!w.startsWith(p.anade)) continue
      const raiz = p.quita + w.slice(p.anade.length)
      if (!raiz || (p.condicion && !p.condicion.test(raiz))) continue
      if (tiene(raiz, p.bandera) || (p.cruza && conSufijos(raiz, p))) {
        r = true
        break
      }
    }
    if (memoria.size > 50000) memoria.clear()
    memoria.set(w, r)
    return r
  }

  const titulo = (w) => w.charAt(0).toUpperCase() + w.slice(1)
  /** ¿Está bien escrita? Acepta mayúscula inicial y todo en mayúsculas; un nombre propio en minúscula no. */
  function correcta(w) {
    if (exacta(w)) return true
    const min = w.toLocaleLowerCase('es')
    if (w === titulo(min)) return exacta(min)
    if (w === w.toLocaleUpperCase('es')) return exacta(min) || exacta(titulo(min))
    return false
  }

  const cambios = (w, de, a) => {
    const r = []
    if (!de) for (let i = 0; i <= w.length; i++) r.push(w.slice(0, i) + a + w.slice(i))
    else for (let i = w.indexOf(de); i >= 0; i = w.indexOf(de, i + 1)) r.push(w.slice(0, i) + a + w.slice(i + de.length))
    return r
  }
  const tildes = (w) => {
    const r = [w]
    for (let i = 0; i < w.length; i++) {
      for (const c of VOCALES[w[i]] ?? SIN_TILDE[w[i]] ?? '') r.push(w.slice(0, i) + c + w.slice(i + 1))
    }
    return r
  }
  const unaLetra = (w) => {
    const r = []
    for (let i = 0; i < w.length; i++) {
      r.push(w.slice(0, i) + w.slice(i + 1))
      if (i < w.length - 1) r.push(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2))
      for (const c of LETRAS) r.push(w.slice(0, i) + c + w.slice(i + 1))
    }
    for (let i = 0; i <= w.length; i++) for (const c of LETRAS) r.push(w.slice(0, i) + c + w.slice(i))
    return r
  }

  /** Hasta `max` propuestas, de la más probable a la menos, con las mayúsculas de lo que se escribió. */
  function sugerencias(w, max = 3) {
    const min = w.toLocaleLowerCase('es')
    const halladas = new Set()
    const probar = (c) => {
      if (halladas.size >= max || !c || c === min) return
      if (exacta(c)) halladas.add(c)
      else if (exacta(titulo(c))) halladas.add(titulo(c))
    }
    tildes(min).forEach(probar)
    const confundidas = [...repes, ...CONFUSIONES].flatMap(([de, a]) => cambios(min, de, a))
    confundidas.forEach(probar)
    for (const c of confundidas) {
      if (halladas.size >= max) break
      tildes(c).forEach(probar)
    }
    if (halladas.size < max) {
      const cerca = unaLetra(min)
      cerca.forEach(probar)
      if (!halladas.size) for (const c of cerca) tildes(c).forEach(probar)
    }
    // dos palabras pegadas: «dela» → «de la»
    for (let i = 2; !halladas.size && i <= min.length - 2; i++) if (exacta(min.slice(0, i)) && exacta(min.slice(i))) halladas.add(`${min.slice(0, i)} ${min.slice(i)}`)
    const mayus = w.length > 1 && w === w.toLocaleUpperCase('es')
    const inicial = w === titulo(min)
    return [...halladas].map((s) => (mayus ? s.toLocaleUpperCase('es') : inicial ? titulo(s) : s))
  }

  /**
   * Los errores de un texto: [{ palabra, inicio, sugerencias }]. Con `escribiendo` (posición del cursor) no se juzga la
   * palabra que aún se está escribiendo. No se revisan correos, enlaces, códigos con números, siglas cortas ni nombres
   * propios (mayúscula en medio de la frase), salvo que solo les falte la tilde.
   */
  function revisar(texto, { escribiendo = -1, ignoradas = new Set(), max = 5, propuestas: cuantas = 3 } = {}) {
    const limpio = String(texto).replace(/\S*(?:@|:\/\/|www\.)\S*/g, (m) => ' '.repeat(m.length))
    const todoMayus = limpio === limpio.toLocaleUpperCase('es') && /\s/.test(limpio.trim())
    const errores = []
    for (const m of limpio.matchAll(/[\p{L}\p{M}\d_]+/gu)) {
      if (errores.length >= max) break
      const palabra = m[0]
      const inicio = m.index
      if (palabra.length < 2 || /[\d_]/.test(palabra) || inicio + palabra.length === escribiendo) continue
      if (ignoradas.has(palabra.toLocaleLowerCase('es')) || correcta(palabra.normalize('NFC'))) continue
      const mayus = palabra === palabra.toLocaleUpperCase('es')
      if (mayus && (palabra.length <= (todoMayus ? 3 : 5))) continue
      const propio = !mayus && /^\p{Lu}/u.test(palabra) && !/(^|[.!?:\n])\s*$/.test(limpio.slice(0, inicio))
      let propuestas = sugerencias(palabra, cuantas)
      if (propio) {
        const plano = (s) => s.toLocaleLowerCase('es').replace(/[áéíóúü]/g, (c) => SIN_TILDE[c])
        propuestas = propuestas.filter((s) => plano(s) === plano(palabra))
        if (!propuestas.length) continue
      }
      errores.push({ palabra, inicio, sugerencias: propuestas })
    }
    return errores
  }

  return { correcta, sugerencias, revisar }
}
