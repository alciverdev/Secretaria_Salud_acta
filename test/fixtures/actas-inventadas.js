import fs from 'node:fs'
import { MOTIVOS } from '../../shared/formularios/inspeccion-comun.js'
import { camposIdentificacion, firmasDe } from '../../shared/formularios/index.js'

// Datos inventados para llenar CUALQUIER formato de shared/formularios (ningún dato real).

export const FIRMA = 'data:image/png;base64,' + fs.readFileSync(new URL('../../public/favicon.png', import.meta.url)).toString('base64')
const DIA = '2026-11-05'

function valor(c) {
  if (c.tipo === 'fecha') return DIA
  if (c.tipo === 'hora') return '14:30'
  if (c.tipo === 'correo') return 'persona@ejemplo.com'
  if (c.tipo === 'municipio') return 'Valledupar'
  if (c.tipo === 'casillas') return (c.opciones ?? []).slice(0, 2)
  if (c.opciones?.length) return c.opciones[0]
  if (c.tipo === 'numero') return '12'
  if (c.tipo === 'tabla') return [Object.fromEntries((c.columnas ?? []).map((k) => [k.id, String(valor(k))]))]
  return 'PRUEBA UNO'
}

const persona = (campos, i) => ({ ...Object.fromEntries(campos.map((k) => [k, k === 'documento' ? `100000000${i + 1}` : k === 'correo' ? 'persona@ejemplo.com' : `PRUEBA ${k.toUpperCase()}`])), nombre: i ? 'PRUEBA DOS' : 'PRUEBA UNO', firma: FIRMA })

export function datosInventados(def) {
  const d = { ciudad: 'Valledupar', fecha: DIA, correo: 'persona@ejemplo.com', firmas: {} }
  for (const g of firmasDe(def)) d.firmas[g.grupo] = Array.from({ length: Math.min(g.cantidad ?? 1, 2) }, (_, i) => persona(g.campos ?? ['nombre'], i))
  if (def.familia === 'inspeccion') {
    for (const c of camposIdentificacion(def)) d[c.id] = valor(c)
    d.hora = '14:30'
    d.tipo = def.tipo?.filas?.flat?.()[0] ?? 'PRUEBA'
    d.motivo = MOTIVOS[0]
    d.respuestas = {}
    let n = 0
    for (const b of def.bloques) for (const it of b.items) d.respuestas[it.codigo] = n++ % 3 === 0 ? { cal: 'AR', hallazgos: 'Hallazgo de prueba' } : { cal: 'A' }
    d.medida = 'NO'
    d.obsAutoridad = 'Observación de prueba.'
  }
  for (const s of def.secciones ?? []) for (const c of s.campos) d[c.id] = valor(c)
  return d
}
