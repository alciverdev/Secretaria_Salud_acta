import { novedadAprobada } from '../../shared/control.js'
import { tiene } from '../../shared/visitas.js'
import { hasDevKey } from './security.js'
import { readContent } from './store.js'

// Quién ve las actas de otras personas: el administrador siempre; con «Ver las actas de todo el equipo» aprobada, quien tenga el
// permiso «Ver actas de todos». Verlas no deja cambiarlas ni enviarlas: eso sigue siendo de quien hizo el acta (o del administrador).
export async function veActasDeTodos(req) {
  if (tiene(req.user, 'usuarios.admin')) return true
  if (!tiene(req.user, 'actas.todas')) return false
  return hasDevKey(req) || novedadAprobada(await readContent(), 'actas-ver-todas')
}
