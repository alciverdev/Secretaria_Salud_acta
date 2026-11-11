// Catálogo de formularios: los 22 formatos de documents/, cada uno revisado contra su original.
//   · inspeccion: las 12 actas de inspección sanitaria con enfoque de riesgo (generadas de los Excel)
//   · formulario: diligencia IVC, medida sanitaria (aplicación y levantamiento), anexo de congelamiento, capacitación y fichas de inscripción
import capacitacion from './capacitacion.js'
import congelamiento from './congelamiento.js'
import diligenciaIvc from './diligencia-ivc.js'
import { fichaEstablecimientos, fichaExpendioCarne, fichaLeche, fichaVehiculosAlimentos, fichaVehiculosCarne } from './fichas.js'
import { IDENTIFICACION, calificar, camposIdentificacion } from './inspeccion-comun.js'
import almacenamiento from './inspeccion-almacenamiento.js'
import almacenamientoTemporal from './inspeccion-almacenamiento-temporal.js'
import bebidas from './inspeccion-bebidas.js'
import ensamble from './inspeccion-ensamble.js'
import expendio from './inspeccion-expendio.js'
import expendioCarne from './inspeccion-expendio-carne.js'
import grandesSuperficies from './inspeccion-grandes-superficies.js'
import plazas from './inspeccion-plazas.js'
import preparacion from './inspeccion-preparacion.js'
import vehiculosAlimentos from './inspeccion-vehiculos-alimentos.js'
import vehiculosCarne from './inspeccion-vehiculos-carne.js'
import viaPublica from './inspeccion-via-publica.js'
import medidaAplicacion from './medida-aplicacion.js'
import medidaLevantamiento from './medida-levantamiento.js'
import actaGeneral from './inspeccion-general.js'
import viviendaTransitoria from './inspeccion-vivienda.js'
import tomaMuestrasAlimentos from './toma-muestras-alimentos.js'

const INSPECCIONES = [preparacion, expendio, grandesSuperficies, plazas, ensamble, almacenamiento, expendioCarne, bebidas, viaPublica, almacenamientoTemporal, vehiculosCarne, vehiculosAlimentos].map(
  (d) => ({ ...d, grupo: 'inspeccion' }),
)

export const FORMULARIOS = [
  ...INSPECCIONES,
  diligenciaIvc,
  medidaAplicacion,
  medidaLevantamiento,
  congelamiento,
  capacitacion,
  fichaEstablecimientos,
  fichaVehiculosAlimentos,
  fichaVehiculosCarne,
  fichaLeche,
  fichaExpendioCarne,
]
/** Grupos en que se muestran los formatos al crear un documento. */
export const GRUPOS = [
  { id: 'inspeccion', titulo: 'Actas de inspección sanitaria con enfoque de riesgo' },
  { id: 'diligencias', titulo: 'Diligencias y medidas sanitarias' },
  { id: 'capacitacion', titulo: 'Capacitación' },
  { id: 'fichas', titulo: 'Fichas de inscripción sanitaria' },
]
/**
 * «Actas de Salud Ambiental» (novedad actas-salud-ambiental): el acta general de IVC (para todos los subcomponentes) y la de
 * vivienda transitoria (Respel), de documents/Componente Salud Ambiental. Van aparte de los 22 aprobados y solo se ofrecen con la novedad.
 */
export const FORMATOS_AMBIENTAL = [actaGeneral, viviendaTransitoria]
export const GRUPO_AMBIENTAL = { id: 'salud-ambiental', titulo: 'Salud ambiental' }
/** «Toma de muestras de alimentos» (novedad acta-toma-muestras-alimentos): el acta del Laboratorio de Salud Pública; aparte de los demás y solo con la novedad. */
export const FORMATOS_MUESTRAS = [tomaMuestrasAlimentos]
export const GRUPO_MUESTRAS = { id: 'toma-muestras', titulo: 'Toma de muestras' }
export const formulario = (id) => FORMULARIOS.find((f) => f.id === id) ?? FORMATOS_AMBIENTAL.find((f) => f.id === id) ?? FORMATOS_MUESTRAS.find((f) => f.id === id) ?? null
export { calificar, camposIdentificacion, IDENTIFICACION }

/** Número del acta: SSD-SIGLA-AÑO-# (el consecutivo con al menos dos cifras). */
export const numeroActa = (sigla, anio, n) => `SSD-${sigla}-${anio}-${String(n).padStart(2, '0')}`
export const SIGLA_OK = /^[A-Z0-9]{1,8}$/

/** Quiénes firman cada formato (grupo de datos.firmas, título, cuántos, qué datos de cada uno; requerida = la primera persona debe firmar). */
export function firmasDe(def) {
  if (def.familia === 'inspeccion') {
    const t = def.firmasEstablecimiento?.titulo ?? 'POR PARTE DEL ESTABLECIMIENTO'
    return [
      { grupo: 'funcionarios', titulo: 'Por parte de los funcionarios que realizan la visita', cantidad: 2, campos: ['nombre', 'documento', 'cargo', 'institucion'] },
      {
        grupo: 'establecimiento',
        titulo: t.charAt(0) + t.slice(1).toLowerCase().replace('vehículo', 'vehículo'),
        cantidad: 2,
        campos: def.firmasEstablecimiento?.institucion ? ['nombre', 'documento', 'cargo', 'institucion'] : ['nombre', 'documento', 'cargo'],
        requerida: true,
      },
    ]
  }
  return def.firmas ?? []
}

/**
 * El nombre del establecimiento (o de quien corresponda) para mostrar en la lista y en el correo.
 * NOVEDAD:actas-datos-validados — `tolerante`: un dato mal tipado (un objeto en vez de texto) cuenta como vacío en vez de lanzar un error.
 */
export function nombreDe(def, datos = {}, tolerante = false) {
  const campos = def?.nombreDe ?? ['nombreComercial', 'nombre', 'establecimiento', 'razonSocial', 'propietario', 'placa']
  const dato = (c) => {
    const v = datos[c]
    if (!tolerante) return v
    return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : ''
  }
  for (const c of campos) if (String(dato(c) ?? '').trim()) return String(dato(c)).trim()
  for (const c of ['nombreComercial', 'establecimiento', 'razonSocial', 'nombre', 'propietario', 'placa']) if (String(dato(c) ?? '').trim()) return String(dato(c)).trim()
  return ''
}

const vacio = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '')
/** ¿Se ve el campo? (los que dependen de otro: «Cuál» cuando se eligió «Otro», etc.) */
export const visible = (c, datos = {}) => !c.si || Object.entries(c.si).every(([k, v]) => (Array.isArray(datos[k]) ? datos[k].includes(v) : datos[k] === v))
/** Filas de una tabla que tienen algo escrito. */
export const filasLlenas = (v) => (Array.isArray(v) ? v.filter((f) => f && Object.values(f).some((x) => !vacio(x))) : [])

/**
 * Lo que falta para poder finalizar (campos obligatorios, ítems sin calificar, firmas).
 * opciones.hallazgosObligatorios («Ajustes a las actas»): el hallazgo es obligatorio cuando el aspecto queda Inaceptable o Aceptable con requerimiento.
 */
export function faltantes(def, datos = {}, opciones = {}) {
  const f = []
  if (def.familia === 'inspeccion') {
    if (vacio(datos.ciudad)) f.push('Ciudad')
    if (vacio(datos.fecha)) f.push('Fecha')
    if (def.tipo && !def.tipo.libre && vacio(datos.tipo)) f.push('Tipo de establecimiento')
    if (datos.tipo === 'Otro' && vacio(datos.tipoCual)) f.push('Cuál tipo de establecimiento')
    for (const c of camposIdentificacion(def)) if (c.obligatorio && visible(c, datos) && vacio(datos[c.id])) f.push(c.etiqueta)
    if (vacio(datos.motivo)) f.push('Motivo de la visita')
    const r = calificar(def, datos.respuestas)
    if (r.sinCalificar) f.push(`${r.sinCalificar} aspecto(s) sin calificar`)
    for (const b of def.bloques)
      for (const it of b.items) {
        const x = datos.respuestas?.[it.codigo]
        if (x?.cal === 'NA' && !it.na) f.push(`El aspecto ${it.codigo} no tiene «No aplica» en el formato`)
        if (x?.cal === 'NA' && vacio(x.hallazgos)) f.push(`Justificar el «No aplica» en ${it.codigo}`)
        if (opciones.hallazgosObligatorios && (x?.cal === 'I' || x?.cal === 'AR') && vacio(x.hallazgos)) f.push(`Hallazgo del aspecto ${it.codigo}`)
      }
    if (vacio(datos.medida)) f.push('Aplicación de medida sanitaria (Sí / No)')
  } else {
    for (const s of def.secciones ?? [])
      for (const c of s.campos) {
        if (!c.obligatorio || !visible(c, datos)) continue
        if (c.tipo === 'tabla' ? filasLlenas(datos[c.id]).length === 0 : vacio(datos[c.id])) f.push(c.etiqueta)
      }
    for (const g of def.alMenosUno ?? []) if (g.campos.every((k) => vacio(datos[k]))) f.push(g.etiqueta)
  }
  for (const g of firmasDe(def)) {
    if (!g.requerida) continue
    const p = datos.firmas?.[g.grupo]?.[0]
    if (!p?.firma) f.push(`Firma: ${g.titulo}`)
    if (!p?.nombre) f.push(`Nombre de quien firma: ${g.titulo}`)
  }
  return f
}
