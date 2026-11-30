export function debeAvisarAlSalir(o: { web: boolean; conflicto: boolean; enTelefono?: boolean; guardado: string }): boolean
export interface Retencion {
  soltar(): void
  salir(destino: string): void
}
export function crearRetencion(leer: () => string, ventana?: () => Window): { actual: () => string; retener(preguntar: (destino: string) => void): Retencion }
