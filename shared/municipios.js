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
