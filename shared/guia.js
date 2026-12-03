// Guía de uso por módulo (novedad «guia-por-modulo») y aviso corto «Novedades». Solo funciones puras, sin dependencias.
// Cada módulo explica cómo se usa, una sola vez: pasos cortos (título ≤4 palabras, texto ≤14) que señalan un data-guia de la pantalla.
//   novedad  el paso solo sale si esa función está aprobada
//   perm     el paso solo sale a quien tiene ese permiso (o alguno, si es una lista)
//   objetivo un data-guia, o una lista de alternativas (se señala el primero que exista); sin objetivo, el paso es solo un texto
//   ejemplo  { etiqueta?, filas:[{ principal, secundario?, marca? }] }: datos inventados que la guía muestra (novedad «guia-con-ejemplos») si lo que explica aún no existe
//   objetivoConEjemplos  objetivo que solo se usa con la novedad «guia-con-ejemplos» (sin ella, el paso sigue siendo solo texto)
//   ejemploPasos  ejemplo ilustrativo que solo se usa con la novedad «guia-pasos-completos»: para pasos cuya pantalla solo existe dentro de un acta abierta (siempre se muestra, sin esperar a que falte el objetivo)
//   llevaA / objetivoActa  solo con la novedad «guia-lleva-al-acta»: el paso lleva al acta REAL más reciente (borrador o finalizada) y señala ahí objetivoActa; si no hay ninguna, muestra su ejemplo
//   conNovedad / sinNovedad / objetivoRecorre / nivelEvid  solo con la novedad «guia-recorre-carpetas»: el paso solo sale con ella (conNovedad) o solo sin ella (sinNovedad); objetivoRecorre señala algo propio del paso; nivelEvid entra de verdad a ese nivel de las carpetas de Evidencias
//   objetivoExacto / preparar / ejemploExacto  solo con la novedad «guia-senala-lo-exacto»: el elemento preciso que nombra el paso (no su contenedor), lo que hay que abrir o elegir para verlo («preparar») y, si no existe, el ejemplo rotulado
//   fijo     el objetivo es un control que siempre existe (no es de una lista de datos)
//   ruta     opcional en el paso: otra pantalla del mismo módulo
//   soloPropia / fichaCon  solo en GUIA_ORDENADA: soloPropia lleva a un borrador de la propia persona; fichaCon 'rp2-sin-numero' lleva a una ficha con una adición sin número del RP 2 (si no hay, el ejemplo)
//   llevaATambien  solo en GUIA_ORDENADA: si no hay una acta en el estado de llevaA (y propia), el paso abre la acta en ese otro estado (la más reciente que la persona ve); la pantalla de una acta finalizada trae las mismas secciones, en solo lectura
//   conNovedad puede ser una lista (deben estar todas aprobadas); formato: 'inspeccion'  solo en GUIA_ORDENADA: el paso solo abre actas de ese tipo de formato (los demás formatos no tienen esa sección)
//   sinPerm  solo en GUIA_ORDENADA: el paso NO sale a quien tiene ese permiso (p. ej. el administrador general no ve «Tus datos»)
//   guia-ordenada  novedad que cambia TODA la guía por GUIA_ORDENADA (hecha desde cero, módulo por módulo): sin ella se usa GUIA tal cual; con ella, solo GUIA_ORDENADA. Cada paso de GUIA_ORDENADA usa los mismos campos de arriba

import { PAGINAS_LEGALES } from './legal.js' // NOVEDAD:guia-legal-solo-visible

//   soloConLegales  NOVEDAD:guia-legal-solo-visible: con ella, el paso sale solo si hay alguna página legal aprobada (si no, la sección no se pinta)
//   textoCon  { novedad, texto }: con esa novedad aprobada, el paso dice ese texto (mismo resaltado, sin sumar pasos)

export const GUIA = [
  {
    modulo: 'inicio',
    ruta: '/inicio',
    titulo: 'Inicio',
    pasos: [
      { fijo: true, objetivo: 'inicio-acciones', titulo: 'Accesos rápidos', texto: 'Desde aquí vas directo a lo que más usas.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, novedad: 'notificaciones', objetivo: 'campana', titulo: 'Tus avisos', texto: 'La campana te avisa de lo pendiente; toca un aviso para ir a él.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, soloVisible: true, objetivo: 'descargar-app', titulo: 'Descargar la app', texto: 'Instala la app en tu celular Android.' },
      { objetivoExacto: ['inicio-cifras'], objetivo: 'inicio-resumen', novedad: 'inicio-dashboard', titulo: 'Tu resumen', texto: 'Tus actas y visitas de un vistazo.', ejemplo: { filas: [{ principal: 'Actas este mes: 12', secundario: 'Finalizadas 9 · Borradores 3' }, { principal: 'Visitas este mes: 7', secundario: 'Última: Valledupar, 05/11/2026' }] } },
      // NOVEDAD:sin-senal-lectura — solo sale en la app para Android
      { conNovedad: 'sin-senal-lectura', novedad: 'sin-senal-lectura', objetivo: 'aviso-sin-senal', titulo: 'Entra sin señal', texto: 'Sin señal la app abre y este aviso dice de cuándo es.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un aviso real', filas: [{ principal: 'Sin conexión: ves lo último guardado', secundario: '05/11/2026 9:30 a. m.', marca: 'Ejemplo' }] } },
      { fijo: true, objetivo: 'menu-cuenta', titulo: 'Tu cuenta', texto: 'Aquí ves con qué usuario estás y cierras la sesión.' },
    ],
  },
  {
    modulo: 'actas',
    ruta: '/actas',
    titulo: 'Actas',
    pasos: [
      { ruta: '/nueva', fijo: true, objetivo: 'elegir-formato', titulo: 'Elige el formato', texto: 'Escoge qué documento vas a llenar.' },
      { fijo: true, objetivo: 'actas-nueva', titulo: 'Nueva acta', texto: 'Toca aquí, elige el formato y marca la visita y el municipio.' },
      { sinNovedad: 'acta-fecha-del-dia', llevaA: 'borrador', objetivoActa: ['acta-firmas', 'acta-finalizar'], titulo: 'Llena y firma', texto: 'Completa los datos, haz que firmen y toca «Finalizar».', ejemploPasos: { etiqueta: 'Dentro de un acta abierta', filas: [{ principal: 'Datos del establecimiento', secundario: 'Restaurante El Fogón · Valledupar', marca: 'Lleno' }, { principal: 'Firma de quien atiende', secundario: 'Marta Peña · 05/11/2026', marca: 'Firmado' }, { principal: 'Finalizar', secundario: 'El acta recibe su número SSD-SA-2026-014', marca: 'Listo' }] } },
      // NOVEDAD:acta-fecha-del-dia — sustituye al anterior (no suma pasos)
      { conNovedad: 'acta-fecha-del-dia', novedad: 'acta-fecha-del-dia', llevaA: 'borrador', objetivoActa: 'acta-fecha', titulo: 'Llena y firma', texto: 'La fecha ya viene fija; completa, firmen y toca «Finalizar».', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Fecha · 05/11/2026', secundario: 'El día en que se creó el acta', marca: 'Fija' }] } },
      { llevaA: 'finalizada', objetivoActa: 'acta-ver-pdf', titulo: 'PDF y envío', texto: 'Con el acta finalizada, descarga el PDF o envíala por correo.', ejemploPasos: { etiqueta: 'Con el acta finalizada', filas: [{ principal: 'Descargar PDF', secundario: 'SSD-SA-2026-014 · igual al formato oficial' }, { principal: 'Enviar al correo', secundario: 'persona@ejemplo.com · Enviar con el PDF' }] } },
      { conNovedad: 'acta-correo-varios', llevaA: 'finalizada', objetivoActa: 'acta-enviar', titulo: 'Varios correos', texto: 'Escribe o pega hasta 5 correos; cada uno recibe el suyo.', ejemploPasos: { etiqueta: 'Con el acta finalizada (ejemplo)', filas: [{ principal: 'Enviar al correo (2 de 5)', secundario: 'a@ejemplo.com × · b@ejemplo.com ×' }, { principal: 'Enviar con el PDF', secundario: 'Enviado a a@ejemplo.com, b@ejemplo.com' }] } },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'actas-filtro', titulo: 'Filtra tus actas', texto: 'Mira solo borradores o solo finalizadas.' },
      // NOVEDAD:filtro-por-concepto — señala la fila de botones de concepto de Actas
      { ruta: '/actas', fijo: true, conNovedad: 'filtro-por-concepto', novedad: 'filtro-por-concepto', objetivo: 'filtro-concepto', titulo: 'Filtra por concepto', texto: 'Mira solo las actas favorables, con requerimientos o desfavorables.' },
      // NOVEDAD:actas-corrector-ortografico
      { textoCon: { novedad: 'corrector-toda-el-acta', texto: 'Revisa toda el acta; pasa por cada error y elige la sugerencia.' } /* NOVEDAD:corrector-toda-el-acta */, conNovedad: 'actas-corrector-ortografico', novedad: 'actas-corrector-ortografico', llevaA: 'borrador', objetivoActa: 'acta-corrector', titulo: 'Corrige al escribir', texto: 'Si escribes mal una palabra, toca la corrección que sale.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'observasion', secundario: 'Propuesta: observación', marca: 'Cambiar' }] } },
      // NOVEDAD:sin-senal-formatos — solo sale en la app para Android
      { conNovedad: 'sin-senal-formatos', fijo: true, novedad: 'sin-senal-formatos', objetivo: 'actas-nueva', titulo: 'Formatos que vuelven', texto: 'Si faltan sin señal, vuelven solos con ella o tocando aquí.' },
      { objetivoExacto: ['actas-fila'], objetivo: 'actas-lista', titulo: 'Tus actas', texto: 'Toca una acta para abrirla. Los borradores se siguen llenando.', ejemplo: { filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar, 05/11/2026', marca: 'Finalizada' }, { principal: 'SSD-SA-2026-015 · Tienda La Esperanza', secundario: 'Aguachica, 06/11/2026', marca: 'Borrador' }] } },
      // NOVEDAD:autoguardado-reintento
      { novedad: 'autoguardado-reintento', llevaA: 'borrador', objetivoActa: 'acta-autoguardado', titulo: 'Se guarda solo', texto: 'Sin internet se reintenta solo; si el servidor la rechaza, dice por qué.', textoCon: { novedad: 'guardado-sin-pisar', texto: 'Se reintenta solo; si cambió en otro equipo, avisa sin pisarla.' } /* NOVEDAD:guardado-sin-pisar */, ejemploPasos: { etiqueta: 'Dentro de un acta abierta', filas: [{ principal: 'Sin conexión, se guardará solo cuando vuelva', secundario: 'Lo escrito no se pierde', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-lectura — solo sale en la app para Android
      { conNovedad: 'sin-senal-lectura', sinNovedad: 'sin-senal-actas', novedad: 'sin-senal-lectura', objetivo: 'actas-lista', titulo: 'Actas sin señal', texto: 'Sin señal puedes verlas; para cambiarlas necesita conexión.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Acta 000 · Establecimiento de Ejemplo', secundario: 'Copia guardada en este teléfono', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-actas — solo sale en la app para Android
      { conNovedad: 'sin-senal-actas', novedad: 'sin-senal-actas', sinPerm: 'actas.descartar', objetivo: 'actas-pendientes', titulo: 'Haz actas sin señal', texto: 'Créalas y finalízalas sin señal; aquí esperan hasta subir con número.', textoCon: { novedad: 'sin-senal-pdf', texto: 'Créalas sin señal; aquí esperan. Ábrelas para ver su PDF.' } /* NOVEDAD:sin-senal-pdf */, ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Pendiente de número · Establecimiento de Ejemplo', secundario: 'Sin subir: se sube sola cuando haya señal', marca: 'Ejemplo' }] } },
      { conNovedad: 'sin-senal-actas', novedad: 'sin-senal-actas', perm: 'actas.descartar', objetivo: 'actas-pendientes', titulo: 'Haz actas sin señal', texto: 'Créalas sin señal; aquí esperan. «Descartar» quita lo no subido.', textoCon: { novedad: 'sin-senal-pdf', texto: 'Aquí esperan; ábrelas y mira su PDF. «Descartar» quita lo no subido.' } /* NOVEDAD:sin-senal-pdf */, ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Pendiente de número · Establecimiento de Ejemplo', secundario: 'Sin subir: se sube sola cuando haya señal', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-correo — solo sale en la app para Android
      { conNovedad: 'sin-senal-correo', novedad: 'sin-senal-correo', objetivo: 'correos-cola', titulo: 'Correos en cola', texto: 'Sin señal, el correo del acta espera aquí y sale solo.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un correo real', filas: [{ principal: 'Correo para persona@ejemplo.com', secundario: 'En cola: saldrá cuando vuelva la señal', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-fotos — solo sale en la app para Android
      { conNovedad: ['sin-senal-fotos', 'evidencias'], novedad: 'sin-senal-fotos', objetivo: 'fotos-cola', titulo: 'Fotos en cola', texto: 'Sin señal, las fotos esperan aquí y suben solas.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una foto real', filas: [{ principal: 'Foto del acta · Establecimiento de Ejemplo', secundario: 'En cola: subirá cuando vuelva la señal', marca: 'Ejemplo' }] } },
    ],
  },
  {
    modulo: 'visitas',
    ruta: '/visitas',
    titulo: 'Visitas',
    pasos: [
      { fijo: true, objetivo: 'visitas-mapa', titulo: 'El mapa', texto: 'Tu ubicación se ve en tiempo real. Toca el mapa para marcar un punto.' },
      { fijo: true, objetivo: 'visitas-tipo', titulo: 'Registra la visita', texto: 'Elige el tipo y guarda: queda tu nombre, fecha y hora.' },
      { objetivoExacto: ['visitas-fila'], objetivo: 'visitas-lista', titulo: 'Consulta', texto: 'Aquí ves las visitas registradas, también en el mapa.', ejemplo: { filas: [{ principal: 'Inspección sanitaria', secundario: 'Luis Gutiérrez · Valledupar, 05/11/2026 9:30 a. m.' }, { principal: 'Seguimiento', secundario: 'Marta Peña · Pueblo Bello, 04/11/2026 2:10 p. m.' }] } },
      { fijo: true, objetivo: 'visitas-filtro', novedad: 'visitas-ver-equipo', perm: 'visitas.ver', titulo: 'Visitas del equipo', texto: 'Filtra para ver las visitas de tu equipo.' },
    ],
  },
  {
    modulo: 'evidencias',
    ruta: '/evidencias',
    titulo: 'Evidencias',
    pasos: [
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', titulo: 'Carpetas', texto: 'Entra por componente y tipo de acta hasta llegar a las fotos.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA)', secundario: 'Acta de inspección · 2026 · 14 fotos' }, { principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar · NIT 900.000.000-0' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', novedad: 'evidencias-por-anio', titulo: 'Por año', texto: 'Dentro de cada componente, las actas se ordenan por año.', ejemplo: { filas: [{ principal: '2026', secundario: '38 actas' }, { principal: '2025', secundario: '121 actas' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', titulo: 'Buscar', texto: 'Busca por número de acta, establecimiento o NIT.', ejemplo: { etiqueta: 'Buscas «Fogón»', filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar · NIT 900.000.000-0' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivoConEjemplos: 'evidencias-filtro', novedad: 'evidencias-descargar', titulo: 'Fotos', texto: 'Abre una foto para verla completa y descargarla.', ejemplo: { filas: [{ principal: 'Foto 1 · Cocina y nevera', secundario: 'Tomada el 05/11/2026 · Descargar' }, { principal: 'Foto 2 · Área de lavado', secundario: 'Tomada el 05/11/2026 · Descargar' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Componente', objetivo: 'evid-carpetas', titulo: 'Carpetas', texto: 'Toca una carpeta para entrar a cada componente.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA)', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Año', novedad: 'evidencias-por-anio', objetivo: 'evid-carpetas', titulo: 'Por año', texto: 'Dentro del componente, entra a la carpeta del año.', ejemplo: { filas: [{ principal: '2026', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Subcomponente', objetivo: 'evid-carpetas', titulo: 'Por subcomponente', texto: 'Después, entra a la carpeta del subcomponente.', ejemplo: { filas: [{ principal: 'Alimentos', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Persona', objetivo: 'evid-carpetas', titulo: 'Por persona', texto: 'Luego, entra a la carpeta de quien hizo las actas.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'inicio', objetivo: 'evid-buscar', titulo: 'Buscar', texto: 'Aquí buscas por número de acta, establecimiento o NIT.', ejemplo: { etiqueta: 'Buscas «Fogón»', filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar' }] } },
      // NOVEDAD:filtro-por-concepto — señala la fila de botones de concepto de Evidencias
      { ruta: '/evidencias', fijo: true, novedad: 'filtro-por-concepto', objetivo: 'filtro-concepto', titulo: 'Filtra por concepto', texto: 'Mira solo las actas favorables, con requerimientos o desfavorables.' },
      // NOVEDAD:evidencias-filtro-persona
      { ruta: '/evidencias', fijo: true, conNovedad: 'evidencias-filtro-persona', novedad: 'evidencias-filtro-persona', objetivo: 'evid-persona', titulo: 'Escoge la persona', texto: 'Mira las evidencias de quien las cargó.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no son personas reales', filas: [{ principal: 'Quién cargó evidencias', secundario: 'Persona de Ejemplo', marca: 'Escoger' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'fotos', novedad: 'evidencias-descargar', objetivo: 'evid-fotos', titulo: 'Fotos', texto: 'Toca una foto para verla completa y descargarla.', ejemplo: { filas: [{ principal: 'Foto 1 · Cocina y nevera', secundario: 'Tomada el 05/11/2026' }] } },
    ],
  },
  {
    modulo: 'usuarios',
    ruta: '/usuarios',
    titulo: 'Usuarios',
    pasos: [
      { fijo: true, objetivo: ['usuarios-crear', 'usuarios-nuevo'], titulo: 'Crear una persona', texto: 'Escribe su nombre y usuario, y una contraseña para empezar.' },
      { objetivoExacto: ['usuarios-persona'], objetivo: 'usuarios-lista', titulo: 'Cada persona', texto: 'En su tarjeta: contraseña nueva, activar o desactivar.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'luis.gutierrez · Activo', marca: 'Contraseña nueva' }, { principal: 'Marta Peña — Inspectora', secundario: 'marta.pena · Desactivada' }] } },
      { objetivoExacto: ['usuarios-revisar', 'usuarios-filtro-identidad'], objetivoRecorre: ['usuarios-revisar', 'usuarios-lista'], objetivo: 'usuarios-lista', novedad: 'identidad-verificacion', titulo: 'Revisar identidad', texto: 'Cuando alguien envía su cédula y foto, la revisas aquí.', ejemplo: { filas: [{ principal: 'Marta Peña — Inspectora', secundario: 'Cédula y foto enviadas el 05/11/2026', marca: 'Por revisar' }] } },
    ],
  },
  {
    modulo: 'componentes',
    ruta: '/componentes',
    titulo: 'Componentes',
    pasos: [
      { fijo: true, objetivo: 'componentes-nuevo', titulo: 'Crear componente', texto: 'Ponle nombre y sigla: la sigla va en el número del acta.' },
      { objetivoExacto: ['subcomponentes-primero'], objetivo: 'subcomponentes', novedad: 'equipo-subcomponentes', titulo: 'Subcomponentes', texto: 'Cada componente se divide en subcomponentes.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA) — 3 subcomponentes', secundario: 'Alimentos, Agua, Residuos' }, { principal: 'Salud Pública (SP) — 2 subcomponentes', secundario: 'Vacunación, Vigilancia' }] } },
      { objetivoExacto: ['formatos-elegir'], objetivo: 'componente-formatos', novedad: 'formatos-por-componente', titulo: 'Formatos', texto: 'Elige qué formatos de acta usa cada uno.', ejemplo: { filas: [{ principal: 'Alimentos', secundario: 'Acta de inspección · Acta de toma de muestras' }] } },
      { objetivoExacto: ['componentes-persona'], objetivo: 'componentes-personas', titulo: 'Personas', texto: 'Asigna cada persona a su componente.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'Salud Ambiental (SA)' }, { principal: 'Marta Peña — Inspectora', secundario: 'Salud Ambiental (SA)' }] } },
    ],
  },
  {
    modulo: 'permisos',
    ruta: '/permisos',
    titulo: 'Permisos',
    pasos: [
      { objetivoExacto: ['permisos-casillas'], preparar: 'permisos', objetivo: 'permisos-tabla', titulo: 'Permisos de cada quien', texto: 'Marca las casillas; se guarda al instante.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'Ver actas ✓ · Crear actas ✓ · Usuarios ✗' }] } },
      { objetivoExacto: ['permisos-plantillas'], preparar: 'permisos', ejemploExacto: { etiqueta: 'Ejemplo', filas: [{ principal: 'Plantillas', secundario: 'Aplica una y ajusta casilla por casilla' }] }, objetivoRecorre: ['permisos-plantillas', 'permisos-tabla'], objetivo: 'permisos-tabla', novedad: 'permisos-plantillas', fijo: true, perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Plantillas', texto: 'Aplica una plantilla para dar varios permisos de una vez.' },
      { objetivoExacto: ['permisos-lider'], preparar: 'permisos', ejemploExacto: { etiqueta: 'Ejemplo', filas: [{ principal: '¿Es la líder de Alimentos? Sí / No', secundario: 'Marca a quien lidera el subcomponente' }] }, objetivo: 'permisos-tabla', novedad: 'equipo-subcomponentes', fijo: true, perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Líder', texto: 'Una líder ve las actas de su subcomponente.' },
      { objetivoExacto: ['admin-permisos'], preparar: 'admins', objetivo: 'admin-permisos', novedad: 'admin-permisos-en-permisos', perm: 'usuarios.admin', titulo: 'Administradores de componente', texto: 'Elige a la persona y marca lo que puede hacer.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Administrador de Salud Ambiental', secundario: 'Crear personas ✓ · Ver historial ✗' }] } },
    ],
  },
  {
    modulo: 'historial',
    ruta: '/historial',
    titulo: 'Historial',
    pasos: [
      { fijo: true, objetivo: 'historial-filtros', titulo: 'Filtros', texto: 'Filtra por persona, movimiento o fecha.' },
      { objetivoExacto: ['historial-fila'], objetivo: 'historial-lista', titulo: 'Cada movimiento', texto: 'Qué se hizo, cuándo y desde qué IP.', ejemplo: { filas: [{ principal: 'Acta finalizada · 05/11/2026 9:42 a. m.', secundario: 'IP 203.0.113.24' }, { principal: 'Ingreso al sistema · 05/11/2026 8:01 a. m.', secundario: 'IP 203.0.113.24' }] } },
      { objetivoExacto: ['historial-quien'], objetivo: 'historial-lista', novedad: 'historial-quien-a-quien', titulo: 'Quién y a quién', texto: 'Dice quién lo hizo y sobre quién.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez desactivó a Marta Peña', secundario: '04/11/2026 3:15 p. m.' }] } },
      // NOVEDAD:historial-detalle-completo
      { objetivoExacto: ['historial-detalle'], objetivo: 'historial-lista', novedad: 'historial-detalle-completo', titulo: 'Todo el detalle', texto: 'Dice qué cambió, de qué a qué, el resultado y desde dónde.', ejemplo: { filas: [{ principal: 'Quitó el permiso «Ver visitas de todos» y agregó «Evidencias»', secundario: 'Resultado: Hecho · Chrome 120 · Windows' }] } },
      // NOVEDAD:historial-sin-correo
      { objetivo: 'historial-lista', novedad: 'historial-sin-correo', titulo: 'Correos tapados', texto: 'Los movimientos nuevos muestran los correos tapados.', ejemplo: { filas: [{ principal: 'Envió el acta por correo a p******@ejemplo.com', secundario: '05/11/2026 9:42 a. m.', marca: 'Ejemplo' }] } },
      { objetivo: 'historial-paginas', novedad: 'historial-paginado', titulo: 'Pasa de página', texto: 'Usa «Anterior» y «Siguiente» para ver los movimientos de 10 en 10.', fijo: true },
    ],
  },
  // NOVEDAD:contratos-mi-ficha — solo para quien es titular de un contrato (la ruta ya lo exige)
  {
    modulo: 'mi-contrato',
    ruta: '/mi-contrato',
    titulo: 'Mi contrato',
    pasos: [
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'mi-contrato-ficha', titulo: 'Mi contrato', texto: 'Esta es tu sección: es solo para consultar.' },
      { fijo: true, novedad: 'contratos-mi-ficha', conNovedad: 'almacen-pdf-neutro', objetivo: 'mi-contrato-pdfs', titulo: 'Mis documentos', texto: 'Si hay PDF guardados, tócalos para descargarlos.' },
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'ficha-cdp', titulo: 'CDP y rubro', texto: 'Aquí ves el CDP, el registro y el rubro.' },
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'ficha-cronograma', titulo: 'Tus pagos', texto: 'Revisa cada pago de tu contrato y su periodo.' },
    ],
  },
  // NOVEDAD:guia-contratos — el módulo «Contratos» solo existe con sus novedades (cada paso lleva su novedad y su permiso; la ruta ya exige contratos-carga): sin ellas la guía queda como antes
  {
    modulo: 'contratos',
    ruta: '/contratos',
    titulo: 'Contratos',
    pasos: [
      { fijo: true, novedad: 'contratos-carga', objetivo: 'contratos-lista', titulo: 'Contratos cargados', texto: 'Cada fila es un contrato: tócala para abrir su ficha.' },
      { fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-cargar', titulo: 'Cargar contratos', texto: 'Toca aquí para subir los PDF de los contratos iniciales.' },
      { ruta: '/contratos/cargar', fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-origen', titulo: 'Carpeta, ZIP o PDF', texto: 'Elige hasta 30 PDF por tanda; si son más, cárgalos en tandas.' },
      { fijo: true, novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'cargar-actas', titulo: 'Cargar actas', texto: 'Toca aquí para subir las actas de inicio de contratos ya cargados.' },
      { ruta: '/contratos/actas', fijo: true, novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'actas-origen', titulo: 'Carpeta con las actas', texto: 'Toca «Carpeta» para elegir hasta 30 actas; también hay ZIP y PDF sueltos.' },
      { ruta: '/contratos/actas', novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'actas-vista-previa', titulo: 'Vista previa', texto: 'Cada acta sale con sus datos y advertencias: corrige lo marcado «Error».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Acta SSD-0000 · contrato 000123', secundario: '2 por revisar · cronograma de 6 pagos', marca: 'Revisar' }] } },
      { fijo: true, novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-lote', titulo: 'Enviar a varias personas', texto: 'Manda el enlace a quienes ya tienen contrato y acta (hasta 30).' },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-correo', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-correo', titulo: 'Correo de la persona', texto: 'En la ficha del contrato confirma o escribe el correo de la persona.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Correo de la persona: persona@ejemplo.com', secundario: 'Se confirma o se corrige antes de enviar' }] } },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-enviar', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-enviar', titulo: 'Enviar el enlace', texto: 'Toca «Enviar enlace de primer ingreso»: sirve una vez y vence en 7 días.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una cuenta real', filas: [{ principal: 'Contrato 000123 · Persona de Ejemplo', secundario: 'Cuenta: Enlace enviado · vence en 7 días', marca: 'Enviado' }] } },
      // NOVEDAD:contratos-adiciones — solo a quien carga adiciones
      { fijo: true, novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'cargar-adiciones', titulo: 'Cargar adiciones', texto: 'Toca aquí para subir adiciones de contratos con acta.' },
      { ruta: '/contratos/adiciones', fijo: true, novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-origen', titulo: 'Carpeta con las adiciones', texto: 'Toca «Carpeta» para elegir hasta 30 adiciones; también hay ZIP y PDF.' },
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-vista-previa', titulo: 'Vista previa', texto: 'Cada adición muestra su nuevo fin, sus pagos y advertencias: corrige los «Error».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Adición 1 · contrato 000123', secundario: 'Nuevo fin: 22/12/2026 · 3 pagos nuevos', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-fechas — solo a quien carga adiciones; señala la vista previa real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-fechas', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-cdp', titulo: 'CDP y fecha leídos', texto: 'El CDP se lee también con fecha en números; si falta, sale «Revisar».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'CDP 0000 · fecha 05/11/2026', secundario: 'Suscripción de la adición: 06/11/2026', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-rp2-valor — solo a quien carga adiciones; señala el bloque «RP 2 de la adición» de la vista previa real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-rp2-valor', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-rp2', titulo: 'Valor del RP 2', texto: 'Su valor sale lleno con el de la adición; el número lo escribes tú.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'RP 2 número 0000 · valor $ 1.000.000', secundario: 'Igual al valor de la adición', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-pago-unico — solo a quien carga adiciones; primero la vista previa real y luego el cronograma de la ficha real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-pago-unico', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-pagos', titulo: 'Pagos y su RP', texto: 'Cada pago dice su RP; el mes donde cambia el RP es un pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Pago 9 · $ 1.000.000 · un solo pago', secundario: 'Sale del RP 1 y RP 2: 3 días del RP 1 y 27 días del RP 2', marca: 'Revisar' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-cronograma', novedad: 'contratos-adiciones-pago-unico', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'ficha-cronograma', titulo: 'Cronograma de pagos', texto: 'Cada pago dice su RP; el mes del cambio sale como un solo pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Pago 9 · Periodo 01/10 al 31/10 · Sale del RP 1 y RP 2', secundario: 'Se paga todo junto; el reparto solo informa', marca: 'Ejemplo' }] } },
      // NOVEDAD:contratos-cronograma-saldos — los saldos de la ficha solo a quien ve montos; «¿Alcanza el CDP?» solo a quien carga adiciones
      { llevaA: 'contrato', objetivoActa: 'ficha-saldos', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.ver', 'contratos.actas', 'contratos.adiciones', 'contratos.pagos'], objetivo: 'ficha-saldos', titulo: 'Saldos RP y CDP', texto: 'Lo asignado, pagado y disponible de cada RP y de su CDP.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 3.000.000 · disponible $ 1.000.000', secundario: 'Según los RP cargados: RP 1 + RP 2', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-cdp-alcanza', titulo: '¿Alcanza el CDP?', texto: 'Muestra el saldo del CDP y pregunta cómo se cubre si no cabe.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'El CDP no alcanza: ¿cubre todo el CDP nuevo o se dividen?', secundario: 'Escribe el CDP nuevo (número, valor y fecha)', marca: 'Revisar' }] } },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-valor-contrato', titulo: 'Valor del contrato', texto: 'Lo que cambia con la adición es el valor del contrato: antes y después.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Valor del contrato: antes $ 3.000.000 → después $ 4.000.000', secundario: 'El valor del RP 2 va aparte', marca: 'Ejemplo' }] } },
      // NOVEDAD:adiciones-rp2-numero-despues — solo a quien carga adiciones; señala el bloque «RP 2 de la adición» de la vista previa real
      { ruta: '/contratos/adiciones', novedad: 'adiciones-rp2-numero-despues', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-rp2', titulo: 'Guarda sin el número', texto: 'Si aún no lo tienes, guarda y escríbelo después.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'RP 2 sin número · valor $ 1.000.000', secundario: 'Se puede guardar sin número', marca: 'Revisar' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-rp2-numero', novedad: 'adiciones-rp2-numero-despues', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'ficha-rp2-numero', titulo: 'Número del RP 2', texto: 'Cuando lo tengas, escríbelo aquí.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Adición 1 · RP 2: sin número', secundario: 'Escribe el número y toca «Escribir número»', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-pagos-marcados — solo a quien tiene el permiso de marcar pagos; lleva a la ficha real y señala el botón del pago
      { llevaA: 'contrato', objetivoActa: 'ficha-pagar', novedad: 'contratos-pagos-marcados', perm: ['usuarios.admin', 'contratos.pagos'], objetivo: 'ficha-pagar', titulo: 'Marcar pagos', texto: 'Del día 1 al 10 del mes siguiente; marcarlo es el registro del pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Pago 1 · Periodo 01/01 al 31/01', secundario: 'Marcar como pagado · fecha de pago real (opcional)', marca: 'Ejemplo' }] } },
      // NOVEDAD:pdf-guardado-cargas — solo a quien carga ese tipo de documento; señala la casilla de la vista previa real (o el título de la vista previa y un ejemplo rotulado si aún no hay nada cargado)
      { ruta: '/contratos/cargar', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: ['guardar-pdf', 'contratos-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/actas', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.actas'], objetivo: ['guardar-pdf', 'actas-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/adiciones', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: ['guardar-pdf', 'adiciones-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      // NOVEDAD:contratos-ficha-unica — solo a quien ve fichas; lleva a la ficha real
      { llevaA: 'contrato', objetivoActa: 'ficha-cdp', novedad: 'contratos-ficha-unica', perm: ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'], objetivo: 'ficha-cdp', titulo: 'CDP y rubro', texto: 'El CDP con su valor, el RP y el rubro salen del acta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 8.000.000 · según el acta', secundario: 'El contrato dice otra forma de pago: vale la del acta', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-elegir-dato — solo a quien puede elegir; lleva a la ficha real
      { llevaA: 'contrato', objetivoActa: 'ficha-elegir', novedad: 'contratos-elegir-dato', perm: ['usuarios.admin', 'contratos.actas', 'contratos.cargar'], objetivo: 'ficha-elegir', titulo: 'Elegir el dato', texto: 'Si no coinciden, toca el botón del que vale.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Forma de pago: contrato «Mensual», acta «Pago único»', secundario: 'Vale el del acta (automático)', marca: 'Elegir' }] } },
      // NOVEDAD:contratos-textos-recogidos — solo a quien ve fichas; lleva a la ficha real
      { llevaA: 'contrato', conNovedad: 'contratos-textos-recogidos', objetivoActa: 'ficha-texto-largo', novedad: 'contratos-textos-recogidos', perm: ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'], objetivo: 'ficha-texto-largo', titulo: 'Textos más cortos', texto: 'Toca «Ver todo» para leerlos por párrafos.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Forma de pago: EL DEPARTAMENTO PAGARÁ…', secundario: 'Recortado; se abre por párrafos', marca: 'Ver todo' }] } },
    ],
  },
  // NOVEDAD:eliminar-logico — el módulo «Eliminados» solo existe con su novedad y para el administrador general (la ruta ya lo exige)
  {
    modulo: 'eliminados',
    ruta: '/eliminados',
    titulo: 'Eliminados',
    pasos: [
      { ruta: '/usuarios', objetivoExacto: ['usuarios-eliminar'], objetivo: 'usuarios-lista', novedad: 'eliminar-logico', perm: 'usuarios.admin', titulo: 'Eliminar a una persona', texto: 'Escribe su cédula para confirmar; se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Eliminar a Persona de Ejemplo', secundario: 'Caen con ella: 1 contrato, 1 acta, 3 evidencias', marca: 'Eliminar' }] } },
      // el botón vive en la ficha de cada contrato: el paso lleva a un contrato real o muestra su ejemplo rotulado
      { ruta: '/contratos', llevaA: 'contrato', objetivoActa: 'contrato-eliminar', novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'contrato-eliminar', titulo: 'Eliminar un contrato', texto: 'Cae con su acta, sus pagos y su supervisor; se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: 'Eliminar contrato 000123', secundario: 'Caen con él: su acta, 6 pagos y su supervisor', marca: 'Eliminar' }] } },
      { fijo: true, novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'eliminados-lista', titulo: 'Restaurar', texto: 'Toca «Restaurar»: vuelve con todo lo que cayó junto.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo · eliminada el 12/11/2026', secundario: 'Cayeron con ella: 1 contrato, 6 pagos', marca: 'Restaurar' }] } },
    ],
  },
  {
    modulo: 'ajustes',
    ruta: '/ajustes',
    titulo: 'Ajustes',
    pasos: [
      { fijo: true, objetivo: 'cuenta-clave', titulo: 'Mi cuenta', texto: 'Aquí cambias tu contraseña.' },
      { fijo: true, objetivo: 'mi-firma', novedad: 'firma-usuario', titulo: 'Tu firma', texto: 'Dibuja tu firma una vez; se usa en tus actas.' },
      { fijo: true, objetivo: 'foto-perfil', novedad: 'perfil-completo', titulo: 'Tu foto', texto: 'Sube tu foto de perfil.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, novedad: 'ajustes-secciones', objetivo: 'ajustes-pestanas', titulo: 'Secciones de Ajustes', texto: 'Cada pestaña es una parte de Ajustes; en el celular, desliza.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'datos-entidad', novedad: 'legal-datos-entidad', perm: 'usuarios.admin', titulo: 'Datos de la entidad', texto: 'Aquí escribes los datos de la entidad que salen en la privacidad.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'papelera', novedad: 'papelera', perm: ['usuarios.admin', 'papelera.componente'], titulo: 'Papelera', texto: 'Aquí recuperas lo que se borró.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'mis-datos', novedad: 'borrar-mis-datos', titulo: 'Tus datos', texto: 'Aquí pides descargar o borrar tus datos personales.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'legal-enlaces', titulo: 'Legal', texto: 'Aquí lees la privacidad, las cookies y los términos.', soloConLegales: true /* NOVEDAD:guia-legal-solo-visible */ },
    ],
  },
]

/**
 * Novedad «guia-ordenada»: la guía hecha desde cero, módulo por módulo y en el orden en que se usa cada pantalla (Inicio, Actas, Llenar un acta, Contratos, Usuarios, Permisos,
 * Componentes, Evidencias, Visitas, Historial, Eliminados, Ajustes). Sin la novedad no se usa: la guía sigue siendo GUIA, sin cambio alguno.
 */
export const GUIA_ORDENADA = [
  {
    modulo: 'inicio',
    ruta: '/inicio',
    titulo: 'Inicio',
    pasos: [
      { fijo: true, objetivo: 'inicio-acciones', titulo: 'Accesos de Inicio', texto: 'Cada tarjeta te lleva a una parte de la app; empieza por la grande.' },
      { objetivoExacto: ['inicio-cifras'], objetivo: 'inicio-resumen', novedad: 'inicio-dashboard', titulo: 'Tu resumen', texto: 'Tus actas y visitas del mes, de un vistazo.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no son tus cifras', filas: [{ principal: 'Actas este mes: 12', secundario: 'Finalizadas 9 · Borradores 3' }, { principal: 'Visitas este mes: 7', secundario: 'Última: 05/11/2026' }] } },
      { fijo: true, novedad: 'notificaciones', objetivo: 'campana', titulo: 'La campana', texto: 'Muestra lo pendiente; toca un aviso para ir directo a él.' },
      { fijo: true, soloVisible: true, objetivo: 'descargar-app', titulo: 'Instala la app', texto: 'Descárgala en tu celular Android para usarla en terreno.' },
      { fijo: true, objetivo: 'menu-cuenta', titulo: 'Tu cuenta', texto: 'Aquí ves con qué usuario estás y cierras la sesión.' },
      // NOVEDAD:sin-senal-lectura — solo sale en la app para Android
      { conNovedad: 'sin-senal-lectura', novedad: 'sin-senal-lectura', objetivo: 'aviso-sin-senal', titulo: 'Entra sin señal', texto: 'Sin señal la app abre y este aviso dice de cuándo es.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un aviso real', filas: [{ principal: 'Sin conexión: ves lo último guardado', secundario: '05/11/2026 9:30 a. m.', marca: 'Ejemplo' }] } },
      { fijo: true, objetivo: 'boton-guia', titulo: 'Esta guía', texto: 'Toca «?» cuando quieras ver otra vez la guía de cada módulo.' },
    ],
  },
  {
    modulo: 'actas',
    ruta: '/actas',
    titulo: 'Actas',
    pasos: [
      { sinNovedad: 'actas-formatos-completos', fijo: true, objetivo: 'actas-nueva', titulo: 'Nueva acta', texto: 'Toca aquí para crear una acta y elegir su formato.' },
      { conNovedad: 'actas-formatos-completos', ruta: '/nueva', fijo: true, objetivo: 'elegir-formato', titulo: 'Elige el formato', texto: 'Busca el documento que vas a llenar y tócalo.' },
      { conNovedad: 'actas-formatos-completos', ruta: '/nueva', novedad: 'evidencias', objetivo: 'actas-visita', titulo: 'Marca la visita', texto: 'Usa una visita de hoy o marca tu ubicación y el municipio.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una visita real', filas: [{ principal: 'Usar una visita que marcaste hoy', secundario: 'O marca una visita nueva en el mapa', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-lectura — solo sale en la app para Android
      { conNovedad: 'sin-senal-lectura', sinNovedad: 'sin-senal-actas', novedad: 'sin-senal-lectura', objetivo: 'actas-lista', titulo: 'Actas sin señal', texto: 'Sin señal puedes verlas; para cambiarlas necesita conexión.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Acta 000 · Establecimiento de Ejemplo', secundario: 'Copia guardada en este teléfono', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-actas — solo sale en la app para Android
      { conNovedad: ['actas-formatos-completos', 'sin-senal-actas'], novedad: 'sin-senal-actas', sinPerm: 'actas.descartar', objetivo: 'actas-pendientes', titulo: 'Haz actas sin señal', texto: 'Créalas y finalízalas sin señal; aquí esperan hasta subir con número.', textoCon: { novedad: 'sin-senal-pdf', texto: 'Créalas sin señal; aquí esperan. Ábrelas para ver su PDF.' } /* NOVEDAD:sin-senal-pdf */, ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Pendiente de número · Establecimiento de Ejemplo', secundario: 'Sin subir: se sube sola cuando haya señal', marca: 'Ejemplo' }] } },
      { conNovedad: ['actas-formatos-completos', 'sin-senal-actas'], novedad: 'sin-senal-actas', perm: 'actas.descartar', objetivo: 'actas-pendientes', titulo: 'Haz actas sin señal', texto: 'Créalas sin señal; aquí esperan. «Descartar» quita lo no subido.', textoCon: { novedad: 'sin-senal-pdf', texto: 'Aquí esperan; ábrelas y mira su PDF. «Descartar» quita lo no subido.' } /* NOVEDAD:sin-senal-pdf */, ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Pendiente de número · Establecimiento de Ejemplo', secundario: 'Sin subir: se sube sola cuando haya señal', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-correo — solo sale en la app para Android
      { conNovedad: ['actas-formatos-completos', 'sin-senal-correo'], novedad: 'sin-senal-correo', objetivo: 'correos-cola', titulo: 'Correos en cola', texto: 'Sin señal, el correo del acta espera aquí y sale solo.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un correo real', filas: [{ principal: 'Correo para persona@ejemplo.com', secundario: 'En cola: saldrá cuando vuelva la señal', marca: 'Ejemplo' }] } },
      // NOVEDAD:sin-senal-fotos — solo sale en la app para Android
      { conNovedad: ['actas-formatos-completos', 'sin-senal-fotos', 'evidencias'], novedad: 'sin-senal-fotos', objetivo: 'fotos-cola', titulo: 'Fotos en cola', texto: 'Sin señal, las fotos esperan aquí y suben solas.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una foto real', filas: [{ principal: 'Foto del acta · Establecimiento de Ejemplo', secundario: 'En cola: subirá cuando vuelva la señal', marca: 'Ejemplo' }] } },
      { conNovedad: 'actas-formatos-completos', fijo: true, objetivo: 'actas-filtro', titulo: 'Filtra tus actas', texto: 'Mira solo borradores o solo finalizadas.' },
      { conNovedad: 'actas-formatos-completos', ruta: '/actas', fijo: true, novedad: 'filtro-por-concepto', objetivo: 'filtro-concepto', titulo: 'Filtra por concepto', texto: 'Mira solo las actas favorables, con requerimientos o desfavorables.' },
      // NOVEDAD:sin-senal-formatos — solo sale en la app para Android
      { conNovedad: 'actas-formatos-completos', fijo: true, novedad: 'sin-senal-formatos', objetivo: 'actas-nueva', titulo: 'Formatos que vuelven', texto: 'Si faltan sin señal, vuelven solos con ella o tocando aquí.' },
      { objetivo: 'actas-lista', titulo: 'Tus actas', texto: 'Toca una acta para abrirla; los borradores se siguen llenando.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no son actas reales', filas: [{ principal: 'Acta 000 · Establecimiento de Ejemplo', secundario: 'Municipio de Ejemplo, 05/11/2026', marca: 'Finalizada' }, { principal: 'Acta 001 · Establecimiento de Ejemplo', secundario: 'Municipio de Ejemplo, 06/11/2026', marca: 'Borrador' }] } },
    ],
  },
  {
    modulo: 'llenar',
    ruta: '/actas',
    titulo: 'Llenar un acta',
    pasos: [
      // NOVEDAD:guia-acta-practica — sin ella salen los pasos de «guia-ordenada» (sobre tus actas); con ella, el recorrido por el acta de práctica
      { sinNovedad: ['guia-acta-practica', 'acta-fecha-del-dia'], conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'borrador', llevaATambien: 'finalizada', soloPropia: true, objetivoActa: 'acta-datos', titulo: 'Datos de arriba', texto: 'Llena primero los datos de arriba que pide el formato.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Datos de la visita', secundario: 'Fecha, ciudad y tipo de establecimiento', marca: 'Lleno' }, { principal: 'Identificación del establecimiento', secundario: 'Nombre, dirección y a quién se visita', marca: 'Lleno' }, { principal: 'Motivo de la visita', secundario: 'Una opción marcada', marca: 'Lleno' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta', 'acta-fecha-del-dia'], llevaA: 'borrador', soloPropia: true, novedad: 'acta-fecha-del-dia', objetivoActa: 'acta-fecha', titulo: 'Datos de arriba', texto: 'Llena los datos; la fecha ya viene puesta y no cambia.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Fecha · 05/11/2026', secundario: 'El día en que se creó el acta', marca: 'Fija' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'borrador', llevaATambien: 'finalizada', soloPropia: true, formato: 'inspeccion', objetivoActa: 'acta-aspectos', titulo: 'Califica cada aspecto', texto: 'Marca la calificación de cada aspecto; el porcentaje se calcula solo.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Aspecto 1.1 · A (Aceptable)', secundario: 'Cumple lo que pide la norma', marca: 'Marcar' }, { principal: 'Aspecto 1.2 · AR (con requerimiento)', secundario: 'Cumple en parte: pide su hallazgo', marca: 'Marcar' }, { principal: 'Aspecto 1.3 · I (Inaceptable) o NA', secundario: 'Inaceptable o No aplica: se explica en hallazgos', marca: 'Marcar' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'borrador', llevaATambien: 'finalizada', soloPropia: true, formato: 'inspeccion', novedad: 'actas-ajustes', objetivoActa: 'acta-hallazgos', titulo: 'Hallazgos', texto: 'Si no es aceptable, escribe el hallazgo: es obligatorio.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Hallazgos *', secundario: 'Obligatorio si el aspecto no es Aceptable', marca: 'Revisar' }, { principal: 'Hallazgos (opcional)', secundario: 'Si es Aceptable puede quedar vacío', marca: 'Ejemplo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'borrador', llevaATambien: 'finalizada', soloPropia: true, formato: 'inspeccion', objetivoActa: 'acta-medida', titulo: 'Medida sanitaria', texto: 'Responde si se aplica medida sanitaria; es obligatorio.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: '¿Se aplica medida sanitaria? *', secundario: 'Sí o No: hay que responder', marca: 'Ejemplo' }, { principal: 'Observaciones', secundario: 'Lo que dice la autoridad y el establecimiento', marca: 'Ejemplo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: 'guia-lleva-al-acta', llevaA: 'borrador', llevaATambien: 'finalizada', soloPropia: true, objetivoActa: 'acta-firmas', titulo: 'Firmas', texto: 'Firman quienes pide el formato; revisa cada firma antes de finalizar.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Firmas del formato', secundario: 'Cada firmante que pida este formato', marca: 'Firmado' }, { principal: 'Datos de cada firmante', secundario: 'Nombre, cargo y firma', marca: 'Ejemplo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'borrador', soloPropia: true, objetivoActa: 'acta-finalizar', titulo: 'Finaliza el acta', texto: 'El acta recibe su número consecutivo y ya no se puede cambiar.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Finalizar', secundario: 'Recibe el siguiente número de tu componente', marca: 'Listo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: 'guia-lleva-al-acta', llevaA: 'borrador', soloPropia: true, novedad: 'autoguardado-reintento', objetivoActa: 'acta-autoguardado', titulo: 'Se guarda solo', texto: 'Sin internet se reintenta solo; no cierres el acta hasta ver «Guardado ✓».', textoCon: { novedad: 'guardado-sin-pisar', texto: 'Se reintenta solo; si cambió en otro equipo, avisa sin pisarla.' } /* NOVEDAD:guardado-sin-pisar */, ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Sin conexión, se guardará solo cuando vuelva', secundario: 'Deja el acta abierta hasta que vuelva', marca: 'Ejemplo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'finalizada', llevaATambien: 'borrador', soloPropia: true, novedad: 'evidencias', objetivoActa: 'acta-evidencias', titulo: 'Fotos de la visita', texto: 'Aquí se ven las fotos de la visita; las subes en tus actas finalizadas.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Evidencias de la visita', secundario: 'Cámara o galería, con marca de agua', marca: 'Ejemplo' }, { principal: 'Foto 1', secundario: 'Se puede quitar o cambiar', marca: 'Ejemplo' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'finalizada', soloPropia: true, objetivoActa: 'acta-ver-pdf', titulo: 'PDF y envío', texto: 'Con el acta finalizada, descarga el PDF o envíala por correo.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Descargar PDF', secundario: 'Igual al formato oficial' }, { principal: 'Enviar al correo', secundario: 'persona@ejemplo.com' }] } },
      { sinNovedad: 'guia-acta-practica', conNovedad: ['actas-formatos-completos', 'guia-lleva-al-acta'], llevaA: 'finalizada', soloPropia: true, novedad: 'acta-correo-varios', objetivoActa: 'acta-enviar', titulo: 'Varios correos', texto: 'Escribe o pega hasta 5 correos; cada uno recibe el suyo.', ejemploPasos: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Enviar al correo (2 de 5)', secundario: 'a@ejemplo.com × · b@ejemplo.com ×' }] } },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-practica', titulo: 'Acta de práctica', texto: 'Es de mentira: toca lo que quieras, nada se guarda.' },
      // NOVEDAD:actas-corrector-ortografico — en el acta de práctica
      { textoCon: { novedad: 'corrector-toda-el-acta', texto: 'Revisa toda el acta; pasa por cada error y elige la sugerencia.' } /* NOVEDAD:corrector-toda-el-acta */, ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica', 'actas-corrector-ortografico'], fijo: true, novedad: 'actas-corrector-ortografico', objetivo: 'acta-corrector', titulo: 'Corrige al escribir', texto: 'Si escribes mal una palabra, toca la corrección que sale.' },
      { ruta: '/actas/practica', sinNovedad: 'acta-fecha-del-dia', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-datos', titulo: 'Datos de arriba', texto: 'Llena primero los datos de arriba que pide el formato.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica', 'acta-fecha-del-dia'], novedad: 'acta-fecha-del-dia', fijo: true, objetivo: 'acta-fecha', titulo: 'Datos de arriba', texto: 'Llena los datos; la fecha ya viene puesta y no cambia.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-aspectos', titulo: 'Califica cada aspecto', texto: 'Marca la calificación de cada aspecto; el porcentaje se calcula solo.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, novedad: 'actas-ajustes', objetivo: 'acta-hallazgos', titulo: 'Hallazgos', texto: 'Si no es aceptable, escribe el hallazgo: es obligatorio.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-medida', titulo: 'Medida sanitaria', texto: 'Responde si se aplica medida sanitaria; es obligatorio.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-firmas', titulo: 'Firmas', texto: 'Firman quienes pide el formato; revisa cada firma antes de finalizar.' },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, novedad: 'autoguardado-reintento', objetivo: 'acta-autoguardado', titulo: 'Se guarda solo', texto: 'En tus actas, espera a ver «Guardado ✓» antes de salir.', textoCon: { novedad: 'guardado-sin-pisar', texto: 'Espera «Guardado ✓»; si cambió en otro equipo, te avisa.' } /* NOVEDAD:guardado-sin-pisar */ },
      { ruta: '/actas/practica', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-finalizar', titulo: 'Finaliza el acta', texto: 'El acta recibe su número consecutivo y ya no se puede cambiar.' },
      { ruta: '/actas/practica/final', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, objetivo: 'acta-ver-pdf', titulo: 'PDF y envío', texto: 'Con el acta finalizada, descarga el PDF o envíala por correo.' },
      { ruta: '/actas/practica/final', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, novedad: 'acta-correo-varios', objetivo: 'acta-enviar', titulo: 'Varios correos', texto: 'Escribe o pega hasta 5 correos; cada uno recibe el suyo.' },
      { ruta: '/actas/practica/final', conNovedad: ['actas-formatos-completos', 'guia-acta-practica'], fijo: true, novedad: 'evidencias', objetivo: 'acta-evidencias', titulo: 'Fotos de la visita', texto: 'En un acta real finalizada, aquí cargas las fotos.' },
    ],
  },
  // NOVEDAD:contratos-mi-ficha — solo para quien es titular de un contrato (la ruta ya lo exige)
  {
    modulo: 'mi-contrato',
    ruta: '/mi-contrato',
    titulo: 'Mi contrato',
    pasos: [
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'mi-contrato-ficha', titulo: 'Mi contrato', texto: 'Esta es tu sección: es solo para consultar.' },
      { fijo: true, novedad: 'contratos-mi-ficha', conNovedad: 'almacen-pdf-neutro', objetivo: 'mi-contrato-pdfs', titulo: 'Mis documentos', texto: 'Si hay PDF guardados, tócalos para descargarlos.' },
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'ficha-cdp', titulo: 'CDP y rubro', texto: 'Aquí ves el CDP, el registro y el rubro.' },
      { fijo: true, novedad: 'contratos-mi-ficha', objetivo: 'ficha-cronograma', titulo: 'Tus pagos', texto: 'Revisa cada pago de tu contrato y su periodo.' },
    ],
  },
  {
    modulo: 'contratos',
    ruta: '/contratos',
    titulo: 'Contratos',
    pasos: [
      { fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-cargar', titulo: 'Cargar contratos', texto: 'Sube los contratos en PDF; las actas y las adiciones se cargan igual.' },
      { ruta: '/contratos/cargar', fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-origen', titulo: 'Elige los archivos', texto: 'Carpeta, archivo comprimido o PDF sueltos: hasta 30 por tanda.' },
      { ruta: '/contratos/cargar', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: ['guardar-pdf', 'contratos-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/cargar', novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: ['contratos-guardar', 'contratos-vista-previa'], titulo: 'Revisa y guarda', texto: 'Corrige lo marcado «Error» y toca «Guardar».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: 'Contrato 000123 · Persona de Ejemplo', secundario: '1 dato por revisar', marca: 'Revisar' }] } },
      { fijo: true, novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'cargar-actas', titulo: 'Acta de inicio', texto: 'Después sube el acta de inicio de cada contrato; se revisa igual.' },
      { fijo: true, novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'cargar-adiciones', titulo: 'Adiciones', texto: 'Sube las adiciones de contratos que ya tienen acta de inicio.' },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-cdp-alcanza', titulo: '¿Alcanza el CDP?', texto: 'Si el CDP no cubre la adición, elige cómo se cubre.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'El CDP no alcanza: ¿cubre todo el CDP nuevo o se dividen?', secundario: 'Escribe el CDP nuevo', marca: 'Revisar' }] } },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-valor-contrato', titulo: 'Valor del contrato', texto: 'Lo que cambia con la adición es el valor del contrato: antes y después.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Valor del contrato: antes $ 3.000.000 → después $ 4.000.000', secundario: 'El valor del RP 2 va aparte', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/adiciones', novedad: 'adiciones-rp2-numero-despues', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-rp2', titulo: 'Guarda sin el número', texto: 'Si aún no tienes el número del RP 2, guarda sin él.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'RP 2 sin número · valor $ 1.000.000', secundario: 'Se puede guardar sin número', marca: 'Revisar' }] } },
      { llevaA: 'contrato', fichaCon: 'rp2-sin-numero', objetivoActa: 'ficha-rp2-numero', novedad: 'adiciones-rp2-numero-despues', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'ficha-rp2-numero', titulo: 'Número del RP 2', texto: 'En la ficha del contrato, escríbelo cuando lo tengas.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Adición 1 · RP 2: sin número', secundario: 'Escribe el número y toca «Escribir número»', marca: 'Revisar' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-cdp', novedad: 'contratos-ficha-unica', perm: ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'], objetivo: 'ficha-cdp', titulo: 'CDP y rubro', texto: 'El CDP con su valor, el RP y el rubro salen del acta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 8.000.000 · según el acta', secundario: 'El contrato dice otra forma de pago: vale la del acta', marca: 'Revisar' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-elegir', novedad: 'contratos-elegir-dato', perm: ['usuarios.admin', 'contratos.actas', 'contratos.cargar'], objetivo: 'ficha-elegir', titulo: 'Elige el dato', texto: 'Si el contrato y el acta no coinciden, toca el que vale.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Forma de pago: contrato «Mensual», acta «Pago único»', secundario: 'Vale el del acta (automático)', marca: 'Elegir' }] } },
      // NOVEDAD:contratos-textos-recogidos — solo a quien ve fichas; lleva a la ficha real
      { llevaA: 'contrato', conNovedad: 'contratos-textos-recogidos', objetivoActa: 'ficha-texto-largo', novedad: 'contratos-textos-recogidos', perm: ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'], objetivo: 'ficha-texto-largo', titulo: 'Textos más cortos', texto: 'Toca «Ver todo» para leerlos por párrafos.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Forma de pago: EL DEPARTAMENTO PAGARÁ…', secundario: 'Recortado; se abre por párrafos', marca: 'Ver todo' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-saldos', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.ver', 'contratos.actas', 'contratos.adiciones', 'contratos.pagos'], objetivo: 'ficha-saldos', titulo: 'Saldos del contrato', texto: 'Mira lo asignado, pagado y disponible de cada RP y de su CDP.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 3.000.000 · disponible $ 1.000.000', secundario: 'Según los RP del contrato', marca: 'Ejemplo' }] } },
      { llevaA: 'contrato', objetivoActa: ['ficha-pagar', 'ficha-cronograma'], novedad: 'contratos-pagos-marcados', perm: ['usuarios.admin', 'contratos.ver', 'contratos.pagos'], objetivo: ['ficha-pagar', 'ficha-cronograma'], titulo: 'Cronograma y pagos', texto: 'Revisa cada pago y, con permiso, márcalo como pagado.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Pago 1 · Periodo 01/01 al 31/01', secundario: 'Marcar como pagado · fecha de pago real (opcional)', marca: 'Ejemplo' }] } },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-correo', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-correo', titulo: 'Correo de la persona', texto: 'Revisa en la ficha el correo guardado: el enlace llega a ese correo.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Correo de la persona: persona@ejemplo.com', secundario: 'El enlace llega a ese correo', marca: 'Ejemplo' }] } },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-enviar', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-enviar', titulo: 'Enviar el enlace', texto: 'Toca «Enviar enlace de primer ingreso»: vale una vez, vence en 7 días.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una cuenta real', filas: [{ principal: 'Contrato 000123 · Persona de Ejemplo', secundario: 'Cuenta: enlace enviado · vence en 7 días', marca: 'Enviado' }] } },
    ],
  },
  {
    modulo: 'usuarios',
    ruta: '/usuarios',
    titulo: 'Usuarios',
    pasos: [
      { fijo: true, objetivo: ['usuarios-crear', 'usuarios-nuevo'], titulo: 'Crea una persona', texto: 'Escribe su nombre, su usuario y una contraseña inicial.' },
      { objetivoExacto: ['usuarios-persona'], objetivo: 'usuarios-lista', titulo: 'Cada persona', texto: 'En su tarjeta: contraseña nueva, activar o desactivar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo — Inspectora', secundario: 'usuario.ejemplo · Activa', marca: 'Contraseña nueva' }] } },
      { objetivoExacto: ['usuarios-revisar', 'usuarios-filtro-identidad'], objetivo: 'usuarios-lista', novedad: 'identidad-verificacion', perm: ['usuarios.admin', 'usuarios.componente'], titulo: 'Revisar identidad', texto: 'Cuando alguien envía su cédula y su foto, la revisas aquí.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo — Inspectora', secundario: 'Cédula y foto enviadas', marca: 'Por revisar' }] } },
    ],
  },
  {
    modulo: 'permisos',
    ruta: '/permisos',
    titulo: 'Permisos',
    pasos: [
      { objetivoExacto: ['permisos-subs'], preparar: 'permisos', objetivo: 'permisos-tabla', titulo: 'Elige el subcomponente', texto: 'Toca el subcomponente de la persona que quieres cambiar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Subcomponente de Ejemplo', secundario: 'Aquí aparece su gente', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['permisos-persona'], preparar: 'permisos', objetivo: 'permisos-tabla', titulo: 'Elige la persona', texto: 'Escoge a quién le vas a dar o quitar permisos.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Persona de Ejemplo', secundario: 'Se ven sus permisos', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['permisos-lider'], preparar: 'permisos', objetivo: 'permisos-tabla', novedad: 'equipo-subcomponentes', perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Líder', texto: 'Una líder ve las actas de su subcomponente.', ejemploExacto: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: '¿Es líder del subcomponente? Sí / No', secundario: 'Marca a quien lo lidera', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['permisos-plantillas'], preparar: 'permisos', objetivo: 'permisos-tabla', novedad: 'permisos-plantillas', perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Plantillas', texto: 'Aplica una plantilla para dar varios permisos de una vez.', ejemploExacto: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Plantillas', secundario: 'Aplica una y ajusta casilla por casilla', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['permisos-casillas'], preparar: 'permisos', objetivo: 'permisos-tabla', titulo: 'Casillas', texto: 'Marca lo que puede hacer; se guarda al instante.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo', secundario: 'Ver actas ✓ · Crear actas ✓ · Usuarios ✗', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['admin-permisos'], preparar: 'admins', objetivo: 'admin-permisos', novedad: 'admin-permisos-en-permisos', perm: 'usuarios.admin', titulo: 'Administradores de componente', texto: 'Elige a la persona y marca lo que puede hacer.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo — Administradora de un componente', secundario: 'Crear personas ✓ · Ver historial ✗', marca: 'Ejemplo' }] } },
    ],
  },
  {
    modulo: 'componentes',
    ruta: '/componentes',
    titulo: 'Componentes',
    pasos: [
      { fijo: true, objetivo: 'componentes-nuevo', titulo: 'Crea un componente', texto: 'Ponle nombre y sigla: la sigla va en el número del acta.' },
      { objetivoExacto: ['subcomponentes-primero'], objetivo: 'subcomponentes', novedad: 'equipo-subcomponentes', titulo: 'Subcomponentes', texto: 'Cada componente se divide en subcomponentes; aquí los organizas.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Componente de Ejemplo (CE) — 2 subcomponentes', secundario: 'Subcomponente A, Subcomponente B', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['formatos-elegir'], objetivo: 'componente-formatos', novedad: 'formatos-por-componente', titulo: 'Formatos', texto: 'Elige qué formatos de acta usa cada uno.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Subcomponente A', secundario: 'Formato de ejemplo 1 · Formato de ejemplo 2', marca: 'Ejemplo' }] } },
      { objetivoExacto: ['componentes-persona'], objetivo: 'componentes-personas', titulo: 'Asigna personas', texto: 'Dale a cada persona su componente y su subcomponente.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo', secundario: 'Componente de Ejemplo · Subcomponente A', marca: 'Ejemplo' }] } },
    ],
  },
  {
    modulo: 'evidencias',
    ruta: '/evidencias',
    titulo: 'Evidencias',
    pasos: [
      { nivelEvid: 'inicio', objetivo: 'evid-buscar', titulo: 'Busca primero', texto: 'Busca por número de acta, establecimiento o documento del establecimiento.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Acta 000 · Establecimiento de Ejemplo', secundario: 'Municipio de Ejemplo' }] } },
      { ruta: '/evidencias', fijo: true, novedad: 'filtro-por-concepto', objetivo: 'filtro-concepto', titulo: 'Filtra por concepto', texto: 'Mira solo las actas favorables, con requerimientos o desfavorables.' },
      // NOVEDAD:evidencias-filtro-persona
      { ruta: '/evidencias', fijo: true, novedad: 'evidencias-filtro-persona', objetivo: 'evid-persona', titulo: 'Escoge la persona', texto: 'Mira las evidencias de quien las cargó.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no son personas reales', filas: [{ principal: 'Quién cargó evidencias', secundario: 'Persona de Ejemplo', marca: 'Escoger' }] } },
      { nivelEvid: 'Componente', objetivo: 'evid-carpetas', titulo: 'Entra a las carpetas', texto: 'Entra por componente, subcomponente, persona y municipio hasta el tipo de acta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Componente de Ejemplo', secundario: '3 actas · 14 fotos' }] } },
      { nivelEvid: 'fotos', novedad: 'evidencias-descargar', objetivo: 'evid-fotos', titulo: 'Ver y descargar', texto: 'Toca «Ver fotos», abre una foto y descárgala.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una foto real', filas: [{ principal: 'Foto 1 · Cocina', secundario: 'Tomada el 05/11/2026' }] } },
    ],
  },
  {
    modulo: 'visitas',
    ruta: '/visitas',
    titulo: 'Visitas',
    pasos: [
      { fijo: true, objetivo: 'visitas-mapa', titulo: 'El mapa', texto: 'Aquí ves tu ubicación y las visitas ya registradas.' },
      { fijo: true, sinNovedad: 'visitas-solo-consulta', perm: 'visitas.registrar', objetivo: 'visitas-tipo', titulo: 'Registra la visita', texto: 'Toca el mapa o «Usar mi ubicación», elige el tipo y guarda.' },
      { conNovedad: 'visitas-solo-consulta', titulo: 'Cómo se marcan', texto: 'La visita se marca al crear el acta; aquí solo se consulta.' },
      { objetivoExacto: ['visitas-fila'], objetivo: 'visitas-lista', titulo: 'Tus visitas', texto: 'Cada fila dice el tipo, el lugar, la fecha y la hora.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una visita real', filas: [{ principal: 'Inspección sanitaria', secundario: 'Persona de Ejemplo · Municipio de Ejemplo, 05/11/2026' }] } },
      { fijo: true, novedad: 'visitas-ver-equipo', perm: 'visitas.ver', objetivo: 'visitas-filtro', titulo: 'Visitas del equipo', texto: 'Activa «Todo el equipo» y filtra por persona o por tipo.' },
      { objetivoExacto: ['visitas-fila'], objetivo: 'visitas-lista', novedad: 'evidencias', titulo: 'Actas de la visita', texto: 'Toca «Info» para ver las actas y las fotos de esa visita.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una visita real', filas: [{ principal: 'Inspección sanitaria · Info', secundario: 'Actas y fotos de esa visita' }] } },
    ],
  },
  {
    modulo: 'historial',
    ruta: '/historial',
    titulo: 'Historial',
    pasos: [
      { fijo: true, objetivo: 'historial-filtros', titulo: 'Busca o filtra', texto: 'Filtra por persona, movimiento o fecha.' },
      { objetivoExacto: ['historial-fila'], objetivo: 'historial-lista', titulo: 'Cada movimiento', texto: 'Cada línea dice qué se hizo y cuándo.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un movimiento real', filas: [{ principal: 'Acta finalizada · 05/11/2026 9:42 a. m.', secundario: 'Persona de Ejemplo' }] } },
      { objetivoExacto: ['historial-quien'], objetivo: 'historial-lista', novedad: 'historial-quien-a-quien', titulo: 'Quién y a quién', texto: 'Dice quién lo hizo y sobre quién.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un movimiento real', filas: [{ principal: 'Persona de Ejemplo desactivó a otra persona', secundario: '04/11/2026 3:15 p. m.' }] } },
      { objetivoExacto: ['historial-detalle'], objetivo: 'historial-lista', novedad: 'historial-detalle-completo', titulo: 'Qué cambió', texto: 'Dice qué cambió, de qué a qué y con qué resultado.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un movimiento real', filas: [{ principal: 'Quitó un permiso y agregó otro', secundario: 'Resultado: Hecho' }] } },
      // NOVEDAD:historial-sin-correo
      { objetivo: 'historial-lista', novedad: 'historial-sin-correo', titulo: 'Correos tapados', texto: 'Los movimientos nuevos muestran los correos tapados.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un movimiento real', filas: [{ principal: 'Envió el acta por correo a p******@ejemplo.com', secundario: '05/11/2026 9:42 a. m.', marca: 'Ejemplo' }] } },
    ],
  },
  {
    modulo: 'eliminados',
    ruta: '/eliminados',
    titulo: 'Eliminados',
    pasos: [
      { ruta: '/usuarios', objetivoExacto: ['usuarios-eliminar'], objetivo: 'usuarios-lista', novedad: 'eliminar-logico', perm: 'usuarios.admin', titulo: 'Eliminar una persona', texto: 'Escribe su cédula para confirmar; después se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Eliminar a Persona de Ejemplo', secundario: 'Caen con ella: 1 contrato, 1 acta', marca: 'Eliminar' }] } },
      { ruta: '/contratos', llevaA: 'contrato', objetivoActa: 'contrato-eliminar', novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'contrato-eliminar', titulo: 'Eliminar un contrato', texto: 'Cae con su acta y sus pagos; también se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: 'Eliminar contrato 000123', secundario: 'Caen con él: su acta y sus pagos', marca: 'Eliminar' }] } },
      { fijo: true, novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'eliminados-lista', titulo: 'Restaurar', texto: 'Filtra por tipo y toca «Restaurar»: vuelve con todo lo que cayó junto.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo · eliminada el 12/11/2026', secundario: 'Cayeron con ella: 1 contrato, 6 pagos', marca: 'Restaurar' }] } },
    ],
  },
  {
    modulo: 'ajustes',
    ruta: '/ajustes',
    titulo: 'Ajustes',
    pasos: [
      { fijo: true, objetivo: 'cuenta-clave', titulo: 'Tu contraseña', texto: 'Aquí cambias tu contraseña cuando quieras.' },
      { fijo: true, novedad: 'firma-usuario', objetivo: 'mi-firma', titulo: 'Tu firma', texto: 'Dibuja tu firma una vez; se usa en tus actas.' },
      { fijo: true, novedad: 'perfil-completo', objetivo: 'foto-perfil', titulo: 'Tu foto', texto: 'Sube tu foto de perfil.' },
      { fijo: true, novedad: 'legal-datos-entidad', perm: 'usuarios.admin', objetivo: 'datos-entidad', titulo: 'Datos de la entidad', texto: 'Escribe los datos de la entidad que salen en la privacidad.' },
      { fijo: true, novedad: 'papelera', perm: ['usuarios.admin', 'papelera.componente'], objetivo: 'papelera', titulo: 'Papelera', texto: 'Toca «Recuperar» para devolver a su lugar un borrador o una foto borrada.' },
      { fijo: true, novedad: 'borrar-mis-datos', sinPerm: 'usuarios.admin', objetivo: 'mis-datos', titulo: 'Tus datos', texto: 'Aquí pides descargar o borrar tus datos personales.' },
      { fijo: true, objetivo: 'legal-enlaces', titulo: 'Legal', texto: 'Aquí están las páginas legales de la app.', soloConLegales: true /* NOVEDAD:guia-legal-solo-visible */ },
    ],
  },
]

/** Novedad «guia-pasos-completos»: el ejemplo ilustrativo de un paso sin pantalla propia; sin la novedad no hay ninguno. */
export function ejemploDePaso(paso, activa) {
  return activa && paso?.ejemploPasos ? paso.ejemploPasos : null
}

/** Novedad «guia-pasos-completos»: de varios elementos con el mismo data-guia (p. ej. el del menú de escritorio, oculto en el celular), el primero que se ve; si ninguno se ve, el primero. */
export function primeroVisible(elementos, visible) {
  const todos = Array.from(elementos ?? [])
  return todos.find(visible) ?? todos[0] ?? null
}

const lista = (x) => (Array.isArray(x) ? x : x ? [x] : [])

/**
 * Los pasos de un módulo que esta persona sí ve: cada uno con su ruta.
 * ctx = { aprobada(id), permitido(perm), ruta(ruta) }: lo aprobado en el Centro, los permisos de la persona y las pantallas a las que entra.
 */
export function pasosDeModulo(m, ctx) {
  return m.pasos
    .map((p) => ({ ...p, ruta: p.ruta ?? m.ruta }))
    .filter((p) => (!p.novedad || ctx.aprobada(p.novedad)) && (!p.conNovedad || lista(p.conNovedad).every((x) => ctx.aprobada(x))) && (!p.sinNovedad || !lista(p.sinNovedad).some((x) => ctx.aprobada(x))) && (!p.perm || lista(p.perm).some((x) => ctx.permitido(x))) && (!p.sinPerm || !ctx.permitido(p.sinPerm)) && ctx.ruta(p.ruta))
    .filter((p) => !p.soloConLegales || !ctx.aprobada('guia-legal-solo-visible') || PAGINAS_LEGALES.some((x) => ctx.aprobada(x.novedad))) // NOVEDAD:guia-legal-solo-visible
    .map((p) => (p.textoCon && ctx.aprobada(p.textoCon.novedad) ? { ...p, texto: p.textoCon.texto } : p)) // NOVEDAD:guardado-sin-pisar
}

/** Novedad «guia-ordenada»: con ella la guía es GUIA_ORDENADA; sin ella, la de siempre. */
export function modulosDeGuia(ctx) {
  return ctx.aprobada('guia-ordenada') ? GUIA_ORDENADA : GUIA
}

/** La guía completa (o la de un módulo) en el orden del menú: solo los módulos a los que la persona entra y sin pasos vacíos. */
export function guiaCompleta(ctx, solo) {
  return modulosDeGuia(ctx).filter((m) => (!solo || m.modulo === solo) && ctx.ruta(m.ruta)).flatMap((m) => pasosDeModulo(m, ctx))
}

/**
 * «Novedades»: solo para quien ya había entrado antes (anterior = su sesión previa; null = es nueva y no ve nada).
 * Son las novedades no internas, que esa persona puede usar, aprobadas DESPUÉS de su sesión anterior y que no descartó.
 */
export function novedadesParaAviso({ novedades, content, anterior, descartadas = [], permitida, rutaOk, aprobada }) {
  const desde = anterior ? Date.parse(anterior) : NaN
  if (!Number.isFinite(desde)) return []
  return novedades.filter((n) => {
    if (n.interna || !n.corto || descartadas.includes(n.id) || !aprobada(n.id)) return false
    const cuando = Date.parse(String(content?.devNovedades?.[n.id] ?? ''))
    if (!Number.isFinite(cuando) || cuando <= desde) return false
    return permitida(n) && (n.pasos ?? []).some((p) => rutaOk(p.ruta))
  })
}

/** Un paso corto por novedad: la ruta y el objetivo de su primer paso visible, y su frase corta como texto. */
export function pasosDeAviso(nuevas, rutaOk) {
  return nuevas.flatMap((n) => {
    const p = (n.pasos ?? []).find((x) => rutaOk(x.ruta))
    // NOVEDAD:contratos-ficha-unica: si el paso vive en una ficha o detalle (llevaA/objetivoActa), el aviso lo copia con su ejemplo para poder llevar a la ficha real
    return p ? [{ ruta: p.ruta, objetivo: p.objetivo, titulo: 'Novedad', texto: n.corto, ...(p.llevaA ? { llevaA: p.llevaA, objetivoActa: p.objetivoActa, ...(p.ejemplo ? { ejemplo: p.ejemplo } : {}) } : {}) }] : []
  })
}

/**
 * Novedad «guia-ordenada»: la lista de actas se pide UNA vez por recorrido y por persona. `memo` es un objeto mutable; `clave` = persona + número de recorrido.
 * Con otra clave se empieza de cero; una petición vieja que falle solo borra lo suyo (nunca la del recorrido vigente).
 */
export function listaDeRecorrido(memo, clave, pedir) {
  if (memo.clave !== clave) {
    memo.clave = clave
    memo.lista = undefined
    memo.trabajo = undefined // la acta de trabajo vive y muere con la persona y el recorrido
  }
  if (!memo.lista) {
    const p = pedir()
    memo.lista = p
    p.catch(() => {
      if (memo.clave === clave && memo.lista === p) memo.lista = undefined
    })
  }
  return memo.lista
}

/** Una respuesta tardía solo puede llevar a una acta si el paso sigue abierto (no se cerró ni se avanzó) y todavía no mostró su ejemplo. */
export function puedeLlevarAlActa({ vivo, ejemploMostrado, vigente = true }) {
  return Boolean(vivo) && !ejemploMostrado && Boolean(vigente)
}

/** Novedad «guia-ordenada»: el borrador de trabajo ya no sirve (se finalizó, se borró o cambió): se olvida y la lista se vuelve a pedir una sola vez. */
export function descartarTrabajo(memo) {
  memo.trabajo = undefined
  memo.lista = undefined
}

/**
 * Novedad «guia-ordenada»: la acta a la que lleva un paso. Solo en pasos `soloPropia` (los de la guía vieja nunca usan acta de trabajo): primero la acta de trabajo
 * del recorrido (`preferida`) si todavía sirve; si no, la más reciente propia en el estado pedido; si no hay, la de `llevaATambien` (una finalizada puede ser ajena,
 * porque solo se mira; un borrador, nunca). Un paso que pide `formato` y la acta de trabajo no lo tiene: no cambia de acta (devuelve nada y se muestra el ejemplo).
 * `familiaDe(tipo)` dice la familia del formato.
 */
export function actaDelPaso(actas, paso, familiaDe, preferida) {
  const sirve = (x) => !paso.formato || familiaDe(x.tipo ?? '') === paso.formato
  const mas = (f) => actas.filter((x) => sirve(x) && f(x)).sort((x, y) => String(y.actualizado).localeCompare(String(x.actualizado)))[0]
  const propio = (x) => !paso.soloPropia || Boolean(x.propia)
  const pedida = (x) => x.estado === paso.llevaA && propio(x)
  const trabajo = paso.soloPropia && preferida != null ? preferida : null
  if (trabajo != null && paso.formato && actas.some((x) => x.id === trabajo && pedida(x) && !sirve(x))) return undefined
  const fija = trabajo != null ? mas((x) => x.id === trabajo && pedida(x)) : undefined
  const tambien = paso.llevaATambien
  return fija ?? mas(pedida) ?? (tambien ? mas((x) => x.estado === tambien && Boolean(x.propia)) ?? (tambien === 'finalizada' ? mas((x) => x.estado === tambien) : undefined) : undefined)
}

/** Novedad «guia-ordenada»: un objetivo solo vale si sigue en la pantalla y está dentro de la acta abierta (no en el resto de la acta anterior). */
export function objetivoValido({ elemento, contenedor }) {
  return Boolean(elemento && contenedor && elemento.isConnected !== false && contenedor.contains(elemento))
}

/** Novedad «guia-ordenada»: el resaltado se da por terminado solo con dos lecturas seguidas del mismo nodo. */
export function estable(previo, actual) {
  return actual != null && previo === actual
}

/** Novedad «guia-ordenada»: solo los pasos sin formato fijo (no los de inspección) son dueños de la acta de trabajo: la fijan y pueden descartarla. */
export function duenoDelTrabajo(paso) {
  return Boolean(paso && paso.soloPropia && !paso.formato)
}

/** Novedad «guia-ordenada»: antes de abrir la acta de trabajo (venga como primera opción o como respaldo) se comprueba en el servidor que sigue siendo borrador. */
export function debeValidarTrabajo({ paso, acta, trabajo }) {
  return Boolean(paso && paso.soloPropia && acta && trabajo != null && acta.id === trabajo)
}

/**
 * Novedad «guia-ordenada»: una lectura del objetivo en la acta abierta. Cada lectura se revalida: sin nodo válido (la acta se fue, el nodo se desconectó o salió de ella)
 * se olvida el nodo anterior; solo dos lecturas válidas seguidas del MISMO nodo cuentan como estables.
 */
export function siguienteLectura({ previo, actual }) {
  if (actual == null) return { visto: null, estable: false }
  return { visto: actual, estable: previo === actual }
}

/** Novedad «guia-ordenada»: al vencer el tope duro del recorrido de una acta, con un nodo válido (aunque no esté estable) se resalta; si no, se muestra el ejemplo. */
export function decidirTrasTope({ nodoValido }) {
  return nodoValido ? 'resaltar' : 'ejemplo'
}

/** Milisegundos máximos que un paso de acta puede esperar a que su pantalla se estabilice desde que se abre. */
export const TOPE_DURO_ACTA = 6000

/** Novedad «guia-ordenada»: cada paso lleva un número (token); toda respuesta o temporizador tardío compara el suyo con el vigente antes de actuar. */
export function tokenVigente(actual, mio) {
  return actual === mio
}

/** Novedad «guia-ordenada»: el tope duro actúa UNA sola vez: ni si el paso ya se resolvió, ni si se cerró o se avanzó (token distinto). */
export function decidirDuro({ resuelto, vigente, vivo }) {
  return !resuelto && Boolean(vigente) && Boolean(vivo)
}

/**
 * Novedad «guia-ordenada»: REGLA DE TERMINACIÓN. Un paso de una acta termina siempre en exactamente uno de tres estados: 'resaltar' (hay un nodo válido), 'ejemplo'
 * (tiene ejemplo o ejemploPasos) o 'texto' (solo el texto del paso). Nunca se salta un paso de acta ni uno con ejemplo. Los demás pasos sin ejemplo y sin su control
 * siguen como hoy: 'segun-acceso' (se saltan para quien no tiene ese control).
 */
export function decidirTerminacion({ nodoValido, tieneEjemplo, esDeActa }) {
  if (nodoValido) return 'resaltar'
  if (tieneEjemplo) return 'ejemplo'
  return esDeActa ? 'texto' : 'segun-acceso'
}
