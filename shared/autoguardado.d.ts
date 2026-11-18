export function clasificarFallo(e: unknown): 'conexion' | 'rechazo'
export function esperaReintento(n: number): number
export function motivoRechazo(e: unknown): string
export function textoGuardado(estado: string, motivo?: string): string | null
