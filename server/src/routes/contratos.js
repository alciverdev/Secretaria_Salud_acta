import crypto from 'node:crypto'
import { Router } from 'express'
import { analizarActa, analizarAdicion, analizarContrato, aplicarAdiciones, calcularAdicion, evaluarCdpAdicion, resolverCdpAdicion, saldosDeContrato, valorDelContrato, mensualidadDeFicha, pagoMezclaDosAdiciones, MENSAJE_DOS_ADICIONES, ventanaDePago, fechaIsoValida, unirPagosAdiciones, finLogico360, validarAdicion, verificarAdicion, MAX_FILAS_ADICIONES, COMUNES, compararComunes, mezclarContratoActa, reconstruirActa, rellenarActa, separarActa, MAX_FILAS, MAX_FILAS_ACTAS, MAX_TEXTO, resolverComponente, validarActa, validarFicha, verificarActa } from '../../../shared/contratos/index.js'
import { CORREO_OK } from '../../../shared/identidad.js'
import { hashClave, requireAuth, requireIdentidad } from '../auth.js'
import { DIAS_ENLACE, correoListo, fechaLarga, hoyColombia, nuevoToken, sha } from '../activacion.js' // NOVEDAD:primer-ingreso-cedula
import { enviarCorreo } from '../correo.js'
import { sumarIntento } from '../intentos.js'
import { pdfsDeContrato } from '../almacen.js' // NOVEDAD:contratos-mi-ficha
import { actaDeContrato, contratosDeUsuario, activarCuentaDeContrato, adicionesDeContrato, guardarAdicionDeContrato, escribirRp2DeAdicion, marcarPagosDeContrato, agregarHistorial, contratoPorId, contratoPorNumero, crearActivacion, crearContratoConCuenta, fijarEleccion, guardarActaDeContrato, listarComponentes, listarContratos, pagosDeContrato, supervisoresDeContrato, ultimaActivacionDeUsuario, usuarioPorId, usuarioPorNombre, vigenciaDeCuenta } from '../datos.js'
import { adicionesFechasActivo, adicionesPagoUnicoActivo, adicionesRp2NumeroDespuesActivo, cronogramaSaldosActivo, pagosMarcadosActivo, adicionesRp2ValorActivo, alcanceContratos, contratosActasActivo, contratosAdicionesActivo, elegirDatoActivo, fichaUnicaActiva, primerIngresoActivo } from '../gestion.js'
import { requireNovedad } from '../guardNovedad.js'
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { hoyVentana } from '../relojVentana.js'
import { referenciaDePago } from '../referenciaPago.js' // NOVEDAD:contratos-pagos-marcados
import { esAdminComponente } from '../../../shared/visitas.js'
import { clientIp, hasDevKey, HttpError, rateLimit } from '../security.js'
import { novedadActiva } from '../novedadCache.js' // NOVEDAD:contratos-mi-ficha

// NOVEDAD:contratos-carga — carga de contratos iniciales. El PDF nunca llega aquí: la web manda solo su TEXTO, y el servidor lo vuelve a leer
// (analizar) y revisa TODO otra vez al guardar (guardar), sin confiar en lo que diga el cliente. Cada contrato crea la ficha y la cuenta
// «pendiente» de la persona (usuario = cédula, sin ingreso, contraseña al azar que nadie conoce).
// Permisos individuales: «contratos.cargar» y «contratos.ver», que se ejercen solo dentro del componente de quien los tiene (el administrador general, en todos).
// La persona siempre puede ver su PROPIA ficha. En el Historial solo queda «Cargó el contrato N» (nunca montos, cédulas ni datos de contacto).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
// NOVEDAD:contratos-actas-inicio — todo lo de /actas responde 403 NOVELTY_PENDING sin su novedad (antes de pedir sesión y sin tocar nada)
router.use('/actas', requireNovedad('contratos-actas-inicio'))
// NOVEDAD:contratos-adiciones — todo lo de /adiciones y /:id/activar-cuenta responde 403 NOVELTY_PENDING sin su novedad (antes de pedir sesión y sin tocar nada)
router.use('/adiciones', requireNovedad('contratos-adiciones'))
router.use((req, res, next) => (/^\/\d+\/activar-cuenta\/?$/.test(req.path) ? requireNovedad('contratos-adiciones')(req, res, next) : next()))
// NOVEDAD:primer-ingreso-cedula — lo del enlace de primer ingreso (/activacion y /:id/activacion) responde 403 NOVELTY_PENDING sin su novedad, antes de pedir sesión y sin tocar nada
router.use((req, res, next) => (/^\/(activacion(\/|$)|\d+\/activacion\/?$)/.test(req.path) ? requireNovedad('primer-ingreso-cedula')(req, res, next) : next()))
// NOVEDAD:contratos-elegir-dato — elegir cuál dato vale (/:id/eleccion) responde 403 NOVELTY_PENDING sin su novedad, antes de pedir sesión y sin tocar nada
router.use((req, res, next) => (/^\/\d+\/eleccion\/?$/.test(req.path) ? requireNovedad('contratos-elegir-dato')(req, res, next) : next()))
// NOVEDAD:contratos-pagos-marcados — marcar un pago como pagado (/:id/pagos) responde 403 NOVELTY_PENDING sin su novedad, antes de pedir sesión y sin tocar nada. Es un patrón de texto de Express (el mismo emparejamiento
// que la ruta: sin distinguir mayúsculas y con barra final), no una expresión regular sobre req.path, que sí distingue mayúsculas y dejaba pasar /1/PAGOS.
router.use('/:id/pagos', requireNovedad('contratos-pagos-marcados'))
// NOVEDAD:adiciones-rp2-numero-despues — escribir el número del RP 2 después (/:id/adiciones/:n/rp2) responde 403 NOVELTY_PENDING sin su novedad, antes de pedir sesión y sin tocar nada (mismo patrón de texto de Express)
router.use('/:id/adiciones/:n/rp2', requireNovedad('adiciones-rp2-numero-despues'))
// NOVEDAD:seguridad-ronda-1 — las compuertas de arriba usan expresiones regulares sobre req.path, que SÍ distinguen mayúsculas, mientras Express empareja las rutas sin distinguirlas
// (PUT /api/contratos/1/ELECCION llegaba al manejador sin pasar por la compuerta de su novedad). Con la novedad aprobada, las mismas cuatro rutas se guardan además con patrones de
// texto de Express (mismo emparejamiento que las rutas: sin distinguir mayúsculas y con barra final), cada uno con su novedad y ANTES de la sesión. Sin ella, todo sigue como hoy.
const compuerta = (id) => async (req, res, next) => {
  try {
    if (await rondaActiva(req)) return requireNovedad(id)(req, res, next)
    next()
  } catch (err) {
    next(err)
  }
}
router.use('/:id/activar-cuenta', compuerta('contratos-adiciones'))
router.use('/activacion', compuerta('primer-ingreso-cedula'))
router.use('/:id/activacion', compuerta('primer-ingreso-cedula'))
router.use('/:id/eleccion', compuerta('contratos-elegir-dato'))
// NOVEDAD:contratos-mi-ficha — /mios (lo propio de quien entra) responde 403 NOVELTY_PENDING sin su novedad, antes de pedir sesión
router.use('/mios', requireNovedad('contratos-mi-ficha'))
router.use(requireNovedad('contratos-carga'), requireAuth, requireIdentidad)

/** Exige el permiso (el general o quien lo tiene) y deja su alcance en req.alcance. */
const exigir = (perm) => (req, res, next) => {
  const a = alcanceContratos(req.user, perm)
  if (!a) return res.status(403).json({ error: 'No tienes permiso para esto.', code: 'NO_PERM' })
  req.alcance = a
  next()
}
const puedeEn = (a, componenteId) => a.todo || (Number.isInteger(componenteId) && a.comps.has(componenteId))
const sinComp = (c) => ({ id: c.id, nombre: c.nombre, sigla: c.sigla })

const NO_ENCONTRADO = 'Ese contrato no existe.'
/** ¿Puede ver este contrato? El general, su propietario (la persona), quien tiene «ver» dentro de su componente y quien lo cargó (con «cargar») dentro de su componente. */
function puedeVer(user, c) {
  if (c.userId === user.id) return true
  const ver = alcanceContratos(user, 'contratos.ver')
  if (ver?.todo) return true
  if (ver && puedeEn(ver, c.componenteId)) return true
  const cargar = alcanceContratos(user, 'contratos.cargar')
  if (cargar && c.cargadoPor === user.id && puedeEn(cargar, c.componenteId)) return true
  // NOVEDAD:primer-ingreso-cedula: quien manda enlaces ve los contratos de su componente (el permiso solo existe con la novedad)
  const activar = alcanceContratos(user, 'contratos.activar')
  if (activar && puedeEn(activar, c.componenteId)) return true
  // NOVEDAD:contratos-adiciones: quien carga adiciones ve los contratos de su componente (el permiso solo existe con la novedad)
  const adic = alcanceContratos(user, 'contratos.adiciones')
  if (adic && puedeEn(adic, c.componenteId)) return true
  // NOVEDAD:contratos-pagos-marcados: quien marca pagos ve los contratos de su componente (el permiso solo existe con la novedad)
  const pagos = alcanceContratos(user, 'contratos.pagos')
  return Boolean(pagos && puedeEn(pagos, c.componenteId))
}

/** NOVEDAD:contratos-ficha-unica — ¿puede ver dinero de este contrato? La persona (lo suyo), el general, quien tiene «ver» o quien lo cargó, dentro de su componente. Quien solo manda enlaces no. */
function puedeMontos(user, c) {
  if (c.userId === user.id) return true
  const ver = alcanceContratos(user, 'contratos.ver')
  if (ver && (ver.todo || puedeEn(ver, c.componenteId))) return true
  const actas = alcanceContratos(user, 'contratos.actas') // quien carga actas dentro de su componente ve los montos de ese componente
  if (actas && puedeEn(actas, c.componenteId)) return true
  const adic = alcanceContratos(user, 'contratos.adiciones') // NOVEDAD:contratos-adiciones: lo mismo para quien carga adiciones
  if (adic && puedeEn(adic, c.componenteId)) return true
  const pagos = alcanceContratos(user, 'contratos.pagos') // NOVEDAD:contratos-pagos-marcados: lo mismo para quien marca pagos
  if (pagos && puedeEn(pagos, c.componenteId)) return true
  const cargar = alcanceContratos(user, 'contratos.cargar')
  return Boolean(cargar && c.cargadoPor === user.id && puedeEn(cargar, c.componenteId))
}

/** NOVEDAD:contratos-elegir-dato — ¿puede elegir cuál dato vale? El administrador general, y quien tiene «cargar contratos» o «cargar actas» dentro del componente del contrato. La persona dueña no elige. */
function puedeElegir(user, c) {
  for (const perm of ['contratos.actas', 'contratos.cargar']) {
    const a = alcanceContratos(user, perm)
    if (a && puedeEn(a, c.componenteId)) return true
  }
  return false
}

/**
 * NOVEDAD:seguridad-ronda-1 — la forma de pago es un texto libre que puede traer importes («Ocho pagos mensuales de $ 1.000.000»): a quien no ve montos no se le entrega el texto sino su
 * CATEGORÍA (sin cifras ni importes) en la ficha, el acta y la vista vigente (incluidas las diferencias); el anticipo del acta tampoco se entrega.
 */
export function categoriaDeFormaDePago(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (!t.trim()) return ''
  if (t.includes('pago unico') || t.includes('unico pago')) return 'Pago único'
  if (t.includes('anticipo')) return t.includes('saldo') ? 'Anticipo y saldo' : 'Con anticipo'
  if (t.includes('vencid')) return 'Mensualidades vencidas'
  if (t.includes('cumplid')) return 'Mensualidades cumplidas'
  if (t.includes('mensual')) return 'Pagos mensuales'
  return 'Otra forma de pago'
}
function sinImportesDeFormaDePago(ficha) {
  if ('formaPago' in ficha.ficha) {
    ficha.ficha.formaPagoCategoria = categoriaDeFormaDePago(ficha.ficha.formaPago)
    delete ficha.ficha.formaPago
  }
  if (ficha.acta) {
    ficha.acta.formaPagoCategoria = categoriaDeFormaDePago(ficha.acta.formaPago)
    delete ficha.acta.formaPago
    delete ficha.acta.anticipo
  }
  const v = ficha.vigente
  if (v?.campos?.formaPago) {
    v.campos.formaPagoCategoria = { valor: categoriaDeFormaDePago(v.campos.formaPago.valor), origen: v.campos.formaPago.origen }
    delete v.campos.formaPago
  }
  if (Array.isArray(v?.diferencias)) v.diferencias = v.diferencias.map((d) => (d.campo === 'formaPago' ? { ...d, campo: 'formaPagoCategoria', contrato: categoriaDeFormaDePago(d.contrato), acta: categoriaDeFormaDePago(d.acta), ...(d.elegible !== undefined ? { elegible: false } : {}) } : d))
}

/** NOVEDAD:contratos-ficha-unica — quita TODO el dinero de la respuesta de la ficha (valor, mensualidad, CDP, RP, cronograma, garantías, impuestos): quien no ve montos no recibe ninguno. */
function sinMontos(ficha, ronda = false, redactar = false) {
  delete ficha.ficha.valorTotal
  delete ficha.ficha.mensualidad
  if (ronda) sinImportesDeFormaDePago(ficha)
  if (ficha.acta) {
    const q = (o) => (o ? { ...o, valor: null } : o)
    Object.assign(ficha.acta, { cdp: q(ficha.acta.cdp), rp: q(ficha.acta.rp), totalCronograma: null, impuestos: (ficha.acta.impuestos ?? []).map((i) => ({ ...i, valorBase: null, valor: null })) })
  }
  // NOVEDAD:contratos-cronograma-saldos (redactar): la descripción de un pago del acta es texto libre del PDF y puede traer importes: a quien no ve montos se le da solo su periodo, sin cifras
  const sinCifras = (x) => (redactar && x.origen !== 'calculado' ? { descripcion: `Pago ${x.item}: del ${(x.desde ?? '').split('-').reverse().join('/')} al ${(x.hasta ?? '').split('-').reverse().join('/')}` } : {})
  if (ficha.cronograma) ficha.cronograma = ficha.cronograma.map((x) => ({ ...x, valor: null, ...sinCifras(x), ...(x.reparto ? { reparto: x.reparto.map((r) => ({ ...r, valor: null })) } : {}) }))
  if (ficha.adiciones) ficha.adiciones = ficha.adiciones.map((x) => ({ ...x, valor: null, rp2: { ...x.rp2, valor: null }, cdp: { ...x.cdp, valor: null }, ...(x.valorContrato !== undefined ? { valorContrato: null } : {}), ...(x.repartoCdp ? { repartoCdp: x.repartoCdp.map((y) => ({ ...y, parte: null, valorCdp: null })) } : {}) })) // NOVEDAD:contratos-adiciones; NOVEDAD:contratos-cronograma-saldos (valor del contrato y reparto por CDP)
  if (ficha.valorContrato) ficha.valorContrato = null // NOVEDAD:contratos-cronograma-saldos
  if (ficha.garantias) ficha.garantias = ficha.garantias.map((g) => ({ ...g, valorAsegurado: null }))
}

// ---------- analizar: uno por petición; NO escribe nada ----------
router.post('/analizar', rateLimit({ name: 'contrato-analizar', max: 300, windowSec: 3600 }), exigir('contratos.cargar'), h(async (req, res) => {
  const texto = req.body?.texto
  if (typeof texto !== 'string' || !texto.trim()) throw new HttpError(400, 'Falta el texto del contrato.')
  if (texto.length > MAX_TEXTO) throw new HttpError(413, 'El texto del contrato es demasiado grande (máximo 200 KB).')
  const r = analizarContrato(texto)
  const a = req.alcance
  const comps = await listarComponentes()
  const permitidos = comps.filter((c) => c.activo && puedeEn(a, c.id)).map(sinComp)
  const out = { ...r, advertencias: [...r.advertencias], componente: null, componentes: permitidos, yaCargado: false, cuentaExistente: false }
  if (!r.ok) return res.json(out)
  const comp = resolverComponente(r.campos.componenteTexto, comps)
  out.componente = comp ? sinComp(comp) : null
  if (!comp) out.advertencias.push({ campo: 'componenteTexto', nivel: 'revisar', mensaje: a.todo ? 'No se reconoció el componente del contrato: queda «sin componente» si no eliges uno.' : 'No se reconoció el componente del contrato: elige uno de los tuyos.' })
  else if (!puedeEn(a, comp.id)) out.advertencias.push({ campo: 'componenteTexto', nivel: 'error', mensaje: 'Este contrato es de otro componente: solo puedes cargar contratos del tuyo.' })
  // solo se dice si el número ya está cargado (el número es único en toda la app) y si la cédula ya tiene cuenta dentro del alcance de quien carga
  const c = r.campos.numeroContrato ? await contratoPorNumero(r.campos.numeroContrato) : null
  out.yaCargado = Boolean(c)
  const u = r.campos.numeroDocumento ? await usuarioPorNombre(r.campos.numeroDocumento) : null
  out.cuentaExistente = Boolean(u && u.rol === 'usuario' && puedeEn(a, u.componenteId))
  res.json(out)
}))

// ---------- guardar: hasta 5 filas, cada una con sus datos ya revisados por la persona ----------
const MOTIVO_GENERICO = 'No se pudo guardar este contrato. Inténtalo de nuevo.'

async function guardarFila(req, fila, indice, comps) {
  const a = req.alcance
  const base = { indice, numeroContrato: String(fila?.numeroContrato ?? '').replace(/\D+/g, '').slice(0, 30) }
  const error = (motivo, errores = []) => ({ ...base, estado: 'error', motivo, errores })
  try {
    const v = validarFicha(fila)
    if (!v.ok) return error(v.errores[0].mensaje, v.errores)
    const f = v.ficha
    // componente: debe existir y ser del alcance de quien carga (el general puede dejarlo «sin componente»)
    const pedido = fila.componenteId === undefined || fila.componenteId === null || fila.componenteId === '' ? null : fila.componenteId
    if (pedido !== null && !Number.isInteger(pedido)) return error('El componente no es válido.', [{ campo: 'componenteId', mensaje: 'El componente no es válido.' }])
    const comp = pedido === null ? null : comps.find((c) => c.id === pedido && c.activo)
    if (pedido !== null && !comp) return error('El componente no existe o está desactivado.', [{ campo: 'componenteId', mensaje: 'El componente no existe o está desactivado.' }])
    if (!a.todo) {
      if (!comp || !a.comps.has(comp.id)) return error('Solo puedes cargar contratos de tu componente: elige uno de los tuyos.', [{ campo: 'componenteId', mensaje: 'Elige uno de tus componentes.' }])
      const delTexto = resolverComponente(f.componenteTexto, comps)
      if (delTexto && delTexto.id !== comp.id) return error('El objeto del contrato dice que es de otro componente: solo puedes cargar contratos del tuyo.', [{ campo: 'componenteTexto', mensaje: 'El contrato es de otro componente.' }])
    }
    const cid = comp?.id ?? null
    const existente = await contratoPorNumero(f.numeroContrato)
    if (existente) return { ...base, estado: 'ya-existia', ...(puedeVer(req.user, existente) ? { contratoId: existente.id } : {}), mensaje: 'Ese contrato ya estaba cargado; no se cambió nada.' }
    const cuenta = await usuarioPorNombre(f.numeroDocumento)
    const { obligaciones, ...ficha } = f
    const r = await crearContratoConCuenta({
      numero: f.numeroContrato,
      ficha,
      obligaciones,
      componenteId: cid,
      cargadoPor: req.user.id,
      usuario: f.numeroDocumento,
      nombre: `${f.nombres} ${f.apellidos}`.trim().slice(0, 80),
      hash: cuenta ? null : await hashClave(crypto.randomBytes(32).toString('base64url')), // contraseña al azar: nadie la conoce, y la cédula nunca es contraseña
      validarCuenta: (u) => {
        if (u.rol !== 'usuario') throw new HttpError(400, 'Esa cédula ya pertenece a una cuenta que no es de una persona contratista.')
        if (!a.todo && !a.comps.has(u.componenteId)) throw new HttpError(400, 'Esa cédula ya tiene una cuenta fuera de tu componente.')
      },
    })
    if (r.estado === 'ya-existia') return { ...base, estado: 'ya-existia', ...(puedeVer(req.user, r.contrato) ? { contratoId: r.contrato.id } : {}), mensaje: 'Ese contrato ya estaba cargado; no se cambió nada.' }
    // Historial: solo «Cargó el contrato N» (nunca montos, cédulas ni datos de contacto)
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: cid, modulo: 'Contratos', accion: `Cargó el contrato ${f.numeroContrato}`, detalle: {}, metodo: 'POST', ruta: '/contratos/guardar', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
    return { ...base, estado: 'creado', contratoId: r.contrato.id, usuario: r.usuario.usuario, cuentaNueva: r.cuentaNueva, componenteId: cid, mensaje: r.cuentaNueva ? 'Contrato cargado y cuenta pendiente creada.' : 'Contrato cargado y agregado a la cuenta que ya existía.' }
  } catch (err) {
    if (err?.expose) return error(err.message)
    console.error('contratos', err?.message)
    return error(MOTIVO_GENERICO)
  }
}

router.post('/guardar', rateLimit({ name: 'contrato-guardar', max: 60, windowSec: 3600 }), exigir('contratos.cargar'), h(async (req, res) => {
  const filas = req.body?.filas
  if (!Array.isArray(filas) || !filas.length) throw new HttpError(400, 'Envía al menos un contrato.')
  if (filas.length > MAX_FILAS) throw new HttpError(400, `Se pueden guardar hasta ${MAX_FILAS} contratos por envío.`)
  const comps = await listarComponentes()
  const resultados = []
  for (const [i, fila] of filas.entries()) {
    resultados.push(fila && typeof fila === 'object' && !Array.isArray(fila) ? await guardarFila(req, fila, i, comps) : { indice: i, numeroContrato: '', estado: 'error', motivo: 'Los datos del contrato no vienen en el formato esperado.', errores: [] })
  }
  res.json({ resultados })
}))

// ---------- NOVEDAD:contratos-actas-inicio: actas de inicio de contratos YA cargados ----------
// Igual que la carga de contratos: el PDF nunca llega aquí (solo su TEXTO) y todo se vuelve a leer y a revisar en el servidor. Permiso individual
// «contratos.actas», que se ejerce solo en el componente del contrato. En el Historial solo queda «Cargó el acta del contrato N».
const paraActa = (c) => ({ numeroContrato: c.numero, numeroDocumento: c.ficha?.numeroDocumento ?? '', valorTotal: c.ficha?.valorTotal ?? null, mensualidad: c.ficha?.mensualidad ?? null, cdpNumero: c.ficha?.cdpNumero ?? '', plazoMeses: c.ficha?.plazoMeses, plazoDias: c.ficha?.plazoDias })
const OTRO_COMPONENTE = 'Ese contrato es de otro componente: solo puedes cargar actas de contratos del tuyo.'
const YA_TIENE_ACTA = 'Ese contrato ya tiene su acta de inicio.'

router.post('/actas/analizar', rateLimit({ name: 'acta-analizar', max: 300, windowSec: 3600 }), exigir('contratos.actas'), h(async (req, res) => {
  const texto = req.body?.texto
  if (typeof texto !== 'string' || !texto.trim()) throw new HttpError(400, 'Falta el texto del acta.')
  if (texto.length > MAX_TEXTO) throw new HttpError(413, 'El texto del acta es demasiado grande (máximo 200 KB).')
  const r = analizarActa(texto)
  const out = { ...r, advertencias: [...r.advertencias], contrato: null, yaCargada: false }
  if (!r.ok) return res.json(out)
  const c = r.campos
  let cont = c.numeroContrato ? await contratoPorNumero(c.numeroContrato) : null
  let fuera = false
  if (cont && !puedeEn(req.alcance, cont.componenteId)) [cont, fuera] = [null, true]
  const existente = cont ? await actaDeContrato(cont.id) : null
  out.yaCargada = Boolean(existente && existente.numeroActa === c.numeroActa)
  if (cont) out.contrato = { id: cont.id, numeroContrato: cont.numero, componenteId: cont.componenteId, componente: nombreComp(await listarComponentes(), cont.componenteId), nombreContratista: `${cont.ficha?.nombres ?? ''} ${cont.ficha?.apellidos ?? ''}`.trim(), tieneActa: Boolean(existente) }
  const elegir = await elegirDatoActivo(req) // NOVEDAD:contratos-elegir-dato: comparación sin ruido (tildes, mayúsculas, puntuación, frase contenida)
  // NOVEDAD:contratos-ficha-unica: una línea por dato común («coincide» o «difiere») y lo que el contrato aporta donde el acta no trae nada
  if (cont && (await fichaUnicaActiva(req))) Object.assign(out, compararComunes({ ...cont.ficha, numeroContrato: cont.numero }, c, { montos: puedeMontos(req.user, cont), suave: elegir }))
  if (cont && elegir && puedeElegir(req.user, cont)) out.elegir = true // NOVEDAD:contratos-elegir-dato: en la ficha podrán elegir cuál dato vale
  let v = verificarActa(c, cont ? paraActa(cont) : null, { tieneActa: Boolean(existente), yaCargada: out.yaCargada })
  if (fuera) v = [{ campo: 'numeroContrato', nivel: 'error', mensaje: OTRO_COMPONENTE }, ...v.filter((x) => !(x.campo === 'numeroContrato' && x.nivel === 'error'))]
  out.advertencias.push(...v)
  res.json(out)
}))

const MOTIVO_ACTA = 'No se pudo guardar esta acta. Inténtalo de nuevo.'
async function guardarActa(req, fila, indice) {
  const a = req.alcance
  const base = { indice, numeroContrato: String(fila?.numeroContrato ?? '').replace(/\D+/g, '').slice(0, 30) }
  const error = (motivo, errores = []) => ({ ...base, estado: 'error', motivo, errores })
  try {
    // NOVEDAD:contratos-ficha-unica: los datos comunes que el acta no trae se toman del contrato antes de revisar (el contrato ya los tiene guardados)
    const unica = await fichaUnicaActiva(req)
    let sinDato = [] // lo que el acta no trajo y se completó con el contrato
    if (unica) {
      const num = String(fila.numeroContrato ?? '').replace(/\D+/g, '')
      const c0 = Number.isInteger(fila.contratoId) ? await contratoPorId(fila.contratoId) : num ? await contratoPorNumero(num) : null
      if (c0) {
        const cmp = compararComunes({ ...c0.ficha, numeroContrato: c0.numero }, fila)
        sinDato = cmp.comunes.filter((x) => x.estado === 'sin-dato').map((x) => x.campo)
        fila = rellenarActa(fila, cmp.relleno)
      }
    }
    const v = validarActa(fila)
    if (!v.ok) return error(v.errores[0].mensaje, v.errores)
    let acta = v.acta
    // el contrato: el que dice contratoId (o, sin él, el del número del acta); debe existir, ser el mismo número y ser del alcance de quien carga
    const pedido = fila.contratoId === undefined || fila.contratoId === null || fila.contratoId === '' ? null : fila.contratoId
    if (pedido !== null && !Number.isInteger(pedido)) return error('El contrato no es válido.', [{ campo: 'contratoId', mensaje: 'El contrato no es válido.' }])
    const cont = pedido === null ? await contratoPorNumero(acta.numeroContrato) : await contratoPorId(pedido)
    if (!cont) return error(`Carga primero el contrato ${acta.numeroContrato}.`, [{ campo: 'numeroContrato', mensaje: `Carga primero el contrato ${acta.numeroContrato}.` }])
    if (cont.numero !== acta.numeroContrato) return error('El acta no es del contrato elegido (el número no coincide).', [{ campo: 'numeroContrato', mensaje: 'El número del contrato del acta no coincide con el contrato elegido.' }])
    if (!puedeEn(a, cont.componenteId)) return error(OTRO_COMPONENTE, [{ campo: 'numeroContrato', mensaje: OTRO_COMPONENTE }])
    const existente = await actaDeContrato(cont.id)
    if (existente && existente.numeroActa === acta.numeroActa) return { ...base, estado: 'ya-existia', ...(puedeVer(req.user, cont) ? { contratoId: cont.id } : {}), mensaje: 'Esa acta ya estaba cargada; no se cambió nada.' }
    if (existente) return error(YA_TIENE_ACTA, [{ campo: 'numeroActa', mensaje: YA_TIENE_ACTA }])
    const problemas = verificarActa(acta, paraActa(cont), { tieneActa: false }).filter((x) => x.nivel === 'error')
    if (problemas.length) return error(problemas[0].mensaje, problemas.map(({ campo, mensaje }) => ({ campo, mensaje })))
    // NOVEDAD:contratos-ficha-unica: del acta se guarda solo lo propio (+ las diferencias con el contrato); lo común vive una sola vez, en el contrato
    if (unica) {
      acta = separarActa(acta, { ...cont.ficha, numeroContrato: cont.numero })
      acta.sinDato = [...new Set([...acta.sinDato, ...sinDato])]
    }
    const r = await guardarActaDeContrato({ contratoId: cont.id, acta, cargadoPor: req.user.id })
    if (r.estado === 'ya-existia') return { ...base, estado: 'ya-existia', ...(puedeVer(req.user, cont) ? { contratoId: cont.id } : {}), mensaje: 'Esa acta ya estaba cargada; no se cambió nada.' }
    if (r.estado === 'conflicto') return error(r.motivo, [{ campo: 'numeroActa', mensaje: r.motivo }])
    if (r.estado !== 'creado') return error(`Carga primero el contrato ${acta.numeroContrato}.`)
    // Historial: solo «Cargó el acta del contrato N» (nunca montos, cédulas ni nombres)
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: cont.componenteId, modulo: 'Contratos', accion: `Cargó el acta del contrato ${cont.numero}`, detalle: {}, metodo: 'POST', ruta: '/contratos/actas/guardar', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
    const cuenta = await usuarioPorId(cont.userId)
    return { ...base, estado: 'creado', ...(puedeVer(req.user, cont) ? { contratoId: cont.id } : {}), cuenta: estadoCuenta(cuenta), cuentaCompleta: r.cuentaCompleta, mensaje: 'Acta cargada: fechas, cronograma y supervisor guardados.' }
  } catch (err) {
    if (err?.expose) return error(err.message)
    console.error('actas', err?.message)
    return error(MOTIVO_ACTA)
  }
}

router.post('/actas/guardar', rateLimit({ name: 'acta-guardar', max: 60, windowSec: 3600 }), exigir('contratos.actas'), h(async (req, res) => {
  const filas = req.body?.filas
  if (!Array.isArray(filas) || !filas.length) throw new HttpError(400, 'Envía al menos un acta.')
  if (filas.length > MAX_FILAS_ACTAS) throw new HttpError(400, `Se pueden guardar hasta ${MAX_FILAS_ACTAS} actas por envío.`)
  const resultados = []
  for (const [i, fila] of filas.entries()) {
    resultados.push(fila && typeof fila === 'object' && !Array.isArray(fila) ? await guardarActa(req, fila, i) : { indice: i, numeroContrato: '', estado: 'error', motivo: 'Los datos del acta no vienen en el formato esperado.', errores: [] })
  }
  res.json({ resultados })
}))

// ---------- NOVEDAD:contratos-adiciones: adiciones y prórrogas de contratos YA cargados y con acta ----------
// Igual que las actas: el PDF nunca llega aquí (solo su TEXTO) y todo se vuelve a leer y a revisar en el servidor. Permiso individual «contratos.adiciones», que se ejerce
// solo en el componente del contrato. La adición NO crea cuentas: extiende el contrato (nuevo fin, valor, pagos nuevos y un RP 2). En el Historial solo queda «Cargó la adición N del contrato N».
const OTRO_COMPONENTE_ADICION = 'Ese contrato es de otro componente: solo puedes cargar adiciones de contratos del tuyo.'
const mensualidadDe = (c) => mensualidadDeFicha(c.ficha)
/** Lo que se necesita del contrato para verificar y calcular la adición. */
async function contextoAdicion(cont) {
  const [acta, adiciones] = [await actaDeContrato(cont.id), await adicionesDeContrato(cont.id)]
  const datosActa = acta ? reconstruirActa(acta.datos, { ...cont.ficha, numeroContrato: cont.numero }) : {}
  const info = {
    numeroDocumento: cont.ficha?.numeroDocumento ?? '',
    valorOriginal: Number.isSafeInteger(cont.ficha?.valorTotal) ? cont.ficha.valorTotal : null,
    valorAdiciones: cont.valorAdiciones ?? 0,
    plazoMeses: Number(cont.ficha?.plazoMeses) || 0,
    plazoDias: Number(cont.ficha?.plazoDias) || 0,
    plazoAdicionalDias: adiciones.reduce((s, x) => s + x.plazoMeses * 30 + x.plazoDias, 0),
    mensualidad: mensualidadDe(cont),
    cdpNumero: cont.ficha?.cdpNumero || datosActa.cdp?.numero || '',
    finActual: cont.fechaFin,
    tieneActa: Boolean(acta),
    numerosAdiciones: adiciones.map((x) => x.numeroAdicion),
  }
  // el RP del tramo anterior (vista previa): el RP 2 de la última adición (si la hay) o el RP del acta. Al GUARDAR se recalcula dentro de la transacción (guardarAdicionDeContrato).
  const rpActa = String(datosActa.rp?.numero ?? '')
  info.diaFinLogico = finLogico360(cont.fechaFin, cont.fechaFinOriginal || cont.fechaFin, info.plazoAdicionalDias) ?? undefined
  return { acta, adiciones, info, rpActa, datosActa, rp1: String(adiciones.at(-1)?.rp2?.numero ?? rpActa) }
}
const calcularDe = (ctx, c, extra = {}) => (ctx.acta && fechaIsoOk(ctx.info.finActual) ? calcularAdicion({ finOriginal: ctx.info.finActual, meses: c.plazoMeses, dias: c.plazoDias, valorAdicion: c.valorAdicion, mensualidad: ctx.info.mensualidad, rp1: ctx.rp1, rp2: c.rp2?.numero ?? '', numeroAdicion: c.numeroAdicion, diaFin: ctx.info.diaFinLogico, ...extra }) : null)
const fechaIsoOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
// NOVEDAD:contratos-cronograma-saldos / contratos-pagos-marcados — el cronograma TAL COMO SE LEE (la misma lista para la ficha, la vista previa y el botón de pagado, para que el número de pago coincida siempre).
// Sin las novedades es exactamente el de antes. Las marcas de pagado solo se usan con «contratos-pagos-marcados»; sin ella se ignoran (aunque haya quedado alguna guardada).
const sinMarca = ({ pagadoEn, pagadoPor, fechaPagoReal, ...resto }) => resto // eslint-disable-line no-unused-vars
async function cronogramaLeido(req, contratoId, rpActa, guardados) {
  const adicionesOn = await contratosAdicionesActivo(req)
  const pagoUnico = adicionesOn && (await adicionesPagoUnicoActivo(req))
  const saldosOn = pagoUnico && (await cronogramaSaldosActivo(req))
  const pagosOn = saldosOn && (await pagosMarcadosActivo(req))
  const crudos = guardados ?? (await pagosDeContrato(contratoId))
  const adics = saldosOn && (await adicionesRp2NumeroDespuesActivo(req)) ? await adicionesDeContrato(contratoId) : null // NOVEDAD:adiciones-rp2-numero-despues: solo con ella aprobada, los pagos guardados sin número de RP 2 se leen con el que se escribió después
  const pagos = pagosOn ? crudos : crudos.map(sinMarca)
  return { adicionesOn, pagoUnico, saldosOn, pagosOn, lista: pagoUnico ? unirPagosAdiciones(pagos, { rpActa, ...(saldosOn ? { saldos: true, adiciones: adics } : {}) }) : crudos }
}
/** Los saldos por RP y por CDP de un contrato, «según los RP cargados» en él (nunca la disponibilidad verificada de la entidad). El CDP inicial sale del MISMO CDP del acta (número y valor); ver saldosDeContrato. */
const saldosDe = (c, datosActa, lista, adics) => saldosDeContrato({ ficha: c.ficha, datosActa, lista, adiciones: adics })
const sinTilde = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

router.post('/adiciones/analizar', rateLimit({ name: 'adicion-analizar', max: 300, windowSec: 3600 }), exigir('contratos.adiciones'), h(async (req, res) => {
  const texto = req.body?.texto
  if (typeof texto !== 'string' || !texto.trim()) throw new HttpError(400, 'Falta el texto de la adición.')
  if (texto.length > MAX_TEXTO) throw new HttpError(413, 'El texto de la adición es demasiado grande (máximo 200 KB).')
  // NOVEDAD:contratos-adiciones-fechas: con ella el lector también entiende el CDP y la fecha de suscripción en formato numérico (dd/mm/aaaa); sin ella, idéntico a hoy
  // NOVEDAD:contratos-adiciones-rp2-valor: con ella, el valor del RP 2 que el anexo no trae se llena con el de la adición (editable)
  const [fechasOn, rp2On, pagoUnicoOn] = [await adicionesFechasActivo(req), await adicionesRp2ValorActivo(req), await adicionesPagoUnicoActivo(req)]
  const saldosOn = pagoUnicoOn && (await cronogramaSaldosActivo(req)) // NOVEDAD:contratos-cronograma-saldos
  const numDespuesOn = saldosOn && (await adicionesRp2NumeroDespuesActivo(req)) // NOVEDAD:adiciones-rp2-numero-despues
  const r = analizarAdicion(texto, fechasOn || rp2On ? { ...(fechasOn ? { fechasNumericas: true } : {}), ...(rp2On ? { rp2Valor: true } : {}) } : undefined)
  const out = { ...r, advertencias: [...r.advertencias], contrato: null, calculo: null, yaCargada: false, ...(rp2On ? { rp2ValorNovedad: true } : {}) } // rp2ValorAuto (solo si se llenó solo) lo trae el lector; rp2ValorNovedad dice que la novedad está aprobada
  if (!r.ok) return res.json(out)
  const c = r.campos
  let cont = c.numeroContrato ? await contratoPorNumero(c.numeroContrato) : null
  let fuera = false
  if (cont && !puedeEn(req.alcance, cont.componenteId)) [cont, fuera] = [null, true]
  const ctx = cont ? await contextoAdicion(cont) : null
  out.yaCargada = Boolean(ctx && ctx.info.numerosAdiciones.includes(Number(c.numeroAdicion)))
  if (cont) {
    out.contrato = { id: cont.id, numeroContrato: cont.numero, componenteId: cont.componenteId, componente: nombreComp(await listarComponentes(), cont.componenteId), nombreContratista: `${cont.ficha?.nombres ?? ''} ${cont.ficha?.apellidos ?? ''}`.trim(), tieneActa: ctx.info.tieneActa, finActual: cont.fechaFin, adiciones: ctx.info.numerosAdiciones.length }
    // lo común con el contrato, una línea por dato: «coincide» o «difiere» (el documento manda)
    const montos = puedeMontos(req.user, cont)
    const nombre = `${cont.ficha?.nombres ?? ''} ${cont.ficha?.apellidos ?? ''}`
    const par = (campo, etiqueta, cv, av, igual) => ({ campo, etiqueta, estado: !av ? 'sin-dato' : igual(cv, av) ? 'coincide' : 'difiere', contrato: String(cv ?? ''), adicion: String(av ?? '') })
    out.comunes = [
      par('contratista', 'Nombre de la persona contratista', nombre, c.contratista, (x, y) => sinTilde(x).split(' ').sort().join(' ') === sinTilde(y).split(' ').sort().join(' ')),
      par('identificacion', 'Documento', cont.ficha?.numeroDocumento, c.identificacion, (x, y) => String(x) === String(y)),
      par('numeroProceso', 'Número del proceso', cont.ficha?.numeroProceso, c.numeroProceso, (x, y) => sinTilde(x).replace(/ /g, '') === sinTilde(y).replace(/ /g, '')),
      par('objeto', 'Objeto', cont.ficha?.objeto, c.objeto, (x, y) => sinTilde(x) === sinTilde(y)),
    ]
    if (montos && ctx.info.valorOriginal !== null && c.valorInicial !== null) out.comunes.push({ campo: 'valorInicial', etiqueta: 'Valor inicial', estado: c.valorInicial === ctx.info.valorOriginal ? 'coincide' : 'difiere', contrato: String(ctx.info.valorOriginal), adicion: String(c.valorInicial), monto: true })
  }
  // NOVEDAD:contratos-adiciones-pago-unico: el último pago del cronograma TAL COMO SE LEE (ya unido), para unir el mes donde cambia el RP y numerar los pagos nuevos
  // NOVEDAD:contratos-cronograma-saldos: con ella, el cronograma se lee con «RP 2 (sin número)» y la unión sin exigir el número del RP 2; sin ella, exactamente el de antes
  const crono = pagoUnicoOn && ctx && !out.yaCargada ? await cronogramaLeido(req, cont.id, ctx.rpActa) : null
  const ultimoPago = crono ? crono.lista.at(-1) ?? null : null
  const calc = ctx && !out.yaCargada ? calcularDe(ctx, c, pagoUnicoOn ? { pagoUnico: true, ultimoPago, ...(saldosOn ? { saldos: true } : {}) } : {}) : null
  if (calc?.ok) out.calculo = { finAnterior: ctx.info.finActual, finNuevo: calc.finNuevo, totalDias: calc.totalDias, filas: calc.filas, suma: calc.suma, diferencia: calc.diferencia, formula: calc.formula, rp1: ctx.rp1, mensualidad: ctx.info.mensualidad, ...(saldosOn ? { saldos: true } : {}), ...(pagoUnicoOn ? { pagoUnico: true, ultimoPago: ultimoPago ? { item: ultimoPago.item, desde: ultimoPago.desde, hasta: ultimoPago.hasta, fecha: ultimoPago.fecha, descripcion: ultimoPago.descripcion, valor: ultimoPago.valor, ...(saldosOn ? { partes: ultimoPago.reparto?.length ?? 0 } : {}) } : null } : {}) }
  let v = verificarAdicion(c, ctx ? ctx.info : null, calc, { yaCargada: out.yaCargada, hoy: hoyColombia(), ...(saldosOn ? { rp2Exigido: true, ...(numDespuesOn ? { rp2NumeroDespues: true } : {}) } : {}) }) // NOVEDAD:contratos-cronograma-saldos: la adición exige su RP 2 con número y valor
  // NOVEDAD:contratos-cronograma-saldos: (1) un pago no puede tener dos adiciones (error, sin cifras: lo ve quien carga adiciones); (2) los saldos «según los RP cargados», el valor del contrato antes y después y con qué CDP se
  // respalda el RP nuevo, solo para quien ve montos de ese contrato. El CDP y el RP nuevo se exigen al guardar; aquí la pantalla pregunta y avisa.
  if (saldosOn && cont && ctx?.acta && !out.yaCargada) {
    const mezclaDos = pagoMezclaDosAdiciones(ultimoPago, calc?.ok ? calc.filas : [])
    if (mezclaDos) v.push({ campo: 'cronograma', nivel: 'error', mensaje: MENSAJE_DOS_ADICIONES(mezclaDos.item) })
    if (ultimoPago?.pagado && calc?.ok && calc.filas[0]?.pago) v.push({ campo: 'cronograma', nivel: 'revisar', mensaje: `El pago ${ultimoPago.item} (el del mes donde cambia el RP) ya está marcado como pagado y se unirá con los días de la adición: quedará en «Revisar» hasta que se pague también la parte nueva. Lo ya pagado no se toca.` })
    if (puedeMontos(req.user, cont)) {
      const s = saldosDe(cont, ctx.datosActa, crono?.lista ?? [], ctx.adiciones)
      const valorRp = Number.isSafeInteger(c.rp2?.valor) ? c.rp2.valor : c.valorAdicion
      out.saldos = { rps: s.rps, cdps: s.cdps, avisos: s.avisos, cdpVigente: s.cdpVigente, cdpAdicion: evaluarCdpAdicion({ cdps: s.cdps, cdp: c.cdp, valorAdicion: c.valorAdicion }), resolucionCdp: resolverCdpAdicion({ cdps: s.cdps, cdpVigente: s.cdpVigente, cdp: c.cdp, valorRp }) }
      out.valorContrato = valorDelContrato({ valorOriginal: ctx.info.valorOriginal, valoresPrevios: ctx.adiciones.map((x) => x.valor), valorAdicion: c.valorAdicion })
    }
    out.saldosNovedad = true
  } else if (saldosOn) out.saldosNovedad = true
  if (numDespuesOn) out.rp2NumeroDespues = true // NOVEDAD:adiciones-rp2-numero-despues
  if (fuera) v = [{ campo: 'numeroContrato', nivel: 'error', mensaje: OTRO_COMPONENTE_ADICION }, ...v.filter((x) => !(x.campo === 'numeroContrato' && x.nivel === 'error'))]
  out.advertencias.push(...v)
  res.json(out)
}))

const MOTIVO_ADICION = 'No se pudo guardar esta adición. Inténtalo de nuevo.'
/** NOVEDAD:contratos-cronograma-saldos — con los datos leídos dentro del bloqueo: con qué CDP se respalda el RP nuevo. → { error } o { datos: { repartoCdp } }. */
function revisarCdp({ ad, cb, pagos, adiciones, ctx, rellenar = false }) {
  const lista = unirPagosAdiciones(pagos, { rpActa: ctx.rpActa, saldos: true, ...(rellenar ? { adiciones } : {}) })
  const s = saldosDeContrato({ ficha: cb.ficha, datosActa: ctx.datosActa, lista, adiciones })
  const r = resolverCdpAdicion({ cdps: s.cdps, cdpVigente: s.cdpVigente, cdp: ad.cdp, valorRp: ad.rp2?.valor ?? ad.valorAdicion, modo: ad.cdpModo ?? '', existente: ad.cdpExistente })
  if (!r.ok) return { error: r.errores[0]?.mensaje ?? 'Revisa el CDP de la adición.' }
  return r.reparto ? { datos: { repartoCdp: r.reparto } } : {}
}
async function guardarAdicion(req, fila, indice) {
  const a = req.alcance
  const base = { indice, numeroContrato: String(fila?.numeroContrato ?? '').replace(/\D+/g, '').slice(0, 30), numeroAdicion: String(fila?.numeroAdicion ?? '').replace(/\D+/g, '').slice(0, 3) }
  const error = (motivo, errores = []) => ({ ...base, estado: 'error', motivo, errores })
  try {
    const v = validarAdicion(fila)
    if (!v.ok) return error(v.errores[0].mensaje, v.errores)
    const ad = v.adicion
    const pedido = fila.contratoId === undefined || fila.contratoId === null || fila.contratoId === '' ? null : fila.contratoId
    if (pedido !== null && !Number.isInteger(pedido)) return error('El contrato no es válido.', [{ campo: 'contratoId', mensaje: 'El contrato no es válido.' }])
    const cont = pedido === null ? await contratoPorNumero(ad.numeroContrato) : await contratoPorId(pedido)
    if (!cont) return error(`Carga primero el contrato ${ad.numeroContrato}.`, [{ campo: 'numeroContrato', mensaje: `Carga primero el contrato ${ad.numeroContrato}.` }])
    if (cont.numero !== ad.numeroContrato) return error('La adición no es del contrato elegido (el número no coincide).', [{ campo: 'numeroContrato', mensaje: 'El número del contrato de la adición no coincide con el contrato elegido.' }])
    if (!puedeEn(a, cont.componenteId)) return error(OTRO_COMPONENTE_ADICION, [{ campo: 'numeroContrato', mensaje: OTRO_COMPONENTE_ADICION }])
    const ctx = await contextoAdicion(cont)
    const quien = { ...(puedeVer(req.user, cont) ? { contratoId: cont.id } : {}) }
    if (ctx.info.numerosAdiciones.includes(Number(ad.numeroAdicion))) return { ...base, estado: 'ya-existia', ...quien, mensaje: 'Esa adición ya estaba cargada; no se cambió nada.' }
    const calc = calcularDe(ctx, ad)
    // NOVEDAD:contratos-cronograma-saldos: lo ya pagado NO se toca (guardar solo agrega pagos nuevos); si el pago del mes del cambio de RP ya estaba pagado y se une con la adición, se avisa para revisar
    const leido = await cronogramaLeido(req, cont.id, ctx.rpActa)
    const antes = leido.saldosOn ? leido.lista.at(-1) ?? null : null
    const mezcla = Boolean(antes?.pagado) && Boolean(calcularDe(ctx, ad, { pagoUnico: true, saldos: true, ultimoPago: antes })?.filas?.[0]?.pago)
    const numDespues = leido.saldosOn && (await adicionesRp2NumeroDespuesActivo(req)) // NOVEDAD:adiciones-rp2-numero-despues
    const problemas = verificarAdicion(ad, ctx.info, calc, { hoy: hoyColombia(), ...(leido.saldosOn ? { rp2Exigido: true, ...(numDespues ? { rp2NumeroDespues: true } : {}) } : {}) }).filter((x) => x.nivel === 'error') // NOVEDAD:contratos-cronograma-saldos: RP 2 con número y valor
    if (problemas.length) return error(problemas[0].mensaje, problemas.map(({ campo, mensaje }) => ({ campo, mensaje })))
    const hoy = hoyColombia()
    // NOVEDAD:contratos-cronograma-saldos — las reglas se revisan con el contrato BLOQUEADO (dentro de la transacción): RP 2 con número y valor, un pago no puede tener dos adiciones y el RP nuevo se respalda con un CDP
    // que alcanza (si no cabe en el disponible del existente: CDP nuevo que lo cubra todo, o el gasto dividido; el reparto por CDP se guarda con la adición, existente primero y nuevo después). Sin la novedad, nada de esto.
    const reglas = leido.saldosOn ? { rp2Exigido: true, rp2NumeroDespues: numDespues, unaPorPago: true, revisar: ({ contrato: cb, pagos, adiciones }) => revisarCdp({ ad, cb, pagos, adiciones, ctx, rellenar: numDespues }) } : null
    const r = await guardarAdicionDeContrato({ contratoId: cont.id, adicion: ad, mensualidad: ctx.info.mensualidad, rpActa: ctx.rpActa, cargadoPor: req.user.id, hoy, ronda: await rondaActiva(req), reglas })
    if (r.estado === 'ya-existia') return { ...base, estado: 'ya-existia', ...quien, mensaje: 'Esa adición ya estaba cargada; no se cambió nada.' }
    if (r.estado === 'conflicto' || r.estado === 'sin-acta') return error(r.motivo)
    if (r.estado !== 'creado') return error(`Carga primero el contrato ${ad.numeroContrato}.`)
    // Historial: solo «Cargó la adición N del contrato N» (nunca montos, cédulas ni nombres)
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: cont.componenteId, modulo: 'Contratos', accion: `Cargó la adición ${ad.numeroAdicion} del contrato ${cont.numero}`, detalle: {}, metodo: 'POST', ruta: '/contratos/adiciones/guardar', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
    return {
      ...base, estado: 'creado', ...quien, nuevoFin: r.calculo.finNuevo, reactivada: r.reactivada,
      ...(r.preguntarActivar ? { preguntarActivar: { contratoId: cont.id, numeroContrato: cont.numero, nuevoFin: r.calculo.finNuevo } } : {}),
      mensaje: 'Adición cargada: nuevo fin, valor y pagos nuevos guardados.',
      ...(mezcla ? { revisarPago: true, aviso: `Revisar: el pago ${antes.item} ya estaba pagado y ahora incluye días de la adición. Lo ya pagado no se cambió.` } : {}),
    }
  } catch (err) {
    if (err?.expose) return error(err.message)
    console.error('adiciones', err?.message)
    return error(MOTIVO_ADICION)
  }
}

router.post('/adiciones/guardar', rateLimit({ name: 'adicion-guardar', max: 60, windowSec: 3600 }), exigir('contratos.adiciones'), h(async (req, res) => {
  const filas = req.body?.filas
  if (!Array.isArray(filas) || !filas.length) throw new HttpError(400, 'Envía al menos una adición.')
  if (filas.length > MAX_FILAS_ADICIONES) throw new HttpError(400, `Se pueden guardar hasta ${MAX_FILAS_ADICIONES} adiciones por envío.`)
  const resultados = []
  for (const [i, fila] of filas.entries()) {
    resultados.push(fila && typeof fila === 'object' && !Array.isArray(fila) ? await guardarAdicion(req, fila, i) : { indice: i, numeroContrato: '', estado: 'error', motivo: 'Los datos de la adición no vienen en el formato esperado.', errores: [] })
  }
  res.json({ resultados })
}))

// Activar A PETICIÓN la cuenta que alguien inactivó a mano y que ahora tiene contrato vigente por una adición. Nunca es automático: la persona lo decide.
// Quien puede: el administrador general y quien tiene «contratos.adiciones» dentro del componente del contrato. Revalida (cuenta inactiva y fin de hoy en adelante); es idempotente.
router.post('/:id/activar-cuenta', rateLimit({ name: 'contrato-activar-cuenta', max: 120, windowSec: 3600 }), h(async (req, res) => {
  const id = Number(req.params.id)
  const c = Number.isInteger(id) && id > 0 ? await contratoPorId(id) : null
  const alc = alcanceContratos(req.user, 'contratos.adiciones')
  if (!alc) throw new HttpError(403, 'No tienes permiso para esto.', { code: 'NO_PERM' })
  if (!c || !puedeEn(alc, c.componenteId)) throw new HttpError(404, NO_ENCONTRADO)
  const r = await activarCuentaDeContrato({ contratoId: c.id, hoy: hoyColombia(), ronda: await rondaActiva(req) })
  if (r.estado === 'sin-contrato') throw new HttpError(404, NO_ENCONTRADO)
  if (r.estado === 'no-aplica') throw new HttpError(409, 'Esa cuenta todavía no se activó por su enlace: no se puede activar desde aquí.')
  if (r.estado === 'fin-pasado') throw new HttpError(409, `El contrato ${r.fin ? `terminó el ${fechaLarga(r.fin)}` : 'no tiene fecha de fin'}: la cuenta no se puede activar.`)
  if (r.estado === 'activada') {
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: c.componenteId, modulo: 'Contratos', accion: `Activó la cuenta del contrato ${c.numero}`, detalle: {}, metodo: 'POST', ruta: `/contratos/${c.id}/activar-cuenta`, ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  }
  res.json({ ok: true, estado: r.estado, fin: r.fin ?? null })
}))

const MAX_LOTE_ACTIVACION = 30

// ---------- NOVEDAD:primer-ingreso-cedula: el enlace de primer ingreso ----------
// Quien tiene «contratos.activar» (o el administrador general) confirma el correo de la persona y le manda un enlace de UN SOLO USO, solo cuando su
// cuenta está «completa» (contrato Y acta). El enlace se guarda como hash (nunca en claro) y vence a los 7 días; reenviar invalida el anterior.
// Sin correo configurado se dice claro; solo el administrador general puede copiar el enlace (una vez, en esa respuesta). En el Historial solo queda
// «Envió el enlace de primer ingreso del contrato N» (nunca la cédula, el correo ni el enlace).
const exigirActivar = exigir('contratos.activar')
const baseApp = (req) => process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`
const MSJ_SIN_ACTA = 'Este contrato todavía no tiene su acta de inicio: cárgala primero y después manda el enlace.'
const MSJ_NO_MAIL = 'El correo de la app no está configurado. Avísale al proveedor.'

/** Manda (o reenvía) el enlace de un contrato. → { estado: 'enviado' | 'sin-envio' | 'sin-correo' | 'no-aplica' | 'error', motivo?, code?, enlace?, vence? } */
async function enviarEnlace(req, c, correoPedido, { general = false, soloCompletas = false, soloFicha = false } = {}) {
  const cuenta = await usuarioPorId(c.userId)
  if (!cuenta || cuenta.rol !== 'usuario') return { estado: 'no-aplica', motivo: 'Esa cuenta no es de una persona contratista.' }
  if (cuenta.acceso === 'activa') return { estado: 'no-aplica', motivo: 'Esta cuenta ya está activa.' }
  if (cuenta.acceso === 'pendiente' || !(await actaDeContrato(c.id))) return { estado: 'no-aplica', motivo: MSJ_SIN_ACTA }
  if (!['completa', 'invitada'].includes(cuenta.acceso) || (soloCompletas && cuenta.acceso !== 'completa')) return { estado: 'no-aplica', motivo: cuenta.acceso === 'invitada' ? 'Ya se le mandó el enlace: para reenviarlo abre la ficha del contrato.' : 'Esta cuenta no se activa con enlace.' }
  const { fin } = await vigenciaDeCuenta(cuenta.id)
  if (fin && hoyColombia() > fin) return { estado: 'no-aplica', motivo: `El contrato terminó el ${fechaLarga(fin)}: ya no se puede activar la cuenta.` }
  // NOVEDAD:seguridad-ronda-1 — quien solo tiene «contratos.activar» manda el enlace ÚNICAMENTE al correo ya guardado en la ficha del contrato: uno distinto se rechaza (sin correo, sin invitación y sin
  // cambiar la ficha); y si la ficha no tiene correo no puede enviar. Escribir o cambiar el correo es solo del administrador general y del administrador de componente de ESE componente.
  const guardado = String(c.ficha?.correo ?? '').trim().toLowerCase()
  if (soloFicha) {
    const pedido = String(correoPedido ?? '').trim().toLowerCase()
    if (pedido && pedido !== guardado) return { estado: 'sin-permiso', code: 'CORREO_SOLO_ADMIN', motivo: 'Solo un administrador puede cambiar el correo del contrato. El enlace se manda únicamente al correo que ya está guardado en la ficha.' }
    if (!guardado) return { estado: 'sin-correo', code: 'SIN_CORREO', motivo: 'El contrato no tiene correo; pídele a un administrador que lo escriba.' }
  }
  const correo = soloFicha ? guardado : String(correoPedido ?? c.ficha?.correo ?? '').trim().toLowerCase()
  if (!correo) return { estado: 'sin-correo', motivo: 'Falta el correo de la persona: escríbelo en la ficha del contrato.' }
  if (!CORREO_OK.test(correo) || correo.length > 254) return { estado: 'sin-correo', motivo: 'El correo no es válido: corrígelo en la ficha del contrato.' }
  if ((await sumarIntento(`activacion-envio|${c.id}`, 3600)).cuenta > 5) return { estado: 'error', code: 'DEMASIADOS_ENVIOS', motivo: 'Ya se mandaron varios enlaces para este contrato en la última hora. Espera un rato.' }
  const token = nuevoToken()
  const enlace = `${baseApp(req)}/#/primer-ingreso?token=${token}`
  let fallo = null
  try {
    await enviarCorreo({
      para: correo,
      asunto: 'Activa tu cuenta — Secretaría de Salud',
      texto: `Hola, ${cuenta.nombre}.\n\nTu contrato con la Secretaría de Salud ya tiene su acta de inicio. Para activar tu cuenta y elegir tu contraseña, abre este enlace:\n\n${enlace}\n\nEl enlace sirve una sola vez y vence en ${DIAS_ENLACE} días. Si no lo esperabas, ignora este mensaje.`,
    })
  } catch (err) {
    fallo = err
  }
  const motivoFallo = fallo && (fallo.code === 'NO_MAIL' ? MSJ_NO_MAIL : fallo.expose ? fallo.message : 'No se pudo enviar el correo. Inténtalo de nuevo más tarde.')
  if (fallo && !general) return { estado: 'error', code: fallo.code === 'NO_MAIL' ? 'NO_MAIL' : 'CORREO_NO_ENVIADO', motivo: motivoFallo }
  if (fallo) console.error('primer ingreso: correo', fallo?.message)
  const r = await crearActivacion({ contratoId: c.id, tokenHash: sha(token), correo, vence: Date.now() + DIAS_ENLACE * 86400000, creadoPor: req.user.id, observado: (await rondaActiva(req)) ? { soloFicha, correo: guardado, hash: cuenta.hash, activo: cuenta.activo, rev: cuenta.activacionRev ?? 0 } : null }) // NOVEDAD:seguridad-ronda-1: lo que se vio al empezar se comprueba bajo el bloqueo
  if (r.estado !== 'creado') return { estado: 'no-aplica', motivo: r.estado === 'cambio' ? 'La cuenta o el correo del contrato cambiaron mientras se enviaba: abre la ficha otra vez.' : 'El estado de la cuenta cambió: abre la ficha otra vez.' }
  await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: c.componenteId, modulo: 'Contratos', accion: `${fallo ? 'Generó' : 'Envió'} el enlace de primer ingreso del contrato ${c.numero}`, detalle: {}, metodo: 'POST', ruta: '/contratos/activacion', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  if (fallo) return { estado: 'sin-envio', code: fallo.code === 'NO_MAIL' ? 'NO_MAIL' : 'CORREO_NO_ENVIADO', motivo: motivoFallo, enlace, vence: r.activacion.vence }
  return { estado: 'enviado', vence: r.activacion.vence }
}
/** NOVEDAD:seguridad-ronda-1 — ¿solo puede mandar al correo ya guardado? Sí, salvo el administrador general y el administrador de componente de ESE componente. */
const soloCorreoGuardado = async (req, c) => (await rondaActiva(req)) && !(req.alcance.todo || (esAdminComponente(req.user) && puedeEn(req.alcance, c.componenteId)))
const comoError = (r) => new HttpError(r.code === 'NO_MAIL' ? 503 : r.code === 'DEMASIADOS_ENVIOS' ? 429 : r.estado === 'sin-permiso' ? 403 : r.estado === 'sin-correo' ? 400 : r.estado === 'no-aplica' ? 409 : 502, r.motivo, { code: r.code ?? (r.estado === 'sin-correo' ? 'SIN_CORREO' : 'NO_APLICA') })

router.post('/activacion/lote', rateLimit({ name: 'activacion-lote', max: 20, windowSec: 3600 }), exigirActivar, h(async (req, res) => {
  const ids = req.body?.ids
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Elige al menos un contrato.')
  if (ids.length > MAX_LOTE_ACTIVACION) throw new HttpError(400, `Se pueden mandar hasta ${MAX_LOTE_ACTIVACION} enlaces por envío.`)
  if (ids.some((x) => !Number.isInteger(x) || x < 1)) throw new HttpError(400, 'Los contratos no vienen en el formato esperado.')
  if (!(await correoListo())) throw new HttpError(503, MSJ_NO_MAIL, { code: 'NO_MAIL' })
  const resultados = []
  for (const id of [...new Set(ids)]) {
    const c = await contratoPorId(id)
    if (!c || !puedeEn(req.alcance, c.componenteId)) {
      resultados.push({ contratoId: id, numeroContrato: '', estado: 'error', mensaje: NO_ENCONTRADO })
      continue
    }
    try {
      const r = await enviarEnlace(req, c, undefined, { soloCompletas: true, soloFicha: await soloCorreoGuardado(req, c) })
      resultados.push({ contratoId: id, numeroContrato: c.numero, estado: r.estado, mensaje: r.estado === 'enviado' ? 'Enlace enviado.' : r.motivo })
    } catch (err) {
      console.error('activacion', err?.message)
      resultados.push({ contratoId: id, numeroContrato: c.numero, estado: 'error', mensaje: 'No se pudo mandar este enlace. Inténtalo de nuevo.' })
    }
  }
  res.json({ resultados })
}))

router.post('/:id/activacion', rateLimit({ name: 'activacion-enviar', max: 60, windowSec: 3600 }), exigirActivar, h(async (req, res) => {
  const id = Number(req.params.id)
  const c = Number.isInteger(id) && id > 0 ? await contratoPorId(id) : null
  if (!c || !puedeEn(req.alcance, c.componenteId)) throw new HttpError(404, NO_ENCONTRADO)
  const pedido = req.body?.correo
  if (pedido !== undefined && typeof pedido !== 'string') throw new HttpError(400, 'El correo no es válido.')
  const r = await enviarEnlace(req, c, pedido, { general: req.alcance.todo, soloFicha: await soloCorreoGuardado(req, c) })
  if (r.estado === 'enviado') return res.json({ ok: true, enviado: true, cuenta: 'invitada', vence: r.vence, mensaje: 'Enlace enviado. Sirve una sola vez y vence en 7 días.' })
  // sin correo configurado: solo el administrador general recibe el enlace para copiarlo (una vez, aquí; no se vuelve a mostrar)
  if (r.estado === 'sin-envio') return res.json({ ok: true, enviado: false, cuenta: 'invitada', code: r.code, mensaje: `${r.motivo} Copia el enlace y mándaselo por otro medio: no se vuelve a mostrar.`, enlace: r.enlace, vence: r.vence })
  throw comoError(r)
}))

// ---------- lista y ficha ----------
const nombreComp = (comps, id) => comps.find((c) => c.id === id)?.nombre ?? null
const estadoCuenta = (u) => u?.acceso ?? 'activa'

router.get('/', rateLimit({ name: 'contrato-lista', max: 300, windowSec: 900 }), h(async (req, res) => {
  const comps = await listarComponentes()
  const visibles = (await listarContratos()).filter((c) => puedeVer(req.user, c))
  const cuentas = new Map()
  const contratos = []
  // NOVEDAD:seguridad-ronda-1 / NOVEDAD:contratos-cronograma-saldos: con cualquiera de las dos (y con la ficha única) la lista solo trae el dinero de los contratos donde la persona ya puede verlo, igual que la ficha; sin ella, idéntica a hoy
  const ocultarMontos = ((await rondaActiva(req)) || (await cronogramaSaldosActivo(req))) && (await fichaUnicaActiva(req)) // NOVEDAD:contratos-cronograma-saldos: la lista también oculta los montos de lo que no se ve, aunque la ronda de seguridad no esté aprobada
  for (const c of visibles) {
    if (!cuentas.has(c.userId)) cuentas.set(c.userId, await usuarioPorId(c.userId))
    const f = c.ficha
    contratos.push({ id: c.id, numeroContrato: c.numero, numeroProceso: f.numeroProceso ?? '', nombres: f.nombres ?? '', apellidos: f.apellidos ?? '', numeroDocumento: f.numeroDocumento ?? '', componenteId: c.componenteId, componente: nombreComp(comps, c.componenteId), valorTotal: ocultarMontos && !puedeMontos(req.user, c) ? null : f.valorTotal ?? null, mensualidad: ocultarMontos && !puedeMontos(req.user, c) ? null : f.mensualidad ?? null, plazoMeses: f.plazoMeses ?? 0, plazoDias: f.plazoDias ?? 0, cuenta: estadoCuenta(cuentas.get(c.userId)), creado: c.creado })
  }
  const cargar = alcanceContratos(req.user, 'contratos.cargar')
  const ver = alcanceContratos(req.user, 'contratos.ver')
  // NOVEDAD:primer-ingreso-cedula: solo con la novedad aprobada y el permiso; sin ella la respuesta es idéntica a hoy
  const activar = (await primerIngresoActivo(req)) && alcanceContratos(req.user, 'contratos.activar') ? { puedeActivar: true } : {}
  res.json({ contratos, ...activar, puedeCargar: Boolean(cargar), puedeVer: Boolean(ver), general: Boolean(cargar?.todo), componentes: cargar ? comps.filter((c) => c.activo && puedeEn(cargar, c.id)).map(sinComp) : [] })
}))

// NOVEDAD:contratos-mi-ficha — «Mi contrato»: los contratos de quien entra (solo los suyos, sea cual sea su rol) con sus PDF guardados. La ficha se lee con GET /:id y cada PDF con
// GET /api/archivos-pdf/:id, que ya revisan que sea la persona titular. Los PDF solo salen con el almacén de PDF aprobado (sin él, `pdfs` no existe).
router.get('/mios', rateLimit({ name: 'contrato-mios', max: 300, windowSec: 900 }), h(async (req, res) => {
  const comps = await listarComponentes()
  const conPdf = hasDevKey(req) || (await novedadActiva('almacen-pdf-neutro')) // la misma condición con la que existe la descarga
  const contratos = []
  for (const c of await contratosDeUsuario(req.user.id)) {
    const pdfs = conPdf ? (await pdfsDeContrato(c.id)).map((x) => ({ id: x.id, tipo: x.tipo, adicion: x.tipo === 'adicion' ? Number(x.referencia.split(':')[1]) || null : null, nombre: x.nombre, tamano: x.tamano, guardado: x.subidoEn })) : null
    contratos.push({ id: c.id, numeroContrato: c.numero, componente: nombreComp(comps, c.componenteId), ...(pdfs ? { pdfs } : {}) })
  }
  res.json({ contratos })
}))

// NOVEDAD:contratos-elegir-dato — elegir (o quitar la elección de) cuál dato vale cuando el contrato y el acta difieren. Solo guarda la elección: el dato del contrato y el del acta no se tocan.
router.put('/:id/eleccion', rateLimit({ name: 'contrato-eleccion', max: 120, windowSec: 900 }), h(async (req, res) => {
  const id = Number(req.params.id)
  const c = Number.isInteger(id) && id > 0 ? await contratoPorId(id) : null
  if (!c || !puedeElegir(req.user, c)) throw new HttpError(404, NO_ENCONTRADO)
  const { campo, valor } = req.body ?? {}
  if (typeof campo !== 'string' || !COMUNES.some((x) => x.campo === campo && x.visible !== false && !x.monto)) throw new HttpError(400, 'Ese dato no se puede elegir.')
  if (valor !== null && valor !== 'contrato' && valor !== 'acta') throw new HttpError(400, 'Elige el dato del contrato o el del acta.')
  const acta = await actaDeContrato(c.id)
  const fichaC = { ...c.ficha, numeroContrato: c.numero }
  const v = mezclarContratoActa({ ficha: fichaC, acta: acta ? reconstruirActa(acta.datos, fichaC) : null, montos: false, suave: true })
  // solo se puede elegir lo que de verdad difiere (para quitar la elección no hace falta)
  if (valor !== null && !v.diferencias.some((x) => x.campo === campo)) throw new HttpError(409, 'Ese dato ya no difiere entre el contrato y el acta.')
  const r = await fijarEleccion({ contratoId: c.id, campo, valor, userId: req.user.id })
  if (r.estado === 'sin-contrato') throw new HttpError(404, NO_ENCONTRADO)
  if (r.estado === 'cambiado') {
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: c.componenteId, modulo: 'Contratos', accion: valor === null ? `Volvió al dato automático del contrato ${c.numero}` : `Eligió el dato del ${valor === 'acta' ? 'acta' : 'contrato'} del contrato ${c.numero}`, detalle: {}, metodo: 'PUT', ruta: '/contratos/eleccion', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  }
  res.json({ ok: true, estado: r.estado })
}))

// NOVEDAD:contratos-pagos-marcados — marcar un pago del cronograma como pagado (o quitar la marca). Permiso individual «contratos.pagos», dentro del componente del contrato. El pago se
// busca por su número TAL COMO SE LEE en la ficha (el servidor recalcula el cronograma: no confía en ningún id del cliente). Solo se escribe quién, cuándo y la fecha de pago real (opcional): ni el
// valor ni el reparto ni lo demás. En el Historial solo queda «Marcó como pagado el pago N del contrato N» (nunca montos, cédulas ni nombres).
router.put('/:id/pagos', rateLimit({ name: 'contrato-pagos', max: 240, windowSec: 900 }), h(async (req, res) => {
  const id = Number(req.params.id)
  const c = Number.isInteger(id) && id > 0 ? await contratoPorId(id) : null
  const alc = alcanceContratos(req.user, 'contratos.pagos')
  if (!alc) throw new HttpError(403, 'No tienes permiso para esto.', { code: 'NO_PERM' })
  if (!c || !puedeEn(alc, c.componenteId)) throw new HttpError(404, NO_ENCONTRADO)
  const { item, pagado, fechaPago, ref } = req.body ?? {}
  if (!Number.isInteger(item) || item < 1 || item > 1000) throw new HttpError(400, 'Elige un pago de la lista.')
  if (typeof pagado !== 'boolean') throw new HttpError(400, 'Di si el pago está pagado o no.')
  if (typeof ref !== 'string' || !/^[0-9a-f]{24}$/.test(ref)) throw new HttpError(400, 'Falta la referencia del pago: abre la ficha otra vez e inténtalo de nuevo.', { code: 'SIN_REFERENCIA' })
  let fecha = ''
  if (fechaPago !== undefined && fechaPago !== null && fechaPago !== '') {
    if (typeof fechaPago !== 'string' || !fechaIsoValida(fechaPago.trim())) throw new HttpError(400, 'La fecha de pago debe ser una fecha válida (día/mes/año).')
    fecha = fechaPago.trim()
    if (fecha > hoyVentana()) throw new HttpError(400, 'La fecha de pago no puede ser de un día que todavía no llega.')
  }
  const acta = await actaDeContrato(c.id)
  if (!acta) throw new HttpError(409, 'Este contrato todavía no tiene su acta de inicio: no hay cronograma de pagos.')
  const datosActa = reconstruirActa(acta.datos, { ...c.ficha, numeroContrato: c.numero })
  const rpActa = String(datosActa.rp?.numero ?? '')
  const k = await cronogramaLeido(req, c.id, rpActa)
  if (!k.pagosOn) throw new HttpError(403, 'Esta opción no está disponible.', { code: 'NOVELTY_PENDING' })
  const p = k.lista.find((x) => x.item === item)
  if (!p || !p.ids?.length) throw new HttpError(404, 'Ese pago no existe.')
  // la ventana de marcado (marcar y quitar la marca siguen la misma): los pagos de un mes, del día 1 al 10 del mes siguiente (hora de Colombia); fuera de ella solo el administrador general
  const ven = ventanaDePago({ hasta: p.hasta, hoy: hoyVentana() })
  if (!ven.abierta && !alc.todo) throw new HttpError(403, ven.mensaje, { code: 'FUERA_DE_VENTANA' })
  // el pago se vuelve a armar DENTRO del bloqueo del contrato y se compara con la referencia que la persona vio; ahí mismo se revisan los topes de los RP afectados
  const revisar = ({ pagos, adiciones, pago, pagado: marcar }) => {
    if (!marcar) return null
    const antes = saldosDe(c, datosActa, pagos, adiciones)
    const despues = saldosDe(c, datosActa, pagos.map((x) => (x.item === pago.item ? { ...x, pagado: true, reparto: x.reparto?.map((r) => ({ ...r, pagado: true })) } : x)), adiciones)
    for (const [i, d] of despues.rps.entries()) {
      if (d.pagado > antes.rps[i].pagado && d.valor !== null && d.pagado > d.valor) return { motivo: `No se puede marcar este pago: el ${d.clave}${d.numero ? ` (${d.numero})` : ''} quedaría con más pagado que su valor. Revisa el valor del RP o el cronograma.` }
    }
    return null
  }
  const r = await marcarPagosDeContrato({ contratoId: c.id, item, ref, pagado, fechaPago: pagado ? fecha : '', userId: req.user.id, rpActa, revisar, rellenar: await adicionesRp2NumeroDespuesActivo(req) })
  if (r.estado === 'sin-contrato') throw new HttpError(404, NO_ENCONTRADO)
  if (r.estado === 'sin-pago') throw new HttpError(404, 'Ese pago no existe.')
  if (r.estado === 'cambio') throw new HttpError(409, 'Este pago cambió mientras lo mirabas (por ejemplo, se cargó una adición): abre la ficha otra vez y revísalo antes de marcarlo.', { code: 'PAGO_CAMBIO' })
  if (r.estado === 'tope') throw new HttpError(409, r.motivo, { code: 'TOPE_RP' })
  if (r.estado === 'cambiado') {
    await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: c.componenteId, modulo: 'Contratos', accion: pagado ? `Marcó como pagado el pago ${item} del contrato ${c.numero}` : `Quitó la marca de pagado del pago ${item} del contrato ${c.numero}`, detalle: {}, metodo: 'PUT', ruta: '/contratos/pagos', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  }
  res.json({ ok: true, estado: r.estado, pagado })
}))

// NOVEDAD:adiciones-rp2-numero-despues — escribir DESPUÉS el número del RP 2 de una adición que se guardó sin él. Mismo permiso y misma frontera de componente que cargar adiciones («contratos.adiciones» o el administrador general).
// Cuerpo { numero }: solo dígitos (1 a 12). Se escribe UNA vez (si ya tiene número, 409 y no se cambia nada) y no puede repetir el RP del acta ni el de otra adición del contrato; se revisa con el contrato bloqueado. Solo se guarda el número:
// los pagos se leen con él (lo ya pagado no se toca). En el Historial solo queda «Escribió el número del RP 2 de la adición N del contrato N» (nunca el número ni montos, cédulas o nombres).
router.put('/:id/adiciones/:n/rp2', rateLimit({ name: 'contrato-rp2-numero', max: 120, windowSec: 900 }), h(async (req, res) => {
  const alc = alcanceContratos(req.user, 'contratos.adiciones') // primero el permiso: sin él no se revela si el contrato existe
  if (!alc) throw new HttpError(403, 'No tienes permiso para esto.', { code: 'NO_PERM' })
  const id = /^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : 0
  const c = id > 0 && id <= 2147483647 ? await contratoPorId(id) : null // entero positivo dentro del rango de PostgreSQL (int4)
  if (!c || !puedeEn(alc, c.componenteId)) throw new HttpError(404, NO_ENCONTRADO)
  const n = /^\d{1,3}$/.test(req.params.n) ? Number(req.params.n) : 0
  if (n < 1) throw new HttpError(404, 'Esa adición no existe.')
  const numero = req.body?.numero
  if (typeof numero !== 'string' || !/^\d{1,12}$/.test(numero.trim())) throw new HttpError(400, 'El número del RP 2 lleva solo números (hasta 12).')
  const acta = await actaDeContrato(c.id)
  const rpActa = acta ? String(reconstruirActa(acta.datos, { ...c.ficha, numeroContrato: c.numero }).rp?.numero ?? '') : ''
  const r = await escribirRp2DeAdicion({ contratoId: c.id, numeroAdicion: n, numero: numero.trim(), rpActa })
  if (r.estado === 'sin-contrato') throw new HttpError(404, NO_ENCONTRADO)
  if (r.estado === 'sin-adicion') throw new HttpError(404, 'Esa adición no existe.')
  if (r.estado === 'ya-tiene') throw new HttpError(409, 'Esa adición ya tiene el número del RP 2: no se cambia desde aquí.', { code: 'RP2_YA_TIENE' })
  if (r.estado === 'repetido') throw new HttpError(409, 'Ese número ya es el de otro RP de este contrato. Revísalo.', { code: 'RP2_REPETIDO' })
  await agregarHistorial({ userId: req.user.id, nombre: req.user.nombre, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: c.componenteId, modulo: 'Contratos', accion: `Escribió el número del RP 2 de la adición ${n} del contrato ${c.numero}`, detalle: {}, metodo: 'PUT', ruta: '/contratos/adiciones/rp2', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  res.json({ ok: true, estado: r.estado })
}))

router.get('/:id', rateLimit({ name: 'contrato-ficha', max: 300, windowSec: 900 }), h(async (req, res) => {
  const id = Number(req.params.id)
  const c = Number.isInteger(id) && id > 0 ? await contratoPorId(id) : null
  if (!c || !puedeVer(req.user, c)) throw new HttpError(404, NO_ENCONTRADO)
  const [comps, cuenta, quien] = [await listarComponentes(), await usuarioPorId(c.userId), await usuarioPorId(c.cargadoPor)]
  const ficha = { id: c.id, numeroContrato: c.numero, componenteId: c.componenteId, componente: nombreComp(comps, c.componenteId), usuario: cuenta?.usuario ?? null, cuenta: estadoCuenta(cuenta), cargadoPor: quien?.nombre ?? null, creado: c.creado, actualizado: c.actualizado, ficha: { ...c.ficha, obligaciones: c.obligaciones }, propio: c.userId === req.user.id }
  // NOVEDAD:contratos-actas-inicio: con ella la ficha trae las fechas, el acta (sin números de firma), el supervisor actual, el cronograma y las garantías; sin ella, idéntica a hoy
  if (await contratosActasActivo(req)) {
    const [acta, pagos, supervisores] = [await actaDeContrato(c.id), await pagosDeContrato(c.id), await supervisoresDeContrato(c.id)]
    // capa de lectura: un acta guardada con «contratos-ficha-unica» se vuelve a completar con los datos del contrato; las anteriores se leen tal cual
    const datosActa = acta ? reconstruirActa(acta.datos, { ...c.ficha, numeroContrato: c.numero }) : {}
    // NOVEDAD:contratos-adiciones; NOVEDAD:contratos-adiciones-pago-unico: el cronograma se lee con el mes de cambio de RP unido (lo guardado no cambia); NOVEDAD:contratos-cronograma-saldos / contratos-pagos-marcados (ver cronogramaLeido)
    const { adicionesOn, pagoUnico, saldosOn, pagosOn, lista: cronogramaLista } = await cronogramaLeido(req, c.id, String(datosActa.rp?.numero ?? ''), pagos)
    const alcPagos = pagosOn ? alcanceContratos(req.user, 'contratos.pagos') : null
    const hoyBogota = hoyVentana()
    // NOVEDAD:contratos-pagos-marcados: la ventana de marcado de cada pago (el botón sale deshabilitado con este texto; el administrador general puede igual) y la fecha de pago real propuesta
    const ventanaDe = (p, hoy, general) => { const v = ventanaDePago({ hasta: p.hasta, hoy }); return { abierta: v.abierta, puede: v.abierta || general, mensaje: v.mensaje, fechaSugerida: v.fechaSugerida } }
    const puedePagos = Boolean(alcPagos && puedeEn(alcPagos, c.componenteId))
    const nombresPago = new Map()
    if (puedePagos) for (const p of cronogramaLista) if (p.pagado && p.pagadoPor && !nombresPago.has(p.pagadoPor)) nombresPago.set(p.pagadoPor, (await usuarioPorId(p.pagadoPor))?.nombre ?? null)
    Object.assign(ficha, {
      fechas: { suscripcion: c.fechaSuscripcion, inicio: c.fechaInicio, fin: c.fechaFin },
      acta: acta ? { numeroActa: acta.numeroActa, formato: datosActa.formato ?? '', numeroContratoSecop: datosActa.numeroContratoSecop ?? '', modalidad: datosActa.modalidad ?? '', tipoContratacion: datosActa.tipoContratacion ?? '', numeroProceso: datosActa.numeroProceso ?? '', anticipo: c.anticipo, formaPago: datosActa.formaPago ?? '', cdp: datosActa.cdp ?? null, rp: datosActa.rp ?? null, rubro: datosActa.rubro ?? '', concepto: datosActa.concepto ?? '', totalCronograma: datosActa.totalCronograma ?? null, impuestos: acta.impuestos, cargadoPor: (await usuarioPorId(acta.cargadoPor))?.nombre ?? null, creado: acta.creado } : null,
      supervisor: ((s) => (s ? { nombre: s.nombre, desde: s.desde ?? null } : null))(supervisores.find((s) => s.actual)),
      // el reparto sale SOLO con sus claves de siempre: `pagado` únicamente con «contratos-pagos-marcados» y nunca las internas (tramo); con la referencia y la ventana solo para quien puede marcar
      cronograma: cronogramaLista.map((p) => ({ item: p.item, fecha: p.fecha, descripcion: p.descripcion, desde: p.desde, hasta: p.hasta, valor: p.valor, origen: p.origen, ...(adicionesOn && p.reparto?.length ? { reparto: p.reparto.map((r) => ({ rp: r.rp, valor: r.valor, dias: r.dias, adicion: r.adicion, ...(pagosOn ? { pagado: Boolean(r.pagado) } : {}) })) } : {}), ...(pagoUnico ? { rp: p.rp } : {}), ...(saldosOn ? { unido: p.unido === true } : {}), ...(pagosOn ? { pagado: Boolean(p.pagado), ...(p.pagado ? { pagadoEn: p.pagadoEn ?? null, fechaPagoReal: p.fechaPagoReal || '', ...(puedePagos ? { pagadoPor: nombresPago.get(p.pagadoPor) ?? null } : {}) } : {}), ...(p.pagadoParcial ? { pagadoParcial: true } : {}), ...(puedePagos ? { ref: referenciaDePago(p), ventana: ventanaDe(p, hoyBogota, alcPagos.todo) } : {}) } : {}) })),
      garantias: acta ? acta.garantias : [],
      ...(pagoUnico ? { pagoUnico: true } : {}),
      ...(saldosOn ? { saldosNovedad: true } : {}),
      ...(puedePagos ? { puedePagos: true } : {}),
    })
    // NOVEDAD:contratos-cronograma-saldos: los saldos por RP y por CDP solo para quien ve montos de ESTE contrato (el resto no recibe ninguno); «según los RP cargados»
    if (saldosOn && acta && puedeMontos(req.user, c)) {
      const s = saldosDe(c, datosActa, cronogramaLista, await adicionesDeContrato(c.id))
      ficha.saldos = { rps: s.rps, cdps: s.cdps, avisos: s.avisos, periodos: s.periodos, verificacionRp1: s.verificacionRp1, cdpVigente: s.cdpVigente }
    }
    // NOVEDAD:contratos-ficha-unica: contrato y acta mezclados (el acta manda), cada dato una vez y con su origen; los montos solo para quien ya puede ver dinero. Sin la novedad no existe `vigente`.
    if (await fichaUnicaActiva(req)) {
      const montos = puedeMontos(req.user, c)
      // NOVEDAD:contratos-elegir-dato: sin ruido y con la elección guardada (quien puede elegir recibe `puedeElegir`; sin la novedad la respuesta es la de antes)
      const elegir = await elegirDatoActivo(req)
      ficha.vigente = mezclarContratoActa({ ficha: { ...c.ficha, numeroContrato: c.numero }, acta: acta ? datosActa : null, montos, ...(elegir ? { suave: true, elecciones: c.elecciones } : {}) })
      if (elegir) ficha.vigente.puedeElegir = puedeElegir(req.user, c)
      // NOVEDAD:contratos-adiciones: con la novedad la ficha trae las adiciones (con su RP 2), las fechas «inicio / fin original / fin vigente» y el plazo y el valor vigentes
      if (adicionesOn) {
        const adics = await adicionesDeContrato(c.id)
        ficha.adiciones = adics.map((x, i) => ({ numeroAdicion: x.numeroAdicion, plazoMeses: x.plazoMeses, plazoDias: x.plazoDias, valor: x.valor, finAnterior: x.finAnterior, finNuevo: x.finNuevo, rp2: x.rp2, cdp: x.cdp, fechaSuscripcion: x.datos?.fechaSuscripcion ?? '', creado: x.creado,
          // NOVEDAD:contratos-cronograma-saldos: el valor de cada RP va aparte; lo que cambia con la adición es el valor del CONTRATO (antes → después) y con qué CDP se respalda su RP (existente primero, nuevo después)
          ...(saldosOn ? { valorContrato: valorDelContrato({ valorOriginal: c.ficha?.valorTotal, valoresPrevios: adics.slice(0, i).map((y) => y.valor), valorAdicion: x.valor }), ...(Array.isArray(x.datos?.repartoCdp) ? { repartoCdp: x.datos.repartoCdp } : {}) } : {}) }))
        if (saldosOn && adics.length) ficha.valorContrato = valorDelContrato({ valorOriginal: c.ficha?.valorTotal, valoresPrevios: adics.map((y) => y.valor), valorAdicion: null })
        if (adics.length) {
          ficha.fechas.finOriginal = c.fechaFinOriginal ?? adics[0].finAnterior
          aplicarAdiciones(ficha.vigente, { adiciones: adics, plazo: { meses: Number(c.ficha?.plazoMeses) || 0, dias: Number(c.ficha?.plazoDias) || 0 }, valorOriginal: c.ficha?.valorTotal, finVigente: c.fechaFin, finOriginal: c.fechaFinOriginal ?? adics[0].finAnterior, montos })
        }
        // la cuenta que alguien inactivó a mano y cuyo contrato sigue vigente por una adición: quien puede decide si la activa (nunca es automático)
        const alc = alcanceContratos(req.user, 'contratos.adiciones')
        // NOVEDAD:adiciones-rp2-numero-despues: quien puede cargar adiciones en este componente puede escribir el número del RP 2 que falta (solo si hay una adición sin número)
        if (saldosOn && alc && puedeEn(alc, c.componenteId) && adics.some((x) => !x.rp2?.numero) && (await adicionesRp2NumeroDespuesActivo(req))) ficha.puedeEscribirRp2 = true
        if (adics.length && alc && puedeEn(alc, c.componenteId) && cuenta?.acceso === 'activa' && cuenta.activo === false && c.fechaFin && c.fechaFin >= hoyColombia()) ficha.activarCuenta = { puede: true, nuevoFin: c.fechaFin, desactivadaPor: cuenta.desactivadaPorVencimiento ? 'vencimiento' : 'persona' }
      }
      // NOVEDAD:mi-contrato-mas-claro: a la persona titular que no puede elegir el dato no le llegan las diferencias entre el contrato y el acta (es una revisión interna)
      if (c.userId === req.user.id && !puedeElegir(req.user, c) && (await novedadActiva('mi-contrato-mas-claro'))) ficha.vigente.diferencias = []
      if (!montos) sinMontos(ficha, (await rondaActiva(req)) || saldosOn, saldosOn) // NOVEDAD:seguridad-ronda-1 / NOVEDAD:contratos-cronograma-saldos: también sin importes en la forma de pago, el anticipo ni los textos libres del cronograma
    }
  } else if (await fichaUnicaActiva(req) && !puedeMontos(req.user, c)) sinMontos(ficha, await rondaActiva(req))
  // NOVEDAD:primer-ingreso-cedula: quien puede mandar el enlace ve el correo por confirmar y el estado del último enlace (nunca el enlace ni su hash)
  const activar = (await primerIngresoActivo(req)) ? alcanceContratos(req.user, 'contratos.activar') : null
  if (activar && puedeEn(activar, c.componenteId)) {
    const ult = await ultimaActivacionDeUsuario(c.userId)
    ficha.activacion = { puede: ['completa', 'invitada'].includes(cuenta?.acceso), correo: c.ficha?.correo ?? '', enviado: ult?.creado ?? null, vence: ult?.estado === 'vigente' ? ult.vence : null, estado: ult?.estado ?? null }
  }
  res.json({ contrato: ficha })
}))

export default router
