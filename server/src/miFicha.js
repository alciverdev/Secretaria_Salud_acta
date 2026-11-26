import { contratosDeUsuario } from './datos.js'
import { novedadActiva } from './novedadCache.js'

// NOVEDAD:contratos-mi-ficha — la sesión dice si la persona es titular de algún contrato, para que «Mi contrato» salga solo a quien tiene uno.
// Sin la novedad aprobada no se consulta nada y la sesión queda idéntica a hoy.
export async function conContrato(usuario) {
  if (!usuario || !(await novedadActiva('contratos-carga')) || !(await novedadActiva('contratos-mi-ficha'))) return usuario
  const mios = await contratosDeUsuario(usuario.id)
  return mios.length ? { ...usuario, tieneContrato: true } : usuario
}
