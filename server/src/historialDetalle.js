import * as V2 from '../../shared/formularios/index.js'
import { ENTIDAD_CAMPOS } from '../../shared/legal.js'
import { MARCA_CONFIG, PERMISOS, PERMISOS_GESTION } from '../../shared/visitas.js'
import { actaLiviana, componentePorId, evidenciaLiviana, listarComponentes, listarSubcomponentes, subcomponentePorId, usuarioPorId } from './datos.js'
import { readContent } from './store.js'

// NOVEDAD:historial-detalle-completo — el detalle de cada movimiento del Historial: quién (usuario y rol), sobre quién o qué, qué cambió
// exactamente, de qué a qué, con qué resultado, desde dónde y, si la persona lo escribió, por qué. El antes y el después los calcula
// el servidor comparando el registro antes y después de la petición (nunca lo que diga el cliente).
// SEGURIDAD: nunca se guardan contraseñas, claves, tokens, fotos, firmas, documentos ni textos largos: cada dato sale de una lista
// explícita de campos (no del cuerpo de la petición), se redactan los nombres sensibles, cada valor se recorta a 200 caracteres y
// todo el detalle a unos 4 KB.

export const NOVEDAD_DETALLE = 'historial-detalle-completo'
export const MAX_VALOR = 200
export const MAX_MOTIVO = 300
export const MAX_DETALLE = 4096

// coincidencia por subcadena, en minúsculas y sin tildes (cubre dev_key, api_key, apikey, private_key, codigo_otp…)
const SENSIBLES = ['clave', 'contrase', 'passw', 'hash', 'token', 'secret', 'firma', 'foto', 'imagen', 'cedula', 'documento', 'base64', 'authorization', 'cookie', 'jwt', 'key', 'private', 'llave', 'pin', 'otp', 'codigo']
export const esSensible = (campo) => {
  const s = String(campo).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  return SENSIBLES.some((x) => s.includes(x))
}

// seam solo para las pruebas: fuerza una excepción en la captura del «antes» o del «después»
export const fallosParaPruebas = { fallar: null }
/** Cuántas lecturas a la base hizo el detalle (las pruebas miden que sean pocas y que sin la novedad sean cero). */
export const lecturas = { n: 0 }
const leyo = () => {
  lecturas.n++
}
const NOMBRE_ROL = { admin: 'Administrador', 'admin-componente': 'Admin. de componente', usuario: 'Persona' }
const ETIQUETA_PERMISO = new Map([...PERMISOS, ...PERMISOS_GESTION, { id: 'usuarios.admin', label: 'Administrar usuarios' }].map((p) => [p.id, p.label]))
export const nombrePermiso = (id) => ETIQUETA_PERMISO.get(id) ?? String(id)

/** Un valor listo para guardar: en una línea, recortado, y nunca una imagen o texto codificado. */
export function recortar(v, max = MAX_VALOR) {
  if (v === null || v === undefined) return ''
  const s = (typeof v === 'string' ? v : typeof v === 'object' ? '[datos]' : String(v)).replace(/\s+/g, ' ').trim()
  if (/^data:/i.test(s) || /^[A-Za-z0-9+/=_-]{100,}$/.test(s)) return '[omitido]'
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}
/** El valor de un campo: si el nombre del campo es sensible, no se guarda. */
export const valorSeguro = (campo, v) => (esSensible(campo) ? '[no se guarda]' : recortar(v))
/** El motivo que escribió la persona (opcional, hasta 300 caracteres). */
export const motivoDe = (body) => (typeof body?.motivo === 'string' && body.motivo.trim() ? recortar(body.motivo, MAX_MOTIVO) : null)

/** «Chrome 120 · Windows» a partir del navegador que mandó la petición (solo un resumen, nunca el texto completo). */
export function dispositivo(ua) {
  const s = String(ua ?? '').slice(0, 400)
  if (!s) return 'Dispositivo desconocido'
  const v = (re) => s.match(re)?.[1]
  const navegador = /; wv\)|Capacitor/i.test(s) ? 'App del celular' : /Edg\/(\d+)/.test(s) ? `Edge ${v(/Edg\/(\d+)/)}` : /OPR\/(\d+)/.test(s) ? `Opera ${v(/OPR\/(\d+)/)}` : /Firefox\/(\d+)/.test(s) ? `Firefox ${v(/Firefox\/(\d+)/)}` : /Chrome\/(\d+)/.test(s) ? `Chrome ${v(/Chrome\/(\d+)/)}` : /Version\/(\d+).*Safari/.test(s) ? `Safari ${v(/Version\/(\d+)/)}` : /node|undici|curl|postman/i.test(s) ? 'Programa' : 'Navegador'
  const so = /Windows/.test(s) ? 'Windows' : /Android/.test(s) ? 'Android' : /iPhone|iPad|iPod/.test(s) ? 'iOS' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : ''
  return so ? `${navegador} · ${so}` : navegador
}

const sino = (b) => (b ? 'Sí' : 'No')
const tapar = (c) => {
  const s = String(c ?? '').trim()
  if (!s) return ''
  const r = s.replace(/^(.)([^@]*)(@.*)$/, (_, a, b, d) => a + '*'.repeat(Math.min(Math.max(b.length, 1), 6)) + d)
  return s.includes('@') ? r : '***'
}
/** Varias direcciones (separadas por coma, punto y coma o espacio): TODAS tapadas y hasta 5 (privacidad, Ley 1581). */
export const taparLista = (v) => {
  const l = String(v ?? '').split(/[\s,;]+/).filter(Boolean)
  return l.slice(0, 5).map(tapar).join(', ') + (l.length > 5 ? ` y ${l.length - 5} más` : '')
}
const formatoNombre = (id) => {
  try {
    const f = V2.formulario(id)
    return f?.titulo ?? f?.corto ?? String(id)
  } catch {
    return String(id)
  }
}

// ---------- qué se está tocando, según la ruta ----------
const id = (p) => Number(p.match(/\/(\d+)(\/|$)/)?.[1]) || null

/** { tipo, id } de lo que toca la petición según su ruta (null si no se sabe todavía o no aplica). */
export function referenciaDeRuta(m, p) {
  const n = id(p)
  if (/^\/(usuarios|permisos|identidad|componentes\/usuario)\/\d+/.test(p) && n) return { tipo: 'usuario', id: n }
  if (/^\/componentes\/subcomponentes\/\d+/.test(p)) return { tipo: 'subcomponente', id: n }
  if (/^\/componentes\/\d+/.test(p)) return { tipo: 'componente', id: n }
  if (/^\/(actas|papelera\/actas)\/\d+/.test(p)) return { tipo: 'acta', id: n }
  if (/^\/(evidencias|papelera\/evidencias)\/\d+/.test(p)) return { tipo: 'evidencia', id: n }
  if (m === 'PUT' && p === '/legal/entidad') return { tipo: 'entidad', id: null }
  return null
}
/** Al crear algo, lo que sale en la respuesta dice qué fue. */
function referenciaDeRespuesta(m, p, r) {
  if (m !== 'POST' || !r || typeof r !== 'object') return null
  if (p === '/usuarios' && r.usuario?.id) return { tipo: 'usuario', id: r.usuario.id }
  if (p === '/componentes' && r.componente?.id) return { tipo: 'componente', id: r.componente.id }
  if (/^\/componentes\/\d+\/subcomponentes$/.test(p) && r.subcomponente?.id) return { tipo: 'subcomponente', id: r.subcomponente.id }
  if (p === '/actas' && r.acta?.id) return { tipo: 'acta', id: r.acta.id }
  if (p === '/actas/sin-senal' && r.acta?.id) return { tipo: 'acta', id: r.acta.id } // NOVEDAD:sin-senal-actas
  if (p === '/evidencias' && r.evidencia?.id) return { tipo: 'evidencia', id: r.evidencia.id, evidencia: r.evidencia }
  if (p === '/visitas' && r.visita?.id) return { tipo: 'visita', id: r.visita.id, visita: r.visita }
  return null
}

// ---------- instantáneas: lo que se compara antes y después (solo campos de una lista, nunca el cuerpo entero) ----------
// Para no frenar la petición, el «antes» es UNA lectura liviana (sin firmas, fotos ni textos del acta) y guarda los componentes y
// subcomponentes como números ({c: id}, {s: id}); sus nombres se buscan después de responder (ver nombrar).
const C = (id) => (id ? { c: id } : '')
const S = (id) => (id ? { s: id } : '')

/** { objeto: {tipo, id, nombre, descripcion?}, componenteId, campos: { etiqueta: texto | [textos] } } de lo que se toca, o null. */
export async function instantanea(ref) {
  if (!ref) return null
  if (fallosParaPruebas.fallar === 'lectura') throw new Error('fallo forzado en la prueba')
  if (ref.tipo === 'usuario') {
    leyo()
    const u = await usuarioPorId(ref.id)
    if (!u) return null
    const campos = {
      Nombre: u.nombre,
      Rol: NOMBRE_ROL[u.rol] ?? 'Persona',
      Activo: sino(u.activo),
      Componente: C(u.componenteId),
      'Subcomponente principal': S(u.subcomponenteId),
      'Subcomponentes de apoyo': u.apoyo.map(S),
      Líder: sino(u.lider),
      Permisos: (u.permisos ?? []).filter((p) => p !== MARCA_CONFIG).map(nombrePermiso),
      Identidad: u.identidad || 'pendiente',
      Correo: tapar(u.email),
    }
    if (u.rol === 'admin-componente') campos['Componentes que administra'] = u.adminComponentes.map(C)
    return { objeto: { tipo: 'Persona', id: u.id, nombre: u.nombre, descripcion: NOMBRE_ROL[u.rol] ?? 'Persona' }, componenteId: u.componenteId ?? null, campos }
  }
  if (ref.tipo === 'componente') {
    leyo()
    const c = await componentePorId(ref.id)
    if (!c) return null
    return { objeto: { tipo: 'Componente', id: c.id, nombre: c.nombre, descripcion: c.sigla ?? '' }, componenteId: c.id, campos: { Nombre: c.nombre, Sigla: c.sigla ?? '', Activo: sino(c.activo !== false), Formatos: (c.formatos ?? []).map(formatoNombre) } }
  }
  if (ref.tipo === 'subcomponente') {
    leyo()
    const s = await subcomponentePorId(ref.id)
    if (!s) return null
    return { objeto: { tipo: 'Subcomponente', id: s.id, nombre: s.nombre, descripcion: C(s.componenteId) }, componenteId: s.componenteId ?? null, campos: { Nombre: s.nombre, Activo: sino(s.activo !== false), Formatos: (s.formatos ?? []).filter((f) => f !== '-acta-general' /* NOVEDAD:acta-general-opcional: marca interna, no es un formato */).map(formatoNombre) } }
  }
  if (ref.tipo === 'acta') {
    leyo()
    const a = await actaLiviana(ref.id)
    if (!a) return null
    const descripcion = [formatoNombre(a.tipo), a.establecimiento ? `Establecimiento: ${recortar(a.establecimiento, 80)}` : ''].filter(Boolean).join(' · ')
    const campos = {
      Número: a.numero ?? '',
      Estado: a.enPapelera ? 'En la papelera' : a.estado === 'borrador' ? 'Borrador' : a.estado === 'finalizada' ? 'Finalizada' : String(a.estado ?? ''),
      Formato: formatoNombre(a.tipo),
      Componente: C(a.componenteId),
      Subcomponente: S(a.subcomponenteId),
      Visita: a.visitaId ? `#${a.visitaId}` : '',
      'Envíos por correo': String(a.envios),
    }
    return { objeto: { tipo: 'Acta', id: a.id, nombre: a.numero ?? `Borrador #${a.id}`, descripcion }, componenteId: a.componenteId ?? null, campos, huellas: a.huellas }
  }
  if (ref.tipo === 'entidad') {
    leyo()
    const e = (await readContent())?.entidad ?? {}
    return { objeto: { tipo: 'Datos de la entidad', id: null, nombre: 'Datos de la entidad' }, componenteId: null, campos: Object.fromEntries(ENTIDAD_CAMPOS.map((c) => [c.etiqueta, e[c.id] ?? ''])) }
  }
  return null
}

/** Una foto de evidencia sin traer su imagen: solo a qué acta pertenece y si está en la papelera. */
async function datosEvidencia(idEv, evidencia, conActa = true) {
  leyo()
  const e = await evidenciaLiviana(idEv)
  const actaId = evidencia?.actaId ?? e?.actaId ?? null
  if (!e && !evidencia) return null
  if (conActa && actaId) leyo()
  const a = conActa && actaId ? await actaLiviana(actaId) : null
  return { objeto: { tipo: 'Foto de evidencia', id: idEv, nombre: `Foto #${idEv}`, descripcion: a ? `Acta ${a.numero ?? `Borrador #${a.id}`}` : '' }, componenteId: a?.componenteId ?? null, campos: { Estado: e?.enPapelera ? 'En la papelera' : 'Guardada', ...((evidencia?.municipio ?? e?.municipio) ? { Municipio: evidencia?.municipio ?? e?.municipio } : {}) } }
}

/** Cambia los {c: id} y {s: id} por los nombres actuales (una sola lectura de componentes y subcomponentes, ya respondida la petición). */
export async function nombrar(snaps) {
  const lista = snaps.filter(Boolean)
  const usa = (v) => v && typeof v === 'object' && !Array.isArray(v) && (v.c || v.s)
  const necesita = lista.some((s) => Object.values(s.campos).some((v) => (Array.isArray(v) ? v.some(usa) : usa(v))) || usa(s.objeto.descripcion))
  if (!necesita) return
  leyo()
  const comps = new Map((await listarComponentes()).map((c) => [c.id, c.nombre]))
  leyo()
  const subs = new Map((await listarSubcomponentes()).map((s) => [s.id, s.nombre]))
  const nombre = (v) => (usa(v) ? (v.c ? comps.get(v.c) ?? `#${v.c}` : subs.get(v.s) ?? `#${v.s}`) : v)
  for (const s of lista) {
    for (const [k, v] of Object.entries(s.campos)) s.campos[k] = Array.isArray(v) ? v.map(nombre) : nombre(v)
    s.objeto.descripcion = nombre(s.objeto.descripcion)
  }
}

/** La instantánea de «antes» (se toma antes de que la ruta haga nada; solo en peticiones que modifican). */
export async function capturarAntes(m, p) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) return { ref: null, antes: null }
  const ref = referenciaDeRuta(m, p)
  if (!ref) return { ref: null, antes: null }
  if (ref.tipo === 'evidencia') return { ref, antes: await datosEvidencia(ref.id, undefined, false) }
  return { ref, antes: await instantanea(ref) }
}

// ---------- comparar ----------
const iguales = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '')

/** Los campos que cambiaron, de qué a qué; en las listas, qué se agregó y qué se quitó. Sin «antes» (algo nuevo), los valores iniciales. */
export function comparar(antes, despues) {
  const cambios = []
  const agregados = []
  const quitados = []
  if (!despues) return { cambios, agregados, quitados }
  for (const [campo, nuevo] of Object.entries(despues.campos)) {
    const viejo = antes?.campos?.[campo]
    if (Array.isArray(nuevo)) {
      const v = Array.isArray(viejo) ? viejo : []
      const mas = nuevo.filter((x) => !v.includes(x))
      const menos = v.filter((x) => !nuevo.includes(x))
      if (mas.length) agregados.push({ campo, valores: mas.map((x) => valorSeguro(campo, x)) })
      if (menos.length) quitados.push({ campo, valores: menos.map((x) => valorSeguro(campo, x)) })
    } else if (antes ? !iguales(viejo, nuevo) : nuevo !== '') {
      cambios.push({ campo, ...(antes ? { antes: valorSeguro(campo, viejo) } : {}), despues: valorSeguro(campo, nuevo) })
    }
  }
  // el contenido del acta: solo se dice QUÉ campos se llenaron o cambiaron (por su huella), nunca su texto (puede traer firmas, cédulas y textos largos)
  if (antes?.huellas && despues.huellas) {
    const nombres = []
    for (const k of new Set([...Object.keys(antes.huellas), ...Object.keys(despues.huellas)])) if (antes.huellas[k] !== despues.huellas[k]) nombres.push(k)
    if (nombres.length) cambios.push({ campo: 'Campos del acta', despues: `${nombres.length} cambiado${nombres.length === 1 ? '' : 's'}: ${recortar(nombres.slice(0, 12).join(', ') + (nombres.length > 12 ? ` y ${nombres.length - 12} más` : ''), 190)}` })
  }
  return { cambios, agregados, quitados }
}

const lista = (v, max = 4) => (v.length > max ? `${v.slice(0, max).map((x) => `«${x}»`).join(', ')} y ${v.length - max} más` : v.map((x) => `«${x}»`).join(', ').replace(/, ([^,]*)$/, ' y $1'))

/** El «qué» en una frase en español. */
function frase({ cambios, agregados, quitados, accion, creado }) {
  const partes = []
  for (const campo of new Set([...quitados.map((x) => x.campo), ...agregados.map((x) => x.campo)])) {
    const q = quitados.find((x) => x.campo === campo)?.valores ?? []
    const a = agregados.find((x) => x.campo === campo)?.valores ?? []
    const permisos = campo === 'Permisos'
    const dosPartes = []
    if (q.length) dosPartes.push(permisos ? `Quitó ${q.length === 1 ? 'el permiso' : 'los permisos'} ${lista(q)}` : `Quitó de «${campo}»: ${lista(q)}`)
    if (a.length) dosPartes.push(permisos ? `${q.length ? 'agregó' : 'Agregó'} ${q.length ? '' : a.length === 1 ? 'el permiso ' : 'los permisos '}${lista(a)}` : `${q.length ? 'agregó' : 'Agregó'} a «${campo}»: ${lista(a)}`)
    partes.push(dosPartes.join(' y '))
  }
  if (cambios.length && !creado) partes.push(...cambios.slice(0, 3).map((c) => (c.antes !== undefined ? `Cambió «${c.campo}» de «${c.antes}» a «${c.despues}»` : `${c.campo}: ${c.despues}`)))
  if (cambios.length > 3 && !creado) partes.push(`y ${cambios.length - 3} cambio${cambios.length - 3 === 1 ? '' : 's'} más`)
  return partes.length ? partes.join('; ') : accion
}

/** Recorta el detalle a unos 4 KB quitando lo que sobre (siempre queda el qué, sobre qué, resultado y desde dónde). */
export function ajustar(c) {
  const tam = () => JSON.stringify(c).length
  let quitados = 0
  while (tam() > MAX_DETALLE) {
    const l = ['cambios', 'agregados', 'quitados'].map((k) => [k, c[k]]).filter(([, v]) => v.length).sort((a, b) => JSON.stringify(b[1]).length - JSON.stringify(a[1]).length)[0]
    if (l) {
      l[1].pop()
      quitados++
    } else {
      c.buscable = c.buscable.slice(0, Math.max(0, c.buscable.length - 400))
      c.que = recortar(c.que, 120)
      if (tam() > MAX_DETALLE) c.buscable = ''
      break
    }
  }
  if (quitados) c.recortado = quitados
  return c
}

const CODIGOS_NO_REGISTRABLES = new Set(['NOVELTY_PENDING', 'MODULE_OFF', 'SETTING_OFF', 'DEV_ONLY', 'IDENTIDAD_PENDIENTE'])
/** ¿Se anota un intento que no salió bien? Los rechazados por permisos (403) y los errores del servidor; el resto (datos mal escritos) no. */
export function registrableFallido(status, codigo) {
  return status >= 500 || (status === 403 && !CODIGOS_NO_REGISTRABLES.has(codigo))
}

/**
 * El detalle completo de un movimiento (va dentro de `detalle.completo`).
 * Datos: m, p, body, status, resp (la respuesta JSON), ctx { ref, antes }, accion, user, ip, ua.
 */
export async function construirDetalle({ m, p, body, status, resp, ctx, accion, user, ua }) {
  const ok = status < 400
  let ref = ctx?.ref ?? null
  const antes = ctx?.antes ?? null
  // si no se pudo tomar el «antes» (falló la lectura o tardó), no se inventa un cambio: solo se dice qué fue
  let sinComparar = Boolean(ctx?.sinAntes)
  const creado = !antes && ok && !sinComparar
  let despues = null
  // las lecturas (GET: el PDF o los archivos) no cambian nada: solo se anota el qué, sin leer el acta
  if (ok && m !== 'GET') {
    try {
      if (fallosParaPruebas.fallar === 'despues') throw new Error('fallo forzado en la prueba')
      const nueva = !ref ? referenciaDeRespuesta(m, p, resp) : null
      if (nueva) ref = nueva
      if (ref?.tipo === 'evidencia') despues = await datosEvidencia(ref.id, ref.evidencia)
      else if (ref?.tipo === 'visita') despues = { objeto: { tipo: 'Visita', id: ref.id, nombre: `Visita #${ref.id}`, descripcion: ref.visita?.municipio ?? '' }, componenteId: null, campos: { Municipio: ref.visita?.municipio ?? '', Tipo: ref.visita?.tipo ?? '', Establecimiento: ref.visita?.establecimiento ?? '' } }
      else if (ref) despues = await instantanea(ref)
      await nombrar([antes, despues])
    } catch (err) {
      console.error('historial detalle', err?.message)
      despues = null
      sinComparar = true
    }
  }
  if (!(ok && m !== 'GET') && antes) await nombrar([antes]).catch(() => {})
  // una foto que se quita o se recupera: el estado cambia aunque no haya «después» separado
  const referencia = despues ?? antes ?? (ctx?.antes ? ctx.antes : null)
  let { cambios, agregados, quitados } = comparar(creado ? null : antes, ok && !sinComparar ? despues : null)
  // permisos que se intentaron cambiar pero se rechazaron: lo pedido contra lo que tenía
  if (!ok && antes && ref?.tipo === 'usuario' && /^\/(permisos|usuarios)\/\d+$/.test(p) && Array.isArray(body?.permisos)) {
    const pedidos = body.permisos.filter((x) => typeof x === 'string' && x !== MARCA_CONFIG).map(nombrePermiso)
    const tenia = antes.campos.Permisos ?? []
    const mas = pedidos.filter((x) => !tenia.includes(x)).slice(0, 20)
    const menos = tenia.filter((x) => !pedidos.includes(x)).slice(0, 20)
    if (mas.length) agregados = [{ campo: 'Permisos', valores: mas.map((x) => recortar(x)) }]
    if (menos.length) quitados = [{ campo: 'Permisos', valores: menos.map((x) => recortar(x)) }]
  }
  // lo que no se puede comparar porque el servidor no lo guarda a la vista
  if (ok && body && typeof body === 'object') {
    if ((m === 'PUT' && /^\/usuarios\/\d+$/.test(p) && body.clave !== undefined) || (m === 'PUT' && p === '/session/clave')) cambios.push({ campo: 'Contraseña', despues: 'cambiada (no se guarda)' })
    if (m === 'PUT' && p === '/perfil') {
      const k = Object.keys(body).filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 12)
      if (k.length) cambios.push({ campo: 'Datos de su cuenta', despues: `cambió: ${k.join(', ')} (no se guardan los valores)` })
    }
    if (m === 'POST' && /^\/actas\/\d+\/enviar$/.test(p)) cambios.push({ campo: 'Enviado a', despues: recortar(taparLista(body.para) || 'el correo del establecimiento', 80) })
  }
  const motivoPropio = p === '/session' ? null : motivoDe(body)
  const resultado = ok ? 'hecho' : status === 403 || (m === 'POST' && p === '/session' && status < 500) ? 'rechazado' : 'error'
  const objeto = referencia?.objeto
    ? { tipo: referencia.objeto.tipo, id: referencia.objeto.id ?? undefined, nombre: recortar(referencia.objeto.nombre, 120), ...(referencia.objeto.descripcion ? { descripcion: recortar(referencia.objeto.descripcion, 160) } : {}) }
    : null
  const razon = !ok && typeof resp?.error === 'string' ? recortar(resp.error, 160) : null
  const c = {
    v: 1,
    que: recortar(frase({ cambios, agregados, quitados, accion, creado }), 400),
    objeto: objeto ?? undefined,
    quien: { nombre: recortar(user?.nombre ?? 'Sin sesión', 80), rol: NOMBRE_ROL[user?.rol] ?? null },
    cambios: cambios.slice(0, 40),
    agregados: agregados.slice(0, 20),
    quitados: quitados.slice(0, 20),
    resultado,
    ...(razon ? { razon } : {}),
    ...(motivoPropio ? { motivo: motivoPropio } : {}),
    dispositivo: dispositivo(ua),
    buscable: '',
  }
  c.buscable = recortar([c.que, objeto?.tipo, objeto?.nombre, objeto?.descripcion, ...cambios.map((x) => `${x.campo} ${x.antes ?? ''} ${x.despues}`), ...agregados.flatMap((x) => x.valores), ...quitados.flatMap((x) => x.valores), c.motivo, razon, c.dispositivo, resultado, c.quien.rol].filter(Boolean).join(' · '), 700)
  return { completo: ajustar(c), componenteId: referencia?.componenteId ?? null, objeto: referencia?.objeto ?? null }
}
