import { Router } from 'express'
import { novedadAprobada } from '../../../shared/control.js'
import * as V2 from '../../../shared/formularios/index.js'
import * as V1 from '../../../shared/formularios/v1/index.js'
import { CORREO_OK } from '../../../shared/identidad.js'
import { MAX_DESTINATARIOS, motivoInvalido, separarDirecciones, sinRepetidas } from '../../../shared/destinatarios.js'
import { tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { enviarCorreo } from '../correo.js'
import { NOMBRES_MUNICIPIOS } from '../../../shared/municipios.js'
import { actaPorId, borrarBorrador, componentePorId, listarComponentes, listarSubcomponentes, crearActa, crearAviso, crearVisita, estaDeBaja, finalizarActa, guardarDatosActa, listarActas, listarEvidencias, listarUsuarios, ponerVisitaActa, registrarEnvio, visitaPorId } from '../datos.js'
import { tokenBaja } from './legal.js'
import { requireModulo, requireNovedad, requireUso } from '../guardNovedad.js'
import { pdfActa as pdfV2 } from '../pdf/actas.js'
import { pdfActa as pdfV1 } from '../pdf/v1.js'
import { HttpError, hasDevKey, rateLimit } from '../security.js'
import { readContent } from '../store.js'
import { datosDe, faltaPerfil, firmaDe, perfilCompletoActivo } from './perfil.js'
import { analizarFirmas, imagenesDeDatosSanas, presupuestoPdf } from '../imagenes.js'
import { FIRMA_LADO_MAX, FIRMAS_MAX_POR_ACTA, FIRMAS_PIXELES_MAX, TEXTO_MAX, CELDA_MAX, cortarPalabras, rondaEfectiva as rondaActiva, siRondaEfectiva as siRonda } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { conPalabrasCortas, datosValidados, esErrorDeForma, problemaDeDatos, problemaDeTextoLargo, sinFirmasExternas, textoSeguro, valoresHeredados, vistaSegura } from '../datosActa.js'
import { sumarIntento, verIntento } from '../intentos.js'
import { alcance, equipoActivo, subsDe, veActa } from '../acceso.js'
import { conceptoDeActa } from '../conceptoActa.js' // NOVEDAD:filtro-por-concepto
import { formatosDeSub, formatosDelComponente } from '../../../shared/subcomponentes.js'

// Actas digitales (novedad «actas-digitales»): llenar los formatos de documents/, finalizarlos con el número SSD-SIGLA-AÑO-# del componente
// de quien la hace (consecutivo compartido por el componente), exportar el PDF igual al formato oficial y enviarlo por correo
// desde el correo institucional (el configurado en el modo desarrollador).
// Con «Todos los formatos de actas» aprobada (o con la clave del desarrollador) se usan los 22 formatos (V2); si no, la versión
// aprobada de «Actas digitales» (V1: diligencia IVC e inspección de preparación de alimentos), tal cual se aprobó.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('actas-digitales'), requireModulo('actas'), requireAuth, requireIdentidad, requireUso('actas.usar'))

const esAdmin = (u) => tiene(u, 'usuarios.admin')
// sin «Equipo por subcomponente»: «Ver actas de todos» ve todas (como se aprobó)
const veTodasGlobal = async (req) => tiene(req.user, 'actas.todas') && (hasDevKey(req) || novedadAprobada(await readContent(), 'actas-ver-todas'))
/** «Equipo por subcomponente»: los subcomponentes de la persona con los formatos que tiene cada uno. */
async function misSubcomponentes(req, ambiental = false, muestras = false) {
  const ids = subsDe(req.user)
  const todos = await listarSubcomponentes()
  // «Formatos por componente»: dentro de los formatos que tiene su componente
  const porComp = hasDevKey(req) || novedadAprobada(await readContent(), 'formatos-por-componente')
  const comps = porComp ? await listarComponentes() : []
  const opcional = ambiental && (hasDevKey(req) || novedadAprobada(await readContent(), 'acta-general-opcional')) // NOVEDAD:acta-general-opcional
  const delComp = (s) => (porComp ? formatosDelComponente(comps.find((c) => c.id === s.componenteId), ambiental, muestras) : null)
  return ids.map((id) => todos.find((s) => s.id === id && s.activo)).filter(Boolean).map((s) => ({ id: s.id, nombre: s.nombre, principal: s.id === req.user.subcomponenteId, formatos: formatosDeSub(s, ambiental, muestras, opcional).filter((f) => !delComp(s) || delComp(s).includes(f)) }))
}
/** Máximo de actas que cada persona envía por correo en un día. */
export const ENVIOS_POR_DIA = 40
const diaCO = (f = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(f)
const anioCO = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date()))
// NOVEDAD:actas-datos-validados — `tol`: un dato mal tipado cuenta como vacío en vez de lanzar un error
const nombreV1 = (datos, tol = false) => (tol ? textoSeguro(datos.nombreComercial) || textoSeguro(datos.establecimiento) || textoSeguro(datos.razonSocial) : datos.nombreComercial || datos.establecimiento || datos.razonSocial || '')

/** Asunto y texto del correo del acta (y el pie de privacidad, que se pone después de la baja o sin ella). */
function cuerpoCorreo(req, v, def, a, c) {
  let asunto
  let texto
  if (!v.nueva) {
    const establecimiento = nombreV1(a.datos) || 'el establecimiento'
    asunto = `Acta ${a.numero} — Secretaría de Salud Departamental del Cesar`
    texto = `Señores ${establecimiento}:\n\nAdjuntamos el acta ${a.numero} (${def.titulo.toLowerCase()}) correspondiente a la visita realizada por la Secretaría de Salud Departamental del Cesar.\n\nFuncionario: ${req.user.nombre}\n\nEste es un correo automático; si tiene preguntas, comuníquese con la Secretaría de Salud.`
  } else {
    const establecimiento = V2.nombreDe(def, a.datos) || 'el establecimiento'
    const ficha = def.grupo === 'fichas'
    asunto = `${ficha ? 'Documento' : 'Acta'} ${a.numero} — Secretaría de Salud Departamental del Cesar`
    texto = `Señores ${establecimiento}:\n\nAdjuntamos ${ficha ? 'el documento' : 'el acta'} ${a.numero} (${def.corto.toLowerCase()}) de la Secretaría de Salud Departamental del Cesar.\n\nFuncionario: ${req.user.nombre}\n\nEste es un correo automático; si tiene preguntas, comuníquese con la Secretaría de Salud.`
  }
  const web = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`
  const privacidad = hasDevKey(req) || novedadAprobada(c, 'legal-privacidad')
    ? `\n\n—\nTratamiento de datos personales: la Secretaría de Salud Departamental del Cesar trata los datos de este documento para ejercer sus funciones de inspección, vigilancia y control sanitario (Ley 1581 de 2012). Conozca sus derechos y cómo ejercerlos: ${web}/#/privacidad`
    : ''
  return { asunto, texto, pie: { web, privacidad } }
}

// NOVEDAD:acta-correo-varios — la lista de destinatarios (cadena separada por comas, como la guarda el Historial, o lista), validada una por una
function destinatariosDe(body, respaldo) {
  const crudo = body?.para
  const piezas = Array.isArray(crudo) ? crudo.flatMap((x) => (typeof x === 'string' ? separarDirecciones(x) : [String(x)])) : separarDirecciones(crudo || respaldo || '')
  if (Array.isArray(crudo) && crudo.some((x) => typeof x !== 'string')) throw new HttpError(400, 'Las direcciones deben ser texto.', { code: 'CORREO_INVALIDO' })
  if (!piezas.length) throw new HttpError(400, 'Escribe al menos un correo para el establecimiento.', { code: 'CORREO_INVALIDO' })
  const malas = piezas.map((d) => [d, motivoInvalido(d)]).filter(([, m]) => m)
  if (malas.length) {
    const ver = (d) => d.replace(/[\r\n]+/g, ' ').slice(0, 60)
    throw new HttpError(400, `Corrige estas direcciones: ${malas.map(([d, m]) => `«${ver(d)}» (${m.replace(/\.$/, '')})`).join('; ')}.`, { code: 'CORREO_INVALIDO' })
  }
  const lista = sinRepetidas(piezas)
  if (lista.length > MAX_DESTINATARIOS) throw new HttpError(400, `Como máximo ${MAX_DESTINATARIOS} destinatarios por envío; escribiste ${lista.length}. Quita ${lista.length - MAX_DESTINATARIOS} o haz otro envío.`, { code: 'DEMASIADOS_CORREOS' })
  return lista
}

// NOVEDAD:acta-correo-varios — un correo por destinatario con el mismo PDF (cada uno con su enlace de baja y sin ver a los demás)
async function enviarAVarios(req, res, a, c, claveEnvios, llevaHoy, original = a) {
  const lista = destinatariosDe(req.body, original.datos.correo) // NOVEDAD:seguridad-ronda-1: los destinatarios salen del dato ORIGINAL (la copia con palabras partidas es solo para el PDF y el cuerpo)
  const pideAceptacion = hasDevKey(req) || novedadAprobada(c, 'correo-acepta-baja')
  if (pideAceptacion && req.body?.acepta !== true) throw new HttpError(400, 'Confirma que quien atiende la visita aceptó recibir el acta por correo.', { code: 'SIN_ACEPTACION' })
  // sin repetir envíos: quien ya consta como enviado hoy en esta acta (p. ej. tras un envío parcial) se devuelve como «ya enviado»
  const yaHoy = new Set()
  for (const e of a.envios ?? []) {
    const filas = Array.isArray(e.detalle) ? e.detalle : separarDirecciones(e.para).map((p) => ({ para: p, en: e.en }))
    for (const f of filas) if (f?.en && diaCO(new Date(f.en)) === diaCO()) yaHoy.add(String(f.para).toLowerCase())
  }
  const quedan = ENVIOS_POR_DIA - llevaHoy
  const porEnviar = lista.filter((d) => !yaHoy.has(d)).length
  if (porEnviar > quedan) throw new HttpError(429, `Hoy solo te quedan ${quedan} correos de los ${ENVIOS_POR_DIA} que cada persona puede enviar, y este envío es a ${porEnviar} destinatarios. Quita ${porEnviar - quedan} o sigue mañana; si es urgente, entrega el acta impresa.`, { code: 'TOPE_ENVIOS' })
  const v = await version(req)
  const def = formatoDe(v, a)
  // NOVEDAD:seguridad-ronda-1: el PDF se genera UNA vez y solo si algún destinatario lo necesita (si todos ya constan como enviados o pidieron la baja no se genera), con el mismo presupuesto de 60 por hora que la descarga
  const ronda = await rondaActiva(req)
  let pdf = null
  const pdfListo = async () => {
    if (!pdf) {
      if (ronda) await cobrarPdf(req, res)
      pdf = await v.pdf(a)
    }
    return pdf
  }
  if (!ronda) await pdfListo()
  const { asunto, texto: base, pie } = cuerpoCorreo(req, v, def, a, c)
  const resultados = []
  const enviados = []
  let copiaDada = false
  for (const para of lista) {
    if (pideAceptacion && (await estaDeBaja(para))) {
      resultados.push({ para, estado: 'omitido', motivo: 'Pidió no recibir más correos de la Secretaría. Entrégale el acta impresa.' })
      continue
    }
    if (yaHoy.has(para)) {
      resultados.push({ para, estado: 'ya-enviado', motivo: 'Ya se le envió hoy esta acta.' })
      continue
    }
    let texto = base + pie.privacidad
    let encabezados
    if (pideAceptacion) {
      const t = tokenBaja(para)
      texto += `\n\nSi no desea recibir más correos de la Secretaría en esta dirección, use este enlace (un clic): ${pie.web}/#/baja?t=${t}`
      encabezados = { 'List-Unsubscribe': `<${pie.web}/api/legal/baja?t=${t}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    }
    const adjunto = await pdfListo()
    try {
      await enviarCorreo({ para, copia: copiaDada ? undefined : req.user.email || undefined, asunto, texto, encabezados, adjuntos: [{ filename: `${a.numero}.pdf`, content: adjunto, contentType: 'application/pdf' }] })
      copiaDada = true
      await sumarIntento(claveEnvios, 2 * 86400)
      enviados.push({ para, en: new Date().toISOString() })
      resultados.push({ para, estado: 'enviado' })
    } catch (err) {
      resultados.push({ para, estado: 'fallo', motivo: err?.expose && err.message ? err.message : 'No se pudo enviar a esta dirección. Revisa que esté bien escrita e inténtalo de nuevo.' })
    }
  }
  if (!enviados.length && resultados.every((r) => r.estado !== 'fallo') && resultados.some((r) => r.estado === 'ya-enviado')) return res.json({ ok: true, envio: null, resultados })
  if (!enviados.length) {
    const todosBaja = resultados.every((r) => r.estado === 'omitido')
    const msg = todosBaja
      ? (lista.length === 1 ? 'Ese correo pidió no recibir más correos de la Secretaría. Entrega el acta impresa.' : 'Ninguno de esos correos recibe mensajes de la Secretaría (pidieron la baja). Entrega el acta impresa.')
      : 'No se pudo enviar a ninguna dirección. ' + resultados.filter((r) => r.estado === 'fallo').map((r) => `${r.para}: ${r.motivo}`).join(' ')
    return res.status(todosBaja ? 409 : 502).json({ error: msg, code: todosBaja ? 'CORREO_DE_BAJA' : 'ENVIO_FALLIDO', resultados })
  }
  const envio = {
    para: enviados.map((e) => e.para).join(', '),
    en: enviados[0].en,
    por: req.user.id,
    ...(pideAceptacion ? { acepta: true } : {}),
    detalle: enviados,
    ...(resultados.some((r) => r.estado === 'fallo' || r.estado === 'omitido') ? { sinEnviar: resultados.filter((r) => r.estado === 'fallo' || r.estado === 'omitido').map((r) => ({ para: r.para, estado: r.estado, motivo: r.motivo })) } : {}),
  }
  await registrarEnvio(a.id, envio)
  res.json({ ok: true, envio, resultados })
}

/**
 * La versión de los formatos que corresponde según lo aprobado en el Centro:
 *   nueva   «Todos los formatos de actas» (si no, la versión aprobada de «Actas digitales»)
 *   ajustes «Ajustes a las actas»: hallazgos obligatorios cuando no es Aceptable y rayas en el PDF final
 *   evid    «Evidencias de las visitas»: la visita del acta, las fotos y el aviso de evidencias pendientes
 */
/** NOVEDAD:seguridad-ronda-1 — presupuesto de emisión del PDF (firmas: cantidad y píxeles, solo cabeceras). Lanza 422 FIRMAS_PDF_EXCEDEN o devuelve { datos } (copia sin las imágenes no medibles). */
function exigirPresupuestoPdf(a) {
  const { problema, datos } = presupuestoPdf(a?.datos)
  if (problema) throw new HttpError(422, `El acta ${a.numero ?? `borrador #${a.id}`} ${problema}: no se puede generar el PDF. Corrige las firmas (vuelve a firmar con imágenes más pequeñas o quita las que sobran) e inténtalo de nuevo.`, { code: 'FIRMAS_PDF_EXCEDEN' })
  return { datos }
}
async function version(req) {
  const c = await readContent()
  const dev = hasDevKey(req)
  const nueva = dev || novedadAprobada(c, 'actas-formatos-completos')
  // NOVEDAD:seguridad-ronda-1 — el renderizador común (descarga y correo) revisa el presupuesto de firmas (cantidad y píxeles, leyendo solo las cabeceras) ANTES de entregar ninguna imagen a pdfkit:
  // cubre las firmas de perfil antiguas y las actas ya guardadas. Si se supera, error de dominio que nombra el acta y pide corregir las firmas.
  const ronda = await rondaActiva(req)
  const conPresupuesto = (generar) => (ronda ? async (a, ...resto) => generar({ ...a, datos: exigirPresupuestoPdf(a).datos }, ...resto) : generar) // el renderizador recibe la copia ya analizada (sin las imágenes que no se pueden medir)
  if (!nueva) return { nueva, ajustes: false, evid: false, F: V1, pdf: conPresupuesto(pdfV1) }
  const ajustes = dev || novedadAprobada(c, 'actas-ajustes')
  const evid = dev || novedadAprobada(c, 'evidencias')
  // «La visita del acta es obligatoria»: no se crea un acta sin su visita
  const visitaObligatoria = evid && (dev || novedadAprobada(c, 'visita-obligatoria'))
  // «PDF sin espacios vacíos»: el contenido sigue en la misma hoja en vez de saltar a otra
  const continuo = dev || novedadAprobada(c, 'actas-pdf-continuo')
  // «Firmas siempre acompañadas»: el bloque de firmas nunca queda solo en una hoja, viaja con lo que lo precede
  const acompanadas = dev || novedadAprobada(c, 'pdf-firmas-acompanadas')
  // «Actas de Salud Ambiental»: el acta general y la de vivienda transitoria se ofrecen
  const ambiental = dev || novedadAprobada(c, 'actas-salud-ambiental')
  // «Toma de muestras de alimentos»: el acta del Laboratorio de Salud Pública se ofrece (Alimentos)
  const muestras = dev || novedadAprobada(c, 'acta-toma-muestras-alimentos')
  return { nueva, ajustes, evid, visitaObligatoria, ambiental, muestras, F: V2, pdf: conPresupuesto((a) => pdfV2(a, { ajustes, continuo, acompanadas })) }
}

// la visita que se crea con el acta: qué se hizo y en qué tipo de establecimiento (para el mapa de visitas)
const TIPO_VISITA = (def) => (def.familia === 'inspeccion' || def.id === 'diligencia-ivc' ? 'ivc' : def.grupo === 'fichas' ? 'inscripcion' : ['medida-aplicacion', 'medida-levantamiento', 'congelamiento', 'capacitacion'].includes(def.id) ? def.id : 'otra')
const ESTABLECIMIENTO_VISITA = {
  'inspeccion-preparacion': 'preparacion', 'inspeccion-expendio': 'expendio', 'inspeccion-grandes-superficies': 'grandes-superficies', 'inspeccion-bebidas': 'bebidas-alcoholicas',
  'inspeccion-plazas': 'plaza-mercado', 'inspeccion-ensamble': 'ensamble', 'inspeccion-almacenamiento': 'almacenamiento', 'inspeccion-expendio-carne': 'expendio-carne',
  'inspeccion-via-publica': 'via-publica', 'inspeccion-almacenamiento-temporal': 'almacenamiento-temporal', 'inspeccion-vehiculos-carne': 'vehiculo-carne', 'inspeccion-vehiculos-alimentos': 'vehiculo-alimentos',
}
const numero = (v, min, max, que) => {
  const n = Number(v)
  if (v === null || v === '' || v === undefined || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${que} no es válida.`)
  return n
}
/** { visita: { lat, lng, precision?, municipio } } crea la visita del acta; { visitaId } usa una ya marcada (propia). Sin nada: null. */
async function visitaDelActa(req, def, b) {
  if (b?.visitaId) {
    const vi = await visitaPorId(Number(b.visitaId))
    if (!vi || (vi.userId !== req.user.id && !esAdmin(req.user))) throw new HttpError(404, 'Esa visita no existe.')
    return vi
  }
  if (!b?.visita) return null
  const m = String(b.visita.municipio ?? '')
  if (!NOMBRES_MUNICIPIOS.includes(m)) throw new HttpError(400, 'Elige el municipio de la visita.')
  return crearVisita({
    userId: req.user.id,
    nombre: req.user.nombre,
    tipo: TIPO_VISITA(def),
    establecimiento: ESTABLECIMIENTO_VISITA[def.id] ?? null,
    nota: `Acta: ${def.corto}`.slice(0, 300),
    lat: numero(b.visita.lat, -90, 90, 'La latitud'),
    lng: numero(b.visita.lng, -180, 180, 'La longitud'),
    precision: b.visita.precision == null ? null : Math.round(numero(b.visita.precision, 0, 100000, 'La precisión')),
    municipio: m,
  })
}
/** quiénes firman: en V1, funcionarios y establecimiento (como se aprobó) */
const gruposDe = (v, def) => (v.nueva ? V2.firmasDe(def) : [{ grupo: 'funcionarios' }, { grupo: 'establecimiento' }])

/**
 * El acta, si quien pide puede verla: la suya; el administrador, todas; y para solo leerla (abrirla, su PDF), también quien tiene
 * «Ver actas de todos».
 */
async function actaPermitida(req, { lectura = false, cruda = false } = {}) {
  const a = await actaPorId(Number(req.params.id))
  if (!a || (a.userId !== req.user.id && !esAdmin(req.user) && !(lectura && veActa(await alcance(req, 'actas.todas', { global: await veTodasGlobal(req) }), req.user, a)))) throw new HttpError(404, 'Esa acta no existe.')
  // NOVEDAD:actas-datos-validados — se entrega exactamente lo guardado, solo sin las firmas con dirección web (el navegador las pediría)
  if (!cruda && a.datos && (await datosValidados())) return { ...a, datos: sinFirmasExternas(a.datos) }
  return a
}
/** NOVEDAD:actas-datos-validados — para el PDF y el correo: una copia que tolera datos mal formados (nunca se guarda ni se devuelve a la pantalla). */
async function paraLeer(a, req, cortar = true) {
  if (!a.datos) return a
  let datos = a.datos
  const def = V2.formulario(a.tipo) ?? V1.formulario(a.tipo)
  if (await datosValidados()) datos = vistaSegura(def, datos)
  // NOVEDAD:seguridad-ronda-1: para el PDF y el correo, las palabras larguísimas sin espacios se parten (lo guardado no cambia); la firma de quien firma es lo único que no se corta.
  // `cortar: false` entrega el dato original (de él salen los destinatarios del correo).
  if (cortar && req && (await rondaActiva(req))) datos = conPalabrasCortas(datos, cortarPalabras, def)
  return datos === a.datos ? a : { ...a, datos }
}
/** …y su formato debe existir en la versión aprobada */
const formatoDe = (v, a) => {
  const def = v.F.formulario(a.tipo)
  if (!def) throw new HttpError(404, 'Ese formato todavía no está disponible.')
  return def
}

router.get('/formularios', h(async (req, res) => {
  const v = await version(req)
  const lista = [...v.F.FORMULARIOS, ...(v.ambiental ? V2.FORMATOS_AMBIENTAL : []), ...(v.muestras ? V2.FORMATOS_MUESTRAS : [])]
  const formularios = lista.map((f) => ({ id: f.id, titulo: f.titulo, corto: f.corto, familia: f.familia, grupo: f.grupo, orden: f.orden }))
  // «Equipo por subcomponente»: cada quien elige su subcomponente y ve solo sus formatos (el administrador, todos)
  const equipo = v.nueva && !esAdmin(req.user) && (await equipoActivo(req)) ? { subcomponentes: await misSubcomponentes(req, v.ambiental, v.muestras) } : {}
  // «Perfil completo»: lo que le falta de Mi firma para poder crear actas
  const falta = v.nueva && (await perfilCompletoActivo(req)) ? await faltaPerfil(req.user) : []
  if (falta.length) equipo.perfilFalta = falta
  res.json(v.nueva ? { grupos: [...V2.GRUPOS, ...(v.ambiental ? [V2.GRUPO_AMBIENTAL] : []), ...(v.muestras ? [V2.GRUPO_MUESTRAS] : [])], formularios, ...equipo } : { formularios })
}))

router.get('/', h(async (req, res) => {
  const v = await version(req)
  const alc = await alcance(req, 'actas.todas', { global: await veTodasGlobal(req) })
  const actas = (await listarActas({ userId: alc.todas || alc.subs.size || alc.comps?.size ? undefined : req.user.id })).filter((a) => veActa(alc, req.user, a))
  const nombres = new Map((await listarUsuarios()).map((u) => [u.id, u.nombre]))
  const tol = await datosValidados() // NOVEDAD:actas-datos-validados
  const conConcepto = hasDevKey(req) || novedadAprobada(await readContent(), 'filtro-por-concepto') // NOVEDAD:filtro-por-concepto: sin ella la lista no trae el concepto
  const fotos = new Map()
  if (v.evid) for (const e of await listarEvidencias(actas.map((a) => a.id))) fotos.set(e.actaId, (fotos.get(e.actaId) ?? 0) + 1)
  res.json({
    actas: actas.map((a) => {
      const def = v.F.formulario(a.tipo)
      return {
        id: a.id,
        tipo: a.tipo,
        formulario: def?.corto ?? a.tipo,
        estado: a.estado,
        numero: a.numero,
        establecimiento: v.nueva ? V2.nombreDe(def, a.datos, tol) : nombreV1(a.datos, tol),
        autor: nombres.get(a.userId) ?? '',
        actualizado: a.actualizado,
        finalizadoEn: a.finalizadoEn,
        enviada: a.envios.length > 0,
        propia: a.userId === req.user.id,
        ...(conConcepto && a.estado === 'finalizada' ? { concepto: conceptoDeActa(def, a.datos, v.nueva) } : {}),
        ...(v.evid ? { evidencias: fotos.get(a.id) ?? 0, visitaId: a.visitaId } : {}),
      }
    }),
  })
}))

// { tipo } → borrador nuevo, con los datos del funcionario que la hace
router.post('/', rateLimit({ name: 'acta-nueva', max: 120, windowSec: 3600 }), h(async (req, res) => {
  const v = await version(req)
  const def = v.F.formulario(String(req.body?.tipo ?? ''))
  if (!def || (V2.FORMATOS_AMBIENTAL.includes(def) && !v.ambiental) || (V2.FORMATOS_MUESTRAS.includes(def) && !v.muestras)) throw new HttpError(400, 'Ese formato no existe.')
  if (v.nueva && (await perfilCompletoActivo(req))) {
    const falta = await faltaPerfil(req.user)
    if (falta.length) throw new HttpError(409, `Antes de crear actas completa «Mi firma» en Ajustes: falta ${falta.join(', ')}.`, { code: 'PERFIL_INCOMPLETO' })
  }
  // «Equipo por subcomponente»: el acta es de uno de sus subcomponentes y el formato tiene que ser de ese subcomponente
  let sub = req.user.subcomponenteId ?? null
  if (v.nueva && !esAdmin(req.user) && (await equipoActivo(req))) {
    const mios = await misSubcomponentes(req, v.ambiental, v.muestras)
    if (!mios.length) throw new HttpError(409, 'Todavía no tienes un subcomponente. Pídele al administrador que te asigne uno (Componentes).', { code: 'SIN_SUBCOMPONENTE' })
    const elegido = mios.find((s) => s.id === Number(req.body?.subcomponenteId)) ?? (mios.length === 1 ? mios[0] : null)
    if (!elegido) throw new HttpError(400, 'Elige el subcomponente del acta.', { code: 'ELIGE_SUBCOMPONENTE' })
    if (!elegido.formatos.includes(def.id)) throw new HttpError(400, `Ese formato no es del subcomponente ${elegido.nombre}.`)
    sub = elegido.id
  }
  const comp = req.user.componenteId ? await componentePorId(req.user.componenteId) : null
  if (!comp || !comp.activo) throw new HttpError(409, 'Todavía no tienes un componente asignado. Pídele al administrador que te asigne uno (Componentes).', { code: 'SIN_COMPONENTE' })
  const p = req.user.perfil ?? {}
  const institucion = p.institucion || 'Secretaría de Salud Departamental del Cesar'
  const documento = p.documento || (req.user.identidad === 'verificada' ? req.user.usuario : '')
  let datos
  if (!v.nueva) {
    // como se aprobó en «Actas digitales»
    datos = { entidad: 'Secretaría de Salud Departamental del Cesar', firmas: { funcionarios: [{ nombre: req.user.nombre, documento, cargo: p.cargo || '', institucion }], establecimiento: [] } }
    if (def.familia === 'diligencia') datos.funcionarios = req.user.nombre
    else Object.assign(datos, { departamento: 'Cesar', departamentoNotificacion: 'Cesar', respuestas: {} })
  } else {
    const yo = { nombre: req.user.nombre, documento, cargo: p.cargo || '', institucion, correo: req.user.email || '', calidad: p.cargo || '' }
    // quien hace el documento va como primer funcionario (si el formato tiene firmas de funcionarios)
    const firmas = Object.fromEntries(V2.firmasDe(def).map((g) => [g.grupo, []]))
    if (firmas.funcionarios) firmas.funcionarios = [yo]
    datos = { entidad: 'Secretaría de Salud Departamental del Cesar', firmas }
    if (def.familia === 'inspeccion') {
      for (const c of V2.camposIdentificacion(def)) if (c.inicial) datos[c.id] = c.inicial
      datos.respuestas = {}
    } else {
      for (const s of def.secciones ?? []) for (const c of s.campos) if (c.inicial) datos[c.id] = c.inicial
      // espacios que piden el nombre de los funcionarios
      for (const k of ['funcionarios', 'delegados', 'conceptuan', 'funcionarioInscripcion'])
        if (def.secciones?.some((s) => s.campos.some((c) => c.id === k))) datos[k] = req.user.nombre
    }
  }
  // «Evidencias de las visitas»: el acta nace con su visita en el mapa (y el municipio de la visita llena la ciudad o el municipio del acta)
  const vi = v.evid ? await visitaDelActa(req, def, req.body) : null
  if (v.visitaObligatoria && !vi) throw new HttpError(400, 'Marca la visita del acta: tu ubicación y el municipio (o una visita de hoy).', { code: 'SIN_VISITA' })
  if (vi?.municipio) {
    if (def.familia === 'inspeccion') Object.assign(datos, { ciudad: datos.ciudad || vi.municipio, municipio: datos.municipio || vi.municipio })
    else for (const k of ['ciudad', 'municipio']) if (def.secciones?.some((s) => s.campos.some((c) => c.id === k)) && !datos[k]) datos[k] = vi.municipio
  }
  const a = await crearActa({ tipo: def.id, userId: req.user.id, componenteId: comp.id, datos, visitaId: vi?.id ?? null, subcomponenteId: sub })
  res.status(201).json({ acta: a })
}))

router.get('/:id', h(async (req, res) => {
  const a = await actaPermitida(req, { lectura: true })
  const v = await version(req)
  formatoDe(v, a)
  const comp = a.componenteId ? await componentePorId(a.componenteId) : null
  const extra = v.evid ? { visita: a.visitaId ? await visitaPorId(a.visitaId) : null, evidencias: await listarEvidencias([a.id]) } : {}
  res.json({ acta: a, componente: comp, propia: a.userId === req.user.id, ...extra })
}))

// { visita } o { visitaId }: marcar después la visita del acta (evidencias)
router.put('/:id/visita', h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hace el acta puede marcar su visita.')
  const v = await version(req)
  if (!v.evid) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
  const vi = await visitaDelActa(req, formatoDe(v, a), req.body)
  if (!vi) throw new HttpError(400, 'Marca la visita: tu ubicación y el municipio.')
  res.json({ acta: await ponerVisitaActa(a.id, vi.id), visita: vi })
}))

// { datos } — guardar el borrador (se llama solo, mientras se llena)
router.put('/:id', h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hace el acta puede cambiarla.')
  if (a.estado !== 'borrador') throw new HttpError(409, 'El acta ya está finalizada: no se puede cambiar.')
  const def = formatoDe(await version(req), a)
  const datos = req.body?.datos
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new HttpError(400, 'Datos del acta no válidos.')
  res.json({ acta: await guardarDatosActa(a.id, revisarDatos(datos, await datosValidados(), await rondaActiva(req), { def, previo: a.datos })) })
}))

/** Tamaño de los datos y cada imagen que traen (las firmas) sana: se revisa al guardar el borrador y al finalizar. */
function revisarDatos(datos, validar = false, ronda = false, { def = null, previo = null, imagenes = true } = {}) {
  if (JSON.stringify(datos).length > 2.5 * 1048576) throw new HttpError(413, 'El acta es demasiado grande (revisa el tamaño de las firmas).')
  // NOVEDAD:actas-datos-validados — se rechaza solo lo peligroso o desmesurado; lo demás se guarda tal cual
  if (validar) {
    const problema = problemaDeDatos(datos)
    if (problema) throw new HttpError(400, `El acta trae datos que no se pueden guardar: ${problema}`, { code: 'DATOS_INVALIDOS' })
  }
  if (!ronda) {
    if (!imagenesDeDatosSanas(datos)) throw new HttpError(400, 'Una de las firmas del acta está dañada o no es una imagen PNG o JPG. Vuelve a firmar.', { code: 'FIRMA_DANADA' })
    return datos
  }
  // NOVEDAD:seguridad-ronda-1 — topes pensados para el PDF: largo de cada texto libre según el FORMATO REAL (2 000 solo en las columnas de una tabla, 5 000 en los demás textos) y tamaño, cantidad
  // y peso de las firmas (solo al guardar o finalizar). Política de compatibilidad: lo que ya estaba guardado y viaja SIN cambios (un texto largo, una firma grande de un borrador anterior)
  // se conserva y no se vuelve a medir; solo se valida lo nuevo o reemplazado. Las firmas se analizan UNA vez: cabecera (formato y medidas) antes de abrir ningún cuerpo.
  const largo = problemaDeTextoLargo(datos, { texto: TEXTO_MAX, celda: CELDA_MAX, def, heredadas: previo ? valoresHeredados(previo) : null })
  if (largo) throw new HttpError(400, `El acta trae datos que no se pueden guardar: ${largo}`, { code: 'DATOS_INVALIDOS' })
  if (imagenes) revisarFirmas(datos, previo)
  return datos
}
/** NOVEDAD:seguridad-ronda-1 — firmas: lado, cantidad y píxeles acumulados leyendo cabeceras, y luego cada cuerpo nuevo una sola vez (ver analizarFirmas). */
function revisarFirmas(datos, previo = null) {
  const f = analizarFirmas(datos, { lado: FIRMA_LADO_MAX, max: FIRMAS_MAX_POR_ACTA, pixeles: FIRMAS_PIXELES_MAX, previo })
  if (f) throw new HttpError(400, f.mensaje, { code: f.codigo })
}

/** NOVEDAD:seguridad-ronda-1 — al finalizar: si lo que excede es la firma guardada en «Mi firma» (sola ya pasa del tope), el mensaje lo dice y pide subirla de nuevo; si no, el aviso de siempre. */
async function revisarFirmasFinal(req, datos, previo) {
  try {
    revisarFirmas(datos, previo)
  } catch (err) {
    if (err?.code === 'FIRMA_DEMASIADO_GRANDE') {
      const perfil = await firmaDe(req.user.id)
      const sola = perfil ? analizarFirmas({ firmas: { funcionarios: [{ firma: perfil }] } }, { lado: FIRMA_LADO_MAX, max: FIRMAS_MAX_POR_ACTA, pixeles: FIRMAS_PIXELES_MAX }) : null
      if (sola?.codigo === 'FIRMA_DEMASIADO_GRANDE') throw new HttpError(400, 'Tu firma guardada en Ajustes → Mi firma es demasiado grande: súbela de nuevo.', { code: 'FIRMA_DEMASIADO_GRANDE' })
    }
    throw err
  }
}
/**
 * Seguridad: quien finaliza va siempre como primer funcionario con sus datos reales (nombre; documento, cargo e institución de «Mi firma»,
 * los mismos de GET /perfil) y su firma guardada. Si un dato no está en «Mi firma», vale el que escribió en el acta; si no tiene firma
 * guardada, vale la que dibujó en el acta (es su propia sesión).
 */
async function yoComoFuncionario(req, datos) {
  const yo = datos.firmas?.funcionarios?.[0] ?? {}
  const p = datosDe(req.user)
  const firma = (await firmaDe(req.user.id)) || yo.firma
  if (!firma) throw new HttpError(400, 'Falta tu firma. Agrégala en Ajustes → Mi firma (dibujada o cargada) o fírmala aquí.', { code: 'SIN_FIRMA' })
  const real = { ...yo, nombre: req.user.nombre, documento: p.documento || yo.documento || '', cargo: p.cargo || yo.cargo || '', institucion: p.institucion || yo.institucion || '', firma }
  if ('correo' in yo) real.correo = req.user.email || yo.correo || ''
  return { ...datos, firmas: { ...datos.firmas, funcionarios: [real, ...(datos.firmas?.funcionarios ?? []).slice(1)] } }
}

// finalizar: revisa lo obligatorio, pone la firma guardada del funcionario y asigna el número del consecutivo del componente
router.post('/:id/finalizar', h(async (req, res) => {
  const a = await actaPermitida(req, { cruda: true })
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hace el acta puede finalizarla.')
  if (a.estado !== 'borrador') throw new HttpError(409, 'Esta acta ya se finalizó.')
  const v = await version(req)
  const def = formatoDe(v, a)
  let datos = req.body?.datos && typeof req.body.datos === 'object' && !Array.isArray(req.body.datos) ? req.body.datos : a.datos
  const ronda = await rondaActiva(req) // NOVEDAD:seguridad-ronda-1
  // con la novedad: lo ya guardado (a.datos) y viajando sin cambios se conserva; las firmas se miden UNA vez sobre el conjunto EFECTIVO (ya con la firma de perfil puesta en lugar de la enviada)
  revisarDatos(datos, await datosValidados(), ronda, { def, previo: a.datos, imagenes: false })
  // quien hace el documento (si el formato lleva firmas de funcionarios): sus datos reales y su firma
  let falta
  try {
    if (gruposDe(v, def).some((g) => g.grupo === 'funcionarios')) datos = await yoComoFuncionario(req, datos)
    let paraPdf = datos
    if (ronda) {
      await revisarFirmasFinal(req, datos, a.datos) // NOVEDAD:seguridad-ronda-1: el conjunto EFECTIVO (con la firma de «Mi firma» ya puesta), una sola vez
      // y el presupuesto de EMISIÓN antes de finalizar (después ya no se puede cambiar): un borrador heredado cuyo PDF quedaría bloqueado no se finaliza; se corrige mientras es editable.
      // Lo obligatorio se comprueba sobre la COPIA que recibirá el PDF (sin las imágenes que no se pueden medir): una firma que el PDF eliminaría no cuenta como puesta
      paraPdf = exigirPresupuestoPdf({ ...a, datos }).datos
    }
    falta = v.F.faltantes(def, paraPdf, { hallazgosObligatorios: v.ajustes })
  } catch (err) {
    // NOVEDAD:actas-datos-validados: un dato mal formado (error de tipo o de forma) da un aviso claro; cualquier otro error (base de datos, red, HttpError) sigue su camino
    if (!esErrorDeForma(err) || !(await datosValidados())) throw err
    throw new HttpError(400, 'El acta tiene un dato con formato no válido (un campo que no es texto, lista o tabla como pide el formato). Revisa los campos y vuelve a llenarlos.', { code: 'DATOS_INVALIDOS' })
  }
  if (falta.length) throw new HttpError(400, `Falta: ${falta.join(', ')}.`, { code: 'INCOMPLETA', faltan: falta })
  const final = await finalizarActa(a.id, { anio: anioCO(), numerar: V2.numeroActa, datos, estricto: ronda }) // NOVEDAD:seguridad-ronda-1: estricto = acta eliminada o ya cambiada → 409 (y el consecutivo no se gasta)
  // «Evidencias de las visitas»: queda pendiente cargar las fotos (aviso en la campana)
  if (v.evid) await crearAviso(req.user.id, { titulo: `Carga las evidencias del acta ${final.numero}`, texto: 'Toma o carga las fotos de la visita: llevan solas la marca de agua con la georreferencia.', ruta: `/actas/${a.id}` })
  res.json({ acta: final })
}))

// NOVEDAD:seguridad-ronda-1 — con ella, cada persona puede pedir hasta 60 PDF por hora (generarlos cuesta); sin ella, sin límite como hoy
// El MISMO presupuesto lo usan las tres veces que se genera un PDF: la descarga, el envío a un correo y el envío a varios.
async function cobrarPdf(req, res) {
  const hh = await sumarIntento(`acta-pdf|${req.user.id}`, 3600)
  if (hh.cuenta <= 60) return
  res.set('Retry-After', String(Math.max(1, Math.ceil((hh.reinicio - Date.now()) / 1000))))
  throw new HttpError(429, 'Pediste demasiados PDF en poco tiempo. Espera unos minutos e inténtalo de nuevo.', { code: 'DEMASIADOS_PDF' })
}
const limitePdf = siRonda(async (req, res, next) => {
  try {
    await cobrarPdf(req, res)
    next()
  } catch (err) {
    next(err)
  }
})

router.get('/:id/pdf', limitePdf, h(async (req, res) => {
  const a = await paraLeer(await actaPermitida(req, { lectura: true }), req) // NOVEDAD:actas-datos-validados: tolera datos mal formados
  const v = await version(req)
  formatoDe(v, a)
  const pdf = await v.pdf(a)
  const nombre = a.numero ? `${a.numero}.pdf` : `borrador-${a.id}.pdf`
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${req.query.descargar ? 'attachment' : 'inline'}; filename="${nombre}"`, 'Cache-Control': 'private, no-store' }).send(pdf)
}))

// { para? } — enviar el PDF al correo del establecimiento (por defecto el que quedó en el acta), con copia a quien la hizo
router.post('/:id/enviar', rateLimit({ name: 'acta-envio', max: 30, windowSec: 3600 }), h(async (req, res) => {
  const cruda = await actaPermitida(req)
  const a = await paraLeer(cruda, req) // NOVEDAD:actas-datos-validados: tolera datos mal formados
  // NOVEDAD:seguridad-ronda-1: el destinatario sale del dato ORIGINAL (sin palabras partidas); el corte es solo para el PDF y el texto del cuerpo
  const ronda = await rondaActiva(req)
  const original = ronda ? await paraLeer(cruda, req, false) : a
  if (a.estado !== 'finalizada') throw new HttpError(409, 'Primero finaliza el acta.')
  // seguridad: tope de correos por persona y por día (hora de Colombia), guardado en la base
  const claveEnvios = `envios|${req.user.id}|${diaCO()}`
  const llevaHoy = (await verIntento(claveEnvios)).cuenta
  if (llevaHoy >= ENVIOS_POR_DIA) throw new HttpError(429, `Ya enviaste ${ENVIOS_POR_DIA} actas por correo hoy, que es el máximo por persona. Mañana puedes seguir; si es urgente, entrega el acta impresa o habla con el administrador.`, { code: 'TOPE_ENVIOS' })
  const c = await readContent()
  // NOVEDAD:acta-correo-varios — varios destinatarios: un correo por cada uno
  if (hasDevKey(req) || novedadAprobada(c, 'acta-correo-varios')) return enviarAVarios(req, res, a, c, claveEnvios, llevaHoy, original)
  const para = String(req.body?.para || original.datos.correo || '').trim().toLowerCase()
  if (!CORREO_OK.test(para)) throw new HttpError(400, 'Escribe un correo válido para el establecimiento.')
  // «Correo del acta: aceptación y baja»: solo si quien atiende aceptó recibirla por correo, y nunca a un correo dado de baja
  const conAceptacion = hasDevKey(req) || novedadAprobada(c, 'correo-acepta-baja')
  if (conAceptacion && req.body?.acepta !== true) throw new HttpError(400, 'Confirma que quien atiende la visita aceptó recibir el acta por correo.', { code: 'SIN_ACEPTACION' })
  if (conAceptacion && (await estaDeBaja(para))) throw new HttpError(409, 'Ese correo pidió no recibir más correos de la Secretaría. Entrega el acta impresa.', { code: 'CORREO_DE_BAJA' })
  const v = await version(req)
  const def = formatoDe(v, a)
  if (ronda) await cobrarPdf(req, res) // NOVEDAD:seguridad-ronda-1: el PDF del correo cuenta contra los 60 por hora, igual que la descarga
  const pdf = await v.pdf(a)
  const { asunto, texto: base, pie } = cuerpoCorreo(req, v, def, a, c)
  let texto = base
  // al pie: el aviso de privacidad («Política de tratamiento de datos») y la baja con un clic
  const { web } = pie
  let encabezados
  if (pie.privacidad) texto += pie.privacidad
  if (conAceptacion) {
    const t = tokenBaja(para)
    texto += `\n\nSi no desea recibir más correos de la Secretaría en esta dirección, use este enlace (un clic): ${web}/#/baja?t=${t}`
    encabezados = { 'List-Unsubscribe': `<${web}/api/legal/baja?t=${t}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
  }
  await enviarCorreo({ para, copia: req.user.email || undefined, asunto, texto, encabezados, adjuntos: [{ filename: `${a.numero}.pdf`, content: pdf, contentType: 'application/pdf' }] })
  await sumarIntento(claveEnvios, 2 * 86400)
  const envio = { para, en: new Date().toISOString(), por: req.user.id, ...(conAceptacion ? { acepta: true } : {}) }
  await registrarEnvio(a.id, envio)
  res.json({ ok: true, envio })
}))

router.delete('/:id', h(async (req, res) => {
  const a = await actaPermitida(req)
  // «Eliminar borradores»: solo con el permiso que da el administrador
  if ((hasDevKey(req) || novedadAprobada(await readContent(), 'actas-borrar-borradores')) && !tiene(req.user, 'actas.borrar'))
    throw new HttpError(403, 'No tienes permiso para eliminar borradores. Pídeselo al administrador.', { code: 'SIN_PERMISO' })
  if (a.userId !== req.user.id || a.estado !== 'borrador') throw new HttpError(409, 'Solo se pueden borrar los borradores propios.')
  await borrarBorrador(a.id, req.user.id)
  res.status(204).end()
}))

export default router
