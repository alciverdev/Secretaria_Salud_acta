export const CLAVE_MARCA: string
export const CLAVE_ACTIVA: string
export function esAssetPropio(el: unknown, origen: string): boolean
export function recargarUnaVez(o: { storage: Pick<Storage, 'getItem' | 'setItem'>; ahora?: number; recargar: () => void }): boolean
export function instalarRecargaAssets(win: Window, o: { activa: () => boolean; storage: Pick<Storage, 'getItem' | 'setItem'>; recargar?: () => void }): void
export function haySucio(): boolean
export function marcarSucio(clave: string): void
export function marcarLimpio(clave: string): void
