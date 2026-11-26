// NOVEDAD:guia-acta-practica — «acta de práctica»: la usa la guía de «Llenar un acta» para no exigir un acta creada. Es el editor real, pero aquí
// termina todo: los datos viven solo en la memoria de la pantalla, nada va al servidor, no se guarda en el equipo y se borra al salir.
export const TIPO_PRACTICA = 'inspeccion-preparacion'
export const NUMERO_PRACTICA = 'PRÁCTICA'

const inicial = (): Record<string, unknown> => ({ nombreComercial: 'Establecimiento de Ejemplo', razonSocial: 'Establecimiento de Ejemplo' })
let datos = inicial()

/** Al salir de la práctica no queda nada de lo escrito. */
export function olvidarPractica() {
  datos = inicial()
}

export function actaPractica(finalizada: boolean) {
  return { id: 0, tipo: TIPO_PRACTICA, estado: finalizada ? ('finalizada' as const) : ('borrador' as const), numero: finalizada ? NUMERO_PRACTICA : null, datos, finalizadoEn: finalizada ? new Date().toISOString() : null, envios: [] }
}

export function anotarPractica(nuevos: Record<string, unknown>) {
  datos = nuevos
}
