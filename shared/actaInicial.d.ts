import type { Formulario } from './formularios/index.js'

export const ENTIDAD: string
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Datos = { [k: string]: any }
export function datosIniciales(def: Formulario, yo: { nombre: string; documento: string; cargo: string; institucion: string; correo: string; calidad: string }): Datos
export function ponerMunicipio(def: Formulario, datos: Datos, municipio: string | null | undefined): Datos
