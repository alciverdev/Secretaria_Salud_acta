import { Router } from 'express'
import { FORMULARIOS, GRUPOS, camposIdentificacion, faltantes, firmasDe, formulario, nombreDe, numeroActa } from '../../../shared/formularios/index.js'
import { CORREO_OK } from '../../../shared/identidad.js'
import { tiene } from '../../../shared/visitas.js'
import { requireAuth, requireIdentidad } from '../auth.js'
import { enviarCorreo } from '../correo.js'
import { actaPorId, borrarBorrador, componentePorId, crearActa, finalizarActa, guardarDatosActa, listarActas, listarUsuarios, registrarEnvio } from '../datos.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { pdfActa } from '../pdf/actas.js'
import { HttpError, rateLimit } from '../security.js'
import { firmaDe } from './perfil.js'

// Actas digitales (novedad «actas-digitales»): llenar los formatos de documents/, finalizarlos con el número SSD-SIGLA-AÑO-# del componente
// de quien la hace (consecutivo compartido por el componente), exportar el PDF igual al formato oficial y enviarlo al correo del establecimiento
// desde el correo institucional (el configurado en el modo desarrollador).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('actas-digitales'), requireModulo('actas'), requireAuth, requireIdentidad)

const esAdmin = (u) => tiene(u, 'usuarios.admin')
const anioCO = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date()))

/** El acta, si quien pide puede verla (la suya; el administrador, todas). */
async function actaPermitida(req) {
  const a = await actaPorId(Number(req.params.id))
  if (!a || (a.userId !== req.user.id && !esAdmin(req.user))) throw new HttpError(404, 'Esa acta no existe.')
  return a
}

router.get('/formularios', (req, res) =>
  res.json({ grupos: GRUPOS, formularios: FORMULARIOS.map((f) => ({ id: f.id, titulo: f.titulo, corto: f.corto, familia: f.familia, grupo: f.grupo, orden: f.orden })) }),
)

router.get('/', h(async (req, res) => {
  const actas = await listarActas({ userId: esAdmin(req.user) ? undefined : req.user.id })
  const nombres = new Map((await listarUsuarios()).map((u) => [u.id, u.nombre]))
  res.json({
    actas: actas.map((a) => ({
      id: a.id,
      tipo: a.tipo,
      formulario: formulario(a.tipo)?.corto ?? a.tipo,
      estado: a.estado,
      numero: a.numero,
      establecimiento: nombreDe(formulario(a.tipo), a.datos),
      autor: nombres.get(a.userId) ?? '',
      actualizado: a.actualizado,
      finalizadoEn: a.finalizadoEn,
      enviada: a.envios.length > 0,
    })),
  })
}))

// { tipo } → borrador nuevo, con los datos del funcionario que la hace
router.post('/', rateLimit({ name: 'acta-nueva', max: 120, windowSec: 3600 }), h(async (req, res) => {
  const def = formulario(String(req.body?.tipo ?? ''))
  if (!def) throw new HttpError(400, 'Ese formato no existe.')
  const comp = req.user.componenteId ? await componentePorId(req.user.componenteId) : null
  if (!comp || !comp.activo) throw new HttpError(409, 'Todavía no tienes un componente asignado. Pídele al administrador que te asigne uno (Componentes).', { code: 'SIN_COMPONENTE' })
  const p = req.user.perfil ?? {}
  const institucion = p.institucion || 'Secretaría de Salud Departamental del Cesar'
  const yo = { nombre: req.user.nombre, documento: p.documento || (req.user.identidad === 'verificada' ? req.user.usuario : ''), cargo: p.cargo || '', institucion, correo: req.user.email || '', calidad: p.cargo || '' }
  // quien hace el documento va como primer funcionario (si el formato tiene firmas de funcionarios)
  const grupos = firmasDe(def)
  const firmas = Object.fromEntries(grupos.map((g) => [g.grupo, []]))
  if (firmas.funcionarios) firmas.funcionarios = [yo]
  const datos = { entidad: 'Secretaría de Salud Departamental del Cesar', firmas }
  if (def.familia === 'inspeccion') {
    for (const c of camposIdentificacion(def)) if (c.inicial) datos[c.id] = c.inicial
    datos.respuestas = {}
  } else {
    for (const s of def.secciones ?? []) for (const c of s.campos) if (c.inicial) datos[c.id] = c.inicial
    // espacios que piden el nombre de los funcionarios
    for (const k of ['funcionarios', 'delegados', 'conceptuan', 'funcionarioInscripcion'])
      if (def.secciones?.some((s) => s.campos.some((c) => c.id === k))) datos[k] = req.user.nombre
  }
  const a = await crearActa({ tipo: def.id, userId: req.user.id, componenteId: comp.id, datos })
  res.status(201).json({ acta: a })
}))

router.get('/:id', h(async (req, res) => {
  const a = await actaPermitida(req)
  const comp = a.componenteId ? await componentePorId(a.componenteId) : null
  res.json({ acta: a, componente: comp, propia: a.userId === req.user.id })
}))

// { datos } — guardar el borrador (se llama solo, mientras se llena)
router.put('/:id', h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hace el acta puede cambiarla.')
  if (a.estado !== 'borrador') throw new HttpError(409, 'El acta ya está finalizada: no se puede cambiar.')
  const datos = req.body?.datos
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new HttpError(400, 'Datos del acta no válidos.')
  if (JSON.stringify(datos).length > 2.5 * 1048576) throw new HttpError(413, 'El acta es demasiado grande (revisa el tamaño de las firmas).')
  res.json({ acta: await guardarDatosActa(a.id, datos) })
}))

// finalizar: revisa lo obligatorio, pone la firma guardada del funcionario y asigna el número del consecutivo del componente
router.post('/:id/finalizar', h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.userId !== req.user.id) throw new HttpError(403, 'Solo quien hace el acta puede finalizarla.')
  if (a.estado !== 'borrador') throw new HttpError(409, 'Esta acta ya se finalizó.')
  const def = formulario(a.tipo)
  const datos = req.body?.datos && typeof req.body.datos === 'object' ? req.body.datos : a.datos
  // la firma de quien hace el documento (si el formato lleva firmas de funcionarios): la que dibujó aquí o la guardada en «Mi firma»
  if (firmasDe(def).some((g) => g.grupo === 'funcionarios')) {
    const yo = datos.firmas?.funcionarios?.[0] ?? {}
    if (!yo.firma) {
      const guardada = await firmaDe(req.user.id)
      if (!guardada) throw new HttpError(400, 'Falta tu firma. Agrégala en Ajustes → Mi firma (dibujada o cargada) o fírmala aquí.', { code: 'SIN_FIRMA' })
      datos.firmas = { ...datos.firmas, funcionarios: [{ ...yo, firma: guardada }, ...(datos.firmas?.funcionarios ?? []).slice(1)] }
    }
  }
  const falta = faltantes(def, datos)
  if (falta.length) throw new HttpError(400, `Falta: ${falta.join(', ')}.`, { code: 'INCOMPLETA', faltan: falta })
  const final = await finalizarActa(a.id, { anio: anioCO(), numerar: numeroActa, datos })
  res.json({ acta: final })
}))

router.get('/:id/pdf', h(async (req, res) => {
  const a = await actaPermitida(req)
  const pdf = await pdfActa(a)
  const nombre = a.numero ? `${a.numero}.pdf` : `borrador-${a.id}.pdf`
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${req.query.descargar ? 'attachment' : 'inline'}; filename="${nombre}"`, 'Cache-Control': 'private, no-store' }).send(pdf)
}))

// { para? } — enviar el PDF al correo del establecimiento (por defecto el que quedó en el acta), con copia a quien la hizo
router.post('/:id/enviar', rateLimit({ name: 'acta-envio', max: 30, windowSec: 3600 }), h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.estado !== 'finalizada') throw new HttpError(409, 'Primero finaliza el acta.')
  const para = String(req.body?.para || a.datos.correo || '').trim().toLowerCase()
  if (!CORREO_OK.test(para)) throw new HttpError(400, 'Escribe un correo válido para el establecimiento.')
  const def = formulario(a.tipo)
  const establecimiento = nombreDe(def, a.datos) || 'el establecimiento'
  const ficha = def.grupo === 'fichas'
  const pdf = await pdfActa(a)
  await enviarCorreo({
    para,
    copia: req.user.email || undefined,
    asunto: `${ficha ? 'Documento' : 'Acta'} ${a.numero} — Secretaría de Salud Departamental del Cesar`,
    texto: `Señores ${establecimiento}:\n\nAdjuntamos ${ficha ? 'el documento' : 'el acta'} ${a.numero} (${def.corto.toLowerCase()}) de la Secretaría de Salud Departamental del Cesar.\n\nFuncionario: ${req.user.nombre}\n\nEste es un correo automático; si tiene preguntas, comuníquese con la Secretaría de Salud.`,
    adjuntos: [{ filename: `${a.numero}.pdf`, content: pdf, contentType: 'application/pdf' }],
  })
  const envio = { para, en: new Date().toISOString(), por: req.user.id }
  await registrarEnvio(a.id, envio)
  res.json({ ok: true, envio })
}))

router.delete('/:id', h(async (req, res) => {
  const a = await actaPermitida(req)
  if (a.userId !== req.user.id || a.estado !== 'borrador') throw new HttpError(409, 'Solo se pueden borrar los borradores propios.')
  await borrarBorrador(a.id)
  res.status(204).end()
}))

export default router
