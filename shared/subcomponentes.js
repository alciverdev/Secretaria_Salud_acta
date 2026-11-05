import { FORMULARIOS } from './formularios/index.js'

// «Equipo por subcomponente»: qué formatos usa cada subcomponente (documents/Componente Salud Ambiental/<subcomponente>).
// Lo elige el administrador en Componentes; mientras no lo elija, el de Alimentos usa los 22 formatos que hay hoy y los demás ninguno.
export const TODOS_LOS_FORMATOS = FORMULARIOS.map((f) => f.id)
const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const formatosDeSub = (s) => (Array.isArray(s?.formatos) ? s.formatos.filter((id) => TODOS_LOS_FORMATOS.includes(id)) : /aliment/.test(sinTildes(s?.nombre)) ? [...TODOS_LOS_FORMATOS] : [])
