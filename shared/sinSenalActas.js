// NOVEDAD:sin-senal-actas — trabajo sin señal, parte 2: crear, llenar, firmar y finalizar actas sin señal (app para Android).
// Sin dependencias ni DOM: el almacén, el reloj y el envío se reciben de fuera, así se prueba con node.
//
// Reglas: los pendientes son POR CUENTA y viven aparte de las copias de lectura (cerrar sesión NO los borra); el número del acta lo pone
// SIEMPRE el servidor al subir; cada pendiente lleva un identificador hecho en el teléfono, así reintentar nunca duplica; un rechazo
// se muestra con su motivo y no borra nada; solo se quita del teléfono cuando el servidor confirmó que lo tiene.

export const ID_ACTAS = 'sin-senal-actas'
/** El identificador hecho en el teléfono (un UUID): lo que el servidor acepta. */
export const ID_ENVIO = /^[a-z0-9][a-z0-9-]{15,63}$/
export const RUTA_LOCAL = /^\/actas\/local-([a-z0-9][a-z0-9-]{15,63})$/
export const MAX_BASES = 20
/** Margen de reloj, y cuánto puede pasar entre la última conexión y algo hecho sin señal (un día, como para entrar; con una hora de holgura). */
export const MARGEN_HORA = 5 * 60000
export const MAX_DESDE_CONEXION = 25 * 60 * 60000
export const SIN_HORA = 'Para trabajar sin señal este celular tiene que haberse conectado antes: busca señal una vez.'
export const HORA_ATRASADA = 'La hora de este celular está atrasada: ponla en automático (o conéctate) e inténtalo de nuevo.'
export const HORA_VIEJA = 'Pasó más de un día desde la última conexión: busca señal para ponerle fecha al acta.'
export const FECHA_NO_CREIBLE = 'La fecha de esta acta no se puede comprobar (la hora del celular no cuadra con su última conexión). No se subió y lo escrito sigue guardado en este celular.'
export const PENDIENTE_NUMERO = 'Pendiente de número'
/** Mientras haya algo sin subir, en la lista y en el acta abierta. */
export const SOLO_EN_ESTE_CELULAR = 'Esta acta solo está en este celular. No desinstales la aplicación hasta que se suba.'
export const SOLO_EN_ESTE_CELULAR_VARIAS = 'Estas actas solo están en este celular. No desinstales la aplicación hasta que se suban.'
export const NECESITA_INTERNET = 'El PDF, el envío por correo y las fotos necesitan internet: se podrán hacer cuando el acta suba y tenga su número.'
/** Rechazos en los que lo del teléfono ya no puede entrar en esa misma acta: se ofrece subirlo como un acta aparte. */
export const SOLO_APARTE = ['BORRADOR_CAMBIO', 'YA_FINALIZADA', 'ACTA_ELIMINADA', 'ACTA_NO_EXISTE']

// ---- huella del contenido (igual en el teléfono y en el servidor) ----
/** El mismo texto para el mismo contenido, sin importar el orden de las claves (la base de datos lo cambia). */
export function estable(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : estable(x))).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${estable(v[k])}`)
      .join(',')}}`
  return JSON.stringify(v) ?? 'null'
}
export async function huellaDatos(datos) {
  const b = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(estable(datos ?? {})))
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
}

/**
 * En el SERVIDOR: la hora que dice el teléfono, solo si cabe entre la última hora que el servidor le firmó (`sello`) y un día después,
 * no es futura y no es anterior a `desde`. → texto ISO, o null (se rechaza; nunca se cambia en silencio).
 */
export function momentoCreible(iso, { sello, ahora = Date.now(), desde = null }) {
  if (typeof iso !== 'string' || iso.length > 40 || !Number.isFinite(sello)) return null
  const t = Date.parse(iso)
  if (!Number.isFinite(t) || t < sello - MARGEN_HORA || t > sello + MAX_DESDE_CONEXION || t > ahora + MARGEN_HORA) return null
  if (desde && t < Date.parse(desde) - MARGEN_HORA) return null
  return new Date(Math.min(t, ahora)).toISOString()
}

/**
 * En el TELÉFONO: la hora de ahora contada desde la del servidor. `r` = { t (hora del servidor), local (reloj del teléfono al recibirla),
 * visto (la más alta marcada), sello }; `visto` = la más alta que conoce la app. → { iso, sello } o { motivo }.
 */
export function momentoDelTelefono(r, ahora = Date.now(), visto = 0) {
  if (!r || !r.sello || !Number.isFinite(r.t) || !Number.isFinite(r.local)) return { motivo: SIN_HORA }
  if (ahora < Math.max(r.local, r.visto ?? 0, visto || 0) - MARGEN_HORA) return { motivo: HORA_ATRASADA }
  const pasado = Math.max(0, ahora - r.local)
  if (pasado > MAX_DESDE_CONEXION - 60 * 60000) return { motivo: HORA_VIEJA }
  return { iso: new Date(r.t + pasado).toISOString(), sello: r.sello }
}

/** 'conexion' (se espera y se reintenta solo), 'sesion' (hay que volver a entrar) o 'rechazo' (el servidor dijo que no). */
export function claseDeFallo(e) {
  const s = Number(e && e.status)
  // un 500 es una respuesta del servidor sobre ESE acta: se muestra con «Reintentar» y no frena a las demás
  if (!s || s === 408 || s === 429 || s > 500) return 'conexion'
  if (s === 401) return 'sesion'
  if (e.code === 'NOVELTY_PENDING' || e.code === 'MODULE_OFF') return 'conexion'
  return 'rechazo'
}

/**
 * Lo que falta para finalizar, revisado en el teléfono. La firma del funcionario la pone el servidor desde «Mi firma» al subir: solo se
 * pide aquí si se sabe que esa persona no tiene una guardada. `faltantes` es la misma revisión del servidor.
 */
export function faltantesLocales({ def, datos, faltantes, firmasDe, nombre, tieneFirma, hallazgosObligatorios }) {
  const conFuncionarios = firmasDe(def).some((g) => g.grupo === 'funcionarios')
  if (!conFuncionarios) return faltantes(def, datos, { hallazgosObligatorios })
  const [yo = {}, ...otros] = datos.firmas?.funcionarios ?? []
  const lista = faltantes(def, { ...datos, firmas: { ...datos.firmas, funcionarios: [{ ...yo, nombre, firma: yo.firma || 'guardada' }, ...otros] } }, { hallazgosObligatorios })
  if (!yo.firma && tieneFirma === false) lista.push('Tu firma (dibújala en «Firmas»)')
  return lista
}

/** Lo que viaja al servidor: nada más que lo necesario del pendiente. */
export const paraEnviar = (p) => ({
  id: p.id,
  cuenta: p.cuenta,
  // el subcomponente viaja también cuando era «ninguno» (null): asignarle uno después es un cambio
  ...(p.actaId ? { actaId: p.actaId, bases: p.bases } : { tipo: p.tipo, ...(p.componenteId ? { componenteId: p.componenteId } : {}), ...(p.subcomponenteId !== undefined ? { subcomponenteId: p.subcomponenteId } : {}), ...(p.visita ? { visita: p.visita } : {}), ...(p.visitaId ? { visitaId: p.visitaId } : {}), ...(p.sello ? { sello: p.sello } : {}), ...(p.copiaDe ? { copiaDe: p.copiaDe } : {}) }),
  creadoEn: p.creado,
  finalizar: Boolean(p.finalizar),
  ...(p.finalizar ? { finalizadoEn: p.finalizadoEn, selloFin: p.selloFin } : {}),
  datos: p.datos,
})

/**
 * Los guardados con señal de cada acta van EN FILA (uno en camino a la vez), así uno atrasado nunca llega después de uno más nuevo, y
 * mientras haya alguno en camino no se sube lo pendiente de esa acta. Se recuerda todo lo que se mandó: el servidor puede tener
 * cualquiera de esas versiones. Vive fuera de la pantalla: salir del acta no rompe la fila.
 */
export function crearSerie(max = MAX_BASES) {
  const actas = new Map() // id → { fin, activos, versiones }
  const libres = new Set()
  const de = (id) => {
    if (!actas.has(id)) actas.set(id, { fin: Promise.resolve(), activos: 0, versiones: [] })
    return actas.get(id)
  }
  return {
    /** Pone `tarea` (el envío de `datos`) al final de la fila de esa acta. → lo que devuelva la tarea. */
    encolar(id, datos, tarea) {
      const a = de(id)
      a.versiones = [...a.versiones, datos].slice(-max)
      a.activos += 1
      const r = a.fin.then(tarea)
      a.fin = r
        .catch(() => {})
        .then(() => {
          a.activos -= 1
          if (!a.activos) for (const f of libres) f(id)
        })
      return r
    },
    enCamino: (id) => (actas.get(id)?.activos ?? 0) > 0,
    /** Lo que se le ha mandado al servidor de esa acta (de lo más viejo a lo más nuevo). */
    versiones: (id) => actas.get(id)?.versiones ?? [],
    alLiberar: (f) => {
      libres.add(f)
      return () => libres.delete(f)
    },
  }
}

/**
 * La cola de pendientes. almacen = { listar() → [pendiente], leer(id), poner(pendiente), quitar(id) }.
 * enviar(cuerpo, token) → { acta } (lanza { status, code, message }). alSubir(pendiente, acta) para poner al día las copias de lectura.
 */
export function crearCola({ almacen, enviar, nuevoId = () => globalThis.crypto.randomUUID(), ahora = () => new Date().toISOString(), alSubir = async () => {}, enCamino = () => false, ganchos = {} }) {
  // NOVEDAD:sin-senal-correo — quien tenga algo esperando a un acta se entera de lo que le pasa; un fallo suyo nunca frena la cola de actas
  const contar = async (que, ...datos) => {
    try {
      await ganchos[que]?.(...datos)
    } catch {
      /* sin efecto en las actas */
    }
  }
  const ocupados = new Map() // pendientes abiertos para escribir: no se suben solos hasta salir (o finalizar)
  const subiendo = new Set()
  const oyentes = new Set()
  const subidas = new Set()
  let version = 0
  let corriendo = null

  const avisar = () => {
    version += 1
    for (const f of oyentes) f()
  }
  // las escrituras van en fila: así quitar lo ya subido nunca pisa un guardado posterior
  let fila = Promise.resolve()
  const enFila = (f) => {
    const r = fila.then(f)
    fila = r.catch(() => {})
    return r
  }

  const mio = async (cuenta, id) => {
    const p = await almacen.leer(id)
    return p && p.cuenta === cuenta ? p : null
  }
  const listar = (cuenta) => fila.then(async () => (await almacen.listar()).filter((p) => p.cuenta === cuenta).sort((a, b) => String(b.creado).localeCompare(String(a.creado))))
  const leer = (cuenta, id) => fila.then(() => mio(cuenta, id))
  const porActa = async (cuenta, actaId) => (await listar(cuenta)).find((p) => p.actaId === actaId) ?? null

  const nuevo = (cuenta, campos) => {
    const en = ahora()
    return { id: campos.id ?? nuevoId(), cuenta, creado: en, actualizado: en, datos: {}, bases: [], finalizar: false, finalizadoEn: null, estado: 'pendiente', motivo: '', code: '', version: 1, ...campos }
  }
  const poner = async (p) => {
    await almacen.poner(p)
    avisar()
    return p
  }

  /** Un acta nueva hecha sin señal. */
  const crear = (cuenta, campos) => enFila(() => poner(nuevo(cuenta, campos)))

  /** Guarda lo escrito. → el pendiente, o null si ya no está (se subió). */
  const guardar = (cuenta, id, datos) =>
    enFila(async () => {
      const p = await mio(cuenta, id)
      return p ? poner({ ...p, datos, actualizado: ahora(), version: p.version + 1 }) : null
    })

  /** Cambios a un borrador que ya existe en el servidor. `bases` = huellas de lo que se sabe que el servidor tenía (o pudo recibir). */
  const editarServidor = (cuenta, { actaId, datos, bases = [], ...campos }) =>
    enFila(async () => {
      const antes = (await almacen.listar()).find((p) => p.cuenta === cuenta && p.actaId === actaId)
      if (antes) return poner({ ...antes, datos, bases: [...new Set([...antes.bases, ...bases])].slice(-MAX_BASES), actualizado: ahora(), version: antes.version + 1 })
      return poner(nuevo(cuenta, { ...campos, actaId, datos, bases: [...new Set(bases)].slice(-MAX_BASES) }))
    })

  /** Otra versión que el servidor puede llegar a tener de ese borrador (no cambia lo escrito). */
  const anotarBases = (cuenta, actaId, bases) =>
    enFila(async () => {
      const p = (await almacen.listar()).find((x) => x.cuenta === cuenta && x.actaId === actaId)
      if (p) await poner({ ...p, bases: [...new Set([...p.bases, ...bases])].slice(-MAX_BASES) })
    })

  /** Finalizado en el teléfono: queda esperando el número. La fecha es la de la primera vez que se finalizó (salvo que se rechazara por la fecha). */
  const finalizar = (cuenta, id, datos, { en = null, sello = null } = {}) =>
    enFila(async () => {
      const p = await mio(cuenta, id)
      const otra = !p?.finalizadoEn || p.code === 'FECHA_NO_CREIBLE'
      return p ? poner({ ...p, datos, finalizar: true, finalizadoEn: otra ? (en ?? ahora()) : p.finalizadoEn, selloFin: otra ? sello : p.selloFin, estado: 'pendiente', motivo: '', code: '', actualizado: ahora(), version: p.version + 1 }) : null
    })

  /** Solo por decisión de la persona (con confirmación en pantalla). */
  const descartar = (cuenta, id) =>
    enFila(async () => {
      if (subiendo.has(id) || !(await mio(cuenta, id))) return false
      const p = await mio(cuenta, id)
      await almacen.quitar(id)
      await contar('alDescartar', p) // NOVEDAD:sin-senal-correo
      avisar()
      return true
    })

  /** Lo del teléfono pasa a ser un acta NUEVA (la del servidor queda como está). Primero se guarda la copia, después se quita la vieja. */
  const comoNueva = (cuenta, id) =>
    enFila(async () => {
      const p = await mio(cuenta, id)
      if (!p || !p.tipo || subiendo.has(id)) return null
      // la copia de un borrador del servidor conserva el día de ESA acta (el servidor lo toma de ella, no del teléfono)
      const otro = { ...p, id: nuevoId(), bases: [], ...(p.actaId ? { copiaDe: p.actaId } : {}), estado: 'pendiente', motivo: '', code: '', version: p.version + 1 }
      delete otro.actaId
      await almacen.poner(otro)
      // NOVEDAD:sin-senal-fotos: si no pasó ninguna foto, se deshace la copia; si pasó una parte, quedan las dos
      try {
        await ganchos.enlazarAparte?.(p, otro)
      } catch (e) {
        if (!e?.movidas) await almacen.quitar(otro.id)
        avisar()
        throw e
      }
      await contar('alPasarAparte', p, otro) // NOVEDAD:sin-senal-correo
      await almacen.quitar(id)
      avisar()
      return otro
    })

  const ocupar = (id) => {
    ocupados.set(id, (ocupados.get(id) ?? 0) + 1)
  }
  const liberar = (id) => {
    const n = (ocupados.get(id) ?? 0) - 1
    if (n > 0) ocupados.set(id, n)
    else ocupados.delete(id)
  }

  async function subirUno(cuenta, id, token) {
    const p = await leer(cuenta, id)
    if (!p) return 'sigue'
    subiendo.add(id)
    avisar()
    try {
      const r = await enviar(paraEnviar(p), token)
      // nunca se quita un pendiente finalizado si el servidor no contesta con el acta finalizada
      if (!r?.acta?.id || (p.finalizar && r.acta.estado !== 'finalizada')) throw Object.assign(new Error('El servidor no confirmó el acta.'), { status: 0 })
      const huella = await huellaDatos(r.acta.datos)
      let quitado = false
      await enFila(async () => {
        const ya = await mio(cuenta, id)
        if (!ya) return
        // si se escribió algo mientras subía, no se quita: queda pendiente sobre el acta que ya existe
        if (ya.version === p.version) {
          // NOVEDAD:sin-senal-fotos: si sus fotos no se pueden enlazar, el pendiente NO se quita (reenviarlo no duplica el acta)
          try {
            await ganchos.enlazar?.(p, r.acta)
          } catch {
            return
          }
          await contar('antesDeQuitar', p, r.acta) // NOVEDAD:sin-senal-correo: se anota el número ANTES de quitar el pendiente
          await almacen.quitar(id)
          quitado = true
        } else await almacen.poner({ ...ya, actaId: r.acta.id, bases: [huella], estado: 'pendiente', motivo: '', code: '' })
      })
      await alSubir(p, r.acta, token).catch(() => {})
      if (quitado) for (const f of subidas) f({ id, cuenta, actaId: r.acta.id, acta: r.acta })
      return 'sigue'
    } catch (e) {
      const clase = claseDeFallo(e)
      if (clase !== 'rechazo') return clase
      await enFila(async () => {
        const ya = await mio(cuenta, id)
        if (!ya) return
        const motivo = String(e.message || 'El servidor no aceptó el acta.').slice(0, 400)
        await contar('alRechazar', ya, motivo) // NOVEDAD:sin-senal-correo
        await almacen.poner({ ...ya, estado: 'rechazada', motivo, code: String(e.code ?? '').slice(0, 40) })
      })
      return 'sigue'
    } finally {
      subiendo.delete(id)
      avisar()
    }
  }

  /**
   * Sube lo pendiente de ESA cuenta, de a uno. Sin `solo`, no toca lo rechazado (espera «Reintentar») ni lo abierto sin finalizar.
   * `sigue()` corta apenas cambia la sesión. Solo corre una subida a la vez. → 'bien' | 'conexion' | 'sesion'
   */
  function subir(cuenta, token, { solo = null, sigue = () => true } = {}) {
    const turno = async () => {
      const lista = (await listar(cuenta)).reverse() // primero lo más antiguo: los números salen en el orden de las visitas
      lista.sort((a, b) => String(a.finalizadoEn ?? a.creado).localeCompare(String(b.finalizadoEn ?? b.creado)))
      for (const p of lista) {
        if (solo ? p.id !== solo : p.estado === 'rechazada' || (ocupados.has(p.id) && !p.finalizar)) continue
        if (p.actaId && enCamino(p.actaId)) continue // hay un guardado de esa acta en camino: esto va después
        if (!sigue()) return 'sesion'
        const r = await subirUno(cuenta, p.id, token)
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
    porActa,
    crear,
    guardar,
    editarServidor,
    anotarBases,
    finalizar,
    descartar,
    comoNueva,
    ocupar,
    liberar,
    subir,
    estaSubiendo: (id) => subiendo.has(id),
    version: () => version,
    suscribir: (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
    alSubida: (f) => {
      subidas.add(f)
      return () => subidas.delete(f)
    },
  }
}
