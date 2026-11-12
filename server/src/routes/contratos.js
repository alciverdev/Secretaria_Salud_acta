import crypto from 'node:crypto'
import { Router } from 'express'
import { analizarContrato, MAX_FILAS, MAX_TEXTO, resolverComponente, validarFicha } from '../../../shared/contratos/index.js'
import { hashClave, requireAuth, requireIdentidad } from '../auth.js'
import { agregarHistorial, contratoPorId, contratoPorNumero, crearContratoConCuenta, listarComponentes, listarContratos, usuarioPorId, usuarioPorNombre } from '../datos.js'
import { alcanceContratos } from '../gestion.js'
import { requireNovedad } from '../guardNovedad.js'
import { clientIp, HttpError, rateLimit } from '../security.js'

// NOVEDAD:contratos-carga — carga de contratos iniciales. El PDF nunca llega aquí: la web manda solo su TEXTO, y el servidor lo vuelve a leer
// (analizar) y revisa TODO otra vez al guardar (guardar), sin confiar en lo que diga el cliente. Cada contrato crea la ficha y la cuenta
// «pendiente» de la persona (usuario = cédula, sin ingreso, contraseña al azar que nadie conoce).
// Permisos individuales: «contratos.cargar» y «contratos.ver», que se ejercen solo dentro del componente de quien los tiene (el administrador general, en todos).
// La persona siempre puede ver su PROPIA ficha. En el Historial solo queda «Cargó el contrato N» (nunca montos, cédulas ni datos de contacto).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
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
  res.json({ contrato: { id: c.id, numeroContrato: c.numero, componenteId: c.componenteId, componente: nombreComp(comps, c.componenteId), usuario: cuenta?.usuario ?? null, cuenta: estadoCuenta(cuenta), cargadoPor: quien?.nombre ?? null, creado: c.creado, actualizado: c.actualizado, ficha: { ...c.ficha, obligaciones: c.obligaciones }, propio: c.userId === req.user.id } })
}))

export default router
