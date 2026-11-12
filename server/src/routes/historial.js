import { Router } from 'express'
import { requireAuth, requireIdentidad } from '../auth.js'
import { listarHistorial, listarUsuarios } from '../datos.js'
import { gestiona, requireGestion } from '../gestion.js'
import { requireModulo, requireNovedad } from '../guardNovedad.js'
import { novedadAprobada } from '../../../shared/control.js'
import { readContent } from '../store.js'

// Historial (novedad «historial»): todos los movimientos, en una sola lista paginada con filtros. El administrador general ve los
// de todos; el administrador de componente, los de sus componentes (lo que hizo su gente y lo que se hizo sobre su gente).
const router = Router()
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
router.use(requireNovedad('historial'), requireModulo('historial'), requireAuth, requireIdentidad, requireGestion('historial.componente')) // seguridad: quien gestiona personas también valida su identidad (el administrador general no la necesita)

export const MODULOS_HISTORIAL = ['Sesión', 'Usuarios', 'Permisos', 'Identidad', 'Componentes', 'Actas', 'Evidencias', 'Visitas', 'Papelera', 'Mi cuenta', 'Mis datos', 'Ajustes', 'Avisos', 'Correo']
const POR_PAGINA = 50
const fecha = (v) => (v && !Number.isNaN(Date.parse(String(v))) ? new Date(String(v)).toISOString() : undefined)

// ?pagina=1&usuario=<id>&modulo=<módulo>&desde=<fecha>&hasta=<fecha>&q=<texto>
router.get('/', h(async (req, res) => {
  const g = req.gestion
  // novedad «historial-paginado»: ?por_pagina= (10 por defecto, 100 como máximo) y la página se ajusta al total; sin aprobarla, todo igual que antes
  const contenido = await readContent()
  const paginado = novedadAprobada(contenido, 'historial-paginado')
  // NOVEDAD:historial-detalle-completo: el detalle de cada movimiento (qué, antes → después, resultado, motivo, desde dónde) y la búsqueda dentro de él
  const conDetalle = novedadAprobada(contenido, 'historial-detalle-completo')
  const porPagina = paginado ? Math.min(100, Math.max(1, Number.parseInt(String(req.query.por_pagina ?? ''), 10) || 10)) : POR_PAGINA
  let pagina = Math.max(1, Number.parseInt(String(req.query.pagina ?? '1'), 10) || 1)
  const usuario = Number(req.query.usuario)
  const modulo = (novedadAprobada(contenido, 'contratos-carga') ? [...MODULOS_HISTORIAL, 'Contratos'] : MODULOS_HISTORIAL).includes(String(req.query.modulo)) ? String(req.query.modulo) : undefined
  // «hasta» incluye todo ese día
  const hasta = fecha(req.query.hasta) ? new Date(Date.parse(fecha(req.query.hasta)) + 86400000).toISOString() : undefined
  const filtros = {
    comps: g.todo ? null : [...g.comps],
    userId: Number.isInteger(usuario) && usuario > 0 ? usuario : undefined,
    modulo,
    desde: fecha(req.query.desde),
    hasta,
    q: String(req.query.q ?? '').trim().slice(0, 80) || undefined,
    ...(conDetalle ? { enDetalle: true } : {}),
  }
  let r = await listarHistorial({ ...filtros, limite: porPagina, saltar: (pagina - 1) * porPagina })
  const paginas = Math.max(1, Math.ceil(r.total / porPagina))
  if (paginado && pagina > paginas) {
    pagina = paginas
    r = await listarHistorial({ ...filtros, limite: porPagina, saltar: (pagina - 1) * porPagina })
  }
  const personas = (await listarUsuarios()).filter((u) => g.todo || gestiona(g, u) || u.id === req.user.id).map((u) => ({ id: u.id, nombre: u.nombre }))
  // NOVEDAD:historial-detalle-completo: sin ella, el detalle nuevo no se entrega; con ella, sin el texto de búsqueda (es solo para buscar)
  const movimientos = r.movimientos.map(({ detalle, ...m }) => {
    const { completo, ...resto } = detalle ?? {}
    if (!conDetalle || !completo) return { ...m, detalle: resto }
    const { buscable: _b, ...visible } = completo
    return { ...m, detalle: { ...resto, completo: visible } }
  })
  res.json({ ...r, movimientos, pagina, porPagina, ...(paginado ? { paginas } : {}), personas, modulos: novedadAprobada(contenido, 'contratos-carga') ? [...MODULOS_HISTORIAL, 'Contratos'] : MODULOS_HISTORIAL }) // NOVEDAD:contratos-carga
}))

export default router
