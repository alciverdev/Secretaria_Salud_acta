import crypto from 'node:crypto'
import { Router } from 'express'
import { analizarActa, analizarContrato, MAX_FILAS, MAX_FILAS_ACTAS, MAX_TEXTO, resolverComponente, validarActa, validarFicha, verificarActa } from '../../../shared/contratos/index.js'
import { hashClave, requireAuth, requireIdentidad } from '../auth.js'
import { actaDeContrato, agregarHistorial, contratoPorId, contratoPorNumero, crearContratoConCuenta, guardarActaDeContrato, listarComponentes, listarContratos, pagosDeContrato, supervisoresDeContrato, usuarioPorId, usuarioPorNombre } from '../datos.js'
import { alcanceContratos, contratosActasActivo } from '../gestion.js'
import { requireNovedad } from '../guardNovedad.js'
import { clientIp, HttpError, rateLimit } from '../security.js'

// NOVEDAD:contratos-carga — carga de contratos iniciales. El PDF nunca llega aquí: la web manda solo su TEXTO, y el servidor lo vuelve a leer
// (analizar) y revisa TODO otra vez al guardar (guardar), sin confiar en lo que diga el cliente. Cada contrato crea la ficha y la cuenta
// «pendiente» de la persona (usuario = cédula, sin ingreso, contraseña al azar que nadie conoce).
// Permisos individuales: «contratos.cargar» y «contratos.ver», que se ejercen solo dentro del componente de quien los tiene (el administrador general, en todos).
// La persona siempre puede ver su PROPIA ficha. En el Historial solo queda «Cargó el contrato N» (nunca montos, cédulas ni datos de contacto).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
// NOVEDAD:contratos-actas-inicio — todo lo de /actas responde 403 NOVELTY_PENDING sin su novedad (antes de pedir sesión y sin tocar nada)
router.use('/actas', requireNovedad('contratos-actas-inicio'))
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
  return Boolean(cargar && c.cargadoPor === user.id && puedeEn(cargar, c.componenteId))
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
    const v = validarActa(fila)
    if (!v.ok) return error(v.errores[0].mensaje, v.errores)
    const acta = v.acta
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

// ---------- lista y ficha ----------
const nombreComp = (comps, id) => comps.find((c) => c.id === id)?.nombre ?? null
const estadoCuenta = (u) => u?.acceso ?? 'activa'

router.get('/', rateLimit({ name: 'contrato-lista', max: 300, windowSec: 900 }), h(async (req, res) => {
  const comps = await listarComponentes()
  const visibles = (await listarContratos()).filter((c) => puedeVer(req.user, c))
  const cuentas = new Map()
  const contratos = []
  for (const c of visibles) {
    if (!cuentas.has(c.userId)) cuentas.set(c.userId, await usuarioPorId(c.userId))
    const f = c.ficha
    contratos.push({ id: c.id, numeroContrato: c.numero, numeroProceso: f.numeroProceso ?? '', nombres: f.nombres ?? '', apellidos: f.apellidos ?? '', numeroDocumento: f.numeroDocumento ?? '', componenteId: c.componenteId, componente: nombreComp(comps, c.componenteId), valorTotal: f.valorTotal ?? null, mensualidad: f.mensualidad ?? null, plazoMeses: f.plazoMeses ?? 0, plazoDias: f.plazoDias ?? 0, cuenta: estadoCuenta(cuentas.get(c.userId)), creado: c.creado })
  }
  const cargar = alcanceContratos(req.user, 'contratos.cargar')
  const ver = alcanceContratos(req.user, 'contratos.ver')
  res.json({ contratos, puedeCargar: Boolean(cargar), puedeVer: Boolean(ver), general: Boolean(cargar?.todo), componentes: cargar ? comps.filter((c) => c.activo && puedeEn(cargar, c.id)).map(sinComp) : [] })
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
    Object.assign(ficha, {
      fechas: { suscripcion: c.fechaSuscripcion, inicio: c.fechaInicio, fin: c.fechaFin },
      acta: acta ? { numeroActa: acta.numeroActa, formato: acta.datos.formato ?? '', numeroContratoSecop: acta.datos.numeroContratoSecop ?? '', modalidad: acta.datos.modalidad ?? '', tipoContratacion: acta.datos.tipoContratacion ?? '', numeroProceso: acta.datos.numeroProceso ?? '', anticipo: c.anticipo, formaPago: acta.datos.formaPago ?? '', cdp: acta.datos.cdp ?? null, rp: acta.datos.rp ?? null, rubro: acta.datos.rubro ?? '', concepto: acta.datos.concepto ?? '', totalCronograma: acta.datos.totalCronograma ?? null, impuestos: acta.impuestos, cargadoPor: (await usuarioPorId(acta.cargadoPor))?.nombre ?? null, creado: acta.creado } : null,
      supervisor: ((s) => (s ? { nombre: s.nombre, desde: s.desde ?? null } : null))(supervisores.find((s) => s.actual)),
      cronograma: pagos.map((p) => ({ item: p.item, fecha: p.fecha, descripcion: p.descripcion, desde: p.desde, hasta: p.hasta, valor: p.valor, origen: p.origen })),
      garantias: acta ? acta.garantias : [],
    })
  }
  res.json({ contrato: ficha })
}))

export default router
