import { crearGuardado } from '../../shared/guardadoSeguro.js'

// NOVEDAD:guardado-sin-pisar — vive fuera de las pantallas: salir del acta no rompe la fila ni olvida lo que está en camino.
export const guardadoActa = crearGuardado()
