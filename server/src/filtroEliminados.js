// NOVEDAD:eliminar-logico — ¿están activos los filtros de «lo eliminado desaparece»? La fija el servidor cada vez que lee lo aprobado en el Centro (store.js → readContent).
// null = todavía no se sabe (arranque en frío o lectura fallida): se filtra igual, porque filtrar es inofensivo si nunca se eliminó nada (solo la novedad crea filas eliminadas)
// y así lo eliminado no reaparece por un fallo de lectura. false = se SABE que no está aprobada: ningún filtro, todo idéntico a hoy.
let activo = null
export const fijarEliminarLogico = (v) => {
  activo = Boolean(v)
}
export const eliminarLogicoActivo = () => activo !== false
