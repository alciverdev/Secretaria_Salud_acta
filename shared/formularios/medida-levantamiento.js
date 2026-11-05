// «ACTA DE LEVANTAMIENTO DE MEDIDA SANITARIA DE SEGURIDAD» (documents/ACTA LEVANTAMIENTO DE MEDIDA SANITARIA.docx / .pdf).
export default {
  id: 'medida-levantamiento',
  familia: 'formulario',
  grupo: 'diligencias',
  orden: 3,
  archivo: 'ACTA LEVANTAMIENTO DE MEDIDA SANITARIA.docx',
  titulo: 'ACTA DE LEVANTAMIENTO DE MEDIDA SANITARIA DESEGURIDAD.',
  corto: 'Levantamiento de medida sanitaria',
  nombreDe: ['razonSocial'],
  secciones: [
    {
      titulo: 'Datos de la visita',
      campos: [
        { id: 'ciudad', etiqueta: 'En (ciudad o municipio)', tipo: 'municipio', obligatorio: true },
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'funcionarios', etiqueta: 'Funcionarios de la Entidad Territorial de Salud (ETS)', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Establecimiento',
      campos: [
        { id: 'razonSocial', etiqueta: 'Razón social y/o nombre comercial', tipo: 'texto', obligatorio: true },
        { id: 'actividad', etiqueta: 'Actividad', tipo: 'texto' },
        { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'representante', etiqueta: 'Representante legal', tipo: 'texto' },
        { id: 'correo', etiqueta: 'Correo del establecimiento', tipo: 'correo', ayuda: 'Para enviarle el acta; no sale en el formato.' },
      ],
    },
    {
      titulo: 'Levantamiento',
      campos: [
        { id: 'medida', etiqueta: 'Medida sanitaria de seguridad consistente en', tipo: 'texto', obligatorio: true },
        { id: 'denominado', etiqueta: 'Impuesta al establecimiento (o producto) denominado', tipo: 'texto', obligatorio: true },
        { id: 'actaAplicacion', etiqueta: 'Según acta de Aplicación de Medida Sanitaria Nro.', tipo: 'texto', obligatorio: true, sugerir: 'medida-aplicacion' },
        { id: 'actaAplicacionFecha', etiqueta: 'De fecha', tipo: 'fecha', obligatorio: true },
        { id: 'motivo', etiqueta: 'Se procede al levantamiento de la Medida Sanitaria, motivado en', tipo: 'parrafo', obligatorio: true },
        { id: 'normatividad', etiqueta: 'Especialmente la normatividad', tipo: 'texto', ayuda: 'Expedida por el Ministerio de Salud y Protección Social.' },
      ],
    },
  ],
  firmas: [
    { grupo: 'funcionarios', titulo: 'Para constancia firman los funcionarios que realizaron la presente diligencia', cantidad: 2, campos: ['nombre', 'documento', 'cargo'] },
    { grupo: 'establecimiento', titulo: 'Responsable o propietario del establecimiento', cantidad: 1, campos: ['nombre', 'documento', 'cargo'], requerida: true },
    { grupo: 'testigos', titulo: 'Testigo', cantidad: 1, campos: ['nombre', 'documento', 'cargo'] },
  ],
}
