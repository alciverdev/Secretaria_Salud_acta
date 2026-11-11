import { novedadAprobada } from '../../shared/control.js'
import { readContent, versionContenido } from './store.js'

// Lo aprobado en el Centro, recordado 5 segundos (y vuelto a mirar apenas se guarda algo en el Centro). Lo usan las novedades que se miran en
// cada petición (CSP, cierre de sesión real, bloqueo justo) para no leer en cada una. Falla ABIERTO: ante cualquier error se comporta como
// «sin la novedad» y la petición sigue; nunca lanza.
export const estadoNovedadCache = { lecturas: 0 }
let rec = { c: null, t: 0, ver: -1, p: null }

export async function contenidoCorto() {
  if (rec.c && rec.ver === versionContenido() && Date.now() - rec.t < 5000) return rec.c
  if (!rec.p) {
    estadoNovedadCache.lecturas++
    const ver = versionContenido()
    rec.p = readContent()
      .then((c) => {
        rec = { c, t: Date.now(), ver, p: null }
        return c
      })
      .catch(() => {
        rec.p = null
        return null
      })
  }
  return rec.p
}

/** ¿Está aprobada esa novedad? false ante cualquier error. */
export async function novedadActiva(id) {
  try {
    const c = await contenidoCorto()
    return c ? novedadAprobada(c, id) : false
  } catch {
    return false
  }
}
