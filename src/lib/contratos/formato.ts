// NOVEDAD:contratos-carga — formatos de las pantallas de contratos.
export const pesos = (n: number | null | undefined) => (typeof n === 'number' ? new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n) : '—')
export const CUENTA: Record<string, string> = { pendiente: 'Cuenta pendiente (sin ingreso)', activa: 'Cuenta activa', completa: 'Cuenta completa: lista para activar', invitada: 'Enlace enviado' } // NOVEDAD:contratos-actas-inicio: «completa»; NOVEDAD:primer-ingreso-cedula: «invitada» (enlace enviado) y «activa»
