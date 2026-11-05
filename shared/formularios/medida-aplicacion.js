// «ACTA DE APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD» (documents/ACTA DE APLICACION DE MEDIDA SANITARIA.doc y APLICACION DE MEDIDA SANITARIA.pdf).
// Cada campo es un espacio en blanco del formato, en el mismo orden: identificación y visita, objetivos, descripción, situación,
// muestras, considerandos y lo que se resuelve. Los textos fijos (vistos, considerandos legales, resuelven) los pone el PDF.
export default {
  id: 'medida-aplicacion',
  familia: 'formulario',
  grupo: 'diligencias',
  orden: 2,
  archivo: 'ACTA DE APLICACION DE MEDIDA SANITARIA.doc',
  titulo: 'ACTA DE APLICACIÓN DE MEDIDA SANITARIA DE SEGURIDAD.',
  corto: 'Aplicación de medida sanitaria de seguridad',
  nombreDe: ['establecimiento'],
  secciones: [
    {
      titulo: 'Aplicación de medida sanitaria a',
      campos: [
        { id: 'establecimiento', etiqueta: 'Nombre del establecimiento comercial, sociedad o persona natural', tipo: 'texto', obligatorio: true },
        { id: 'correo', etiqueta: 'Correo del establecimiento', tipo: 'correo', ayuda: 'Para enviarle el acta; no sale en el formato.' },
      ],
    },
    {
      titulo: 'Datos de la visita',
      campos: [
        { id: 'ciudad', etiqueta: 'En (ciudad o municipio)', tipo: 'municipio', obligatorio: true },
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'funcionarios', etiqueta: 'Funcionarios de la Entidad Territorial de Salud (ETS) que se hicieron presentes', tipo: 'texto', obligatorio: true },
        { id: 'establecimientoVisitado', etiqueta: 'En el establecimiento', tipo: 'texto', ayuda: 'Si lo dejas vacío, se usa el nombre de arriba.' },
        { id: 'nit', etiqueta: 'NIT', tipo: 'texto' },
        { id: 'direccion', etiqueta: 'Ubicado en', tipo: 'texto', obligatorio: true },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fin', etiqueta: 'Con el fin de', tipo: 'parrafo', obligatorio: true },
        { id: 'atendido', etiqueta: 'La visita fue atendida por el señor (a)', tipo: 'texto', obligatorio: true },
        { id: 'atendidoCc', etiqueta: 'Identificado(a) con C.C. número', tipo: 'texto', obligatorio: true },
        { id: 'atendidoCcDe', etiqueta: 'De (lugar de expedición)', tipo: 'texto' },
        { id: 'atendidoCalidad', etiqueta: 'En calidad de', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Objetivos y situación encontrada',
      campos: [
        { id: 'objetivos', etiqueta: 'Objetivos', tipo: 'parrafo', obligatorio: true },
        { id: 'descripcion', etiqueta: 'Descripción física del establecimiento', tipo: 'parrafo' },
        { id: 'situacion', etiqueta: 'Situación sanitaria encontrada', tipo: 'parrafo', obligatorio: true },
        { id: 'muestras', etiqueta: 'Se hace toma de muestras', tipo: 'sino', obligatorio: true },
        { id: 'muestrasActa', etiqueta: 'Número del acta de toma de muestras', tipo: 'texto', si: { muestras: 'SI' } },
        { id: 'contramuestras', etiqueta: 'Constancia de contra muestras', tipo: 'sino' },
        { id: 'contramuestrasCargo', etiqueta: 'A cargo de', tipo: 'texto', si: { contramuestras: 'SI' } },
        { id: 'contramuestrasCalidad', etiqueta: 'En calidad de', tipo: 'texto', si: { contramuestras: 'SI' } },
      ],
    },
    {
      titulo: 'Considerandos',
      campos: [
        { id: 'delegados', etiqueta: 'Funcionarios delegados para esta visita', tipo: 'texto', obligatorio: true },
        { id: 'etsDe', etiqueta: 'De la ETS de', tipo: 'texto', inicial: 'Cesar' },
        { id: 'contratistas', etiqueta: 'Acompañados por los contratistas (profesionales o técnicos)', tipo: 'texto' },
        { id: 'actividades', etiqueta: 'Que en cumplimiento al objeto contractual desarrollan y apoyan las actividades de', tipo: 'texto' },
        { id: 'situacionConformidad', etiqueta: 'Que de conformidad con la situación sanitaria', tipo: 'parrafo', obligatorio: true },
        { id: 'encontradaEn', etiqueta: 'Encontrada en', tipo: 'texto', obligatorio: true },
        { id: 'medida', etiqueta: 'Se hace necesario aplicar la Medida Sanitaria de Seguridad consistente en', tipo: 'texto', obligatorio: true },
        { id: 'porque', etiqueta: 'Por', tipo: 'parrafo', obligatorio: true, ayuda: 'Las razones de la medida.' },
        { id: 'conceptuan', etiqueta: 'Funcionarios / contratistas que conceptúan favorablemente sobre la viabilidad de aplicar la medida', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Resuelven',
      campos: [
        { id: 'primero', etiqueta: 'PRIMERO. Aplicar la medida sanitaria de seguridad consistente en', tipo: 'parrafo', ayuda: 'Si lo dejas vacío, se usa la medida de los considerandos.' },
      ],
    },
  ],
  firmas: [
    { grupo: 'funcionarios', titulo: 'Funcionarios / Contratistas (profesionales o técnicos)', cantidad: 2, campos: ['nombre', 'documento', 'cargo'] },
    { grupo: 'establecimiento', titulo: 'Quienes atienden la diligencia', cantidad: 2, campos: ['nombre', 'documento', 'cargo'], requerida: true },
  ],
}
