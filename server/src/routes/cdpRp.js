import { Router } from 'express'
import { combinarConConocido, mensajeDeAviso, rotuloOrigen, validarCdp, validarRp, MAX_FILAS_CDP_RP, normNumero } from '../../../shared/contratos/index.js'
import { tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { asignar, catalogoConocido, conocidoPara, cdpPorNumero, crearCdp, crearRp, listarCdp, listarRp, nombresDeCampos, rpPorNumero, vaciosDe } from '../cdpRp.js'
import { agregarHistorial, listarContratos } from '../datos.js'
import { alcanceContratos } from '../gestion.js'
import { requireNovedad } from '../guardNovedad.js'
import { clientIp, HttpError, rateLimit } from '../security.js'

// NOVEDAD:cdp-carga / rp-carga — cargar CDP y RP (uno a uno, por tanda o individual, SIEMPRE con vista previa en la pantalla). Rutas /api/contratos/cdp/* y /api/contratos/rp/*.
// Permiso individual «contratos.cdp-rp» (solo el administrador general lo da, sin frontera de componente).
// EL TEXTO LEÍDO NO SALE DEL EQUIPO: la lectura del PDF (texto o escaneado) se hace y se revisa en el navegador. Al servidor solo van (1) el NÚMERO (y el del CDP que respalda un RP) para consultar lo ya conocido
// —/revisar— y (2) lo que la persona CONFIRMÓ, para guardarlo —/guardar—, que lo vuelve a validar y a comparar con lo ya cargado. El PDF, si se pidió, va por /api/archivos-pdf (tipo cdp o rp, referencia = número).
// MONTOS: cada cifra se muestra solo a quien puede verla DONDE NACE (el contrato, el acta o la adición que la trae) y en TODOS los componentes que citan ese número; el administrador general siempre. Un registro sin ningún contrato
// solo lo ve completo el administrador general. HISTORIAL: solo «Cargó CDP n.º X» / «Completó CDP n.º X», con «Persona n.º id» (nunca montos, cédulas ni nombres).
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

const exigirCdpRp = (req, res, next) => {
  if (!alcanceContratos(req.user, 'contratos.cdp-rp')) return res.status(403).json({ error: 'No tienes permiso para esto.', code: 'NO_PERM' })
  next()
}

// Qué permisos dejan ver el monto según de dónde sale (el contrato, el acta o la adición); siempre dentro del componente del contrato que lo cita
const PERMISOS_MONTO = { contrato: ['contratos.ver', 'contratos.pagos'], acta: ['contratos.ver', 'contratos.actas', 'contratos.pagos'], adicion: ['contratos.ver', 'contratos.adiciones', 'contratos.pagos'], documento: ['contratos.ver', 'contratos.pagos'] }
const claseDeOrigen = (o) => (String(o).startsWith('adicion') ? 'adicion' : o in PERMISOS_MONTO ? o : 'documento')
/** ¿Esta persona ve el monto que sale de `origen`, para un registro que citan los contratos de `componentes`? Sin ningún contrato: solo el administrador general. */
export function puedeVerMonto(user, origen, componentes) {
  if (tiene(user, 'usuarios.admin')) return true
  if (!componentes.length) return false
  return componentes.every((cid) => PERMISOS_MONTO[claseDeOrigen(origen)].some((p) => {
    const a = alcanceContratos(user, p)
    return Boolean(a && (a.todo || (Number.isInteger(cid) && a.comps.has(cid))))
  }))
}
const componentesDe = (citantes) => (citantes ?? []).map((c) => c.componenteId)

/** Lo ya conocido para mostrarlo SOLO de lectura con su origen. Cada monto solo para quien lo ve donde nace (a los demás: «ya cargado», sin cifra). */
const vistaConocido = (c, user, citantes) => {
  const comps = componentesDe(citantes)
  return Object.fromEntries(Object.entries(c.campos ?? {}).map(([k, x]) => {
    const monto = puedeVerMonto(user, x.origen, comps)
    return [k, { origen: x.origen, rotulo: rotuloOrigen(x.origen), ...(k === 'valor' && !monto ? { oculto: true } : k === 'reparto' && !monto ? { valor: (x.valor ?? []).map((r) => ({ numero: r.numero })) } : { valor: x.valor }) }]
  }))
}
const mensajesDe = (avisos, user, citantes) => avisos.map((a) => mensajeDeAviso(a, puedeVerMonto(user, a.origen, componentesDe(citantes))))

function crear(tipo) {
  const router = Router()
  const CDP = tipo === 'cdp'
  const nombre = CDP ? 'CDP' : 'RP'
  const validar = CDP ? validarCdp : validarRp
  const crearReg = CDP ? crearCdp : crearRp
  const porNumero = CDP ? cdpPorNumero : rpPorNumero
  router.use(requireNovedad('cdp-rp-tablas'), requireNovedad('cdp-rp-permiso-carga'), requireNovedad(CDP ? 'cdp-carga' : 'rp-carga'), requireAuth, requireIdentidad, exigirCdpRp)

  // Lo ya conocido de un NÚMERO (nada leído del documento viaja aquí: solo el número y, en un RP, el del CDP que lo respalda). Sin escribir nada.
  router.post('/revisar', rateLimit({ name: `${tipo}-revisar`, max: 1200, windowSec: 3600 }), h(async (req, res) => {
    const n = normNumero(req.body?.numero)
    const conocido = n ? await conocidoPara(tipo, n) : { campos: {}, contratos: [], citantes: [] }
    const respaldo = !CDP && req.body?.cdpNumero ? await cdpPorNumero(req.body.cdpNumero) : null
    res.json({
      ok: true,
      yaCargado: n ? Boolean(await porNumero(n)) : false,
      vacios: n ? (await vaciosDe(tipo, n)) ?? [] : [],
      contratosQueLoCitan: conocido.contratos.length,
      conocido: vistaConocido(conocido, req.user, conocido.citantes),
      ...(CDP ? {} : { cdpRespaldo: respaldo ? { numero: respaldo.numero, bpin: respaldo.bpin, mga: respaldo.mga, cuipo: respaldo.cuipo, vigencia: respaldo.vigencia } : null }),
    })
  }))

  // valores conocidos (BPIN, MGA, CUIPO, rubro, vigencia; sin montos) para corregir por cercanía, en la pantalla, lo que la lectura del escaneado lea mal
  router.get('/catalogo', rateLimit({ name: `${tipo}-catalogo`, max: 120, windowSec: 3600 }), h(async (req, res) => res.json({ catalogo: await catalogoConocido() })))

  router.post('/guardar', rateLimit({ name: `${tipo}-guardar`, max: 120, windowSec: 3600 }), h(async (req, res) => {
    const filas = req.body?.filas
    if (!Array.isArray(filas) || !filas.length) throw new HttpError(400, `Envía al menos un ${nombre}.`)
    if (filas.length > MAX_FILAS_CDP_RP) throw new HttpError(400, `Se pueden guardar hasta ${MAX_FILAS_CDP_RP} ${nombre} por envío.`)
    const resultados = []
    const historial = (accion) => agregarHistorial({ userId: req.user.id, nombre: `Persona n.º ${req.user.id}`, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: null, modulo: 'Contratos', accion, detalle: {}, metodo: 'POST', ruta: `/contratos/${tipo}/guardar`, ip: clientIp(req).slice(0, 60) })
    for (const [indice, fila] of filas.entries()) {
      const base = { indice, numero: String(fila?.numero ?? '').replace(/\D+/g, '').slice(0, 12) }
      try {
        // lo YA cargado (contrato, acta, adición) se conserva y manda sobre lo que diga el documento; lo que nunca se llenó lo pone el documento o lo escrito a mano. Se vuelve a calcular AQUÍ: no se confía en el cliente
        const conocido = await conocidoPara(tipo, base.numero)
        const comb = combinarConConocido(tipo, fila, conocido)
        const v = validar(comb.efectivo)
        if (!v.ok) {
          resultados.push({ ...base, estado: 'error', motivo: v.errores[0].mensaje, errores: v.errores })
          continue
        }
        const r = await crearReg(v.datos, { cargadoPor: req.user.id, componenteId: req.user.componenteId ?? null, origenes: comb.origenes, avisos: comb.avisos, ...(CDP ? {} : { reparto: conocido.campos.reparto?.valor ?? [], codigos: Object.fromEntries(['bpin', 'mga', 'cuipo', 'rubro', 'vigencia', 'contratoNumero', 'adicionNumero', 'nit'].map((k) => [k, v.datos[k] ?? '']).filter(([, x]) => x)) }) })
        const revisar = mensajesDe(comb.avisos, req.user, conocido.citantes)
        // La constancia queda ANTES de asignar y la asignación es idempotente: si algo falla a medias, volver a guardar el mismo número (estado «ya existía») la termina; nunca queda un registro a medias sin forma de repararlo.
        let hecho = 0
        let asignacion = true
        try {
          if (r.estado === 'creado') await historial(`Cargó ${nombre} n.º ${v.datos.numero}`)
          else if (r.completados.length) await historial(`Completó ${nombre} n.º ${v.datos.numero}`)
          const a = await asignar({ tipo, numero: v.datos.numero })
          hecho = CDP ? a.cdps : a.rps
        } catch (err) {
          asignacion = false
          console.error(tipo, 'asignar', err?.message)
        }
        const dif = r.diferencias.length ? [`Revisar: el documento dice otra cosa en ${nombresDeCampos(r.diferencias).join(', ')} que lo ya guardado de este ${nombre}. Se conservó lo guardado y no se cambió nada.`] : []
        if (r.estado === 'ya-existia') {
          const texto = r.completados.length ? `El ${nombre} ${v.datos.numero} ya estaba cargado; solo se completó lo que le faltaba (${nombresDeCampos(r.completados).join(', ')}) y no se cambió nada más.` : `El ${nombre} ${v.datos.numero} ya estaba cargado; no se cambió nada.`
          resultados.push({ ...base, estado: 'ya-existia', completados: r.completados, ...([...dif, ...revisar].length ? { revisar: [...dif, ...revisar] } : {}), mensaje: asignacion ? texto : `${texto} No se pudo terminar de asignarlo; vuelve a guardarlo para completarlo.` })
          continue
        }
        if (!asignacion) {
          resultados.push({ ...base, estado: 'creado', asignados: 0, sinAsignar: true, pendienteAsignar: true, ...(revisar.length ? { revisar } : {}), mensaje: `${nombre} cargado, pero todavía no se pudo asignar a los contratos. Vuelve a guardarlo (el mismo número) para terminar de asignarlo: no se duplica nada.` })
          continue
        }
        resultados.push({ ...base, estado: 'creado', asignados: hecho, sinAsignar: hecho === 0, ...(revisar.length ? { revisar } : {}), mensaje: hecho ? `${nombre} cargado y asignado a ${hecho} contrato${hecho === 1 ? '' : 's'}.` : `${nombre} cargado: queda sin asignar hasta que se cargue el contrato, el acta o la adición con ese número.` })
      } catch (err) {
        if (err?.expose) resultados.push({ ...base, estado: 'error', motivo: err.message })
        else {
          console.error(tipo, err?.message)
          resultados.push({ ...base, estado: 'error', motivo: `No se pudo guardar este ${nombre}. Inténtalo de nuevo.` })
        }
      }
    }
    res.json({ resultados })
  }))

  // lista de lo cargado, con los contratos asignados y la lista «sin asignar»; cada monto solo para quien lo ve (ver puedeVerMonto)
  router.get('/', rateLimit({ name: `${tipo}-lista`, max: 600, windowSec: 900 }), h(async (req, res) => {
    const contratos = new Map((await listarContratos()).map((c) => [c.id, c]))
    const montos = tiene(req.user, 'usuarios.admin') || ['contratos.ver', 'contratos.actas', 'contratos.adiciones', 'contratos.pagos'].some((p) => tiene(req.user, p))
    if (CDP) {
      const l = await listarCdp()
      return res.json({ montos, cdp: l.map((c) => {
        const ve = puedeVerMonto(req.user, c.origenes?.valor ?? 'documento', c.contratos.map((e) => contratos.get(e.contratoId)?.componenteId ?? null))
        return { id: c.id, numero: c.numero, vigencia: c.vigencia, fecha: c.fecha, ...(ve ? { valor: c.valor, rubro: c.rubro } : {}), sinAsignar: c.contratos.length === 0, contratos: c.contratos.map((e) => ({ numeroContrato: contratos.get(e.contratoId)?.numero ?? '', aviso: e.aviso })) }
      }) })
    }
    const l = await listarRp()
    res.json({ montos, rp: l.map((r) => {
      const ve = puedeVerMonto(req.user, r.origenes?.valor ?? 'documento', r.contratoId === null ? [] : [contratos.get(r.contratoId)?.componenteId ?? null])
      return { id: r.id, numero: r.numero, fecha: r.fecha, tipo: r.tipo, cdpNumero: r.cdpNumero, ...(ve ? { valor: r.valor } : {}), sinAsignar: r.contratoId === null, numeroContrato: r.contratoId === null ? '' : contratos.get(r.contratoId)?.numero ?? '', aviso: r.aviso, ...(r.contratoId === null && r.codigos?.contratoNumero ? { diceSerDelContrato: `${r.codigos.contratoNumero}${r.codigos.adicionNumero ? `-${r.codigos.adicionNumero}` : ''}` } : {}) }
    }) })
  }))
  return router
}

export const cdpRoutes = crear('cdp')
export const rpRoutes = crear('rp')
