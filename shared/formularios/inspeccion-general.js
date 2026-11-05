// ACTA GENERAL DE INSPECCIÓN, VIGILANCIA Y CONTROL SANITARIO (Salud Ambiental · General), igual a documents/Componente Salud Ambiental/General.
// Aspectos, puntajes y críticos sacados del original (scratchpad/generar_nuevos.py); lo demás, transcrito del formato.
import { campoFila as c, docFila as doc } from './inspeccion-comun.js'

const FILAS = [
  { c: [c('razonSocial', '*RAZON SOCIAL', 14, 120)] },
  { c: [c('nit', '*CÉDULA / NIT', 14, 120, 200)] },
  { c: [c('nombreComercial', '*NOMBRE COMERCIAL', 14, 150)] },
  { alta: true, c: [c('direccion', '*DIRECCIÓN', 14, 104, 216), c('matricula', 'MATRICULA MERCANTIL', 340, 104)] },
  { c: [c('departamento', '*DEPARTAMENTO', 14, 104, 200), c('municipio', '*MUNICIPIO', 340, 60)] },
  { t: 'zona' },
  { c: [c('telefonos', 'TELÉFONOS', 14, 90, 226), c('correo', 'CORREO ELECTRÓNICO', 340, 80)] },
  { c: [c('propietario', 'NOMBRE DEL PROPIETARIO', 14, 170)] },
  doc('*DOCUMENTO DE IDENTIFICACION', 'propietarioDocTipo', 'propietarioDoc', '*Número de documento'),
  { c: [c('representante', '*NOMBRE DEL REPRESENTANTE LEGAL', 14, 186)] },
  doc('*DOCUMENTO DE IDENTIFICACION', 'representanteDocTipo', 'representanteDoc', '*Número de documento'),
  { c: [c('correoRepresentante', 'CORREO ELECTRÓNICO', 14, 140)] },
  { c: [c('direccionNotificacion', '*DIRECCIÓN DE NOTIFICACIÓN', 14, 150)] },
  { t: 'sino', et: 'EL REPRESENTANTE DEL ESTABLECIMIENTO AUTORIZA LA NOTIFICACIÓN ELECTRÓNICA:', id: 'notificacionElectronica', cajas: [410, 470], ancho: 300 },
  { c: [c('direccionElectronica', 'DIRECCIÓN DE NOTIFICACIÓN  ELECTRONICA', 14, 170)] },
  { c: [c('departamentoNotificacion', '*DEPARTAMENTO', 14, 104, 200), c('municipioNotificacion', '*MUNICIPIO', 340, 60)] },
  { c: [c('horario', '*HORARIO Y DÍA DE FUNCIONAMIENTO', 14, 160, 156), c('trabajadores', 'N° DE TRABAJADORES', 340, 100)] },
  { c: [c('afiliadosRiesgos', 'N° DE EMPLEADOS AFILIADOS RIESGOS PROFESIONALES', 14, 230, 100)] },
  { c: [c('afiliadosSeguridad', 'N° DE EMPLEADOS AFILIADOS AL SISTEMA DE SEGURIDAD SOCIAL', 14, 250, 100)] },
  { t: 'sino', et: 'CÓDIGO CIUU', id: 'ciiu', cajas: [160, 200], ancho: 90 },
  { c: [c('actividad', 'DESCRIPCIÓN DE ACTIVIDAD', 14, 130)] },
]

export default {
 "id": "acta-general",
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
 "orden": 1,
 "archivo": "General/Anexo Actas General.xlsx",
 "titulo": "ACTA GENERAL DE INSPECCIÓN, VIGILANCIA Y CONTROL SANITARIO",
 "corto": "Acta general de IVC",
 "encabezado": [
  "GOBERNACIÓN DEL CESAR",
  "SECRETARIA DE SALUD DEPARTAMENTAL",
  "SALUD AMBIENTAL"
 ],
 "tipo": {
  "et": "TIPO DE ESTABLECIMIENTO",
  "filas": [
   [
    "Establecimiento Comercial",
    "Establecimientos de Espectáculo Público",
    "Establecimientos de Diversión Pública"
   ]
  ],
  "cajas": [
   282,
   424,
   562
  ]
 },
 "identificacion": {
  "titulo": "IDENTIFICACIÓN DEL ESTABLECIMIENTO",
  "filas": FILAS
 },
 "revision": {
  "titulo": "REVISIÓN DOCUMENTAL",
  "docs": [
   "Documento de sistema de seguridad y salud en el trabajo (en caso de no contar notificar a dirección territorial Ministerio de Trabajo)",
   "Contrato con gestor de residuos (en caso de requerir notificar a autoridad ambiental)",
   "Permiso de vertimientos (en caso de requerir notificar a autoridad ambiental)",
   "En caso de requerir de medidas de control, la empresa contratada para ejecutar el programa de control de plagas cuenta con concepto sanitario favorable expedido por la autoridad sanitaria del área de jurisdicción."
  ]
 },
 "muestrasTitulo": "III. RELACIÓN DE LAS MUESTRAS TOMADAS EN EL ESTABLECIMIENTO",
 "muestrasEtiqueta": "NÚMERO TOTAL DE MUESTRAS TOMADAS (AGUA)",
 "plazoTitulo": "VII. PLAZO CUMPLIMIENTO DE HALLAZGOS",
 "notificacionTitulo": "VII. NOTIFICACION DEL ACTA",
 "bloques": [
  {
   "codigo": "1",
   "titulo": "CONDICIONES LOCATIVAS",
   "items": [
    {
     "codigo": "1.1",
     "texto": "El establecimiento esta ubicado en terreno de facil drenaje, alejado de botaderos de basura, aguas estancadas, criaderos de insectos y roedores.mataderos, cementerios y, en general, a focos de insalubridad e inseguridad evitar en las zonas de riesgo, que ofrezcan peligro de inundación, erosión (Art 160, 162,163 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 5,
      "AR": 2.5,
      "I": 0
     }
    },
    {
     "codigo": "1.2",
     "texto": "Las entradas principales a la edificación y a sus ambientes interiores cuentan con fácil acceso ( Art 40 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    },
    {
     "codigo": "1.3",
     "texto": "En el establecimiento los pisos son sólidos, impermeables, antideslizantes, de fácil limpieza, desinfección y resistentes a factores ambientales y uniformes, de manera que ofrezcan continuidad para evitar tropiezos y accidentes, nivelados para facilitar el drenaje (Art 193, 194 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    },
    {
     "codigo": "1.4",
     "texto": "En el establecimiento las paredes y techos son sólidos de fácil limpieza, desinfección y resistentes a factores ambientales (Art 195 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    },
    {
     "codigo": "1.5",
     "texto": "Las redes e instalaciones eléctricas como interruptores, reguladores, lámparas y demás equipos o elementos utilizados para iluminación en áreas específicas están construidas, instaladas, mantenidas, accionadas, señalizadas y protegidas, de manera que se prevengan los riesgos de incendio y se evite el contacto con los elementos sometidos a tensión.(Art 117 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    },
    {
     "codigo": "1.6",
     "texto": "Las escaleras, rampas, son seguras, cuentan con pasamamanos y estan revestidas de material antideslizantes . (Art 47 y 48 Resolucion 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    },
    {
     "codigo": "1.7",
     "texto": "La ventilación es adecuada para el uso.(Art 197 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    },
    {
     "codigo": "1.8",
     "texto": "La iluminación es suficiente y adecuada en cantidad para su uso. (Art 196 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    }
   ],
   "peso": 30
  },
  {
   "codigo": "2",
   "titulo": "CONDICIONES SANITARIAS",
   "items": [
    {
     "codigo": "2.1",
     "texto": "El establecimiento cuenta con, servicios sanitarios dotados con los mecanismos o elementos para la higiene personal, separados por sexo, en correcto funcionamiento y en cantidad suficientes para uso de los trabajadores y visitantes (inodoros y lavamanos). (Art 50 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 10,
      "AR": null,
      "I": 0
     },
     "critico": true
    },
    {
     "codigo": "2.2",
     "texto": "El establecimiento mantiene las condiciones de en orden, aseo y cuenta con un programa de limpieza y desinfección para las instalaciones y equipos documentado e implementado (procedimientos, planillas, concentraciones y registros). (art 207 ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 6,
      "AR": 3,
      "I": 0
     }
    },
    {
     "codigo": "2.3",
     "texto": "Los elementos y productos químicos utilizados para la limpieza y desinfección se encuentran debidamente rotulados y almacenados",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    }
   ],
   "peso": 20
  },
  {
   "codigo": "3",
   "titulo": "CONDICIONES DE SANEAMIENTO",
   "items": [
    {
     "codigo": "3.1.1",
     "texto": "El establecimiento se encuentra conectado a la red del sistema de acueducto u otro sistema alternativo",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.1 ABASTECIMIENTO DE AGUA"
    },
    {
     "codigo": "3.1.2",
     "texto": "El establecimiento cuenta con suministro y acceso a agua potable (Art 165 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": null,
      "I": 0
     },
     "critico": true
    },
    {
     "codigo": "3.1.3",
     "texto": "Las instalaciones interiores para suministro estan diseñadas y construidas para su funcionamiento normal con dotación de servicio continuo y presión suficiente de servicio en todos los sitios de consumo ( Art 10 numeral 2 Decreto 1575 de 2007)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "3.1.4",
     "texto": "El establecimiento cuenta con tanques para el almacenamiento de agua potable debidamente protegidos y con capacidad suficiente para garantizar el suministro en la totalidad de sus instalaciones. (Art 10 Decreto 1575 de 2007)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "3.1.5",
     "texto": "El establecimiento realiza semestralmente o cuando este visiblemente sucio el lavado y desinfección de los tanques de almacenamiento de agua potable, (revisar soportes).(Art 10 Decreto 1575 de 2007)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "3.2.1",
     "texto": "Las aguas residuales generadas por el establecimiento son vertidos al alcantarillado u otro sistema alternativo. (Art 36 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.2 MANEJO Y DISPOSICIÓN DE VERTIMIENTOS"
    },
    {
     "codigo": "3.2.2",
     "texto": "Las instalaciones para evacuación de residuos líquidos están diseñadas y construidas para que permitan escurrimiento, eviten obstrucciones, impida el paso de gases y animales de la red pública al interior, no permitan el vaciamiento, el escape de líquido o la formación de depósitos en el interior de las tuberías y finalmente, se evite la conexión o interconexión con tanques de almacenamiento y sistemas de agua potable",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "3.3.1",
     "texto": "Cuenta con programa para el manejo y gestión integral de sus residuos sólidos documentado e implementado",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.3 MANEJO DE RESIDUOS SOLIDOS"
    },
    {
     "codigo": "3.3.2",
     "texto": "El área para el almacenamiento de residuos cumple con condiciones sanitarias",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    },
    {
     "codigo": "3.3.3",
     "texto": "Cuenta con recipientes de material rígido que facilita su limpieza y desinfección e identificados para el manejo de residuos y da cumplimiento al código de colores",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "3.4.1",
     "texto": "Existe un programa de manejo integral de plagas documentado e implementado (Art 201 y Art 593 Ley 09 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     },
     "subtitulo": "3.4 MANEJO INTEGRADO DE PLAGAS"
    },
    {
     "codigo": "3.4.2",
     "texto": "En el establecimiento no se evidencia la presencia de plagas o daños ocasionados por éstas y se establecen medidas preventivas para el control y propagación (Art 168 Ley 09 de 79)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 5,
      "AR": null,
      "I": 0
     },
     "critico": true
    }
   ],
   "peso": 30
  },
  {
   "codigo": "4",
   "titulo": "CONDICIONES DE SEGURIDAD-GESTION DEL RIESGO",
   "items": [
    {
     "codigo": "4.1",
     "texto": "Existe plan de gestión del riesgo de desastres documentado e implementado .(Artículo 2.3.1.5.2.1 Decreto 2157 de 2017)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 4,
      "AR": 2,
      "I": 0
     }
    },
    {
     "codigo": "4.2",
     "texto": "Se encuentran claramente señalizadas las diferentes áreas y secciones en cuanto a acceso y circulación de personas, servicios, seguridad, salidas de emergencia, etc. (Art 206 Ley 9 de 1979) (Art 52 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    },
    {
     "codigo": "4.3",
     "texto": "El establecimiento tiene alarma de emergencia.(Art 52 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 2,
      "AR": 1,
      "I": 0
     }
    },
    {
     "codigo": "4.4",
     "texto": "Las escaleras cuentan con cinta antideslizante, franja foto lumínica y pasamanos.(Art 48 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    },
    {
     "codigo": "4.5",
     "texto": "La institución cuenta con extintores o gabinetes contra incendios cargados y debidamente señalizados en perfecto estado de funcionamiento. (Art 52 Resolución 14861 de 1985)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 5,
      "AR": 2.5,
      "I": 0
     }
    },
    {
     "codigo": "4.6",
     "texto": "Existe botiquín de primeros auxilios.(Art 127 Ley 9 de 1979)",
     "norma": "",
     "na": true,
     "puntos": {
      "A": 3,
      "AR": 1.5,
      "I": 0
     }
    }
   ],
   "peso": 20
  }
 ]
}
