// NOVEDAD:contratos-ficha-unica — contrato y acta de inicio traen casi la misma información. Este módulo la une en UNA sola vista («vigente»), decide qué
// se guarda al cargar un acta (solo lo propio del acta) y reconstruye el acta completa al leerla. El acta manda para lo vigente.
//
// TABLA DE CAMPOS (contrato = app_contratos.ficha · acta = app_contrato_actas.datos):
//   COMUNES (los dos documentos los traen; con la novedad se guardan UNA vez, en el contrato, y el acta los verifica):
//     numeroContrato, numeroProceso, modalidad, justificacion, tipo↔tipoContratacion, objeto, nombre↔contratista, numeroDocumento↔identificacionContratista,
//     valorTotal↔valorContrato, formaPago, plazoMeses+plazoDias, cdpNumero↔cdp.numero, cdpFecha↔cdp.fecha, rubro, concepto
//   SOLO DEL CONTRATO: entidad, nit, tipoDocumento, lugarExpedicion, direccion, ciudad, telefono, correo, usuarioSecop, areaConocimiento, nucleoBasico,
//     componenteTexto, vigencia, lugarEjecucion, mensualidad, baseFraccion, obligaciones
//   SOLO DEL ACTA: numeroActa, formato, numeroContratoSecop, fechaSuscripcion, representanteLegal, interventor, anticipo, fechaInicio, fechaFin, supervisores,
//     supervisorFirma, numeroFirmaContratista, numeroFirmaSupervisor, cdp.valor, rp (numero, valor, fecha), cronograma, totalCronograma, impuestos, garantias
// Lo que se guardaba DOBLE (formato anterior, sigue leyéndose tal cual; nada se migra ni se borra): todos los COMUNES, en app_contratos.ficha y en
// app_contrato_actas.datos; además fechaInicio/fechaFin/fechaSuscripcion/anticipo viven en app_contrato_actas.datos y en las columnas fecha_inicio, fecha_fin,
// fecha_suscripcion y anticipo de app_contratos (esas cuatro columnas siguen así: las usan la vigencia de la cuenta y el primer ingreso).
// Formato nuevo del acta (solo actas cargadas con la novedad aprobada): datos sin los comunes + `diferencias` [{campo, contrato, acta}] (lo que el acta dice
// distinto del contrato: el del acta vale) + `sinDato` [campo] (lo que el acta no trae: vale el del contrato). Se reconoce porque `diferencias` es una lista.
// Propuesta para «contratos-cdp-rp»: el CDP (número, fecha, valor, rubro, concepto) y el RP pasan a tablas propias (un CDP respalda varios contratos) a las que
// apuntan el contrato y el acta; este módulo ya aísla dónde se lee cada dato.
//
// Los montos (valor del contrato, del CDP y del RP) solo entran a la vista si `montos` es true: a quien no puede ver montos no se le agrega ninguno.

const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const norm = (s) => sinAcentos(s).replace(/[^a-z0-9]+/g, ' ').trim()
const solo = (s) => sinAcentos(s).replace(/[^a-z0-9]+/g, '')
const palabras = (s) => norm(s).split(' ').filter(Boolean).sort().join(' ')
const vacio = (v) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v))
const plazoTexto = (p) => [p.meses ? `${p.meses} mes${p.meses === 1 ? '' : 'es'}` : '', p.dias ? `${p.dias} día${p.dias === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ')

const leer = (o, ruta) => ruta.split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o)
const poner = (o, ruta, v) => {
  const ks = ruta.split('.')
  let x = o
  for (const k of ks.slice(0, -1)) x = x[k] && typeof x[k] === 'object' ? x[k] : (x[k] = {})
  x[ks.at(-1)] = v
}
const quitar = (o, ruta) => {
  const ks = ruta.split('.')
  let x = o
  for (const k of ks.slice(0, -1)) {
    if (!x[k] || typeof x[k] !== 'object') return
    x = x[k]
  }
  delete x[ks.at(-1)]
}
const IGUALES = {
  texto: (x, y) => norm(x) === norm(y),
  clave: (x, y) => solo(x) === solo(y),
  num: (x, y) => Number(x) === Number(y),
  nombre: (x, y) => palabras(x) === palabras(y),
  exacto: (x, y) => String(x) === String(y),
  plazo: (x, y) => x.meses === y.meses && x.dias === y.dias,
}
/** Un campo común. `ruta` = dónde está en el acta; `ficha` = cómo se lee del contrato; `visible: false` = no sale en `campos` (solo se compara). */
const directo = (campo, etiqueta, fichaK, ruta, tipo = 'texto', extra = {}) => ({ campo, etiqueta, tipo, ficha: (f) => f?.[fichaK], acta: (a) => leer(a, ruta), poner: (a, v) => poner(a, ruta, v), quitar: (a) => quitar(a, ruta), valores: (v) => ({ [ruta]: v }), ...extra })
const plazoDe = (m, d) => {
  const meses = Number(m) || 0
  const dias = Number(d) || 0
  return meses + dias > 0 ? { meses, dias } : undefined
}
export const COMUNES = [
  directo('numeroContrato', 'Número del contrato', 'numeroContrato', 'numeroContrato', 'clave', { visible: false }),
  directo('numeroProceso', 'Número del proceso', 'numeroProceso', 'numeroProceso', 'clave'),
  directo('modalidad', 'Modalidad', 'modalidad', 'modalidad'),
  directo('justificacion', 'Justificación', 'justificacion', 'justificacion'),
  directo('tipo', 'Tipo de contratación', 'tipo', 'tipoContratacion'),
  directo('objeto', 'Objeto', 'objeto', 'objeto'),
  { ...directo('contratista', 'Nombre de la persona contratista', 'nombres', 'contratista', 'nombre', { visible: false }), ficha: (f) => `${f?.nombres ?? ''} ${f?.apellidos ?? ''}`.trim() },
  directo('numeroDocumento', 'Documento', 'numeroDocumento', 'identificacionContratista', 'clave'),
  directo('valorTotal', 'Valor del contrato', 'valorTotal', 'valorContrato', 'num', { monto: true }),
  directo('formaPago', 'Forma de pago', 'formaPago', 'formaPago'),
  {
    campo: 'plazo', etiqueta: 'Plazo', tipo: 'plazo',
    ficha: (f) => plazoDe(f?.plazoMeses, f?.plazoDias),
    acta: (a) => plazoDe(a?.plazoMeses, a?.plazoDias),
    poner: (a, v) => Object.assign(a, { plazoMeses: v.meses, plazoDias: v.dias }),
    quitar: (a) => { delete a.plazoMeses; delete a.plazoDias },
    valores: (v) => ({ plazoMeses: v.meses, plazoDias: v.dias }),
  },
  directo('cdpNumero', 'Número del CDP', 'cdpNumero', 'cdp.numero', 'clave'),
  directo('cdpFecha', 'Fecha del CDP', 'cdpFecha', 'cdp.fecha', 'exacto'),
  directo('rubro', 'Rubro', 'rubro', 'rubro', 'clave'),
  directo('concepto', 'Concepto', 'concepto', 'concepto'),
]
const texto = (c, v) => (c.tipo === 'plazo' ? plazoTexto(v) : v)

/**
 * Lo que se guarda del acta: SOLO lo propio del acta. Cada dato común sale del acta cuando el contrato ya lo tiene: si coincide, no se repite; si no coincide,
 * queda en `diferencias` (el del acta vale); si el acta no lo trae, queda en `sinDato` (vale el del contrato). Si el contrato no lo tiene, el acta lo conserva.
 * ficha = datos del contrato (con numeroContrato). No toca el objeto recibido.
 */
export function separarActa(acta, ficha) {
  const a = structuredClone(acta ?? {})
  const diferencias = []
  const sinDato = []
  for (const c of COMUNES) {
    const vf = c.ficha(ficha)
    const va = c.acta(a)
    if (vacio(va)) {
      c.quitar(a)
      if (!vacio(vf)) sinDato.push(c.campo)
    } else if (!vacio(vf)) {
      if (!IGUALES[c.tipo](vf, va)) diferencias.push({ campo: c.campo, contrato: vf, acta: va })
      c.quitar(a)
    }
  }
  return { ...a, diferencias, sinDato }
}

/** Capa de lectura: el acta COMPLETA (como se guardaba antes). El formato anterior se devuelve tal cual. → datos + `deContrato` (los datos que el acta no traía). */
export function reconstruirActa(datos, ficha) {
  if (!datos || typeof datos !== 'object' || !Array.isArray(datos.diferencias)) return datos
  const { diferencias, sinDato, ...a } = structuredClone(datos)
  const dif = new Map(diferencias.map((d) => [d.campo, d]))
  for (const c of COMUNES) {
    const d = dif.get(c.campo)
    const vf = c.ficha(ficha)
    if (d) c.poner(a, d.acta)
    else if (vacio(c.acta(a)) && !vacio(vf)) c.poner(a, vf)
  }
  return Object.defineProperty(a, 'deContrato', { value: Array.isArray(sinDato) ? [...sinDato] : [], enumerable: false })
}

/**
 * Compara los comunes del acta recién leída con el contrato: una línea por dato (para la vista previa) y lo que el contrato aporta donde el acta no trae nada.
 * → { comunes: [{ campo, etiqueta, estado: 'coincide' | 'difiere' | 'sin-dato', contrato, acta, monto }], relleno: { rutaEnElActa: valor } }
 */
export function compararComunes(ficha, acta, { montos = true } = {}) {
  const comunes = []
  const relleno = {}
  for (const c of COMUNES) {
    if (c.visible === false && c.campo !== 'contratista') continue
    const vf = c.ficha(ficha)
    const va = c.acta(acta)
    if (vacio(vf)) continue
    if (c.monto && !montos) {
      // la comparación se hace aquí, sin devolver el valor: solo coincide o difiere
      comunes.push({ campo: c.campo, etiqueta: c.etiqueta, estado: vacio(va) ? 'sin-dato' : IGUALES[c.tipo](vf, va) ? 'coincide' : 'difiere', contrato: '', acta: '', monto: true })
      continue
    }
    if (vacio(va)) {
      Object.assign(relleno, c.valores(vf))
      comunes.push({ campo: c.campo, etiqueta: c.etiqueta, estado: 'sin-dato', contrato: texto(c, vf), acta: '', monto: Boolean(c.monto) })
    } else comunes.push({ campo: c.campo, etiqueta: c.etiqueta, estado: IGUALES[c.tipo](vf, va) ? 'coincide' : 'difiere', contrato: texto(c, vf), acta: texto(c, va), monto: Boolean(c.monto) })
  }
  return { comunes, relleno }
}

/**
 * @param {{ ficha?: object, acta?: object | null, montos?: boolean }} o ficha = datos del contrato; acta = datos del acta YA completos (reconstruirActa) o null.
 * @returns {{ origen: 'acta' | 'contrato', campos: Record<string, { valor: string | number, origen: 'acta' | 'contrato' }>, diferencias: { campo: string, etiqueta: string, contrato: string | number, acta: string | number }[] }}
 */
export function mezclarContratoActa({ ficha, acta, montos = false } = {}) {
  const f = ficha && typeof ficha === 'object' ? ficha : {}
  const a = acta && typeof acta === 'object' ? acta : null
  const deContrato = new Set(a?.deContrato ?? [])
  const campos = {}
  const diferencias = []
  for (const c of COMUNES) {
    if (c.monto && !montos) continue
    const vf = c.ficha(f)
    const va = a ? c.acta(a) : undefined
    if (c.visible !== false) {
      if (a && !vacio(va)) campos[c.campo] = { valor: texto(c, va), origen: deContrato.has(c.campo) ? 'contrato' : 'acta' }
      else if (!vacio(vf)) campos[c.campo] = { valor: texto(c, vf), origen: 'contrato' }
    }
    if (a && !vacio(va) && !vacio(vf) && !IGUALES[c.tipo](vf, va)) diferencias.push({ campo: c.campo, etiqueta: c.etiqueta, contrato: texto(c, vf), acta: texto(c, va) })
  }
  if (a) {
    if (!vacio(a.rp?.numero)) campos.rpNumero = { valor: a.rp.numero, origen: 'acta' }
    if (!vacio(a.rp?.fecha)) campos.rpFecha = { valor: a.rp.fecha, origen: 'acta' }
    if (montos && Number.isSafeInteger(a.cdp?.valor)) campos.cdpValor = { valor: a.cdp.valor, origen: 'acta' }
    if (montos && Number.isSafeInteger(a.rp?.valor)) campos.rpValor = { valor: a.rp.valor, origen: 'acta' }
  }
  return { origen: a ? 'acta' : 'contrato', campos, diferencias }
}

/** Completa con lo que dice el contrato los datos comunes que el acta no trajo (sin tocar lo que sí trajo). Devuelve una copia. */
export function rellenarActa(fila, relleno) {
  const a = structuredClone(fila ?? {})
  for (const [ruta, v] of Object.entries(relleno ?? {})) {
    const actual = leer(a, ruta)
    if (vacio(actual) || (typeof actual === 'number' && actual === 0 && /^plazo/.test(ruta))) poner(a, ruta, v)
  }
  return a
}
