// «ACTA DE VISITA – DILIGENCIA DE INSPECCIÓN, VIGILANCIA Y CONTROL» (documents/ACTA DE DILIGENCIA IVC.docx / .pdf).
// Los campos siguen el orden del párrafo inicial y de las secciones del formato original.
export default {
  id: 'diligencia-ivc',
  familia: 'diligencia',
  archivo: 'ACTA DE DILIGENCIA IVC.docx',
  titulo: 'ACTA DE VISITA – DILIGENCIA DE INSPECCIÓN, VIGILANCIA Y CONTROL',
  corto: 'Diligencia de IVC',
  secciones: [
    {
      titulo: 'Datos de la visita',
      campos: [
        { id: 'ciudad', etiqueta: 'Ciudad o municipio', tipo: 'texto', obligatorio: true },
        { id: 'fecha', etiqueta: 'Fecha de la visita', tipo: 'fecha', obligatorio: true },
        { id: 'funcionarios', etiqueta: 'Funcionarios que se hicieron presentes', tipo: 'texto', obligatorio: true, ayuda: 'Nombres de los funcionarios, separados por coma.' },
        { id: 'entidad', etiqueta: 'De (entidad)', tipo: 'texto', obligatorio: true, inicial: 'Secretaría de Salud Departamental del Cesar' },
      ],
    },
    {
      titulo: 'Establecimiento',
      campos: [
        { id: 'establecimiento', etiqueta: 'Establecimiento denominado', tipo: 'texto', obligatorio: true },
        { id: 'direccion', etiqueta: 'Ubicado en la (dirección)', tipo: 'texto', obligatorio: true },
        { id: 'nit', etiqueta: 'NIT', tipo: 'texto' },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'texto' },
        { id: 'correo', etiqueta: 'Fax o correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía el acta cuando la finalices.' },
        { id: 'fin', etiqueta: 'Con el fin de', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Quién atendió la visita',
      campos: [
        { id: 'atendido', etiqueta: 'La visita fue atendida por', tipo: 'texto', obligatorio: true },
        { id: 'atendidoCc', etiqueta: 'Identificado con C.C.', tipo: 'texto', obligatorio: true },
        { id: 'atendidoCalidad', etiqueta: 'En calidad de', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Contenido',
      campos: [
        { id: 'objetivo', etiqueta: 'Objetivo de la visita', tipo: 'parrafo', obligatorio: true },
        { id: 'antecedentes', etiqueta: 'Antecedentes', tipo: 'sino', obligatorio: true },
        { id: 'antecedentesTexto', etiqueta: 'Antecedentes (detalle)', tipo: 'parrafo' },
        { id: 'desarrollo', etiqueta: 'Desarrollo de la visita (descripción de la situación encontrada)', tipo: 'parrafo', obligatorio: true },
        { id: 'observaciones', etiqueta: 'Observaciones', tipo: 'parrafo' },
      ],
    },
  ],
  // firmas: «Por la Entidad Territorial» (dos) y «Responsable del establecimiento» (dos), con firma, nombre, documento de identidad y cargo
  firmas: { funcionarios: 2, establecimiento: 2, institucion: false },
}
