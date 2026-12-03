// NOVEDAD:sin-senal-correo — «Enviar con el PDF» sin señal: el correo del acta queda en cola en el celular (app para Android).
// Sin dependencias del navegador: el almacén, el reloj y el envío se reciben de fuera, así se prueba con node.
//
// Reglas: la cola es de cada cuenta (cerrar sesión no la borra y solo sale con la sesión de quien la creó); cada envío lleva un
// identificador que el servidor recuerda, así reintentar nunca repite un correo; si no se puede saber si salió, no se reenvía solo: la
// persona decide; en el celular se guarda solo lo necesario (acta, destinatarios, aceptación, fecha y cuenta), nunca el PDF.
import { MAX_DESTINATARIOS, motivoInvalido, separarDirecciones, sinRepetidas } from './destinatarios.js'
import { CORREO_OK } from './identidad.js'
import { PENDIENTE_NUMERO } from './sinSenalActas.js'

export const ID_CORREO = 'sin-senal-correo'
export const EN_COLA = 'En cola: saldrá cuando vuelva la señal'
export const EN_COLA_SIN_NUMERO = 'En cola: saldrá cuando el acta suba y tenga su número'
export const CANCELAR = 'Cancelar envío'
export const SOLO_CON_TU_SESION = 'El correo queda en este celular y sale solo con la app abierta y con tu cuenta. Si cierras la sesión, espera hasta que vuelvas a entrar. No desinstales la aplicación antes de que salga.'
export const PUDO_SALIR = 'Ya se intentó enviar y no llegó respuesta: puede que haya salido. Al volver la señal se comprueba sin repetirlo. Si lo cancelas y lo envías de nuevo, sí puede llegar repetido.'
export const DUDA = 'No se sabe si este correo alcanzó a salir, así que no se vuelve a enviar solo. Si lo envías otra vez puede llegar repetido.'
/** Pasado este plazo sin salir, ya no sale solo: pudo enviarse por otro lado entretanto (o la función estuvo apagada). */
export const VENCE = 3 * 24 * 60 * 60 * 1000
export const VENCIDO = 'Lleva más de 3 días esperando en este celular, así que no sale solo. Revisa en el acta que no se haya enviado ya y toca «Reintentar».'
export const SIN_ACTA = 'El acta ya no está pendiente en este celular y no se sabe con qué número quedó. Ábrela desde Actas y vuelve a enviar.'
export const subidaFallo = (motivo) => `El acta no se pudo subir: ${motivo || 'el servidor no la aceptó.'} El correo no salió; cuando el acta tenga su número, toca «Reintentar».`
export const textoNecesitaInternet = (conPdf) =>
  `${conPdf ? `El PDF se puede ver aquí mismo y donde va el número dice «${PENDIENTE_NUMERO}».` : 'El PDF necesita internet.'} Con el acta finalizada, su correo se puede dejar en cola: sale cuando suba y tenga su número. Las fotos necesitan internet.`

/** Espera entre intentos (crece hasta una hora) y cuántas veces puede contestar «ahora no» el servidor antes de dejarlo quieto. */
export const ESPERAS = [30000, 60000, 120000, 300000, 900000, 1800000, 3600000]
export const MAX_INTENTOS = 30
export const esperaDe = (n) => ESPERAS[Math.min(Math.max(n, 1), ESPERAS.length) - 1]

/**
 * Las mismas validaciones que al enviar con señal, antes de poner en cola. `varios`: «Varios correos» aprobada. `conAceptacion`: hace
 * falta la casilla. `respaldo`: el correo escrito en el acta, si el campo está vacío. → { lista } o { error, falta? }.
 */
export function revisarEnvio({ para, varios = false, conAceptacion = false, acepta = false, respaldo = '' }) {
  const crudo = String(para || respaldo || '').trim()
  let lista
  if (varios) {
    lista = separarDirecciones(crudo)
    if (!lista.length) return { error: 'Escribe al menos un correo para el establecimiento.' }
    const mala = lista.find((d) => motivoInvalido(d))
    if (mala) return { error: `${mala.slice(0, 60)}: ${motivoInvalido(mala)}` }
    lista = sinRepetidas(lista)
    if (lista.length > MAX_DESTINATARIOS) return { error: `Máximo ${MAX_DESTINATARIOS} destinatarios.` }
  } else {
    const uno = crudo.toLowerCase()
    if (!CORREO_OK.test(uno)) return { error: 'Escribe un correo válido para el establecimiento.' }
    lista = [uno]
  }
  if (conAceptacion && acepta !== true) return { error: 'Confirma que quien atiende la visita aceptó recibir el acta por correo.', falta: 'acepta' }
  return { lista }
}

export const paraDe = (item, estado) => item.destinos.filter((d) => d.estado === estado).map((d) => d.para)
export const noSalieron = (item) => item.destinos.filter((d) => d.estado === 'no').map((d) => `${d.para}: ${d.motivo || 'no salió'}`)

/**
 * La cola. almacen = { listar(), leer(clave), poner(item), quitar(clave) }.
 * enviar(cuerpo, actaId, token) → { status, data } (status 0 = no hubo respuesta). pendiente(cuenta, id) → el acta sin subir, o null.
 */
export function crearColaCorreo({ almacen, enviar, pendiente = async () => null, nuevoId = () => globalThis.crypto.randomUUID(), ahora = () => Date.now() }) {
  const enviando = new Set()
  const oyentes = new Set()
  const salidas = new Set()
  let salidos = []
  let version = 0
  let corriendo = null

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
  const mio = async (cuenta, clave) => {
    const x = await almacen.leer(clave)
    return x && x.cuenta === cuenta ? x : null
  }
  const listar = (cuenta) => fila.then(async () => (await almacen.listar()).filter((x) => x.cuenta === cuenta).sort((a, b) => a.creado - b.creado))
  const leer = (cuenta, clave) => fila.then(() => mio(cuenta, clave))
  const poner = async (x) => {
    await almacen.poner(x)
    avisar()
    return x
  }
  const cambiar = (cuenta, clave, f) =>
    enFila(async () => {
      const x = await mio(cuenta, clave)
      return x ? poner(f(x)) : null
    })
  const delActa = (x, { actaId = null, local = null }) => Boolean((local && x.local === local) || (actaId && x.actaId === actaId))

  /** Pone un correo en cola. Uno por acta: si ya hay uno, se devuelve ese. → { item, nuevo } */
  const encolar = (cuenta, { actaId = null, local = null, numero = null, tipo = '', para, acepta = false }) =>
    enFila(async () => {
      const ya = (await almacen.listar()).find((x) => x.cuenta === cuenta && delActa(x, { actaId, local }))
      if (ya) return { item: ya, nuevo: false }
      const id = nuevoId()
      const item = { clave: id, id, cuenta, actaId, local, numero, tipo, destinos: para.map((p) => ({ para: p, estado: 'pendiente', motivo: '' })), acepta: acepta === true, creado: ahora(), confirmado: ahora(), estado: 'cola', motivo: '', intentos: 0, proximo: 0, red: false, sinRespuesta: false }
      return { item: await poner(item), nuevo: true }
    })

  /** Solo mientras no esté saliendo en este momento. */
  const cancelar = (cuenta, clave) =>
    enFila(async () => {
      if (enviando.has(clave) || !(await mio(cuenta, clave))) return false
      await almacen.quitar(clave)
      avisar()
      return true
    })

  /**
   * Por decisión de la persona. Lo que no se sabe si salió pasa a un envío NUEVO (puede llegar repetido, y se le advierte); lo demás
   * conserva su identificador, así lo que el servidor ya mandó no se repite.
   */
  const reintentar = (cuenta, clave) =>
    enFila(async () => {
      const x = await mio(cuenta, clave)
      if (!x || enviando.has(clave)) return null
      const duda = x.destinos.some((d) => d.estado === 'dudoso')
      return poner({ ...x, id: duda ? nuevoId() : x.id, destinos: x.destinos.map((d) => (d.estado === 'enviado' ? d : { ...d, estado: 'pendiente', motivo: '' })), estado: 'cola', motivo: '', intentos: 0, proximo: 0, red: false, sinRespuesta: duda ? false : x.sinRespuesta, confirmado: ahora() })
    })

  const detener = (cuenta, clave, motivo) => cambiar(cuenta, clave, (x) => ({ ...x, estado: 'fallido', motivo }))

  // ---- lo que pasa con el acta que todavía no ha subido ----
  const delPendiente = (p, f) =>
    enFila(async () => {
      for (const x of await almacen.listar()) {
        if (x.cuenta !== p.cuenta || x.local !== p.id) continue
        const y = f(x)
        if (y) await almacen.poner(y)
        else await almacen.quitar(x.clave)
        avisar()
      }
    })
  const actaSubida = (p, acta) => delPendiente(p, (x) => ({ ...x, local: null, actaId: acta.id, numero: acta.numero ?? null, proximo: 0 }))
  const actaRechazada = (p, motivo) => delPendiente(p, (x) => (x.estado === 'cola' ? { ...x, estado: 'fallido', motivo: subidaFallo(motivo) } : x))
  const actaDescartada = (p) => delPendiente(p, () => null)
  const actaAparte = (p, otro) => delPendiente(p, (x) => ({ ...x, local: otro.id, actaId: null }))

  // ---- el envío ----
  /** Lo que contestó el servidor, destinatario por destinatario. → 'sigue' | 'conexion' | 'sesion' */
  async function anotar(cuenta, clave, r, antes) {
    const status = Number(r?.status) || 0
    const data = r?.data && typeof r.data === 'object' ? r.data : null
    const code = String(data?.code ?? '')
    const motivo = String(data?.error ?? '').slice(0, 400)
    const bien = status >= 200 && status < 300 && data?.ok === true
    if (!status || status === 408 || (status < 400 && !bien)) {
      await cambiar(cuenta, clave, (x) => ({ ...x, red: true, sinRespuesta: r?.sinSalir ? antes : true, motivo: '', proximo: ahora() + esperaDe(1) }))
      return 'conexion'
    }
    if (status === 401) {
      await cambiar(cuenta, clave, (x) => ({ ...x, sinRespuesta: antes }))
      return 'sesion'
    }
    const resultados = Array.isArray(data?.resultados) ? data.resultados : null
    const pasajero = status === 429 || status >= 500 || ['ENVIO_EN_CURSO', 'NOVELTY_PENDING', 'MODULE_OFF', 'PAUSED'].includes(code)
    let salio = null
    await enFila(async () => {
      const x = await mio(cuenta, clave)
      if (!x) return
      const mandados = new Set(x.destinos.filter((d) => d.estado === 'pendiente').map((d) => d.para))
      const nuevos = []
      const destinos = x.destinos.map((d) => {
        if (!mandados.has(d.para)) return d
        const uno = resultados?.find((y) => String(y?.para).toLowerCase() === d.para)
        const que = uno?.estado ?? (bien ? 'enviado' : code === 'ENVIO_DUDOSO' ? 'dudoso' : pasajero ? 'espera' : 'rechazo')
        const por = String(uno?.motivo ?? motivo ?? '').slice(0, 400)
        if (que === 'enviado' || que === 'ya-enviado') {
          nuevos.push(d.para)
          return { ...d, estado: 'enviado', motivo: '' }
        }
        if (que === 'omitido' || que === 'rechazo') return { ...d, estado: 'no', motivo: por }
        if (que === 'dudoso') return { ...d, estado: 'dudoso', motivo: '' }
        // «fallo»: definitivo solo si el servidor lo dice
        if (que === 'fallo' && uno.definitivo === true) return { ...d, estado: 'no', motivo: por }
        return { ...d, motivo: por }
      })
      if (nuevos.length) salio = { clave, cuenta, actaId: x.actaId, tipo: x.tipo, numero: x.numero, para: nuevos }
      const y = { ...x, destinos, red: false, sinRespuesta: status >= 500 || code === 'ENVIO_EN_CURSO' ? true : bien ? false : antes }
      const esperan = destinos.filter((d) => d.estado === 'pendiente')
      if (esperan.length) {
        const intentos = x.intentos + 1
        const por = esperan.find((d) => d.motivo)?.motivo || motivo || 'El servidor no pudo enviarlo ahora.'
        // al agotar los intentos, si alguno quedó en duda la persona tiene que ver la advertencia antes de repetirlo
        const quieto = destinos.some((d) => d.estado === 'dudoso') ? { estado: 'dudoso', motivo: DUDA } : { estado: 'fallido', motivo: por }
        await almacen.poner(intentos >= MAX_INTENTOS ? { ...y, intentos, ...quieto } : { ...y, intentos, estado: 'cola', motivo: por, proximo: ahora() + (code === 'TOPE_ENVIOS' ? esperaDe(ESPERAS.length) : esperaDe(intentos)) })
      } else if (destinos.some((d) => d.estado === 'dudoso')) await almacen.poner({ ...y, estado: 'dudoso', motivo: DUDA })
      else if (destinos.some((d) => d.estado === 'no')) await almacen.poner({ ...y, estado: 'fallido', motivo: noSalieron(y).join('; ') })
      else await almacen.quitar(clave)
    })
    if (salio) {
      salidos = [...salidos.filter((s) => s.clave !== clave), { ...salio, para: [...(salidos.find((s) => s.clave === clave)?.para ?? []), ...salio.para] }]
      for (const f of salidas) f(salio)
    }
    avisar()
    return 'sigue'
  }

  async function uno(cuenta, clave, token, sigue) {
    let x = await leer(cuenta, clave)
    if (!x || x.estado !== 'cola') return 'sigue'
    if (ahora() - (x.confirmado ?? x.creado) > VENCE) {
      await detener(cuenta, clave, VENCIDO)
      return 'sigue'
    }
    if (x.local) {
      // primero sube el acta y recibe su número; después sale el correo
      const p = await pendiente(cuenta, x.local)
      if (p && p.estado !== 'rechazada') return 'sigue'
      if (p) {
        await detener(cuenta, clave, subidaFallo(p.motivo))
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
    if (!sigue()) return 'sesion'
    enviando.add(clave)
    try {
      const antes = x.sinRespuesta
      // se anota ANTES de pedir: si la app se cierra a la mitad, se sabe que pudo salir (y se reintenta con el mismo identificador)
      const y = await cambiar(cuenta, clave, (z) => ({ ...z, sinRespuesta: true }))
      if (!y) return 'sigue'
      if (!sigue()) return 'sesion'
      const cuerpo = { idCorreo: y.id, cuenta, para: paraDe(y, 'pendiente').join(', '), ...(y.acepta ? { acepta: true } : {}) }
      const r = await enviar(cuerpo, y.actaId, token).catch(() => ({ status: 0 }))
      return await anotar(cuenta, clave, r, antes)
    } finally {
      enviando.delete(clave)
      avisar()
    }
  }

  /**
   * Envía lo que le toca a ESA cuenta, de a uno; solo corre un envío a la vez. `volvio`: volvió la señal o se abrió la app (lo que falló
   * por falta de red no espera). `sigue()` corta apenas cambia la sesión. → 'bien' | 'conexion' | 'sesion'
   */
  function procesar(cuenta, token, { solo = null, volvio = false, sigue = () => true } = {}) {
    const turno = async () => {
      for (const x of await listar(cuenta)) {
        if (solo ? x.clave !== solo : x.estado !== 'cola' || (x.proximo > ahora() && !(volvio && x.red))) continue
        if (!sigue()) return 'sesion'
        const r = await uno(cuenta, x.clave, token, sigue)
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
    encolar,
    cancelar,
    reintentar,
    procesar,
    actaSubida,
    actaRechazada,
    actaDescartada,
    actaAparte,
    estaEnviando: (clave) => enviando.has(clave),
    salidos: (cuenta) => salidos.filter((s) => s.cuenta === cuenta),
    salido: (clave) => salidos.find((s) => s.clave === clave) ?? null,
    entendido: (clave) => {
      salidos = salidos.filter((s) => s.clave !== clave)
      avisar()
    },
    alSalir: (f) => {
      salidas.add(f)
      return () => salidas.delete(f)
    },
    version: () => version,
    suscribir: (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
  }
}
