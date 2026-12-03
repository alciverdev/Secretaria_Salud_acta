// NOVEDAD:sin-senal-lectura — trabajo sin señal, parte 1 (solo lectura): qué se guarda, por cuánto tiempo, y cuándo se usa la copia.
// Sin dependencias ni DOM: el almacén (IndexedDB en el teléfono) y el reloj se reciben de fuera, así se prueba con node.
//
// Reglas: lo guardado es POR CUENTA (la clave lleva el id); se usa solo si falla la CONEXIÓN (nunca ante un 401/403 del servidor), y
// como mucho 1 día desde el último contacto correcto. La cola de envío (partes siguientes) irá en un almacén APARTE: `borrarTodo` aquí
// solo borra copias para ver, nunca algo pendiente de enviar.

export const ID_NOVEDAD = 'sin-senal-lectura'
export const MAX_SIN_CONTACTO = 24 * 60 * 60 * 1000
/** Milisegundos de espera antes de caer a la copia (o de rendirse si no hay copia). */
// los documentos pesan: con señal lenta no se cortan pronto para abrir una copia vieja (sin red fallan enseguida y ahí sí sale la copia)
export const ESPERAS = { conCopia: 6000, yaSinSenal: 3000, sinCopia: 20000, archivo: 60000, sesion: 5000, entreVueltas: 15000 }
/** Cuánto puede atrasarse el reloj del teléfono sin sospechar. */
const MARGEN_RELOJ = 5 * 60 * 1000
export const ES_COPIA_PDF = 'Se abrió la copia guardada en este teléfono: puede no tener los últimos cambios.'
/** Topes de lo guardado y de lo que se precarga. */
export const LIMITES = { entradas: 300, bytes: 60 * 1024 * 1024, porEntrada: 8 * 1024 * 1024, actas: 20, contratos: 3, visitas: 10 }

/** NOVEDAD:sin-senal-pdf: dónde se guarda en el teléfono lo de «Mi firma» (no es una dirección del servidor). */
export const APARTE_FIRMA = 'aparte/mi-firma'
export const NECESITA_CONEXION = 'Necesita conexión. No se pudo confirmar con el servidor; inténtalo cuando vuelva la señal.'
export const NO_GUARDADO = 'Necesita conexión: esto no está guardado en este teléfono.'
export const PARA_ENTRAR = 'Necesita conexión para entrar.'
export const PASADO_EL_DIA = 'Necesita conexión: pasó más de un día sin conectarse con el servidor.'

/** 'json' o 'archivo' si esa consulta se puede guardar para verla sin señal; null si no. */
export function claseDeRuta(ruta) {
  const r = String(ruta)
  if (/^\/actas(\/formularios|\/\d+)?$/.test(r)) return 'json'
  if (/^\/actas\/\d+\/pdf$/.test(r) || /^\/archivos-pdf\/\d+$/.test(r)) return 'archivo'
  if (/^\/contratos\/(mios|\d+)$/.test(r)) return 'json'
  if (/^\/visitas(\?[^#]*)?$/.test(r) || /^\/visitas\/\d+\/info$/.test(r)) return 'json'
  if (r === '/legal') return 'json'
  return null
}

/**
 * ¿El último contacto todavía sirve para entrar y ver lo guardado? `visto` es la hora más alta que ha marcado este teléfono: si ahora
 * marca menos, devolvieron el reloj y hace falta conexión.
 */
export function vigente(contacto, ahora, visto = contacto) {
  const c = Number(contacto)
  const a = Number(ahora)
  const alto = Math.max(c, Number(visto) || c)
  const t = Math.max(a, alto) - c
  return Number.isFinite(t) && Number.isFinite(a) && t <= MAX_SIN_CONTACTO && a >= alto - MARGEN_RELOJ
}

/** Fallo de conexión: sin respuesta, o la pasarela caída. La app en pausa (503 PAUSED) es una respuesta del servidor. */
export function esFalloDeConexion(e) {
  const s = Number(e && e.status)
  if (!s) return true
  return (s === 502 || s === 503 || s === 504) && e.code !== 'PAUSED'
}

/** Las claves que sobran cuando se pasan los topes: primero lo guardado hace más tiempo. */
export function sobrantes(metas, limites = LIMITES) {
  const orden = [...metas].sort((a, b) => b.fecha - a.fecha)
  const fuera = []
  let n = 0
  let bytes = 0
  for (const m of orden) {
    if (n + 1 > limites.entradas || bytes + m.bytes > limites.bytes) fuera.push(m.clave)
    else {
      n += 1
      bytes += m.bytes
    }
  }
  return fuera
}

/** Qué actas propias vale la pena traer en segundo plano: las más recientes, hasta el tope. */
export function actasParaPrecargar(actas, max = LIMITES.actas) {
  return (Array.isArray(actas) ? actas : [])
    .filter((a) => a && a.propia && Number.isInteger(a.id))
    .sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)))
    .slice(0, max)
}

const error = (code, message, status = 0) => Object.assign(new Error(message), { status, code })

/** Corre `traer` con tiempo límite: al vencer se cancela y cuenta como fallo de conexión. */
export function conLimite(traer, ms, externa) {
  const ac = new AbortController()
  return new Promise((ok, mal) => {
    const cancelar = () => {
      ac.abort()
      fin(mal, error('CANCELADO', 'Cancelado.'))
    }
    const t = setTimeout(() => {
      ac.abort()
      fin(mal, error('SIN_CONEXION', NECESITA_CONEXION))
    }, ms)
    const fin = (f, v) => {
      clearTimeout(t)
      externa?.removeEventListener('abort', cancelar)
      f(v)
    }
    if (externa?.aborted) return cancelar()
    externa?.addEventListener('abort', cancelar)
    Promise.resolve()
      .then(() => traer(ac.signal))
      .then((v) => fin(ok, v), (e) => fin(mal, e))
  })
}

/**
 * El motor de las copias. respaldo = { leer(clave), poner(entrada), quitar(clave), listar() → [{clave,cuenta,fecha,bytes}], vaciar() }.
 * huella(token) identifica la sesión sin guardar la llave. alBorrar() limpia lo que haya fuera del almacén (archivos abiertos).
 */
export function crearMotor({ respaldo, huella, ahora = () => Date.now(), esperas: plazos = ESPERAS, limites = LIMITES, alBorrar = () => {} }) {
  const esperas = { ...ESPERAS, ...plazos }
  let cuenta = null
  let bloqueada = false // pidió borrar sus datos personales: no se guarda nada
  let generacion = 0 // sube al borrar: lo que venía en camino ya no se guarda
  let ultimaVuelta = -Infinity
  let sesionIntentada = false // solo el primer /session (al abrir la app) se corta pronto
  let vueltaPendiente = null
  let estado = { sin: false, fecha: null }
  let contactoConocido = null
  let fechaCopia = null
  const oyentes = new Set()
  const vueltas = new Set()

  // las escrituras van en fila: así un borrado nunca queda por detrás de un guardado anterior
  let fila = Promise.resolve()
  const enFila = (f) => (fila = fila.then(f).catch(() => {}))
  const leer = (clave) => fila.then(() => respaldo.leer(clave)).catch(() => undefined)

  const publicar = (sin) => {
    const fecha = sin ? (fechaCopia ?? contactoConocido) : null
    if (estado.sin === sin && estado.fecha === fecha) return
    estado = { sin, fecha }
    for (const f of oyentes) f()
  }

  /** Anota la hora más alta vista (así se nota si después devuelven el reloj). */
  const anotarVisto = () =>
    enFila(async () => {
      const r = await respaldo.leer('sesion')
      if (r && ahora() - (r.visto ?? r.contacto) >= 60000) await respaldo.poner({ ...r, visto: ahora() })
    })

  const registro = async (token) => {
    const r = await leer('sesion')
    return r && token && r.huella === (await huella(token)) ? r : null
  }

  function guardarSesion(usuario, token, contacto) {
    if (!usuario || !token) return fila
    const nueva = Number(usuario.id)
    const otra = cuenta !== null && cuenta !== nueva
    cuenta = nueva
    if (usuario.borradoPedido || usuario.borradoHecho) return bloquear()
    bloqueada = false
    if (otra) generacion += 1
    const g = generacion
    return enFila(async () => {
      const h = await huella(token)
      const antes = await respaldo.leer('sesion')
      // nunca quedan juntas las copias de dos cuentas
      for (const m of await respaldo.listar()) if (m.clave !== 'sesion' && m.cuenta !== nueva) await respaldo.quitar(m.clave)
      if (g !== generacion) return
      const cuando = contacto ?? (antes && antes.cuenta === nueva && antes.huella === h ? antes.contacto : ahora())
      contactoConocido = cuando
      // un contacto nuevo con el servidor reinicia la hora vista; sin él se conserva la más alta
      const visto = contacto === undefined && antes && antes.cuenta === nueva && antes.huella === h ? Math.max(antes.visto ?? antes.contacto, ahora()) : cuando
      await respaldo.poner({ clave: 'sesion', cuenta: nueva, usuario, huella: h, contacto: cuando, visto, fecha: cuando, bytes: 0 })
    })
  }

  function bloquear() {
    generacion += 1
    bloqueada = true
    enFila(() => respaldo.vaciar())
    alBorrar()
    return fila
  }

  function borrarTodo() {
    generacion += 1
    cuenta = null
    bloqueada = false
    sesionIntentada = false
    contactoConocido = null
    fechaCopia = null
    clearTimeout(vueltaPendiente)
    vueltaPendiente = null
    enFila(() => respaldo.vaciar())
    publicar(false)
    alBorrar()
    return fila
  }

  const avisarVuelta = () => {
    ultimaVuelta = ahora()
    for (const f of vueltas) f()
  }

  /** Las pantallas se refrescan al volver la señal, como mucho una vez cada plazo: una vuelta antes de tiempo espera, no se pierde. */
  function volvioLaSenal() {
    if (vueltaPendiente !== null) return
    const falta = esperas.entreVueltas - (ahora() - ultimaVuelta)
    if (falta < 0) return avisarVuelta()
    const g = generacion
    vueltaPendiente = setTimeout(() => {
      vueltaPendiente = null
      if (g === generacion && !estado.sin) avisarVuelta()
    }, Math.min(falta, esperas.entreVueltas))
  }

  /** El servidor contestó: se anota el contacto y, si veníamos sin señal, se avisa para refrescar. */
  async function exito(token) {
    const volvio = estado.sin
    fechaCopia = null
    contactoConocido = ahora()
    publicar(false)
    if (volvio) volvioLaSenal()
    const g = generacion
    await enFila(async () => {
      const r = await respaldo.leer('sesion')
      if (!r || g !== generacion || r.huella !== (await huella(token))) return
      const a = ahora()
      if (a >= r.contacto && a - r.contacto < 30000 && (r.visto ?? r.contacto) - a < 30000) return
      await respaldo.poner({ ...r, contacto: a, visto: a, fecha: a })
    })
  }

  function fallo() {
    publicar(true)
  }

  function guardable(ruta, datos) {
    if (datos === null || datos === undefined) return false
    // de contratos solo lo propio («Mi contrato»), aunque la persona pueda ver los de otros
    if (/^\/contratos\/\d+$/.test(ruta)) return datos?.contrato?.propio === true
    return true
  }

  async function esPdfPropio(ruta, c) {
    const id = Number(ruta.split('/')[2])
    const mios = await leer(`${c}|/contratos/mios`)
    return Boolean(mios?.datos?.contratos?.some((x) => x.pdfs?.some((p) => p.id === id)))
  }

  function guardar(c, ruta, datos, g) {
    const bytes = typeof Blob !== 'undefined' && datos instanceof Blob ? datos.size : JSON.stringify(datos).length * 2
    return enFila(async () => {
      if (g !== generacion || bloqueada || cuenta !== c) return
      const clave = `${c}|${ruta}`
      if (bytes > limites.porEntrada) return respaldo.quitar(clave)
      await respaldo.poner({ clave, cuenta: c, datos, fecha: ahora(), bytes })
      for (const k of sobrantes((await respaldo.listar()).filter((m) => m.clave !== 'sesion'), limites)) await respaldo.quitar(k)
    })
  }

  async function pedirSesion(token, traer, externa) {
    const g = generacion // antes de la primera espera: si mientras tanto se cierra la sesión, no se guarda
    const previa = await registro(token)
    try {
      // al abrir no se hace esperar; los reintentos van de fondo y aguantan una señal lenta, para que usuario y permisos sí se refresquen
      const espera = previa && !sesionIntentada ? esperas.sesion : esperas.sinCopia
      sesionIntentada = true
      const datos = await conLimite(traer, espera, externa)
      // si mientras venía se cerró la sesión, no se guarda nada
      if (g !== generacion) return { datos }
      fechaCopia = null
      await guardarSesion(datos.usuario, token, ahora())
      await exito(token)
      return { datos }
    } catch (e) {
      if (externa?.aborted || !esFalloDeConexion(e)) throw e
      const r = await registro(token)
      contactoConocido = r?.contacto ?? null
      fallo()
      if (!r) throw error('SIN_SENAL_VENCIDA', PARA_ENTRAR)
      await anotarVisto()
      if (!vigente(r.contacto, ahora(), r.visto)) throw error('SIN_SENAL_VENCIDA', PASADO_EL_DIA)
      cuenta = r.cuenta
      return { datos: { usuario: r.usuario }, copia: r.contacto }
    }
  }

  /** Una consulta: del servidor si responde a tiempo; si falla la conexión, la copia de ESTA cuenta. → { datos, copia? (fecha) } */
  async function pedir(ruta, token, traer, { senal } = {}) {
    if (ruta === '/session') return pedirSesion(token, traer, senal)
    const c = cuenta
    const g = generacion
    const clase = c === null ? null : claseDeRuta(ruta)
    const copia = clase ? await leer(`${c}|${ruta}`) : undefined
    const espera = clase === 'archivo' ? esperas.archivo : copia ? (estado.sin ? esperas.yaSinSenal : esperas.conCopia) : esperas.sinCopia
    try {
      const datos = await conLimite(traer, espera, senal)
      if (ruta !== '/legal') await exito(token)
      if (clase && g === generacion && guardable(ruta, datos) && (!ruta.startsWith('/archivos-pdf/') || (await esPdfPropio(ruta, c)))) await guardar(c, ruta, datos, g)
      return { datos }
    } catch (e) {
      if (senal?.aborted) throw e
      if (!esFalloDeConexion(e)) {
        // ya no puede verlo o ya no existe: la copia se quita
        if (clase && [403, 404, 410].includes(Number(e.status))) await enFila(() => respaldo.quitar(`${c}|${ruta}`))
        throw e
      }
      const r = await registro(token)
      contactoConocido = r?.contacto ?? contactoConocido
      fallo()
      if (r) await anotarVisto()
      if (!copia || g !== generacion || bloqueada) throw error('SIN_CONEXION', NO_GUARDADO)
      if (!r || r.cuenta !== c || !vigente(r.contacto, ahora(), r.visto)) throw error('SIN_SENAL_VENCIDA', PASADO_EL_DIA)
      fechaCopia = fechaCopia === null ? copia.fecha : Math.min(fechaCopia, copia.fecha)
      publicar(true)
      return { datos: copia.datos, copia: copia.fecha }
    }
  }

  /** Después de un cambio que el servidor SÍ aceptó: las copias no se quedan atrás. */
  async function escrito(ruta, metodo, cuerpo, respuesta, token, deCuenta) {
    // NOVEDAD:sin-senal-actas: con `deCuenta`, la respuesta de una subida tardía no toca nada si ya hay otra cuenta (sin él, como siempre)
    if (deCuenta !== undefined && deCuenta !== cuenta) return
    await exito(token)
    if (ruta === '/mis-datos/borrado') {
      if (metodo === 'POST') await bloquear()
      else if (metodo === 'DELETE') bloqueada = false
      return
    }
    const c = cuenta
    if (c === null || (deCuenta !== undefined && deCuenta !== c)) return
    if (/^\/perfil(\/firma)?$/.test(ruta)) return enFila(() => respaldo.quitar(`${c}|${APARTE_FIRMA}`)) // NOVEDAD:sin-senal-pdf: cambió «Mi firma»; lo guardado se vuelve a traer
    // las fotos y la visita salen en el PDF del acta: su copia ya no sirve
    const visita = /^\/actas\/(\d+)\/visita$/.exec(ruta)
    const deActa = visita?.[1] ?? (ruta === '/evidencias' ? cuerpo?.actaId : null)
    if (deActa) return enFila(() => respaldo.quitar(`${c}|/actas/${deActa}/pdf`))
    // al quitar o recuperar una foto no se sabe de qué acta es: se quitan las copias de todos los PDF de actas
    if (/^(\/papelera)?\/evidencias\/\d+(\/recuperar)?$/.test(ruta)) {
      return enFila(async () => {
        for (const x of await respaldo.listar()) if (/\|\/actas\/\d+\/pdf$/.test(x.clave)) await respaldo.quitar(x.clave)
      })
    }
    const m = /^\/actas\/(\d+)(\/finalizar)?$/.exec(ruta)
    if (!m) return
    const clave = `${c}|/actas/${m[1]}`
    const g = generacion
    await enFila(async () => {
      await respaldo.quitar(`${clave}/pdf`)
      if (metodo === 'DELETE' && !m[2]) return respaldo.quitar(clave)
      const e = await respaldo.leer(clave)
      if (!e || g !== generacion || !e.datos?.acta) return
      const acta = m[2] ? respuesta?.acta : cuerpo?.datos ? { ...e.datos.acta, datos: cuerpo.datos } : null
      if (acta) await respaldo.poner({ ...e, datos: { ...e.datos, acta }, fecha: ahora() })
    })
  }

  return {
    pedir,
    escrito,
    /** NOVEDAD:sin-senal-pdf: algo que la app guarda a propósito para la cuenta (se borra junto con las copias). */
    guardarAparte: (clave, datos, deCuenta, g = generacion) => (cuenta === null || cuenta !== deCuenta ? fila : guardar(cuenta, clave, datos, g)),
    leerAparte: async (clave) => (cuenta === null ? null : ((await leer(`${cuenta}|${clave}`)) ?? null)),
    quitarAparte: (clave) => {
      const c = cuenta
      return c === null ? fila : enFila(() => respaldo.quitar(`${c}|${clave}`))
    },
    /** NOVEDAD:sin-senal-actas: de quién son las copias ahora (para anotar con qué cuenta salió una petición). */
    cuenta: () => cuenta,
    /** NOVEDAD:sin-senal-actas: la hora más alta que este teléfono ha marcado en la sesión (para notar si devolvieron el reloj). */
    horaVista: async () => {
      const r = await leer('sesion')
      return r ? Math.max(r.contacto ?? 0, r.visto ?? 0) : null
    },
    fallo,
    exito,
    guardarSesion,
    borrarTodo,
    /** Cuándo se guardó la copia de esa consulta para la cuenta actual (null si no hay). */
    fechaCopia: async (ruta) => (cuenta === null ? null : ((await leer(`${cuenta}|${ruta}`))?.fecha ?? null)),
    generacion: () => generacion,
    estado: () => estado,
    /** Se cambió de pantalla: la fecha del aviso vuelve a ser la del último contacto. */
    otraPantalla: () => {
      fechaCopia = null
      if (estado.sin) publicar(true)
    },
    suscribir: (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
    alVolver: (f) => {
      vueltas.add(f)
      return () => vueltas.delete(f)
    },
  }
}
