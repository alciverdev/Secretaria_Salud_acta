import { novedadAprobada } from '../../shared/control.js'
import { useControl } from './control.tsx'

/** ¿Esa novedad está aprobada (y con permiso de uso) para esta entidad? Lo no aprobado sigue viéndose como antes. */
export const useNovedad = (id: string) => novedadAprobada(useControl().content, id)
