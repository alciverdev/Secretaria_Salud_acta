import { Router } from 'express'
import { formulario, nombreDe } from '../../../shared/formularios/index.js'
import { NOMBRES_MUNICIPIOS } from '../../../shared/municipios.js'
import { tiene } from '../../../shared/visitas.js'
import { cifrar, descifrar } from '../archivos.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { actaPorId, borrarEvidencia, crearEvidencia, crearEvidenciaUnica, evidenciaDeOrigen, imagenEvidencia, listarActas, listarComponentes, listarEvidencias, listarSubcomponentes, listarUsuarios, visitaPorId } from '../datos.js'
import { requireModulo, requireNovedad, requireUso } from '../guardNovedad.js'
import { imagenSana } from '../imagenes.js'
import { datosValidados, vistaSegura } from '../datosActa.js'
import { HttpError, hasDevKey, rateLimit } from '../security.js'
import { alcance, veActa, veActasDeTodos } from '../acceso.js'
import { rondaActiva } from '../rondaSeguridad.js' // NOVEDAD:seguridad-ronda-1
import { conceptoDeActa } from '../conceptoActa.js' // NOVEDAD:filtro-por-concepto
import { novedadAprobada } from '../../../shared/control.js'
import { ID_ENVIO } from '../../../shared/sinSenalActas.js' // NOVEDAD:sin-senal-fotos
import { ID_FOTOS } from '../../../shared/sinSenalFotos.js' // NOVEDAD:sin-senal-fotos
import { readContent } from '../store.js'

// Evidencias de las visitas (novedad «evidencias»): fotos de cada acta con la marca de agua de la georreferencia (la pone la app al
// tomarlas o cargarlas), guardadas cifradas. El módulo «Evidencias» las muestra por componente, subcomponente, persona, municipio y
// tipo de acta. Cada quien ve las de sus actas; con el permiso «Ver evidencias de todos» (y el administrador), todas.
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('evidencias'), requireAuth, requireIdentidad)

const veTodas = (u) => tiene(u, 'evidencias.todas')
const MAX_FOTOS = 20
const MAX_BYTES = 4 * 1048576
const numero = (v, min, max) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, 'La ubicación de la foto no es válida.')
  return n
}
/** El municipio del acta: el de su visita; si no, el que quedó escrito en el acta. */
export const municipioDe = (a, visita) => visita?.municipio || a.datos?.municipio || a.datos?.ciudad || ''

// NOVEDAD:sin-senal-fotos — el identificador hecho en el celular solo se acepta con la novedad aprobada; sin él la ruta sigue como siempre.
const conCola = requireNovedad(ID_FOTOS)
const soloConNovedadDeFotos = (req, res, next) => (req.body?.idFoto === undefined ? next() : conCola(req, res, next))
/** null si la petición no trae identificador. */
function identificadorDe(req) {
  const b = req.body
  if (b?.idFoto === undefined) return null
  if (typeof b.idFoto !== 'string' || !ID_ENVIO.test(b.idFoto)) throw new HttpError(400, 'Esta foto en cola no se puede leer.', { code: 'DATOS_INVALIDOS' })
  if (b.cuenta !== req.user.id) throw new HttpError(409, 'Esa foto se dejó en cola con otra cuenta: solo ella la puede subir.', { code: 'OTRA_CUENTA' })
  return b.idFoto
}
/** Ya había llegado: se confirma sin guardar otra (ni anotarla otra vez en el Historial). */
function yaLlego(res, actaId, ya) {
  if (ya.actaId !== actaId) throw new HttpError(409, 'Ese identificador ya se usó en otra acta.', { code: 'DATOS_INVALIDOS' })
  res.locals.sinHistorial = true
  res.json({ evidencia: ya.evidencia, repetida: true })
}

// { actaId, imagen: data:image/jpeg;base64,…, lat?, lng?, precision?, municipio?, tomada?, idFoto?, cuenta? }
router.post('/', soloConNovedadDeFotos, requireUso('actas.usar'), rateLimit({ name: 'evidencia', max: 200, windowSec: 3600 }), h(async (req, res) => {
  const b = req.body ?? {}
  const origen = identificadorDe(req) // NOVEDAD:sin-senal-fotos
  const a = await actaPorId(Number(b.actaId))
  if (!a || (a.userId !== req.user.id && !veTodas(req.user))) throw new HttpError(404, 'Esa acta no existe.')
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hizo el acta carga sus evidencias.')
  if (a.estado !== 'finalizada') throw new HttpError(409, 'Primero finaliza el acta: las fotos llevan su número.')
  const antes = origen ? await evidenciaDeOrigen(req.user.id, origen) : null // NOVEDAD:sin-senal-fotos: respuesta perdida
  if (antes) return yaLlego(res, a.id, antes)
  const m = /^data:image\/jpe?g;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.imagen ?? ''))
  if (!m) throw new HttpError(400, 'La foto debe ser una imagen JPG.')
  const buf = Buffer.from(m[1], 'base64')
  if (buf.length > MAX_BYTES) throw new HttpError(413, 'La foto es muy pesada (máximo 4 MB).')
  if (!imagenSana(buf)) throw new HttpError(400, 'La foto está dañada. Tómala o cárgala de nuevo.')
  // NOVEDAD:sin-senal-fotos: con identificador el tope se revisa dentro de la inserción (la repetida de una foto que ya está no «llena» el acta)
  if (!origen && (await listarEvidencias([a.id])).length >= MAX_FOTOS) throw new HttpError(409, `Cada acta lleva hasta ${MAX_FOTOS} fotos.`)
  const municipio = b.municipio ? String(b.municipio) : null
  if (municipio && !NOMBRES_MUNICIPIOS.includes(municipio)) throw new HttpError(400, 'Ese municipio no es del Cesar.')
  const tomada = b.tomada && !Number.isNaN(Date.parse(String(b.tomada))) ? new Date(String(b.tomada)).toISOString() : new Date().toISOString()
  const atomico = await rondaActiva(req) // NOVEDAD:seguridad-ronda-1: el tope de 20 por acta se aplica DENTRO de la inserción (dos cargas a la vez no lo pasan); nunca se borra nada
  const foto = {
    actaId: a.id,
    userId: req.user.id,
    lat: numero(b.lat, -90, 90),
    lng: numero(b.lng, -180, 180),
    precision: b.precision == null ? null : Math.round(numero(b.precision, 0, 100000)),
    municipio,
    tomada,
    mime: 'image/jpeg',
    datos: cifrar(buf),
  }
  // NOVEDAD:sin-senal-fotos
  if (origen) {
    const r = await crearEvidenciaUnica(foto, origen, MAX_FOTOS)
    if (!r) throw new HttpError(409, `Cada acta lleva hasta ${MAX_FOTOS} fotos.`)
    if (r.repetida) return yaLlego(res, a.id, r)
    return res.status(201).json({ evidencia: r.evidencia })
  }
  const e = await crearEvidencia(foto, atomico ? { max: MAX_FOTOS } : {})
  if (!e) throw new HttpError(409, `Cada acta lleva hasta ${MAX_FOTOS} fotos.`)
  res.status(201).json({ evidencia: e })
}))

router.get('/:id/imagen', h(async (req, res) => {
  const img = await imagenEvidencia(Number(req.params.id))
  const a = img ? await actaPorId(img.actaId) : null
  if (!a || !(veActa(await alcance(req, 'evidencias.todas', { global: veTodas(req.user) }), req.user, a) || veActa(await alcance(req, 'actas.todas', { global: await veActasDeTodos(req) }), req.user, a))) throw new HttpError(404, 'Esa foto no existe.')
  res.set({ 'Content-Type': img.mime, 'Cache-Control': 'private, no-store' }).send(descifrar(img.datos))
}))

router.delete('/:id', requireUso('actas.usar'), h(async (req, res) => {
  const img = await imagenEvidencia(Number(req.params.id))
  const a = img ? await actaPorId(img.actaId) : null
  if (!a || a.userId !== req.user.id) throw new HttpError(404, 'Esa foto no existe.')
  await borrarEvidencia(Number(req.params.id), req.user.id)
  res.status(204).end()
}))

/** NIT o cédula del establecimiento (o de su propietario o representante), para buscar. */
const documentosDe = (d = {}) => [d.nit, d.documento, d.identificacion, d.propietarioDoc, d.representanteDoc].filter((x) => String(x ?? '').trim()).map(String)

// el módulo: todas las actas finalizadas que quien pregunta puede ver, con lo necesario para navegar
// componente › subcomponente › persona › municipio › tipo de acta, y buscar por número, establecimiento o NIT/CC
router.get('/', requireModulo('evidencias'), requireUso('evidencias.usar'), h(async (req, res) => {
  const alc = await alcance(req, 'evidencias.todas', { global: veTodas(req.user) })
  const actas = (await listarActas({ userId: alc.todas || alc.subs.size || alc.comps?.size ? undefined : req.user.id })).filter((a) => a.estado === 'finalizada' && veActa(alc, req.user, a))
  const usuarios = new Map((await listarUsuarios()).map((u) => [u.id, u]))
  const componentes = new Map((await listarComponentes()).map((c) => [c.id, c]))
  const subs = new Map((await listarSubcomponentes()).map((s) => [s.id, s]))
  const fotos = new Map()
  for (const e of await listarEvidencias(actas.map((a) => a.id))) fotos.set(e.actaId, [...(fotos.get(e.actaId) ?? []), e])
  const tol = await datosValidados() // NOVEDAD:actas-datos-validados
  const conConcepto = hasDevKey(req) || novedadAprobada(await readContent(), 'filtro-por-concepto') // NOVEDAD:filtro-por-concepto
  const visitas = new Map()
  for (const id of new Set(actas.map((a) => a.visitaId).filter(Boolean))) visitas.set(id, await visitaPorId(id))
  res.json({
    actas: actas.map((a) => {
      const def = formulario(a.tipo)
      const concepto = conConcepto ? conceptoDeActa(def, a.datos, true) : undefined // NOVEDAD:filtro-por-concepto: se calcula con las respuestas guardadas, antes de la vista segura
      if (tol) a = { ...a, datos: vistaSegura(def, a.datos) } // NOVEDAD:actas-datos-validados
      const autor = usuarios.get(a.userId)
      const comp = componentes.get(a.componenteId)
      const sub = subs.get(a.subcomponenteId ?? autor?.subcomponenteId)
      return {
        id: a.id,
        numero: a.numero,
        tipo: a.tipo,
        formulario: def?.corto ?? a.tipo,
        finalizadoEn: a.finalizadoEn,
        autor: { id: a.userId, nombre: autor?.nombre ?? '' },
        componente: comp ? { id: comp.id, nombre: comp.nombre, sigla: comp.sigla } : { id: 0, nombre: 'Sin componente', sigla: '' },
        subcomponente: sub ? { id: sub.id, nombre: sub.nombre } : { id: 0, nombre: 'Sin subcomponente' },
        municipio: municipioDe(a, visitas.get(a.visitaId)) || 'Sin municipio',
        establecimiento: nombreDe(def, a.datos) || 'Sin nombre',
        documentos: documentosDe(a.datos),
        evidencias: fotos.get(a.id) ?? [],
        ...(conConcepto ? { concepto } : {}),
      }
    }),
  })
}))

export default router
