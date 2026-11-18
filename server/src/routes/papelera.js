import { Router } from 'express'
import { formulario, nombreDe } from '../../../shared/formularios/index.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { listarEliminados, listarUsuarios, recuperarActa, recuperarEvidencia } from '../datos.js'
import { requireGestion } from '../gestion.js'
import { requireNovedad } from '../guardNovedad.js'
import { HttpError } from '../security.js'
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { datosValidados } from '../datosActa.js'

// Papelera (novedad «papelera»): lo que se borró (borradores de actas y fotos de evidencias) queda guardado con el borrado lógico;
// aquí el administrador general lo ve y lo recupera. El administrador de componente, solo lo de sus componentes.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('papelera'), requireAuth, requireIdentidad, requireGestion('papelera.componente')) // seguridad: quien gestiona personas también valida su identidad (el administrador general no la necesita)

const delAlcance = (g, componenteId) => g.todo || g.comps.has(componenteId)

router.get('/', h(async (req, res) => {
  const g = req.gestion
  const { actas, evidencias } = await listarEliminados()
  const nombres = new Map((await listarUsuarios()).map((u) => [u.id, u.nombre]))
  const nombre = (id) => (id == null ? '' : nombres.get(id) ?? '')
  const tol = await datosValidados() // NOVEDAD:actas-datos-validados: un dato mal tipado ya guardado no tumba la lista
  res.json({
    actas: actas.filter((a) => delAlcance(g, a.componenteId)).map((a) => {
      const def = formulario(a.tipo)
      return { id: a.id, formulario: def?.corto ?? a.tipo, establecimiento: nombreDe(def, a.datos, tol), autor: nombre(a.userId), eliminado: a.eliminado, por: nombre(a.eliminadoPor) }
    }),
    evidencias: evidencias.filter((e) => delAlcance(g, e.componenteId)).map((e) => ({ id: e.id, actaId: e.actaId, numero: e.numero, establecimiento: nombreDe(formulario(e.tipo), e.datos, tol), eliminado: e.eliminado, por: nombre(e.eliminadoPor) })),
  })
}))

router.post('/actas/:id/recuperar', h(async (req, res) => {
  const { actas } = await listarEliminados()
  const a = actas.find((x) => x.id === Number(req.params.id))
  if (!a || !delAlcance(req.gestion, a.componenteId)) throw new HttpError(404, 'Eso no está en la papelera.')
  await recuperarActa(a.id)
  res.json({ ok: true })
}))

router.post('/evidencias/:id/recuperar', h(async (req, res) => {
  const { evidencias } = await listarEliminados()
  const e = evidencias.find((x) => x.id === Number(req.params.id))
  if (!e || !delAlcance(req.gestion, e.componenteId)) throw new HttpError(404, 'Eso no está en la papelera.')
  const r = await recuperarEvidencia(e.id, (await rondaActiva(req)) ? { max: 20 } : {}) // NOVEDAD:seguridad-ronda-1: el tope de 20 fotos por acta también al recuperar (mismo bloqueo que las cargas); si no cabe, se queda en la papelera
  if (r === 'llena') throw new HttpError(409, 'Esa acta ya tiene 20 fotos: no cabe una más. La foto sigue en la papelera.', { code: 'EVIDENCIAS_TOPE' })
  res.json({ ok: true })
}))

export default router
