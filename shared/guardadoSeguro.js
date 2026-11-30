// NOVEDAD:guardado-sin-pisar — guardar un borrador sin pisar lo que cambió en otro equipo o pestaña. Sin DOM: el envío se recibe de fuera.
// Cada guardado dice sobre qué se hizo (`bases`: huellas de lo último que el servidor confirmó y de lo que se le mandó sin saber si llegó);
// el servidor guarda solo si lo que tiene es una de esas. Los guardados de un acta salen de a uno.
// La lista no se recorta: cualquiera de esas huellas puede ser la que el servidor tiene (se vacía al confirmar un guardado).
import { huellaDatos } from './sinSenalActas.js'

export const ID_GUARDADO = 'guardado-sin-pisar'
export const ACTA_CAMBIO = 'ACTA_CAMBIO'
export const SIN_GUARDAR_CAMBIO = 'Sin guardar: el acta cambió'

/** El servidor contestó que no: eso no quedó guardado. Sin respuesta o con un error 5xx no se sabe. */
const noGuardo = (e) => e?.status >= 400 && e.status < 500

export function crearGuardado({ huella = huellaDatos, tope = 8000 } = {}) {
  const actas = new Map() // id → { fin, vista, enviadas, vuelo: lo anotado que aún no contesta }
  const de = (id) => {
    if (!actas.has(id)) actas.set(id, { fin: Promise.resolve(), vista: null, enviadas: new Set(), vuelo: new Set(), cambio: 0 })
    return actas.get(id)
  }
  const enFila = (a, tarea) => {
    const r = a.fin.then(tarea)
    a.fin = r.then(() => {}, () => {})
    return r
  }
  // si la respuesta se pierde, el servidor puede tener esto: se recuerda para no verlo como un cambio de otro
  const recordar = async (a, datos) => {
    const h = await huella(datos)
    const nueva = !a.enviadas.has(h)
    a.enviadas.add(h)
    return { h, nueva }
  }
  // lo que aún va en camino puede quedar después en el servidor: su huella no se borra
  const enVuelo = (a) => new Set(Array.from(a.vuelo, (p) => p.h))
  const confirmar = async (a, r) => {
    if (!r?.acta?.datos) return
    a.cambio++
    a.vista = await huella(r.acta.datos)
    a.enviadas = enVuelo(a)
  }
  const descartar = (a, puesta, e) => {
    if (puesta?.nueva && noGuardo(e) && !enVuelo(a).has(puesta.h)) a.enviadas.delete(puesta.h)
  }
  return {
    /** Cuando no quede nada en camino de esa acta (como mucho `tope` ms). */
    reposo(id) {
      const fin = actas.get(id)?.fin
      if (!fin) return Promise.resolve()
      let t
      return Promise.race([fin, new Promise((ok) => { t = setTimeout(ok, tope) })]).finally(() => clearTimeout(t))
    },
    /** Se leyó el acta del servidor: sobre esto se escribe ahora. */
    cargada(id, datos) {
      const a = de(id)
      return enFila(a, async () => {
        a.cambio++
        a.vista = await huella(datos)
      }).catch(() => {})
    },
    olvidar(id) {
      const a = actas.get(id)
      if (a) {
        a.vista = null
        a.enviadas = enVuelo(a)
      }
    },
    /**
     * Un guardado que sale como siempre (sin la novedad): solo se anota, sin esperar ni frenar nada, para que al encenderla con el acta
     * abierta ya se sepa sobre qué se está escribiendo.
     */
    anotar(id, datos, envio) {
      const a = de(id)
      let puesta
      let desde
      enFila(a, async () => {
        desde = a.cambio
        if (a.vista === null) return
        puesta = await recordar(a, datos)
        a.vuelo.add(puesta)
      }).catch(() => {})
      envio
        .then(
          // si mientras tanto ya se confirmó otra cosa, esta respuesta llegó tarde y no cambia la base
          (r) => enFila(a, () => {
            a.vuelo.delete(puesta)
            return desde === a.cambio ? confirmar(a, r) : undefined
          }),
          (e) => enFila(a, () => {
            a.vuelo.delete(puesta)
            descartar(a, puesta, e)
          }),
        )
        .catch(() => {})
      return envio
    },
    /** `enviar(bases)` → { acta }. Con `bases` null (no se sabe sobre qué se escribe) se guarda como siempre. */
    guardar(id, datos, enviar) {
      const a = de(id)
      return enFila(a, async () => {
        let bases = null
        let puesta
        if (a.vista !== null) {
          puesta = await recordar(a, datos)
          bases = [a.vista, ...a.enviadas]
        }
        try {
          const r = await enviar(bases)
          await confirmar(a, r)
          return r
        } catch (e) {
          descartar(a, puesta, e)
          throw e
        }
      })
    },
  }
}

/**
 * «Sí, recargar»: lee lo guardado y SOLO si llega (y `vale`: no es una copia del celular) cambia la base. Si algo falla, lanza y todo queda
 * como estaba. `sigue()` en falso (se salió o se canceló) → null sin tocar nada.
 */
export async function recargarSeguro({ guardado, id, leer, vale = () => true, sigue = () => true }) {
  await guardado.reposo(id)
  const d = await leer()
  if (!d?.acta?.datos || !vale(d)) throw new Error('No se pudo leer lo guardado.')
  if (!sigue()) return null
  guardado.olvidar(id)
  await guardado.cargada(id, d.acta.datos)
  return d
}
