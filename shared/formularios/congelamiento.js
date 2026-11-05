// «FORMATO ANEXO ACTA DE CONGELAMIENTO» (documents/18 Formato Anexo de Acta de Congelamiento MSS ETS.pdf): carta horizontal,
// tabla de productos (8 en el formato, con su motivo), peso total y responsable de guardarlos.
export default {
  id: 'congelamiento',
  familia: 'formulario',
  grupo: 'diligencias',
  orden: 4,
  archivo: '18 Formato Anexo de Acta de Congelamiento MSS ETS.pdf',
  titulo: 'FORMATO ANEXO ACTA DE CONGELAMIENTO.',
  corto: 'Anexo acta de congelamiento',
  nombreDe: ['establecimiento'],
  secciones: [
    {
      titulo: 'Datos',
      campos: [
        { id: 'actaAplicacion', etiqueta: 'Acta de aplicación de medida sanitaria de seguridad Nro.', tipo: 'texto', obligatorio: true, sugerir: 'medida-aplicacion' },
        { id: 'establecimiento', etiqueta: 'Nombre del establecimiento', tipo: 'texto', obligatorio: true },
        { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'correo', etiqueta: 'Correo del establecimiento', tipo: 'correo', ayuda: 'Para enviarle el anexo; no sale en el formato.' },
      ],
    },
    {
      titulo: 'Productos congelados',
      campos: [
        {
          id: 'productos',
          etiqueta: 'Productos',
          tipo: 'tabla',
          obligatorio: true,
          filas: 8,
          columnas: [
            { id: 'nombre', etiqueta: 'Nombre (Producto)' },
            { id: 'presentacion', etiqueta: 'Presentación Comercial' },
            { id: 'vencimiento', etiqueta: 'Fecha de Vencimiento', tipo: 'fecha' },
            { id: 'lote', etiqueta: 'Lote' },
            { id: 'registro', etiqueta: 'RS/ PS /NS' },
            { id: 'fabricante', etiqueta: 'Fabricante' },
            { id: 'distribuidor', etiqueta: 'Distribuidor' },
            { id: 'cantidad', etiqueta: 'Cantidad' },
            { id: 'motivo', etiqueta: 'Motivo', ancho: 'completo' },
          ],
          ayuda: 'Si los productos no vienen de fábricas de alimentos, llena solo nombre, cantidad y motivo o causal de destrucción.',
        },
        { id: 'pesoTotal', etiqueta: 'Peso total del congelamiento', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Responsable',
      campos: [
        { id: 'responsable', etiqueta: 'Los productos se guardan bajo la absoluta responsabilidad de', tipo: 'texto', obligatorio: true },
        { id: 'responsableCalidad', etiqueta: 'En calidad de', tipo: 'texto', obligatorio: true },
      ],
    },
  ],
  firmas: [
    { grupo: 'funcionarios', titulo: 'Por la entidad territorial de salud', cantidad: 1, campos: ['nombre'] },
    { grupo: 'establecimiento', titulo: 'Se notifica por', cantidad: 1, campos: ['nombre'], requerida: true },
  ],
}
