// Los 25 municipios del Cesar con su código DIVIPOLA (DANE). Departamento: 20.
export const MUNICIPIOS_CESAR = [
  { nombre: 'Valledupar', codigo: '20001' },
  { nombre: 'Aguachica', codigo: '20011' },
  { nombre: 'Agustín Codazzi', codigo: '20013' },
  { nombre: 'Astrea', codigo: '20032' },
  { nombre: 'Becerril', codigo: '20045' },
  { nombre: 'Bosconia', codigo: '20060' },
  { nombre: 'Chimichagua', codigo: '20175' },
  { nombre: 'Chiriguaná', codigo: '20178' },
  { nombre: 'Curumaní', codigo: '20228' },
  { nombre: 'El Copey', codigo: '20238' },
  { nombre: 'El Paso', codigo: '20250' },
  { nombre: 'Gamarra', codigo: '20295' },
  { nombre: 'González', codigo: '20310' },
  { nombre: 'La Gloria', codigo: '20383' },
  { nombre: 'La Jagua de Ibirico', codigo: '20400' },
  { nombre: 'La Paz', codigo: '20621' },
  { nombre: 'Manaure Balcón del Cesar', codigo: '20443' },
  { nombre: 'Pailitas', codigo: '20517' },
  { nombre: 'Pelaya', codigo: '20550' },
  { nombre: 'Pueblo Bello', codigo: '20570' },
  { nombre: 'Río de Oro', codigo: '20614' },
  { nombre: 'San Alberto', codigo: '20710' },
  { nombre: 'San Diego', codigo: '20750' },
  { nombre: 'San Martín', codigo: '20770' },
  { nombre: 'Tamalameque', codigo: '20787' },
]
export const NOMBRES_MUNICIPIOS = MUNICIPIOS_CESAR.map((m) => m.nombre)
export const CODIGO_CESAR = '20'
const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
/** ¿Es el Cesar? (para saber si el municipio se elige de la lista o se escribe) */
export const esCesar = (depto) => !String(depto ?? '').trim() || sinTildes(depto) === 'cesar'
export const municipioCesar = (nombre) => MUNICIPIOS_CESAR.find((m) => sinTildes(m.nombre) === sinTildes(nombre)) ?? null

/** Centro aproximado de cada cabecera municipal (para sugerir el municipio desde el GPS; la persona lo puede cambiar). */
export const CENTROS_MUNICIPIOS = {
  Valledupar: [10.4631, -73.2532], Aguachica: [8.3084, -73.6166], 'Agustín Codazzi': [10.0367, -73.2356], Astrea: [9.4983, -73.9756],
  Becerril: [9.7042, -73.2789], Bosconia: [9.9761, -73.8903], Chimichagua: [9.2578, -73.8128], Chiriguaná: [9.3624, -73.6005],
  Curumaní: [9.1997, -73.5426], 'El Copey': [10.1503, -73.9614], 'El Paso': [9.6622, -73.7465], Gamarra: [8.3242, -73.7397],
  González: [8.3897, -73.3797], 'La Gloria': [8.6189, -73.8028], 'La Jagua de Ibirico': [9.5622, -73.3342], 'La Paz': [10.387, -73.1708],
  'Manaure Balcón del Cesar': [10.391, -73.0294], Pailitas: [8.9567, -73.6247], Pelaya: [8.6886, -73.6661], 'Pueblo Bello': [10.417, -73.5867],
  'Río de Oro': [8.2917, -73.3864], 'San Alberto': [7.7608, -73.3925], 'San Diego': [10.3359, -73.1817], 'San Martín': [7.9997, -73.5114],
  Tamalameque: [8.8617, -73.8125],
}
/** El municipio del Cesar más cercano a ese punto (null si queda lejos del departamento, a más de ~60 km de toda cabecera). */
export function municipioCercano(lat, lng) {
  let mejor = null
  let dist = Infinity
  for (const [nombre, [la, lo]] of Object.entries(CENTROS_MUNICIPIOS)) {
    const d = Math.hypot(lat - la, (lng - lo) * Math.cos((lat * Math.PI) / 180))
    if (d < dist) [mejor, dist] = [nombre, d]
  }
  return dist < 0.55 ? mejor : null
}
