export const MARGEN_GUIA: number
export function planificar(m: { elArriba: number; elAbajo: number; alto: number; zonaArriba: number; zonaAbajo: number; dyMin: number; dyMax: number }): { lado: 'arriba' | 'abajo'; dy: number; tapa: number }
export const ANCHO_CUADRO: number
export function planificarBaja(m: { elArriba: number; elAbajo: number; elIzq: number; elDer: number; ancho: number; alto: number; zonaArriba: number; zonaAbajo: number; dyMin: number; dyMax: number; anchoReal?: number }): { lado: 'arriba' | 'abajo' | 'izquierda' | 'derecha'; dy: number; tapa: number; extra: number }
// NOVEDAD:guia-movimiento-natural
type Lado = 'arriba' | 'abajo' | 'izquierda' | 'derecha'
type MedidasBaja = { elArriba: number; elAbajo: number; elIzq: number; elDer: number; ancho: number; alto: number; zonaArriba: number; zonaAbajo: number; dyMin: number; dyMax: number; anchoReal?: number }
export const UMBRAL_NATURAL: number
export function evaluarLado(lado: Lado, m: MedidasBaja): { lado: Lado; dy: number; tapa: number; extra: number } | null
export function planificarNatural(m: MedidasBaja & { anterior?: Lado | null; umbral?: number }): { lado: Lado; dy: number; tapa: number; extra: number; cambiaLado: boolean }
