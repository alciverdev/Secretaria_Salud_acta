// «ACTA DE INTERVENCIÓN DE JORNADAS DE CAPACITACIÓN» (documents/ACTA DE CAPACITACION HIGIENE Y MANIPULACION DE ALIMENTOS ... .docx):
// fecha, lugar, componente, tipo de actividad, intervinientes, objetivo, asistencia, temas, desarrollo, intervenciones, anexos y
// las firmas de los funcionarios de la Secretaría (cinco en el formato).
export const COMPONENTES = ['CALIDAD DE AGUA Y SANEAMIENTO BÁSICO', 'ENTORNOS SALUDABLES', 'SUSTANCIAS QUÍMICAS Y PLAGUICIDAS', 'INOCUIDAD Y CALIDAD DE LOS ALIMENTOS', 'RESIDUOS PELIGROSOS', 'CAMBIO CLIMÁTICO']
export const ACTIVIDADES = ['ASESORIAS', 'ENTREGA DE MATERIAL', 'TOMA DE MUESTRAS', 'DECOMISO', 'VISITAS DE I.V.C', 'OTROS CUAL?']

export default {
  id: 'capacitacion',
  familia: 'formulario',
  grupo: 'capacitacion',
  orden: 1,
  archivo: 'ACTA DE CAPACITACION HIGIENE Y MANIPULACION DE ALIMENTOS JULIO   11 JULIO 2024.docx',
  titulo: 'ACTA DE INTERVENCION DE JORNADAS DE CAPACITACION',
  corto: 'Intervención de jornadas de capacitación',
  nombreDe: ['lugar'],
  secciones: [
    {
      titulo: 'Jornada',
      campos: [
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'municipio', etiqueta: 'Municipio', tipo: 'municipio', obligatorio: true },
        { id: 'lugar', etiqueta: 'Lugar', tipo: 'texto', obligatorio: true },
        { id: 'hora', etiqueta: 'Hora', tipo: 'hora', obligatorio: true },
        { id: 'modalidad', etiqueta: 'Modalidad', tipo: 'opcion', opciones: ['PRESENCIAL', 'VIRTUAL'], obligatorio: true },
        { id: 'correo', etiqueta: 'Correo para enviar el acta', tipo: 'correo', ayuda: 'Por ejemplo, el de la institución capacitada; no sale en el formato.' },
      ],
    },
    {
      titulo: 'Componente y actividad',
      campos: [
        { id: 'componentes', etiqueta: 'Componente', tipo: 'casillas', opciones: COMPONENTES, obligatorio: true },
        { id: 'actividades', etiqueta: 'Tipo de actividad', tipo: 'casillas', opciones: ACTIVIDADES, obligatorio: true },
        { id: 'actividadOtra', etiqueta: 'Otra actividad, cuál', tipo: 'texto', si: { actividades: 'OTROS CUAL?' }, inicial: 'JORNADA DE CAPACITACION' },
      ],
    },
    {
      titulo: 'Intervinientes',
      campos: [
        {
          id: 'intervinientes',
          etiqueta: 'Intervinientes',
          tipo: 'tabla',
          obligatorio: true,
          filas: 4,
          columnas: [
            { id: 'nombre', etiqueta: 'Nombre y apellido' },
            { id: 'institucion', etiqueta: 'Institución o entidad' },
            { id: 'cargo', etiqueta: 'Cargo' },
          ],
        },
      ],
    },
    {
      titulo: 'Objetivo y asistencia',
      campos: [
        { id: 'objetivo', etiqueta: 'Objetivo', tipo: 'parrafo', obligatorio: true },
        { id: 'asistencia', etiqueta: 'Asistencia (quiénes asistieron)', tipo: 'tabla', filas: 6, columnas: [{ id: 'texto', etiqueta: 'Asistentes' }] },
        { id: 'total', etiqueta: 'Total de personas capacitadas', tipo: 'numero', obligatorio: true },
      ],
    },
    {
      titulo: 'Temas y desarrollo',
      campos: [
        { id: 'temas', etiqueta: 'Temas tratados', tipo: 'tabla', obligatorio: true, filas: 8, columnas: [{ id: 'texto', etiqueta: 'Tema' }] },
        { id: 'desarrollo', etiqueta: 'Desarrollo de la jornada', tipo: 'parrafo', obligatorio: true },
        { id: 'intervenciones', etiqueta: 'Intervenciones', tipo: 'tabla', filas: 4, columnas: [{ id: 'texto', etiqueta: 'Intervención' }] },
        { id: 'anexos', etiqueta: 'Anexos', tipo: 'texto', inicial: 'Listado de asistencia y evidencias fotográficas.' },
      ],
    },
  ],
  firmas: [{ grupo: 'funcionarios', titulo: 'Funcionario Secretaria Salud Dptal', cantidad: 5, campos: ['nombre', 'cargo', 'correo', 'telefono'] }],
}
