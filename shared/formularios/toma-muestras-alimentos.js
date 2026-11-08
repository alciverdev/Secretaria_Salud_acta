// «ACTA DE TOMA DE MUESTRAS DE ALIMENTOS PARA CONSUMO HUMANO Y ETA» (documents/Componente Salud Ambiental/Toma de muestras Subomponente
// Alimentos/LSPC-DDS-EJE-FOR-003--ACTA DE TOMA DE MUESTRA ALIMENTOS.xlsx): carta horizontal del Laboratorio de Salud Pública, con la
// tabla de muestras (7 renglones), contramuestras, análisis solicitado, observaciones, firmas de la entidad y del propietario, y la
// recepción en el laboratorio. Código LSPC-DDS-EJE-FOR-003, versión 02 (2021-09-01).
export default {
  id: 'toma-muestras-alimentos',
  familia: 'formulario',
  grupo: 'toma-muestras',
  orden: 1,
  archivo: 'LSPC-DDS-EJE-FOR-003--ACTA DE TOMA DE MUESTRA ALIMENTOS.xlsx',
  titulo: 'ACTA DE TOMA DE MUESTRAS DE ALIMENTOS PARA CONSUMO HUMANO Y ETA',
  corto: 'Toma de muestras de alimentos',
  nombreDe: ['establecimiento'],
  secciones: [
    {
      titulo: 'Toma de la muestra',
      campos: [
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'hora', etiqueta: 'Hora', tipo: 'hora', obligatorio: true },
        { id: 'objeto', etiqueta: 'Objeto', tipo: 'opcion', opciones: ['CONTROL DE CALIDAD', 'RENOVACIÓN RS', 'OTRO'], obligatorio: true },
        { id: 'objetoOtro', etiqueta: 'Otro objeto, cuál', tipo: 'texto', obligatorio: true, si: { objeto: 'OTRO' } },
      ],
    },
    {
      titulo: 'Establecimiento',
      campos: [
        { id: 'establecimiento', etiqueta: 'Establecimiento', tipo: 'texto', obligatorio: true },
        { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
        { id: 'ciudad', etiqueta: 'Ciudad o municipio', tipo: 'municipio', obligatorio: true, depto: 'departamento' },
        { id: 'departamento', etiqueta: 'Departamento', tipo: 'texto', obligatorio: true, inicial: 'Cesar' },
        { id: 'representante', etiqueta: 'Representante legal', tipo: 'texto', obligatorio: true },
        { id: 'correo', etiqueta: 'Correo del establecimiento', tipo: 'correo', ayuda: 'Para enviarle el acta cuando la finalices; no sale en el formato.' },
      ],
    },
    {
      titulo: 'Muestras',
      campos: [
        {
          id: 'muestras',
          etiqueta: 'Muestras tomadas',
          tipo: 'tabla',
          obligatorio: true,
          filas: 7,
          columnas: [
            { id: 'orden', etiqueta: 'No. orden' },
            { id: 'unidades', etiqueta: 'No. U/M' },
            { id: 'contenido', etiqueta: 'Contenido neto g/cc por unidad' },
            { id: 'producto', etiqueta: 'Nombre del producto y marca' },
            { id: 'temperatura', etiqueta: 'T °C' },
            { id: 'envase', etiqueta: 'Tipo de envase' },
            { id: 'lote', etiqueta: 'Número de lote o fecha de vencimiento' },
            { id: 'registro', etiqueta: 'Registro sanitario' },
          ],
          ayuda: 'Convenciones: U/M = unidades por muestras del mismo lote; T = temperatura. El número de unidades por muestra depende de la norma de cada producto.',
        },
      ],
    },
    {
      titulo: 'Contramuestra, análisis y observaciones',
      campos: [
        { id: 'contramuestraOficial', etiqueta: 'Se deja contramuestra oficial', tipo: 'opcion', opciones: ['SI', 'NO'] },
        { id: 'contramuestraInteresado', etiqueta: 'Se deja contramuestra en poder del interesado', tipo: 'opcion', opciones: ['SI', 'NO'] },
        { id: 'analisis', etiqueta: 'Análisis solicitado', tipo: 'parrafo' },
        { id: 'observaciones', etiqueta: 'Observaciones', tipo: 'parrafo' },
      ],
    },
    {
      titulo: 'Recibe el laboratorio',
      campos: [
        { id: 'recibeFecha', etiqueta: 'Fecha de recibo', tipo: 'fecha' },
        { id: 'recibeHora', etiqueta: 'Hora de recibo', tipo: 'hora' },
        { id: 'recibeTemperatura', etiqueta: 'Temperatura (T)', tipo: 'texto' },
      ],
    },
  ],
  firmas: [
    { grupo: 'funcionarios', titulo: 'Por parte de la entidad de salud', cantidad: 1, campos: ['nombre', 'documento', 'cargo', 'institucion'] },
    { grupo: 'establecimiento', titulo: 'Por parte de propietario o representante legal', cantidad: 1, campos: ['nombre', 'documento', 'cargo', 'institucion'], requerida: true },
    { grupo: 'laboratorio', titulo: 'Recibe el laboratorio', cantidad: 1, campos: ['nombre'] },
  ],
}
