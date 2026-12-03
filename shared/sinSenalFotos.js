// NOVEDAD:sin-senal-fotos — las fotos de evidencia sin señal: quedan en cola en el celular (app para Android) y suben solas.
// Sin dependencias del navegador: el almacén, el reloj y el envío se reciben de fuera, así se prueba con node.
//
// Reglas: la cola es de cada cuenta (cerrar sesión no la borra y solo sube con la sesión de quien la creó); cada foto lleva un
// identificador que el servidor recuerda, así reintentar nunca la repite; la cola no vence ni borra nada sola: una foto solo sale del
// celular cuando el servidor confirma que la tiene, o si la persona la quita.
import { PENDIENTE_NUMERO } from './sinSenalActas.js'

export const ID_FOTOS = 'sin-senal-fotos'
export const MAX_FOTOS = 20
export const MAX_BYTES_FOTO = 4 * 1048576
export const EN_COLA = 'En cola: subirá cuando vuelva la señal'
export const PRIMERO_EL_ACTA = 'Primero sube el acta y después sus fotos. La marca de agua con su número se le pone al subir.'
export const SOLO_CON_TU_SESION = 'Las fotos en cola quedan en este celular y suben solas con la app abierta y con tu cuenta. Si cierras la sesión, esperan hasta que vuelvas a entrar. No desinstales la aplicación antes de que suban.'
export const SIN_LAS_FOTOS = 'Ni el PDF ni el correo del acta llevan las fotos: ellas suben aparte.'
export const SIN_ESPACIO = 'La foto NO quedó guardada: el celular no tiene espacio o no deja guardarla. Libera espacio y tómala o cárgala de nuevo.'
export const MUY_PESADA = 'La foto es muy pesada (máximo 4 MB).'
export const SIN_ACTA = 'El acta ya no está pendiente en este celular y no se sabe con qué número quedó, así que esta foto no puede subir. Sigue guardada aquí hasta que la quites.'
export const SIN_IMAGEN = 'La imagen ya no está completa en este celular: quítala y tómala de nuevo.'
export const NO_PREPARADA = 'El celular no pudo preparar la foto.'
export const NO_SE_RECUPERA = 'La foto solo está en este celular: si la quitas no se puede recuperar.'
export const PUDO_LLEGAR = ' Ya se intentó subir y no llegó respuesta: puede que el servidor ya la tenga.'
export const subidaFallo = (motivo) => `El acta no se pudo subir: ${motivo || 'el servidor no la aceptó.'} La foto sigue guardada en este celular; subirá cuando el acta suba.`
export const SIN_ENLACE = 'El acta ya llegó al servidor, pero el celular no pudo anotar su número en sus fotos (puede faltar espacio). Libera espacio: se vuelve a intentar sola y el acta no se repite.'
export const SIN_SEPARAR = 'No se pudo separar el acta: el celular no pudo pasar sus fotos. Libera espacio e inténtalo de nuevo.'
export const SEPARADA_A_MEDIAS = 'Solo una parte de las fotos pasó al acta aparte. No la separes otra vez: libera espacio y revisa las dos.'
export const NO_SE_LEEN = 'No se pudieron leer las fotos en cola de este celular. No se borró nada: cierra la aplicación y ábrela de nuevo.'
export const NO_SE_SABE = 'No se sabe si la foto llegó: se cortó la comunicación y el celular no tiene espacio para dejarla en cola. Antes de tomarla de nuevo, sal del acta, vuelve a entrar con señal y revisa si ya está.'
export const directaRechazada = (motivo) => `La foto NO quedó guardada: ${motivo || 'el servidor no la aceptó.'} Tampoco se pudo dejar en cola porque el celular no tiene espacio.`
/**
 * Subida directa (no hubo espacio para la cola). `pedir` manda SIEMPRE el mismo identificador, así repetir no duplica: si no se sabe si
 * llegó se intenta una vez más. Lanza con el motivo real, o con { dudosa: true } si no se puede saber.
 */
export async function subirSinCola(pedir) {
  let dudosa = false
  for (let i = 0; ; i++) {
    try {
      return await pedir()
    } catch (e) {
      const s = Number(e?.status) || 0
      const sinSaber = !s || s === 408 || s >= 500
      dudosa ||= sinSaber
      if (sinSaber && i === 0) continue
      throw Object.assign(new Error(dudosa ? NO_SE_SABE : directaRechazada(e?.message)), { dudosa })
    }
  }
}
export const cuantasFotos = (n) => (n === 1 ? '1 foto en cola' : `${n} fotos en cola`)
export const avisoAlDescartar = (n) => ` Con ella se quita${n === 1 ? '' : 'n'} ${cuantasFotos(n)} que no ha${n === 1 ? '' : 'n'} subido: no se puede${n === 1 ? '' : 'n'} recuperar.`
/** Lo que dice un acta que solo está en el celular sobre lo que necesita internet. */
export const textoNecesitaInternet = ({ pdf = false, correo = false } = {}) =>
  `${pdf ? `El PDF se puede ver aquí mismo y donde va el número dice «${PENDIENTE_NUMERO}».` : 'El PDF necesita internet.'} ${correo ? 'Con el acta finalizada, su correo se puede dejar en cola.' : 'El envío por correo necesita internet.'} Con el acta finalizada, las fotos se pueden tomar ya: quedan en cola y suben después del acta. ${SIN_LAS_FOTOS}`

/** Espera entre intentos (crece hasta una hora) y cuántas veces puede contestar «ahora no» el servidor antes de dejarla quieta. */
export const ESPERAS = [30000, 60000, 120000, 300000, 900000, 1800000, 3600000]
export const MAX_INTENTOS = 30
export const esperaDe = (n) => ESPERAS[Math.min(Math.max(n, 1), ESPERAS.length) - 1]
/** Si el servidor dice que se llegó al tope de peticiones, no se insiste antes de esto. */
export const ESPERA_TOPE = 15 * 60000

export const esDeActa = (x, { actaId = null, local = null } = {}) => Boolean((local && x.local === local) || (actaId && x.actaId === actaId))

/**
 * La cola. almacen = { listar() → [foto], leer(clave), poner(foto, imagen?) (las dos juntas o ninguna), quitar(clave), imagen(clave) }.
 * enviar(foto, imagen, token) → { status, data } (status 0 = no hubo respuesta). pendiente(cuenta, id) → el acta sin subir, o null.
 */
export function crearColaFotos({ almacen, enviar, pendiente = async () => null, nuevoId = () => globalThis.crypto.randomUUID(), ahora = () => Date.now() }) {
  const enviando = new Set()
  const oyentes = new Set()
  const subidas = new Set()
  /** lo que le pasó a un acta pendiente mientras la app está abierta (una foto puede guardarse justo cuando el acta acaba de subir) */
  const enlaces = new Map()
  let version = 0
  let corriendo = null
  /** lo que no se pudo escribir (celular lleno): vale mientras la app está abierta; en el celular queda lo anterior */
  const sinEscribir = new Map()
  /** actas pendientes cuyas fotos aún no se pudieron enlazar */
  const sinEnlace = new Set()
  const vista = (x) => (x ? (sinEscribir.get(x.clave) ?? x) : x)
  const todas = async () => (await almacen.listar()).map(vista)
  const escribir = async (y) => {
    await almacen.poner(y)
    sinEscribir.delete(y.clave)
  }
  const borrar = async (clave) => {
    await almacen.quitar(clave)
    sinEscribir.delete(clave)
  }

  const avisar = () => {
    version += 1
    for (const f of oyentes) f()
  }
  // las escrituras van en fila (dentro de ella nunca se consulta la cola de actas)
  let fila = Promise.resolve()
  const enFila = (f) => {
    const r = fila.then(f)
    fila = r.catch(() => {})
    return r
  }
  const mia = async (cuenta, clave) => {
    const x = vista(await almacen.leer(clave))
    return x && x.cuenta === cuenta ? x : null
  }
  const orden = (a, b) => a.creado - b.creado
  const listar = (cuenta) => fila.then(async () => (await todas()).filter((x) => x.cuenta === cuenta).sort(orden))
  const leer = (cuenta, clave) => fila.then(() => mia(cuenta, clave))
  const imagen = (cuenta, clave) => fila.then(async () => ((await mia(cuenta, clave)) ? ((await almacen.imagen(clave)) ?? null) : null))
  const cambiar = (cuenta, clave, f) =>
    enFila(async () => {
      const x = await mia(cuenta, clave)
      if (!x) return null
      const y = f(x)
      // con el celular lleno las fotos en cola suben igual: el identificador impide repetirlas
      await escribir(y).catch(() => sinEscribir.set(clave, y))
      avisar()
      return y
    })

  const enlazar = (x) => {
    let y = x
    for (let e = y.local && enlaces.get(y.local); e; e = y.local && enlaces.get(y.local)) y = { ...y, ...e }
    return y
  }

  /**
   * Guarda una foto en la cola. `yaHay`: las que el acta ya tiene en el servidor. Lanza { code: 'TOPE' } o { code: 'SIN_ESPACIO' }:
   * si lanza, la foto NO quedó guardada.
   */
  const encolar = (cuenta, campos, bytes, yaHay = 0) =>
    enFila(async () => {
      const base = enlazar({ actaId: null, local: null, numero: null, tipo: '', ...campos })
      const enCola = (await todas()).filter((x) => x.cuenta === cuenta && esDeActa(x, base)).length
      if (yaHay + enCola >= MAX_FOTOS) throw Object.assign(new Error(`Cada acta lleva hasta ${MAX_FOTOS} fotos.`), { code: 'TOPE' })
      const item = { ...base, clave: nuevoId(), cuenta, creado: ahora(), estado: 'cola', motivo: '', porActa: false, intentos: 0, caidas: 0, proximo: 0, red: false, sinRespuesta: false }
      try {
        await almacen.poner(item, bytes)
      } catch {
        throw Object.assign(new Error(SIN_ESPACIO), { code: 'SIN_ESPACIO' })
      }
      avisar()
      return item
    })

  /** Solo por decisión de la persona (con confirmación en pantalla), y no mientras está subiendo. */
  const quitar = (cuenta, clave) =>
    enFila(async () => {
      if (enviando.has(clave) || !(await mia(cuenta, clave))) return false
      await borrar(clave)
      avisar()
      return true
    })

  /** Vuelve a la cola con el MISMO identificador: si el servidor ya la tenía, no la repite. */
  const reintentar = (cuenta, clave) => (enviando.has(clave) ? Promise.resolve(null) : cambiar(cuenta, clave, (x) => ({ ...x, estado: 'cola', motivo: '', porActa: false, intentos: 0, caidas: 0, proximo: 0, red: false })))

  const detener = (cuenta, clave, motivo, porActa = false) => cambiar(cuenta, clave, (x) => ({ ...x, estado: 'fallido', motivo, porActa }))

  // ---- lo que pasa con el acta que todavía no ha subido ----
  // lanza si alguna no se pudo escribir ({ movidas, claves }); se mira lo que está escrito en el celular, no lo de la memoria
  const delPendiente = (p, f) =>
    enFila(async () => {
      let movidas = 0
      const claves = []
      for (const x of await almacen.listar()) {
        if (x.cuenta !== p.cuenta || x.local !== p.id) continue
        const y = f(vista(x))
        try {
          await escribir(y)
          movidas += 1
        } catch {
          sinEscribir.set(x.clave, y)
          claves.push(x.clave)
        }
        avisar()
      }
      if (claves.length) throw Object.assign(new Error(SIN_ENLACE), { movidas, claves })
    })
  /** Si había fallado por culpa del acta, vuelve sola a la cola. */
  const revive = (x) => (x.porActa ? { ...x, estado: 'cola', motivo: '', porActa: false, intentos: 0, proximo: 0 } : { ...x, proximo: 0 })
  const actaSubida = (p, acta) => {
    const cambio = { local: null, actaId: acta.id, numero: acta.numero ?? null }
    enlaces.set(p.id, cambio)
    return delPendiente(p, (x) => ({ ...revive(x), ...cambio })).then(
      () => void sinEnlace.delete(p.id),
      (e) => {
        sinEnlace.add(p.id)
        throw e
      },
    )
  }
  const actaRechazada = (p, motivo) => delPendiente(p, (x) => (x.estado === 'cola' || x.porActa ? { ...x, estado: 'fallido', motivo: subidaFallo(motivo), porActa: true } : x))
  const actaAparte = (p, otro) => {
    const cambio = { local: otro.id, actaId: null, numero: null }
    enlaces.set(p.id, cambio)
    return delPendiente(p, (x) => ({ ...revive(x), ...cambio })).catch((e) => {
      if (!e?.movidas) {
        // no pasó ninguna: todo queda como estaba
        enlaces.delete(p.id)
        for (const k of e?.claves ?? []) sinEscribir.delete(k)
      }
      throw Object.assign(new Error(e?.movidas ? SEPARADA_A_MEDIAS : SIN_SEPARAR), { movidas: e?.movidas ?? 0 })
    })
  }
  /** El acta pendiente se descartó: la cola NO borra nada sola; la foto queda detenida. */
  const actaDescartada = (p) => delPendiente(p, (x) => ({ ...x, estado: 'fallido', motivo: SIN_ACTA, porActa: false }))
  /** La persona confirmó descartar el acta sabiendo cuántas fotos se van con ella. → cuántas se quitaron */
  const quitarDeActa = (cuenta, local) =>
    enFila(async () => {
      let n = 0
      for (const x of await almacen.listar()) {
        if (x.cuenta !== cuenta || vista(x).local !== local) continue
        await borrar(x.clave)
        n += 1
      }
      if (n) avisar()
      return n
    })

  // ---- la subida ----
  /** Lo que contestó el servidor. → 'sigue' | 'conexion' | 'sesion' | 'espera' */
  async function anotar(cuenta, x, r, antes, token) {
    const status = Number(r?.status) || 0
    const data = r?.data && typeof r.data === 'object' ? r.data : null
    const code = String(data?.code ?? '')
    const motivo = String(data?.error ?? '').slice(0, 400)
    const bien = status >= 200 && status < 300 && Boolean(data?.evidencia || data?.repetida === true)
    if (bien) {
      // solo ahora sale del celular: el servidor confirmó que la tiene
      // si ni borrar se puede, se reintenta con el mismo identificador y el servidor confirma que ya la tiene
      await enFila(() => borrar(x.clave)).catch(() => {})
      avisar()
      for (const f of subidas) f({ clave: x.clave, cuenta, actaId: x.actaId, evidencia: data.evidencia ?? null, data, token })
      return 'sigue'
    }
    if (!status || status === 408 || status < 400) {
      await cambiar(cuenta, x.clave, (y) => ({ ...y, red: true, sinRespuesta: r?.sinSalir ? antes : true, motivo: '', caidas: y.caidas + 1, proximo: ahora() + esperaDe(y.caidas + 1) }))
      return 'conexion'
    }
    if (status === 401) {
      await cambiar(cuenta, x.clave, (y) => ({ ...y, sinRespuesta: antes }))
      return 'sesion'
    }
    const pasajero = status === 429 || status >= 500 || ['NOVELTY_PENDING', 'MODULE_OFF', 'PAUSED'].includes(code)
    if (!pasajero) {
      await cambiar(cuenta, x.clave, (y) => ({ ...y, estado: 'fallido', porActa: false, red: false, sinRespuesta: antes, motivo: motivo || (status === 413 ? MUY_PESADA : 'El servidor no la aceptó.') }))
      return 'sigue'
    }
    await cambiar(cuenta, x.clave, (y) => {
      const intentos = y.intentos + 1
      const por = motivo || 'El servidor no la pudo recibir ahora.'
      const base = { ...y, intentos, red: false, sinRespuesta: status >= 500 ? true : antes, motivo: por }
      return intentos >= MAX_INTENTOS ? { ...base, estado: 'fallido' } : { ...base, proximo: ahora() + (status === 429 ? Math.max(ESPERA_TOPE, esperaDe(intentos)) : esperaDe(intentos)) }
    })
    // con el servidor así, las demás tampoco se piden ahora
    return 'espera'
  }

  async function una(cuenta, clave, token, sigue) {
    let x = await leer(cuenta, clave)
    if (!x || x.estado !== 'cola') return 'sigue'
    if (x.local && enlaces.has(x.local)) x = (await cambiar(cuenta, clave, enlazar)) ?? x
    if (x.local) {
      // primero sube el acta y recibe su número; después suben sus fotos
      const p = await pendiente(cuenta, x.local)
      if (p && p.estado !== 'rechazada') return 'sigue'
      if (p) {
        await detener(cuenta, clave, subidaFallo(p.motivo), true)
        return 'sigue'
      }
      // pudo subir justo ahora: la subida anota el número ANTES de quitar el pendiente
      x = await leer(cuenta, clave)
      if (!x || x.estado !== 'cola') return 'sigue'
    }
    if (x.local || !x.actaId) {
      await detener(cuenta, clave, SIN_ACTA)
      return 'sigue'
    }
    const bytes = await imagen(cuenta, clave)
    if (!bytes) {
      await detener(cuenta, clave, SIN_IMAGEN)
      return 'sigue'
    }
    if (!sigue()) return 'sesion'
    enviando.add(clave)
    try {
      const antes = x.sinRespuesta
      // se anota ANTES de pedir: si la app se cierra a la mitad, se sabe que pudo llegar (y se reintenta con el mismo identificador)
      const y = await cambiar(cuenta, clave, (z) => ({ ...z, sinRespuesta: true }))
      if (!y) return 'sigue'
      if (!sigue()) return 'sesion'
      const r = await enviar(y, bytes, token).catch(() => ({ status: 0 }))
      return await anotar(cuenta, y, r, antes, token)
    } finally {
      enviando.delete(clave)
      avisar()
    }
  }

  /**
   * Sube lo que le toca a ESA cuenta, de a una; solo corre una subida a la vez. `volvio`: volvió la señal o se abrió la app (lo que falló
   * por falta de red no espera). `sigue()` corta apenas cambia la sesión. → 'bien' | 'conexion' | 'sesion' | 'espera'
   */
  function procesar(cuenta, token, { solo = null, volvio = false, sigue = () => true } = {}) {
    const turno = async () => {
      for (const x of await listar(cuenta)) {
        if (solo ? x.clave !== solo : x.estado !== 'cola' || (x.proximo > ahora() && !(volvio && x.red))) continue
        if (!sigue()) return 'sesion'
        const r = await una(cuenta, x.clave, token, sigue)
        if (r !== 'sigue') return r
      }
      return 'bien'
    }
    const r = (corriendo ?? Promise.resolve()).then(turno, turno)
    corriendo = r.catch(() => {})
    return r
  }

  return {
    listar,
    leer,
    imagen,
    encolar,
    quitar,
    reintentar,
    procesar,
    actaSubida,
    actaRechazada,
    actaDescartada,
    actaAparte,
    quitarDeActa,
    estaSubiendo: (clave) => enviando.has(clave),
    faltaEnlazar: (local) => sinEnlace.has(local),
    alSubir: (f) => {
      subidas.add(f)
      return () => subidas.delete(f)
    },
    version: () => version,
    suscribir: (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
  }
}
