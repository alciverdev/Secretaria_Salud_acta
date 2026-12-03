import crypto from 'node:crypto'
import { separarDirecciones } from '../../shared/destinatarios.js'
import { ID_ENVIO } from '../../shared/sinSenalActas.js'
import { ID_CORREO } from '../../shared/sinSenalCorreo.js'
import { confirmarCorreoUnico, correosUnicos, soltarCorreoUnico, tomarCorreoUnico } from './datos.js'
import { requireNovedad } from './guardNovedad.js'
import { HttpError } from './security.js'

// NOVEDAD:sin-senal-correo — envíos del acta que traen un identificador hecho en el celular: el servidor recuerda qué pasó con cada
// destinatario (guardando una huella, no la dirección) y nunca manda dos veces el mismo. Sin identificador, nada de esto se usa.

/** Cuánto puede tardar un envío en camino antes de decir que no se sabe si salió. */
export const ESPERA_DUDA = 3 * 60000
const MENSAJES = {
  'en-curso': 'Ese correo se está enviando en este momento. Se vuelve a revisar en un rato.',
  dudoso: 'No se sabe si ese correo alcanzó a salir: el envío se cortó a la mitad.',
}

const requerida = requireNovedad(ID_CORREO)
/** El identificador solo se acepta con la novedad aprobada; sin él la ruta sigue como siempre. */
export const soloConNovedadDeCola = (req, res, next) => (req.body?.idCorreo === undefined ? next() : requerida(req, res, next))

/**
 * Qué se sabe de un fallo al enviar. `seguro`: con certeza no salió. `definitivo`: volver a intentarlo no lo arregla.
 * Un corte con el correo ya en camino no es seguro: no se reenvía solo.
 */
export function queFallo(err) {
  const codigo = String(err?.code ?? '')
  const respuesta = Number(err?.responseCode) || 0
  const orden = String(err?.command ?? '')
  if (codigo === 'NO_MAIL') return { seguro: true, definitivo: false }
  if (!codigo && err?.expose) return { seguro: true, definitivo: true }
  if (codigo === 'EAUTH' || codigo === 'EDNS' || codigo === 'ETLS') return { seguro: true, definitivo: false }
  if (codigo === 'EENVELOPE' || codigo === 'EMESSAGE' || respuesta >= 400) return { seguro: true, definitivo: respuesta >= 500 && (orden === 'RCPT TO' || orden === 'DATA') }
  if (err?.timeoutType === 'CONNECT_TIMEOUT' || err?.timeoutType === 'GREETING_TIMEOUT' || /^connect E[A-Z]+/.test(String(err?.message ?? ''))) return { seguro: true, definitivo: false }
  return { seguro: false, definitivo: false }
}

/** null si la petición no trae identificador. */
export async function correoUnico(req) {
  const b = req.body
  if (b?.idCorreo === undefined) return null
  const id = typeof b.idCorreo === 'string' && ID_ENVIO.test(b.idCorreo) ? b.idCorreo : null
  const paraBien = typeof b.para === 'string' && b.para.trim() && b.para.length <= 2000
  if (!id || !paraBien) throw new HttpError(400, 'Este correo en cola no se puede leer.', { code: 'DATOS_INVALIDOS' })
  if (b.cuenta !== req.user.id) throw new HttpError(409, 'Ese correo se dejó en cola con otra cuenta: solo ella lo puede enviar.', { code: 'OTRA_CUENTA' })
  const actaId = Number(req.params.id)
  const userId = req.user.id
  const lista = separarDirecciones(b.para).map((p) => p.toLowerCase()).slice(0, 20)
  const huella = (para) => crypto.createHash('sha256').update(`${userId}|${id}|${String(para).toLowerCase()}`).digest('hex')
  const deOtraActa = () => new HttpError(409, 'Ese identificador ya se usó en otra acta.', { code: 'DATOS_INVALIDOS' })
  const leer = async () => {
    const filas = await correosUnicos(userId, id)
    if (filas.some((f) => f.actaId !== actaId)) throw deOtraActa()
    return new Map(filas.map((f) => [f.destino, f]))
  }
  /** 'enviado' | 'en-curso' | 'dudoso' | 'fallo' | undefined */
  const estadoDe = (f) => (f?.estado === 'enviando' ? (Date.now() - Date.parse(f.en) < ESPERA_DUDA ? 'en-curso' : 'dudoso') : f?.estado)
  const sabido = await leer()
  const estado = (para) => estadoDe(sabido.get(huella(para)))

  return {
    lista,
    estado,
    todoEnviado: lista.length > 0 && lista.every((p) => estado(p) === 'enviado'),
    /** Envía a un destinatario una sola vez. → { estado: 'enviado' | 'ya-enviado' | 'en-curso' | 'dudoso' | 'fallo', motivo?, definitivo?, code? } */
    async enviar(para, envio, mandar) {
      const destino = huella(para)
      if (!(await tomarCorreoUnico(userId, id, destino, actaId))) {
        const ya = estadoDe((await leer()).get(destino))
        return { estado: ya === 'enviado' ? 'ya-enviado' : ya === 'dudoso' ? 'dudoso' : 'en-curso' }
      }
      try {
        await mandar()
      } catch (err) {
        const f = queFallo(err)
        await soltarCorreoUnico(userId, id, destino, f.seguro ? 'fallo' : 'dudoso')
        if (!f.seguro) {
          console.error('correo en cola: no se sabe si salió', err?.code)
          return { estado: 'dudoso' }
        }
        if (!err?.expose) console.error('correo en cola', err?.code)
        const motivo = err?.expose && err.message ? err.message : f.definitivo ? 'El servidor de correo rechazó esa dirección. Revisa que esté bien escrita.' : 'El servidor de correo no está respondiendo.'
        return { estado: 'fallo', motivo, definitivo: f.definitivo, code: err?.code === 'NO_MAIL' ? 'NO_MAIL' : f.definitivo ? 'CORREO_RECHAZADO' : 'ENVIO_FALLIDO' }
      }
      await confirmarCorreoUnico(userId, id, destino, actaId, envio)
      return { estado: 'enviado' }
    },
    responder(res, resultados, envio = null) {
      if (resultados.some((r) => r.estado === 'enviado') || resultados.every((r) => r.estado === 'ya-enviado'))
        return res.json({ ok: true, envio, ...(envio ? {} : { repetido: true }), resultados })
      const duda = resultados.find((r) => r.estado === 'dudoso' || r.estado === 'en-curso')
      if (duda) return res.status(409).json({ error: MENSAJES[duda.estado], code: duda.estado === 'dudoso' ? 'ENVIO_DUDOSO' : 'ENVIO_EN_CURSO', resultados })
      const r = resultados[0]
      return res.status(r.definitivo ? 422 : r.code === 'NO_MAIL' ? 503 : 502).json({ error: r.motivo, code: r.code, resultados })
    },
  }
}
