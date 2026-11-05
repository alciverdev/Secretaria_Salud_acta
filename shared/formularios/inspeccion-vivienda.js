// ACTA DE IVC SANITARIO PARA ESTABLECIMIENTOS DE VIVIENDA TRANSITORIA (Salud Ambiental · Respel), igual a documents/Componente Salud Ambiental/Subcomponente Respel.
// Aspectos, puntajes y críticos sacados del original (scratchpad/generar_nuevos.py); lo demás, transcrito del formato.
import { campoFila as c, docFila as doc } from './inspeccion-comun.js'

const FILAS = [
  { c: [c('razonSocial', '*RAZON SOCIAL', 14, 120)] },
  { c: [c('nit', '*CÉDULA / NIT', 14, 120, 200), c('inscripcion', '*NÚMERO DE INSCRIPCIÓN', 340, 104)] },
  { c: [c('nombreComercial', '*NOMBRE COMERCIAL', 14, 150)] },
  { alta: true, c: [c('direccion', '*DIRECCIÓN', 14, 104, 216), c('matricula', 'MATRICULA MERCANTIL', 340, 104)] },
  { c: [c('departamento', '*DEPARTAMENTO', 14, 104, 200), c('municipio', '*MUNICIPIO', 340, 60)] },
  { t: 'zona' },
  { c: [c('telefonos', 'TELÉFONOS', 14, 90, 226), c('correo', 'CORREO ELECTRÓNICO', 340, 80)] },
  { c: [c('propietario', 'NOMBRE DEL PROPIETARIO/ REP LEGAL', 14, 170)] },
  doc('*DOCUMENTO DE IDENTIFICACION', 'propietarioDocTipo', 'propietarioDoc', '*Número de documento'),
  { c: [c('administrador', '*NOMBRE DEL ADMINISTRADOR', 14, 186)] },
  doc('*DOCUMENTO DE IDENTIFICACION', 'administradorDocTipo', 'administradorDoc', '*Número de documento'),
  { c: [c('correoRepresentante', 'CORREO ELECTRÓNICO', 14, 140)] },
  { c: [c('direccionNotificacion', '*DIRECCIÓN DE NOTIFICACIÓN', 14, 150)] },
  { t: 'sino', et: 'EL REPRESENTANTE DEL ESTABLECIMIENTO AUTORIZA LA NOTIFICACIÓN ELECTRÓNICA:', id: 'notificacionElectronica', cajas: [410, 470], ancho: 300 },
  { c: [c('direccionElectronica', 'DIRECCIÓN DE NOTIFICACIÓN  ELECTRONICA', 14, 170)] },
  { c: [c('departamentoNotificacion', '*DEPARTAMENTO', 14, 104, 200), c('municipioNotificacion', '*MUNICIPIO', 340, 60)] },
  { c: [c('horario', '*HORARIO Y DÍA DE FUNCIONAMIENTO', 14, 160, 156), c('trabajadores', 'N° DE TRABAJADORES', 340, 100)] },
  { c: [c('trabajadoresAdmin', 'N° DE TRABAJADORES ADMINISTRATIVOS', 14, 180, 136), c('trabajadoresOperativos', 'OPERATIVOS', 340, 70)] },
  { c: [c('afiliadosRiesgos', 'N° DE EMPLEADOS AFILIADOS RIESGOS LABORALES', 14, 230, 100)] },
  { c: [c('afiliadosSeguridad', 'N° DE EMPLEADOS AFILIADOS AL SISTEMA DE SEGURIDAD SOCIAL', 14, 250, 100)] },
  { t: 'sino', et: 'CÓDIGO CIIU', id: 'ciiu', cajas: [160, 200], ancho: 90 },
  { c: [c('actividad', 'DESCRIPCIÓN DE ACTIVIDAD', 14, 130)] },
  { c: [c('habitaciones', 'NÚMERO DE HABITACIONES', 14, 130, 120), c('salones', 'NÚMERO DE SALONES DE EVENTOS', 300, 150)] },
  { c: [c('estructurasAcuaticas', 'NÚMERO DE ESTRUCTURAS ACUÁTICAS (PISCINAS, JACUZZIS)', 14, 230, 50), c('restaurantes', 'NÚMERO DE RESTAURANTES', 300, 150)] },
]

export default {
 "id": "vivienda-transitoria",
 "familia": "inspeccion",
 "itemNegrita": false,
 "logos": [
  "ministerio",
  "gobernacion"
 ],
 "alto": 1008,
 "escala": [
  "C",
  "CP",
  "NC"
 ],
 "leyenda": [
  [
   "Cumplimiento ( C )",
   "Cuando el establecimiento cumple la totalidad de los requisitos descritos para el aspecto o condición sanitaria a evaluar"
  ],
  [
   "Cumplimiento parcial (CP)",
   "Cuando el establecimiento no cumple con la totalidad de los requisitos descritos para el aspecto o condición sanitaria a evaluar"
  ],
  [
   "No cumplimiento (NC)",
   "Cuando el establecimiento no cumple ninguno de los requisitos descritos  para el aspecto o condición sanitaria a evaluar a evaluar"
  ],
  [
   "Crítico (CR)",
   "La casilla \"CR\" corresponde cuando el incumplimiento del aspecto a verificar sea considerado un riesgo inminente para la salud pública y deba aplicar Medida Sanitaria de Seguridad que impida que el establecimiento continúe su funcionamiento en condiciones normales"
  ],
  [
   "No Aplica (NA)",
   "Cuando el criterio a avaluar no corresponde a la actividad realizada por el objeto de IVC. Nota: (para no afectar calificación de los bloques se diligenciara como Cumple (C) y se indicara en hallazgos las razones por que \"no aplica\" para el establecimiento vigilado y controlado)"
  ]
 ],
 "criteriosTitulo": "CRITERIOS DE EVALUACIÓN",
 "seccionI": "I. CONDICIONES LOCATIVAS,SANITARIAS Y DE SEGURIDAD",
 "ultimaConceptos": [
  "FAVORABLE",
  "FAVORABLE CON REQUERIMIENTOS",
  "DESFAVORABLE"
 ],
 "ultimaActa": true,
 "ultimaTitulo": "CONCEPTO SANITARIO DE ULTIMA VISITA SANITARIA",
 "radicado": true,
 "conceptoTitulo": "II. CUMPLIMIENTO DE CONDICIONES SANITARIAS  (Propuesta)",
 "conceptos": [
  "FAVORABLE",
  "FAVORABLE CON REQUERIMIENTOS",
  "DESFAVORABLE"
 ],
 "niveles": [
  "95%-100%",
  "50%-94%",
  "< 49,9%"
 ],
 "umbrales": [
  95,
  50
 ],
 "notaCritico": "En caso que uno o más de los aspectos a evaluar sea identificado como “crítico”, independiente del porcentaje de cumplimiento obtenido, el CONCEPTO SANITARIO a emitir será DESFAVORABLE, representación de riesgo inminente a la salud pública con aplicación de medida sanitaria (DS-AMS) y se procederá a aplicar la MEDIDA SANITARIA DE SEGURIDAD CORRESPONDIENTE.",
 "observacionesPrimero": true,
 "medidaTitulo": "VI. INFORMACIÓN DE TIPO MEDIDA SANITARIA DE SEGURIDAD/PREVENTIVA",
 "medidaTipos": [
  "Clausura temporal total",
  "Decomiso",
  "Vacunación personas o animales",
  "Clausura temporal parcial",
  "Destrucción o desnaturalización",
  "Suspensión parcial de trabajos o servicios",
  "Congelación",
  "Control de insectos u otra fauna nociva o transmisora de enfermedades",
  "Suspensión total de trabajos o servicios",
  "Captura y observación de animales sospechosos de enfermedades transmisibles",
  "Desocupación o desalojamiento de establecimientos o vivienda",
  "Aislamiento o internación de personas para evitar la transmisión de enfermedades"
 ],
 "observaciones": [
  "Por parte de la autoridad sanitaria:",
  "Por parte de Establecimiento:"
 ],
 "firmasEstablecimiento": {
  "titulo": "POR PARTE DEL ESTABLECIMIENTO",
  "institucion": true
 },
 "grupo": "salud-ambiental",
 "orden": 2,
 "archivo": "Subcomponente Respel/Acta Vivienda trasitoria.pdf",
 "titulo": "ACTA DE INSPECCIÓN, VIGILANCIA Y CONTROL SANITARIO ESTABLECIMIENTOS DE VIVIENDA TRANSITORIA",
 "corto": "Vivienda transitoria",
 "encabezado": [
  "ENTIDAD TERRITORIAL DE SALUD DEPARTAMENTA",
  "SALUD AMBIENTAL"
 ],
 "tipo": {
  "et": "TIPO DE ESTABLECIMIENTO",
  "filas": [
   [
    "Hotel",
    "Aparta hotel",
    "Complejo Turístico",
    "Hostal"
   ],
   [
    "Residencias",
    "Hospedería",
    "Centro Vacacional",
    "Posadas"
   ],
   [
    "Campamentos",
    "Alojamientos",
    "Moteles",
    "Amoblados"
   ]
  ],
  "cajas": [
   262,
   342,
   422,
   500
  ],
  "cual": true
 },
 "identificacion": {
  "titulo": "IDENTIFICACIÓN DEL ESTABLECIMIENTO",
  "filas": FILAS
 },
 "revision": {
  "titulo": "REVISIÓN DOCUMENTAL",
  "docs": [
   "Documento de sistema de seguridad y salud en el trabajo (en caso de no contar notificar a dirección territorial Ministerio de Trabajo)",
   "Permiso de vertimientos ( en caso de requerir notificar a la autoridad ambiental)",
   "Hojas de Seguridad de las sustancias empleadas  (Articulo 102 de la Ley 9 de 1979)(Art 8 ley 55 de 1993)",
   "Manifiesto de recolección de residuos por gestor, Actas de tratamiento y disposición final aplica para ámbito de aplicación decreto 351 de 2014",
   "Contrato con gestor de residuos (en caso de no contar notificar a autoridad ambiental)",
   "En caso de que el servicio de lavandería sea tercerizado presentar contrato, concepto sanitario de la empresa con que se tiene contratado el servicio",
   "Si se requiere de medidas de control, la empresa contratada para ejecutar el programa de control de plagas cuenta con concepto sanitario favorable expedido por la autoridad sanitaria del área de jurisdicción."
  ]
 },
 "muestrasTitulo": "III. RELACIÓN DE LAS MUESTRAS TOMADAS EN EL ESTABLECIMIENTO",
 "plazoTitulo": "VII. PLAZO CUMPLIMIENTO DE EXIGENCIAS",
 "notificacionTitulo": "VIII. NOTIFICACION DEL ACTA",
 "bloques": [
  {
   "codigo": "1",
   "titulo": "CONDICIONES LOCATIVAS Y AREAS",
   "items": [
    {
     "codigo": "1.1",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "El establecimiento esta ubicado en terreno de fácil drenaje, alejado de botaderos de basura, aguas estancadas, criaderos de insectos y roedores, plantas de beneficio, cementerios y, en general, a focos de insalubridad e inseguridad evitar en las zonas de riesgo, que ofrezcan peligro de inundación, erosión (Art 160, 162,163 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "1.2",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 1
     },
     "texto": "En el establecimiento los pisos son sólidos, impermeables, antideslizantes, de fácil limpieza, desinfección y resistentes a factores ambientales y uniformes, de manera que ofrezcan continuidad para evitar tropiezos y accidentes, nivelados para facilitar el drenaje (Art 193, 194 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "1.3",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "En el establecimiento las paredes y techos son sólidos, impermeables de fácil limpieza, desinfección y resistentes a factores ambientales (Art 195 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "1.4",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Las entradas principales a la edificación y a sus ambientes interiores son accesibles cuentan con fácil acceso ( Art 40 Resolución 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "1.5",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "El establecimiento cuenta con puertas de salida suficientes y de características apropiadas para facilitar la evacuación del personal en caso de emergencia o desastre, las cuales no podrán mantenerse obstruidas o con seguro durante las jornadas de trabajo. Las vías de acceso a las salidas de emergencia estarán claramente señalizadas (Art 96 Ley de 1979)",
     "norma": ""
    },
    {
     "codigo": "1.6",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Las escaleras, rampas, son seguras, cuentan con pasamamanos y estan revestidas de material antideslizantes . (Art 47 y 48 Resolucion 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "1.7",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Las áreas de circulación deberán estar claramente demarcadas, tener la amplitud suficiente para el tránsito seguro de las personas y estar provistas de la señalización adecuada y demás medidas necesarias para evitar accidentes ( Art 93 ley 9 de 1979) , Los corredores internos se cumple con las disposiciones establecidas en el (Art 46 Resolución 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "1.8",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Todos los equipos, herramientas, instalaciones y redes eléctricas están diseñados, construidos, instalados, mantenidos, accionados y señalizados de manera que se prevengan los riesgos de incendio y se evite el contacto con los elementos sometidos a tensión. (art 117 de la Ley 9)",
     "norma": ""
    },
    {
     "codigo": "1.9",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "La ventilación natural y artificial es adecuada para el uso.(Art 196 y 197 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "1.10",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "La iluminación natural y artificial es suficiente y adecuada en cantidad para su uso. (Art 196 Ley 9 de 1979)",
     "norma": ""
    }
   ],
   "peso": 25
  },
  {
   "codigo": "2",
   "titulo": "CONDICIONES SANITARIAS",
   "items": [
    {
     "codigo": "2.1",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     },
     "texto": "El establecimiento cuenta con servicios sanitarios dotados con los mecanismos o elementos para la higiene personal, separados por sexo, en correcto funcionamiento y en cantidad suficientes para uso de los trabajadores,huespedes, visitantes y población con discapacidad (inodoros lavamanos y Ducha). Art 50 Resolución 14861 de 1985) (Art 188 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.2",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "En las habitaciones el mobiliario se encuentran en buen estado y en condiciones optimas de limpieza y aseo.(Art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.3",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "La ropa de cama, lencería, cortinas, persianas se encuentra en buenas condiciones de aseo y limpieza, así como en buen estado (Art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.4",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Los colchones y almohadas están en buen estado de aseo y limpieza, cuentan con elementos para la protección de fluidos corporales en caso de derrame.(Art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.5",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Los baños de habitaciones el material es de fácil limpieza y desinfección, se encuentran en buen estado, aseados y dotados con elementos de aseo personal. (Art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.6",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Si cuenta con zonas húmedas estas son de fácil limpieza y desinfección, se encuentran en buen estado y aseadas (Art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.7",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Las habitaciones y baños cuentan con contenedores para la segregación de los generados (Art 199 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.8",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "El aire acondicionado de las habitaciones se encuentra en buen estado, en condiciones de aseo y limpieza y con mantenimiento permanente",
     "norma": ""
    },
    {
     "codigo": "2.9",
     "na": true,
     "puntos": {
      "A": 1,
      "AR": 0.5,
      "I": 0
     },
     "texto": "Disponer de cuartos independientes con poceta o unidades para lavado de implementos de aseo y espacio suficiente para colocación de escobas, traperos, jabones, detergentes y otros implementos usados con el mismo propósito",
     "norma": ""
    },
    {
     "codigo": "2.10",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": null,
      "I": 0
     },
     "texto": "El establecimiento se mantiene en orden, aseo y cuenta con un programa de limpieza y desinfección para las instalaciones, equipo y lencería documentado e implementado (procedimientos, planillas, concentraciones y registros). (art 207 ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "2.11",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Los artículos para los huéspedes se en cuentan en buenas condiciones, así como los alimentos y bebidas son almacenados en buenas condiciones que cumplen con las fechas de caducidad y rotulado",
     "norma": ""
    },
    {
     "codigo": "2.12",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "En el área de lavandería se cuenta con las áreas separadas, los equipos, maquinarias y herramientas en buen estado y se realiza el mantenimiento preventivo y correctivo (Art 91, Art 112 Ley 9 de 1979)",
     "norma": ""
    }
   ],
   "peso": 30
  },
  {
   "codigo": "3",
   "titulo": "CONDICIONES DE SANEAMIENTO",
   "items": [
    {
     "codigo": "3.1.1",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.1 ABASTECIMIENTO DE AGUA",
     "texto": "El establecimiento se encuentra conectado a la red del sistema de acueducto u otro sistema alternativos",
     "norma": ""
    },
    {
     "codigo": "3.1.2",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": null,
      "I": 0
     },
     "texto": "El establecimiento cuenta con suministro y acceso de agua potable (Art 165 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "3.1.3",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Las instalaciones interiores para suministro de agua están diseñadas y construidas para su funcionamiento normal con dotación de servicio continuo y presión de servicio en todos los sitios de consumo (Art 175 y 176 Ley 9 de 1979 )",
     "norma": ""
    },
    {
     "codigo": "3.1.4",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "El establecimiento cuenta con tanques para el almacenamiento de agua potable debidamente protegidos y con capacidad suficiente para garantizar el suministro en la totalidad de sus instalaciones. Art 10 Decreto 1575 de 2007",
     "norma": ""
    },
    {
     "codigo": "3.1.5",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "El establecimiento realiza semestralmente o cuando este visiblemente sucio el lavado y desinfección de los tanques de almacenamiento de agua potable, (revisar soportes). (Art 10 Decreto 1575 de 2007)",
     "norma": ""
    },
    {
     "codigo": "3.2.1",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.2 MANEJO Y DISPOSICIÓN DE VERTIMIENTOS",
     "texto": "Las aguas residuales generadas por el establecimiento son conectadas al sistema alcantarillado u otro sistemas alternativos. (Art 36 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "3.2.2",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Las instalaciones para evacuación de residuos líquidos están diseñadas y construidas para que permitan escurrimiento, eviten obstrucciones, impida el paso de gases y animales de la red pública al interior, no permitan el vaciamiento, el escape de líquido o la formación de depósitos en el interior de las tuberías y finalmente, se evite la conexión o interconexión con tanques de almacenamiento y sistemas de agua potable (Art 177 Ley 9 1979)",
     "norma": ""
    },
    {
     "codigo": "3.3.1",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "subtitulo": "3.3 MANEJO DE RESIDUOS SOLIDOS",
     "texto": "Cuenta con plan de gestión integral de residuos no peligrosos y peligrosos documentado e implementado (tener presente en los objetos de IVC aquellos que estén en el ámbito de aplicación del articulo artículo 2.8.10.2 decreto 780 de 2016)",
     "norma": ""
    },
    {
     "codigo": "3.3.2",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Cuenta con área para el almacenamiento de residuos (Art 198 Ley 9 de 1979) ((Resolución 1164 de 2002-.MPGIRH,Numeral 7.2.6)",
     "norma": ""
    },
    {
     "codigo": "3.3.3",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Cuenta con recipientes de material rígido que facilita su limpieza y desinfección e identificados para el manejo de residuos y da cumplimiento al código de colores. (Art 198 Ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "3.4.1",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.4 MANEJO INTEGRADO DE PLAGAS",
     "texto": "Existe un programa de manejo integral de plagas documentado e implementado (Art 201 y Art 593 Ley 09 de 79)",
     "norma": ""
    },
    {
     "codigo": "3.4.2",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": null,
      "I": 0
     },
     "texto": "En el establecimiento no se evidencia la presencia de plagas o daños ocasionados por éstas y se establecen medidas preventivas para el control y propagación (Art 168 Ley 09 de 79)",
     "norma": "",
     "critico": true
    }
   ],
   "peso": 30
  },
  {
   "codigo": "4",
   "titulo": "CONDICIONES DE SEGURIDAD- GESTION DEL RIESGO",
   "items": [
    {
     "codigo": "4.1",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Existe plan de gestión del riesgo de desastres documentado e implementado .(Artículo 2.3.1.5.2.1 Decreto 2157 de 2017)",
     "norma": ""
    },
    {
     "codigo": "4.2",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "Se encuentran claramente señalizadas las diferentes áreas y secciones en cuanto a acceso y circulación de personas, servicios, seguridad, salidas de emergencia, etc.(Art 52 Resolución 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "4.3",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "El establecimiento tiene alarma de emergencia.(Art 52 Resolución 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "4.4",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     },
     "texto": "La institución cuenta con extintores o gabinetes contra incendios cargados y debidamente señalizados en perfecto estado de funcionamiento. (Art 52 Resolución 14861 de 1985)",
     "norma": ""
    },
    {
     "codigo": "4.5",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "Existe botiquín de primeros auxilios.(Art 240 de ley 9 de 1979)",
     "norma": ""
    },
    {
     "codigo": "4.6",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "texto": "El establecimiento cuenta con un área para el almacenamiento seguro de sustancias químicas empleadas. (Art 121 de ley 9 de 1979) y estas se encuentran rotuladas e identificadas",
     "norma": ""
    }
   ],
   "peso": 15
  }
 ]
}
