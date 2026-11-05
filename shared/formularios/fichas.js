// FICHAS DE INSCRIPCIÓN SANITARIA (documents/FICHAS DE INSCRIPCIONES(VEHICULOS DE ALIMENTOS Y ESTABLECIMIENTOS).xls — igual a
// «Fichas Inscripcion V1 2017.xlsx» — y FICHA DE INSCRIPCION DE VEHICULOS DE CARNE.xls). Las de leche cruda y expendio de carne están
// en el Excel como imágenes de los formatos del Ministerio (Resolución 3753 de 2013); se llenan igual.
// El número del documento (SSD-…) va en «Número de inscripción» cuando ese espacio se deja vacío.

const DEPTO = { inicial: 'Cesar' }
const ETS = 'Secretaría de Salud Departamental del Cesar'
const OBS = (quien) => ({
  titulo: 'Observaciones',
  campos: [
    { id: 'observacionesAutoridad', etiqueta: 'Por parte de la autoridad sanitaria cuando se recibe el formulario', tipo: 'parrafo' },
    { id: 'observacionesResponsable', etiqueta: `Por parte del responsable ${quien}`, tipo: 'parrafo' },
  ],
})
const INSCRIPCION = (conNumero = true, etiquetaDepto = 'Departamento', etiquetaMpio = 'Municipio') => ({
  titulo: 'Inscripción',
  campos: [
    { id: 'departamento', etiqueta: etiquetaDepto, tipo: 'texto', obligatorio: true, ...DEPTO },
    { id: 'municipio', etiqueta: etiquetaMpio, tipo: 'municipio', obligatorio: true, depto: 'departamento', divipola: 'codigoMunicipio' },
    { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
    { id: 'codigoDepartamento', etiqueta: 'Código DIVIPOLA departamento', tipo: 'texto', inicial: '20' },
    { id: 'codigoMunicipio', etiqueta: 'Código DIVIPOLA municipio', tipo: 'texto' },
    ...(conNumero ? [{ id: 'inscripcion', etiqueta: 'Número de inscripción', tipo: 'texto', ayuda: 'Si lo dejas vacío, va el número del documento.' }] : []),
  ],
})

/** Actividades de la ficha de establecimientos, por grupo (como en el cuadro del formato). */
export const ACTIVIDADES_FICHA = [
  ['Preparación Alimentos', ['Restaurante', 'Cafetería', 'Panadería y/o Pastelería', 'Jugos, Frutería y/o Heladería', 'Comidas Rápidas']],
  ['Comedores', ['Programas Sociales del Estado', 'Comedores Carcelarios o Penitenciarios (USPEC)']],
  ['Expendio Alimentos', ['Expendio', 'Productos de la Pesca']],
  ['Grandes Superficies', ['Hipermercado / Supermercado']],
  ['Ensamble Alimentos', ['Ensamble Menú', 'Ensamble Refrigerio']],
  ['Almacenamiento', ['Almacenamiento a Temperatura Ambiente', 'Dador de Frío']],
  ['Venta en Vía Pública', ['Puesto Fijo o Estacionario', 'Puesto Móvil o Ambulante', 'Estacionario con Preparación de Alimentos', 'Ambulante con Preparación de Alimentos']],
  ['Expendio Bebidas Alcohólicas', ['Expendio Bebidas Alcohólicas']],
  ['Plazas de Mercado', ['Plaza de Mercado', 'Central de Abasto']],
]

export const fichaEstablecimientos = {
  id: 'ficha-establecimientos',
  familia: 'formulario',
  grupo: 'fichas',
  orden: 1,
  archivo: 'FICHAS DE INSCRIPCIONES(VEHICULOS DE ALIMENTOS Y ESTABLECIMIENTOS).xls · hoja INSCRIPCIÓN ESTABLECIMIENTOS',
  titulo: 'FORMULARIO DE INSCRIPCIÓN SANITARIA PARA SUJETOS  O ESTABLECIMIENTOS CON ACTIVIDADES DE ALMACENAMIENTO, EXPENDIO, PREPARACIÓN Y CONSUMO DE ALIMENTOS Y BEBIDAS',
  corto: 'Ficha de inscripción de establecimientos',
  nombreDe: ['nombreComercial', 'nombreEstablecimiento', 'razonSocial'],
  alMenosUno: [{ campos: ['razonSocial', 'nombreComercial', 'nombreEstablecimiento'], etiqueta: 'Razón social o nombre del establecimiento' }],
  secciones: [
    INSCRIPCION(true),
    {
      titulo: 'Persona jurídica',
      campos: [
        { id: 'razonSocial', etiqueta: 'Razón social', tipo: 'texto' },
        { id: 'nombreComercial', etiqueta: 'Nombre comercial', tipo: 'texto' },
        { id: 'nit', etiqueta: 'NIT (número de identificación tributaria)', tipo: 'texto' },
      ],
    },
    {
      titulo: 'Persona natural',
      campos: [
        { id: 'nombreEstablecimiento', etiqueta: 'Nombre del establecimiento de comercio', tipo: 'texto' },
        { id: 'propietario', etiqueta: 'Nombre del propietario del establecimiento', tipo: 'texto' },
        { id: 'docTipo', etiqueta: 'Tipo de documento', tipo: 'opcion', opciones: ['C.C.', 'C.E'] },
        { id: 'documento', etiqueta: 'Número de documento', tipo: 'texto' },
      ],
    },
    {
      titulo: 'Ubicación y contacto',
      campos: [
        { id: 'direccion', etiqueta: 'Dirección / ubicación del establecimiento', tipo: 'texto', obligatorio: true },
        { id: 'area', etiqueta: 'Área', tipo: 'opcion', opciones: ['Rural', 'Urbano'] },
        { id: 'barrio', etiqueta: 'Barrio', tipo: 'texto' },
        { id: 'vereda', etiqueta: 'Vereda', tipo: 'texto' },
        { id: 'zona', etiqueta: 'Ubicación', tipo: 'opcion', opciones: ['Comuna', 'Localidad', 'Sector', 'Corregimiento', 'Caserío', 'UPZ', 'Otro'] },
        { id: 'zonaCual', etiqueta: 'Cuál', tipo: 'texto', si: { zona: 'Otro' } },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
        { id: 'celular', etiqueta: 'Celular', tipo: 'telefono' },
        { id: 'correo', etiqueta: 'Correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía la ficha cuando la finalices.' },
        { id: 'notificacionFisica', etiqueta: 'Dirección de notificación física', tipo: 'texto', obligatorio: true },
        { id: 'notificacionElectronica', etiqueta: 'Dirección de notificación electrónica', tipo: 'texto' },
        { id: 'autorizaElectronica', etiqueta: '¿Autoriza la notificación electrónica?', tipo: 'sino' },
        { id: 'municipioNotificacion', etiqueta: 'Municipio de dirección de notificación', tipo: 'municipio', obligatorio: true, depto: 'departamentoNotificacion' },
        { id: 'departamentoNotificacion', etiqueta: 'Departamento de dirección de notificación', tipo: 'texto', obligatorio: true, ...DEPTO },
      ],
    },
    {
      titulo: 'Actividades del establecimiento',
      campos: [{ id: 'actividades', etiqueta: 'Seleccione las actividades que se desarrollan en el establecimiento o sujeto', tipo: 'casillas', obligatorio: true, grupos: ACTIVIDADES_FICHA, opciones: ACTIVIDADES_FICHA.flatMap(([, o]) => o) }],
    },
    {
      titulo: 'Exclusivo para la entidad territorial de salud',
      campos: [
        { id: 'inspeccionado', etiqueta: '¿El establecimiento ha sido inspeccionado por la entidad territorial de salud?', tipo: 'sino' },
        { id: 'ultimaFecha', etiqueta: 'Fecha de última inspección', tipo: 'fecha', si: { inspeccionado: 'SI' } },
        { id: 'ultimoConcepto', etiqueta: 'Último concepto sanitario emitido', tipo: 'texto', si: { inspeccionado: 'SI' } },
        { id: 'funcionarioInscripcion', etiqueta: 'Funcionario que realiza la inscripción', tipo: 'texto' },
      ],
    },
    OBS('de la inscripción del sujeto o establecimiento'),
  ],
  firmas: [
    { grupo: 'establecimiento', titulo: 'Entregado por (Responsable de la inscripción del sujeto o establecimiento)', cantidad: 1, campos: ['nombre', 'documento', 'calidad'], requerida: true },
    { grupo: 'funcionarios', titulo: 'Recibido por (Funcionario Entidad Territorial de Salud - ETS)', cantidad: 1, campos: ['nombre', 'documento', 'calidad'] },
  ],
}

const UNIDADES = ['TIPO FURGON', 'TIPO REMOLQUE', 'TIPO SEMIRREMOLQUE']
export const fichaVehiculosAlimentos = {
  id: 'ficha-vehiculos-alimentos',
  familia: 'formulario',
  grupo: 'fichas',
  orden: 2,
  archivo: 'FICHAS DE INSCRIPCIONES(VEHICULOS DE ALIMENTOS Y ESTABLECIMIENTOS).xls · hoja INSCRIPCIÓN VEHICULOS ALIMENTOS',
  titulo: 'FORMULARIO DE INSCRIPCIÓN SANITARIA PARA VEHÍCULOS TRANSPORTADORES DE ALIMENTOS Y BEBIDAS',
  corto: 'Ficha de inscripción de vehículos de alimentos',
  nombreDe: ['propietario'],
  secciones: [
    INSCRIPCION(true, 'Departamento de la inscripción', 'Municipio de la inscripción'),
    {
      titulo: 'Identificación del vehículo',
      campos: [
        { id: 'carroceria', etiqueta: 'Tipo de carrocería', tipo: 'texto', obligatorio: true },
        { id: 'unidad', etiqueta: '¿Cuál es la unidad de transporte con la que cuenta el vehículo?', tipo: 'casillas', opciones: [...UNIDADES, 'OTRO TIPO'], obligatorio: true },
        { id: 'placaFurgon', etiqueta: 'Placa del vehículo (furgón)', tipo: 'texto', si: { unidad: 'TIPO FURGON' } },
        { id: 'placaRemolque', etiqueta: 'Placa del remolque', tipo: 'texto', si: { unidad: 'TIPO REMOLQUE' } },
        { id: 'placaSemirremolque', etiqueta: 'Placa del semirremolque', tipo: 'texto', si: { unidad: 'TIPO SEMIRREMOLQUE' } },
        { id: 'unidadCual', etiqueta: 'Otro tipo, cuál', tipo: 'texto', si: { unidad: 'OTRO TIPO' } },
        { id: 'placaOtro', etiqueta: 'Placa del vehículo (otro tipo)', tipo: 'texto', si: { unidad: 'OTRO TIPO' } },
        { id: 'isotermo', etiqueta: '¿Cuenta con caja, contenedor o cisterna, con aislamiento térmico (isotermo)?', tipo: 'sino', obligatorio: true },
        { id: 'unidadFrio', etiqueta: '¿Cuenta con unidad de frío?', tipo: 'sino', obligatorio: true },
        { id: 'producto', etiqueta: 'Tipo de producto transportado', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Propietario (persona natural o jurídica)',
      campos: [
        { id: 'persona', etiqueta: 'Tipo de persona', tipo: 'opcion', opciones: ['Persona Natural', 'Persona Jurídica'], obligatorio: true },
        { id: 'propietario', etiqueta: 'Nombre o razón social', tipo: 'texto', obligatorio: true },
        { id: 'docTipo', etiqueta: 'Tipo de documento', tipo: 'opcion', opciones: ['C.C.', 'C.E', 'NIT'], obligatorio: true },
        { id: 'documento', etiqueta: 'Número de documento', tipo: 'texto', obligatorio: true },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
        { id: 'celular', etiqueta: 'Celular', tipo: 'telefono' },
        { id: 'correo', etiqueta: 'Correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía la ficha cuando la finalices.' },
        { id: 'notificacionFisica', etiqueta: 'Dirección de notificación física', tipo: 'texto', obligatorio: true },
        { id: 'notificacionElectronica', etiqueta: 'Dirección de notificación electrónica', tipo: 'texto' },
        { id: 'autorizaElectronica', etiqueta: '¿Autoriza la notificación electrónica?', tipo: 'sino' },
        { id: 'municipioNotificacion', etiqueta: 'Municipio de notificación', tipo: 'municipio', obligatorio: true, depto: 'departamentoNotificacion' },
        { id: 'departamentoNotificacion', etiqueta: 'Departamento de notificación', tipo: 'texto', obligatorio: true, ...DEPTO },
      ],
    },
    {
      titulo: 'Exclusivo para la entidad territorial de salud',
      campos: [
        { id: 'ets', etiqueta: 'Entidad Territorial de Salud (ETS)', tipo: 'texto', inicial: ETS },
        { id: 'vigilado', etiqueta: 'Vehículo vigilado por la ETS', tipo: 'sino' },
        { id: 'funcionarioInscripcion', etiqueta: 'Funcionario que realiza la inscripción', tipo: 'texto' },
      ],
    },
    OBS('del vehículo o quien realiza la inscripción del vehículo'),
  ],
  firmas: [
    { grupo: 'establecimiento', titulo: 'Entregado por (Responsable de la inscripción del vehículo)', cantidad: 1, campos: ['nombre', 'documento', 'calidad'], requerida: true },
    { grupo: 'funcionarios', titulo: 'Recibido por (Funcionario Entidad Territorial de Salud - ETS)', cantidad: 1, campos: ['nombre', 'documento', 'calidad'] },
  ],
}

export const fichaVehiculosCarne = {
  id: 'ficha-vehiculos-carne',
  familia: 'formulario',
  grupo: 'fichas',
  orden: 3,
  archivo: 'FICHA DE INSCRIPCION DE VEHICULOS DE CARNE.xls',
  titulo: 'FORMULARIO DE INSCRIPCIÓN SANITARIA PARA VEHÍCULOS TRANSPORTADORES DE CARNE Y PRODUCTOS CÁRNICOS COMESTIBLES',
  corto: 'Ficha de inscripción de vehículos de carne',
  nombreDe: ['propietario'],
  secciones: [
    INSCRIPCION(false, 'Departamento de la inscripción', 'Municipio de la inscripción'),
    {
      titulo: 'Identificación del vehículo',
      campos: [
        { id: 'marca', etiqueta: 'Marca del vehículo', tipo: 'texto', obligatorio: true },
        { id: 'modelo', etiqueta: 'Modelo', tipo: 'texto' },
        { id: 'unidad', etiqueta: '¿Cuál es la unidad de transporte con la que cuenta el vehículo?', tipo: 'casillas', opciones: UNIDADES, obligatorio: true },
        { id: 'placaFurgon', etiqueta: 'Placa del vehículo (furgón)', tipo: 'texto', si: { unidad: 'TIPO FURGON' } },
        { id: 'placaRemolque', etiqueta: 'Placa del remolque', tipo: 'texto', si: { unidad: 'TIPO REMOLQUE' } },
        { id: 'placaSemirremolque', etiqueta: 'Placa del semirremolque', tipo: 'texto', si: { unidad: 'TIPO SEMIRREMOLQUE' } },
        { id: 'isotermo', etiqueta: '¿Cuenta con caja, contenedor o cisterna, con aislamiento térmico (isotermo)?', tipo: 'sino', obligatorio: true },
        { id: 'unidadFrio', etiqueta: '¿Cuenta con unidad de frío?', tipo: 'sino', obligatorio: true },
      ],
    },
    {
      titulo: 'Identificación del propietario',
      campos: [
        { id: 'propietario', etiqueta: 'Nombre del propietario', tipo: 'texto', obligatorio: true },
        { id: 'docTipo', etiqueta: 'Tipo de documento', tipo: 'opcion', opciones: ['C.C.', 'C.E.', 'NIT'], obligatorio: true },
        { id: 'documento', etiqueta: 'Número de documento', tipo: 'texto', obligatorio: true },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
        { id: 'celular', etiqueta: 'Celular', tipo: 'telefono' },
        { id: 'correo', etiqueta: 'Correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía la ficha cuando la finalices.' },
        { id: 'direccion', etiqueta: 'Dirección domicilio', tipo: 'texto', obligatorio: true },
        { id: 'municipioDomicilio', etiqueta: 'Municipio domicilio', tipo: 'municipio', obligatorio: true, depto: 'departamentoDomicilio' },
        { id: 'departamentoDomicilio', etiqueta: 'Departamento domicilio', tipo: 'texto', obligatorio: true, ...DEPTO },
      ],
    },
    {
      titulo: 'Exclusivo para la entidad territorial de salud',
      campos: [
        { id: 'ets', etiqueta: 'Entidad Territorial de Salud', tipo: 'texto', inicial: ETS },
        { id: 'inscripcion', etiqueta: 'Inscripción No', tipo: 'texto', ayuda: 'Si lo dejas vacío, va el número del documento.' },
        { id: 'funcionarioInscripcion', etiqueta: 'Funcionario que realiza la inscripción', tipo: 'texto' },
        { id: 'fechaInscripcion', etiqueta: 'Fecha', tipo: 'fecha' },
      ],
    },
    OBS('del vehículo o quien realiza la inscripción del vehículo'),
  ],
  firmas: [
    { grupo: 'establecimiento', titulo: 'Entregado por (Propietario o interesado del vehículo)', cantidad: 1, campos: ['nombre', 'documento', 'telefono'], requerida: true },
    { grupo: 'funcionarios', titulo: 'Recibido por (Funcionario Entidad Territorial de Salud - ETS)', cantidad: 1, campos: ['nombre', 'documento', 'telefono'] },
  ],
}

export const fichaLeche = {
  id: 'ficha-leche',
  familia: 'formulario',
  grupo: 'fichas',
  orden: 4,
  archivo: 'FICHAS DE INSCRIPCIONES(VEHICULOS DE ALIMENTOS Y ESTABLECIMIENTOS).xls · hoja INSCRIPCIÓN LECHE (imágenes)',
  titulo: 'FORMATO UNICO DE INSCRIPCIÓN PARA COMERCIALIZADORES DE LECHE CRUDA PARA CONSUMO HUMANO DIRECTO',
  corto: 'Inscripción de comercializadores de leche cruda',
  nombreDe: ['nombre'],
  secciones: [
    {
      titulo: 'Inscripción',
      campos: [
        { id: 'fecha', etiqueta: 'Fecha de inscripción', tipo: 'fecha', obligatorio: true },
        { id: 'inscripcion', etiqueta: 'Inscripción No.', tipo: 'texto', ayuda: 'Si lo dejas vacío, va el número del documento.' },
        { id: 'departamento', etiqueta: 'Departamento', tipo: 'texto', obligatorio: true, ...DEPTO },
        { id: 'municipio', etiqueta: 'Municipio', tipo: 'municipio', obligatorio: true, depto: 'departamento' },
        { id: 'correo', etiqueta: 'Correo del comercializador', tipo: 'correo', ayuda: 'Para enviarle la ficha; no sale en el formato.' },
      ],
    },
    { titulo: '1. Tipo de comercialización', campos: [{ id: 'tipo', etiqueta: 'Tipo de comercialización', tipo: 'opcion', opciones: ['Comercializador Ambulante', 'Comercializador en Expendio'], obligatorio: true }] },
    {
      titulo: '2. Información del comercializador',
      campos: [
        { id: 'nombre', etiqueta: 'Nombre o razón social', tipo: 'texto', obligatorio: true },
        { id: 'propietario', etiqueta: 'Propietario', tipo: 'texto' },
        { id: 'identificacion', etiqueta: 'Número de identificación (C.C. o NIT)', tipo: 'texto', obligatorio: true },
        { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
        { id: 'telefonos', etiqueta: 'Teléfonos (fijo y celular)', tipo: 'telefono' },
        { id: 'ciudad', etiqueta: 'Ciudad o municipio', tipo: 'municipio', depto: 'departamentoComercializador' },
        { id: 'vereda', etiqueta: 'Vereda', tipo: 'texto' },
        { id: 'departamentoComercializador', etiqueta: 'Departamento', tipo: 'texto', ...DEPTO },
      ],
    },
    {
      titulo: '3. Comercialización y distribución actual de la leche',
      campos: [
        { id: 'crudaAdquirida', etiqueta: 'Leche cruda: promedio diario adquirida (litros)', tipo: 'numero' },
        { id: 'crudaExpendida', etiqueta: 'Leche cruda: promedio diario expendida (litros)', tipo: 'numero' },
        { id: 'enfriadaAdquirida', etiqueta: 'Leche cruda enfriada: promedio diario adquirida (litros)', tipo: 'numero' },
        { id: 'enfriadaExpendida', etiqueta: 'Leche cruda enfriada: promedio diario expendida (litros)', tipo: 'numero' },
        { id: 'vehiculo', etiqueta: 'La distribución ambulante se realiza en vehículo automotor', tipo: 'sino' },
        { id: 'vehiculoCual', etiqueta: 'Cuál', tipo: 'texto', si: { vehiculo: 'SI' } },
        { id: 'otroVehiculo', etiqueta: 'Otro tipo de vehículo, cuál', tipo: 'texto' },
      ],
    },
    {
      titulo: 'Proveedores de leche cruda para consumo humano directo',
      campos: [
        {
          id: 'proveedores',
          etiqueta: 'Proveedores',
          tipo: 'tabla',
          filas: 9,
          ayuda: 'Directos (D): producen y proveen la leche de su hato. Intermediarios (I): recogen y transportan la leche de uno o varios hatos.',
          columnas: [
            { id: 'tipo', etiqueta: 'Tipo de proveedor (I/D)', opciones: ['I', 'D'] },
            { id: 'nombre', etiqueta: 'Nombre del proveedor' },
            { id: 'predio', etiqueta: 'Nombre del predio' },
            { id: 'departamento', etiqueta: 'Departamento' },
            { id: 'municipio', etiqueta: 'Municipio' },
            { id: 'vereda', etiqueta: 'Vereda' },
            { id: 'nit', etiqueta: 'NIT o cédula' },
            { id: 'litros', etiqueta: 'Litros por día' },
            { id: 'ica', etiqueta: 'Constancia de registro sanitario del predio ante el ICA' },
            { id: 'brucelosis', etiqueta: 'Constancia de inscripción a programas de predios libres de brucelosis y tuberculosis' },
          ],
        },
      ],
    },
  ],
  firmas: [],
}

export const fichaExpendioCarne = {
  id: 'ficha-expendio-carne',
  familia: 'formulario',
  grupo: 'fichas',
  orden: 5,
  archivo: 'FICHAS DE INSCRIPCIONES(VEHICULOS DE ALIMENTOS Y ESTABLECIMIENTOS).xls · hoja INSCRIPCION EXPENDIO DE CARNE (imágenes, Resolución 3753 de 2013)',
  titulo: 'FORMULARIO DE INSCRIPCIÓN SANITARIA PARA ESTABLECIMIENTOS DE EXPENDIO Y/O ALMACENAMIENTO DE CARNE Y PRODUCTOS CÁRNICOS COMESTIBLES',
  corto: 'Inscripción de expendios y almacenamiento de carne',
  nombreDe: ['razonSocial', 'propietario'],
  secciones: [
    {
      titulo: 'Identificación del establecimiento',
      campos: [
        { id: 'actividadPrincipal', etiqueta: 'Actividad principal', tipo: 'casillas', opciones: ['EXPENDIO DE CARNE', 'ALMACENAMIENTO'], obligatorio: true },
        { id: 'actividadSecundaria', etiqueta: 'Actividad secundaria (si se lleva a cabo)', tipo: 'casillas', opciones: ['DESPOSTE', 'DESPRESE (AVES)'] },
        { id: 'dependencia', etiqueta: 'Dependencia', tipo: 'opcion', opciones: ['INDEPENDIENTE', 'SUPERMERCADO/MINIMERCADO', 'PLAZA DE MERCADO', 'OTROS'], obligatorio: true },
        { id: 'otrosEstablecimientos', etiqueta: 'Otros establecimientos', tipo: 'texto', si: { dependencia: 'OTROS' } },
      ],
    },
    {
      titulo: 'Propietario y contacto',
      campos: [
        { id: 'propietario', etiqueta: 'Nombre y apellido del propietario', tipo: 'texto', obligatorio: true },
        { id: 'razonSocial', etiqueta: 'Razón social', tipo: 'texto' },
        { id: 'telefono', etiqueta: 'Teléfono', tipo: 'telefono' },
        { id: 'fax', etiqueta: 'Fax', tipo: 'texto' },
        { id: 'correo', etiqueta: 'Correo electrónico', tipo: 'correo', ayuda: 'A este correo se envía la ficha cuando la finalices.' },
        { id: 'direccion', etiqueta: 'Dirección', tipo: 'texto', obligatorio: true },
        { id: 'municipio', etiqueta: 'Municipio', tipo: 'municipio', obligatorio: true, depto: 'departamento' },
        { id: 'departamento', etiqueta: 'Departamento', tipo: 'texto', obligatorio: true, ...DEPTO },
        { id: 'representante', etiqueta: 'Representante legal', tipo: 'texto', obligatorio: true },
        { id: 'representanteDoc', etiqueta: 'CC/NIT del representante legal', tipo: 'texto', obligatorio: true },
      ],
    },
    {
      titulo: 'Inspecciones preliminares',
      campos: [
        { id: 'inspeccionado', etiqueta: '¿El establecimiento ha sido inspeccionado por la Entidad Territorial de Salud y dispone de copia de la última acta de inspección?', tipo: 'sino', obligatorio: true },
        { id: 'ultimaFecha', etiqueta: 'Fecha última inspección', tipo: 'fecha', si: { inspeccionado: 'SI' } },
        { id: 'conceptoAnterior', etiqueta: 'Concepto anterior', tipo: 'opcion', opciones: ['FAVORABLE', 'PENDIENTE', 'DESFAVORABLE'], si: { inspeccionado: 'SI' } },
      ],
    },
    {
      titulo: 'Inscripción sanitaria (Entidad Territorial de Salud)',
      campos: [
        { id: 'ets', etiqueta: 'Entidad Territorial de Salud', tipo: 'texto', inicial: ETS },
        { id: 'inscripcion', etiqueta: 'Inscripción No.', tipo: 'texto', ayuda: 'Si lo dejas vacío, va el número del documento.' },
        { id: 'funcionarioInscripcion', etiqueta: 'Funcionario que realiza la inscripción', tipo: 'texto' },
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true },
        { id: 'observaciones', etiqueta: 'Observaciones', tipo: 'parrafo' },
      ],
    },
  ],
  firmas: [{ grupo: 'establecimiento', titulo: 'Entregado por', cantidad: 1, campos: ['nombre', 'documento'], requerida: true }],
}
