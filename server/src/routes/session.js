import crypto from 'node:crypto'
import { Router } from 'express'
import { borrarIntento, sumarIntento, verIntento } from '../intentos.js'
import { claveCorrecta, claveRevocado, crearToken, cuentaBorrada, deSesion, hashClave, requireAuth, tokenCanonico, validarClave, venceToken } from '../auth.js'
import { registrarSesion, usuarioPorNombre } from '../datos.js'
import { novedadAprobada } from '../../../shared/control.js'
import { requireNovedad } from '../guardNovedad.js'
import { readContent } from '../store.js'
import { novedadActiva } from '../novedadCache.js'
import { conContrato } from '../miFicha.js' // NOVEDAD:contratos-mi-ficha
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { actualizarPropio } from '../escrituraPropia.js' // NOVEDAD:seguridad-ronda-1
import { clientIp, HttpError, rateLimit, redDe } from '../security.js'
import { cuentaVencida, MENSAJE_VENCIDA } from '../activacion.js' // NOVEDAD:primer-ingreso-cedula

// Entrar con usuario y contraseña, ver quién soy y cambiar mi contraseña. Existe solo con la novedad «Usuarios y contraseñas» aprobada.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('usuarios-acceso'))

// Bloqueo temporal del usuario: tras FALLOS_MAX intentos fallidos en VENTANA segundos, ese usuario no entra hasta que pase el tiempo
// (aunque cambie de IP). Vale igual si el usuario no existe, para no revelar cuáles existen.
const FALLOS_MAX = 8
const VENTANA = 900
const claveBloqueo = (usuario) => `login-usuario|${usuario.slice(0, 80)}`
// NOVEDAD:acceso-bloqueo-justo — con ella los fallos se cuentan por usuario + IP: una IP con FALLOS_MAX fallos queda bloqueada para ese usuario, pero
// la clave BUENA desde otra IP sigue entrando (nadie deja fuera al administrador a propósito). Además un contador por usuario (desde cualquier IP):
// tras GLOBAL_MAX fallos en la ventana la respuesta se retrasa cada vez más (tope RETARDO_MAX ms), pero NUNCA se rechaza una clave correcta.
// Vale igual si el usuario no existe (mismos contadores y mismos tiempos), para no revelar cuáles existen.
const GLOBAL_MAX = 30
const RETARDO_PASO = 250
const RETARDO_MAX = 3000
const claveBloqueoIp = (usuario, ip) => `login-usuario|${usuario.slice(0, 80)}|${ip}`
const claveGlobal = (usuario) => `login-global|${usuario.slice(0, 80)}`
export const retardoLogin = (cuenta) => (cuenta >= GLOBAL_MAX ? Math.min(RETARDO_MAX, (cuenta - GLOBAL_MAX + 1) * RETARDO_PASO) : 0)
const esperar = (ms) => (ms > 0 ? new Promise((ok) => setTimeout(ok, ms)) : null)
// hash de una contraseña al azar: si el usuario no existe se compara igual contra él, y la respuesta tarda lo mismo
let hashFalso = null
const falso = () => (hashFalso ??= hashClave(crypto.randomBytes(18).toString('base64url')))

// NOVEDAD:seguridad-ronda-1 — con ella, las dos cuentas de intentos de ingreso agrupan las direcciones IPv6 por red /64 (una persona con IPv6 recibe miles de direcciones de su /64:
// contarlas por separado dejaría repetir los intentos sin fin); IPv4 sigue por dirección. Sin ella, por dirección completa como hoy.
const origenLogin = async (req) => ((await rondaActiva(req)) ? redDe(clientIp(req)) : clientIp(req))
router.post('/', rateLimit({ name: 'login', max: 10, windowSec: 900, origen: origenLogin }), h(async (req, res) => {
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase()
  const clave = String(req.body?.clave ?? '')
  const justo = await novedadActiva('acceso-bloqueo-justo') // NOVEDAD:acceso-bloqueo-justo
  const ip = await origenLogin(req)
  const bloqueo = justo ? claveBloqueoIp(usuario, ip) : claveBloqueo(usuario)
  if (usuario) {
    const b = await verIntento(bloqueo)
    if (b.cuenta >= FALLOS_MAX) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((b.reinicio - Date.now()) / 1000))))
      throw new HttpError(429, 'Este usuario quedó bloqueado unos minutos por demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo.', { code: 'USUARIO_BLOQUEADO' })
    }
  }
  const retardo = justo && usuario ? retardoLogin((await verIntento(claveGlobal(usuario))).cuenta) : 0 // NOVEDAD:acceso-bloqueo-justo
  const u = usuario && clave ? await usuarioPorNombre(usuario) : null
  const bien = await claveCorrecta(clave, u ? u.hash : await falso())
  // mismo mensaje si el usuario no existe o la clave está mal (no se revela cuál)
  // NOVEDAD:seguridad-ronda-1: una cuenta a la que ya se le borraron los datos personales no inicia sesión (mismo mensaje y mismos contadores que una clave mala)
  if (!u || !bien || (u && (await rondaActiva(req)) && cuentaBorrada(u))) {
    await esperar(retardo) // el retardo es solo para respuestas de fallo: una clave correcta nunca espera
    if (usuario) {
      await sumarIntento(bloqueo, VENTANA)
      if (justo) await sumarIntento(claveGlobal(usuario), VENTANA) // NOVEDAD:acceso-bloqueo-justo
    }
    throw new HttpError(401, 'Usuario o contraseña incorrectos.')
  }
  await borrarIntento(bloqueo)
  // NOVEDAD:primer-ingreso-cedula: la cuenta activada por enlace cuyo contrato ya terminó queda desactivada (no se borra) y lo dice claro; sin la novedad no hace nada
  const termino = await cuentaVencida(u)
  if (termino) throw new HttpError(403, MENSAJE_VENCIDA(termino), { code: 'CONTRATO_TERMINADO' })
  if (!u.activo) throw new HttpError(403, 'Este usuario está desactivado. Habla con el administrador.')
  // la entrada /admin es solo para el administrador (se revisa después de la contraseña, para no revelar quién es administrador)
  if (req.body?.admin === true && u.rol !== 'admin' && novedadAprobada(await readContent(), 'admin-entrada-propia')) throw new HttpError(403, 'Esta entrada es solo para el administrador. Entra desde la dirección normal de la app.', { code: 'NOT_ADMIN' })
  req.user = u // para el historial: quién entró
  await readContent() // al administrador de componente se le muestran sus permisos según lo aprobado en el Centro
  const entro = (await registrarSesion(u.id)) ?? u
  res.json({ token: crearToken(u), usuario: await conContrato(deSesion(await comoAntigua(entro))) })
}))

/**
 * «Guía por módulo»: las cuentas que ya existían antes de que se aprobara esa novedad no tienen «última sesión» registrada, pero NO son
 * personas nuevas: cuentan como antiguas desde la fecha de aprobación (solo ven lo que se agregue después). Es nueva la cuenta creada
 * después de esa fecha.
 */
async function comoAntigua(u) {
  if (u.sesionPrevia) return u
  const aprobada = (await readContent())?.devNovedades?.['guia-por-modulo']
  const fecha = typeof aprobada === 'string' && !Number.isNaN(Date.parse(aprobada)) ? aprobada : null
  return fecha && u.creado && Date.parse(u.creado) < Date.parse(fecha) ? { ...u, sesionPrevia: fecha } : u
}

router.get('/', requireAuth, h(async (req, res) => res.json({ usuario: await conContrato(deSesion(await comoAntigua(req.user))) })))

router.put('/clave', requireAuth, rateLimit({ name: 'clave', max: 10, windowSec: 900 }), h(async (req, res) => {
  if (!(await claveCorrecta(String(req.body?.actual ?? ''), req.user.hash))) throw new HttpError(400, 'La contraseña actual no es correcta.')
  const nueva = validarClave(req.body?.nueva, { usuario: req.user.usuario, nombre: req.user.nombre })
  const u = await actualizarPropio(req, req.user.id, { hash: await hashClave(nueva) })
  // la sesión anterior deja de servir: se entrega una nueva
  res.json({ token: crearToken(u), usuario: await conContrato(deSesion(await comoAntigua(u))) })
}))

// NOVEDAD:sesion-cierre-real — cerrar sesión revoca ese token en el servidor (ya no sirve aunque alguien lo haya copiado). La web nueva lo llama al salir;
// los clientes viejos (APK incluida) no lo llaman y siguen igual: su token vence a los 30 días o al cambiar la contraseña.
router.post('/salir', requireNovedad('sesion-cierre-real'), requireAuth, h(async (req, res) => {
  const crudo = String(req.headers.authorization ?? '').slice(7)
  const token = (await rondaActiva(req)) ? tokenCanonico(crudo) : crudo // NOVEDAD:seguridad-ronda-1: se revoca la forma canónica «datos.firma»
  const resta = Math.max(60, venceToken(token) - Math.floor(Date.now() / 1000))
  await sumarIntento(claveRevocado(token), resta)
  res.json({ ok: true })
}))

export default router
