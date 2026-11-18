import express, { Router } from 'express'
import { TOPE_PDF_BYTES, MENSAJE_PDF_GRANDE, TIPOS_CARGA_PDF, contentDisposition } from '../../../shared/almacenPdf.js'
import { tiene } from '../../../shared/visitas.js'
import { guardar, leer, metadatos } from '../almacen.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { actaDeContrato, adicionesDeContrato, agregarHistorial, contratoPorId } from '../datos.js'
import { alcanceContratos } from '../gestion.js'
import { clientIp, HttpError, rateLimit } from '../security.js'

// NOVEDAD:almacen-pdf-neutro (interna del proveedor) — subir y descargar los PDF guardados. app.js solo monta este router con la novedad aprobada: sin ella la ruta no existe (404, como siempre).
// (Con la novedad apagada la ruta sigue pudiendo usarse con una DEV_KEY válida: es la convención del proyecto para TODAS las rutas de novedades —ver hasDevKey en app.js—; así el proveedor prueba antes de aprobar.)
// REGLA DE ACCESO (en CADA lectura, sin enlaces directos): el administrador general; quien ve los montos del contrato (ver, cargar actas, cargar adiciones o marcar pagos) dentro de su componente; y quien subió
// ese PDF, dentro de su componente. La persona titular del contrato SÍ lo ve y lo descarga, pero NO lo sube (404 al subir; decisión del dueño, 18-nov-2026). Quien no puede verlo recibe el mismo 404 que si no existiera.
// El Historial solo dice «Guardó / Reemplazó / Descargó el PDF de …» con el número del contrato y SOLO el identificador de quien actuó («Persona n.º 12»): nunca montos, cédulas, nombres ni el contenido.
// TRANSPORTE: el PDF llega como cuerpo BINARIO crudo (Content-Type: application/pdf, sin base64) y los datos van en la URL (?tipoCarga=&contratoId=&numero=&reemplazaId=&referencia=&nombre=).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

/** Cuerpo crudo hasta el tope (+1 byte para detectar que se pasó). Solo se aplica al POST exacto, DESPUÉS de autenticar, limitar intentos y comprobar la pausa; sin descomprimir nada (inflate: false). */
const crudo = express.raw({ type: 'application/pdf', limit: TOPE_PDF_BYTES + 1, inflate: false })
const cuerpoPdf = (req, res, next) => crudo(req, res, (err) => (err?.type === 'entity.too.large' ? next(new HttpError(413, MENSAJE_PDF_GRANDE, { code: 'PDF_GRANDE' })) : next(err)))

/** El permiso con el que se carga cada tipo (cdp y rp todavía no tienen pantalla ni permiso: por ahora solo el administrador general). */
const PERMISO_DE = { contrato: 'contratos.cargar', 'acta-inicio': 'contratos.actas', adicion: 'contratos.adiciones' }
const puedeEn = (a, componenteId) => a.todo || (Number.isInteger(componenteId) && a.comps.has(componenteId))
const NO_ENCONTRADO = 'Ese PDF no existe.'

/** ¿Puede ver este PDF guardado? La persona titular del contrato SÍ ve y descarga los de su propio contrato (decisión del dueño, 18-nov-2026), pero NO los sube. */
export function puedeVerPdf(user, m, contrato) {
  if (contrato && contrato.userId === user.id) return true
  if (tiene(user, 'usuarios.admin')) return true
  if (contrato) for (const p of ['contratos.ver', 'contratos.actas', 'contratos.adiciones', 'contratos.pagos']) {
    const a = alcanceContratos(user, p)
    if (a && puedeEn(a, contrato.componenteId)) return true
  }
  // PDF de CDP o RP (referencia = su número, sin contrato): superadmin (arriba) o quien tiene el permiso de montos dentro del componente de quien lo cargó; quien lo cargó es administrador general, ya cubierto arriba.
  // La persona titular de un contrato asociado a ese CDP/RP también debe poder verlo; la asociación contrato↔CDP/RP todavía no existe, así que cuando se cree hay que permitírselo aquí (como arriba con contrato.userId).
  if (!m.contratoId && (m.tipo === 'cdp' || m.tipo === 'rp')) {
    for (const p of ['contratos.ver', 'contratos.pagos']) {
      const a = alcanceContratos(user, p)
      if (a && puedeEn(a, m.componenteId)) return true
    }
    return false
  }
  if (m.subidoPor === user.id && PERMISO_DE[m.tipo]) {
    const a = alcanceContratos(user, PERMISO_DE[m.tipo])
    if (a && puedeEn(a, m.componenteId)) return true
  }
  return false
}

// Solo el identificador de quien actúa (nunca su nombre) en lo que se guarda en el Historial
const eventoHistorial = (req, componenteId, accion) => ({ userId: req.user.id, nombre: `Persona n.º ${req.user.id}`, rol: req.user.rol, componenteId: req.user.componenteId ?? null, objetivo: null, objetivoComponenteId: componenteId ?? null, modulo: 'Contratos', accion, detalle: {}, metodo: req.method, ruta: '/archivos-pdf', ip: clientIp(req).slice(0, 60) })

router.use(requireAuth, requireIdentidad)

// Subir y guardar: SOLO cuando la persona lo pidió en la carga (la casilla «¿Guardar el PDF cargado?»). El PDF se vuelve a revisar aquí (que sea un PDF y su tamaño) y se liga a su contrato.
router.post('/', rateLimit({ name: 'pdf-subir', max: 120, windowSec: 3600 }), cuerpoPdf, h(async (req, res) => {
  const q = (k) => (typeof req.query[k] === 'string' ? req.query[k] : '')
  const tipo = q('tipoCarga')
  if (!TIPOS_CARGA_PDF.includes(tipo)) throw new HttpError(400, 'Ese tipo de carga no existe.')
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Falta el PDF (se envía como application/pdf).')
  const bytes = req.body
  const reemplazaId = q('reemplazaId') === '' ? null : Number(q('reemplazaId'))
  if (reemplazaId !== null && !(Number.isSafeInteger(reemplazaId) && reemplazaId > 0)) throw new HttpError(400, 'El PDF que quieres reemplazar no es válido.')
  const permiso = PERMISO_DE[tipo]
  const alcance = permiso ? alcanceContratos(req.user, permiso) : alcanceContratos(req.user, 'usuarios.admin')
  if (!alcance) throw new HttpError(403, 'No tienes permiso para esto.', { code: 'NO_PERM' })
  let contrato = null
  let referencia = ''
  if (permiso) {
    const id = Number(q('contratoId'))
    contrato = Number.isSafeInteger(id) && id > 0 ? await contratoPorId(id) : null
    if (!contrato || !puedeEn(alcance, contrato.componenteId)) throw new HttpError(404, 'Ese contrato no existe.')
    // la persona titular no sube ni ve el PDF de su propio contrato (decisión del dueño, 18-nov-2026)
    if (contrato.userId === req.user.id) throw new HttpError(404, 'Ese contrato no existe.')
    referencia = String(contrato.id)
    if (tipo === 'acta-inicio' && !(await actaDeContrato(contrato.id))) throw new HttpError(400, 'Ese contrato todavía no tiene su acta de inicio.')
    if (tipo === 'adicion') {
      const n = Number(q('numero'))
      if (!Number.isSafeInteger(n) || n < 1 || !(await adicionesDeContrato(contrato.id)).some((a) => Number(a.numeroAdicion) === n)) throw new HttpError(400, 'Ese contrato no tiene esa adición.')
      referencia = `${contrato.id}:${n}`
    }
  } else {
    // CDP y RP: la referencia es SU NÚMERO (un solo PDF por número, lo usan todos los contratos que lo comparten)
    referencia = q('referencia').trim()
    if (!/^[\w.:-]{1,60}$/.test(referencia)) throw new HttpError(400, 'Falta el número del CDP o del RP (letras, números, punto, guion).')
  }
  const r = await guardar({
    tipo, referencia, contratoId: contrato?.id ?? null, nombre: q('nombre') || 'documento.pdf', bytes, subidoPor: req.user.id, componenteId: contrato?.componenteId ?? req.user.componenteId ?? null, reemplazaId,
    // la constancia en el Historial se guarda en la MISMA transacción que la versión
    evento: (n) => {
      const de = contrato ? ` ${tipo === 'contrato' ? 'del contrato' : tipo === 'acta-inicio' ? 'del acta del contrato' : 'de la adición del contrato'} ${contrato.numero}` : ''
      return eventoHistorial(req, contrato?.componenteId, `${n.version > 1 ? 'Reemplazó' : 'Guardó'} el PDF${de}${n.version > 1 ? ` (versión ${n.version})` : ''}`)
    },
  })
  res.status(r.duplicado ? 200 : 201).json({ archivo: { id: r.id, tipo: r.tipo, version: r.version, tamano: r.tamano, reemplazaId: r.reemplazaId }, duplicado: r.duplicado, mensaje: r.duplicado ? 'Ese mismo PDF ya estaba guardado; no se repitió.' : 'PDF guardado.' })
}))

// Descarga: pasa SIEMPRE por la regla de acceso. Nunca se cachea.
router.get('/:id', rateLimit({ name: 'pdf-bajar', max: 300, windowSec: 900 }), h(async (req, res) => {
  const m = /^\d{1,9}$/.test(req.params.id) ? await metadatos(req.params.id) : null
  const contrato = m?.contratoId ? await contratoPorId(m.contratoId) : null
  // un PDF ligado a un contrato que ya no se encuentra (eliminado lógicamente) no se entrega: sin el contrato no se puede comprobar que quien pide no es su titular
  if (m?.contratoId && !contrato) throw new HttpError(404, NO_ENCONTRADO)
  if (!m || !puedeVerPdf(req.user, m, contrato)) throw new HttpError(404, NO_ENCONTRADO)
  const a = await leer(m.id)
  if (!a) throw new HttpError(404, NO_ENCONTRADO)
  await agregarHistorial(eventoHistorial(req, m.componenteId, `Descargó el PDF guardado${contrato ? ` del contrato ${contrato.numero}` : ''}`))
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition(m.nombre, m.id),
    'Content-Length': String(a.bytes.length),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(a.bytes)
}))

export default router
