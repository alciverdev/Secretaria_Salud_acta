// NOVEDAD:guardado-sin-pisar — en la web, mientras el acta no se está guardando por el aviso de conflicto, salir de ella se pregunta antes.
// Sin DOM propio (la ventana se recibe de fuera). Sin retener nada, `actual()` es la ruta de siempre.

/** ¿Hay que preguntar antes de salir? Solo en la web, con el aviso en pantalla y algo escrito sin guardar. */
export const debeAvisarAlSalir = ({ web, conflicto, enTelefono = false, guardado }) => Boolean(web && conflicto && !enTelefono && guardado !== 'listo' && guardado !== 'guardado')

export function crearRetencion(leer, ventana = () => globalThis.window) {
  let retenida = null // la ruta que se sigue mostrando
  return {
    actual: () => retenida ?? leer(),
    /**
     * Desde ya, un cambio de dirección (enlace, «atrás», botones) no cambia de pantalla: se vuelve con `history.go` a la entrada en
     * la que se estaba y se llama `preguntar(destino)`; salir repite ese movimiento. Sin saber la posición (navegador antiguo) solo
     * se devuelve la dirección. Cerrar o recargar la pestaña lo pregunta el navegador. → { soltar(), salir(destino) }
     */
    retener(preguntar) {
      const w = ventana()
      const desde = leer()
      const hash = w.location.hash
      const posicion = () => w.navigation?.currentEntry?.index
      const aqui = posicion()
      let movido = null // { destino, pasos }: cuántas entradas se movió el último cambio
      const alCambiar = () => {
        if (leer() === desde) return
        const destino = w.location.hash
        const pasos = posicion() - aqui
        movido = null
        if (Number.isInteger(pasos) && pasos !== 0) {
          movido = { destino, pasos }
          w.history.go(-pasos)
        } else w.history.replaceState(w.history.state, '', `${w.location.pathname}${w.location.search}${hash}`)
        preguntar(destino)
      }
      const alCerrar = (e) => {
        e.preventDefault()
        e.returnValue = ''
      }
      retenida = desde
      w.addEventListener('hashchange', alCambiar)
      w.addEventListener('beforeunload', alCerrar)
      let suelta = false
      const soltar = () => {
        if (suelta) return
        suelta = true
        retenida = null
        w.removeEventListener('hashchange', alCambiar)
        w.removeEventListener('beforeunload', alCerrar)
      }
      return {
        soltar,
        salir(destino) {
          soltar()
          if (movido?.destino === destino) w.history.go(movido.pasos)
          else w.location.hash = destino
        },
      }
    },
  }
}
