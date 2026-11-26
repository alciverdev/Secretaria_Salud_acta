import { Router } from 'express'
import { novedadAprobada } from '../../../shared/control.js'
import { CORREO_OK, claveSegura } from '../../../shared/identidad.js'
import { crearToken, deSesion, hashClave, validarClave } from '../auth.js'
import { activarCuenta, agregarHistorial, consultarActivacion, registrarSesion, vigenciaDeCuenta } from '../datos.js'
import { MENSAJE_ANTES, MENSAJE_DESPUES, hoyColombia, sha, tokenConForma } from '../activacion.js'
import { requireNovedad } from '../guardNovedad.js'
import { sumarIntento, borrarIntento } from '../intentos.js'
import { readContent } from '../store.js'
import { clientIp, HttpError, rateLimit } from '../security.js'
import { mandarEnlace } from './identidad.js'
import { conContrato } from '../miFicha.js' // NOVEDAD:contratos-mi-ficha
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1

// NOVEDAD:primer-ingreso-cedula — página pública del enlace de primer ingreso (no pide sesión). El enlace es de UN SOLO USO: solo se guarda su hash.
// Lo que se responde es idéntico para un enlace inválido, vencido, usado o reemplazado (no se filtra nada), todas las respuestas tardan lo mismo
// como mínimo, y hay límite de intentos por IP y por enlace (con los mismos contadores del inicio de sesión). El enlace nunca se escribe en el
// Historial ni en los registros del servidor.
const router = Router()
const h = (fn) => async (req, res, next) => {
  const t0 = Date.now()
  let resultado
  let error
  try {
    resultado = await fn(req)
  } catch (err) {
    error = err
  }
  // retardo uniforme: ni la rapidez de la respuesta dice si el enlace existía
  await new Promise((ok) => setTimeout(ok, Math.max(0, MINIMO_MS - (Date.now() - t0))))
  if (error) return next(error)
  res.json(resultado)
}
const MINIMO_MS = 400
const MAX_POR_ENLACE = 20

router.use(requireNovedad('primer-ingreso-cedula'))
router.use(rateLimit({ name: 'primer-ingreso', max: 40, windowSec: 900 }))

const invalido = () => new HttpError(400, 'Este enlace no sirve: ya se usó, venció o no es válido. Pide uno nuevo a quien administra tu contrato.', { code: 'ENLACE_INVALIDO' })

/** Cuenta el intento contra ESE enlace (exista o no: así el contador no dice nada). */
async function contar(token) {
  const hh = await sumarIntento(`primer-ingreso-token|${sha(String(token ?? '').slice(0, 200))}`, 3600)
  if (hh.cuenta > MAX_POR_ENLACE) throw new HttpError(429, 'Demasiados intentos con este enlace. Espera un rato e inténtalo de nuevo.', { code: 'DEMASIADOS_INTENTOS' })
}

/** El enlace vigente y la persona de la cuenta invitada, o null (inválido, usado, reemplazado o vencido: todo igual). */
async function resolver(token, req) {
  if (!tokenConForma(token)) return null
  const r = await consultarActivacion(sha(token))
  // NOVEDAD:seguridad-ronda-1: una persona a la que ya se le borraron los datos no se reactiva con un enlace que había quedado vigente
  if (r?.usuario?.borrado?.hecho && (await rondaActiva(req))) return null
  if (!r || r.activacion.estado !== 'vigente' || Date.parse(r.activacion.vence) <= Date.now() || !r.usuario || r.usuario.acceso !== 'invitada') return null
  return r
}

// ---------- ver si el enlace sirve (no cambia nada) ----------
router.post('/validar', h(async (req) => {
  const token = req.body?.token
  await contar(token)
  const r = await resolver(token, req)
  if (!r) throw invalido()
  const { inicio, fin } = await vigenciaDeCuenta(r.usuario.id)
  const hoy = hoyColombia()
  const bloqueo = inicio && hoy < inicio ? MENSAJE_ANTES(inicio) : fin && hoy > fin ? MENSAJE_DESPUES(fin) : null
  return { ok: true, nombre: r.usuario.nombre, correo: r.activacion.correo, ...(bloqueo ? { bloqueo } : {}) }
}))

// ---------- activar: contraseña nueva + correo; gasta el enlace y entra ----------
router.post('/completar', h(async (req) => {
  const b = req.body ?? {}
  await contar(b.token)
  const r = await resolver(b.token, req)
  if (!r) throw invalido()
  const u = r.usuario
  const clave = typeof b.clave === 'string' ? b.clave : ''
  if (!clave || clave !== b.clave2) throw new HttpError(400, 'Las dos contraseñas no son iguales.')
  if (!claveSegura(clave)) throw new HttpError(400, 'La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial.')
  validarClave(clave, { usuario: u.usuario, nombre: u.nombre })
  const correo = typeof b.correo === 'string' ? b.correo.trim().toLowerCase() : ''
  if (!CORREO_OK.test(correo) || correo.length > 254) throw new HttpError(400, 'Escribe un correo válido.')
  if (b.acepto !== true) throw new HttpError(400, 'Para seguir debes autorizar el tratamiento de tus datos.')
  const contenido = await readContent()
  const conIdentidad = novedadAprobada(contenido, 'identidad-verificacion')
  // el correo del enlace ya quedó comprobado (el enlace llegó ahí): si lo deja igual, la validación sigue en la cédula; si lo cambia, hay que confirmar el nuevo
  const cambio = correo !== r.activacion.correo
  const ahora = new Date().toISOString()
  const hash = await hashClave(clave)
  const res = await activarCuenta({
    tokenHash: sha(b.token),
    hash,
    correo,
    hoy: hoyColombia(),
    ...(conIdentidad ? { identidad: cambio ? 'correo' : 'cedula' } : {}),
    identidadInfo: { autorizacion: ahora, ...(conIdentidad && !cambio ? { correoVerificado: ahora } : {}) },
    rechazarBorrados: await rondaActiva(req), // NOVEDAD:seguridad-ronda-1
  })
  if (res.estado === 'invalido') throw invalido()
  if (res.estado === 'antes') throw new HttpError(403, MENSAJE_ANTES(res.inicio), { code: 'CONTRATO_NO_EMPIEZA' })
  if (res.estado === 'despues') throw new HttpError(403, MENSAJE_DESPUES(res.fin), { code: 'CONTRATO_TERMINADO' })
  await borrarIntento(`primer-ingreso-token|${sha(String(b.token).slice(0, 200))}`)
  const nueva = res.usuario
  if (conIdentidad && cambio) await mandarEnlace(req, nueva, correo).catch((err) => console.error('primer ingreso', err?.message))
  // Historial: solo «Activó su cuenta» (nunca la cédula, el correo ni el enlace)
  await agregarHistorial({ userId: nueva.id, nombre: nueva.nombre, rol: nueva.rol, componenteId: nueva.componenteId ?? null, objetivo: null, objetivoComponenteId: nueva.componenteId ?? null, modulo: 'Contratos', accion: 'Activó su cuenta', detalle: {}, metodo: 'POST', ruta: '/primer-ingreso/completar', ip: clientIp(req).slice(0, 60) }).catch((err) => console.error('historial', err?.message))
  const entro = (await registrarSesion(nueva.id)) ?? nueva
  return { token: crearToken(entro), usuario: await conContrato(deSesion(entro)) }
}))

export default router
