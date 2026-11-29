export type Content = Record<string, unknown>
export interface Paso { ruta: string; sinNovedad?: string; titulo: string; texto: string; objetivo?: string; llevaA?: 'contrato' | 'contrato-activable' | 'borrador'; objetivoActa?: string; ejemplo?: { etiqueta?: string; filas: { principal: string; secundario?: string; marca?: string }[] } }
export interface Novedad {
  id: string
  modulo: string
  titulo: string
  /** Frase muy corta (≤8 palabras) para el aviso «Novedades». */
  corto?: string
  desc: string
  requiere?: string[]
  funcional?: boolean
  retro?: boolean
  interna?: boolean
  /** NOVEDAD:sin-senal-lectura — solo existe en la app instalada en Android: su guía no se enseña en la web */
  soloAndroid?: boolean
  perm?: string | string[]
  pasos: Paso[]
}
export interface Modulo { key: string; label: string; desc: string; basic: boolean; fixed?: boolean }
export interface Opcion { id: string; label: string; desc: string; basic: boolean; fixed?: boolean }

export const MODULES: Modulo[]
export const SETTINGS: Opcion[]
export const NOVEDADES: Novedad[]
export const PUBLIC_KEYS: string[]

export function esBase(content: Content | null | undefined, id: string): boolean
export function pendiente(content: Content | null | undefined, id: string): boolean
export function entregada(content: Content | null | undefined, id: string, lista?: Novedad[]): boolean
export function novedadAprobada(content: Content | null | undefined, id: string, lista?: Novedad[]): boolean
export function efectoActivo(content: Content | null | undefined, id: string, lista?: Novedad[]): boolean
export function novedadesAprobadas(content: Content | null | undefined, lista?: Novedad[]): (Novedad & { aprobada: string })[]
export function moduloEncendido(content: Content | null | undefined, key: string): boolean
export function opcionVisible(content: Content | null | undefined, id: string): boolean
export function enPausa(content: Content | null | undefined): boolean
export function publicContent(content: Content | null | undefined): Content
