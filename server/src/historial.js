import { novedadAprobada } from '../../shared/control.js'
import { readContent, versionContenido } from './store.js'
import { agregarFalloAgrupado, agregarHistorial, actaCualquiera, usuarioPorId, usuarioPorNombre } from './datos.js'
import { rondaActiva } from './rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { NOVEDAD_DETALLE, capturarAntes, construirDetalle, referenciaDeRuta, registrableFallido } from './historialDetalle.js'
import { NOVEDAD_SIN_CORREO, sinCorreos } from './sinCorreo.js' // NOVEDAD:historial-sin-correo

// NOVEDAD:historial-detalle-completo: ¿está aprobada? Se recuerda 5 segundos (y se vuelve a mirar apenas se guarda algo en el Centro), así que
// sin la novedad las peticiones no hacen ninguna lectura extra.
export const estadoDetalle = { lecturas: 0 }
let recuerdo = { v: false, t: 0, ver: -1 }
async function detalleActivo() {
  if (recuerdo.ver === versionContenido() && Date.now() - recuerdo.t < 5000) return recuerdo.v
  estadoDetalle.lecturas++
  const ver = versionContenido()
  const v = novedadAprobada(await readContent(), NOVEDAD_DETALLE)
  recuerdo = { v, t: Date.now(), ver }
  return v
}
/** El «antes» con un tope de tiempo: si tarda más, la petición sigue sin él (el detalle nunca frena ni rompe la petición). */
function conTope(promesa, ms) {
  let t
  return Promise.race([promesa, new Promise((_, no) => { t = setTimeout(() => no(new Error('el antes tardó demasiado')), ms) })]).finally(() => clearTimeout(t))
}

// Historial: TODO lo que se hace en la app queda registrado (quién, cuándo, qué, sobre qué o quién, desde qué IP). Se registra
// desde que se sube; verlo es la novedad «historial» (el administrador general ve todo; el de componente, lo de sus componentes).
// Nunca se guardan contraseñas, imágenes, firmas, cédulas ni el contenido de las actas: solo un resumen.

const TIPOS_ARCHIVO = { cedula_pdf: 'la cédula', foto: 'la foto', cara_cedula: 'la cara de la cédula' }
const SEGUROS = ['nombre', 'usuario', 'tipo', 'sigla', 'motivo', 'para', 'municipio', 'rol', 'activo', 'aprobar', 'permisos', 'componenteId', 'subcomponenteId', 'adminComponentes', 'apoyo', 'lider', 'formatos', 'correo', 'email']

// NOVEDAD:eliminar-logico: «a la persona 12», «el contrato 5»… solo de una lista fija y con el número interno entero
const REGISTRO_HISTORIAL = { persona: 'a la persona', contrato: 'el contrato', 'acta-contrato': 'el acta del contrato', acta: 'el acta de evaluación', evidencia: 'la evidencia', visita: 'la visita', componente: 'el componente', subcomponente: 'el subcomponente' }
const registroDe = (b) => {
  const tipo = typeof b?.tipo === 'string' && Object.hasOwn(REGISTRO_HISTORIAL, b.tipo) ? REGISTRO_HISTORIAL[b.tipo] : null
  const id = Number(b?.id)
  return tipo && Number.isSafeInteger(id) && id > 0 ? `${tipo} ${id}` : 'un registro'
}

/** Qué fue, en palabras: [módulo, acción]. id = el número que viene en la ruta. */
function describir(m, p, b, ok) {
  const n = (x) => (x ? ` «${x}»` : '')
  const id = Number(p.match(/\/(\d+)(\/|$)/)?.[1]) || null
  const reglas = [
    ['POST', /^\/session$/, () => (ok ? ['Sesión', 'Entró a la app'] : ['Sesión', 'Intento de entrada fallido'])],
    ['PUT', /^\/session\/clave$/, () => ['Sesión', 'Cambió su contraseña']],
    ['POST', /^\/usuarios$/, () => ['Usuarios', b.rol === 'admin-componente' ? `Creó al administrador de componente${n(b.nombre)}` : `Creó a la persona${n(b.nombre)}`]],
    ['PUT', /^\/usuarios\/\d+$/, () => ['Usuarios', b.clave !== undefined ? 'Le puso contraseña nueva' : b.activo === false ? 'La desactivó' : b.activo === true ? 'La activó' : b.adminComponentes ? 'Cambió los componentes que administra' : b.permisos ? 'Cambió sus permisos' : b.nombre ? `Le cambió el nombre a${n(b.nombre)}` : 'La modificó']],
    ['POST', /^\/usuarios\/\d+\/borrar-datos$/, () => ['Usuarios', 'Borró sus datos personales']],
    ['PUT', /^\/permisos\/\d+$/, () => ['Permisos', 'Cambió sus permisos']],
    ['PUT', /^\/identidad\/\d+\/decision$/, () => ['Identidad', b.aprobar ? 'Aprobó su identidad' : `Rechazó su identidad${b.motivo ? `: ${String(b.motivo).slice(0, 120)}` : ''}`]],
    ['GET', /^\/identidad\/\d+\/archivo\/\w+$/, () => ['Identidad', `Vio ${TIPOS_ARCHIVO[p.split('/').pop()] ?? 'un archivo'} de identidad`]],
    ['PUT', /^\/identidad\/datos$/, () => ['Identidad', 'Llenó sus datos para validar su identidad']],
    ['POST', /^\/identidad\/correo\/reenviar$/, () => ['Identidad', 'Pidió reenviar el correo de validación']],
    ['POST', /^\/identidad\/cedula$/, () => ['Identidad', 'Cargó su cédula']],
    ['POST', /^\/identidad\/foto$/, () => ['Identidad', 'Cargó su foto']],
    ['POST', /^\/componentes$/, () => ['Componentes', `Creó el componente${n(b.nombre)}${b.sigla ? ` (${b.sigla})` : ''}`]],
    ['PUT', /^\/componentes\/usuario\/\d+$/, () => ['Componentes', b.lider !== undefined ? (b.lider ? 'La hizo líder' : 'Le quitó el liderazgo') : b.apoyo ? 'Cambió sus subcomponentes de apoyo' : b.subcomponenteId !== undefined ? 'Le cambió el subcomponente' : 'Le cambió el componente']],
    ['POST', /^\/componentes\/\d+\/subcomponentes$/, () => ['Componentes', `Creó el subcomponente${n(b.nombre)}`]],
    ['PUT', /^\/componentes\/subcomponentes\/\d+$/, () => ['Componentes', b.formatos ? 'Cambió los formatos de un subcomponente' : b.activo === false ? 'Desactivó un subcomponente' : b.activo === true ? 'Activó un subcomponente' : `Cambió un subcomponente${n(b.nombre)}`]],
    ['PUT', /^\/componentes\/\d+$/, () => ['Componentes', b.activo === false ? 'Desactivó un componente' : b.activo === true ? 'Activó un componente' : b.sigla ? `Cambió la sigla de un componente a ${b.sigla}` : `Cambió el nombre de un componente${n(b.nombre)}`]],
    ['POST', /^\/actas$/, () => ['Actas', 'Creó un acta']],
    // NOVEDAD:sin-senal-actas — sin nombres ni datos del acta
    ['POST', /^\/actas\/sin-senal$/, () => ['Actas', b.finalizar === true ? 'Subió y finalizó un acta hecha sin señal' : 'Subió un acta hecha sin señal']],
    ['PUT', /^\/actas\/\d+$/, () => ['Actas', 'Llenó o cambió un acta']],
    ['PUT', /^\/actas\/\d+\/visita$/, () => ['Actas', 'Unió el acta a una visita']],
    ['POST', /^\/actas\/\d+\/finalizar$/, () => ['Actas', 'Finalizó un acta']],
    ['POST', /^\/actas\/\d+\/enviar$/, () => ['Actas', `Envió el acta por correo${b.para ? ` a ${b.para}` : ''}`]],
    ['DELETE', /^\/actas\/\d+$/, () => ['Actas', 'Borró un borrador (quedó en la papelera)']],
    ['GET', /^\/actas\/\d+\/pdf$/, () => ['Actas', 'Descargó el PDF de un acta']],
    ['POST', /^\/evidencias$/, () => ['Evidencias', 'Cargó una foto de evidencia']],
    ['DELETE', /^\/evidencias\/\d+$/, () => ['Evidencias', 'Quitó una foto de evidencia (quedó en la papelera)']],
    ['POST', /^\/visitas$/, () => ['Visitas', `Registró una visita${b.municipio ? ` en ${b.municipio}` : ''}`]],
    ['POST', /^\/papelera\/actas\/\d+\/recuperar$/, () => ['Papelera', 'Recuperó un borrador']],
    ['POST', /^\/papelera\/evidencias\/\d+\/recuperar$/, () => ['Papelera', 'Recuperó una foto de evidencia']],
    ['PUT', /^\/perfil$/, () => ['Mi cuenta', 'Cambió sus datos']],
    ['PUT', /^\/perfil\/firma$/, () => ['Mi cuenta', 'Cargó su firma']],
    ['DELETE', /^\/perfil\/firma$/, () => ['Mi cuenta', 'Borró su firma']],
    ['PUT', /^\/perfil\/foto$/, () => ['Mi cuenta', 'Cambió su foto de perfil']],
    ['DELETE', /^\/perfil\/foto$/, () => ['Mi cuenta', 'Volvió a la foto de su validación']],
    ['PUT', /^\/legal\/entidad$/, () => ['Ajustes', 'Cambió los datos de la entidad']],
    ['POST', /^\/legal\/baja$/, () => ['Correo', 'Un correo se dio de baja']],
    ['POST', /^\/mis-datos\/borrado$/, () => ['Mis datos', 'Pidió borrar sus datos personales']],
    ['DELETE', /^\/mis-datos\/borrado$/, () => ['Mis datos', 'Canceló el pedido de borrar sus datos']],
    ['PUT', /^\/avisos\/leidos$/, () => ['Avisos', 'Leyó sus avisos']],
    // NOVEDAD:eliminar-logico: solo el tipo y el número interno (nunca cédula, nombre, correo ni valores)
    ['POST', /^\/eliminados\/eliminar$/, () => ['Eliminados', `Eliminó ${registroDe(b)}`]],
    ['POST', /^\/eliminados\/restaurar$/, () => ['Eliminados', `Restauró ${registroDe(b)}`]],
  ]
  for (const [met, re, f] of reglas) if (met === m && re.test(p)) return { id, quePaso: f() }
  return null
}

const resumen = (b) => {
  const r = {}
  for (const k of SEGUROS) if (b?.[k] !== undefined && b[k] !== null && b[k] !== '') r[k] = b[k]
  return r
}

// NOVEDAD:historial-campos-seguros — el historial solo guarda lo que el servidor reconoce: textos y números cortos de una lista fija (o listas
// cortas de ellos), nunca objetos que vengan del cliente, y el total de cada movimiento tiene tope. Sin la novedad se guarda como antes.
export const NOVEDAD_CAMPOS_SEGUROS = 'historial-campos-seguros'
export const MAX_CAMPO_HISTORIAL = 200
export const MAX_RESUMEN_HISTORIAL = 4000
const escalar = (v) => (typeof v === 'string' ? v.slice(0, MAX_CAMPO_HISTORIAL) : typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? v : undefined)
export function resumenSeguro(b) {
  const r = {}
  for (const k of SEGUROS) {
    const v = b?.[k]
    if (v === undefined || v === null || v === '') continue
    const e = escalar(v)
    if (e !== undefined) {
      r[k] = k === 'usuario' ? String(e).slice(0, 80) : e
    } else if (Array.isArray(v)) {
      const items = v.slice(0, 50).map(escalar).filter((x) => x !== undefined)
      if (items.length) r[k] = items
    }
  }
  // con tope total: si se pasa, se quitan los campos de texto libre más largos hasta que quepa
  while (JSON.stringify(r).length > MAX_RESUMEN_HISTORIAL) {
    const mayor = Object.keys(r).sort((x, y) => JSON.stringify(r[y]).length - JSON.stringify(r[x]).length)[0]
    if (!mayor) break
    delete r[mayor]
  }
  return r
}

// el autoguardado del acta manda muchos cambios seguidos: uno por persona y acta cada 10 minutos basta
const ultimoGuardado = new Map()
// se limpia sola para no crecer sin fin
setInterval(() => {
  const antes = Date.now() - 600000
  for (const [k, t] of ultimoGuardado) if (t < antes) ultimoGuardado.delete(k)
}, 600000).unref?.()

/** Registra cada movimiento al terminar la respuesta (no frena nada; si falla, no rompe la petición). */
export async function registrarMovimientos(req, res, next) {
  const p = req.path
  const m = req.method
  if (m === 'OPTIONS' || p.startsWith('/control') || p.startsWith('/config') || p === '/health' || p.startsWith('/historial')) return next()
  if (m === 'GET' && !/^\/(actas\/\d+\/pdf|identidad\/\d+\/archivo\/\w+)$/.test(p)) return next()
  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {}
  // NOVEDAD:historial-detalle-completo: con la novedad aprobada se toma el «antes» de lo que se va a modificar (una lectura liviana, solo en
  // POST/PUT/PATCH/DELETE) y se guarda la respuesta; el «después» se calcula al terminar de responder. Nada de esto puede cambiar la respuesta
  // ni su estado: todo va protegido y, si algo falla, la petición sigue y el movimiento se guarda sin el detalle.
  let ctx = null
  try {
    if (await detalleActivo()) {
      const c = { ref: null, antes: null, resp: null, sinAntes: false }
      ctx = c
      if (m !== 'GET') {
        const respuesta = res.json.bind(res)
        res.json = (x) => {
          try {
            c.resp = x
          } catch {
            // nada: la respuesta sale igual
          }
          return respuesta(x)
        }
        try {
          Object.assign(c, await conTope(capturarAntes(m, p), 1500))
        } catch (err) {
          c.sinAntes = true
          c.ref = referenciaDeRuta(m, p)
          console.error('historial', err?.message)
        }
      }
    }
  } catch (err) {
    console.error('historial', err?.message)
  }
  res.on('finish', () => {
    // el historial nunca puede tumbar la app: cualquier error aquí solo se anota en el registro del servidor
    try {
      const ok = res.statusCode < 400 && !(m === 'GET' && res.statusCode === 204) // NOVEDAD:consola-limpia: un 204 es «no hay archivo», no una vista
      // los fallidos no se guardan, salvo los intentos de entrada (NOVEDAD:historial-detalle-completo: y los rechazados por permisos y los errores)
      if (!ok && !(m === 'POST' && p === '/session') && !(ctx && registrableFallido(res.statusCode, ctx.resp?.code))) return
      if (res.locals?.sinHistorial) return // NOVEDAD:sin-senal-fotos: confirmar una foto que ya había llegado no es otro movimiento
      if (ctx) ctx.status = res.statusCode
      const d = describir(m, p, body, ok)
      if (!d) return
      if (ok && m === 'PUT' && /^\/actas\/\d+$/.test(p)) {
        const k = `${req.user?.id}:${p}`
        const t = ultimoGuardado.get(k) ?? 0
        if (Date.now() - t < 600000) return
        ultimoGuardado.set(k, Date.now())
      }
      void guardar(req, p, d, body, ok, ctx, res.statusCode).catch((err) => console.error('historial', err?.message))
    } catch (err) {
      console.error('historial', err?.message)
    }
  })
  next()
}

async function guardar(req, rutaCapturada, { id, quePaso: dicho }, body, ok, ctx = null, status = 200) {
  // «Historial: quién lo hizo y a quién»: con la novedad, la ruta capturada al inicio (para saber sobre quién fue); sin ella, como antes
  const contenido = await readContent()
  const ruta = novedadAprobada(contenido, 'historial-quien-a-quien') ? rutaCapturada : req.path
  const seguro = novedadAprobada(contenido, NOVEDAD_CAMPOS_SEGUROS) // NOVEDAD:historial-campos-seguros
  const u = req.user ?? null
  // NOVEDAD:historial-sin-correo: la frase, los campos y el detalle salen del cuerpo ya tapado (antes de recortar nada); `body` sigue
  // sirviendo para reconocer a quien intentó entrar
  const sinCorreo = novedadAprobada(contenido, NOVEDAD_SIN_CORREO)
  const cuerpo = sinCorreo ? sinCorreos(body) : body
  const [modulo, accion] = sinCorreo ? describir(req.method, rutaCapturada, cuerpo, ok).quePaso : dicho
  // sobre quién o qué: la persona (usuarios, permisos, identidad, componente de la persona) o el acta
  let objetivo = null
  let objetivoComponente = null
  if (id && /^\/(usuarios|permisos|identidad|componentes\/usuario)\//.test(ruta)) {
    const o = await usuarioPorId(id)
    if (o) [objetivo, objetivoComponente] = [o.nombre, o.componenteId ?? null]
  } else if (id && /^\/(actas|papelera\/actas)\//.test(ruta)) {
    const a = await actaCualquiera(id)
    if (a) [objetivo, objetivoComponente] = [a.numero ?? `Borrador #${a.id}`, a.componenteId ?? null]
  }
  // intento de entrada fallido: solo se nombra a la persona si ese usuario existe (si alguien escribió su clave en el campo del usuario, no se guarda)
  let quien = u
  let usuarioConocido = null // NOVEDAD:historial-campos-seguros: solo si ese usuario existe se guarda lo escrito (si no, pudo ser una contraseña)
  // NOVEDAD:historial-campos-seguros: sin «quién y a quién» la ruta de aquí ya no es '/session', así que con la novedad se mira la capturada al inicio
  const sesionFallida = !ok && (seguro ? rutaCapturada : ruta) === '/session'
  // NOVEDAD:seguridad-ronda-1: con ella un intento de entrada rechazado por exceso de peticiones (429) NO se registra como intento fallido, y los fallidos se agrupan (una fila por IP y persona cada 10 min, con contador)
  const falloDeEntrada = !ok && req.method === 'POST' && rutaCapturada === '/session'
  const ronda = falloDeEntrada && (await rondaActiva(req))
  if (ronda && status === 429) return
  if (sesionFallida) {
    const escrito = seguro ? (typeof body.usuario === 'string' ? body.usuario : '') : body.usuario ? String(body.usuario) : ''
    const o = escrito ? await usuarioPorNombre(escrito.trim().toLowerCase()) : null
    if (o) usuarioConocido = o.usuario
    if (o) [quien, objetivo, objetivoComponente] = [null, o.nombre, o.componenteId ?? null]
    else objetivo = 'Un usuario que no existe'
  }
  if (ruta === '/usuarios' && req.method === 'POST') [objetivo, objetivoComponente] = [body.nombre ?? null, body.componenteId ?? body.adminComponentes?.[0] ?? u?.adminComponentes?.[0] ?? null]
  // NOVEDAD:historial-campos-seguros: el objetivo es siempre un texto corto
  if (seguro && objetivo != null) objetivo = typeof objetivo === 'string' || typeof objetivo === 'number' ? String(objetivo).slice(0, 120) : null
  if (seguro && !Number.isInteger(objetivoComponente)) objetivoComponente = null
  // NOVEDAD:historial-detalle-completo: el detalle completo (qué cambió, de qué a qué, resultado, desde dónde, motivo)
  let completo = null
  const accionFinal = ctx && !ok && ruta !== '/session' ? `Intento rechazado: ${accion}` : accion
  if (ctx) {
    try {
      const r = await construirDetalle({ m: req.method, p: rutaCapturada, body: cuerpo, status: ctx.status, resp: ctx.resp, ctx, accion: accionFinal, user: u, ua: req.headers['user-agent'] })
      completo = r.completo
      // lo que no tenía a quién (una foto, una visita) ahora dice sobre qué fue, y así también lo ve el administrador de ese componente
      if (!objetivo && r.objeto?.nombre) [objetivo, objetivoComponente] = [String(r.objeto.nombre).slice(0, 120), r.componenteId ?? null]
    } catch (err) {
      console.error('historial detalle', err?.message)
    }
  }
  const registrar = ronda ? agregarFalloAgrupado : agregarHistorial
  const registro = {
    userId: quien?.id ?? null,
    nombre: quien?.nombre ?? 'Sin sesión',
    rol: quien?.rol ?? null,
    componenteId: quien?.componenteId ?? null,
    objetivo,
    objetivoComponenteId: objetivoComponente,
    modulo,
    accion: completo ? accionFinal : accion,
    // en un intento de entrada fallido no se guarda lo que se escribió como usuario (pudo ser la contraseña)
    detalle: {
      ...(seguro
        ? sesionFallida
          ? { ...(usuarioConocido ? { usuario: usuarioConocido.slice(0, 80) } : {}), resultado: 'rechazado' } // NOVEDAD:historial-campos-seguros: nada más de lo que mandó quien intentó entrar
          : resumenSeguro(cuerpo)
        : resumen(!ok && ruta === '/session' ? { ...cuerpo, usuario: undefined } : cuerpo)),
      ...(ok ? {} : { fallido: true }),
      ...(completo ? { completo } : {}),
    },
    metodo: req.method,
    ruta,
    ip: String(req.ip ?? '').slice(0, 60),
  }
  await registrar(sinCorreo ? sinCorreos(registro) : registro) // NOVEDAD:historial-sin-correo: nada sale sin tapar
}
