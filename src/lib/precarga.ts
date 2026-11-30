import { novedadAprobada, type Content } from '../../shared/control.js'
import { LIMITES, actasParaPrecargar } from '../../shared/sinSenal.js'
import { unaPorCuenta } from '../../shared/unaPorCuenta.js' // NOVEDAD:sin-senal-formatos
import { rutaPermitida } from './acceso-rutas.ts'
import { api } from './api.ts'
import { esCopia, motor, sinSenalActivo } from './sinSenal.ts'
import type { Usuario } from './sesion.tsx'

// NOVEDAD:sin-senal-lectura — trae en segundo plano lo propio y razonable, de a una consulta, y se detiene al primer fallo de señal.
// No descarga PDF (cada descarga queda en el Historial y los de contrato solo se piden cuando la persona los toca).

const OTRA_VEZ = 10 * 60 * 1000
const FRESCA = 12 * 60 * 60 * 1000
let ultima: { cuenta: number; en: number; generacion: number } | null = null
let corriendo = false
const pausa = () => new Promise((ok) => setTimeout(ok, 250))

// NOVEDAD:sin-senal-formatos — sin los formatos no se puede crear un acta sin señal: se piden antes que todo y, mientras no estén guardados,
// en cada llamada (al entrar y en cada regreso de la señal), aunque la precarga general ya esté corriendo o se haya hecho hace poco
const FORMATOS = '/actas/formularios'
const trayendo = unaPorCuenta<boolean>()
/** → true si se acaban de traer del servidor. Lo que venga en camino de otra cuenta no sirve para esta. */
function asegurarFormatos(cuenta: number) {
  return trayendo(`${cuenta}|${motor.generacion()}`, async () => {
    if (motor.estado().sin || (await motor.fechaCopia(FORMATOS))) return false
    try {
      return !esCopia(await api(FORMATOS))
    } catch {
      return false
    }
  })
}

export async function precargar(usuario: Usuario, content: Content) {
  if (!sinSenalActivo() || usuario.borradoPedido || usuario.borradoHecho) return
  const formatosPrimero = novedadAprobada(content, 'sin-senal-formatos') && rutaPermitida(content, usuario, '/actas') // NOVEDAD:sin-senal-formatos
  let recienTraidos = false
  if (formatosPrimero) recienTraidos = await asegurarFormatos(usuario.id)
  if (corriendo) return
  const generacion = motor.generacion()
  if (ultima && ultima.cuenta === usuario.id && ultima.generacion === generacion && Date.now() - ultima.en < OTRA_VEZ) return
  corriendo = true
  const seguir = () => motor.generacion() === generacion && !motor.estado().sin
  const traer = async <T>(ruta: string): Promise<T | null> => {
    if (!seguir()) return null
    await pausa()
    if (!seguir()) return null // durante la pausa se pudo cerrar la sesión o caer la señal
    try {
      const d = await api<T>(ruta)
      return esCopia(d) ? null : d
    } catch {
      return null
    }
  }
  try {
    if (rutaPermitida(content, usuario, '/actas')) {
      if (formatosPrimero && !recienTraidos) await traer(FORMATOS) // NOVEDAD:sin-senal-formatos: se refrescan de primeros
      const lista = await traer<{ actas: { id: number; propia?: boolean; actualizado: string }[] }>('/actas')
      if (!formatosPrimero) await traer('/actas/formularios')
      for (const a of actasParaPrecargar(lista?.actas ?? [])) {
        const guardada = await motor.fechaCopia(`/actas/${a.id}`)
        if (guardada && guardada > Date.parse(a.actualizado) && Date.now() - guardada < FRESCA) continue
        await traer(`/actas/${a.id}`)
      }
    }
    if (rutaPermitida(content, usuario, '/mi-contrato')) {
      const mios = await traer<{ contratos: { id: number }[] }>('/contratos/mios')
      for (const c of (mios?.contratos ?? []).slice(0, LIMITES.contratos)) await traer(`/contratos/${c.id}`)
    }
    if (rutaPermitida(content, usuario, '/visitas')) await traer('/visitas?')
    await traer('/legal')
    if (seguir()) ultima = { cuenta: usuario.id, en: Date.now(), generacion }
  } finally {
    corriendo = false
  }
}
