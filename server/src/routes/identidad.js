import crypto from 'node:crypto'
import { Router } from 'express'
import { CEDULA_OK, CORREO_OK, MISMA_PERSONA, claveSegura, distancia, limpiarCedula } from '../../../shared/identidad.js'
import { cifrar, cifrarTexto, descifrar, descifrarTexto } from '../archivos.js'
import { crearToken, hashClave, publico, requireAuth, requireIdentidad } from '../auth.js'
import { exigirGestiona, gestiona, requireGestion } from '../gestion.js'
import { enviarCorreo } from '../correo.js'
import { actualizarUsuario, avisarAdmins, crearAviso, huellaArchivos, leerArchivo, usuarioPorCorreoToken, usuarioPorId } from '../datos.js'
import { imagenSana } from '../imagenes.js'
import { novedadAprobada } from '../../../shared/control.js'
import { requireNovedad, sinArchivo } from '../guardNovedad.js'
import { readContent } from '../store.js'
import { rondaActiva, siRonda } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { actualizarPropio, guardarPropio } from '../escrituraPropia.js' // NOVEDAD:seguridad-ronda-1
import { HttpError, rateLimit } from '../security.js'

// Validación de identidad (novedad «identidad-verificacion»). Al entrar por primera vez con el usuario que le dio el administrador,
// la persona: 1) escribe su cédula (dos veces), una contraseña segura (dos veces) y su correo (dos veces); su usuario pasa a ser la cédula;
// 2) confirma el correo con el enlace que le llega; 3) carga la cédula en PDF (se revisa que el número coincida y se toma la cara);
// 4) carga o toma su foto con fondo blanco (se compara con la cara de la cédula). El análisis corre en el dispositivo con modelos abiertos;
// aquí se guardan los archivos cifrados, se calcula la distancia entre rostros y se decide: verificada, o en revisión del administrador.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('identidad-verificacion'))

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')
// la dirección de los enlaces: APP_URL si está configurada (nunca una cabecera que pueda poner quien llama)
const base = (req) => process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`
// versión opaca de la revisión que ve el administrador (estado + fecha de la foto + fecha de la última decisión): al decidir se devuelve y debe seguir siendo la vigente
// NOVEDAD:seguridad-ronda-1: incluye la huella de los archivos (cédula, cara y foto): si la persona sube otro archivo, la versión cambia
const versionRevision = (u, archivos) => sha(`${u.identidad ?? ''}|${u.identidadInfo?.decidido ?? ''}|${u.identidadInfo?.revisado ?? ''}|${archivos}`).slice(0, 32)
const estadoDe = (u) => u.identidad || 'pendiente'
const b64 = (v, max, que) => {
  const s = String(v ?? '').replace(/^data:[^,]*,/, '')
  if (!s || !/^[A-Za-z0-9+/=]+$/.test(s)) throw new HttpError(400, `${que}: archivo no válido.`)
  const buf = Buffer.from(s, 'base64')
  if (buf.length > max) throw new HttpError(413, `${que}: el archivo pesa más de ${Math.round(max / 1048576)} MB.`)
  return buf
}
const huella = (v) => (Array.isArray(v) && v.length === 128 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 10) ? v.map(Number) : null)

// NOVEDAD:primer-ingreso-cedula: se exporta para reutilizar el correo de confirmación (sin duplicarlo) cuando la persona cambia su correo al activar su cuenta
export async function mandarEnlace(req, u, email) {
  const token = crypto.randomBytes(32).toString('base64url')
  const info = { ...u.identidadInfo, correoToken: sha(token), correoVence: Date.now() + 48 * 3600 * 1000 }
  await actualizarPropio(req, u.id, { identidadInfo: info })
  const enlace = `${base(req)}/api/identidad/correo/verificar?t=${token}`
  await enviarCorreo({
    para: email,
    asunto: 'Confirma tu correo — Secretaría de Salud',
    texto: `Hola, ${u.nombre}.\n\nPara confirmar tu correo y seguir con la validación de tu identidad, abre este enlace (vence en 48 horas):\n\n${enlace}\n\nSi no fuiste tú, ignora este mensaje.`,
  })
}

// Enlace del correo (se abre sin sesión, desde el correo)
router.get('/correo/verificar', rateLimit({ name: 'id-verificar', max: 30, windowSec: 900 }), h(async (req, res) => {
  const t = String(req.query.t ?? '')
  const u = t && t.length <= 100 ? await usuarioPorCorreoToken(sha(t)) : null
  // «Mejoras a la validación»: la página lleva el escudo, los colores de la app y un botón para volver
  const bonita = novedadAprobada(await readContent(), 'identidad-mejoras')
  const pagina = (titulo, texto, bien = true) =>
    bonita
      ? paginaEscudo(titulo, texto, bien, base(req))
      : `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:1rem;text-align:center"><h1>${titulo}</h1><p>${texto}</p></body></html>`
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'")
  if (!u || !(u.identidadInfo.correoVence > Date.now())) return res.status(400).type('html').send(pagina('Enlace no válido', 'El enlace ya se usó o venció. Vuelve a la app y pide uno nuevo.', false))
  const { correoToken: _t, correoVence: _v, ...info } = u.identidadInfo
  await actualizarPropio(req, u.id, { identidadInfo: { ...info, correoVerificado: new Date().toISOString() }, identidad: estadoDe(u) === 'correo' ? 'cedula' : u.identidad })
  res.type('html').send(pagina('Correo confirmado', 'Listo. Vuelve a la app para seguir con la validación de tu identidad.'))
}))

/** Página del enlace del correo con el escudo (textos fijos, sin datos de la persona). */
function paginaEscudo(titulo, texto, bien, url) {
  const icono = bien
    ? '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#0b4a2a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'
    : '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#d80018" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 7v6M12 17h.01"/></svg>'
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b4a2a"><title>${titulo} · Secretaría de Salud</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#fffbea;color:#0f172a;display:flex;flex-direction:column}
header{background:#0b4a2a;background-image:repeating-conic-gradient(from 0deg at 50% 115%,rgba(255,216,0,.16) 0deg 7deg,transparent 7deg 15deg);color:#fff;text-align:center;padding:40px 16px 72px;border-radius:0 0 40px 40px}
header img{width:96px;height:auto;filter:drop-shadow(0 8px 18px rgba(0,0,0,.4))}
.de{margin:14px 0 0;font-size:12px;font-weight:700;letter-spacing:.3em;color:#ffd800}.salud{margin:2px 0 0;font-size:34px;font-weight:800;color:#fff}
main{flex:1;display:flex;justify-content:center;align-items:flex-start;padding:0 16px 32px}
.tarjeta{margin-top:-48px;width:100%;max-width:420px;background:#fff;border-radius:24px;box-shadow:0 18px 40px rgba(6,43,25,.18);padding:28px 24px;text-align:center}
.circulo{width:76px;height:76px;margin:0 auto 12px;border-radius:50%;display:grid;place-items:center;background:${bien ? '#ffd800' : '#fde2e4'}}
h1{margin:0;font-size:24px}p{margin:10px 0 22px;color:#475569;line-height:1.5}
a.boton{display:block;min-height:48px;line-height:48px;border-radius:14px;background:#009030;color:#fff;font-weight:700;text-decoration:none}
</style></head><body>
<header><img src="/escudo-128.webp" alt="Escudo"><p class="de">SECRETARÍA DE</p><p class="salud">Salud</p></header>
<main><div class="tarjeta"><div class="circulo">${icono}</div><h1>${titulo}</h1><p>${texto}</p><a class="boton" href="${url}/">Volver a la app</a></div></main>
</body></html>`
}

router.use(requireAuth)

/** Dónde va la persona. */
const vista = (u) => ({
  estado: estadoDe(u),
  email: u.email,
  cuenta: u.usuario,
  motivo: u.identidadInfo?.motivo || null,
  numeroCoincide: u.identidadInfo?.numeroCoincide ?? null,
})

router.get('/', (req, res) => res.json(vista(req.user)))

// 1) cédula, contraseña segura y correo (cada uno dos veces). El usuario pasa a ser la cédula.
router.put('/datos', rateLimit({ name: 'id-datos', max: 20, windowSec: 900 }), h(async (req, res) => {
  const u = req.user
  if (u.rol === 'admin') throw new HttpError(400, 'El administrador no necesita validar su identidad.')
  if (!['pendiente', 'correo'].includes(estadoDe(u))) throw new HttpError(409, 'Estos datos ya se registraron.')
  const b = req.body ?? {}
  const cedula = limpiarCedula(b.cedula)
  if (!CEDULA_OK.test(cedula)) throw new HttpError(400, 'Escribe tu número de cédula: solo números, de 6 a 10 cifras.')
  if (cedula !== limpiarCedula(b.cedula2)) throw new HttpError(400, 'Las dos cédulas no son iguales.')
  if (b.acepto !== true) throw new HttpError(400, 'Para seguir debes autorizar el tratamiento de tus datos.')
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!CORREO_OK.test(email)) throw new HttpError(400, 'Escribe un correo válido.')
  if (email !== String(b.email2 ?? '').trim().toLowerCase()) throw new HttpError(400, 'Los dos correos no son iguales.')
  const clave = String(b.clave ?? '')
  if (!claveSegura(clave)) throw new HttpError(400, 'La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial.')
  if (clave !== String(b.clave2 ?? '')) throw new HttpError(400, 'Las dos contraseñas no son iguales.')
  let nuevo
  try {
    nuevo = await actualizarPropio(req, u.id, { usuario: cedula, hash: await hashClave(clave), email, identidad: 'correo', identidadInfo: { ...u.identidadInfo, autorizacion: new Date().toISOString() } })
  } catch (err) {
    // mensaje general: no confirma qué cédulas ya están en la app
    if (err.status === 409) throw new HttpError(409, 'No se pudieron guardar estos datos. Revísalos o habla con el administrador.')
    throw err
  }
  await mandarEnlace(req, nuevo, email)
  // la contraseña cambió: sesión nueva
  res.json({ token: crearToken(nuevo), usuario: publico(nuevo), ...vista(await usuarioPorId(u.id)) })
}))

router.post('/correo/reenviar', rateLimit({ name: 'id-correo', max: 5, windowSec: 3600 }), h(async (req, res) => {
  const u = req.user
  if (estadoDe(u) !== 'correo' || !u.email) throw new HttpError(409, 'No hay un correo por confirmar.')
  await mandarEnlace(req, u, u.email)
  res.json({ ok: true })
}))

// 3) cédula en PDF + lo que el dispositivo encontró: si el número coincide, cómo lo leyó y la cara (recorte + huella)
router.post('/cedula', rateLimit({ name: 'id-cedula', max: 20, windowSec: 3600 }), h(async (req, res) => {
  const u = req.user
  if (!['cedula', 'foto', 'rechazada'].includes(estadoDe(u))) throw new HttpError(409, 'Primero completa los pasos anteriores.')
  const b = req.body ?? {}
  const pdf = b64(b.pdf, 3 * 1048576, 'Cédula')
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new HttpError(400, 'La cédula debe ser un archivo PDF.')
  const cara = b.cara ? b64(b.cara, 400 * 1024, 'Cara de la cédula') : null
  if (cara && !imagenSana(cara)) throw new HttpError(400, 'La cara de la cédula no es una imagen válida. Vuelve a cargar la cédula.')
  const huellaCedula = huella(b.huella)
  await guardarPropio(req, u.id, 'cedula_pdf', 'application/pdf', cifrar(pdf))
  if (cara) await guardarPropio(req, u.id, 'cara_cedula', 'image/jpeg', cifrar(cara))
  const { motivo: _m, ...info } = u.identidadInfo
  await actualizarPropio(req, u.id, {
    identidad: 'foto',
    identidadInfo: { ...info, numeroCoincide: b.numeroCoincide === true, metodoLectura: ['texto', 'ocr'].includes(b.metodo) ? b.metodo : 'ninguno', caraEnCedula: Boolean(huellaCedula), huellaCedula: huellaCedula ? cifrarTexto(JSON.stringify(huellaCedula)) : null },
  })
  res.json(vista(await usuarioPorId(u.id)))
}))

// 4) foto de perfil con fondo blanco + su huella facial → se decide
router.post('/foto', rateLimit({ name: 'id-foto', max: 20, windowSec: 3600 }), h(async (req, res) => {
  const u = req.user
  if (estadoDe(u) !== 'foto') throw new HttpError(409, 'Primero carga la cédula.')
  const b = req.body ?? {}
  const foto = b64(b.foto, 1.5 * 1048576, 'Foto')
  if (!(foto[0] === 0xff && foto[1] === 0xd8)) throw new HttpError(400, 'La foto debe ser JPG.')
  if (!imagenSana(foto)) throw new HttpError(400, 'La foto está dañada. Tómala o cárgala de nuevo.')
  if (b.fondoBlanco !== true) throw new HttpError(400, 'La foto debe tener fondo blanco.')
  const huellaFoto = huella(b.huella)
  if (!huellaFoto) throw new HttpError(400, 'No se encontró un rostro en la foto. Toma otra mirando de frente.')
  await guardarPropio(req, u.id, 'foto', 'image/jpeg', cifrar(foto))
  const info = u.identidadInfo
  const hc = info.huellaCedula ? JSON.parse(descifrarTexto(info.huellaCedula)) : null
  const d = distancia(hc, huellaFoto)
  const motivos = []
  if (!info.numeroCoincide) motivos.push('no se pudo confirmar el número en el PDF de la cédula')
  if (d == null) motivos.push('no se encontró la cara en la cédula')
  else if (d > MISMA_PERSONA) motivos.push('el rostro no se parece lo suficiente al de la cédula')
  // seguridad: lo que revisa el celular (número, rostros, fondo) llega del dispositivo y no se puede comprobar aquí, así que nunca
  // aprueba solo: queda siempre en revisión y decide un administrador. La distancia y los motivos quedan como referencia para él.
  const estado = 'en_revision'
  await actualizarPropio(req, u.id, { identidad: estado, identidadInfo: { ...info, distancia: d, fondoBlanco: true, fotoTomada: b.tomada === true, revision: motivos, decidido: new Date().toISOString() } })
  await avisarAdmins({ titulo: `Revisar identidad de ${u.nombre}`, texto: motivos.length ? motivos.join('; ') : 'El celular no encontró diferencias. Revisa la cédula y la foto y apruébala.', ruta: '/usuarios' }, { componenteId: u.componenteId })
  res.json(vista(await usuarioPorId(u.id)))
}))

router.get('/mi-foto', h(async (req, res) => {
  const a = await leerArchivo(req.user.id, 'foto')
  if (!a) return sinArchivo(req, res) // NOVEDAD:consola-limpia
  res.set('Cache-Control', 'private, no-store').type(a.mime).send(descifrar(a.datos))
}))

// ---------- administrador ----------
router.get('/:id/archivo/:tipo', siRonda(requireIdentidad), requireGestion('identidad.componente'), h(async (req, res) => {
  if (!['cedula_pdf', 'foto', 'cara_cedula'].includes(req.params.tipo)) return res.status(404).end()
  // «Administradores de componente»: solo de su gente
  if (!gestiona(req.gestion, await usuarioPorId(Number(req.params.id)))) return res.status(404).end()
  // NOVEDAD:seguridad-ronda-1: con la ronda, si el panel dice con qué versión abrió la revisión (?v=), el archivo se sirve solo si esa versión sigue siendo la vigente
  if (req.query.v && (await rondaActiva(req)) && String(req.query.v) !== versionRevision(await usuarioPorId(Number(req.params.id)), await huellaArchivos(Number(req.params.id)))) {
    return res.status(409).json({ error: 'Esta revisión cambió desde que la abriste. Ábrela otra vez.', code: 'REVISION_CAMBIO' })
  }
  const a = await leerArchivo(Number(req.params.id), req.params.tipo)
  if (!a) return sinArchivo(req, res) // NOVEDAD:consola-limpia
  res.set('Cache-Control', 'private, no-store').type(a.mime).send(descifrar(a.datos))
}))

router.get('/:id', siRonda(requireIdentidad), requireGestion('identidad.componente'), h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  exigirGestiona(req.gestion, u)
  const i = u.identidadInfo
  res.json({ ...((await rondaActiva(req)) ? { version: versionRevision(u, await huellaArchivos(u.id)) } : {}), id: u.id, nombre: u.nombre, usuario: u.usuario, email: u.email, estado: estadoDe(u), correoVerificado: i.correoVerificado || null, numeroCoincide: i.numeroCoincide ?? null, metodoLectura: i.metodoLectura || null, caraEnCedula: i.caraEnCedula ?? null, distancia: i.distancia ?? null, umbral: MISMA_PERSONA, revision: i.revision || [], motivo: i.motivo || null })
}))

// { aprobar: true|false, motivo } — aprobar la identidad o rechazarla (la persona vuelve a cargar la cédula y la foto)
router.put('/:id/decision', siRonda(requireIdentidad), requireGestion('identidad.componente'), h(async (req, res) => {
  const u = await usuarioPorId(Number(req.params.id))
  exigirGestiona(req.gestion, u)
  // NOVEDAD:seguridad-ronda-1: con ella no se aprueba ni se rechaza a quien todavía no cargó la foto (estado «foto»): quedaría verificada sin haber pasado la comparación
  const ronda = await rondaActiva(req)
  const admitidos = ronda ? ['en_revision', 'verificada', 'rechazada'] : ['en_revision', 'verificada', 'foto', 'rechazada']
  if (!admitidos.includes(estadoDe(u))) throw new HttpError(409, 'Esta persona todavía no ha cargado su cédula y su foto.')
  const aprobar = req.body?.aprobar === true
  const motivo = String(req.body?.motivo ?? '').trim().slice(0, 300)
  if (!aprobar && !motivo) throw new HttpError(400, 'Escribe por qué se rechaza, para que la persona sepa qué corregir.')
  const cambio = { identidad: aprobar ? 'verificada' : 'rechazada', identidadInfo: { ...u.identidadInfo, motivo: aprobar ? null : motivo, revisadoPor: req.user.id, revisado: new Date().toISOString() } }
  if (ronda) {
    // NOVEDAD:seguridad-ronda-1 — solo se aprueba una revisión que tiene su foto, y la decisión se guarda SOLO si la revisión sigue siendo la que se leyó (estado, fecha en que la persona
    // envió su foto y fecha de la última decisión): si otra persona decidió a la vez o la persona volvió a cargar, 409 y no se cambia nada.
    const huellaVista = await huellaArchivos(u.id)
    if (String(req.body?.version ?? '') !== versionRevision(u, huellaVista)) throw new HttpError(409, 'Esta revisión cambió desde que la abriste (otra persona decidió o la persona volvió a cargar sus datos). Ábrela otra vez y decide de nuevo.', { code: 'REVISION_CAMBIO' })
    if (aprobar && !(await leerArchivo(u.id, 'foto'))) throw new HttpError(409, 'Esta persona no tiene foto cargada: no se puede aprobar su identidad.', { code: 'SIN_FOTO' })
    const i = u.identidadInfo ?? {}
    const hecho = await actualizarUsuario(u.id, cambio, { version: { identidad: u.identidad, decidido: i.decidido, revisado: i.revisado, archivos: huellaVista } })
    if (!hecho) throw new HttpError(409, 'Esta revisión cambió mientras la decidías (otra persona decidió o la persona volvió a cargar sus datos). Ábrela otra vez y decide de nuevo.', { code: 'REVISION_CAMBIO' })
  } else await actualizarUsuario(u.id, cambio)
  await crearAviso(u.id, aprobar ? { titulo: 'Tu identidad quedó verificada', texto: 'Ya puedes usar la app.', ruta: '/inicio' } : { titulo: 'Tu identidad fue rechazada', texto: motivo, ruta: '/inicio' })
  res.json({ ok: true, estado: aprobar ? 'verificada' : 'rechazada' })
}))

export default router
