export const MARGEN_GUIA: number
export function planificar(m: { elArriba: number; elAbajo: number; alto: number; zonaArriba: number; zonaAbajo: number; dyMin: number; dyMax: number }): { lado: 'arriba' | 'abajo'; dy: number; tapa: number }
